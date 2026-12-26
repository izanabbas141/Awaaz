# Requirement status

State on 26 December 2026. "Verified" means a test or measurement ran and its result is in [Testing](TESTING.md) or [Performance](PERFORMANCE.md).

| Status | Meaning |
|---|---|
| ✅ Verified | Implemented and verified |
| 🟡 Awaiting | Implemented but awaiting live verification |
| 🔒 Blocked | Blocked by external credentials or approval |
| ⬜ Incomplete | Not finished |

| # | Requirement | Status | Note |
|---|---|---|---|
| 1 | V4 functions and records preserved | ✅ Verified | V4 regression tests; upgrade rehearsed on a copy of the real database. The live database itself is upgraded at the first START |
| 2 | React, TypeScript, Tailwind, Recharts, Express, Socket.IO, JWT, Zod | ✅ Verified | |
| 2 | Kafka, Redis, Whisper and Ollama on AWS with V5 | 🟡 Awaiting | 26 December 2026: all four connected from V5; Whisper returned text for one real microphone command. Accuracy and long use not measured |
| 3 | Windows and MongoDB `awaazLocal` | ✅ Verified | |
| 4-5 | Interface, light and dark, menu, right-to-left | ✅ Verified | Checked in Edge on desktop and phone size |
| 6 | Dashboard, charts, filters, Karachi days | ✅ Verified | |
| 7 | Voice assistant: waveform, stages, push to talk, stop on silence | 🟡 Awaiting | Screen and upload tested; not with a real microphone and Whisper |
| 8 | Five languages and English in the interface | ✅ Verified | All texts present and pages open |
| 8 | Regional wording is correct | ⬜ Incomplete | Needs review by fluent speakers |
| 9 | Model for each language, honest fallback | 🟡 Awaiting | Routing tested with a fake model |
| 9 | Dedicated Saraiki model | 🔒 Blocked | Author's approval; non-commercial licence |
| 10-11 | Numbers and phones, never guessed | ✅ Verified | Text only |
| 10 | Better recognition of real speech | ⬜ Incomplete | Noise filter added; its effect is not measured |
| 12 | Rules, then Qwen, validation, confirmation, transaction | ✅ Verified | Qwen tested with prepared replies and four live Urdu sentences: two correct, one unrelated sentence refused correctly, one misread and now refused |
| 13 | Customers, bills, payments, stock, suppliers, purchases, expenses, discounts, reminders, reports | ✅ Verified | Every action has a form. Common ones also have spoken patterns; edits, cancellations, reversals and stock corrections are form only |
| 14 | Owner and customer in step: 4500, then 2500 | ✅ Verified | |
| 15 | Login, setup, token rotation | ✅ Verified | Codes expire through MongoDB, not Redis, so login works without Redis |
| 15 | SMS codes in production | 🔒 Blocked | Needs a contracted gateway |
| 16 | Command examples in five languages | ✅ Verified | 540 text cases; wording needs review |
| 17 | MongoDB indexes, validation, rollback, concurrency, migrations, backup | ✅ Verified | On a real replica set |
| 18 | Kafka retry, dead letters, outbox, no duplicates | 🟡 Awaiting | Logic verified with a simulated bus and a real database; no live broker |
| 19 | Redis cache, limits, fallback | 🟡 Awaiting | Fallback verified; no live Redis. Sessions are kept in MongoDB |
| 20 | Text, dashboard and sync times | ✅ Verified | On one laptop, without AWS |
| 20 | Voice under 5 seconds | 🟡 Awaiting | Not measured |
| 21 | Security | ✅ Verified | Self-review and tests; no independent audit |
| 21 | HTTPS on the internet | 🔒 Blocked | Needs a domain and paid resources |
| 22 | START, STOP, CHECK, BACKUP | ✅ Verified | Without the AWS step |
| 22 | SSH tunnel step and UPDATE_MODELS | 🟡 Awaiting | Need the owner's passphrase |
| 23 | Unit, integration, browser and 500+ text tests | ✅ Verified | |
| 23 | 30 real recordings for each language | ⬜ Incomplete | Tool and script ready; 0 of 151 recorded |
| 24 | Offline app, drafts, QR, receipts, share links, search, exports, logo, alerts, shortcuts, help, monitoring | ✅ Verified | "Install app" was not tried on a phone |
| 24 | AI summary | 🟡 Awaiting | Figures are calculated and verified; wording by Qwen not run live |
| 24 | Payment collection by Easypaisa, JazzCash or card | 🔒 Blocked | Needs merchant accounts. Payments are recorded only |
| 25 | Localised errors with next step and code | ✅ Verified | |
| 26 | Documentation | ✅ Verified | API reference is generated from the code |
| 27 | Clean ZIP | ✅ Verified | Scanned for secrets; extracted and tested |
| 27 | Docker images, CI | 🟡 Awaiting | Docker is not installed here; nothing pushed to GitHub |

**Not 100% complete.** The three most important open points: test with AWS and a real microphone, record speakers, and have the regional texts reviewed.
