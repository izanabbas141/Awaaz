/** Read models built with MongoDB aggregation pipelines and cached per tenant in Redis. */
import {range, datePK, addDays} from './time.js';

const sum = f => ({$sum: {$ifNull: ['$' + f, 0]}});
const inDays = (from, to) => ({$match: {day: {$gte: from, $lte: to}}});
const change = (now, before) => before > 0 ? Math.round((now - before) / before * 1000) / 10 : null; // null: no basis for a percentage
const DUE = {$max: [0, {$subtract: ['$total', '$paid']}]};

export class Reports {
  constructor(store, cache) { this.s = store; this.cache = cache; this.local = new Map(); }
  // A per-tenant generation number is part of every key, so one INCR invalidates all cached reports.
  async #generation(t) { try { return await this.cache?.get('awaaz:v5:' + t + ':gen') || '0'; } catch { return null; } }
  async invalidate(t) { try { const k = 'awaaz:v5:' + t + ':gen'; if (this.cache?.incr) await this.cache.incr(k); else await this.cache?.set(k, String(Date.now()), {EX: 86400}); } catch {} }
  async cached(t, name, build, ttl = 60) {
    const start = performance.now(), gen = await this.#generation(t), key = 'awaaz:v5:' + t + ':' + gen + ':' + name + ':' + datePK(), ms = () => +(performance.now() - start).toFixed(2);
    if (gen !== null) try { const hit = await this.cache?.get(key); if (hit) return {...JSON.parse(hit), cache: 'hit', ms: ms()}; } catch {}
    const data = await build();
    if (gen !== null) try { await this.cache?.set(key, JSON.stringify(data), {EX: ttl}); } catch {}
    return {...data, cache: 'miss', ms: ms()};
  }
  async totals(t, from, to) {
    const [[inv], [pay], [exp]] = await Promise.all([
      this.s.aggregate('invoices', t, [inDays(from, to), {$group: {_id: null, sales: sum('total'), tax: sum('tax'), discount: sum('discount'), cost: sum('cost'), costUnknown: {$sum: {$ifNull: ['$costUnknown', {$size: {$ifNull: ['$items', []]}}]}}, invoices: {$sum: {$cond: [{$eq: ['$status', 'cancelled']}, 0, 1]}}}}]),
      this.s.aggregate('payments', t, [inDays(from, to), {$group: {_id: null, collected: sum('amount')}}]),
      this.s.aggregate('expenses', t, [inDays(from, to), {$group: {_id: null, expenses: sum('amount')}}])
    ]);
    const r = {sales: 0, tax: 0, discount: 0, cost: 0, costUnknown: 0, invoices: 0, collected: pay?.collected || 0, expenses: exp?.expenses || 0, ...inv}; delete r._id;
    r.profit = r.sales - r.tax - r.cost - r.expenses; return r;
  }
  async period(t, name) { const r = range(name); return this.totals(t, r.from, r.to); }
  async dues(t, customerId) {
    return (await this.s.aggregate('invoices', t, [...(customerId ? [{$match: {customerId}}] : []), {$group: {_id: '$customerId', name: {$last: '$customerName'}, amount: {$sum: DUE}, invoices: {$sum: {$cond: [{$gt: [DUE, 0]}, 1, 0]}}, oldest: {$min: {$cond: [{$gt: [DUE, 0]}, '$day', null]}}}}, {$match: {amount: {$gt: 0}}}, {$sort: {amount: -1}}])).map(({_id, ...r}) => ({customerId: _id, ...r}));
  }
  async topCustomers(t, p, limit = 5, r = range(p)) {
    return (await this.s.aggregate('invoices', t, [inDays(r.from, r.to), {$group: {_id: '$customerId', name: {$last: '$customerName'}, amount: {$sum: '$total'}, invoices: {$sum: 1}}}, {$match: {amount: {$gt: 0}}}, {$sort: {amount: -1}}, {$limit: limit}])).map(({_id, ...x}) => ({customerId: _id, ...x}));
  }
  async topProducts(t, r, limit = 8) {
    const left = {$subtract: ['$items.quantity', {$ifNull: ['$items.returned', 0]}]};
    return (await this.s.aggregate('invoices', t, [inDays(r.from, r.to), {$match: {status: {$ne: 'cancelled'}}}, {$unwind: '$items'}, {$group: {_id: '$items.name', quantity: {$sum: left}, revenue: {$sum: {$multiply: [left, '$items.price']}}}}, {$match: {quantity: {$gt: 0}}}, {$sort: {revenue: -1}}, {$limit: limit}])).map(({_id, ...x}) => ({name: _id, ...x}));
  }
  async trend(t, r) {
    const monthly = r.days > 92, key = monthly ? {$substrBytes: ['$day', 0, 7]} : '$day';
    const group = (c, fields) => this.s.aggregate(c, t, [inDays(r.from, r.to), {$group: {_id: key, ...fields}}]);
    const [inv, pay, exp] = await Promise.all([group('invoices', {sales: sum('total'), tax: sum('tax'), cost: sum('cost')}), group('payments', {collected: sum('amount')}), group('expenses', {expenses: sum('amount')})]);
    const rows = new Map(); for (let d = r.from; d <= r.to; d = addDays(d, 1)) { const k = monthly ? d.slice(0, 7) : d; if (!rows.has(k)) rows.set(k, {label: k, sales: 0, expenses: 0, collected: 0, profit: 0}); }
    for (const x of inv) { const row = rows.get(x._id); row.sales = x.sales; row.profit += x.sales - x.tax - x.cost; } for (const x of pay) rows.get(x._id).collected = x.collected; for (const x of exp) { const row = rows.get(x._id); row.expenses = x.expenses; row.profit -= x.expenses; }
    return [...rows.values()];
  }
  async stock(t) {
    const b = await this.s.one('businesses', null, {id: t}), limit = b?.settings?.lowStock ?? 5, rows = (await this.s.list('stock', t)).filter(p => !p.archived);
    return {products: rows.length, value: rows.reduce((n, p) => n + Math.max(0, p.quantity) * (p.purchasePrice ?? 0), 0), unvalued: rows.filter(p => p.purchasePrice == null && p.quantity > 0).length, low: rows.filter(p => p.quantity <= (p.lowStock ?? limit)).map(p => ({id: p.id, name: p.name, quantity: p.quantity, limit: p.lowStock ?? limit})).sort((a, c) => a.quantity - c.quantity)};
  }
  /** Compact totals (also the V4 response shape). */
  dashboard(t) {
    return this.cached(t, 'dash', async () => {
      const today = datePK(), [day, dues, invoices, customers] = await Promise.all([this.totals(t, today, today), this.dues(t), this.s.count('invoices', t), this.s.count('customers', t, {archived: {$ne: true}})]);
      return {sales: day.sales, dues: dues.reduce((n, d) => n + d.amount, 0), invoices, customers};
    });
  }
  analytics(t, period, from, to) {
    const r = range(period, from, to);
    return this.cached(t, 'an:' + period + ':' + r.from + ':' + r.to, async () => {
      const today = range('today'), month = range('month');
      const [current, previous, day, yesterday, thisMonth, lastMonth, allTime, dues, stock, trend, products, customers, statuses, methods, categories, customerCount, overdue] = await Promise.all([
        this.totals(t, r.from, r.to), this.totals(t, r.prevFrom, r.prevTo), this.totals(t, today.from, today.to), this.totals(t, today.prevFrom, today.prevTo), this.totals(t, month.from, month.to), this.totals(t, month.prevFrom, month.prevTo),
        this.totals(t, '0000-01-01', '9999-12-31'), this.dues(t), this.stock(t), this.trend(t, r), this.topProducts(t, r), this.topCustomers(t, null, 5, r),
        this.s.aggregate('invoices', t, [inDays(r.from, r.to), {$group: {_id: '$status', count: {$sum: 1}, amount: {$sum: '$total'}}}]),
        this.s.aggregate('payments', t, [inDays(r.from, r.to), {$group: {_id: {$ifNull: ['$method', 'cash']}, amount: {$sum: '$amount'}}}, {$sort: {amount: -1}}]),
        this.s.aggregate('expenses', t, [inDays(r.from, r.to), {$match: {amount: {$gt: 0}}}, {$group: {_id: '$category', amount: {$sum: '$amount'}}}, {$sort: {amount: -1}}]),
        this.s.count('customers', t, {archived: {$ne: true}}), this.s.list('invoices', t, {dueDate: {$lt: today.from}, status: {$in: ['unpaid', 'partly paid']}})
      ]);
      const outstanding = dues.reduce((n, d) => n + d.amount, 0), k = f => ({value: current[f], change: change(current[f], previous[f])});
      const data = {range: r, kpis: {
        today: {value: day.sales, change: change(day.sales, yesterday.sales)}, month: {value: thisMonth.sales, change: change(thisMonth.sales, lastMonth.sales)}, sales: k('sales'), profit: {...k('profit'), costUnknown: current.costUnknown},
        collected: k('collected'), expenses: k('expenses'), invoices: k('invoices'), revenue: {value: allTime.sales}, dues: {value: outstanding, count: dues.length}, customers: {value: customerCount}, inventory: {value: stock.value, unvalued: stock.unvalued}, lowStock: {value: stock.low.length}
      }, trend, topProducts: products, topCustomers: customers, statuses: statuses.map(x => ({status: x._id, count: x.count, amount: x.amount})), methods: methods.map(x => ({method: x._id, amount: x.amount})), categories: categories.map(x => ({category: x._id, amount: x.amount})),
        dues: dues.slice(0, 8), lowStock: stock.low.slice(0, 8), overdue: {count: overdue.length, amount: overdue.reduce((n, i) => n + Math.max(0, i.total - i.paid), 0)}};
      data.insights = insights(data, outstanding); return data;
    });
  }
}
/** Plain rules over real totals. Each insight names the figures it is based on. */
function insights(d, outstanding) {
  const out = [], k = d.kpis, add = (key, level, params) => out.push({key, level, params});
  if (d.overdue.count) add('overdue', 'danger', {count: d.overdue.count, amount: d.overdue.amount});
  if (d.lowStock.length) add('lowStock', 'warning', {count: k.lowStock.value, name: d.lowStock[0].name});
  if (k.sales.change !== null && Math.abs(k.sales.change) >= 10) add(k.sales.change > 0 ? 'salesUp' : 'salesDown', k.sales.change > 0 ? 'success' : 'warning', {percent: Math.abs(k.sales.change)});
  if (d.dues.length > 1 && outstanding && d.dues[0].amount / outstanding >= 0.5) add('dueConcentration', 'warning', {name: d.dues[0].name, percent: Math.round(d.dues[0].amount / outstanding * 100)});
  if (k.expenses.value > 0 && k.sales.value > 0 && k.expenses.value / k.sales.value >= 0.4) add('expenseHeavy', 'warning', {percent: Math.round(k.expenses.value / k.sales.value * 100)});
  if (d.topProducts[0]) add('topProduct', 'info', {name: d.topProducts[0].name, amount: d.topProducts[0].revenue});
  if (d.topCustomers[0]) add('topCustomer', 'info', {name: d.topCustomers[0].name, amount: d.topCustomers[0].amount});
  if (k.profit.costUnknown) add('costUnknown', 'info', {count: k.profit.costUnknown});
  return out;
}
