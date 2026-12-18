# FaceForge AI — API Documentation

## Express Media & Proxy API (`/api/*`, Port 3000)

The frontend communicates exclusively with the Express proxy server so inference bearer tokens remain server-side.

- `GET /api/system/capabilities` — Reports local `ffmpeg`/`ffprobe` availability, upload limits, and active temporary file count.
- `GET /api/backend/config` — Returns sanitized backend URL and cost/TTL configuration (never returns `INFERENCE_API_KEY`).
- `POST /api/backend/config` — Updates `backendUrl`, `apiKey`, `gpuHourlyRateUsd`, `ttlMinutes`, and `autoDeleteLocalUploads` with SSRF validation.
- `GET /api/backend/health` — Pings `{INFERENCE_BACKEND_URL}/health` and returns real GPU execution providers and loaded models.
- `POST /api/media/upload-face` — Multipart `file` (`JPEG`/`PNG`/`WebP`). Validates magic bytes and resolution via `ffprobe`.
- `POST /api/media/upload-video` — Multipart `file` (`MP4`/`MOV`). Validates magic bytes, extracts metadata via `ffprobe`, and extracts 4 preview keyframes via `ffmpeg`.
- `DELETE /api/media/:id` — Immediately deletes a temporary upload.
- `POST /api/inference/detect-faces` — Extracts a frame at `timestampSec` and forwards to FastAPI `/api/v1/detect-faces`.
- `POST /api/inference/jobs` — Verifies consent attestation and forwards face + video + swap options to FastAPI `/api/v1/jobs`.
- `GET /api/inference/jobs/:id` — Polls real job status and progress.
- `POST /api/inference/jobs/:id/cancel` — Cancels a running GPU job.
- `GET /api/inference/jobs/:id/result` — Streams final MP4 with `Range` header support.
- `DELETE /api/inference/jobs/:id` — Purges temporary files locally and on the GPU backend.

## FastAPI GPU Inference API (`/api/v1/*`, Port 8000)

All `/api/v1/*` endpoints accept optional `Authorization: Bearer <INFERENCE_API_KEY>`.

- `GET /health` — Reports CUDA availability, ONNX Runtime ExecutionProviders, FFmpeg status, and model registry presence.
- `GET /api/v1/models` — Lists registered model providers, license terms, and whether checkpoints exist in `MODELS_DIR`.
- `POST /api/v1/detect-faces` — Multipart `frame` image; returns bounding boxes, 5-point landmarks, yaw estimates, and 112x112 face crop thumbnails.
- `POST /api/v1/jobs` — Starts asynchronous background video swap job.
- `GET /api/v1/jobs/{job_id}` — Returns `status`, `stage`, `progress_percent`, `frames_processed`, `total_frames`, `fps_rate`, `eta_seconds`, `elapsed_seconds`, and `estimated_cost_usd`.
- `GET /api/v1/jobs/{job_id}/events` — Server-Sent Events (SSE) progress stream.
- `POST /api/v1/jobs/{job_id}/cancel` — Signals cancellation flag; worker aborts and deletes source uploads.
- `GET /api/v1/jobs/{job_id}/result` — Downloads/streams completed MP4.
- `DELETE /api/v1/jobs/{job_id}` — Deletes job directory immediately.
