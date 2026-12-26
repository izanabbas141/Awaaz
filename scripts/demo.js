/** Demo: in-memory records, simulated events, no microphone. Nothing is written to MongoDB. */
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {root} from './lib.js';
console.log('DEMO MODE: records disappear when this window closes. Open http://localhost:' + (process.env.PORT || 3000));
const child = spawn(process.execPath, [join(root, 'src/server.js')], {stdio: 'inherit', env: {...process.env, DEMO: 'true', PERSISTENT_DEMO: 'false', NODE_ENV: 'development'}}); child.on('exit', c => process.exit(c ?? 0)); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
