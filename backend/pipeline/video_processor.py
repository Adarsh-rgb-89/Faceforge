from __future__ import annotations

import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

import cv2
import numpy as np

from .model_provider import DetectedFace, FaceDetector, ONNXFaceSwapProvider, align_face
from .safety import SafetyScreener


@dataclass
class JobProgress:
    job_id: str
    status: str  # queued | processing | encoding | completed | failed | cancelled
    stage: str
    progress_percent: float
    frames_processed: int
    total_frames: int
    fps_rate: float
    eta_seconds: Optional[float]
    elapsed_seconds: float
    estimated_cost_usd: float
    error: Optional[str] = None
    output_path: Optional[str] = None


class TemporalLandmarkSmoother:
    """
    Exponential Moving Average stabilizer for facial bounding boxes and landmarks
    to eliminate frame-to-frame flickering during head rotation and expression changes.
    """

    def __init__(self, alpha: float = 0.65) -> None:
        self.alpha = max(0.1, min(0.95, alpha))
        self.prev_landmarks: Optional[np.ndarray] = None

    def smooth(self, landmarks: list[list[float]]) -> list[list[float]]:
        curr = np.array(landmarks, dtype=np.float32)
        if self.prev_landmarks is None:
            self.prev_landmarks = curr
            return landmarks
        blended = self.alpha * curr + (1.0 - self.alpha) * self.prev_landmarks
        self.prev_landmarks = blended
        return blended.tolist()


def transfer_skin_tone_lab(source_bgr: np.ndarray, target_bgr: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """
    Reinhard LAB color transfer restricted to facial mask pixels so skin tone,
    ambient shadows, and scene lighting match the original video frame naturally.
    """
    valid = mask > 0.25
    if np.count_nonzero(valid) < 32:
        return source_bgr

    src_lab = cv2.cvtColor(source_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    tgt_lab = cv2.cvtColor(target_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)

    out_lab = src_lab.copy()
    for ch in range(3):
        src_vals = src_lab[:, :, ch][valid]
        tgt_vals = tgt_lab[:, :, ch][valid]
        src_mean, src_std = float(np.mean(src_vals)), max(float(np.std(src_vals)), 1e-4)
        tgt_mean, tgt_std = float(np.mean(tgt_vals)), max(float(np.std(tgt_vals)), 1e-4)
        # Blend 75% toward target scene lighting/color statistics
        scaled = (src_lab[:, :, ch] - src_mean) * (tgt_std / src_std) + tgt_mean
        out_lab[:, :, ch] = 0.75 * scaled + 0.25 * src_lab[:, :, ch]

    out_lab = np.clip(out_lab, 0, 255).astype(np.uint8)
    return cv2.cvtColor(out_lab, cv2.COLOR_LAB2BGR)


def build_occlusion_aware_mask(aligned_orig: np.ndarray, aligned_swap: np.ndarray) -> np.ndarray:
    """
    Creates a soft elliptical facial mask combined with gradient/occlusion attenuation
    so hair strands, glasses, or hands passing across the face remain natural.
    """
    h, w = aligned_orig.shape[:2]
    mask = np.zeros((h, w), dtype=np.float32)
    center = (w // 2, int(h * 0.52))
    axes = (int(w * 0.36), int(h * 0.42))
    cv2.ellipse(mask, center, axes, 0, 0, 360, 1.0, -1)

    # Reduce mask weight on extreme luminance outliers (occlusion / harsh shadows)
    diff = np.mean(np.abs(aligned_orig.astype(np.float32) - aligned_swap.astype(np.float32)), axis=2) / 255.0
    occlusion_attenuation = np.clip(1.0 - np.maximum(0.0, diff - 0.42) * 1.4, 0.25, 1.0)
    mask = mask * occlusion_attenuation

    blur_k = max(5, (w // 12) | 1)
    mask = cv2.GaussianBlur(mask, (blur_k, blur_k), 0)
    return np.clip(mask, 0.0, 1.0)


def select_matching_face(
    faces: list[DetectedFace],
    target_face_index: int,
    prev_center: Optional[tuple[float, float]],
) -> Optional[DetectedFace]:
    if not faces:
        return None
    if prev_center is None:
        if 0 <= target_face_index < len(faces):
            return faces[target_face_index]
        return faces[0]

    # Track closest face center across frames to maintain identity lock even if people cross
    best_face = None
    best_dist = 1e9
    for f in faces:
        x, y, bw, bh = f.bbox_px
        cx, cy = x + bw * 0.5, y + bh * 0.5
        dist = (cx - prev_center[0]) ** 2 + (cy - prev_center[1]) ** 2
        if dist < best_dist:
            best_dist = dist
            best_face = f
    return best_face


def process_video_job(
    job_id: str,
    job_dir: Path,
    source_face_path: Path,
    target_video_path: Path,
    detector: FaceDetector,
    swapper: ONNXFaceSwapProvider,
    screener: SafetyScreener,
    target_face_index: int,
    resolution: str,
    preserve_audio: bool,
    temporal_smoothing: float,
    color_transfer: bool,
    ai_disclosure: bool,
    gpu_hourly_rate_usd: float,
    cancel_event: threading.Event,
    on_progress: Callable[[JobProgress], None],
) -> JobProgress:
    start_time = time.time()

    def make_progress(
        status: str,
        stage: str,
        frames_done: int,
        total_frames: int,
        error: Optional[str] = None,
        output_path: Optional[str] = None,
    ) -> JobProgress:
        elapsed = max(0.01, time.time() - start_time)
        fps_rate = frames_done / elapsed if frames_done > 0 else 0.0
        pct = min(100.0, (frames_done / max(1, total_frames)) * 100.0) if status != "completed" else 100.0
        eta = ((total_frames - frames_done) / fps_rate) if fps_rate > 0.1 and total_frames > frames_done else None
        cost = (elapsed / 3600.0) * max(0.0, gpu_hourly_rate_usd)
        return JobProgress(
            job_id=job_id,
            status=status,
            stage=stage,
            progress_percent=round(pct, 1),
            frames_processed=frames_done,
            total_frames=total_frames,
            fps_rate=round(fps_rate, 2),
            eta_seconds=round(eta, 1) if eta is not None else None,
            elapsed_seconds=round(elapsed, 2),
            estimated_cost_usd=round(cost, 5),
            error=error,
            output_path=output_path,
        )

    source_bgr = cv2.imread(str(source_face_path))
    if source_bgr is None:
        raise ValueError("Unable to decode source face image.")

    ok, safety_msg = screener.check_frame(source_bgr)
    if not ok:
        raise ValueError(safety_msg or "Source image blocked by safety policy.")

    src_faces = detector.detect(source_bgr)
    if not src_faces:
        raise ValueError("No face detected in the uploaded source face image.")

    source_embedding = swapper.extract_identity_embedding(source_bgr, src_faces[0].landmarks)

    cap = cv2.VideoCapture(str(target_video_path))
    if not cap.isOpened():
        raise ValueError("Unable to open target video stream.")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = max(1, int(cap.get(cv2.CAP_PROP_FRAME_COUNT)))

    raw_video_out = job_dir / "swapped_raw.mp4"
    final_video_out = job_dir / "output_final.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(raw_video_out), fourcc, fps, (width, height))

    smoother = TemporalLandmarkSmoother(alpha=1.0 - min(0.85, max(0.05, temporal_smoothing)))
    prev_center: Optional[tuple[float, float]] = None
    frames_done = 0

    on_progress(make_progress("processing", "Extracting identity & tracking frames", 0, total_frames))

    try:
        while True:
            if cancel_event.is_set():
                cap.release()
                writer.release()
                prog = make_progress("cancelled", "Cancelled by user", frames_done, total_frames)
                on_progress(prog)
                return prog

            ret, frame = cap.read()
            if not ret:
                break

            # Screen sampled keyframes for NCII safety compliance
            if frames_done % 30 == 0:
                ok_frame, msg = screener.check_frame(frame)
                if not ok_frame:
                    raise ValueError(msg or "Video frame blocked by safety policy.")

            faces = detector.detect(frame)
            target = select_matching_face(faces, target_face_index, prev_center)

            if target is not None:
                x, y, bw, bh = target.bbox_px
                prev_center = (x + bw * 0.5, y + bh * 0.5)
                smoothed_lm = smoother.smooth(target.landmarks)

                aligned_orig, affine_m = align_face(frame, smoothed_lm, size=swapper.swap_size)
                swapped_patch = swapper.swap_aligned_face(aligned_orig, source_embedding)
                mask = build_occlusion_aware_mask(aligned_orig, swapped_patch)

                if color_transfer:
                    swapped_patch = transfer_skin_tone_lab(swapped_patch, aligned_orig, mask)

                inv_m = cv2.invertAffineTransform(affine_m)
                warped_swap = cv2.warpAffine(
                    swapped_patch,
                    inv_m,
                    (width, height),
                    flags=cv2.INTER_LINEAR,
                    borderMode=cv2.BORDER_TRANSPARENT,
                )
                warped_mask = cv2.warpAffine(
                    mask,
                    inv_m,
                    (width, height),
                    flags=cv2.INTER_LINEAR,
                    borderValue=0.0,
                )[:, :, None]

                frame = np.clip(
                    warped_swap.astype(np.float32) * warped_mask + frame.astype(np.float32) * (1.0 - warped_mask),
                    0,
                    255,
                ).astype(np.uint8)

            writer.write(frame)
            frames_done += 1

            if frames_done % 5 == 0 or frames_done == total_frames:
                on_progress(make_progress("processing", "Running GPU face swap inference", frames_done, total_frames))
    finally:
        cap.release()
        writer.release()

    if cancel_event.is_set():
        prog = make_progress("cancelled", "Cancelled by user", frames_done, total_frames)
        on_progress(prog)
        return prog

    on_progress(make_progress("encoding", "Encoding final MP4 with FFmpeg & audio muxing", frames_done, total_frames))

    # Build FFmpeg encode command preserving aspect ratio & audio
    vf_filters = []
    if resolution == "720p":
        vf_filters.append("scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)'")
    elif resolution == "1080p":
        vf_filters.append("scale='if(gt(iw,ih),-2,1080)':'if(gt(iw,ih),1080,-2)'")

    if ai_disclosure:
        vf_filters.append(
            "drawtext=text='AI-GENERATED DISCLOSURE':fontcolor=white@0.72:fontsize=16:box=1:boxcolor=black@0.45:boxborderw=6:x=w-tw-16:y=h-th-16"
        )

    cmd = ["ffmpeg", "-y", "-i", str(raw_video_out)]
    if preserve_audio:
        cmd.extend(["-i", str(target_video_path), "-map", "0:v:0", "-map", "1:a:0?"])
    else:
        cmd.extend(["-map", "0:v:0", "-an"])

    if vf_filters:
        cmd.extend(["-vf", ",".join(vf_filters)])

    cmd.extend(
        [
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            "-metadata",
            "comment=Processed with FaceForge AI (AI-Generated Face Swap)" if ai_disclosure else "comment=FaceForge AI",
            str(final_video_out),
        ]
    )

    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg encoding failed: {proc.stderr[-400:]}")

    # Remove intermediate raw silent video immediately
    if raw_video_out.exists():
        raw_video_out.unlink(missing_ok=True)

    prog = make_progress(
        "completed",
        "Export ready",
        frames_done,
        total_frames,
        output_path=str(final_video_out),
    )
    on_progress(prog)
    return prog
