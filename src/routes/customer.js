/** Customer portal and public share pages. Field lists are explicit: costs and owner notes never leave. */
import express from 'express';
import {UI_LANGUAGES} from '../catalogue.js';
import {due} from '../domain.js';
import {invoicePdf, receiptPdf} from '../pdf.js';
import {fail} from '../http.js';
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
export const safeInvoice = i => ({...pick(i, ['id', 'number', 'customerName', 'subtotal', 'returned', 'discount', 'tax', 'taxRate', 'total', 'paid', 'status', 'dueDate', 'day', 'createdAt', 'note']), items: (i.items || []).map(x => pick(x, ['name', 'quantity', 'price', 'returned'])), ...(i.voided ? {voided: pick(i.voided, ['total', 'at'])} : {})});
const safePayment = p => pick(p, ['id', 'number', 'receipt', 'amount', 'method', 'kind', 'balance', 'day', 'createdAt', 'reversed']);
const shop = b => ({name: b?.name || '—', address: b?.address || '', phone: b?.phone || '', logo: b?.logo || null, taxId: b?.taxId || ''});
export function customerRoutes({s, hash}) {
  const portal = express.Router(), open = express.Router(), lang = req => UI_LANGUAGES.includes(req.query.lang) ? req.query.lang : 'ur', recent = {sort: {createdAt: -1}};
  portal.get('/', async (req, res) => {
    const out = await Promise.all((await s.memberships(req.identity.sub)).map(async c => {
      const b = await s.one('businesses', null, {id: c.tenantId}), q = {customerId: c.id}, [invoices, payments, reminders, notifications] = await Promise.all(['invoices', 'payments', 'reminders', 'notifications'].map(n => s.list(n, c.tenantId, q, undefined, recent)));
      const sum = f => invoices.reduce((n, i) => n + f(i), 0);
      return {business: b?.name || '—', shop: shop(b), customerName: c.name, customerId: c.id, invoices: invoices.map(safeInvoice), payments: payments.map(safePayment), reminders: reminders.filter(r => r.status !== 'scheduled' && r.status !== 'skipped').map(r => pick(r, ['id', 'amount', 'createdAt', 'status'])), notifications: notifications.map(n => pick(n, ['id', 'eventId', 'kind', 'number', 'amount', 'createdAt', 'readAt'])), totals: {billed: sum(i => i.total), paid: sum(i => i.paid), discount: sum(i => i.discount || 0), due: sum(due)}};
    }));
    res.json(out);
  });
  portal.post('/read', async (req, res) => { for (const c of await s.memberships(req.identity.sub)) await s.updateMany('notifications', c.tenantId, {customerId: c.id, readAt: {$exists: false}}, {readAt: new Date().toISOString()}); res.json({ok: true}); });
  // The record is searched only inside the caller's own memberships, so foreign IDs are simply not found.
  const own = async (req, collection) => { for (const c of await s.memberships(req.identity.sub)) { const row = await s.one(collection, c.tenantId, {id: req.params.id, customerId: c.id}); if (row) return {row, business: await s.one('businesses', null, {id: c.tenantId}), t: c.tenantId}; } return null; };
  const send = (res, b, n) => res.type('application/pdf').set('Content-Disposition', 'attachment; filename="' + n + '.pdf"').send(b);
  portal.get('/invoices/:id/pdf', async (req, res) => { const f = await own(req, 'invoices'); if (!f) return fail(res, 404, 'NOT_FOUND'); send(res, await invoicePdf({invoice: safeInvoice(f.row), business: shop(f.business), payments: await s.list('payments', f.t, {invoiceId: f.row.id}), lang: lang(req)}), f.row.number); });
  portal.get('/payments/:id/pdf', async (req, res) => { const f = await own(req, 'payments'); if (!f) return fail(res, 404, 'NOT_FOUND'); send(res, await receiptPdf({payment: safePayment({...f.row}), invoice: null, business: shop(f.business), lang: lang(req)}), f.row.receipt || 'receipt'); });

  const shared = async token => { if (!/^[\w-]{20,64}$/.test(token)) return null; const [row] = await s.system('shares', {hash: hash(token)}, {limit: 1}); if (!row || row.revoked || row.expiresAt < new Date().toISOString()) return null; const inv = await s.one('invoices', row.tenantId, {id: row.invoiceId}); return inv && {inv, business: await s.one('businesses', null, {id: row.tenantId})}; };
  open.get('/invoice/:token', async (req, res) => { const x = await shared(req.params.token); if (!x) return fail(res, 404, 'SHARE_INVALID'); res.json({invoice: safeInvoice(x.inv), shop: shop(x.business)}); });
  open.get('/invoice/:token/pdf', async (req, res) => { const x = await shared(req.params.token); if (!x) return fail(res, 404, 'SHARE_INVALID'); send(res, await invoicePdf({invoice: safeInvoice(x.inv), business: shop(x.business), lang: lang(req)}), x.inv.number); });
  return {portal, open};
}
