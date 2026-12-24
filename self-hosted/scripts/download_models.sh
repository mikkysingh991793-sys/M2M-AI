#!/usr/bin/env bash
# M2M AI Ultimate — Open-Source Model Downloader
#
# Installs Hugging Face CLI (if missing) and downloads commercial-friendly
# open-source weights into ./models/* matching docker-compose.yml mounts.
#
# Always verify each model's license before commercial SaaS deployment!
#
# Usage:
#   chmod +x scripts/download_models.sh
#   ./scripts/download_models.sh image      # SDXL 1.0 + FLUX.1-schnell
#   ./scripts/download_models.sh video      # LTX-Video + Wan 2.2 (review disk space!)
#   ./scripts/download_models.sh voice      # Faster-Whisper + Piper voice sample
#   ./scripts/download_models.sh llm        # Pull Ollama Llama 3.1 / Qwen 2.5
#   ./scripts/download_models.sh all

set -euo pipefail

TARGET="${1:-help}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODELS_DIR="${ROOT_DIR}/models"

ensure_hf_cli() {
  if ! command -v huggingface-cli >/dev/null 2>&1; then
    echo "Installing huggingface_hub[cli]..."
    python3 -m pip install --upgrade "huggingface_hub[cli]"
  fi
}

download_image() {
  ensure_hf_cli
  mkdir -p "${MODELS_DIR}/comfyui/checkpoints" "${MODELS_DIR}/comfyui/unet" "${MODELS_DIR}/comfyui/clip" "${MODELS_DIR}/comfyui/vae"

  echo "[Image] Downloading SDXL Base 1.0 (CreativeML Open RAIL++-M — commercial OK)..."
  huggingface-cli download stabilityai/stable-diffusion-xl-base-1.0 \
    sd_xl_base_1.0.safetensors \
    --local-dir "${MODELS_DIR}/comfyui/checkpoints"

  echo "[Image] Downloading FLUX.1-schnell FP8 (Apache-2.0 — commercial OK)..."
  huggingface-cli download black-forest-labs/FLUX.1-schnell \
    flux1-schnell.safetensors \
    --local-dir "${MODELS_DIR}/comfyui/unet" || {
      echo "Note: FLUX.1-schnell may require accepting license terms on Hugging Face + HF_TOKEN."
    }
}

download_video() {
  ensure_hf_cli
  mkdir -p "${MODELS_DIR}/comfyui/checkpoints" "${MODELS_DIR}/comfyui/diffusion_models"

  echo "[Video] Downloading LTX-Video 2B (Lightricks Open License — check commercial terms)..."
  huggingface-cli download Lightricks/LTX-Video \
    ltx-video-2b-v0.9.5.safetensors \
    --local-dir "${MODELS_DIR}/comfyui/checkpoints"

  echo "[Video] Optional large models (Wan 2.2 / HunyuanVideo — 15–45 GB each):"
  echo "  huggingface-cli download Wan-AI/Wan2.2-T2V-14B --local-dir ${MODELS_DIR}/comfyui/diffusion_models/wan22"
  echo "  huggingface-cli download tencent/HunyuanVideo --local-dir ${MODELS_DIR}/comfyui/diffusion_models/hunyuan"
}

download_voice() {
  ensure_hf_cli
  mkdir -p "${MODELS_DIR}/whisper" "${MODELS_DIR}/piper"

  echo "[Voice] Pre-caching Faster-Whisper Large v3 Turbo (MIT — commercial OK)..."
  huggingface-cli download Systran/faster-whisper-large-v3-turbo \
    --local-dir "${MODELS_DIR}/whisper/faster-whisper-large-v3-turbo"

  echo "[Voice] Kokoro-82M downloads automatically inside the m2m-kokoro-tts container (Apache-2.0)."
  echo "[Voice] Optional Piper voice download (MIT — commercial OK):"
  echo "  https://huggingface.co/rhasspy/piper-voices"
}

download_llm() {
  if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^m2m-ollama$'; then
    echo "[LLM] Pulling Qwen 2.5 7B Instruct via Ollama (Apache-2.0)..."
    docker exec m2m-ollama ollama pull qwen2.5:7b-instruct
  else
    echo "Start m2m-ollama first with: docker compose up -d ollama"
    echo "Then run: docker exec m2m-ollama ollama pull qwen2.5:7b-instruct"
  fi
}

case "${TARGET}" in
  image) download_image ;;
  video) download_video ;;
  voice) download_voice ;;
  llm)   download_llm ;;
  all)
    download_image
    download_video
    download_voice
    download_llm
    ;;
  *)
    echo "Usage: $0 {image|video|voice|llm|all}"
    exit 1
    ;;
esac

echo "Done. Restart workers with: docker compose restart"
