/** UPDATE_MODELS.bat: copies the speech service to the EXISTING server and rebuilds only that container. */
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {config} from './services.js';
import {root} from './lib.js';
const r = createInterface({input: process.stdin, output: process.stdout}), c = config(); console.log('\n  Updates the speech service on your existing AWS server. No AWS resource is created.\n  MongoDB, Kafka, Redis, Ollama and downloaded models are kept.\n');
const host = (await r.question('  EC2 address' + (c.host ? ' [' + c.host + ']' : '') + ': ')).trim() || c.host; r.close(); if (!host || !/^[\w.-]+$/.test(host)) { console.log('  No valid address. Nothing was changed.'); process.exit(1); }
const key = c.key || join(homedir(), '.ssh', 'awaaz-aws'); if (!existsSync(key)) { console.log('  SSH key not found: ' + key); process.exit(1); } const to = (c.user || 'ec2-user') + '@' + host, run = (cmd, args) => { if (spawnSync(cmd, args, {stdio: 'inherit', cwd: root}).status) { console.log('\n  The update did not finish. The previous speech service is kept or restored.'); process.exit(1); } };
run('ssh', ['-i', key, to, 'mkdir -p ~/awaaz-ai']); run('scp', ['-i', key, ...['server.py', 'model_registry.py', 'model_profiles.json', 'prepare_models.py', 'Dockerfile', 'Dockerfile.converter', 'requirements.txt', '.dockerignore', 'update-ec2-v5.sh'].filter(f => existsSync(join(root, 'ai', f))).map(f => 'ai/' + f), to + ':~/awaaz-ai/']); run('ssh', ['-tt', '-i', key, to, "cd ~/awaaz-ai && sed -i 's/\\r$//' update-ec2-v5.sh && bash update-ec2-v5.sh"]); console.log('\n  Finished. Run CHECK_SERVICES.bat to see the route used for each language.\n');
