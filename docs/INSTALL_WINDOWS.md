# Install and start on Windows

## What you need

| Program | Needed for |
|---|---|
| Node.js 24 LTS (22.2 or newer works) | Everything |
| MongoDB Community Server | Saving records |
| FFmpeg, which includes FFprobe | Voice |
| OpenSSH client (part of Windows 10 and 11) | Reaching the AWS services |

## Upgrade from V4

1. Close the V4 window.
2. Extract `Awaaz_Business_V5` **next to** the V4 folder, not inside it.
3. Copy `.env.local` from the V4 folder into the V5 folder.
4. Double-click `START_AWAAZ.bat`.

V5 uses the same database. The upgrade only adds fields and collections; no V4 record is changed or removed. The launcher saves a verified backup before it runs the upgrade, and stops if the backup fails.

**Going back to V4.** Stop V5 and start V4 as before; your records stay readable. If you have added a second business to one phone number in V5, V4 may refuse to start, because V4 allows only one business per phone. In that case restore the backup into a new database ([how to](DATABASE.md#backup-and-restore)).

## What START_AWAAZ.bat does

| Step | Action |
|---|---|
| 1-3 | Checks the folder and Node.js, installs dependencies when needed |
| 4 | Finds FFprobe in PATH, Downloads or `%LOCALAPPDATA%\AwaazFFmpeg` |
| 5 | Finds the database folder `%LOCALAPPDATA%\AwaazMongoData`. If it is missing, asks you to type `CREATE`; it never makes an empty database by itself |
| 6-8 | Starts replica set `awaazLocal` on port 27018, or uses the one already running, and waits until it can save |
| 9-10 | Asks once for your EC2 address, then opens the SSH tunnel. SSH itself asks for your key passphrase; Awaaz never sees it |
| 11-14 | Checks Redis, Kafka, Whisper and Ollama. If one is missing, the app still starts and says what will not work |
| 15 | Detects an Awaaz that is already running, or another program on port 3000 |
| 16 | Backs up when an upgrade is pending, then starts the app |
| 17 | Opens the browser |

Options: `START_AWAAZ.bat --no-aws` skips the tunnel. `START_AWAAZ.bat --host` asks for a new EC2 address.

Keep the window open while you work. Press Ctrl+C in it, or run `STOP_AWAAZ.bat`, to stop. STOP closes only programs the launcher started, and only after checking each one's command line.

## Where things are kept

| Item | Place |
|---|---|
| Records | `%LOCALAPPDATA%\AwaazMongoData` |
| Backups | `%LOCALAPPDATA%\AwaazBackups` |
| Launcher settings and logs | `%LOCALAPPDATA%\AwaazLauncher` |
| Private settings | `.env.local` in this folder |

## Using it on a phone

Browsers allow the microphone only on `localhost` or HTTPS. To use voice on a phone, put the app behind HTTPS ([AWS guide](AWS_DEPLOYMENT.md#optional-put-the-app-online)). "Install app" in the browser menu then adds it to the home screen.

## Two people on one computer

One browser keeps one login. To show owner and customer side by side, use two browsers, or a normal and a private window.
