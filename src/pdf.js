/** Localized PDF documents with correct right-to-left shaping for all five regional scripts. */
import {fileURLToPath} from 'node:url';
import PDFDocument from 'pdfkit';
import bidiFactory from 'bidi-js';
import QRCode from 'qrcode';
import {translate, isRtl, rupees} from '../shared/i18n.js';
const bidi = bidiFactory(), file = n => fileURLToPath(new URL('./fonts/' + n, import.meta.url));
const ARABIC = /[\u0590-\u08ff\ufb50-\ufdff\ufe70-\ufefc]/;
const NAVY = '#0B1F33', EMERALD = '#087F68', GREY = '#64748B', LINE = '#E2E8F0', MINT = '#E7F7F1';

class Page {
  constructor(lang) {
    this.lang = lang; this.rtl = isRtl(lang); this.doc = new PDFDocument({size: 'A4', margin: 0, info: {Title: 'Awaaz Business', Producer: 'Awaaz Business V5'}});
    this.doc.registerFont('ar', file('NotoNaskhArabic.ttf')); this.doc.registerFont('la', file('Inter.ttf')); this.y = 48; this.left = 44; this.width = 595.28 - 88;
  }
  t(k, p) { return translate(this.lang, k, p); }
  /** Split into same-direction runs in visual order; each run is shaped as one unit. */
  runs(text) {
    text = String(text ?? ''); const levels = bidi.getEmbeddingLevels(text, this.rtl ? 'rtl' : 'ltr').levels, parts = [];
    for (let i = 0; i < text.length; i++) { const last = parts.at(-1), arabic = ARABIC.test(text[i]), neutral = /\s/.test(text[i]); if (last && last.level === levels[i] && (neutral || last.arabic === arabic)) last.text += text[i]; else parts.push({text: text[i], level: levels[i], arabic: neutral && last ? last.arabic : arabic}); }
    const max = Math.max(0, ...parts.map(p => p.level)); let order = parts.slice();
    for (let l = max; l > 0; l--) { const out = []; let buf = []; for (const p of order) if (p.level >= l) buf.push(p); else { out.push(...buf.reverse(), p); buf = []; } order = [...out, ...buf.reverse()]; }
    return order;
  }
  measure(runs, size) { this.doc.fontSize(size); return runs.reduce((n, r) => n + (r.w = this.doc.font(r.arabic ? 'ar' : 'la').widthOfString(r.text, {features: []})), 0); }
  text(value, x, y, {width = this.width, align = 'start', size = 10, color = NAVY, bold = false} = {}) {
    let s = String(value ?? ''), runs = this.runs(s), w = this.measure(runs, size);
    while (w > width && s.length > 2) { s = s.slice(0, -2).trimEnd() + '…'; runs = this.runs(s); w = this.measure(runs, size); }
    const right = align === 'end' ? !this.rtl : align === 'center' ? null : this.rtl; let cx = right === null ? x + (width - w) / 2 : right ? x + width - w : x;
    this.doc.fillColor(color);
    for (const r of runs) { this.doc.font(r.arabic ? 'ar' : 'la').fontSize(size); const base = r.arabic ? y - size * 0.32 : y; if (bold) this.doc.lineWidth(size * 0.028).strokeColor(color); this.doc.text(r.text, cx, base, {lineBreak: false, features: [], ...(bold ? {fill: true, stroke: true} : {})}); cx += r.w; }
  }
  row(cells, widths, {size = 9, color = NAVY, bold = false, fill, height = 24} = {}) {
    if (this.y + height > 780) { this.doc.addPage(); this.y = 48; }
    if (fill) this.doc.rect(this.left, this.y, this.width, height).fill(fill);
    const total = widths.reduce((a, b) => a + b, 0); let offset = 0;
    cells.forEach((c, i) => { const w = widths[i] / total * this.width, x = this.rtl ? this.left + this.width - offset - w : this.left + offset; this.text(c, x + 8, this.y + (height - size) / 2 - 1, {width: w - 16, align: i ? 'end' : 'start', size, color, bold}); offset += w; });
    this.y += height; this.doc.moveTo(this.left, this.y).lineTo(this.left + this.width, this.y).lineWidth(0.5).strokeColor(LINE).stroke();
  }
  header(business, title, sub) {
    this.doc.rect(0, 0, 595.28, 6).fill(EMERALD); let inset = 0;
    if (business.logo) try { const m = business.logo.match(/^data:image\/(?:png|jpeg);base64,(.+)$/); this.doc.image(Buffer.from(m[1], 'base64'), this.rtl ? this.left + this.width - 44 : this.left, this.y - 6, {fit: [44, 44]}); inset = 54; } catch {}
    const half = this.width / 2, a = this.rtl ? this.left + half : this.left, b = this.rtl ? this.left : this.left + half;
    this.text(business.name || 'Awaaz Business', this.rtl ? a : a + inset, this.y, {width: half - inset, size: 17, bold: true});
    [business.address, business.phone, business.taxId && this.t('taxId') + ': ' + business.taxId].filter(Boolean).forEach((l, i) => this.text(l, this.rtl ? a : a + inset, this.y + 26 + i * 15, {width: half - inset, size: 9, color: GREY}));
    this.text(title, b, this.y, {width: half, align: 'end', size: 17, color: EMERALD, bold: true}); sub.filter(Boolean).forEach((l, i) => this.text(l, b, this.y + 26 + i * 15, {width: half, align: 'end', size: 9, color: GREY}));
    this.y += 90;
  }
  footer(note) { this.text(note || this.t('powered'), this.left, 806, {align: 'center', size: 8, color: GREY}); }
  finish() { return new Promise((ok, no) => { const chunks = []; this.doc.on('data', c => chunks.push(c)); this.doc.on('end', () => ok(Buffer.concat(chunks))); this.doc.on('error', no); this.doc.end(); }); }
}
export async function invoicePdf({invoice: v, business, payments = [], lang, link}) {
  const p = new Page(lang), t = (k, x) => p.t(k, x), due = Math.max(0, v.total - v.paid);
  p.header(business, t('invoice'), [v.number, t('date') + ': ' + v.day, v.dueDate && t('dueDate') + ': ' + v.dueDate]);
  p.text(t('customer'), p.left, p.y, {size: 9, color: GREY}); p.text(v.customerName, p.left, p.y + 14, {size: 13, bold: true}); p.text(t('s.' + v.status), p.left, p.y + 8, {align: 'end', size: 11, color: v.status === 'paid' ? '#16A34A' : v.status === 'cancelled' ? '#DC2626' : '#B45309', bold: true}); p.y += 46;
  const w = [44, 14, 21, 21]; p.row([t('item'), t('quantity'), t('price'), t('total')], w, {bold: true, fill: MINT, color: EMERALD});
  for (const i of v.items) p.row([i.name + (i.returned ? ' (' + t('s.returned') + ': ' + i.returned + ')' : ''), i.quantity, rupees(i.price), rupees(i.price * i.quantity)], w);
  p.y += 12; const top = p.y;
  const lines = [[t('subtotal'), v.subtotal], v.returned && [t('returned'), -v.returned], v.discount && [t('discount'), -v.discount], v.tax && [t('tax') + ' (' + v.taxRate + '%)', v.tax], [t('total'), v.total], [t('paid'), v.paid]].filter(Boolean);
  const half = p.width * 0.46, x = p.rtl ? p.left : p.left + p.width - half;
  for (const [k, n] of lines) { p.text(k, x, p.y, {width: half, size: 10, color: GREY}); p.text((n < 0 ? '- ' : '') + rupees(Math.abs(n)), x, p.y, {width: half, align: 'end', size: 10}); p.y += 19; }
  p.doc.roundedRect(x - 8, p.y, half + 16, 32, 8).fill(EMERALD); p.text(t('due'), x, p.y + 10, {width: half, size: 12, color: '#FFFFFF', bold: true}); p.text(rupees(due), x, p.y + 10, {width: half, align: 'end', size: 12, color: '#FFFFFF', bold: true});
  if (link) { const png = await QRCode.toBuffer(link, {margin: 1, width: 240, color: {dark: NAVY}}), qx = p.rtl ? p.left + p.width - 92 : p.left; p.doc.image(png, qx, top, {width: 92}); p.text(t('scan'), p.rtl ? p.left + p.width - 200 : p.left, top + 98, {width: 200, size: 8, color: GREY}); }
  p.y = Math.max(p.y + 52, top + 124);
  if (payments.length) { p.text(t('payments'), p.left, p.y, {size: 12, bold: true}); p.y += 22; const pw = [24, 26, 25, 25]; p.row([t('date'), t('receipt'), t('method'), t('amount')], pw, {bold: true, fill: MINT, color: EMERALD}); for (const r of payments) p.row([r.day, r.receipt || '-', t('m.' + (r.method || 'cash')), (r.amount < 0 ? '- ' : '') + rupees(Math.abs(r.amount))], pw); }
  if (v.note) { p.y += 12; p.text(t('note') + ': ' + v.note, p.left, p.y, {size: 9, color: GREY}); }
  p.footer(); return p.finish();
}
export async function receiptPdf({payment: r, invoice, business, lang}) {
  const p = new Page(lang), t = k => p.t(k); p.header(business, t('receipt'), [r.receipt || r.number, t('date') + ': ' + r.day]);
  p.doc.roundedRect(p.left, p.y, p.width, 74, 12).fill(MINT); p.text(t(r.amount < 0 ? 'refund' : 'paid'), p.left, p.y + 12, {align: 'center', size: 10, color: EMERALD}); p.text(rupees(Math.abs(r.amount)), p.left, p.y + 32, {align: 'center', size: 24, color: EMERALD, bold: true}); p.y += 96;
  for (const [k, v] of [[t('customer'), r.customerName], [t('invoice'), r.number], [t('method'), t('m.' + (r.method || 'cash'))], r.reference && [t('reference'), r.reference], invoice && [t('total'), rupees(invoice.total)], r.balance !== undefined && [t('balance'), rupees(r.balance)]].filter(Boolean)) p.row([k, v], [40, 60], {size: 10, height: 28});
  p.y += 14; p.text(t('recordOnly'), p.left, p.y, {size: 8, color: GREY}); p.footer(); return p.finish();
}
export async function tablePdf({title, sub, headers, rows, totals = [], business, lang}) {
  const p = new Page(lang); p.header(business, title, [sub]); const w = headers.map((h, i) => i ? 20 : 30);
  if (headers.length) p.row(headers, w, {bold: true, fill: MINT, color: EMERALD, size: 8.5}); for (const r of rows) p.row(r.map(fmt), w, {size: 8.5, height: 21});
  if (!rows.length) { p.y += 20; p.text(p.t('empty'), p.left, p.y, {align: 'center', color: GREY}); p.y += 20; }
  if (totals.length) { p.y += 10; for (const [k, v] of totals) p.row([k, fmt(v)], [60, 40], {bold: true, size: 10}); } p.footer(); return p.finish();
}
const fmt = v => typeof v === 'number' ? v.toLocaleString('en-PK') : v ?? '';
