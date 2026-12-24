"""M2M AI Ultimate — Authenticated Self-Hosted GPU Worker Bridge.

Exposes:
  - GET  /health       : GPU VRAM probe via nvidia-smi (falls back gracefully when CPU-only)
  - POST /jobs/avatar  : MuseTalk 1.5 / LivePortrait job endpoint (returns honest 501
                         until weights and inference runner are mounted on this host)

Run locally:
  OPEN_WORKER_AUTH_TOKEN=replace-me uvicorn main:app --host 0.0.0.0 --port 8090
"""

from __future__ import annotations

import hmac
import os
import subprocess
import time
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field

app = FastAPI(title="M2M AI Self-Hosted Worker Bridge", version="1.0.0")

AUTH_TOKEN = os.environ.get("OPEN_WORKER_AUTH_TOKEN", "").strip()
AVATAR_WEIGHTS_DIR = Path(os.environ.get("AVATAR_WEIGHTS_DIR", "/models/avatar"))
AVATAR_BACKEND_READY = os.environ.get("AVATAR_BACKEND_READY", "false").lower() == "true"


def verify_bearer(authorization: Optional[str] = Header(default=None)) -> None:
    if not AUTH_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="OPEN_WORKER_AUTH_TOKEN is not configured on the worker host.",
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authorization token.",
        )
    provided = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(provided, AUTH_TOKEN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid worker authorization token.",
        )


def probe_gpu_memory() -> dict:
    """Queries nvidia-smi for GPU name and free/total VRAM in GB."""
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.free,memory.total",
                "--format=csv,noheader,nounits",
            ],
            stderr=subprocess.DEVNULL,
            timeout=3,
            text=True,
        ).strip()
        if not out:
            return {"gpuName": None, "vramFreeGb": None, "vramTotalGb": None}
        first_line = out.splitlines()[0]
        name, free_mb, total_mb = [part.strip() for part in first_line.split(",")[:3]]
        return {
            "gpuName": name,
            "vramFreeGb": round(float(free_mb) / 1024.0, 2),
            "vramTotalGb": round(float(total_mb) / 1024.0, 2),
        }
    except Exception:
        return {"gpuName": None, "vramFreeGb": None, "vramTotalGb": None}


class AvatarJobRequest(BaseModel):
    jobId: str = Field(..., min_length=4, max_length=128)
    modelId: str = Field(..., min_length=2, max_length=64)
    prompt: str = Field(..., min_length=1, max_length=2000)
    aspectRatio: Optional[str] = Field(default="16:9", max_length=16)
    consentVerified: bool = False
    voiceId: Optional[str] = None
    sourceImageUrl: Optional[str] = None


@app.get("/health")
def health() -> dict:
    gpu = probe_gpu_memory()
    weights_present = AVATAR_WEIGHTS_DIR.exists() and any(AVATAR_WEIGHTS_DIR.iterdir())
    return {
        "ok": True,
        "service": "m2m-worker-bridge",
        "timestamp": int(time.time()),
        "avatarReady": bool(AVATAR_BACKEND_READY and weights_present),
        "weightsDirPresent": weights_present,
        **gpu,
    }


@app.post("/jobs/avatar", dependencies=[Depends(verify_bearer)])
def submit_avatar_job(payload: AvatarJobRequest) -> dict:
    if not payload.consentVerified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit likeness/voice consent confirmation is required.",
        )

    weights_present = AVATAR_WEIGHTS_DIR.exists() and any(AVATAR_WEIGHTS_DIR.iterdir())
    if not (AVATAR_BACKEND_READY and weights_present):
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=(
                "Avatar worker bridge is online, but MuseTalk 1.5 / LivePortrait "
                "model weights are not mounted yet. Mount weights into "
                f"{AVATAR_WEIGHTS_DIR} and set AVATAR_BACKEND_READY=true."
            ),
        )

    # Wire your installed MuseTalk / LivePortrait CLI or Python pipeline here.
    # Return a queued status with the worker job ID so M2M AI can poll completion.
    return {
        "status": "queued",
        "workerJobId": f"av_{payload.jobId}",
        "modelId": payload.modelId,
        "message": "Avatar render queued on self-hosted GPU worker.",
    }
