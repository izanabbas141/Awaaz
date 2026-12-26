/**
 * Business rules. `resolve` binds spoken names to saved records inside one tenant;
 * `execute` runs every confirmed action inside a single MongoDB transaction.
 */
import {discountOf, totals} from '../shared/totals.js';
import {addDays, datePK, instantPK} from './time.js';
import {entityOf} from './catalogue.js';
import {nameKey, similarity} from './lang/fold.js';
import {Reports} from './reports.js';
export {datePK};

const OPEN_STATES = ['unpaid', 'partly paid'];
export const due = i => Math.max(0, i.total - i.paid);
export {totals};
const statusOf = (total, paid, items) => items?.length && items.every(x => (x.returned || 0) >= x.quantity) ? 'returned' : paid >= total ? 'paid' : paid > 0 ? 'partly paid' : 'unpaid';
const CUSTOMER_EVENTS = ['invoice.created', 'invoice.discounted', 'invoice.cancelled', 'invoice.returned', 'reminder.sent', 'payment.recorded', 'payment.reversed'];
const now = () => new Date().toISOString();
const defined = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export class Business {
  constructor(store, cache) { this.s = store; this.reports = new Reports(store, cache); }
  invalidate(t) { return this.reports.invalidate(t); }
  dashboard(t) { return this.reports.dashboard(t); }

  async resolve(t, actions, choices = {}) {
    const prepared = actions.map(a => structuredClone(a)), resolved = {}, choicesNeeded = [], invoiceChoicesNeeded = [], cache = {}, entities = {};
    const load = async c => cache[c] ??= (await this.s.list(c, t, {})).filter(x => !x.archived);
    for (let i = 0; i < prepared.length; i++) {
      const a = prepared[i], e = entityOf(a); if (!e) continue;
      // A record created earlier in the same confirmed command can be referenced by later actions.
      const made = prepared.slice(0, i).findIndex(p => p.type === (e.kind === 'customer' ? 'customer.add' : e.kind === 'supplier' ? 'supplier.add' : '-') && (nameKey(p.name) === nameKey(e.ref) || p.phone === e.ref));
      if (made >= 0) { resolved[i] = '@' + made; continue; }
      const all = await load(e.collection), key = nameKey(e.ref);
      const archivedToo = /\.archive$/.test(a.type) ? await this.s.list(e.collection, t, {}) : all;
      const matches = archivedToo.filter(c => c.id === e.ref || c.phone === e.ref || (c.sku && c.sku === e.ref) || (c.barcode && c.barcode === e.ref) || nameKey(c.name) === key);
      const pool = matches.length ? matches : all;
      if (choices[i] && pool.some(c => c.id === choices[i])) resolved[i] = choices[i];
      else if (matches.length === 1) resolved[i] = matches[0].id;
      else choicesNeeded.push({index: i, kind: e.kind, name: e.ref, options: pool.map(c => ({c, r: similarity(c.name, e.ref)})).sort((x, y) => y.r - x.r).slice(0, 8).map(({c}) => ({id: c.id, name: c.name, phone: c.phone ? '•••• ' + c.phone.slice(-4) : ''}))});
      const found = resolved[i] && pool.find(c => c.id === resolved[i]); if (found) entities[i] = {kind: e.kind, id: found.id, name: found.name, ...(found.phone ? {phone: found.phone} : {})};
    }
    for (let i = 0; i < prepared.length; i++) {
      const a = prepared[i]; if (!['payment.record', 'invoice.discount'].includes(a.type) || !resolved[i]) continue;
      // "make a bill ... and give a discount" means the bill created in this same command.
      const created = prepared.slice(0, i).findLastIndex((p, j) => p.type === 'invoice.create' && resolved[j] === resolved[i]);
      if (!a.invoice && created >= 0) { a.invoice = '@' + created; continue; }
      if (a.invoice?.startsWith('@')) { if (created < 0) delete a.invoice; else continue; }
      const eligible = resolved[i].startsWith('@') ? [] : (await this.s.list('invoices', t, {customerId: resolved[i]})).filter(x => due(x) > 0);
      if (a.invoice && eligible.some(x => x.number === a.invoice)) continue;
      if (!a.invoice && eligible.length === 1) { a.invoice = eligible[0].number; continue; }
      invoiceChoicesNeeded.push({index: i, customer: a.customer, options: eligible.map(x => ({number: x.number, total: x.total, paid: x.paid, due: due(x), day: x.day}))});
    }
    return {actions: prepared, choices: resolved, entities, choicesNeeded, invoiceChoicesNeeded};
  }
  /** Use the saved selling price when a spoken invoice/stock command omitted it. Returns still-missing fields. */
  async fillPrices(t, actions, missing) {
    if (!missing.includes('price') || missing.some(m => m !== 'price') || actions.length !== 1) return missing;
    const a = actions[0], row = a.items?.[0] || a, products = (await this.s.list('stock', t, {})).filter(p => !p.archived && nameKey(p.name) === nameKey(row.name));
    if (products.length !== 1 || a.items?.length > 1 || a.type === 'purchase.create') return missing;
    row.price = products[0].price; return [];
  }

  async execute(t, command, session) {
    const s = this.s, outputs = [], events = [], made = {};
    const settings = (await s.one('businesses', null, {id: t}, session))?.settings || {};
    const x = {
      t, settings, day: datePK(), at: now(), made,
      list: (c, q = {}) => s.list(c, t, q, session), one: (c, q) => s.one(c, t, q, session),
      insert: (c, d) => s.insert(c, t, {createdAt: now(), ...d}, session),
      update: async (c, row, patch, inc = {}) => { if (!await s.update(c, t, {id: row.id, ...(row.version === undefined ? {} : {version: row.version})}, {...patch, updatedAt: now()}, session, {version: 1, ...inc})) throw Error('STALE_RECORD'); return {...row, ...patch, version: (row.version || 0) + 1}; },
      number: async p => p + '-' + datePK().slice(2, 4) + '-' + String(await s.next(t, p, session)).padStart(5, '0')
    };
    for (const [i, a] of command.actions.entries()) {
      x.emit = (kind, data = {}) => events.push({id: command.id + ':' + i + (events.some(e => e.id === command.id + ':' + i) ? ':' + events.length : ''), kind, ...data});
      const e = entityOf(a); let entity = null;
      if (e) {
        const id = command.choices?.[i]; entity = id?.startsWith('@') ? made[id] : id ? await x.one(e.collection, {id}) : null;
        if (!entity && !(a.type === 'product.save' && !a.product) && !(a.type === 'report.dues')) throw Error(e.kind === 'customer' ? 'CUSTOMER_REQUIRED' : e.kind === 'supplier' ? 'SUPPLIER_REQUIRED' : 'PRODUCT_REQUIRED');
      }
      x.index = i;
      const out = await handlers[a.type](x, a, entity, this); outputs.push({type: a.type, ...out});
      if (!a.type.startsWith('report.')) await x.insert('auditLogs', {commandId: command.id, action: a.type, method: command.method || 'manual', summary: defined({customer: out.customer, name: out.name, number: out.number, amount: out.amount ?? out.total}), reason: a.reason, day: x.day});
    }
    // Customer inbox rows commit atomically with the money movement; Kafka re-broadcasts the same stable IDs.
    for (const d of events) {
      if (d.customerId && CUSTOMER_EVENTS.includes(d.kind)) await x.insert('notifications', {eventId: d.id, audience: 'customer', customerId: d.customerId, kind: d.kind, number: d.number, amount: d.amount});
      if (d.kind === 'stock.low') await x.insert('notifications', {eventId: d.id, audience: 'owner', kind: d.kind, name: d.name, quantity: d.quantity});
    }
    return {outputs, events};
  }
}

async function openInvoice(x, a, c) {
  if (a.invoice?.startsWith('@')) { const inv = x.made['inv' + a.invoice]; if (!inv) throw Error('INVOICE_SELECTION_REQUIRED'); return x.one('invoices', {id: inv.id}); }
  const rows = (await x.list('invoices', {customerId: c.id})).filter(i => due(i) > 0 && (!a.invoice || i.number === a.invoice));
  if (rows.length !== 1) throw Error('INVOICE_SELECTION_REQUIRED'); return rows[0];
}
const findInvoice = async (x, ref) => { const i = await x.one('invoices', {number: ref}) || await x.one('invoices', {id: ref}); if (!i) throw Error('INVOICE_NOT_FOUND'); if (i.status === 'cancelled') throw Error('INVOICE_CANCELLED'); return i; };
async function findProduct(x, name) { const key = nameKey(name), rows = (await x.list('stock', {})).filter(p => !p.archived && nameKey(p.name) === key); return rows.find(p => p.name === name) || (rows.length === 1 ? rows[0] : null); }
async function moveStock(x, product, delta, reason, ref) {
  const quantity = product.quantity + delta;
  if (quantity < 0 && delta < 0 && !x.settings.allowNegativeStock) throw Object.assign(Error('INSUFFICIENT_STOCK'), {detail: {name: product.name, available: product.quantity}});
  const updated = await x.update('stock', product, {quantity});
  await x.insert('inventoryMovements', {productId: product.id, name: product.name, delta, balance: quantity, reason, ref, day: x.day});
  const limit = product.lowStock ?? x.settings.lowStock ?? 5;
  if (delta < 0 && product.quantity > limit && quantity <= limit) x.emit('stock.low', {name: product.name, quantity});
  return updated;
}
async function pay(x, c, inv, amount, {method = 'cash', reference, kind = 'payment', original} = {}) {
  const paid = inv.paid + amount; if (paid > inv.total) throw Error('PAYMENT_EXCEEDS_DUE'); if (paid < 0) throw Error('AMOUNT_INVALID');
  const receipt = await x.number(kind === 'payment' ? 'RCT' : 'REV');
  const updated = await x.update('invoices', inv, {paid, status: statusOf(inv.total, paid, inv.items)});
  await x.insert('payments', defined({customerId: c.id, customerName: c.name, invoiceId: inv.id, number: inv.number, receipt, amount, method, reference, kind, original, balance: due(updated), day: x.day}));
  return {receipt, invoice: updated};
}
const PERIOD = a => a.period || 'today';

const handlers = {
  async 'customer.add'(x, a) {
    if (await x.one('customers', {phone: a.phone})) throw Error('CUSTOMER_EXISTS');
    const c = await x.insert('customers', defined({name: a.name, phone: a.phone, address: a.address, version: 0}));
    x.made['@' + x.index] = c; x.emit('customer.added', {customerId: c.id}); return {name: c.name, phone: c.phone};
  },
  async 'customer.edit'(x, a, c) {
    if (a.version !== undefined && a.version !== (c.version || 0)) throw Error('STALE_RECORD');
    if (a.phone && a.phone !== c.phone && await x.one('customers', {phone: a.phone})) throw Error('CUSTOMER_EXISTS');
    const u = await x.update('customers', c, defined({name: a.name, phone: a.phone, address: a.address}));
    x.emit('customer.updated', {customerId: c.id}); return {name: u.name, phone: u.phone};
  },
  async 'customer.archive'(x, a, c) {
    if (!a.restore && (await x.list('invoices', {customerId: c.id})).some(i => due(i) > 0)) throw Error('CUSTOMER_HAS_DUES');
    await x.update('customers', c, {archived: !a.restore}); return {name: c.name, restored: Boolean(a.restore)};
  },
  async 'invoice.create'(x, a, c) {
    const items = [], sold = new Map();
    for (const line of a.items) {
      const p = await findProduct(x, line.name);
      items.push(defined({name: line.name, quantity: line.quantity, price: line.price, productId: p?.id, cost: p?.purchasePrice ?? null}));
      if (p) sold.set(p.id, {p, q: (sold.get(p.id)?.q || 0) + line.quantity});
    }
    const discount = discountOf(items, a);
    if (discount > items.reduce((n, i) => n + i.price * i.quantity, 0)) throw Error('DISCOUNT_INVALID');
    const sum = totals(items, discount, a.taxRate ?? x.settings.taxRate ?? 0), number = await x.number('INV');
    if (a.dueDate && a.dueDate < x.day) throw Error('DUE_DATE_PAST');
    const dueDate = a.dueDate || (x.settings.creditDays ? addDays(x.day, x.settings.creditDays) : undefined);
    const inv = await x.insert('invoices', defined({number, customerId: c.id, customerName: c.name, items, ...sum, paid: 0, status: sum.total === 0 ? 'paid' : 'unpaid', dueDate, note: a.note, day: x.day, version: 0}));
    x.made['inv@' + x.index] = inv;
    for (const {p, q} of sold.values()) await moveStock(x, p, -q, 'sale', number);
    x.emit('invoice.created', {customerId: c.id, number, amount: sum.total});
    if (discount) { await x.insert('discounts', {customerId: c.id, customerName: c.name, number, amount: discount, percent: a.discountPercent ?? null, day: x.day}); }
    let remaining = sum.total, paid = 0;
    if (a.paid) { const r = await pay(x, c, inv, a.paid, {method: a.method}); remaining = due(r.invoice); paid = a.paid; x.emit('payment.recorded', {customerId: c.id, number, amount: a.paid}); }
    return {customer: c.name, number, subtotal: sum.subtotal, discount, tax: sum.tax, total: sum.total, paid, remaining, invoiceId: inv.id};
  },
  async 'invoice.discount'(x, a, c) {
    const inv = await openInvoice(x, a, c), gross = inv.items.reduce((n, i) => n + i.price * (i.quantity - (i.returned || 0)), 0);
    const amount = a.amount ?? Math.round(gross * a.percent / 100);
    if (amount < 1 || amount > due(inv)) throw Error('DISCOUNT_INVALID');
    const sum = totals(inv.items, (inv.discount || 0) + amount, inv.taxRate || 0); if (sum.total < inv.paid) throw Error('DISCOUNT_INVALID');
    const u = await x.update('invoices', inv, {...sum, status: statusOf(sum.total, inv.paid, inv.items)});
    await x.insert('discounts', {customerId: c.id, customerName: c.name, number: inv.number, amount, percent: a.percent ?? null, day: x.day});
    x.emit('invoice.discounted', {customerId: c.id, number: inv.number, amount}); return {customer: c.name, amount, number: inv.number, remaining: due(u)};
  },
  async 'invoice.cancel'(x, a) {
    const inv = await findInvoice(x, a.invoice); if (inv.paid > 0) throw Error('INVOICE_HAS_PAYMENTS');
    await x.update('invoices', inv, {status: 'cancelled', total: 0, tax: 0, cost: 0, voided: {total: inv.total, tax: inv.tax || 0, reason: a.reason, at: x.at}});
    for (const i of inv.items) { const q = i.quantity - (i.returned || 0), p = i.productId && q ? await x.one('stock', {id: i.productId}) : null; if (p) await moveStock(x, p, q, 'cancel', inv.number); }
    x.emit('invoice.cancelled', {customerId: inv.customerId, number: inv.number, amount: inv.total}); return {customer: inv.customerName, number: inv.number, amount: inv.total};
  },
  async 'invoice.return'(x, a) {
    const inv = await findInvoice(x, a.invoice), items = structuredClone(inv.items);
    for (const r of a.items) {
      const line = items.find(i => nameKey(i.name) === nameKey(r.name)); if (!line || r.quantity > line.quantity - (line.returned || 0)) throw Error('RETURN_INVALID');
      line.returned = (line.returned || 0) + r.quantity;
      const p = line.productId ? await x.one('stock', {id: line.productId}) : null; if (p) await moveStock(x, p, r.quantity, 'return', inv.number);
    }
    // Scale the discount with the goods still sold so a full return always reaches exactly zero.
    const left = rows => rows.reduce((n, i) => n + i.price * (i.quantity - (i.returned || 0)), 0), before = left(inv.items), after = left(items);
    const sum = totals(items, before ? Math.round((inv.discount || 0) * after / before) : 0, inv.taxRate || 0), value = inv.total - sum.total, refund = Math.max(0, inv.paid - sum.total);
    const c = await x.one('customers', {id: inv.customerId});
    let current = await x.update('invoices', inv, {items, ...sum, status: statusOf(sum.total, inv.paid - refund, items), ...(refund ? {paid: inv.paid - refund} : {})});
    if (refund) await x.insert('payments', {customerId: c.id, customerName: c.name, invoiceId: inv.id, number: inv.number, receipt: await x.number('REV'), amount: -refund, method: a.method || 'cash', kind: 'refund', balance: due(current), day: x.day});
    x.emit('invoice.returned', {customerId: c.id, number: inv.number, amount: value}); return {customer: c.name, number: inv.number, amount: value, refund, remaining: due(current)};
  },
  async 'payment.record'(x, a, c) {
    const inv = await openInvoice(x, a, c); if (a.amount > due(inv)) throw Error('PAYMENT_EXCEEDS_DUE');
    const r = await pay(x, c, inv, a.amount, {method: a.method, reference: a.reference});
    x.emit('payment.recorded', {customerId: c.id, number: inv.number, amount: a.amount}); return {customer: c.name, amount: a.amount, number: inv.number, receipt: r.receipt, remaining: due(r.invoice)};
  },
  async 'payment.reverse'(x, a) {
    const p = await x.one('payments', {receipt: a.payment}) || await x.one('payments', {id: a.payment}); if (!p) throw Error('PAYMENT_NOT_FOUND');
    if (p.reversed || (p.kind || 'payment') !== 'payment') throw Error('ALREADY_REVERSED');
    const inv = await x.one('invoices', {id: p.invoiceId}), c = await x.one('customers', {id: p.customerId}); if (!inv || inv.paid < p.amount) throw Error('AMOUNT_INVALID');
    await x.update('payments', p, {reversed: {at: x.at, reason: a.reason}});
    const r = await pay(x, c, inv, -p.amount, {method: p.method, kind: 'reversal', original: p.receipt || p.id});
    x.emit('payment.reversed', {customerId: c.id, number: inv.number, amount: p.amount}); return {customer: c.name, amount: p.amount, number: inv.number, receipt: r.receipt, remaining: due(r.invoice)};
  },
  async 'stock.update'(x, a) {
    const p = await findProduct(x, a.name) || await x.insert('stock', {name: a.name, key: nameKey(a.name), quantity: 0, price: a.price, purchasePrice: null, version: 0});
    const u = await moveStock(x, p, a.quantity, 'intake', null); if (p.price !== a.price) await x.update('stock', u, {price: a.price});
    x.emit('stock.updated'); return {name: p.name, quantity: a.quantity, price: a.price, balance: u.quantity};
  },
  async 'stock.adjust'(x, a, p) { const u = await moveStock(x, p, a.quantity, 'adjustment', a.reason); x.emit('stock.updated'); return {name: p.name, quantity: a.quantity, balance: u.quantity}; },
  async 'product.save'(x, a, p) {
    const {type, product, version, quantity, ...fields} = a, rows = await x.list('stock', {});
    if (rows.some(r => r.id !== p?.id && !r.archived && (nameKey(r.name) === nameKey(a.name) || (a.sku && r.sku === a.sku) || (a.barcode && r.barcode === a.barcode)))) throw Error('PRODUCT_EXISTS');
    if (p) { if (version !== undefined && version !== (p.version || 0)) throw Error('STALE_RECORD'); await x.update('stock', p, {...fields, key: nameKey(a.name)}); }
    else { const row = await x.insert('stock', {purchasePrice: null, ...fields, key: nameKey(a.name), quantity: 0, version: 0}); if (quantity) await moveStock(x, row, quantity, 'opening', null); }
    x.emit('stock.updated'); return {name: a.name, price: a.price, quantity: p ? p.quantity : quantity || 0};
  },
  async 'product.archive'(x, a, p) { await x.update('stock', p, {archived: !a.restore}); return {name: p.name, restored: Boolean(a.restore)}; },
  async 'supplier.add'(x, a) {
    const key = nameKey(a.name); if (await x.one('suppliers', {key}) || (a.phone && await x.one('suppliers', {phone: a.phone}))) throw Error('SUPPLIER_EXISTS');
    const row = await x.insert('suppliers', defined({name: a.name, key, phone: a.phone, address: a.address, version: 0})); x.made['@' + x.index] = row; return {name: row.name, phone: row.phone};
  },
  async 'supplier.edit'(x, a, p) {
    if (a.version !== undefined && a.version !== (p.version || 0)) throw Error('STALE_RECORD');
    if (a.name) { const other = await x.one('suppliers', {key: nameKey(a.name)}); if (other && other.id !== p.id) throw Error('SUPPLIER_EXISTS'); }
    const u = await x.update('suppliers', p, defined({name: a.name, key: a.name && nameKey(a.name), phone: a.phone, address: a.address})); return {name: u.name, phone: u.phone};
  },
  async 'purchase.create'(x, a, sup) {
    const total = a.items.reduce((n, i) => n + i.quantity * i.cost, 0), paid = a.paid || 0; if (!Number.isSafeInteger(total) || total > 1000000000) throw Error('AMOUNT_INVALID'); if (paid > total) throw Error('PAYMENT_EXCEEDS_DUE');
    const number = await x.number('PUR'), items = [];
    for (const i of a.items) {
      const p = await findProduct(x, i.name) || await x.insert('stock', {name: i.name, key: nameKey(i.name), quantity: 0, price: i.price || i.cost, purchasePrice: null, version: 0});
      // Moving average cost, rounded to a whole rupee.
      const held = p.purchasePrice == null ? 0 : Math.max(0, p.quantity), average = Math.round((held * (p.purchasePrice || 0) + i.quantity * i.cost) / (held + i.quantity));
      const moved = await moveStock(x, p, i.quantity, 'purchase', number); await x.update('stock', moved, defined({purchasePrice: average, price: i.price})); items.push({name: i.name, quantity: i.quantity, cost: i.cost, productId: p.id});
    }
    await x.insert('purchases', {number, supplierId: sup.id, supplierName: sup.name, items, total, paid, day: x.day, version: 0});
    if (paid) await x.insert('supplierPayments', {supplierId: sup.id, supplierName: sup.name, amount: paid, method: a.method || 'cash', number, day: x.day});
    x.emit('stock.updated'); return {supplier: sup.name, number, total, paid, remaining: total - paid};
  },
  async 'supplier.pay'(x, a, sup) {
    const open = (await x.list('purchases', {supplierId: sup.id})).filter(p => p.total > p.paid).sort((p, q) => p.createdAt.localeCompare(q.createdAt)), owed = open.reduce((n, p) => n + p.total - p.paid, 0);
    if (a.amount > owed) throw Error('PAYMENT_EXCEEDS_PAYABLE');
    let left = a.amount; for (const p of open) { if (!left) break; const part = Math.min(left, p.total - p.paid); await x.update('purchases', p, {paid: p.paid + part}); left -= part; }
    await x.insert('supplierPayments', {supplierId: sup.id, supplierName: sup.name, amount: a.amount, method: a.method || 'cash', day: x.day}); return {supplier: sup.name, amount: a.amount, remaining: owed - a.amount};
  },
  async 'expense.add'(x, a) {
    if (a.date && a.date > x.day) throw Error('DATE_FUTURE'); const number = await x.number('EXP');
    await x.insert('expenses', {number, category: a.category, amount: a.amount, note: a.note || '', method: a.method || 'cash', day: a.date || x.day, version: 0}); x.emit('expense.recorded'); return {number, category: a.category, amount: a.amount, name: a.note};
  },
  async 'expense.void'(x, a) {
    const e = await x.one('expenses', {number: a.expense}) || await x.one('expenses', {id: a.expense}); if (!e) throw Error('EXPENSE_NOT_FOUND'); if (e.voided) throw Error('ALREADY_REVERSED');
    await x.update('expenses', e, {voided: {amount: e.amount, reason: a.reason, at: x.at}, amount: 0}); x.emit('expense.recorded'); return {number: e.number, amount: e.amount};
  },
  async 'reminder.send'(x, a, c) {
    const amount = (await x.list('invoices', {customerId: c.id})).reduce((n, i) => n + due(i), 0); if (!amount) throw Error('NO_DUES');
    await x.insert('reminders', {customerId: c.id, customerName: c.name, amount, status: 'delivered', channel: 'in-app', source: 'manual', deliveredAt: x.at, day: x.day});
    x.emit('reminder.sent', {customerId: c.id, amount}); return {customer: c.name, amount};
  },
  async 'reminder.schedule'(x, a, c) {
    const dueAt = instantPK(a.date, a.time); if (dueAt <= x.at) throw Error('DUE_DATE_PAST');
    await x.insert('reminders', {customerId: c.id, customerName: c.name, amount: null, status: 'scheduled', channel: 'in-app', source: 'scheduled', dueAt, day: a.date}); return {customer: c.name, date: a.date, time: a.time || '09:00'};
  },
  async 'report.sales'(x, a, _, b) { const r = await b.reports.period(x.t, PERIOD(a)); return {period: PERIOD(a), total: r.sales, count: r.invoices}; },
  async 'report.expenses'(x, a, _, b) { const r = await b.reports.period(x.t, a.period || 'today'); return {period: a.period || 'today', total: r.expenses}; },
  async 'report.profit'(x, a, _, b) { const r = await b.reports.period(x.t, a.period || 'month'); return {period: a.period || 'month', total: r.profit, costUnknown: r.costUnknown}; },
  async 'report.dues'(x, a, c, b) { const rows = await b.reports.dues(x.t, c?.id); return {rows: rows.map(r => ({name: r.name, amount: r.amount})), total: rows.reduce((n, r) => n + r.amount, 0), ...(c ? {customer: c.name} : {})}; },
  async 'report.stock'(x) { const limit = x.settings.lowStock ?? 5; return {rows: (await x.list('stock', {})).filter(p => !p.archived && p.quantity <= (p.lowStock ?? limit)).map(p => ({name: p.name, quantity: p.quantity}))}; },
  async 'report.best'(x, a, _, b) { const best = (await b.reports.topCustomers(x.t, 'month', 1))[0]; return {name: best?.name || '—', amount: best?.amount || 0}; }
};
export {OPEN_STATES};
