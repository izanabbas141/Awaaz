# AWS services

The laptop runs the app and MongoDB. One EC2 server runs the four heavier services in Docker, because a laptop with 8 GB of memory cannot hold them comfortably.

| Container | Port on EC2 | Port on the laptop |
|---|---|---|
| `awaaz-redis` | 6379 | 6379 |
| `awaaz-kafka` | 29092 | 29092 |
| `awaaz-whisper` | 8000 | 18000 |
| `awaaz-ollama` | 11434 | 11434 |

All four listen only on `127.0.0.1` of the server. The laptop reaches them through SSH. **Never open these ports in the security group.** The only inbound rule needed is SSH (22) from your own IP address.

## Use your existing server

1. In the AWS console, start your EC2 instance and copy its public address. The address changes after every stop unless you attach an Elastic IP. AWS charges for running instances, disks and public IPv4 addresses, so check your billing page.
2. Run `START_AWAAZ.bat --host` and enter the address.
3. Type your key passphrase when SSH asks for it.

The same tunnel by hand:

```powershell
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -i "$env:USERPROFILE\.ssh\awaaz-aws" `
  -L 127.0.0.1:6379:127.0.0.1:6379 -L 127.0.0.1:29092:127.0.0.1:29092 `
  -L 127.0.0.1:18000:127.0.0.1:8000 -L 127.0.0.1:11434:127.0.0.1:11434 ec2-user@YOUR_EC2_ADDRESS
```

If your key, user or remote ports are different, edit `%LOCALAPPDATA%\AwaazLauncher\config.json`:

```json
{"host": "YOUR_EC2_ADDRESS", "user": "ec2-user", "key": "C:\\Users\\you\\.ssh\\awaaz-aws", "remotePorts": {"whisper": 8000}}
```

## Update the speech service to V5

V5 removes low-frequency rumble and lifts quiet recordings before recognition. Run `UPDATE_MODELS.bat`. It copies the service files and rebuilds one container, `awaaz-whisper`. MongoDB, Kafka, Redis, Ollama and downloaded models stay as they are. If the new container does not become ready, the previous one is restored; if it does, the old one is kept, stopped, as a backup.

Keep at least 10 GB free on the server if you choose to download models.

### Saraiki model

The dedicated model [themohal/saraiki-whisper-small](https://huggingface.co/themohal/saraiki-whisper-small) (Muhammad Farjad Ali Raza, CC BY-NC 4.0) is gated:

1. Log in to Hugging Face, read the terms and request access yourself.
2. After approval, create a read token.
3. Run `UPDATE_MODELS.bat`, answer `y` twice, and paste the token at the hidden prompt. It is not stored.

Until then Saraiki audio goes through the Punjabi model, and the app labels it as a fallback. The licence allows non-commercial use only and does not allow you to pass the weights on.

## A new server

`compose.yaml` describes the complete system, and `compose.host.yaml` opens the service ports on `127.0.0.1` for the laptop profile. About 8 GB of memory and 30 GB of disk are needed.

```bash
cp .env.example .env    # fill in every value marked "replace"
docker compose -f compose.yaml -f compose.host.yaml up -d redis kafka asr ollama model-init
```

With this file, containers get Compose names rather than the names in the table above.

## Optional: put the app online

Not done in this project, because it needs a domain name and paid resources. You would need:

- a domain and an HTTPS reverse proxy such as Caddy in front of port 3000
- `NODE_ENV=production`, `CORS_ORIGIN` and `PUBLIC_URL` with the `https://` address, and `TRUST_PROXY=1`
- a contracted SMS gateway (`OTP_PROVIDER=http`), because production never prints login codes
- a managed or regularly backed-up MongoDB replica set
