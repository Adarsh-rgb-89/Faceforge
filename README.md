# FaceForge AI — Open-Source Video Face Swap Platform

FaceForge AI is a mobile-first, open-source video face-swapping studio with a clean dark post-production UI, local FFmpeg/FFprobe media inspection, and a pluggable FastAPI GPU inference backend using ONNX Runtime, OpenCV, and FFmpeg.

> **Important Architecture & Licensing Note**
>
> FaceForge AI does **not** run heavyweight face-swapping neural networks inside the browser or redistribute restricted pretrained checkpoints. Video face-swap inference runs on your connected FastAPI GPU backend (`backend/`), where you supply authorized ONNX checkpoints matching your commercial or research license requirements.

## Key Capabilities

- **Mobile-First PWA Studio**: Installable Progressive Web App built with React, TypeScript, and Tailwind CSS.
- **Local FFprobe & FFmpeg Media Inspection**: Real container validation, codec/FPS/audio detection, and video keyframe extraction via local `ffprobe`/`ffmpeg`.
- **Replaceable Model Provider Architecture**: Swap between commercially licensed custom ONNX models (`custom_onnx`), OpenCV YuNet detection (`MIT`), or user-supplied research models (`insightface_inswapper`, non-commercial only).
- **Temporal Stabilization & Blending**: EMA landmark smoothing to minimize frame-to-frame flicker, occlusion-aware soft masks, and Reinhard LAB skin-tone/lighting transfer.
- **Audio-Preserving Export & AI Disclosure**: FFmpeg H.264 export at 720p, 1080p, or original resolution, preserving original audio and aspect ratio with optional AI-generated disclosure metadata and subtle corner badge.
- **Privacy & Consent First**: Mandatory subject authorization attestation, magic-byte upload verification, automatic TTL temporary file deletion, and zero permanent face storage.

## Repository Structure

```text
├── server.ts                    # Express media inspector + SSRF-safe GPU backend proxy
├── src/                         # React + TypeScript + Tailwind PWA frontend
├── backend/                     # Self-hosted FastAPI GPU inference service
│   ├── main.py                  # FastAPI server, job queue, SSE progress, cleanup
│   ├── pipeline/
│   │   ├── model_provider.py    # Pluggable ONNX Runtime + OpenCV YuNet providers
│   │   ├── video_processor.py   # Temporal smoothing, LAB skin transfer, FFmpeg encode
│   │   └── safety.py            # Magic-byte checks, consent gate, NCII hook, TTL purge
│   ├── Dockerfile               # NVIDIA CUDA 12.4 + cuDNN + FFmpeg image
│   └── requirements.txt
├── docs/
│   ├── API.md                   # Complete REST & SSE API documentation
│   └── MODELS_AND_LICENSES.md   # Component and model checkpoint license audit
├── docker-compose.yml           # Full-stack deployment with NVIDIA GPU passthrough
└── Dockerfile.web               # Production web + Express proxy container
```

## Quick Start (Self-Hosted GPU + Web Studio)

### 1. Prerequisites
- Node.js 20+ and FFmpeg (for web + media proxy)
- Python 3.11+ with NVIDIA CUDA GPU (or Docker + NVIDIA Container Toolkit) for `backend/`

### 2. Run the Web Studio & Express Media Proxy
```bash
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:3000`.

### 3. Run the FastAPI GPU Inference Backend
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export MODELS_DIR=./models
mkdir -p ./models
uvicorn main:app --host 0.0.0.0 --port 8000
```

Or launch both together with Docker Compose:
```bash
docker compose up --build
```

Then open **Settings** in FaceForge AI and connect `http://localhost:8000` (or set `INFERENCE_BACKEND_URL` in `.env`).

## Placing Model Checkpoints

Place your authorized ONNX weights in `MODELS_DIR` (e.g. `./models`):
- **Face Detection (MIT, Commercial-Safe)**: `face_detection_yunet_2023mar.onnx` from OpenCV Zoo.
- **Custom Commercial Swapper (`custom_onnx`)**: `embedder.onnx` + `swapper.onnx` (or set `CUSTOM_EMBEDDER_ONNX` / `CUSTOM_SWAPPER_ONNX`).
- **Research-Only Option (`insightface_inswapper`)**: Requires explicit non-commercial acknowledgment in the UI and user-supplied `w600k_r50.onnx` + `inswapper_128.onnx`.

See [docs/MODELS_AND_LICENSES.md](docs/MODELS_AND_LICENSES.md) for the complete license audit.
