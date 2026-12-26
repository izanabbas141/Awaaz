import express from 'express';
import {unlink} from 'node:fs/promises';
import {z} from 'zod';
import {actionsSchema, LANGUAGES} from '../catalogue.js';
import {detectLanguage} from '../lang/fold.js';
import {parse, fail} from '../http.js';
const language = z.enum(LANGUAGES), key = z.string().uuid().optional();
const manual = z.object({language, actions: actionsSchema, transcript: z.string().trim().max(1000).optional(), revision: z.number().int().nonnegative().optional(), clientKey: key}).strict();
const text = z.object({text: z.string().trim().min(1).max(1000), language, auto: z.boolean().optional(), clientKey: key}).strict();
export function commandRoutes({commands, upload, demo, limiter}) {
  const r = express.Router();
  const publicView = c => ({...c, domainEvents: undefined, tenantId: undefined});
  r.post('/audio', upload.single('audio'), async (req, res) => {
    try {
      const lang = language.parse(req.body.language), clientKey = key.parse(req.body.clientKey || undefined); if (!req.file) return fail(res, 400, 'AUDIO_REQUIRED');
      await limiter.hit('voice:' + req.tenant, demo ? 1000 : 20, 60);
      res.status(202).json(publicView(await commands.submit(req.tenant, req.rid, {path: req.file.path, language: lang, clientKey})));
    } catch (e) { if (req.file) await unlink(req.file.path).catch(() => {}); throw e; }
  });
  const submitText = async (req, res) => { const v = parse(text, req.body); res.status(202).json(publicView(await commands.submit(req.tenant, req.rid, {text: v.text, language: (v.auto && detectLanguage(v.text)) || v.language, clientKey: v.clientKey}))); };
  r.post('/text', submitText);
  r.post('/mock', (req, res) => demo ? submitText(req, res) : fail(res, 403, 'FORBIDDEN')); // V4 test-client compatibility
  r.post('/manual', async (req, res) => res.status(201).json(publicView(await commands.manual(req.tenant, parse(manual, req.body)))));
  r.post('/:id/revise', async (req, res) => res.json(publicView(await commands.revise(req.tenant, req.params.id, parse(manual, req.body)))));
  r.post('/:id/choose', async (req, res) => res.json(publicView(await commands.choose(req.tenant, req.params.id, parse(z.object({index: z.number().int().min(0).max(4), customerId: z.string().uuid()}).strict(), req.body)))));
  r.post('/:id/choose-invoice', async (req, res) => res.json(publicView(await commands.choose(req.tenant, req.params.id, parse(z.object({index: z.number().int().min(0).max(4), number: z.string().max(40)}).strict(), req.body)))));
  r.post('/:id/decision', async (req, res) => res.status(202).json(await commands.decide(req.tenant, req.params.id, parse(z.object({decision: z.enum(['confirm', 'cancel']), revision: z.number().int().nonnegative().optional()}).strict(), req.body), req.rid)));
  return r;
}
