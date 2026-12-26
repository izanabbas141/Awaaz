/** Every business mutation in Awaaz - voice, text or form - is one of these strict actions. */
import {z} from 'zod';

export const LANGUAGES = ['ur', 'pa', 'ps', 'sd', 'skr'];
export const UI_LANGUAGES = [...LANGUAGES, 'en'];
export const METHODS = ['cash', 'bank', 'easypaisa', 'jazzcash'];
export const EXPENSE_CATEGORIES = ['rent', 'utilities', 'salaries', 'transport', 'food', 'maintenance', 'supplies', 'marketing', 'other'];
export const PERIODS = ['today', 'yesterday', 'week', 'month', 'year'];

const name = z.string().trim().min(1).max(80);
const note = z.string().trim().max(200);
// Money is a whole-rupee integer everywhere; no floating point value can pass this schema.
const money = z.number().int().positive().max(100000000);
export const phone = z.string().regex(/^03\d{9}$/);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(d => { const x = new Date(d + 'T00:00:00Z'); return !Number.isNaN(+x) && x.toISOString().startsWith(d); }, 'date');
const percent = z.number().int().min(1).max(100);
const count = z.number().int().positive().max(100000);
const version = z.number().int().nonnegative().optional();
const method = z.enum(METHODS).optional();
const ref = z.string().trim().min(1).max(80);
const s = (type, props) => z.object({type: z.literal(type), ...props}).strict();
const exactlyOne = (a, b) => v => (v[a] !== undefined) !== (v[b] !== undefined);

export const actionSchema = z.discriminatedUnion('type', [
  s('customer.add', {name, phone, address: note.optional()}),
  s('customer.edit', {customer: ref, name: name.optional(), phone: phone.optional(), address: note.optional(), version}),
  s('customer.archive', {customer: ref, restore: z.boolean().optional()}),
  s('invoice.create', {
    customer: ref,
    items: z.array(z.object({name, quantity: z.number().int().positive().max(10000), price: money}).strict()).min(1).max(20),
    discount: money.optional(), discountPercent: percent.optional(), taxRate: z.number().int().min(0).max(50).optional(),
    dueDate: day.optional(), paid: money.optional(), method, note: note.optional()
  }).refine(v => !(v.discount && v.discountPercent), 'discount'),
  s('invoice.discount', {customer: ref, amount: money.optional(), percent: percent.optional(), invoice: z.string().max(40).optional()}).refine(exactlyOne('amount', 'percent'), 'amount'),
  s('invoice.cancel', {invoice: ref, reason: note.min(1)}),
  s('invoice.return', {invoice: ref, items: z.array(z.object({name, quantity: count}).strict()).min(1).max(20), method, reason: note.optional()}),
  s('payment.record', {customer: ref, amount: money, invoice: z.string().max(40).optional(), method, reference: note.optional()}),
  s('payment.reverse', {payment: ref, reason: note.min(1)}),
  s('stock.update', {name, quantity: count, price: money}),
  s('stock.adjust', {product: ref, quantity: z.number().int().min(-100000).max(100000).refine(n => n !== 0), reason: note.min(1)}),
  s('product.save', {
    product: ref.optional(), name, sku: z.string().trim().max(40).optional(), barcode: z.string().trim().regex(/^[0-9A-Za-z-]*$/).max(40).optional(),
    category: z.string().trim().max(40).optional(), purchasePrice: z.number().int().min(0).max(100000000).optional(), price: money,
    quantity: z.number().int().min(0).max(100000).optional(), lowStock: z.number().int().min(0).max(100000).optional(), version
  }),
  s('product.archive', {product: ref, restore: z.boolean().optional()}),
  s('supplier.add', {name, phone: phone.optional(), address: note.optional()}),
  s('supplier.edit', {supplier: ref, name: name.optional(), phone: phone.optional(), address: note.optional(), version}),
  s('supplier.pay', {supplier: ref, amount: money, method}),
  s('purchase.create', {supplier: ref, items: z.array(z.object({name, quantity: count, cost: money, price: money.optional()}).strict()).min(1).max(20), paid: money.optional(), method}),
  s('expense.add', {category: z.enum(EXPENSE_CATEGORIES), amount: money, note: note.optional(), date: day.optional(), method}),
  s('expense.void', {expense: ref, reason: note.min(1)}),
  s('reminder.send', {customer: ref}),
  s('reminder.schedule', {customer: ref, date: day, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional()}),
  s('report.sales', {period: z.enum(PERIODS).optional()}),
  s('report.expenses', {period: z.enum(PERIODS).optional()}),
  s('report.profit', {period: z.enum(PERIODS).optional()}),
  s('report.dues', {customer: ref.optional()}),
  s('report.stock', {}),
  s('report.best', {})
]);
export const actionsSchema = z.array(actionSchema).min(1).max(5);
export const isReport = a => a.type.startsWith('report.');

/** Which saved record an action refers to; used for tenant-scoped entity resolution. */
export function entityOf(a) {
  if (a.customer !== undefined) return {kind: 'customer', field: 'customer', collection: 'customers', ref: a.customer};
  if (a.supplier !== undefined) return {kind: 'supplier', field: 'supplier', collection: 'suppliers', ref: a.supplier};
  if (a.product !== undefined) return {kind: 'product', field: 'product', collection: 'stock', ref: a.product};
  return null;
}
/** Compact description given to the language model. Only voice-relevant actions are listed. */
export const catalogue = {
  'customer.add': '{type:"customer.add",name:string,phone:11-digit Pakistani mobile}',
  'invoice.create': '{type:"invoice.create",customer:string,items:[{name:string,quantity:positive integer,price:positive integer PKR per unit}],discount?:integer PKR,paid?:integer PKR}',
  'payment.record': '{type:"payment.record",customer:string,amount:positive integer PKR,method?:"cash"|"bank"|"easypaisa"|"jazzcash"}',
  'stock.update': '{type:"stock.update",name:string,quantity:positive integer,price:positive integer PKR}',
  'reminder.send': '{type:"reminder.send",customer:string}',
  'invoice.discount': '{type:"invoice.discount",customer:string,amount:positive integer PKR} or percent:1-100 instead of amount',
  'expense.add': '{type:"expense.add",category:' + EXPENSE_CATEGORIES.map(c => JSON.stringify(c)).join('|') + ',amount:positive integer PKR,note?:string}',
  'supplier.add': '{type:"supplier.add",name:string,phone?:string}',
  'purchase.create': '{type:"purchase.create",supplier:string,items:[{name:string,quantity:positive integer,cost:positive integer PKR per unit}]}',
  'supplier.pay': '{type:"supplier.pay",supplier:string,amount:positive integer PKR}',
  'report.sales': '{type:"report.sales",period?:"today"|"yesterday"|"week"|"month"|"year"}',
  'report.expenses': '{type:"report.expenses",period?}', 'report.profit': '{type:"report.profit",period?}',
  'report.dues': '{type:"report.dues",customer?:string}', 'report.stock': '{type:"report.stock"}', 'report.best': '{type:"report.best"}'
};
export const languages = {ur: 'اردو', pa: 'پنجابی', ps: 'پښتو', sd: 'سنڌي', skr: 'سرائیکی'};
