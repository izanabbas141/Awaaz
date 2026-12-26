# Awaaz Business | Windows setup for Izan Abbas

Student: Izan Abbas (SP24-BCS-048), Section A  
Instructor: Sir Aman  
Repository target: https://github.com/izanabbas141/Awaaz  
Target laptop: Intel Core i5-8250U, 8 GB RAM, Windows 11 Pro x64. No GPU was specified; assume CPU inference. Do not include device IDs or Windows product IDs in the report or repository.

## Choose ONE profile

| Launcher | Database | Redis | Events | AI |
|---|---|---|---|---|
| start-demo.bat | In-memory | In-memory | Simulated | Text fixtures |
| start-local-mongo.bat | Your local Mongo replica set | Local Redis if running, otherwise demo memory cache | Simulated | Text fixtures |
| start-full-docker.bat | Dedicated Docker Mongo replica set | Local Docker Redis | Local Kafka | Whisper base + Qwen2.5 1.5B |
| start-native-full.bat | Your existing local Mongo replica set | Docker Redis | Docker Kafka | Docker ASR/Ollama, Windows Node |

Start with the local Mongo profile, then progress to the full Docker profile. The latter does not need your installed MongoDB to be changed or stopped; its Mongo port is internal and isolated. If you need the *existing* desktop Mongo database for live AI, use the native-full profile after verifying that it is a replica set.

## 1. Existing MongoDB

Your provided address is mongodb://localhost:27017/. The local configuration uses mongodb://localhost:27017/awaaz?directConnection=true. It creates collections only inside the database named awaaz and requires transaction-capable MongoDB. It does not modify the MongoDB service configuration.

- Install Node.js 22+ and start your MongoDB Server (not just MongoDB Compass).
- Extract the project. Open PowerShell in the extracted folder.
- Run `npm ci`, then `node scripts/init-config.js local`. This generates an untracked .env.local with a random JWT secret on your own computer.
- Run `npm run check:mongo`. It checks the connection, replica-set/sharded topology and writable primary without creating application data.
- If ready, double-click start-local-mongo.bat. Open http://localhost:3000.
- After creating an invoice, restart the app and log in again. With the persistent profile, the saved invoice should still be present.
- Run `npm run test:mongo` to verify actual transactions, persistence, tenant isolation and EXPLAIN. It uses a fresh temporary database and removes **only that** test database. Send evidence/mongo-live.json and the console result back for report updates.

If the check says "standalone", your server is not transaction-capable. Do not disable Mongo transactions or modify an existing database without a backup. For a safe alternative choose start-full-docker.bat, which automatically creates a separate single-node development replica set. If you want to use your existing Mongo server, consult its administrator/backup and configure a development replica set before using the same connection. A dedicated local replica can also be started on a spare port (e.g. 27018) with a fresh data directory; change only .env.local's MONGO_URL to that port.

## 2. Local Redis and Kafka with Docker

The AWS console URL supplied is not a Redis connection string. No AWS resources will be created. Redis and Kafka are included in Compose. Do not pass AWS keys/passwords to ChatGPT or commit them.

Install Docker Desktop (WSL 2 enabled, compatible updated Windows build). On this 8 GB laptop, close unused apps and keep other containers stopped while testing. The lightweight defaults use a 384 MB maximum Kafka JVM heap, 256 MB Mongo WiredTiger cache, 64 MB Redis cache, CPU INT8 Whisper base and a smaller Qwen2.5 1.5B model with restricted concurrency. The entire stack may still be slow or run out of RAM; inference quality, especially regional languages, must be measured. Default demo is always available. No guarantee of acceptable latency or live accuracy is made.

- **Recommended full mode:** double-click start-full-docker.bat. It downloads containers and model weights on first run; wait for the app to start. Mongo, Redis and Kafka run entirely inside the private Docker network, avoiding port conflicts with your installed MongoDB.
- **Existing Mongo + live AI:** if `npm run check:mongo` passes and FFmpeg/ffprobe is installed on Windows PATH, double-click start-native-full.bat. It starts only the Docker companions and uses your desktop MongoDB. Companion ports bind to loopback only.
- To run just local Redis for the persistent demo, initialize .env with `node scripts/init-config.js docker`, then use `docker compose -f compose.yaml -f compose.host.yaml up -d redis`. Start the local Mongo demo afterwards.
- Check http://localhost:3000/api/health. It distinguishes demo, mongo-demo and services; storage, eventBus and cache identify actual vs simulated backends.
- Full Docker OTP codes are in `docker compose logs -f app`; native full codes are printed in its console. Demo modes show the code in the UI.
- Stop native app with Ctrl+C; stop companion services with `docker compose -f compose.yaml -f compose.host.yaml down`. Stop full Docker with `docker compose down`. Do not add -v unless you intend to delete data.
- Run only one profile/Compose configuration at a time. Real audio uses the original utterances, not sample buttons. The local demo samples are evidence of workflow only.

## 3. GitHub upload

Target: https://github.com/izanabbas141/Awaaz. This link was provided by the student; upload was not verified. Keep .env and .env.local private. Do not commit real recordings, database dumps or API credentials. If the repository is empty, open PowerShell inside the extracted code folder and run:

```powershell
git init
git add .
git status --short
git commit -m "Add Awaaz Business semester project"
git branch -M main
git remote add origin https://github.com/izanabbas141/Awaaz.git
git push -u origin main
```

Use your authenticated GitHub Desktop/Git credential manager. If the remote already has files, clone it first, work on a new branch, review collisions and open a pull request; never force-push or overwrite its history. For an empty repository, the above creates the first branch. The CI workflow is included.

## 4. Remaining evidence

1. Real Mongo integration test and EXPLAIN: `npm run test:mongo`.
2. Full Docker health and successful invoice/customer workflow with recorded actual speech; capture logs and screenshot.
3. Run real Redis hit/miss timings, concurrent service load and Kafka outage/recovery; capture actual output.
4. Run ZAP baseline before and after addressing findings. Use scripts/zap.sh from Git Bash/WSL; scans require running local app and Docker.
5. Record the 65 prompts in ai/evaluation-manifest.json (13 per language), with consent. See README for evaluation. No synthetic or fabricated human accuracy results.
6. Confirm the GitHub repository contains the project, student report and CI history.
