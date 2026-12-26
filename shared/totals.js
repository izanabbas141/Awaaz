/** Invoice arithmetic in whole rupees, shared by the server and the review card: total = subtotal - returns - discount + tax. */
export function totals(items, discount = 0, taxRate = 0) {
  const subtotal = items.reduce((n, x) => n + x.price * x.quantity, 0), returned = items.reduce((n, x) => n + x.price * (x.returned || 0), 0);
  const net = subtotal - returned - discount, tax = Math.round(net * taxRate / 100), total = net + tax;
  const cost = items.reduce((n, x) => n + (x.cost ?? 0) * (x.quantity - (x.returned || 0)), 0);
  if (![subtotal, returned, net, tax, total].every(Number.isSafeInteger) || total > 1000000000) throw Error('AMOUNT_INVALID');
  if (net < 0) throw Error('DISCOUNT_INVALID');
  return {subtotal, returned, discount, tax, taxRate, total, cost, costUnknown: items.filter(x => x.cost == null).length};
}
export const discountOf = (items, a) => a.discount ?? (a.discountPercent ? Math.round(items.reduce((n, i) => n + i.price * i.quantity, 0) * a.discountPercent / 100) : 0);
