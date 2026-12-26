# Code guide

## Where each concept is

| Concept | Where to look |
|---|---|
| Pipelining (stages from speech to action) | `src/ai.js` → `pipeline`, `interpretText`; `src/commands.js` → `Commands.handle` |
| Speech recognition (ASR) | `ai/server.py` → `condition`, `transcribe`; `ai/model_registry.py` → `route`, `ModelPool`; `src/ai.js` → `recognize` |
| Language understanding (NLP) | `src/lang/grammar.js` → `tokenize`, `parseClause`, `parseGrammar`; `src/lang/numbers.js` → `parseNumber`, `parsePhone` |
| AI fallback and its guard | `src/ai.js` → `llm`, `groundedActions` |
| Kafka | `src/events.js` → `Bus.publish`, `deliver` (retry, dead letter); `src/commands.js` → constructor (consumer groups), `flush` (outbox) |
| Redis | `src/reports.js` → `cached`, `invalidate`; `src/limiter.js` → `Limiter.hit` |
| MongoDB aggregation | `src/reports.js` → `totals`, `dues`, `topProducts`, `analytics` |
| ACID transactions | `src/store.js` → `transaction`; `src/commands.js` → `complete`; `src/domain.js` → `execute` |
| Multi-tenancy | `src/store.js` → `guard`; `src/server.js` → `signedIn` |
| Authentication | `src/auth.js` → `request`, `verify`, `refresh`; `src/routes/auth.js` (cookie) |
| Authorisation (roles) | `src/server.js` → `signedIn(['owner'])`, `signedIn(['customer'])` |
| Real time | `src/server.js` → `io.on('connection')` (rooms); `Commands.push`, `notifyCustomer`; `client/src/lib/app.tsx` |
| Validation | `src/catalogue.js` → `actionSchema` |
| Optimistic concurrency | `Store.update` returns false when the record has changed; used in `src/domain.js` |
| Separate services | `ai/` (Python) apart from `src/` (Node), joined by HTTP and Kafka |
| Docker | `Dockerfile`, `ai/Dockerfile`, `compose.yaml` |
| AWS | `scripts/launch.js` → `connect` (tunnel); `ai/update-ec2-v5.sh` (update with rollback) |
| Offline app (PWA) | `client/public/sw.js`, `client/src/lib/drafts.ts` |

## Follow one command

"علی نے 2000 روپے دیے" typed by the owner:

1. `client/src/components/voice.tsx` sends it to `POST /api/commands/text`.
2. `src/routes/commands.js` checks the input; `Commands.submit` saves it as `received` and publishes an event.
3. `Commands.handle` calls `pipeline`. `parseGrammar` finds *payer Ali, amount 2000, paid* and returns `payment.record`.
4. `Business.resolve` finds Ali and the open bill. Two people called Ali: the status becomes `clarification` and the owner chooses.
5. `client/src/components/command.tsx` shows the review card.
6. Confirm calls `Commands.complete`: one transaction marks the command, updates the invoice, adds payment, notice and audit entry, and stores the events.
7. The cache is invalidated, the customer's page is told, and `flush` sends the events to Kafka.

## Files

### Server, `src/`

| File | Purpose |
|---|---|
| `server.js` | Puts everything together: security headers, login check, routes, Socket.IO, health, start and stop |
| `routes/auth.js`, `commands.js`, `owner.js`, `customer.js` | HTTP endpoints, one file for each audience |
| `commands.js` | Life of a command: received, understood, reviewed, confirmed, published |
| `domain.js` | Business rules for all 27 actions |
| `catalogue.js` | Allowed actions and their exact fields |
| `store.js` | Database access, business guard, indexes, transactions, memory version for tests |
| `reports.js` | Dashboard, analytics, cache |
| `ai.js` | Speech service, rules, language model, guard |
| `lang/grammar.js` | Words and sentence patterns of five languages |
| `lang/numbers.js`, `fold.js` | Spoken numbers and phones; spelling and script differences, similar names |
| `lang/english.js`, `rules-v4*.js` | English commands; V4 patterns kept as a second chance |
| `events.js` | Kafka connection, retries, dead letters |
| `auth.js`, `sms.js`, `limiter.js` | Login, code delivery, request limits |
| `scheduler.js` | Due reminders and overdue notices, once each |
| `migrations.js` | Additive database upgrades |
| `pdf.js`, `xlsx.js` | Right-to-left PDF; Excel files |
| `errors.js`, `http.js`, `time.js`, `samples.js` | Error codes, small helpers, Karachi calendar, example sentences |

### Shared, `shared/`

`i18n.js` has all interface texts in six languages. `totals.js` is the bill calculation used by both server and review card.

### Interface, `client/src/`

| File | Purpose |
|---|---|
| `main.tsx`, `app.css` | Start, page routing, colours and type |
| `lib/app.tsx`, `lib/api.ts` | Login state, language, theme, live connection; API calls with token refresh |
| `lib/recorder.ts`, `lib/drafts.ts` | Microphone, level and silence; offline drafts |
| `components/voice.tsx`, `command.tsx` | Assistant and review card |
| `components/forms.tsx` | All manual forms from one description of fields |
| `components/charts.tsx`, `ui.tsx`, `shell.tsx` | Charts, basic controls, menu and top bar |
| `pages/dashboard.tsx`, `records.tsx`, `misc.tsx`, `account.tsx` | Dashboard and reports; lists and ledgers; assistant, reminders, settings, help; login, setup, customer portal |

### Speech service, `ai/`

| File | Purpose |
|---|---|
| `server.py` | FastAPI: filter, recognise, report confidence and model used |
| `model_registry.py`, `model_profiles.json` | Which model serves which language; one in memory at a time |
| `prepare_models.py` | Downloads and converts models to INT8 on the server |
| `evaluate.js`, `metrics.js`, `manifest.js` | Measuring accuracy with real recordings |

### Operations, `scripts/`

| File | Purpose |
|---|---|
| `launch.js`, `stop.js`, `services.js` | START, STOP and CHECK |
| `backup.js`, `restore.js`, `migrate.js` | Data safety |
| `update-models.js`, `benchmark.js`, `build-api-docs.js`, `package.js`, `demo.js` | Speech update, measurements, API docs, ZIP, demo |
