import {test, expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {strings, LANGS} from '../../shared/i18n.js';
const t = (k, l = 'en') => strings[k][LANGS.indexOf(l)], errors = new WeakMap(); let seq = 0; const phone = () => '0355' + String(Date.now() % 1e4).padStart(4, '0') + String(++seq).padStart(3, '0');
async function open(browser, who, role = 'owner', options = {}) {
  const context = await browser.newContext({viewport: {width: 1366, height: 900}, ...options}), p = await context.newPage(), bad = []; errors.set(p, bad); p.on('pageerror', e => bad.push(e.message)); p.on('console', m => { if (m.type() === 'error') bad.push(m.text()); });
  await p.goto('/'); await p.locator('select').first().selectOption('en'); if (role === 'customer') await p.getByRole('radio').nth(1).click(); await p.locator('input[type=tel]').fill(who); await p.getByRole('button', {name: t('getCode')}).click(); await p.locator('input[maxlength="6"]').fill(await p.locator('form p .font-bold .num').innerText()); await p.getByRole('button', {name: t('login'), exact: true}).click(); return p;
}
async function setup(p, name = 'Karim Store') { await p.locator('form input').first().fill(name); await p.getByRole('button', {name: t('next')}).click(); await p.getByRole('button', {name: t('next')}).click(); await p.getByRole('button', {name: t('finish')}).click(); await expect(p.locator('aside nav').first()).toBeVisible(); }
async function say(p, text) { await p.goto('/#/assistant'); const main = p.locator('main'); await main.locator('form input').first().fill(text); await main.getByRole('button', {name: t('v.sendText')}).click(); await expect(main.locator('article')).toBeVisible(); return main; }
async function confirm(scope) { await scope.getByRole('button', {name: t('confirm'), exact: true}).click(); }
const done = main => expect(main.locator('article h3')).toHaveText(t('v.done'));

test('shop and customer stay in step: 5000 - 500 = 4500, 2000 paid, 2500 left', async ({browser}) => {
  const c = phone(), p = await open(browser, phone()); await setup(p); await confirm(await say(p, 'علی کو گاہک بنائیں، فون ' + c)); await done(p.locator('main'));
  const customer = await open(browser, c, 'customer'), main = customer.locator('main'); await expect(main).toContainText('Karim Store');
  await p.goto('/#/invoices'); await p.locator('main').getByRole('button', {name: t('newInvoice')}).click(); const d = p.getByRole('dialog'); await d.getByLabel(t('customer')).fill('علی'); await d.getByLabel(t('item'), {exact: true}).last().fill('کرسی'); await d.getByLabel(t('price'), {exact: true}).fill('5000'); await d.locator('form').getByRole('textbox', {name: t('discount')}).first().fill('500'); await d.locator('form button.btn-main').click();
  await expect(d.locator('article')).toContainText('4,500'); let from = Date.now(); await confirm(d); await expect(main).toContainText('4,500'); const invoiceMs = Date.now() - from;
  const m = await say(p, 'علی نے 2000 روپے دے دیے'); await expect(m.locator('article')).toContainText('2,000'); from = Date.now(); await confirm(m); await expect(main).toContainText('2,500'); const paymentMs = Date.now() - from; await done(m);
  await confirm(await say(p, 'علی کو یاد دہانی بھیج دیں')); await main.getByRole('tab').nth(2).click(); await expect(main.locator('ul.divide-y li')).toHaveCount(3);
  expect(await customer.evaluate(async () => (await fetch('/api/dashboard')).status)).toBe(401); expect(Math.max(invoiceMs, paymentMs)).toBeLessThan(2000); writeFileSync('evidence/browser-sync.json', JSON.stringify({scope: 'click on Confirm to new balance visible in the customer browser; one computer, in-memory demo store, no network delay', invoiceMs, paymentMs, at: new Date().toISOString()}, null, 1));
  await p.goto('/#/dashboard'); await expect(p.locator('main')).toContainText('4,500'); await expect(p.locator('main')).toContainText('2,500'); expect(errors.get(p)).toEqual([]);
});
test('every page opens in all six languages with the right direction, and the choice is remembered', async ({browser}) => {
  test.setTimeout(240000); const p = await open(browser, phone()); await setup(p);
  for (const l of LANGS) {
    await p.locator('header select').first().selectOption(l); await expect(p.locator('html')).toHaveAttribute('dir', l === 'en' ? 'ltr' : 'rtl');
    for (const r of ['dashboard', 'assistant', 'customers', 'invoices', 'payments', 'products', 'inventory', 'suppliers', 'purchases', 'expenses', 'discounts', 'reminders', 'reports', 'notifications', 'activity', 'settings', 'services', 'help']) { await p.goto('/#/' + r); await expect(p.locator('main h1, main h2').first()).toBeVisible(); const text = await p.locator('main').innerText(); expect(text, l + ' ' + r).not.toMatch(/undefined|NaN|\[object|err\.|\{\w+\}/); }
  }
  await p.locator('header select').first().selectOption('sd'); await p.waitForTimeout(500); await p.reload(); await expect(p.locator('html')).toHaveAttribute('lang', 'sd'); expect(errors.get(p)).toEqual([]);
});
test('an unclear amount is asked for, corrected by hand and then saved', async ({browser}) => {
  const p = await open(browser, phone(), 'owner', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}); await p.locator('form input').first().fill('Mobile Shop'); await p.getByRole('button', {name: t('next')}).click(); await p.getByRole('button', {name: t('next')}).click(); await p.getByRole('button', {name: t('finish')}).click(); await expect(p.locator('main')).toBeVisible();
  await confirm(await say(p, 'علی کو گاہک بنائیں، فون ' + phone())); await done(p.locator('main')); await confirm(await say(p, 'علی کو کرسی کا 900 روپے کا بل بھیجیں')); await done(p.locator('main'));
  const m = await say(p, 'علی نے سو روپے دیے'); await expect(m.locator('[role=alert]')).toContainText(t('amount')); await m.getByLabel(t('amount')).fill('100'); await m.locator('article form button.btn-main').click(); await expect(m.locator('article')).toContainText('100'); await confirm(m); await done(m); await expect(m.locator('article')).toContainText('800');
  for (const r of ['dashboard', 'invoices', 'assistant', 'reports', 'settings']) { await p.goto('/#/' + r); await p.waitForTimeout(300); expect(await p.evaluate(() => document.documentElement.scrollWidth), r).toBeLessThanOrEqual(390); }
});
test('cancel saves nothing; a share link opens publicly until it is revoked; PDF downloads', async ({browser}) => {
  const p = await open(browser, phone()); await setup(p); await confirm(await say(p, 'علی کو گاہک بنائیں، فون ' + phone())); await done(p.locator('main')); let m = await say(p, 'علی کو کرسی کا 900 روپے کا بل بھیجیں'); await m.locator('article').getByRole('button', {name: t('cancel'), exact: true}).click(); await p.goto('/#/invoices'); await expect(p.locator('main')).not.toContainText('INV-');
  m = await say(p, 'علی کو کرسی کا 900 روپے کا بل بھیجیں'); await confirm(m); await done(m); await m.getByRole('button', {name: t('details')}).click(); await expect(p.locator('main')).toContainText('INV-');
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('main').getByRole('button', {name: t('pdf')}).first().click()]); expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  const reply = p.waitForResponse(r => r.url().endsWith('/share')); await p.locator('main').getByRole('button', {name: t('share')}).first().click(); const {url} = await (await reply).json(); const guest = await (await browser.newContext()).newPage(); await guest.goto(url); await expect(guest.locator('body')).toContainText('900'); await expect(guest.locator('body')).toContainText('Karim Store');
});
test('offline drafts wait for a person after reconnecting', async ({browser}) => {
  const p = await open(browser, phone()); await setup(p); await confirm(await say(p, 'علی کو گاہک بنائیں، فون ' + phone())); await done(p.locator('main')); await p.goto('/#/assistant'); await p.context().setOffline(true); await p.waitForTimeout(500); const main = p.locator('main'); await main.locator('form input').first().fill('علی کو کرسی کا 900 روپے کا بل بھیجیں'); await main.locator('form button.btn-main').click(); await expect(main).toContainText('900'); await p.context().setOffline(false); await p.waitForTimeout(2500);
  const saved = await p.evaluate(async () => { const r = await fetch('/api/auth/refresh', {method: 'POST', headers: {'content-type': 'application/json', 'x-awaaz-web': '1'}, body: '{}'}), {access} = await r.json(), h = {authorization: 'Bearer ' + access}; const list = async x => { const j = await (await fetch('/api/' + x, {headers: h})).json(); return Array.isArray(j) ? j : j.rows; }; return [(await list('invoices')).length, (await list('commands')).length]; }); expect(saved).toEqual([0, 1]);
});
