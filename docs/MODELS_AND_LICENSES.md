# FaceForge AI — Open-Source License & Model Audit

FaceForge AI separates **open-source application code** from **model weights**. Always verify both the code license and the weight license before commercial deployment.

## 1. Core Software & Pipeline Dependencies

| Component | Purpose | License | Commercial Use |
| :--- | :--- | :--- | :--- |
| React / TypeScript / Tailwind | Frontend Studio & PWA | MIT | Yes |
| Express / Vite / Multer | Media Inspection & Proxy Server | MIT | Yes |
| FastAPI / Uvicorn / Pydantic | GPU Inference REST & SSE API | MIT | Yes |
| OpenCV (`opencv-python-headless`) | Image Alignment, Blending, Tracking | Apache-2.0 | Yes |
| ONNX Runtime (`onnxruntime-gpu`) | CUDA / CPU Model Execution | MIT | Yes |
| FFmpeg | Video Demuxing, Scaling, H.264/AAC Muxing | LGPL v2.1+ (or GPL if `--enable-gpl` / `libx264` static builds) | Yes (comply with LGPL/GPL terms for binary distribution) |

## 2. Evaluated Face Detection & Swap Models

| Model / Project | Code License | Pretrained Weights License | Bundled? | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **OpenCV Zoo YuNet** (`face_detection_yunet_2023mar.onnx`) | Apache-2.0 | **MIT** | User-placed | Safe for commercial face detection & 5-point landmarks. |
| **MediaPipe Face Landmarker** | Apache-2.0 | **Apache-2.0** | Optional | Safe for commercial 478-point landmark tracking & occlusion estimation. |
| **InsightFace (`buffalo_l` / `inswapper_128.onnx`)** | MIT | **Non-Commercial Research Only** | **No** | Open-source code does NOT grant commercial rights to pretrained checkpoints. Requires explicit UI acknowledgment and user-supplied weights. |
| **FaceFusion** | MIT | Mixed (relies on InsightFace / GFPGAN / CodeFormer weights) | **No** | Evaluated for architecture patterns; pretrained checkpoints inherit upstream non-commercial restrictions. |
| **SimSwap (Official)** | MIT | **Non-Commercial Research Only** | **No** | Evaluated; restricted pretrained weights. |
| **Custom ONNX Provider (`custom_onnx`)** | MIT | **User-Supplied** | **No** | Recommended path for production: load self-trained or commercially licensed ONNX embedder + swapper models via `CUSTOM_EMBEDDER_ONNX` & `CUSTOM_SWAPPER_ONNX`. |

## 3. Compliance Enforcement in Code

1. Restricted checkpoints are **never** downloaded automatically or bundled into the repository.
2. `backend/pipeline/model_provider.py` blocks loading `insightface_inswapper` unless `allow_non_commercial_model=true` is explicitly attested per job.
3. Temporary face images and target videos are never persisted permanently and are deleted automatically after processing or TTL expiration.
