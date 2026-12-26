# Settings

Settings live in `.env.local`. It is private: do not send it, commit it or put it in a ZIP. `START_AWAAZ.bat` creates it from `.env.local.example` when it does not exist, and never overwrites it.

| Setting | Meaning | Default |
|---|---|---|
| `JWT_SECRET` | Signs logins. At least 32 random characters. Changing it logs everyone out | made by the launcher |
| `MONGO_URL`, `MONGO_DB` | Database address and name | port 27018, `awaaz` |
| `PORT`, `HOST` | Where the app listens | 3000, 127.0.0.1 |
| `CORS_ORIGIN` | The one web address allowed to use the API from a browser | `http://localhost:3000` |
| `PUBLIC_URL` | Address used in share links and QR codes | same as `CORS_ORIGIN` |
| `REDIS_URL`, `KAFKA_BROKERS` | Cache and event services | localhost |
| `ASR_URL` | Speech service | `http://127.0.0.1:18000` |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Language model | port 11434, Qwen3 4B |
| `OLLAMA_TIMEOUT_MS` | How long an unusual sentence may wait for the language model | 75000 |
| `OLLAMA_CONTEXT`, `OLLAMA_KEEP_ALIVE`, `OLLAMA_MAX_PREDICT` | Memory and length limits of the language model | 3072, 2m, 640 |
| `MONGO_DATA_DIR`, `MONGOD_PATH`, `FFPROBE_PATH` | Only if automatic detection fails | detected |
| `RATE_LIMIT` | API requests per minute for one address | 600 |
| `TRUST_PROXY` | `1` behind one trusted HTTPS proxy | off |
| `OTP_PROVIDER`, `SMS_API_URL`, `SMS_API_KEY` | `http` sends login codes through an SMS gateway | codes shown in the window |
| `DEMO`, `PERSISTENT_DEMO` | Used by V4. The V5 launcher always runs the real profile; use `npm run demo` for the demo | ignored by the launcher |

**SMS gateway.** Awaaz sends `POST {"to": "+923001234567", "message": "..."}` with `Authorization: Bearer <SMS_API_KEY>` to `SMS_API_URL`, which must be HTTPS. If your provider expects another format, change `HttpSMS` in `src/sms.js`.
