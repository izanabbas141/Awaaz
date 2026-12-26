/** Uses a real Edge MediaRecorder file (test tone, no person's voice). It has no duration header, like every browser recording. */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {audioSeconds, recognize} from '../../src/ai.js';
import {findFfprobe} from '../../scripts/services.js';
const probe = findFfprobe(), skip = probe ? false : 'FFprobe is not installed', file = fileURLToPath(new URL('../fixtures/browser-recording.webm', import.meta.url));
if (probe) process.env.FFPROBE_PATH = probe;

test('a browser recording without a duration header is measured and sent to the speech service', {skip}, async () => {
  const seconds = await audioSeconds(file); assert.ok(seconds > 2 && seconds < 3, 'measured ' + seconds);
  let received; const server = http.createServer((q, r) => { let body = ''; q.on('data', d => body += d).on('end', () => { received = JSON.parse(body); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({text: 'آج کتنی فروخت ہوئی', confidence: 0.9, modelRoute: 'dedicated'})); }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const before = process.env.ASR_URL; process.env.ASR_URL = 'http://127.0.0.1:' + server.address().port;
  try { assert.equal((await recognize(file, 'ur')).text, 'آج کتنی فروخت ہوئی'); assert.equal(received.language, 'ur'); assert.ok(received.audio.length > 1000); }
  finally { server.closeAllConnections(); await new Promise(r => server.close(r)); if (before === undefined) delete process.env.ASR_URL; else process.env.ASR_URL = before; }
});
test('a damaged file is INVALID_AUDIO, and a good file with no speech service is ASR_UNAVAILABLE', {skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'awaaz-audio-')), bad = join(dir, 'bad.webm'), before = process.env.ASR_URL; writeFileSync(bad, 'not audio'); process.env.ASR_URL = 'http://127.0.0.1:9';
  try { await assert.rejects(recognize(bad, 'ur'), /INVALID_AUDIO/); await assert.rejects(recognize(file, 'ur'), /ASR_UNAVAILABLE/); }
  finally { rmSync(dir, {recursive: true, force: true}); if (before === undefined) delete process.env.ASR_URL; else process.env.ASR_URL = before; }
});
