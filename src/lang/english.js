// English commands. Kept separate because word order differs from the regional grammar.
import {cleanNumberText, parseNumber, parsePhone, N} from './numbers.js';
const NUM = '(' + N + ')', clean = s => s.replace(/^(?:Mr|Mrs|Ms)\.?\s+/i, '').trim();
const METHOD = '(?:\\s+(?:by|via|in|through)\\s+(cash|bank|easypaisa|jazzcash))?';
const PERIOD = {today: 'today', "today's": 'today', yesterday: 'yesterday', week: 'week', month: 'month', year: 'year'};
const period = p => { const m = p.match(/\b(today|yesterday|week|month|year)\b/i); return m ? {period: PERIOD[m[1].toLowerCase()]} : {}; };
const PATTERNS = [
  ['^(?:add|create|register)(?: a| new| a new)? customer (.+?)\\s*(?:with )?(?:phone(?: number)?|mobile|number)[: ]*(.+)$', m => { const phone = parsePhone(m[2]); return phone && {type: 'customer.add', name: clean(m[1]), phone}; }],
  ['^(?:add|create|register)(?: a| new| a new)? supplier (.+?)(?:\\s+(?:with )?(?:phone(?: number)?|mobile|number)[: ]*(.+))?$', m => { const phone = m[2] ? parsePhone(m[2]) : undefined; return phone !== null && {type: 'supplier.add', name: clean(m[1]), ...(phone ? {phone} : {})}; }],
  ['^(?:send|create|make)(?: an?)?(?: new)? (?:invoice|bill)(?: of| for)? ' + NUM + ' to (.+?) for (.+)$', m => ({type: 'invoice.create', customer: clean(m[2]), items: [{name: m[3].trim(), quantity: 1, price: parseNumber(m[1])}]})],
  ['^(?:send|create|make)(?: an?)? (?:invoice|bill) (?:for|to) (.+?) for ' + NUM + ' (.+?) at ' + NUM + '(?: each)?$', m => ({type: 'invoice.create', customer: clean(m[1]), items: [{name: m[3].trim(), quantity: parseNumber(m[2]), price: parseNumber(m[4])}]})],
  ['^(?:receive|record)(?: a)?(?: payment(?: of)?)? ' + NUM + '(?: payment)? from (.+?)' + METHOD + '$', m => ({type: 'payment.record', customer: clean(m[2]), amount: parseNumber(m[1]), ...(m[3] ? {method: m[3].toLowerCase()} : {})})],
  ['^(?!i )(.+?) (?:has )?paid ' + NUM + METHOD + '$', m => ({type: 'payment.record', customer: clean(m[1]), amount: parseNumber(m[2]), ...(m[3] ? {method: m[3].toLowerCase()} : {})})],
  ['^add ' + NUM + ' (?:packets? of |boxes of |pieces of |kg of )?(.+?) at ' + NUM + '(?: each)?$', m => ({type: 'stock.update', name: m[2].trim(), quantity: parseNumber(m[1]), price: parseNumber(m[3])})],
  ['^(?:buy|bought|purchase|purchased) ' + NUM + ' (?:packets? of |boxes of |pieces of |kg of )?(.+?) from (.+?) at ' + NUM + '(?: each)?$', m => ({type: 'purchase.create', supplier: clean(m[3]), items: [{name: m[2].trim(), quantity: parseNumber(m[1]), cost: parseNumber(m[4])}]})],
  ['^pay supplier (.+?) ' + NUM + '$', m => ({type: 'supplier.pay', supplier: clean(m[1]), amount: parseNumber(m[2])})],
  ['^(?:send (?:a )?reminder to|remind) (.+?)(?: about .*)?$', m => ({type: 'reminder.send', customer: clean(m[1])})],
  ['^give (.+?) ' + NUM + ' ?(?:%|percent)(?: off| discount).*$', m => ({type: 'invoice.discount', customer: clean(m[1]), percent: parseNumber(m[2])})],
  ['^give (.+?) (?:a )?(?:discount of )?' + NUM + '(?: off| discount)?(?: .*)?$', m => ({type: 'invoice.discount', customer: clean(m[1]), amount: parseNumber(m[2])})],
  ['^(?:add|record)(?: an?)? (?:(.+?) )?expense(?: of)? ' + NUM + '(?: for (.+))?$', m => { const w = (m[1] || m[3] || '').trim(), c = {rent: 'rent', electricity: 'utilities', gas: 'utilities', water: 'utilities', internet: 'utilities', salary: 'salaries', salaries: 'salaries', petrol: 'transport', fuel: 'transport', transport: 'transport', food: 'food', tea: 'food', repair: 'maintenance', maintenance: 'maintenance', marketing: 'marketing', stationery: 'supplies'}[w.toLowerCase()]; return {type: 'expense.add', category: c || 'other', amount: parseNumber(m[2]), ...(w ? {note: w} : {})}; }]
].map(([p, f]) => [new RegExp(p, 'i'), f]);
function one(p) {
  for (const [re, build] of PATTERNS) { const m = p.match(re); if (m) { const a = build(m); if (a) return a; } }
  if (/\b(?:low stock|running low)\b/i.test(p)) return {type: 'report.stock'};
  if (/\bprofit\b/i.test(p)) return {type: 'report.profit', ...period(p)};
  if (/\bexpenses?\b/i.test(p) && /\b(?:how much|show|what|total|today|month|week)\b/i.test(p)) return {type: 'report.expenses', ...period(p)};
  if (/\b(?:sell|sold|sales)\b/i.test(p) && !/\d/.test(p)) { const q = period(p); return {type: 'report.sales', ...(q.period && q.period !== 'today' ? q : {})}; }
  if (/\b(?:owes?|outstanding|dues)\b/i.test(p) && !/\d/.test(p)) return {type: 'report.dues'};
  if (/\bbest customer\b/i.test(p)) return {type: 'report.best'};
  return null;
}
export const isEnglish = s => /^[A-Za-z0-9 ,.?!;:'%+-]+$/.test(s);
export function parseEnglish(text) {
  let s = cleanNumberText(text).replace(/\b(?:rs\.?|pkr|rupees)\b/gi, ' ').replace(/[?!.]+\s*$/, '').replace(/\s+/g, ' ').trim();
  const fix = s.match(new RegExp('^(.*?)(?:,?\\s+no,?\\s+make it|,?\\s+actually)\\s+' + NUM + '$', 'i'));
  const actions = (fix ? fix[1] : s).split(/\s*,?\s+(?:and then|and|then)\s+|[;\n]/i).map(p => one(p.trim().replace(/,$/, '')));
  if (!actions.length || actions.some(a => !a)) return null;
  if (fix) { const v = parseNumber(fix[2]), a = actions.at(-1); if (!v) return null; if (a.amount) a.amount = v; else if (a.items?.length === 1 && a.items[0].quantity === 1) a.items[0].price = v; else return null; }
  for (let i = 1; i < actions.length; i++) if (/^(?:him|her|them)$/i.test(actions[i].customer || '')) { const p = actions[i-1]; const c = p.customer || (p.type === 'customer.add' ? p.name : null); if (!c) return null; actions[i].customer = c; }
  return actions;
}
