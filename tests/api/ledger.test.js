import test from 'node:test';
import assert from 'node:assert/strict';
import {act, command, get, headers, login, setup} from '../helpers.js';
const ALI = '03011234567';
async function shop(phone = '03009990001') { const a = await setup(), t = await login(a.http, phone); await a.http.post('/api/onboard').set(headers(t)).send({name: 'Test shop', language: 'ur'}); const ok = async x => { const r = await act(a, t, x); assert.equal(r.status, 'done', JSON.stringify(r)); return r.outputs; }; return {a, t, ok}; }

test('owner and customer see the specified balance: 5000 - 500 = 4500, 2000 paid, 2500 left', async () => {
  const {a, t, ok} = await shop();
  await ok([{type: 'customer.add', name: 'Ali', phone: ALI}]); await ok([{type: 'invoice.create', customer: 'Ali', items: [{name: 'Rice', quantity: 1, price: 5000}]}]);
  await ok([{type: 'invoice.discount', customer: 'Ali', amount: 500}]); const [p] = await ok([{type: 'payment.record', customer: 'Ali', amount: 2000, method: 'easypaisa'}]); assert.equal(p.remaining, 2500); assert.match(p.receipt, /^RCT-\d\d-\d{5}$/);
  const c = await login(a.http, ALI, 'customer'), [mine] = await get(a, c, '/customer'); assert.deepEqual(mine.totals, {billed: 4500, paid: 2000, discount: 500, due: 2500}); assert.deepEqual(mine.notifications.map(n => n.kind).sort(), ['invoice.created', 'invoice.discounted', 'payment.recorded']);
  const owner = await get(a, t, '/customers/' + (await get(a, t, '/customers'))[0].id + '/ledger'); assert.deepEqual(owner.totals, mine.totals); assert.equal(owner.customer.verified, true); await a.close();
});
test('one spoken sentence creates a bill and its discount atomically; a correction keeps the last amount', async () => {
  const {a, t, ok} = await shop(); await ok([{type: 'customer.add', name: 'علی', phone: ALI}]);
  const c = await command(a, t, 'علی کا 5000 کا بل بناؤ اور اس کو 500 ڈسکاؤنٹ دو'); assert.equal(c.status, 'done', JSON.stringify(c)); assert.equal((await get(a, t, '/invoices'))[0].total, 4500);
  const d = await command(a, t, 'علی کو 5000 کا بل بھیجو، نہیں 4000 کا بھیجو', false); assert.equal(d.actions[0].items[0].price, 4000); assert.ok(d.assumed.includes('corrected')); assert.equal((await get(a, t, '/invoices')).length, 1); await a.close();
});
test('a failing later action rolls back everything in the command', async () => {
  const {a, t, ok} = await shop(); await ok([{type: 'customer.add', name: 'Ali', phone: ALI}, {type: 'product.save', name: 'Tea', price: 100, purchasePrice: 80, quantity: 3}]);
  const r = await act(a, t, [{type: 'expense.add', category: 'rent', amount: 900}, {type: 'invoice.create', customer: 'Ali', items: [{name: 'Tea', quantity: 5, price: 100}]}]); assert.equal(r.error, 'INSUFFICIENT_STOCK'); assert.deepEqual(r.detail, {name: 'Tea', available: 3});
  assert.equal((await get(a, t, '/expenses')).length, 0); assert.equal((await get(a, t, '/invoices')).length, 0); assert.equal((await get(a, t, '/stock'))[0].quantity, 3); assert.equal((await get(a, t, '/commands/' + r.id)).status, 'failed'); await a.close();
});
test('stock: sale, return with refund, cancellation, adjustment and moving average cost', async () => {
  const {a, t, ok} = await shop(); await ok([{type: 'customer.add', name: 'Ali', phone: ALI}, {type: 'supplier.add', name: 'Akbar'}, {type: 'product.save', name: 'Tea', price: 100, purchasePrice: 60, quantity: 10}]);
  await ok([{type: 'purchase.create', supplier: 'Akbar', items: [{name: 'Tea', quantity: 10, cost: 80}], paid: 300}]); let [p] = await get(a, t, '/stock'); assert.equal(p.quantity, 20); assert.equal(p.purchasePrice, 70);
  const [i] = await ok([{type: 'invoice.create', customer: 'Ali', items: [{name: 'Tea', quantity: 8, price: 100}], discount: 80, paid: 720}]); assert.equal(i.total, 720); assert.equal(i.remaining, 0);
  const [r] = await ok([{type: 'invoice.return', invoice: i.number, items: [{name: 'Tea', quantity: 4}]}]); assert.equal(r.refund, 360); let [inv] = await get(a, t, '/invoices'); assert.equal(inv.total, 360); assert.equal(inv.paid, 360); assert.equal(inv.cost, 280);
  await ok([{type: 'invoice.return', invoice: i.number, items: [{name: 'Tea', quantity: 4}]}]); [inv] = await get(a, t, '/invoices'); assert.deepEqual([inv.total, inv.paid, inv.status], [0, 0, 'returned']); [p] = await get(a, t, '/stock'); assert.equal(p.quantity, 20);
  assert.equal((await act(a, t, [{type: 'invoice.return', invoice: i.number, items: [{name: 'Tea', quantity: 1}]}])).error, 'RETURN_INVALID');
  const [j] = await ok([{type: 'invoice.create', customer: 'Ali', items: [{name: 'Tea', quantity: 2, price: 100}]}]); await ok([{type: 'invoice.cancel', invoice: j.number, reason: 'typing mistake'}]); [p] = await get(a, t, '/stock'); assert.equal(p.quantity, 20);
  await ok([{type: 'stock.adjust', product: 'Tea', quantity: -2, reason: 'damaged'}]); [p] = await get(a, t, '/stock'); assert.equal(p.quantity, 18);
  const moves = await get(a, t, '/inventoryMovements'); assert.equal(moves.reduce((n, m) => n + m.delta, 0), 18); await a.close();
});
test('payments: no overpayment, reversal restores the balance once, paid invoices cannot be cancelled', async () => {
  const {a, t, ok} = await shop(); await ok([{type: 'customer.add', name: 'Ali', phone: ALI}]); const [i] = await ok([{type: 'invoice.create', customer: 'Ali', items: [{name: 'x', quantity: 1, price: 1000}]}]);
  assert.equal((await act(a, t, [{type: 'payment.record', customer: 'Ali', amount: 1001}])).error, 'PAYMENT_EXCEEDS_DUE'); const [p] = await ok([{type: 'payment.record', customer: 'Ali', amount: 600}]);
  assert.equal((await act(a, t, [{type: 'invoice.cancel', invoice: i.number, reason: 'x'}])).error, 'INVOICE_HAS_PAYMENTS'); assert.equal((await act(a, t, [{type: 'customer.archive', customer: 'Ali'}])).error, 'CUSTOMER_HAS_DUES');
  const [r] = await ok([{type: 'payment.reverse', payment: p.receipt, reason: 'wrong customer'}]); assert.equal(r.remaining, 1000); assert.equal((await act(a, t, [{type: 'payment.reverse', payment: p.receipt, reason: 'again'}])).error, 'ALREADY_REVERSED');
  assert.equal((await get(a, t, '/payments')).reduce((n, x) => n + x.amount, 0), 0); await a.close();
});
test('supplier payable, expenses and profit use saved costs', async () => {
  const {a, t, ok} = await shop(); await ok([{type: 'customer.add', name: 'Ali', phone: ALI}, {type: 'supplier.add', name: 'Akbar'}, {type: 'purchase.create', supplier: 'Akbar', items: [{name: 'Oil', quantity: 10, cost: 500, price: 600}], paid: 1000}, {type: 'invoice.create', customer: 'Ali', items: [{name: 'Oil', quantity: 4, price: 600}], taxRate: 10}, {type: 'expense.add', category: 'food', amount: 150}]);
  assert.equal((await act(a, t, [{type: 'supplier.pay', supplier: 'Akbar', amount: 4001}])).error, 'PAYMENT_EXCEEDS_PAYABLE'); const [s] = await ok([{type: 'supplier.pay', supplier: 'Akbar', amount: 1500}]); assert.equal(s.remaining, 2500);
  const k = (await get(a, t, '/analytics?period=today')).kpis; assert.equal(k.sales.value, 2640); assert.equal(k.profit.value, 2640 - 240 - 2000 - 150); assert.equal(k.inventory.value, 3000); assert.equal(k.sales.change, null);
  const [e] = await get(a, t, '/expenses'); await ok([{type: 'expense.void', expense: e.number, reason: 'duplicate'}]); assert.equal((await get(a, t, '/analytics?period=today')).kpis.expenses.value, 0);
  const led = await get(a, t, '/suppliers/' + (await get(a, t, '/suppliers'))[0].id + '/ledger'); assert.deepEqual(led.totals, {total: 5000, paid: 2500, due: 2500}); await a.close();
});
test('concurrent confirmation saves once; client keys make retries safe; stale edits are refused', async () => {
  const {a, t, ok} = await shop(); await ok([{type: 'customer.add', name: 'Ali', phone: ALI}]); const clientKey = crypto.randomUUID(), body = {language: 'ur', clientKey, actions: [{type: 'invoice.create', customer: 'Ali', items: [{name: 'x', quantity: 1, price: 10}]}]};
  const [c1, c2] = [await a.http.post('/api/commands/manual').set(headers(t)).send(body), await a.http.post('/api/commands/manual').set(headers(t)).send(body)]; assert.equal(c1.body.id, c2.body.id);
  const r = await Promise.all([1, 2, 3].map(() => a.http.post('/api/commands/' + c1.body.id + '/decision').set(headers(t)).send({decision: 'confirm'}))); assert.equal(r.filter(x => x.status === 202).length, 1); assert.equal((await get(a, t, '/invoices')).length, 1);
  const [c] = await get(a, t, '/customers'); await ok([{type: 'customer.edit', customer: c.id, name: 'Ali Raza', version: 0}]); assert.equal((await act(a, t, [{type: 'customer.edit', customer: c.id, name: 'Old tab', version: 0}])).error, 'STALE_RECORD'); await a.close();
});
