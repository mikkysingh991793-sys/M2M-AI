# M2M AI Ultimate — Self-Hosted GPU Deployment Guide

This guide deploys the **zero-API-key, open-source GPU worker stack** that connects to M2M AI's `/api/open-ai/*` backend gateway.

> **Important honesty note:** Google AI Studio and Firebase Hosting do **not** provide GPUs for open-source diffusion, video, avatar, or TTS inference. Without a connected GPU worker, M2M AI transparently displays **`WORKER OFFLINE`** for GPU-only models while keeping all **Local Browser (Free)** studios (Canvas Image Generator/Editor, Free Motion Video Renderer, Canvas Talking Avatar, Web Speech Multilingual TTS, Mic Recorder, and M2M Photo/Video Editors) 100% functional today.

---

## 1. Directory Layout

```text
self-hosted/
├── docker-compose.yml            # ComfyUI, Kokoro-82M, Faster-Whisper, Ollama, Redis, Worker Bridge
├── worker/
│   ├── Dockerfile                # Container image for the authenticated FastAPI bridge
│   ├── main.py                   # /health VRAM probe & consent-gated /jobs/avatar endpoint
│   └── requirements.txt
├── scripts/
│   └── download_models.sh        # Hugging Face downloader for open-source weights
├── models/                       # Created automatically on download (mount big NVMe volume)
└── outputs/                      # Generated artifacts served through M2M AI's proxy
```

---

## 2. Recommended GPU Hardware & VRAM Table

| Tier | Models Enabled | Minimum GPU | VRAM | Disk | Est. Cloud Cost/hr |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Starter (Voice + Image)** | SDXL 1.0, Kokoro-82M, Faster-Whisper, Ollama 7B | RTX 4090 / L4 | 24 GB | 150 GB NVMe | $0.40 – $0.80 |
| **Creator (+ Fast Image & Short Video)** | FLUX.1-schnell FP8, SDXL 1.0, LTX-Video 2B, Kokoro, Whisper | A10G / L40S / RTX 4090 | 24–48 GB | 250 GB NVMe | $0.75 – $1.60 |
| **Pro (+ Wan 2.2 / Avatars)** | Wan 2.2 T2V, LTX-Video, FLUX.1-schnell, MuseTalk 1.5, LivePortrait | A100 80GB / L40S | 48–80 GB | 500 GB NVMe | $1.50 – $2.80 |
| **Enterprise (Full Cinema)** | HunyuanVideo 13B + Wan 2.2 + multi-worker queue | 2× A100 / H100 | 80 GB+ each | 1 TB NVMe | $3.00 – $6.00 |

---

## 3. Unit Economics (Matching M2M AI Plans)

Estimated average GPU inference cost at $1.00/hr (L40S / spot A100):
- **SDXL 1.0 image (1024×1024, ~6s)**: ~$0.0017 / image
- **FLUX.1-schnell image (4-step, ~5s)**: ~$0.0014 / image
- **LTX-Video 5s clip (~45s)**: ~$0.0125 / clip
- **Wan 2.2 5s clip (~180s)**: ~$0.050 / clip
- **Kokoro-82M TTS (60s audio, ~2s)**: ~$0.0006 / minute
- **Faster-Whisper transcription (60s audio, ~3s)**: ~$0.0008 / minute

Keep **Free** tier mostly on **Local Browser (Free)** models plus a small monthly GPU credit allowance so infrastructure costs stay predictable across Free, Basic (₹199/mo), Pro (₹499/mo), and Ultimate (₹999/mo).

---

## 4. Quick Start

```bash
cd self-hosted
export OPEN_WORKER_AUTH_TOKEN="$(openssl rand -hex 32)"

# Download commercial-friendly models
chmod +x scripts/download_models.sh
./scripts/download_models.sh image
./scripts/download_models.sh voice

# Start containers
docker compose up -d

# Verify health
curl http://127.0.0.1:8090/health
curl http://127.0.0.1:8188/system_stats
curl http://127.0.0.1:8880/v1/models
```

Expose endpoints only behind a **TLS reverse proxy (Caddy / Nginx / Cloudflare Tunnel)** or a **private VPN / WireGuard mesh** with firewall rules permitting only your M2M AI backend server IP.

---

## 5. Connecting to M2M AI Backend (`.env`)

Set these server-side variables (never prefix with `VITE_`):

```env
COMFYUI_BASE_URL=https://comfy.your-gpu-domain.com
COMFYUI_FLUX_MODEL=flux1-schnell.safetensors
COMFYUI_SDXL_MODEL=sd_xl_base_1.0.safetensors
OPEN_TTS_BASE_URL=https://tts.your-gpu-domain.com
OPEN_WHISPER_BASE_URL=https://whisper.your-gpu-domain.com
OPEN_AVATAR_BASE_URL=https://worker.your-gpu-domain.com
OPEN_LLM_BASE_URL=https://llm.your-gpu-domain.com
OPEN_LLM_MODEL=qwen2.5:7b-instruct
OPEN_WORKER_AUTH_TOKEN=<same secret token as worker host>
ALLOW_PRIVATE_GPU_WORKERS=false
```

> Set `ALLOW_PRIVATE_GPU_WORKERS=true` **only** when your M2M AI backend and GPU worker share a trusted private VPC/WireGuard network. Cloud metadata IPs (`169.254.169.254`, `metadata.google.internal`) remain blocked unconditionally.

---

## 6. Security & Compliance Checklist

- Keep **Firebase App Check**, **Firebase Auth**, and existing hardened `firestore.rules` enabled.
- Enforce **explicit likeness & voice consent** before submitting face-animation or voice-cloning jobs.
- Review each downloaded model's license badge inside **Model Library** (`Commercial OK` vs `Check/Non-Commercial`) before exposing it on paid plans.
- Run `docker compose pull` periodically and monitor VRAM / queue depth inside **Admin Workers**.
