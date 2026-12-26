/** Owner read models, settings, sharing and exports. All writes to the books go through commands. */
import express from 'express';
import {createHmac, randomBytes} from 'node:crypto';
import {z} from 'zod';
import {UI_LANGUAGES, PERIODS} from '../catalogue.js';
import {due} from '../domain.js';
import {range, datePK} from '../time.js';
import {invoicePdf, receiptPdf, tablePdf} from '../pdf.js';
import {xlsx} from '../xlsx.js';
import {demoSamples, llm} from '../ai.js';
import {translate, isRtl, rupees} from '../../shared/i18n.js';
import {parse, fail, paging, escapeRegex} from '../http.js';

const LISTS = {
  customers: ['name', 'phone', 'address'], invoices: ['number', 'customerName', 'items.name'], payments: ['receipt', 'number', 'customerName', 'reference'], stock: ['name', 'sku', 'barcode', 'category'],
  suppliers: ['name', 'phone'], purchases: ['number', 'supplierName', 'items.name'], supplierPayments: ['supplierName', 'number'], expenses: ['number', 'note', 'category'], discounts: ['number', 'customerName'],
  reminders: ['customerName'], commands: ['transcript'], inventoryMovements: ['name', 'ref'], auditLogs: ['action', 'summary.name', 'summary.customer', 'summary.number']
};
const DATED = new Set(['invoices', 'payments', 'purchases', 'supplierPayments', 'expenses', 'discounts', 'inventoryMovements', 'auditLogs']);
const settingsSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(), ownerName: z.string().trim().max(80).optional(), category: z.string().trim().max(60).optional(), address: z.string().trim().max(200).optional(), taxId: z.string().trim().max(40).optional(), language: z.enum(UI_LANGUAGES).optional(),
  settings: z.object({taxRate: z.number().int().min(0).max(50).optional(), creditDays: z.number().int().min(0).max(365).optional(), lowStock: z.number().int().min(0).max(100000).optional(), allowNegativeStock: z.boolean().optional(), autoReminders: z.boolean().optional()}).strict().optional()
}).strict();
const langOf = req => UI_LANGUAGES.includes(req.query.lang) ? req.query.lang : 'ur';

export function ownerRoutes({s, business, auth, health, secret, publicUrl, demo}) {
  const r = express.Router(), reports = business.reports;
  const profile = async t => { const b = await s.one('businesses', null, {id: t}); return b && {id: b.id, name: b.name, phone: b.phone, ownerName: b.ownerName || '', category: b.category || '', address: b.address || '', taxId: b.taxId || '', currency: 'PKR', language: b.language || 'ur', logo: b.logo || null, settings: {taxRate: 0, creditDays: 0, lowStock: 5, allowNegativeStock: false, autoReminders: true, ...b.settings}}; };
  const file = (res, buffer, type, name) => res.type(type).set('Content-Disposition', 'attachment; filename="' + name + '"').send(buffer);
  const hash = token => createHmac('sha256', secret).update('share:' + token).digest('hex');

  async function list(name, t, query = {}, exact = {}) {
    const o = parse(paging, query), q = {...exact};
    if (o.q) { const re = {$regex: escapeRegex(o.q), $options: 'i'}; q.$or = LISTS[name].map(f => ({[f]: re})); }
    if (o.status) q.status = o.status === 'overdue' ? {$in: ['unpaid', 'partly paid']} : o.status; if (o.status === 'overdue') q.dueDate = {$lt: datePK()};
    for (const k of ['customerId', 'supplierId', 'productId', 'category']) if (o[k]) q[k] = o[k];
    if (DATED.has(name) && (o.from || o.to)) q.day = {...(o.from ? {$gte: o.from} : {}), ...(o.to ? {$lte: o.to} : {})};
    if (['customers', 'stock', 'suppliers'].includes(name) && query.archived !== undefined) q.archived = o.archived === '1' ? true : {$ne: true};
    const sort = ['customers', 'stock', 'suppliers'].includes(name) && o.page ? {name: 1} : {createdAt: -1};
    const rows = await s.list(name, t, q, undefined, o.page ? {sort, skip: (o.page - 1) * o.limit, limit: o.limit} : {sort});
    let out = rows.map(({tenantId, ...x}) => x); if (name === 'commands') out = await freshen(t, out);
    if (!o.page) return out; const total = await s.count(name, t, q); return {rows: out, total, page: o.page, pages: Math.max(1, Math.ceil(total / o.limit))};
  }
  async function freshen(t, rows) {
    for (const c of rows) {
      delete c.domainEvents; if (['ready', 'clarification'].includes(c.status) && c.expiresAt < Date.now()) c.status = 'expired';
      if (['received', 'understanding'].includes(c.status) && Date.now() - Date.parse(c.processingStartedAt || c.createdAt) > 12 * 60000 && await s.update('commands', t, {id: c.id, status: c.status}, {status: 'failed', error: 'PROCESSING_FAILED'})) Object.assign(c, {status: 'failed', error: 'PROCESSING_FAILED'});
    } return rows;
  }
  for (const name of Object.keys(LISTS)) r.get('/' + name, async (req, res) => res.json(await list(name, req.tenant, req.query)));
  r.get('/commands/:id', async (req, res) => { const c = await s.one('commands', req.tenant, {id: req.params.id}); if (!c) return fail(res, 404, 'NOT_FOUND'); delete c.tenantId; res.json((await freshen(req.tenant, [c]))[0]); });
  r.get('/dashboard', async (req, res) => res.json(await business.dashboard(req.tenant)));
  // V4 aggregate endpoint kept for older clients.
  r.get('/owner/state', async (req, res) => { const names = ['customers', 'invoices', 'payments', 'stock', 'reminders', 'commands'], [dashboard, ...v] = await Promise.all([business.dashboard(req.tenant), ...names.map(n => list(n, req.tenant))]); res.json({dashboard, ...Object.fromEntries(names.map((n, i) => [n, v[i]]))}); });
  const rangeQuery = q => parse(z.object({period: z.enum([...PERIODS, '7d', '30d', 'lastMonth', 'custom']).default('month'), from: paging.shape.from, to: paging.shape.to}), {period: q.period || undefined, from: q.from || undefined, to: q.to || undefined});
  r.get('/analytics', async (req, res) => { const q = rangeQuery(req.query); res.json(await reports.analytics(req.tenant, q.period, q.from, q.to)); });

  r.get('/customers/:id/ledger', async (req, res) => {
    const c = await s.one('customers', req.tenant, {id: req.params.id}); if (!c) return fail(res, 404, 'NOT_FOUND'); const q = {customerId: c.id}, [invoices, payments, discounts, reminders, verified] = await Promise.all([...['invoices', 'payments', 'discounts', 'reminders'].map(n => list(n, req.tenant, q)), s.one('phoneLogins', null, {phone: c.phone})]);
    const sum = (a, f) => a.reduce((n, x) => n + f(x), 0); delete c.tenantId;
    res.json({customer: {...c, verified: Boolean(verified)}, invoices, payments, discounts, reminders, totals: {billed: sum(invoices, i => i.total), paid: sum(invoices, i => i.paid), discount: sum(invoices, i => i.discount || 0), due: sum(invoices, due)}});
  });
  r.get('/suppliers/:id/ledger', async (req, res) => {
    const c = await s.one('suppliers', req.tenant, {id: req.params.id}); if (!c) return fail(res, 404, 'NOT_FOUND'); const q = {supplierId: c.id}, [purchases, payments] = await Promise.all([list('purchases', req.tenant, q), list('supplierPayments', req.tenant, q)]); delete c.tenantId;
    const total = purchases.reduce((n, p) => n + p.total, 0), paid = purchases.reduce((n, p) => n + p.paid, 0); res.json({supplier: c, purchases, payments, totals: {total, paid, due: total - paid}});
  });
  r.get('/balances', async (req, res) => {
    const [customers, suppliers] = await Promise.all([reports.dues(req.tenant), s.aggregate('purchases', req.tenant, [{$group: {_id: '$supplierId', amount: {$sum: {$subtract: ['$total', '$paid']}}}}])]);
    res.json({customers: Object.fromEntries(customers.map(d => [d.customerId, d.amount])), suppliers: Object.fromEntries(suppliers.map(d => [d._id, d.amount]))});
  });
  r.get('/search', async (req, res) => {
    const q = z.string().trim().min(1).max(80).parse(req.query.q), take = n => list(n, req.tenant, {q, page: 1, limit: 5}).then(x => x.rows), [customers, invoices, products, suppliers] = await Promise.all(['customers', 'invoices', 'stock', 'suppliers'].map(take));
    res.json({customers: customers.map(c => ({id: c.id, name: c.name, phone: c.phone})), invoices: invoices.map(i => ({id: i.id, number: i.number, name: i.customerName, total: i.total})), products: products.map(p => ({id: p.id, name: p.name, quantity: p.quantity})), suppliers: suppliers.map(p => ({id: p.id, name: p.name}))});
  });
  r.get('/samples', (req, res) => res.json(demoSamples.map(x => ({id: x.id, text: {...x.text, en: x.english}}))));

  r.get('/alerts', async (req, res) => { const rows = await s.list('notifications', req.tenant, {audience: 'owner'}, undefined, {sort: {createdAt: -1}, limit: 50}); res.json({unread: rows.filter(n => !n.readAt).length, rows: rows.map(({tenantId, ...n}) => n)}); });
  r.post('/alerts/read', async (req, res) => { await s.updateMany('notifications', req.tenant, {audience: 'owner', readAt: {$exists: false}}, {readAt: new Date().toISOString()}); res.json({ok: true}); });

  r.get('/business', async (req, res) => { const b = await profile(req.tenant); res.json({...b, businesses: (await s.ownedBusinesses(b.phone)).map(x => ({id: x.id, name: x.name}))}); });
  r.post('/business', async (req, res) => {
    const v = parse(settingsSchema, req.body), old = await profile(req.tenant); await s.update('businesses', null, {id: req.tenant}, {...v, ...(v.settings ? {settings: {...old.settings, ...v.settings}} : {}), updatedAt: new Date().toISOString()});
    await s.insert('auditLogs', req.tenant, {action: 'settings.update', method: 'manual', summary: {name: Object.keys({...v, ...v.settings}).filter(k => k !== 'settings').join(', ')}, day: datePK(), createdAt: new Date().toISOString()}); await business.invalidate(req.tenant); res.json(await profile(req.tenant));
  });
  r.post('/business/logo', express.json({limit: '450kb'}), async (req, res) => {
    const logo = z.object({logo: z.string().max(420000).nullable()}).strict().parse(req.body).logo;
    if (logo !== null) { const m = logo.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/), b = m && Buffer.from(m[2], 'base64'); if (!b || b.length > 300 * 1024 || !(m[1] === 'png' ? b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) : b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')))) throw Error('LOGO_INVALID'); }
    await s.update('businesses', null, {id: req.tenant}, {logo}); res.json({ok: true});
  });
  r.post('/business/new', async (req, res) => {
    const v = parse(z.object({name: z.string().trim().min(1).max(80)}).strict(), req.body), current = await profile(req.tenant), owned = await s.ownedBusinesses(current.phone); if (owned.length >= 10) return fail(res, 400, 'VALIDATION_FAILED');
    const b = await s.insert('businesses', null, {phone: current.phone, seq: Math.max(1, ...owned.map(x => x.seq || 1)) + 1, name: v.name, language: current.language, ownerName: current.ownerName, createdAt: new Date().toISOString()}); res.status(201).json({id: b.id, name: b.name});
  });
  r.post('/business/switch', async (req, res) => {
    const {id} = parse(z.object({id: z.string().uuid()}).strict(), req.body), current = await profile(req.tenant); if (!(await s.ownedBusinesses(current.phone)).some(b => b.id === id)) return fail(res, 403, 'FORBIDDEN');
    const tokens = await auth.issue({sub: id, tenantId: id, role: 'owner'}); if (req.get('x-awaaz-web') !== '1') return res.json(tokens);
    res.cookie('awaaz_refresh', tokens.refresh, {httpOnly: true, sameSite: 'strict', secure: publicUrl.startsWith('https:'), path: '/api/auth', maxAge: 7 * 86400000}); res.json({access: tokens.access, role: 'owner'});
  });

  r.get('/invoices/:id', async (req, res) => {
    const invoice = await s.one('invoices', req.tenant, {id: req.params.id}) || await s.one('invoices', req.tenant, {number: req.params.id}); if (!invoice) return fail(res, 404, 'INVOICE_NOT_FOUND');
    const payments = await list('payments', req.tenant, {}, {number: invoice.number}); delete invoice.tenantId; res.json({invoice, payments});
  });
  r.post('/invoices/:id/share', async (req, res) => {
    const inv = await s.one('invoices', req.tenant, {id: req.params.id}); if (!inv) return fail(res, 404, 'NOT_FOUND'); const token = randomBytes(24).toString('base64url');
    // Only a keyed hash is stored, so a database leak does not expose working links.
    await s.insert('shares', req.tenant, {hash: hash(token), invoiceId: inv.id, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(), createdAt: new Date().toISOString()});
    res.json({url: publicUrl + '/#/i/' + token, local: !publicUrl.startsWith('https:'), days: 30});
  });
  r.post('/invoices/:id/unshare', async (req, res) => { await s.updateMany('shares', req.tenant, {invoiceId: req.params.id}, {revoked: true}); res.json({ok: true}); });
  r.get('/invoices/:id/pdf', async (req, res) => {
    const invoice = await s.one('invoices', req.tenant, {id: req.params.id}); if (!invoice) return fail(res, 404, 'NOT_FOUND'); const payments = await s.list('payments', req.tenant, {invoiceId: invoice.id}), token = randomBytes(24).toString('base64url');
    await s.insert('shares', req.tenant, {hash: hash(token), invoiceId: invoice.id, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(), createdAt: new Date().toISOString()});
    file(res, await invoicePdf({invoice, business: await profile(req.tenant), payments, lang: langOf(req), link: publicUrl + '/#/i/' + token}), 'application/pdf', invoice.number + '.pdf');
  });
  r.get('/payments/:id/pdf', async (req, res) => { const payment = await s.one('payments', req.tenant, {id: req.params.id}); if (!payment) return fail(res, 404, 'NOT_FOUND'); file(res, await receiptPdf({payment, invoice: await s.one('invoices', req.tenant, {id: payment.invoiceId}), business: await profile(req.tenant), lang: langOf(req)}), 'application/pdf', (payment.receipt || 'receipt') + '.pdf'); });

  const T = l => (k, p) => translate(l, k, p);
  const EXPORTS = {
    sales: async (t, g, T) => { const v = await list('invoices', t, g); return {headers: ['invoice', 'date', 'customer', 'subtotal', 'discount', 'total', 'paid', 'due'], rows: v.map(i => [i.number, i.day, i.customerName, i.subtotal ?? i.total, i.discount || 0, i.total, i.paid, due(i)]), totals: [['total', v.reduce((n, i) => n + i.total, 0)], ['paid', v.reduce((n, i) => n + i.paid, 0)]]}; },
    payments: async (t, g, T) => { const v = await list('payments', t, g); return {headers: ['receipt', 'date', 'customer', 'invoice', 'method', 'amount'], rows: v.map(p => [p.receipt || '-', p.day, p.customerName, p.number, T('m.' + (p.method || 'cash')), p.amount]), totals: [['total', v.reduce((n, p) => n + p.amount, 0)]]}; },
    expenses: async (t, g, T) => { const v = await list('expenses', t, g); return {headers: ['date', 'category', 'note', 'method', 'amount'], rows: v.map(e => [e.day, T('e.' + e.category), e.note, T('m.' + e.method), e.amount]), totals: [['total', v.reduce((n, e) => n + e.amount, 0)]]}; },
    customers: async t => { const [c, d] = await Promise.all([list('customers', t), reports.dues(t)]), m = new Map(d.map(x => [x.customerId, x.amount])); return {headers: ['name', 'phone', 'due'], rows: c.map(x => [x.name, x.phone, m.get(x.id) || 0]).sort((a, b) => b[2] - a[2]), totals: [['total', d.reduce((n, x) => n + x.amount, 0)]]}; },
    products: async (t, g) => { const v = await reports.topProducts(t, {from: g.from, to: g.to}, 500); return {headers: ['item', 'quantity', 'total'], rows: v.map(p => [p.name, p.quantity, p.revenue]), totals: [['total', v.reduce((n, p) => n + p.revenue, 0)]]}; },
    inventory: async t => { const v = await list('stock', t, {archived: '0'}); return {headers: ['item', 'sku', 'quantity', 'buyPrice', 'sellPrice', 'total'], rows: v.map(p => [p.name, p.sku || '', p.quantity, p.purchasePrice ?? '-', p.price, p.purchasePrice == null ? '-' : p.quantity * p.purchasePrice]), totals: [['k.inventory', v.reduce((n, p) => n + Math.max(0, p.quantity) * (p.purchasePrice || 0), 0)]]}; },
    suppliers: async t => { const [v, p] = await Promise.all([list('suppliers', t), s.aggregate('purchases', t, [{$group: {_id: '$supplierId', total: {$sum: '$total'}, paid: {$sum: '$paid'}}}])]), m = new Map(p.map(x => [x._id, x])); return {headers: ['name', 'phone', 'total', 'paid', 'payable'], rows: v.map(x => { const y = m.get(x.id) || {total: 0, paid: 0}; return [x.name, x.phone || '', y.total, y.paid, y.total - y.paid]; }), totals: [['payable', p.reduce((n, x) => n + x.total - x.paid, 0)]]}; }
  };
  r.get('/export/:kind.:format', async (req, res) => {
    const {kind, format} = req.params; if (!Object.hasOwn(EXPORTS, kind) || !['pdf', 'xlsx'].includes(format)) return fail(res, 404, 'NOT_FOUND');
    const lang = langOf(req), t = T(lang), q = rangeQuery(req.query), g = range(q.period, q.from, q.to), data = await EXPORTS[kind](req.tenant, {from: g.from, to: g.to}, t), title = t('report.' + kind), headers = data.headers.map(h => t(h)), name = 'awaaz-' + kind + '-' + g.from + '-' + g.to;
    if (format === 'xlsx') return file(res, xlsx({title, headers, rows: [...data.rows, ...data.totals.map(([k, v]) => [t(k), ...Array(Math.max(0, headers.length - 2)).fill(''), v])], rtl: isRtl(lang)}), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name + '.xlsx');
    file(res, await tablePdf({title, sub: ['customers', 'inventory', 'suppliers'].includes(kind) ? datePK() : g.from + ' – ' + g.to, headers, rows: data.rows, totals: data.totals.map(([k, v]) => [t(k), rupees(v)]), business: await profile(req.tenant), lang}), 'application/pdf', name + '.pdf');
  });
  r.get('/customers/:id/statement.pdf', async (req, res) => {
    const c = await s.one('customers', req.tenant, {id: req.params.id}); if (!c) return fail(res, 404, 'NOT_FOUND'); const lang = langOf(req), t = T(lang), [inv, pay] = await Promise.all([s.list('invoices', req.tenant, {customerId: c.id}), s.list('payments', req.tenant, {customerId: c.id})]);
    const rows = [...inv.map(i => [i.createdAt, i.day, i.number, i.total, 0]), ...pay.map(p => [p.createdAt, p.day, p.receipt || p.number, 0, p.amount])].sort((a, b) => a[0].localeCompare(b[0])); let bal = 0;
    file(res, await tablePdf({title: t('statement'), sub: c.name + ' · ' + c.phone, headers: ['date', 'reference', 'billed', 'paid', 'due'].map(k => t(k)), rows: rows.map(([, d, n, a, b]) => [d, n, a, b, bal += a - b]), totals: [[t('due'), rupees(inv.reduce((n, i) => n + due(i), 0))]], business: await profile(req.tenant), lang}), 'application/pdf', 'statement-' + c.phone.slice(-4) + '.pdf');
  });
  r.get('/backup', async (req, res) => {
    const names = [...Object.keys(LISTS).filter(n => n !== 'commands'), 'notifications'], data = Object.fromEntries(await Promise.all(names.map(async n => [n, (await s.list(n, req.tenant)).map(({tenantId, ...x}) => x)])));
    await s.insert('auditLogs', req.tenant, {action: 'data.export', method: 'manual', summary: {}, day: datePK(), createdAt: new Date().toISOString()}); file(res, JSON.stringify({format: 'awaaz-v5', at: new Date().toISOString(), business: await profile(req.tenant), data}, null, 1), 'application/json', 'awaaz-backup-' + datePK() + '.json');
  });
  r.post('/insights/ai', async (req, res) => {
    const {language, period} = parse(z.object({language: z.enum(UI_LANGUAGES), period: z.string().max(20)}).strict(), req.body), a = await reports.analytics(req.tenant, rangeQuery({period}).period), lines = a.insights.map(i => translate(language, 'in.' + i.key, {...i.params, ...(i.params.amount !== undefined ? {amount: rupees(i.params.amount)} : {})}));
    const facts = [translate(language, 'k.sales') + ': ' + rupees(a.kpis.sales.value), translate(language, 'k.expenses') + ': ' + rupees(a.kpis.expenses.value), translate(language, 'k.dues') + ': ' + rupees(a.kpis.dues.value), ...lines]; if (demo) return fail(res, 503, 'AI_UNAVAILABLE');
    let text; try { text = (await llm('Write a friendly 2-3 sentence shop summary in the same language as these facts. Use only these facts and copy numbers exactly. Do not add advice about anything else. Facts:\n' + facts.join('\n'), {maxTokens: 220, timeout: 60000})).trim(); } catch { throw Error('AI_UNAVAILABLE'); }
    const digits = x => (x.match(/\d[\d,.]*/g) || []).map(n => n.replace(/[,.]/g, '')), known = new Set(digits(facts.join(' '))); if (!text || digits(text).some(n => !known.has(n))) throw Error('AI_UNAVAILABLE'); // never show an invented figure
    res.json({text: text.slice(0, 800)});
  });
  r.get('/services', async (req, res) => res.json(await health()));
  return {router: r, profile, hash};
}
