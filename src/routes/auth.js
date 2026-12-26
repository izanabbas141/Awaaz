import express from 'express';
import {z} from 'zod';
import {phoneSchema} from '../auth.js';
import {parse, fail} from '../http.js';
const COOKIE = 'awaaz_refresh';
const readCookie = req => (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
export function authRoutes({auth, demo, limiter, secure}) {
  const r = express.Router();
  // Browsers get the refresh token only as an HttpOnly cookie; API clients receive it in the body.
  const send = (req, res, tokens) => {
    if (req.get('x-awaaz-web') !== '1') return res.json(tokens);
    res.cookie(COOKIE, tokens.refresh, {httpOnly: true, sameSite: 'strict', secure, path: '/api/auth', maxAge: 7 * 86400000}); res.json({access: tokens.access, role: tokens.role});
  };
  r.post('/request', async (req, res) => {
    const {phone} = parse(z.object({phone: phoneSchema}).strict(), req.body);
    await limiter.hit('otp-ip:' + req.ip, demo ? 1000 : 20, 600); await limiter.hit('otp:' + phone, demo ? 1000 : 6, 3600);
    await auth.request(phone); res.json({ok: true, ...(demo ? {demoCode: auth.preview.get(phone)} : {})});
  });
  r.post('/verify', async (req, res) => {
    const v = parse(z.object({phone: phoneSchema, code: z.string().regex(/^\d{6}$/), role: z.enum(['owner', 'customer']).optional(), createOwner: z.boolean().optional()}).strict(), req.body);
    await limiter.hit('verify-ip:' + req.ip, demo ? 1000 : 30, 600); send(req, res, await auth.verify(v.phone, v.code, v.role, v.createOwner));
  });
  r.post('/refresh', async (req, res) => {
    const token = req.body?.refresh ? parse(z.object({refresh: z.string().max(3000)}).strict(), req.body).refresh : req.get('x-awaaz-web') === '1' ? readCookie(req) : undefined;
    if (!token) return fail(res, 401, 'AUTH_REQUIRED'); send(req, res, await auth.refresh(token));
  });
  r.post('/logout', async (req, res) => { const token = req.body?.refresh || readCookie(req); if (typeof token === 'string') await auth.logout(token); res.clearCookie(COOKIE, {path: '/api/auth'}); res.json({ok: true}); });
  return r;
}
