# Awaaz Business V5 · آواز کاروبار

**Run Your Business With Your Voice · بول کر کاروبار چلائیں**

A shop assistant for small businesses in Pakistan. The owner speaks or types in Urdu, Punjabi, Pashto, Sindhi or Saraiki, checks the prepared entry, and confirms. The bill, payment, stock and customer's own page are then updated together.

| | |
|---|---|
| Student | Izan Abbas, SP24-BCS-048, Section A |
| Course | Advanced Web Technologies, Sir Aman |
| Repository | https://github.com/izanabbas141/Awaaz |

## Start on Windows

1. Install [Node.js 24 LTS](https://nodejs.org) and [MongoDB Community Server](https://www.mongodb.com/try/download/community).
2. Coming from V4? Copy your existing `.env.local` into this folder. It keeps your logins and database address.
3. Double-click **START_AWAAZ.bat**. The first start installs dependencies, so it needs internet.
4. The browser opens `http://localhost:3000`. Your login code appears in the black window.

Before the first upgrade of an existing database, the launcher saves a verified backup in `%LOCALAPPDATA%\AwaazBackups`.

| File | What it does |
|---|---|
| `START_AWAAZ.bat` | Starts what is missing: database, AWS tunnel, app, browser |
| `STOP_AWAAZ.bat` | Stops only what the launcher started |
| `CHECK_SERVICES.bat` | Shows what works and how to fix what does not |
| `BACKUP_DATABASE.bat` | Saves and verifies a copy of all records |
| `UPDATE_MODELS.bat` | Updates the speech service on your existing AWS server |

To look around without a database, run `npm run demo`. Demo records disappear when it stops, and its microphone is switched off.

## What it does

- **Speak, type or use forms.** All three lead to the same review card. Nothing financial is saved before you confirm.
- **Understands ordinary sentences**: different word orders, spoken numbers such as ڈھائی ہزار, spoken phone numbers, corrections ("نہیں، 800 کر دیں") and several actions in one sentence. An unclear amount is asked for, never guessed.
- **Runs the shop**: customers, bills, discounts, returns, payments, stock, suppliers, purchases, expenses, reminders, reports, PDF and Excel.
- **Keeps customers in step**: they log in with their own phone and see new bills, payments and balances immediately.
- **Works in six interface languages**, right-to-left where needed, in light or dark mode, on phone or computer.

## Documentation

| Topic | Document |
|---|---|
| Install and start | [Windows](docs/INSTALL_WINDOWS.md) · [AWS](docs/AWS_DEPLOYMENT.md) · [Settings](docs/CONFIGURATION.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) |
| Use | [Commands in five languages](docs/VOICE_COMMANDS.md) |
| Design | [Architecture and diagrams](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) · [Code guide](docs/CODE_GUIDE.md) |
| Evidence | [Testing](docs/TESTING.md) · [Performance](docs/PERFORMANCE.md) · [Security](docs/SECURITY.md) · [Limitations](docs/LIMITATIONS.md) · [Requirement status](docs/REQUIREMENTS.md) |
| Presentation | [Demo script](docs/PRESENTATION_GUIDE.md) · [Viva questions](docs/VIVA.md) |

## For developers

```powershell
npm ci
npm run demo            # in-memory, http://localhost:3000
npm run build           # rebuild the React interface into public/
npm test                # unit and API tests
npm run test:language   # 540 labelled sentences
npm run test:mongo      # real MongoDB in a temporary folder
npm run test:e2e        # browser tests in Microsoft Edge
npm run benchmark       # latency on a temporary database
```

## Licences

The four public speech models are Apache-2.0. The Saraiki model is CC BY-NC 4.0 and needs personal approval from its author; without it the app says that a fallback is in use. No model weights are included here. Fonts are under the SIL Open Font License.
