/** Pure evaluation metrics. A rate is null when nothing was measured; it is never replaced by a guess. */
const clean = s => String(s).normalize('NFKC').replace(/[؟?!۔،,।.:;]/g, ' ').replace(/\s+/g, ' ').trim();
export const words = s => clean(s).split(' ').filter(Boolean);
export const letters = s => [...clean(s).replace(/ /g, '')];
export function edits(a, b) { let p = Array.from({length: b.length + 1}, (_, j) => j); for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + Number(a[i - 1] !== b[j - 1])); p = r; } return p[b.length]; }
export const percentile = (v, p) => { const x = v.filter(Number.isFinite).sort((a, b) => a - b); return x.length ? x[Math.min(x.length - 1, Math.max(0, Math.ceil(x.length * p) - 1))] : null; };
const PHONE = ['phone'], AMOUNT = ['amount', 'price', 'paid', 'discount'], ENTITY = ['name', 'customer', 'product', 'supplier', 'category', 'quantity', 'period', 'percent'];
/** Compares each expected field with the same field of the recognised action. '*' accepts any item label. */
export function fields(expected, actual, keys) {
  let total = 0, correct = 0; const walk = (e, g) => { for (const [k, v] of Object.entries(e || {})) if (Array.isArray(v)) v.forEach((x, i) => walk(x, g?.[k]?.[i])); else if (keys.includes(k)) { total++; if (v === '*' ? Boolean(g?.[k]) : g?.[k] === v) correct++; } };
  (expected || []).forEach((e, i) => walk(e, actual?.[i]?.type === e.type ? actual[i] : undefined)); return {total, correct};
}
export function scoreRow({reference, expected, transcript = '', actions = null, complete = false, ms, exact}) {
  const intent = expected ? JSON.stringify(expected.map(a => a.type)) === JSON.stringify((actions || []).map(a => a.type)) : !complete;
  return {word: {errors: edits(words(reference), words(transcript)), total: words(reference).length}, char: {errors: edits(letters(reference), letters(transcript)), total: letters(reference).length}, intent, entity: fields(expected, actions, ENTITY), phone: fields(expected, actions, PHONE), amount: fields(expected, actions, AMOUNT), success: exact, ms};
}
export function summarise(rows) {
  const add = (k, f) => rows.reduce((n, r) => n + r[k][f], 0), rate = (n, d) => d ? +(n / d).toFixed(4) : null, times = rows.map(r => r.ms).filter(Number.isFinite), n = rows.length;
  return {recordings: n, wer: rate(add('word', 'errors'), add('word', 'total')), cer: rate(add('char', 'errors'), add('char', 'total')), intentAccuracy: rate(rows.filter(r => r.intent).length, n), entityAccuracy: rate(add('entity', 'correct'), add('entity', 'total')), phoneAccuracy: rate(add('phone', 'correct'), add('phone', 'total')), amountAccuracy: rate(add('amount', 'correct'), add('amount', 'total')), endToEndSuccess: rate(rows.filter(r => r.success).length, n), averageMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null, p50Ms: percentile(times, .5), p95Ms: percentile(times, .95)};
}
