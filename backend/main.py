from __future__ import annotations

import asyncio
import json
import os
import subprocess
import threading
import uuid
from dataclasses import asdict
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
import onnxruntime as ort
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sse_starlette.sse import EventSourceResponse

from pipeline.model_provider import (
    FaceDetector,
    ONNXFaceSwapProvider,
    get_preferred_ort_providers,
    list_models_metadata,
)
from pipeline.safety import (
    ALLOWED_IMAGE_MAGIC,
    ALLOWED_VIDEO_MAGIC,
    SafetyScreener,
    TempWorkspaceManager,
    sniff_magic_bytes,
    validate_consent,
)
from pipeline.video_processor import JobProgress, process_video_job

MODELS_DIR = Path(os.getenv("MODELS_DIR", "/models"))
TEMP_DIR = Path(os.getenv("TEMP_DIR", "/tmp/faceforge-jobs"))
API_KEY = os.getenv("INFERENCE_API_KEY", "").strip()
TTL_SECONDS = int(os.getenv("TEMP_FILE_TTL_MINUTES", "30")) * 60

MODELS_DIR.mkdir(parents=True, exist_ok=True)
workspace_mgr = TempWorkspaceManager(TEMP_DIR, ttl_seconds=TTL_SECONDS)
detector = FaceDetector(MODELS_DIR)
screener = SafetyScreener()

jobs_lock = threading.Lock()
jobs_state: dict[str, JobProgress] = {}
job_cancel_events: dict[str, threading.Event] = {}
job_dirs: dict[str, Path] = {}

app = FastAPI(
    title="FaceForge AI Inference Backend",
    version="1.0.0",
    description="Open-source GPU-accelerated video face swap inference API using ONNX Runtime, OpenCV, and FFmpeg.",
)

allowed_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


def verify_bearer(authorization: Optional[str] = Header(default=None)) -> None:
    if not API_KEY:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token.")
    token = authorization[len("Bearer ") :].strip()
    if token != API_KEY:
        raise HTTPException(status_code=403, detail="Invalid inference API key.")


def background_reaper() -> None:
    import time

    while True:
        time.sleep(60)
        with jobs_lock:
            active_ids = {
                jid for jid, st in jobs_state.items() if st.status in ("queued", "processing", "encoding")
            }
        workspace_mgr.sweep_expired(active_ids)


threading.Thread(target=background_reaper, daemon=True).start()


@app.get("/health")
def health() -> dict:
    providers = get_preferred_ort_providers()
    ffmpeg_ok = False
    try:
        res = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True, timeout=3)
        ffmpeg_ok = res.returncode == 0
    except Exception:
        ffmpeg_ok = False

    return {
        "status": "ok",
        "gpu_accelerated": "CUDAExecutionProvider" in providers,
        "execution_providers": providers,
        "detector": detector.active_backend_name,
        "ffmpeg_available": ffmpeg_ok,
        "models": list_models_metadata(MODELS_DIR),
    }


@app.get("/api/v1/models", dependencies=[Depends(verify_bearer)])
def get_models() -> dict:
    return {"models": list_models_metadata(MODELS_DIR)}


@app.post("/api/v1/detect-faces", dependencies=[Depends(verify_bearer)])
async def detect_faces(frame: UploadFile = File(...)) -> dict:
    raw = await frame.read()
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Unable to decode uploaded image frame.")

    faces = detector.detect(img, include_thumbnails=True)
    return {
        "detector": detector.active_backend_name,
        "count": len(faces),
        "faces": [asdict(f) for f in faces],
    }


@app.post("/api/v1/jobs", dependencies=[Depends(verify_bearer)])
async def create_job(
    source_face: UploadFile = File(...),
    target_video: UploadFile = File(...),
    target_face_index: int = Form(0),
    resolution: str = Form("1080p"),
    preserve_audio: bool = Form(True),
    temporal_smoothing: float = Form(0.65),
    color_transfer: bool = Form(True),
    ai_disclosure: bool = Form(True),
    model_provider: str = Form("custom_onnx"),
    consent_confirmed: bool = Form(False),
    authorization_type: str = Form(""),
    allow_non_commercial_model: bool = Form(False),
    gpu_hourly_rate_usd: float = Form(0.45),
) -> dict:
    try:
        validate_consent(consent_confirmed, authorization_type)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    job_id = str(uuid.uuid4())
    job_dir = workspace_mgr.create_job_dir(job_id)

    face_path = job_dir / "source_face.bin"
    video_path = job_dir / "target_video.bin"

    try:
        with open(face_path, "wb") as f:
            f.write(await source_face.read())
        with open(video_path, "wb") as f:
            f.write(await target_video.read())

        if sniff_magic_bytes(face_path) not in ALLOWED_IMAGE_MAGIC:
            raise HTTPException(status_code=400, detail="Invalid source face image file.")
        if sniff_magic_bytes(video_path) not in ALLOWED_VIDEO_MAGIC:
            raise HTTPException(status_code=400, detail="Invalid target video file (MP4/MOV required).")

        swapper = ONNXFaceSwapProvider(
            MODELS_DIR,
            provider_id=model_provider,
            allow_non_commercial=allow_non_commercial_model,
        )
    except PermissionError as exc:
        workspace_mgr.delete_job_dir(job_dir)
        raise HTTPException(status_code=403, detail=str(exc))
    except FileNotFoundError as exc:
        workspace_mgr.delete_job_dir(job_dir)
        raise HTTPException(status_code=422, detail=str(exc))
    except HTTPException:
        workspace_mgr.delete_job_dir(job_dir)
        raise
    except Exception as exc:
        workspace_mgr.delete_job_dir(job_dir)
        raise HTTPException(status_code=500, detail=str(exc))

    cancel_event = threading.Event()
    initial = JobProgress(
        job_id=job_id,
        status="queued",
        stage="Queued for GPU inference",
        progress_percent=0.0,
        frames_processed=0,
        total_frames=0,
        fps_rate=0.0,
        eta_seconds=None,
        elapsed_seconds=0.0,
        estimated_cost_usd=0.0,
    )

    with jobs_lock:
        jobs_state[job_id] = initial
        job_cancel_events[job_id] = cancel_event
        job_dirs[job_id] = job_dir

    def update_state(prog: JobProgress) -> None:
        with jobs_lock:
            jobs_state[job_id] = prog

    def run_worker() -> None:
        try:
            process_video_job(
                job_id=job_id,
                job_dir=job_dir,
                source_face_path=face_path,
                target_video_path=video_path,
                detector=detector,
                swapper=swapper,
                screener=screener,
                target_face_index=target_face_index,
                resolution=resolution,
                preserve_audio=preserve_audio,
                temporal_smoothing=temporal_smoothing,
                color_transfer=color_transfer,
                ai_disclosure=ai_disclosure,
                gpu_hourly_rate_usd=gpu_hourly_rate_usd,
                cancel_event=cancel_event,
                on_progress=update_state,
            )
        except Exception as exc:
            with jobs_lock:
                prev = jobs_state.get(job_id)
                jobs_state[job_id] = JobProgress(
                    job_id=job_id,
                    status="failed",
                    stage="Processing failed",
                    progress_percent=prev.progress_percent if prev else 0.0,
                    frames_processed=prev.frames_processed if prev else 0,
                    total_frames=prev.total_frames if prev else 0,
                    fps_rate=0.0,
                    eta_seconds=None,
                    elapsed_seconds=prev.elapsed_seconds if prev else 0.0,
                    estimated_cost_usd=prev.estimated_cost_usd if prev else 0.0,
                    error=str(exc),
                )
        finally:
            # Always delete input source face and source video immediately after processing
            face_path.unlink(missing_ok=True)
            video_path.unlink(missing_ok=True)

    threading.Thread(target=run_worker, daemon=True).start()
    return asdict(initial)


@app.get("/api/v1/jobs/{job_id}", dependencies=[Depends(verify_bearer)])
def get_job(job_id: str) -> dict:
    with jobs_lock:
        prog = jobs_state.get(job_id)
    if not prog:
        raise HTTPException(status_code=404, detail="Job not found.")
    data = asdict(prog)
    data.pop("output_path", None)
    return data


@app.get("/api/v1/jobs/{job_id}/events", dependencies=[Depends(verify_bearer)])
async def stream_job_events(job_id: str):
    async def event_gen():
        while True:
            with jobs_lock:
                prog = jobs_state.get(job_id)
            if not prog:
                yield {"event": "error", "data": json.dumps({"error": "Job not found"})}
                break
            payload = asdict(prog)
            payload.pop("output_path", None)
            yield {"event": "progress", "data": json.dumps(payload)}
            if prog.status in ("completed", "failed", "cancelled"):
                break
            await asyncio.sleep(0.5)

    return EventSourceResponse(event_gen())


@app.post("/api/v1/jobs/{job_id}/cancel", dependencies=[Depends(verify_bearer)])
def cancel_job(job_id: str) -> dict:
    with jobs_lock:
        ev = job_cancel_events.get(job_id)
        prog = jobs_state.get(job_id)
    if not ev or not prog:
        raise HTTPException(status_code=404, detail="Job not found.")
    ev.set()
    return {"job_id": job_id, "cancelling": True}


@app.get("/api/v1/jobs/{job_id}/result", dependencies=[Depends(verify_bearer)])
def download_job_result(job_id: str):
    with jobs_lock:
        prog = jobs_state.get(job_id)
    if not prog or prog.status != "completed" or not prog.output_path:
        raise HTTPException(status_code=404, detail="Completed output video not available.")
    out_file = Path(prog.output_path)
    if not out_file.exists():
        raise HTTPException(status_code=404, detail="Output file expired or deleted.")
    return FileResponse(
        path=str(out_file),
        media_type="video/mp4",
        filename=f"faceforge_{job_id[:8]}.mp4",
    )


@app.delete("/api/v1/jobs/{job_id}", dependencies=[Depends(verify_bearer)])
def delete_job(job_id: str) -> dict:
    with jobs_lock:
        ev = job_cancel_events.pop(job_id, None)
        if ev:
            ev.set()
        jobs_state.pop(job_id, None)
        jdir = job_dirs.pop(job_id, None)
    if jdir:
        workspace_mgr.delete_job_dir(jdir)
    return {"deleted": True, "job_id": job_id}
