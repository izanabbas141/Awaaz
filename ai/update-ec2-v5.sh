#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
old=awaaz-whisper
image=awaaz-whisper:regional-v5
converter=awaaz-model-converter:v5
volume=awaaz-regional-models
sudo docker inspect "$old" >/dev/null
echo "Existing MongoDB, Kafka, Redis, Ollama and old Whisper cache will not be deleted."
df -h /
free -h
sudo docker build -t "$image" .
read -r -p "Download or refresh regional models? Already installed models are kept if you answer N. (y/N): " refresh
sudo docker volume create "$volume" >/dev/null
if [[ "$refresh" =~ ^[Yy]$ ]]; then
sudo docker build -f Dockerfile.converter -t "$converter" .
sudo docker run --rm -v "$volume:/models" "$converter" public
echo "Four public regional checkpoints prepared."
read -r -p "Install gated educational Saraiki model now? (y/N): " answer
if [[ "$answer" =~ ^[Yy]$ ]]; then
  sudo docker run --rm -it -v "$volume:/models" "$converter" skr || echo "Saraiki dedicated model not ready; fallback will be disclosed."
fi
fi
backup="awaaz-whisper-backup-$(date +%Y%m%d-%H%M%S)"
sudo docker stop "$old"
if ! sudo docker rename "$old" "$backup"; then sudo docker start "$old"; exit 1; fi
rollback() {
  echo "Restoring previous ASR container."
  sudo docker rm -f "$old" >/dev/null 2>&1 || true
  sudo docker rename "$backup" "$old"
  sudo docker start "$old" >/dev/null
}
trap rollback ERR
sudo docker run -d --name "$old" --restart unless-stopped \
  -p 127.0.0.1:8000:8000 \
  -e WHISPER_MODEL=small -e WHISPER_THREADS=2 -e WHISPER_BEAM=3 \
  -e WHISPER_PRELOAD=1 -e ASR_ALLOW_GENERIC_FALLBACK=1 \
  -v "$volume:/models:ro" -v awaaz-whisper-models:/root/.cache/huggingface "$image"
for i in $(seq 1 60); do
  h="$(curl -fsS --max-time 2 http://127.0.0.1:8000/health || true)"
  if [[ "$h" == *'"loaded":true'* ]]; then
    echo "$h"
    echo "V5 speech service started. Check allDedicated and each language route; old container retained: $backup"
    trap - ERR
    exit 0
  fi
  if [[ "$h" == *'"status":"error"'* ]]; then break; fi
  sleep 3
done
sudo docker logs --tail 20 "$old" || true
rollback
trap - ERR
exit 1
