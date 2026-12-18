from __future__ import annotations

import os
import shutil
import threading
import time
from pathlib import Path
from typing import Optional

import numpy as np


ALLOWED_IMAGE_MAGIC = ("jpeg", "png", "webp")
ALLOWED_VIDEO_MAGIC = ("mp4_mov",)


def sniff_magic_bytes(file_path: Path) -> str:
    with open(file_path, "rb") as f:
        header = f.read(16)
    if len(header) < 8:
        return "unknown"
    if header[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if header[:4] == b"\x89PNG":
        return "png"
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "webp"
    if header[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free"):
        return "mp4_mov"
    return "unknown"


def validate_consent(consent_confirmed: bool, authorization_type: str) -> None:
    if not consent_confirmed:
        raise ValueError("Explicit subject authorization and consent attestation is required.")
    if not authorization_type or not authorization_type.strip():
        raise ValueError("Authorization type must be specified (e.g., self_portrait, written_release, synthetic_actor).")


class SafetyScreener:
    """
    Pluggable safety screening gate to block non-consensual intimate imagery (NCII)
    and enforce upload hygiene. When an open-source classifier (e.g. NudeNet) is
    installed in the GPU container, frames can be screened prior to swap inference.
    """

    def __init__(self) -> None:
        self.enabled = os.getenv("ENABLE_NSFW_SCREENING", "true").lower() == "true"
        self._classifier = None
        if self.enabled:
            try:
                from nudenet import NudeDetector  # type: ignore
                self._classifier = NudeDetector()
            except ImportError:
                self._classifier = None

    def check_frame(self, image_bgr: np.ndarray) -> tuple[bool, Optional[str]]:
        if not self.enabled or self._classifier is None:
            return True, None
        detections = self._classifier.detect(image_bgr)
        blocked_labels = {
            "FEMALE_BREAST_EXPOSED",
            "FEMALE_GENITALIA_EXPOSED",
            "MALE_GENITALIA_EXPOSED",
            "ANUS_EXPOSED",
        }
        for det in detections:
            if det.get("class") in blocked_labels and float(det.get("score", 0.0)) >= 0.55:
                return False, "Upload blocked by safety policy (explicit/intimate imagery is prohibited)."
        return True, None


class TempWorkspaceManager:
    """Manages temporary job directories and guarantees automatic deletion."""

    def __init__(self, base_dir: Path, ttl_seconds: int = 1800) -> None:
        self.base_dir = base_dir.resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.ttl_seconds = max(300, ttl_seconds)
        self._lock = threading.Lock()

    def create_job_dir(self, job_id: str) -> Path:
        safe_name = "".join(c for c in job_id if c.isalnum() or c in ("-", "_"))
        job_dir = (self.base_dir / safe_name).resolve()
        if not str(job_dir).startswith(str(self.base_dir) + os.sep):
            raise ValueError("Invalid job directory path")
        job_dir.mkdir(parents=True, exist_ok=True)
        return job_dir

    def delete_job_dir(self, job_dir: Path) -> None:
        try:
            resolved = job_dir.resolve()
            if str(resolved).startswith(str(self.base_dir) + os.sep) and resolved.exists():
                shutil.rmtree(resolved, ignore_errors=True)
        except Exception:
            pass

    def sweep_expired(self, active_job_ids: set[str]) -> int:
        removed = 0
        now = time.time()
        with self._lock:
            for entry in self.base_dir.iterdir():
                if not entry.is_dir():
                    continue
                if entry.name in active_job_ids:
                    continue
                age = now - entry.stat().st_mtime
                if age > self.ttl_seconds:
                    shutil.rmtree(entry, ignore_errors=True)
                    removed += 1
        return removed
