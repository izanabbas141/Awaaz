# Upgrade your existing Awaaz Windows installation to v2

## 1. Backup and extract (no new software)
Save Awaaz_Business_v2.zip in the parent **project** folder (the same folder containing your awaaz-business folder). Stop the old Node application using Ctrl+C in its terminal. Keep the local MongoDB process and separate AWS SSH tunnel running.

In VS Code PowerShell, inside awaaz-business:
```powershell
$zip = Join-Path (Split-Path (Get-Location).Path -Parent) 'Awaaz_Business_v2.zip'
if (!(Test-Path $zip)) { throw "Move Awaaz_Business_v2.zip into the parent project folder first." }
$backup = Join-Path (Split-Path (Get-Location).Path -Parent) ("awaaz-backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backup | Out-Null
Copy-Item .\src,.\public,.\scripts,.\ai,.\tests,.\docs,.\package.json,.\package-lock.json,.\README.md -Destination $backup -Recurse
Expand-Archive $zip -DestinationPath . -Force
npm test
```
The ZIP does not contain .env.local, .env, node_modules or database files. It preserves your local AWS service URLs, MongoDB URI and JWT secret. If node_modules is absent or dependency installation is broken, run npm ci. Otherwise dependencies are unchanged.

## 2. Start the existing services
- Keep your MongoDB replica set running on its existing configured port (your previous test used 27018).
- Keep the existing EC2 instance running and the four-port SSH tunnel open in its own PowerShell terminal. Verify the current AWS public DNS in your console if it changed. Do not open Redis, Kafka, ASR or Ollama to the public internet.
- Your existing tunnel maps local 6379 -> Redis, 29092 -> Kafka, 18000 -> ASR port 8000, and 11434 -> Ollama.
- Existing .env.local should already use ASR_URL=http://127.0.0.1:18000, REDIS_URL=redis://127.0.0.1:6379, KAFKA_BROKERS=127.0.0.1:29092, OLLAMA_URL=http://127.0.0.1:11434, OLLAMA_MODEL=qwen3:4b-instruct-2507-q4_K_M. Do not regenerate JWT_SECRET or change MongoDB URI if your prior connection passed.
- Whisper small already installed on EC2 works with the updated application. The new optional ai/server.py is for future container builds, not a required installation step.

## 3. Run
```powershell
npm run start:mongo -- --live
```
If port 3000 is occupied, identify the previous application:
```powershell
Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue | ForEach-Object { Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)" | Select-Object ProcessId,Name,CommandLine }
```
Stop only the confirmed old Awaaz Node process by its actual ID; do not stop MongoDB or SSH.
The launcher searches the existing Downloads FFmpeg folder automatically. If it cannot find ffprobe, manual and text entry still work. Set FFPROBE_PATH to the actual executable path if installed elsewhere.
Open http://localhost:3000 and press Ctrl+F5 once. Select owner and your recorded business owner number. For OTP, use the latest dev_otp code matching the phone's last four digits in your server terminal.

## 4. Confirm the database and customer flow
Before creating live records, open a second PowerShell and run:
```powershell
npm run test:mongo
```
The test database is isolated from your original accounts. See docs/WORKFLOW_TEST.md.

## 5. Security
Keep the app loopback-only until a real SMS OTP service and secure deployment are configured. If your AWS instance will not be used, stop it in AWS; reconnect with its current DNS when it starts again. Do not share your .env.local, SSH private key or OTP.
