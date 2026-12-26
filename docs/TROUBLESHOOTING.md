# Troubleshooting

Run `CHECK_SERVICES.bat` first. It names the failing part and the next step.

## Starting

| You see | Do this |
|---|---|
| `Database not found` or "No Awaaz database was found" | You used Awaaz before: do **not** type CREATE. Check that you are logged in as the same Windows user, or set `MONGO_DATA_DIR` in `.env.local` to the old folder. New computer: type `CREATE`, or restore a backup |
| "Port 27018 is used by another program" | Close that program. A MongoDB service on 27017 is a different one and does not matter |
| "was started without a replica set" | Close that MongoDB window and run START again |
| "has no writable primary" | Wait a minute and run START again. If it stays, read `%LOCALAPPDATA%\AwaazLauncher\mongod.log` |
| "Port 3000 is used by another program" | Close it, or set `PORT` **and** `CORS_ORIGIN` in `.env.local` |
| "already running" | Awaaz is open; use the browser tab. If it is V4, close V4 first |
| ".env.local is missing" | Copy it from the V4 folder |
| Dependencies do not install | Check the internet connection. In OneDrive folders, pause syncing |

## AWS

| You see | Do this |
|---|---|
| "does not answer" | Start the EC2 instance. If the address changed, run `START_AWAAZ.bat --host`. Check that the security group allows SSH from your current IP |
| "The tunnel did not open" | Wrong passphrase or wrong key. Try the `ssh` command from the [AWS guide](AWS_DEPLOYMENT.md) to see the exact message |
| Redis, Kafka, Whisper or Ollama "not reachable" while the tunnel is open | On the server run `docker ps -a`, then `docker start <name>` |

## Voice

| You see | Do this |
|---|---|
| `ASR_UNAVAILABLE` | Tunnel or Whisper is off. Typing and forms still work |
| `FFPROBE_MISSING` | Install FFmpeg and add it to PATH, or set `FFPROBE_PATH` |
| `UNCLEAR_AUDIO` | Speak closer, for at least one second, with one sentence at a time |
| Browser blocks the microphone | Open the site settings and allow it. It works only on `localhost` or HTTPS |
| Wrong words | Check the chosen speaking language. You can correct the text and press Understand again |
| First command in a language is slow | One speech model is in memory at a time; changing language loads another |

## Logging in

| You see | Do this |
|---|---|
| No code arrives | On your own computer the code is printed in the launcher window, not sent by SMS |
| "Wait before asking for another code" | One code per 30 seconds, six per hour for a phone |
| A customer cannot log in | The shop must first save that exact phone number |

## Saving

| Code | Meaning |
|---|---|
| `INSUFFICIENT_STOCK` | Not enough in stock. Correct the stock count, or allow negative stock in Settings |
| `PAYMENT_EXCEEDS_DUE` | More than the customer owes |
| `STALE_REVISION`, `STALE_RECORD` | Someone changed it in another window. Open it again |
| `COMMAND_EXPIRED` | Prepared entries wait 15 minutes. Prepare it again |
| `DATABASE_UNAVAILABLE` | MongoDB stopped. Nothing was saved. Run START again |

Every code is explained in the [API reference](API.md#error-codes). App log: `%LOCALAPPDATA%\AwaazLauncher\app.log`. It contains no names, phone numbers or login codes.
