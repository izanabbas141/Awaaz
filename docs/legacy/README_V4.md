# Awaaz Business V4 — Regional voice recognition

**Start here: [V4 installation and testing](docs/V4_REGIONAL_VOICE.md).** V4 selects separate fine-tuned Whisper Small checkpoints for Urdu, Pakistani Punjabi, Pashto, Sindhi and Saraiki. Dedicated models must first be downloaded and converted on the existing EC2 instance using the included launcher. Saraiki access is gated and educational/non-commercial only. Generic/fallback status is explicit; live accuracy has not yet been measured. Previous architecture, dashboard and business features remain intact.

# V3 multilingual upgrade

For the existing Windows/AWS setup, follow **[V3 multilingual upgrade](docs/V3_MULTILINGUAL_UPGRADE.md)**. Small stays on CPU; all five language command grammars now have a fast, non-demo path for tested patterns. See explicit live-test limitations in that guide. The sections below document the inherited architecture and v2 capabilities.

# Awaaz Business v2 — Advanced Web Technologies
**Izan Abbas · SP24-BCS-048 · Section A · Instructor: Sir Aman**  
Repository target: https://github.com/izanabbas141/Awaaz

A voice-first, multilingual small-business management prototype. Version 2 is a substantial upgrade: reviewable speech, structured manual recovery, transactional business records and an updated owner/customer dashboard.

## Quick start (your existing Windows + EC2 setup)

**Do not replace `.env.local` or delete your MongoDB data.** Keep your already-created local MongoDB replica set and EC2 SSH tunnel running. The updated app is compatible with the existing Whisper small and Qwen3 4B deployments. No Docker Desktop, Ubuntu or new AWS resources are required.

From the existing project folder:

```powershell
npm test
npm run start:mongo -- --live
```

Open http://localhost:3000. Stop any older Awaaz server first. The launcher checks MongoDB, detects the already-downloaded Windows FFmpeg binary, and refuses duplicate listening ports. It can still launch manual/text mode without FFmpeg.

See [Windows upgrade guide](docs/UPGRADE_WINDOWS.md) for the exact installation steps, and [workflow verification](docs/WORKFLOW_TEST.md) for the full owner/customer demo.

## Voice and fallback behavior

1. Record a command, type it, or use the structured form.
2. Whisper returns its best available transcript. The confidence value is a heuristic, not a calibrated probability. Nonempty low-confidence speech is retained and clearly flagged for review.
3. A conservative rule parser handles common complete Urdu and English commands. Qwen handles other supported phrases and multilingual input. The model output is schema-validated; it cannot write records.
4. Review names, items, amounts and customer/invoice choices. Edit any structured field or recover a failed command through a form.
5. Confirm to execute. Before confirmation no business mutation is allowed.

The application supports nine action types: create customer, create invoice, record received payment, add inventory, send an in-app reminder, apply discount, today's sales, outstanding dues, best customer this month; up to five actions can be reviewed together. Common names, Urdu and Arabic digits, Pakistani phone numbers and number words are supported. No hard-coded customer is used in live mode. Exact customer phone or name is matched inside the current business; otherwise the owner explicitly chooses a saved customer. Multiple outstanding invoices require an explicit invoice selection. A failed or expired command can be corrected and reviewed again.

## Data and customer portal

A confirmed command, all its business writes and its customer notification records commit in one MongoDB transaction. Invalid amounts, missing customers, duplicate confirmation and excess payments/discounts are rejected. A failed transaction rolls back, and the command remains editable.

Awaaz stores a durable outbox on the completed command for Kafka event distribution; stable event IDs and transactional inbox records prevent duplicated financial mutations and notifications. Kafka remains the preferred voice event transport, for event auditing, status distribution and notification fan-out. If the broker is unavailable, the single-host app can process commands directly and save confirmed manual work. The outbox retries once the app has a working broker connection; restart the app if Kafka failed at initial startup. Redis caches dashboard totals, with database fallback. Socket.IO plus polling keep both dashboards fresh.

The **owner** sees sales, balances, customer list, invoices, stock, payment history, reminders and command errors. The **customer** must sign in with the registered mobile number and the customer role; each business's invoices, amounts paid, discount, outstanding balance, payments, reminders and notification history are shown. Owners are isolated from one another; customers see only records associated with their verified number. Existing records remain compatible. Historical notifications that were never delivered by the previous version cannot be reconstructed as actual past deliveries, but persisted invoice, payment and reminder data is still displayed.

Invoice sharing uses the system share sheet or copies an invoice summary. A public portal link is included only on a non-local HTTPS deployment. At localhost no external customer link is available. OTPs remain **development-only terminal codes**; real SMS/WhatsApp provider integration, HTTPS public deployment and online payment processing are **not included**. Payment recording is a ledger action, not transfer of money.

## Development and tests

```sh
npm ci
npm test
npm run test:isolation
npm run test:mongo
npx playwright install chromium
npm run test:e2e
```

- `npm test` covers API/auth, confirmation, tenant isolation, non-demo deterministic text parsing, injected low-confidence ASR transport, manual edits, invoice selection, payment/discount calculations, transactional notification behavior, broker-disabled fallback, and static UI rendering.
- `npm run test:mongo` uses a fresh isolated MongoDB test database, tests real transaction rollback and persistence across restarts, and removes only its own test database. It does not modify your real `awaaz` records.
- `npm run test:e2e` runs Playwright real-browser demo workflows. Audio fixture is synthetic for transport testing, not proof of speech accuracy.
- `npm run demo` is a memory-only demonstration; on Windows use `$env:DEMO='true'; npm start`. Preview OTP codes are shown only in demo.
- `npm run start:mongo` without `--live` uses real MongoDB with simulated speech/events, for local demonstration.

See [WINDOWS_SETUP.md](docs/WINDOWS_SETUP.md) for prior setup procedures. If deploying fresh Docker infrastructure, `compose.yaml` provides MongoDB, Redis, Kafka, ASR and Ollama; it requires adequate RAM/disk and model downloads. Existing EC2 users do not need to rebuild the Whisper container to use v2; new ASR source improvements are optional.

## Verification status and remaining work

At packaging, 15 automated tests and 6 isolation checks passed in the workspace with in-memory/injected infrastructure. Static UI rendering was checked. Playwright could not launch because the available Chromium wrapper lacks its actual binary; browser download was blocked and the cloud browser could not reach this local service. The revised end-to-end browser test is included but has not passed here. The current build has not been connected to your laptop's live MongoDB replica set or EC2 services by this workspace. Real voice accuracy cannot be guaranteed; speech can still be unclear, especially for Punjabi, Pashto, Sindhi and Saraiki. Saraiki uses a Punjabi acoustic proxy and requires separate evaluation.

For the final academic submission, run the updated Mongo integration, real multilingual voice evaluation with consented recordings, security/dependency checks, performance evidence and verify GitHub publication. Existing older project report/evidence should not be presented as verification of v2 without updating them. Real SMS, remote HTTPS deployment, external payment gateways, production hardened identity/session handling, full multi-host worker recovery, and independent security review remain outside the verified local prototype.

Never commit `.env.local`, JWT secrets, SSH private keys, OTPs, real customer data or voice recordings.
