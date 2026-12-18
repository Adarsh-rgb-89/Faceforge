from __future__ import annotations

import os
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Optional

import cv2
import numpy as np
import onnxruntime as ort


@dataclass
class ModelLicenseInfo:
    id: str
    name: str
    role: str
    code_license: str
    weights_license: str
    commercial_allowed: bool
    requires_user_weights: bool
    source_url: str
    notes: str


@dataclass
class DetectedFace:
    index: int
    bbox: list[float]  # [x, y, w, h] normalized 0..1
    bbox_px: list[int]  # [x, y, w, h] pixel coordinates
    confidence: float
    landmarks: list[list[float]]  # 5 facial keypoints in pixel coordinates
    yaw_estimate: float
    thumbnail_b64: Optional[str] = None


MODEL_REGISTRY: dict[str, ModelLicenseInfo] = {
    "opencv_yunet": ModelLicenseInfo(
        id="opencv_yunet",
        name="OpenCV Zoo YuNet Face Detector",
        role="detector",
        code_license="Apache-2.0",
        weights_license="MIT",
        commercial_allowed=True,
        requires_user_weights=False,
        source_url="https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet",
        notes="Lightweight MIT-licensed face & 5-landmark detector suitable for commercial deployments.",
    ),
    "custom_onnx": ModelLicenseInfo(
        id="custom_onnx",
        name="Custom Commercially-Licensed ONNX Provider",
        role="swapper",
        code_license="MIT",
        weights_license="User-Supplied (Apache-2.0 / MIT / Proprietary)",
        commercial_allowed=True,
        requires_user_weights=True,
        source_url="https://onnxruntime.ai",
        notes="Connect any commercially licensed ONNX face embedder + swapper checkpoint via CUSTOM_SWAPPER_ONNX and CUSTOM_EMBEDDER_ONNX.",
    ),
    "insightface_inswapper": ModelLicenseInfo(
        id="insightface_inswapper",
        name="InsightFace InSwapper-128 + Buffalo_L",
        role="swapper",
        code_license="MIT",
        weights_license="Non-Commercial Research Only",
        commercial_allowed=False,
        requires_user_weights=True,
        source_url="https://github.com/deepinsight/insightface",
        notes="InsightFace library code is MIT, but pretrained weights (buffalo_l, inswapper_128.onnx) are strictly restricted to non-commercial research. Weights are NOT bundled.",
    ),
}


def get_preferred_ort_providers() -> list[str]:
    available = ort.get_available_providers()
    ordered = []
    for candidate in ("CUDAExecutionProvider", "CoreMLExecutionProvider", "CPUExecutionProvider"):
        if candidate in available:
            ordered.append(candidate)
    return ordered or ["CPUExecutionProvider"]


class FaceDetector:
    """
    Open-source face detector using OpenCV YuNet (MIT weights) when available in MODELS_DIR,
    with automatic OpenCV Haar Cascade fallback for zero-weight environments.
    """

    def __init__(self, models_dir: Path) -> None:
        self.models_dir = models_dir
        self.yunet_path = models_dir / "face_detection_yunet_2023mar.onnx"
        self._yunet = None
        if self.yunet_path.exists():
            self._yunet = cv2.FaceDetectorYN.create(
                str(self.yunet_path),
                "",
                (320, 320),
                score_threshold=0.65,
                nms_threshold=0.3,
                top_k=20,
            )
        self._haar = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )

    @property
    def active_backend_name(self) -> str:
        return "OpenCV YuNet (MIT)" if self._yunet is not None else "OpenCV Haar Cascade (Apache-2.0)"

    def detect(self, frame_bgr: np.ndarray, include_thumbnails: bool = False) -> list[DetectedFace]:
        import base64

        h, w = frame_bgr.shape[:2]
        results: list[DetectedFace] = []

        if self._yunet is not None:
            self._yunet.setInputSize((w, h))
            _, faces = self._yunet.detect(frame_bgr)
            if faces is not None:
                for idx, face in enumerate(faces):
                    x, y, bw, bh = [int(round(v)) for v in face[:4]]
                    x = max(0, x)
                    y = max(0, y)
                    bw = min(w - x, max(1, bw))
                    bh = min(h - y, max(1, bh))
                    # 5 landmarks: right eye, left eye, nose tip, right mouth, left mouth
                    landmarks = [
                        [float(face[4]), float(face[5])],
                        [float(face[6]), float(face[7])],
                        [float(face[8]), float(face[9])],
                        [float(face[10]), float(face[11])],
                        [float(face[12]), float(face[13])],
                    ]
                    conf = float(face[14])
                    eye_mid_x = (landmarks[0][0] + landmarks[1][0]) * 0.5
                    yaw = float((landmarks[2][0] - eye_mid_x) / max(1.0, bw))
                    thumb_b64 = None
                    if include_thumbnails:
                        crop = frame_bgr[y : y + bh, x : x + bw]
                        if crop.size > 0:
                            crop_resized = cv2.resize(crop, (112, 112), interpolation=cv2.INTER_AREA)
                            ok, enc = cv2.imencode(".jpg", crop_resized, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
                            if ok:
                                thumb_b64 = "data:image/jpeg;base64," + base64.b64encode(enc.tobytes()).decode("ascii")
                    results.append(
                        DetectedFace(
                            index=idx,
                            bbox=[round(x / w, 4), round(y / h, 4), round(bw / w, 4), round(bh / h, 4)],
                            bbox_px=[x, y, bw, bh],
                            confidence=round(conf, 4),
                            landmarks=landmarks,
                            yaw_estimate=round(yaw, 3),
                            thumbnail_b64=thumb_b64,
                        )
                    )
        else:
            gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
            rects = self._haar.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(48, 48))
            for idx, (x, y, bw, bh) in enumerate(rects):
                x, y, bw, bh = int(x), int(y), int(bw), int(bh)
                # Geometric 5-point estimate when YuNet ONNX isn't loaded
                landmarks = [
                    [x + bw * 0.32, y + bh * 0.38],
                    [x + bw * 0.68, y + bh * 0.38],
                    [x + bw * 0.50, y + bh * 0.56],
                    [x + bw * 0.36, y + bh * 0.76],
                    [x + bw * 0.64, y + bh * 0.76],
                ]
                thumb_b64 = None
                if include_thumbnails:
                    crop = frame_bgr[y : y + bh, x : x + bw]
                    if crop.size > 0:
                        crop_resized = cv2.resize(crop, (112, 112), interpolation=cv2.INTER_AREA)
                        ok, enc = cv2.imencode(".jpg", crop_resized, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
                        if ok:
                            thumb_b64 = "data:image/jpeg;base64," + base64.b64encode(enc.tobytes()).decode("ascii")
                results.append(
                    DetectedFace(
                        index=idx,
                        bbox=[round(x / w, 4), round(y / h, 4), round(bw / w, 4), round(bh / h, 4)],
                        bbox_px=[x, y, bw, bh],
                        confidence=0.82,
                        landmarks=landmarks,
                        yaw_estimate=0.0,
                        thumbnail_b64=thumb_b64,
                    )
                )

        # Sort left-to-right then by area so targetFaceIndex is deterministic
        results.sort(key=lambda f: (f.bbox_px[0], -f.bbox_px[2] * f.bbox_px[3]))
        for i, item in enumerate(results):
            item.index = i
        return results


# Standard 5-point ArcFace alignment template (112x112) scaled to swapper resolution
ARCFACE_DST_112 = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float32,
)


def align_face(image_bgr: np.ndarray, landmarks: list[list[float]], size: int = 128) -> tuple[np.ndarray, np.ndarray]:
    src = np.array(landmarks, dtype=np.float32)
    dst = ARCFACE_DST_112 * (size / 112.0)
    matrix, _ = cv2.estimateAffinePartial2D(src, dst, method=cv2.LMEDS)
    if matrix is None:
        raise ValueError("Unable to compute affine facial alignment matrix.")
    aligned = cv2.warpAffine(image_bgr, matrix, (size, size), borderValue=(0, 0, 0))
    return aligned, matrix


class ONNXFaceSwapProvider:
    """
    Replaceable ONNX Runtime face swap provider.
    Loads user-supplied identity embedder + face swapper ONNX models from MODELS_DIR.
    Never distributes restricted pretrained checkpoints.
    """

    def __init__(self, models_dir: Path, provider_id: str, allow_non_commercial: bool = False) -> None:
        self.models_dir = models_dir
        self.provider_id = provider_id
        license_info = MODEL_REGISTRY.get(provider_id)
        if not license_info:
            raise ValueError(f"Unknown model provider '{provider_id}'.")
        if not license_info.commercial_allowed and not allow_non_commercial:
            raise PermissionError(
                f"Provider '{license_info.name}' uses {license_info.weights_license} weights. "
                "Explicit non-commercial acknowledgment is required or switch to 'custom_onnx'."
            )

        if provider_id == "insightface_inswapper":
            embedder_path = models_dir / "w600k_r50.onnx"
            swapper_path = models_dir / "inswapper_128.onnx"
        else:
            embedder_path = Path(os.getenv("CUSTOM_EMBEDDER_ONNX", str(models_dir / "embedder.onnx")))
            swapper_path = Path(os.getenv("CUSTOM_SWAPPER_ONNX", str(models_dir / "swapper.onnx")))

        if not embedder_path.exists() or not swapper_path.exists():
            raise FileNotFoundError(
                f"Required ONNX model checkpoints not found on inference server: "
                f"embedder='{embedder_path}', swapper='{swapper_path}'. "
                "Place your authorized ONNX weights in MODELS_DIR before running inference."
            )

        providers = get_preferred_ort_providers()
        self.embedder_session = ort.InferenceSession(str(embedder_path), providers=providers)
        self.swapper_session = ort.InferenceSession(str(swapper_path), providers=providers)

        self.embedder_input = self.embedder_session.get_inputs()[0].name
        self.swapper_inputs = [inp.name for inp in self.swapper_session.get_inputs()]
        swap_shape = self.swapper_session.get_inputs()[0].shape
        self.swap_size = int(swap_shape[2]) if isinstance(swap_shape[2], int) else 128

    def extract_identity_embedding(self, source_bgr: np.ndarray, landmarks: list[list[float]]) -> np.ndarray:
        aligned, _ = align_face(source_bgr, landmarks, size=112)
        rgb = cv2.cvtColor(aligned, cv2.COLOR_BGR2RGB).astype(np.float32)
        normed = (rgb - 127.5) / 127.5
        blob = np.transpose(normed, (2, 0, 1))[None, ...]
        emb = self.embedder_session.run(None, {self.embedder_input: blob})[0][0]
        norm = np.linalg.norm(emb)
        return (emb / max(norm, 1e-6)).astype(np.float32)[None, ...]

    def swap_aligned_face(self, aligned_target_bgr: np.ndarray, source_embedding: np.ndarray) -> np.ndarray:
        rgb = cv2.cvtColor(aligned_target_bgr, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        blob = np.transpose(rgb, (2, 0, 1))[None, ...]
        feed: dict[str, Any] = {
            self.swapper_inputs[0]: blob,
            self.swapper_inputs[1]: source_embedding,
        }
        out = self.swapper_session.run(None, feed)[0][0]
        out_hwc = np.transpose(out, (1, 2, 0))
        out_bgr = np.clip(out_hwc * 255.0, 0, 255).astype(np.uint8)
        return cv2.cvtColor(out_bgr, cv2.COLOR_RGB2BGR)


def list_models_metadata(models_dir: Path) -> list[dict[str, Any]]:
    payload = []
    for info in MODEL_REGISTRY.values():
        d = asdict(info)
        if info.id == "opencv_yunet":
            d["weights_present"] = (models_dir / "face_detection_yunet_2023mar.onnx").exists()
        elif info.id == "insightface_inswapper":
            d["weights_present"] = (models_dir / "inswapper_128.onnx").exists() and (models_dir / "w600k_r50.onnx").exists()
        else:
            d["weights_present"] = (
                Path(os.getenv("CUSTOM_SWAPPER_ONNX", str(models_dir / "swapper.onnx"))).exists()
                and Path(os.getenv("CUSTOM_EMBEDDER_ONNX", str(models_dir / "embedder.onnx"))).exists()
            )
        payload.append(d)
    return payload
