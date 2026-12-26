# Testing

Results from 26 December 2026 on the project laptop (Windows 10, i5-8250U, 8 GB, Node 24.18). Raw output is in [evidence](../evidence).

## Results

| Kind | What really ran | Result | Command |
|---|---|---|---|
| Unit and API | Real rules, routes, tokens and Socket.IO; records in memory; events simulated | 49 of 49 passed, including a real Edge recording (test tone) measured by FFprobe | `npm test` |
| Text understanding | 540 labelled sentences through the rules. **No audio, no language model** | 540 of 540; the first run, before corrections, gave 511 of 540 | `npm run test:language` |
| Database | Real MongoDB 8.2 replica set in a temporary folder | 7 of 7 passed | `npm run test:mongo` |
| Browser | Microsoft Edge, demo server with records in memory | 5 of 5 passed | `npm run test:e2e` |
| Launcher | Real START and STOP scripts with a temporary database | 8 of 8 checks passed | `node tests/integration/launcher.js` |
| Speech service | Request and reply format with a **fake** model | 4 of 4 passed | `npm run test:ai` |
| Upgrade rehearsal | V5 started on a copy of the V4 database | No record lost, no existing field changed, money totals equal | manual |
| Known vulnerabilities | npm audit | 0 found | `npm audit` |
| **Real microphone** | Needs recordings and the live speech service | **Not evaluated** | `npm run evaluate` |
| **Live Kafka, Redis, Whisper, Ollama** | Need the AWS tunnel | **Not verified for V5** | `CHECK_SERVICES.bat` |
| **Docker images and CI** | Docker is not installed on this laptop; nothing was pushed to GitHub | **Not run** | `docker build .` |

540 of 540 does not mean 100% accuracy in a shop. The same person wrote the sentences and corrected the rules until they passed. It shows that these patterns work and stay working. Only recordings from real speakers can measure accuracy.

| Language | Labelled sentences |
|---|---|
| Urdu | 116 |
| Punjabi, Pashto, Sindhi, Saraiki | 106 each |

They cover registration, bills, payments, discounts, stock, expenses, reminders, reports, corrections, two actions in one sentence, spoken numbers, local digits, and sentences that must be refused.

## What the important tests prove

- A bill of 5000 with 500 off shows 4500; after a payment of 2000, both sides show 2500.
- If a later action fails, nothing of the command is saved.
- Several people sell the last item at once: exactly one sale is saved.
- One shop cannot read or confirm another shop's records; a customer sees only their own.
- Kafka is off: records are saved, events wait and are sent once.
- A missing database is an error, not a new empty shop.
- An unclear amount is asked for.
- An offline draft is not sent by itself after reconnecting.
- Every page opens in six languages without missing text or script errors.

## Measuring real speech

Target: 30 recordings for each language, from several speakers.

1. Ask each speaker for permission. Explain what is recorded, why, and when it will be deleted. Use invented names and phone numbers.
2. Open `ai/evaluation-manifest.json`. It lists the sentences to read and the file name for each recording.
3. Save the recordings in `ai/recordings/<language>/`, for example `ai/recordings/ps/v5-01.webm`. This folder is never packaged or committed.
4. Start Awaaz with the AWS tunnel, then run `npm run evaluate`.

The report gives, for each language, word and character error rate, accuracy of intent, details, phone numbers and amounts, end-to-end success, and average, P50 and P95 time. It also says whether a dedicated or fallback model answered. Languages without recordings are reported as "not evaluated".
