# Awaaz Business v3 — faster multilingual command pipeline
**For the existing Windows laptop + AWS EC2 installation.** The ZIP is extracted directly into the existing awaaz-business directory, not into its parent. This is a code upgrade, not a trained Saraiki or Pashto acoustic model.

## Step 1 — preserve your installation and upgrade the project

Save the ZIP to Downloads. In your existing Awaaz Node terminal press Ctrl+C. Leave the local MongoDB process and SSH tunnel running. In a new VS Code PowerShell terminal:
```powershell
cd "C:\Users\YOUR_NAME\Desktop\SEMESTER 6\AWT\project\awaaz-business"
$zip = "$env:USERPROFILE\Downloads\Awaaz_Business_v3.zip"
if (!(Test-Path $zip)) { throw "Download Awaaz_Business_v3.zip first." }
$backup = Join-Path (Split-Path (Get-Location).Path -Parent) ("awaaz-v2-backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backup | Out-Null
Copy-Item .\src,.\public,.\ai,.\scripts,.\tests,.\docs,.\package.json,.\package-lock.json,.\README.md -Destination $backup -Recurse
Expand-Archive $zip -DestinationPath . -Force
if (!(Test-Path .\node_modules)) { npm ci }
npm test
npm run check:mongo
```
Expect all 22 automated tests to pass and MongoDB writable. No secret files, data directory, private key, node_modules or real audio are packaged. Your existing .env.local and MongoDB remain unchanged. If the private config is missing, stop and recover the existing one rather than resetting the database.

## Step 2 — update only the EC2 speech service
This step is essential for the new ASR settings and real service health. The Node upgrade alone improves command interpretation but cannot change the microphone's transcription. Use the **current** EC2 public DNS (the example below is the last DNS you supplied). Keep your existing SSH tunnel on a separate terminal. In VS Code **PowerShell**:
```powershell
scp -i "$env:USERPROFILE\.ssh\awaaz-aws" .\ai\server.py .\ai\Dockerfile .\ai\requirements.txt .\ai\update-ec2.sh ec2-user@CURRENT_EC2_DNS:~/awaaz-ai/
```
Enter your SSH key passphrase when asked. If connection is refused or timed out, verify EC2 is running, DNS has not changed, and its security group permits SSH only from your IP. Never open ports 6379, 29092, 8000 or 11434 to the public internet.

Then in the **EC2 browser terminal** (not Windows):
```bash
cd ~/awaaz-ai
bash update-ec2.sh
```
The script builds before stopping the old ASR, retains the old stopped container, uses the existing model volume, binds to loopback, preloads Small, and restores the previous container if startup fails. Redis, Kafka, Ollama and MongoDB are not touched. Wait until it reports loaded:true and the previous container is retained. Do not delete the previous container until live voice tests succeed. If needed, manually roll back by stopping/removing ONLY the new awaaz-whisper container, renaming the listed backup back to awaaz-whisper and starting it. The shared model volume is retained.

## Step 3 — verify SSH tunnel and start V3

If your existing SSH tunnel is not running, create it in a **separate PowerShell terminal** and leave it open:
```powershell
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -i "$env:USERPROFILE\.ssh\awaaz-aws" -L 127.0.0.1:6379:127.0.0.1:6379 -L 127.0.0.1:29092:127.0.0.1:29092 -L 127.0.0.1:18000:127.0.0.1:8000 -L 127.0.0.1:11434:127.0.0.1:11434 ec2-user@CURRENT_EC2_DNS
```
Use current DNS if different. In the project terminal:
```powershell
Invoke-RestMethod http://127.0.0.1:18000/health
npm run start:mongo -- --live
```
Wait until the server logs event started. Open http://localhost:3000 in Chrome and press Ctrl+F5. In another terminal check:
```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
```
Expected: mode services, storage mongodb, eventBus kafka, cache redis, voice available, voiceModel small, ai available. (The API now probes the live AI services; available means reachable/model present, not proven transcription accuracy.) Use the latest terminal OTP for the chosen owner/customer number. If voice says warming, wait and retry. If the launcher says port 3000 occupied, stop only the old Awaaz node process per docs/UPGRADE_WINDOWS.md.

## Step 4 — validate and measure real voice
The common reports don't affect data until confirmed:
- Urdu: آج کتنی فروخت ہوئی ہے؟
- Punjabi: اج کنی وکری ہوئی اے؟
- Pashto: نن څومره خرڅلاو وشو؟
- Sindhi: اڄ ڪيترو وڪرو ٿيو؟
- Saraiki: اڄ کنی وکری ہوئی؟

Choose language before pressing the microphone, wait briefly, speak in a clear natural voice, then press again. Review name/number and confirm. Command history displays elapsed pipeline seconds; the server emits ai_pipeline with language, method, asrMs, interpretMs and totalMs, without logging raw voice transcripts or phone numbers. A rule hit does not call Qwen. A fallback uses one model request. Confirmed mutations retain the existing transactional MongoDB and customer inbox behavior. Use a separate test business and fictional phone numbers to test invoices, payments and discounts.

For live Mongo verification in a second PowerShell terminal run `npm run test:mongo`. It uses an isolated temporary database. For audio evaluation, record consenting speakers reading the 65 prompts in ai/evaluation-manifest.json and save each recording at its specified path, e.g. ai/recordings/pa/sales.webm. Include at least 10 real clips for each language and three non-example commands per the rubric. Do not use real customer numbers. Run:
```powershell
node .\ai\evaluate.js | Set-Content -Encoding utf8 .\evidence\v3-real-audio-results.json
```
The evaluator uses private .env.local, reports WER, intent scores, exact slots, p50/p95 pipeline latency, and leaves unrecorded cases missing, not successful. Keep recordings/results private unless consent permits sharing. It does not execute business operations. The original v2 report/diagrams are historical; final report must incorporate actual V3 results.

## Design choices and limits
- Small int8 stays on CPU, beam 3 instead of 5 and one decode pass; lower beam can reduce accuracy, so compare real clips. If needed set beam 5 in the EC2 update script and rerun; Saraiki uses Punjabi acoustic proxy by default, not a trained Saraiki model.
- Direct anchored rules cover the supplied common commands for all 5 languages, regional digits, safe mixed English phone words, supported last-amount corrections and combined actions. Punjabi/Saraiki accept supported Devanagari and Gurmukhi grammar. Original names are not silently transliterated or guessed. For a mismatched name choose the existing customer from the same business, or correct it before confirmation.
- Non-rule text uses Qwen3 4B, one call for English meaning and validated intent. Rules render a canonical English semantic meaning directly (not literal sentence translation). Strict schema and literal-value grounding reject invented contact details and unsupported amounts. This may increase clarification for uncommon phrasing; it cannot recover phonetic content lost by ASR.
- No new paid model/API, no medium model download, no DB migration. No guarantee of equivalent Urdu accuracy, lower end-to-end latency or production readiness until measured on real audio. Saraiki may need a separately trained speech model; the available project did not include consented speech recordings or a trained Saraiki checkpoint.
