/** Composition root: wires storage, cache, event bus, realtime and routes. */
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import {rateLimit} from 'express-rate-limit';
import multer from 'multer';
import {createServer} from 'node:http';
import {Server as SocketServer} from 'socket.io';
import {createClient} from 'redis';
import {randomUUID, randomBytes} from 'node:crypto';
import {mkdir, readdir, stat, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {Store} from './store.js';
import {Auth} from './auth.js';
import {Bus, log} from './events.js';
import {Business} from './domain.js';
import {Commands} from './commands.js';
import {Scheduler} from './scheduler.js';
import {Limiter} from './limiter.js';
import {migrate} from './migrations.js';
import {otpDelivery as defaultDelivery} from './sms.js';
import {transcribe} from './ai.js';
import {LANGUAGES, UI_LANGUAGES, languages} from './catalogue.js';
import {safeCode, statusFor} from './errors.js';
import {fail, parse} from './http.js';
import {authRoutes} from './routes/auth.js';
import {commandRoutes} from './routes/commands.js';
import {ownerRoutes} from './routes/owner.js';
import {customerRoutes} from './routes/customer.js';

const base = fileURLToPath(new URL('../', import.meta.url));
const AUDIO = new Set(['audio/webm', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/x-wav']);

async function connectRedis(url) {
  const client = createClient({url, disableOfflineQueue: true, socket: {connectTimeout: 1500, reconnectStrategy: n => Math.min(30000, 1000 * 2 ** Math.min(n, 5))}}); let state = '';
  const note = s => { if (s !== state) { state = s; log(s === 'ready' ? 'info' : 'warn', 'redis_' + s); } };
  client.on('error', () => note('unavailable')); client.on('ready', () => note('ready'));
  // Keep retrying in the background: the SSH tunnel may come up after the app does.
  await Promise.race([client.connect().catch(() => {}), new Promise(r => setTimeout(r, 1800))]); return client;
}
function memoryCache() {
  const map = new Map(), live = k => { const v = map.get(k); return v && v.until > Date.now() ? v : null; };
  return {memory: true, get: async k => live(k)?.value ?? null, set: async (k, value, o) => { map.set(k, {value, until: Date.now() + (o?.EX || 30) * 1000}); }, del: async k => map.delete(k), incr: async k => { const v = live(k), n = Number(v?.value || 0) + 1; map.set(k, {value: String(n), until: v?.until || Infinity}); return n; }, expire: async (k, s) => { const v = map.get(k); if (v) v.until = Date.now() + s * 1000; }};
}

export async function createApp({demo = process.env.DEMO === 'true', persistentDemo = process.env.PERSISTENT_DEMO === 'true', secret = process.env.JWT_SECRET, store, redis: injectedRedis, eventBus, otpDelivery, recognizer} = {}) {
  if (!secret) { if (!demo || persistentDemo) throw Error('JWT_SECRET required'); secret = randomBytes(32).toString('hex'); }
  if ((!demo || persistentDemo) && (secret.length < 32 || /^(replace-with|GENERATED_BY)/.test(secret))) throw Error('JWT_SECRET must be a private random value of at least 32 characters');
  const uploads = process.env.AUDIO_DIR || (process.env.VERCEL ? '/tmp/tmp-audio' : join(base, 'tmp-audio')); await mkdir(uploads, {recursive: true});
  // Recordings are temporary. Remove anything a crash may have left behind.
  for (const f of await readdir(uploads)) { const p = join(uploads, f), st = await stat(p).catch(() => null); if (st?.isFile() && Date.now() - st.mtimeMs > 3600000) await unlink(p).catch(() => {}); }

  const s = store || new Store({demo: demo && !persistentDemo}); await s.connect();
  if (s.db) await migrate(s.db, id => log('info', 'migration_applied', {id}));
  const redis = injectedRedis || (demo && !persistentDemo ? memoryCache() : await connectRedis(process.env.REDIS_URL || 'redis://127.0.0.1:6379'));
  const business = new Business(s, redis), auth = new Auth(s, {demo, secret, delivery: otpDelivery || defaultDelivery()}), bus = eventBus || new Bus(demo), limiter = new Limiter(redis); await bus.connect();

  const app = express(), server = createServer(app), vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL, origin = process.env.CORS_ORIGIN || (vercelHost ? `https://${vercelHost}` : 'http://localhost:3000'), publicUrl = (process.env.PUBLIC_URL || origin).replace(/\/$/, ''), https = publicUrl.startsWith('https:');
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.disable('x-powered-by');
  app.use(helmet({contentSecurityPolicy: {directives: {defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], styleSrcAttr: ["'unsafe-inline'"], connectSrc: ["'self'", origin, origin.replace(/^http/, 'ws')], imgSrc: ["'self'", 'data:', 'blob:'], mediaSrc: ["'self'", 'blob:'], fontSrc: ["'self'"], workerSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], upgradeInsecureRequests: https ? [] : null}}, crossOriginEmbedderPolicy: false, strictTransportSecurity: https}));
  app.use((req, res, next) => { res.set('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()'); next(); });
  app.use(cors({origin, methods: ['GET', 'POST'], allowedHeaders: ['Content-Type', 'Authorization', 'X-Awaaz-Web']}));
  app.use('/api', rateLimit({windowMs: 60000, limit: Number(process.env.RATE_LIMIT || 600), standardHeaders: 'draft-7', legacyHeaders: false, message: {error: 'RATE_LIMITED'}}));
  const json = express.json({limit: '32kb'}); app.use((req, res, next) => req.path === '/api/business/logo' ? next() : json(req, res, next));
  const metrics = {requests: 0, errors: 0};
  app.use((req, res, next) => {
    req.rid = randomUUID(); res.set('X-Request-ID', req.rid); if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store'); metrics.requests++; const start = performance.now();
    // Route templates only: no phone numbers, tokens or search terms reach the log.
    res.on('finish', () => { if (res.statusCode >= 500) metrics.errors++; if (req.originalUrl.startsWith('/api')) log('info', 'request', {requestId: req.rid, method: req.method, status: res.statusCode, ms: Math.round(performance.now() - start)}); }); next();
  });

  const io = new SocketServer(server, {cors: {origin}});
  io.use((socket, next) => { try { socket.identity = auth.decode(socket.handshake.auth.token); next(); } catch { next(Error('Unauthorized')); } });
  io.on('connection', socket => { const a = socket.identity; socket.join(a.role === 'owner' ? 'owner:' + a.tenantId : 'phone:' + a.sub); const left = setTimeout(() => socket.disconnect(true), Math.max(1000, a.exp * 1000 - Date.now() + 5000)); socket.on('disconnect', () => clearTimeout(left)); });

  const signedIn = roles => (req, res, next) => { try { req.identity = auth.decode(req.headers.authorization?.split(' ')[1]); } catch { return fail(res, 401, 'UNAUTHORIZED'); } if (!roles.includes(req.identity.role)) return fail(res, 403, 'FORBIDDEN'); req.tenant = req.identity.tenantId; next(); };
  const owner = signedIn(['owner']), customer = signedIn(['customer']), any = signedIn(['owner', 'customer']);
  const commands = new Commands({store: s, business, bus, demo, recognizer, io}), scheduler = new Scheduler({store: s, commands, business}); await bus.start(); scheduler.start();
  const outbox = setInterval(() => commands.flushAll().catch(() => log('warn', 'outbox_retry_failed')), 10000); outbox.unref();

  /** Real probes only. A Kafka connection says nothing about the speech model, so each is checked separately. */
  let probe, probedAt = 0;
  async function health() {
    if (probe && Date.now() - probedAt < 4000) return probe;
    const get = async (url, ms = 1800) => { const r = await fetch(url, {signal: AbortSignal.timeout(ms)}); if (!r.ok) throw Error(); return r.json(); };
    const voice = async () => { if (demo) return {voice: 'simulated'}; if (recognizer) return {voice: 'injected'}; try { const h = await get((process.env.ASR_URL || 'http://127.0.0.1:18000').replace(/\/$/, '') + '/health'); return {voice: h.status === 'error' ? 'unavailable' : h.loaded === false ? 'warming' : 'available', voiceModel: h.model, saraikiProxy: h.saraikiProxy, voiceLanguages: h.languages, allDedicated: h.allDedicated, activeVoiceLanguage: h.activeLanguage}; } catch { return {voice: 'unavailable'}; } };
    const model = async () => { if (demo) return {ai: 'simulated'}; const wanted = process.env.OLLAMA_MODEL || 'qwen3:4b-instruct-2507-q4_K_M'; try { const t = await get((process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '') + '/api/tags'); return {ai: t.models?.some(m => m.name === wanted || m.model === wanted) ? 'available' : 'model-missing'}; } catch { return {ai: 'unavailable'}; } };
    const [db, v, m] = await Promise.all([s.healthy(), voice(), model()]);
    probe = {status: db ? 'ok' : 'error', version: '5.0.0', mode: demo ? (s.demo ? 'demo' : 'mongo-demo') : 'services', storage: s.demo ? 'memory' : db ? 'mongodb' : 'unavailable', eventBus: demo ? 'simulated' : bus.ready ? 'kafka' : 'direct-fallback', ...v, ...m, otp: demo ? 'demo' : process.env.OTP_PROVIDER === 'http' ? 'sms' : process.env.NODE_ENV === 'production' ? 'not-configured' : 'console', cache: redis.memory ? 'memory' : injectedRedis ? 'injected' : redis.isReady ? 'redis' : 'fallback', delivery: bus.ready ? 'kafka+transactional-inbox' : 'transactional-inbox'}; probedAt = Date.now(); return probe;
  }
  app.get('/api/health', async (req, res) => { const h = await health(); res.status(h.status === 'ok' ? 200 : 503).json(h); });
  app.get('/metrics', (req, res) => { if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return fail(res, 403, 'FORBIDDEN'); res.type('text/plain').send(`awaaz_http_requests_total ${metrics.requests}\nawaaz_http_errors_total ${metrics.errors}\nawaaz_kafka_ready ${Number(bus.ready)}\n`); });

  const upload = multer({dest: uploads, limits: {fileSize: 5 * 1024 * 1024, files: 1, fields: 4}, fileFilter: (r, f, cb) => cb(null, AUDIO.has(f.mimetype.split(';')[0]))});
  const owned = ownerRoutes({s, business, auth, health, secret, publicUrl, demo}), pages = customerRoutes({s, hash: owned.hash});
  app.use('/api/auth', authRoutes({auth, demo, limiter, secure: https}));
  app.use('/api/public', pages.open);
  app.get('/api/me', any, async (req, res) => {
    const a = req.identity; if (a.role === 'customer') { const p = await s.one('phoneLogins', null, {phone: a.sub}); return res.json({role: a.role, name: '', phone: a.sub, language: p?.language || null, demo}); }
    const b = await owned.profile(a.tenantId); if (!b) return fail(res, 401, 'UNAUTHORIZED'); res.json({role: a.role, ...b, demo});
  });
  app.post('/api/me/language', any, async (req, res) => { const {language} = parse(z.object({language: z.enum(UI_LANGUAGES)}).strict(), req.body), a = req.identity; if (a.role === 'owner') await s.update('businesses', null, {id: a.tenantId}, {language}); else await s.update('phoneLogins', null, {phone: a.sub}, {language}); res.json({ok: true}); });
  const voiceName = async (req, res) => { try { const language = z.enum(LANGUAGES).parse(req.body.language); if (!req.file) return fail(res, 400, 'AUDIO_REQUIRED'); res.json({name: (await transcribe(req.file.path, language)).replace(/[۔.،,]+$/, '').slice(0, 80)}); } finally { if (req.file) await unlink(req.file.path).catch(() => {}); } };
  app.post('/api/onboard/preview', owner, upload.single('audio'), voiceName);
  app.post('/api/onboard', owner, async (req, res) => { const v = parse(z.object({name: z.string().trim().min(1).max(80), language: z.enum(UI_LANGUAGES), ownerName: z.string().trim().max(80).optional(), category: z.string().trim().max(60).optional(), address: z.string().trim().max(200).optional(), taxId: z.string().trim().max(40).optional()}).strict(), req.body); await s.update('businesses', null, {id: req.tenant}, v); res.json(v); });
  app.use('/api/customer', customer, pages.portal);
  app.use('/api/commands', owner, commandRoutes({commands, upload, demo, limiter}));
  app.get('/api/catalogue', owner, (req, res) => res.json({languages}));
  app.use('/api', owner, owned.router);
  app.use('/api', (req, res) => fail(res, 404, 'NOT_FOUND'));
  app.use(express.static(join(base, 'public'), {setHeaders: (res, p) => res.set('Cache-Control', /[\\/]assets[\\/]/.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache')}));
  app.use((e, req, res, next) => { if (res.headersSent) return next(e); if (req.file) unlink(req.file.path).catch(() => {}); const code = safeCode(e); log(code === 'PROCESSING_FAILED' ? 'error' : 'warn', 'request_failure', {requestId: req.rid, code, ...(code === 'PROCESSING_FAILED' ? {type: e?.name, at: String(e?.stack || '').split('\n')[1]?.trim().slice(0, 160)} : {})}); res.status(statusFor(code)).json({error: code, ...(e?.detail ? {detail: e.detail} : {})}); });
  return {app, server, s, auth, bus, business, commands, scheduler, io, close: async () => { clearInterval(outbox); scheduler.stop(); await bus.queue; await bus.close(); await new Promise(r => io.close(r)); await s.close(); if (redis.isOpen) await redis.disconnect().catch(() => {}); }};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  dotenv.config({path: join(base, '.env.local')}); dotenv.config({path: join(base, '.env')});
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || '127.0.0.1'; let instance;
  try { instance = await createApp(); } catch (e) { log('error', 'startup_failed', {code: safeCode(e), hint: /^[A-Z_]+/.exec(e.message)?.[0]}); process.exit(1); }
  instance.server.on('error', e => { log('error', e.code === 'EADDRINUSE' ? 'port_in_use' : 'listen_failed', {port}); process.exit(2); });
  instance.server.listen(port, host, () => { log('info', 'started', {port, mode: process.env.DEMO === 'true' ? 'demo' : 'services'}); process.send?.('ready'); });
  let stopping = false; const stop = async () => { if (stopping) return; stopping = true; setTimeout(() => process.exit(1), 10000).unref(); try { await instance.close(); log('info', 'stopped'); process.exit(0); } catch { process.exit(1); } };
  process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('message', m => m === 'shutdown' && stop());
}
