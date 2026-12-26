# V4 — Regional voice recognition (Windows + existing EC2)

## What is new
The five language choices route to separate language-adapted small models (INT8 CPU). Punjabi targets Pakistani Shahmukhi, not Hindi/Devanagari; Saraiki is its own fine-tuned weights, not just the previous Punjabi proxy. Punjabi and Saraiki models use the Urdu decoder control token as specified by their model authors. That token does not mean they use the generic Urdu checkpoint. One model stays resident at a time; repeated commands in the same language reuse it. Changing languages has a model-loading cost. No latency or accuracy guarantee before measurements.

| Selected language | Dedicated checkpoint | Decoder token | License |
|---|---|---|---|
| Urdu | [khawajaaliarshad/whisper-small-urdu](https://huggingface.co/khawajaaliarshad/whisper-small-urdu) | ur | Apache-2.0 |
| Punjabi | [Ghost3454/translynx-pakistani-punjabi-whisper-small](https://huggingface.co/Ghost3454/translynx-pakistani-punjabi-whisper-small) | ur | Apache-2.0 |
| Pashto | [mibarhim/whisper-small-pashto](https://huggingface.co/mibarhim/whisper-small-pashto) | ps | Apache-2.0 |
| Sindhi | [dvm14/whisper-small-sindhi](https://huggingface.co/dvm14/whisper-small-sindhi) | sd | Apache-2.0 |
| Saraiki | [themohal/saraiki-whisper-small](https://huggingface.co/themohal/saraiki-whisper-small) by Muhammad Farjad Ali Raza | ur | CC BY-NC 4.0, gated |

The user must personally request and accept access to the Saraiki model (educational/noncommercial only, attribution, no redistribution without permission, consented recordings). Use a private read token with access to this repository. NEVER send your token, SSH private key or .env.local in chat. A token is entered in the EC2 converter's hidden prompt and is not saved by the installer. This combination is not a fully commercially open-source model suite. Model weights are not included in the ZIP.

## Steps
1. Stop only the existing Node server (Ctrl+C in its terminal). Keep MongoDB data, the replica-set process and your existing .env.local. Backup the code directory before extracting.
2. Extract the flat ZIP into the existing `awaaz-business` folder, not into its parent and not into a second nested folder. Preserve .env.local; no fresh config initialization is needed.
3. Open VS Code terminal in that directory, run `npm ci` then `npm test`.
4. On Hugging Face, visit the Saraiki model page, personally read and accept the conditions and request access. Once approved, create a read token on https://huggingface.co/settings/tokens. If access is not granted, skip Saraiki installation; its route remains explicitly labelled proxy-fallback, not dedicated.
5. Confirm the existing EC2 instance is running and you have its current public DNS/IP. Review the instance free disk and credit usage first. Reuse existing SSH key. Run ` .\upgrade-aws-v4.bat` from the project terminal. Enter current hostname (no user prefix) and your SSH key passphrase when prompted. This uploads only AI source files and runs the EC2 script; no new instance or new network rules are necessary. Model download and CPU conversion can take several minutes or longer, and consume several GB of disk/network; allow sufficient free space (recommend at least 10 GB free on the existing 30 GB instance).
6. The script prepares the four public models sequentially, then optionally offers Saraiki. If authorized, type y, then enter the read token at the hidden prompt. If skipped, the system runs with explicit Saraiki fallback. The old ASR container stays available until models are prepared. It is retained as a stopped rollback backup on successful update, and restarted on failed readiness. Never delete unrelated services or database volumes.
7. Keep your dedicated SSH tunnel open in a separate terminal. For this project's previous DNS the command was:

```powershell
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -i "$env:USERPROFILE\.ssh\awaaz-aws" -L 127.0.0.1:6379:127.0.0.1:6379 -L 127.0.0.1:29092:127.0.0.1:29092 -L 127.0.0.1:18000:127.0.0.1:8000 -L 127.0.0.1:11434:127.0.0.1:11434 ec2-user@CURRENT_EC2_DNS
```

Replace CURRENT_EC2_DNS with the actual current hostname. Do not close this terminal while running Awaaz. Never expose Redis/Kafka/Ollama/ASR directly to the internet.

8. In another project terminal, ensure .env.local still has the existing Mongo URL (previously port 27018) and ASR_URL=http://127.0.0.1:18000. If necessary edit just that line in VS Code; preserve other values and secrets. Run:
```powershell
npm run check:mongo
npm run check:voice
npm run start:mongo -- --live
```
Wait for event started. Open http://localhost:3000.

## Verification
`npm run check:voice` must show all five `dedicated` and `allDedicated: true` to verify installed model routes (the installer smoke-loads each converted checkpoint). This alone does NOT prove the accuracy of actual microphone commands. A fallback is never labelled dedicated. The dashboard shows selected voice model status, and the server logs model route and pipeline timing without raw utterances.

Speak these short commands separately while selecting their own language:
- Urdu: آج کتنی فروخت ہوئی؟
- Punjabi: اج کنی وکری ہوئی؟
- Pashto: نن څومره خرڅلاو وشو؟
- Sindhi: اڄ ڪيترو وڪرو ٿيو؟
- Saraiki: اڄ کنی وکری ہوئی؟

Next test create customer, invoice, record payment, apply discount, stock, reminders and reports in each language. Confirm accurate preview before any financial change. Verify customer portal under the correct registered phone, then visit MongoDB Compass using the existing replica-set URL to see persisted records. Only record consenting speakers. For an actual evaluation, use ai/evaluation-manifest.json and your audio recordings; npm run evaluate reports per-language WER, intent, slots and latency. No real audio recordings were supplied for this release and no live model conversion/inference was performed in the development environment.

## Technical notes
- Transformers model snapshots are limited to safetensors and processor/config files; no remote code or pickle model weights. The installer converts with CTranslate2 and retains commit revision, license, and model identity in the local registry. Downloads happen directly from HF to your EC2 machine; gated weights are not redistributed. Docker and external model compatibility require a live run.
- Dedicated models are persisted in `awaaz-regional-models`; the previous base cache and other data stay untouched.
- On a later Saraiki approval, re-run the same launcher; already converted models are reused. Under incomplete installation, generic/native fallback and Saraiki proxy are shown explicitly. For strict no-fallback deployment use ASR_ALLOW_GENERIC_FALLBACK=0 on the ASR container; missing language returns service-unavailable. 
- The regular compose profile mounts its own regional_models volume and otherwise uses generic fallback until prepared. The supplied upgrade launcher is for the user's existing standalone EC2 Docker containers.
- Existing dev OTP, owner review, WebSocket/poll synchronization, text/form correction, Kafka, Redis, and MongoDB transaction path remain unchanged. Payment recording is accounting, not money transfer; reminders are in-app, not external SMS.
