import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNumber, parsePhone, normalizeDigits, spokenEvidence} from '../../src/lang/numbers.js';
import {strings, LANGS, translate} from '../../shared/i18n.js';
import {languages, catalogue} from '../../src/catalogue.js';
import {groundedActions, interpretRules, interpretText, MODEL_PROMPT} from '../../src/ai.js';
import {edits, fields, percentile, scoreRow, summarise} from '../../ai/metrics.js';
import {readFileSync} from 'node:fs';
test('spoken and written numbers', () => { for (const [s, n] of [['۲۵۰۰', 2500], ['2,500', 2500], ['ڈھائی ہزار', 2500], ['ڈیڑھ لاکھ', 150000], ['ساڑھے تین ہزار', 3500], ['پندرہ سو', 1500], ['پانچ ہزار پانچ سو', 5500]]) assert.equal(parseNumber(s), n, s); for (const s of ['', 'علی', '-5', '12abc']) assert.ok(!Number.isFinite(parseNumber(s)), s); assert.equal(normalizeDigits('٣۴5'), '345'); });
test('phones: accepted forms, never completed or guessed', () => { for (const s of ['03001234567', '۰۳۰۰۱۲۳۴۵۶۷', '+923001234567', '0300-1234567', '0300 123 4567']) assert.equal(parsePhone(s), '03001234567', s); for (const s of ['0300123456', '030012345678', '3001', 'علی', '02112345678']) assert.ok(!parsePhone(s), s); });
test('a model may only use amounts and phones that were spoken', () => { const e = spokenEvidence('علی 03001234567 نے دو ہزار دیے'); assert.ok(e.amounts.has(2000)); assert.ok(e.phones.has('03001234567')); assert.ok(!e.amounts.has(20000)); });
const dictionaries = Object.fromEntries(LANGS.map((l, i) => [l, Object.fromEntries(Object.entries(strings).map(([k, c]) => [k, c[i]]))]));
test('every interface text exists in all six languages with the same placeholders', () => {
  const keys = Object.keys(dictionaries.en), slots = s => (String(s).match(/\{\w+\}/g) || []).sort().join(); assert.ok(keys.length > 400);
  for (const [l, d] of Object.entries(dictionaries)) { assert.deepEqual(keys.filter(k => !d[k]), [], l + ' missing'); assert.deepEqual(Object.keys(d).filter(k => !keys.includes(k)), [], l + ' extra'); assert.deepEqual(keys.filter(k => slots(d[k]) !== slots(dictionaries.en[k])), [], l + ' placeholders'); }
  for (const l of Object.keys(languages)) assert.ok(dictionaries[l]); for (const l of LANGS) assert.ok(translate(l, 'nav.dashboard') !== 'nav.dashboard' || !strings['nav.dashboard']); assert.ok(catalogue);
});
test('evaluation metrics', () => {
  assert.equal(edits(['a', 'b', 'c'], ['a', 'x', 'c', 'd']), 2); assert.equal(percentile([5, 1, 3], .5), 3); assert.equal(percentile([], .95), null); const expected = [{type: 'customer.add', name: 'علی', phone: '03001234567'}];
  assert.deepEqual(fields(expected, [{type: 'customer.add', name: 'علی', phone: '03001234568'}], ['phone']), {total: 1, correct: 0}); const good = scoreRow({reference: 'علی کا بل', expected, transcript: 'علی کا بل', actions: expected, complete: true, ms: 100, exact: true}), bad = scoreRow({reference: 'علی کا بل', expected, ms: 300, exact: false});
  const s = summarise([good, bad]); assert.equal(s.wer, .5); assert.equal(s.intentAccuracy, .5); assert.equal(s.phoneAccuracy, .5); assert.equal(s.amountAccuracy, null); assert.equal(s.averageMs, 200); assert.equal(summarise([]).wer, null);
  const m = JSON.parse(readFileSync(new URL('../../ai/evaluation-manifest.json', import.meta.url))); for (const l of Object.keys(languages)) assert.ok(m.filter(r => r.language === l).length >= 30);
});
test('an unclear amount is asked for, never assumed', () => { for (const [t, l, m] of [['علی نے سو روپے دیے', 'ur', 'amount'], ['علی نے ہزار روپے دیے', 'ur', 'amount'], ['علی نے روپے دیے', 'ur', 'amount'], ['علی کو چائے کا سو روپے کا بل بھیجیں', 'ur', 'price'], ['علي هزار روپيا ڏنا', 'sd', 'amount']]) { const r = interpretRules(t, l); assert.ok(r?.missing.includes(m), t + ' ' + JSON.stringify(r)); } });
test('a phone spoken in English digits is read, checked and never completed', () => {
  const ask = s => interpretRules(s, 'ur'), add = phone => [{type: 'customer.add', name: 'علی', phone}];
  const good = ask('علی کو ایک گاہک ہیڈ کرو اور اس کا نمبر ہے زیرو تری ڈبل زیرو ون ٹو تھری فور فائیف سکس سیمن'); assert.deepEqual(good.actions, add('03001234567')); assert.deepEqual(good.assumed, ['phoneHeard']); assert.deepEqual(good.missing, []);
  const gap = ask('علی کو ایک گاہک ایڈ کرو اور اس کا نمبر ہے زیرو تھری جی زیرو زیرو باں ٹو تھری فور فائیو سکس سیون'); assert.deepEqual(gap.missing, ['phone']); assert.deepEqual(gap.actions, add('03?00?234567'));
  const short = ask('علی کو گاہک بناؤ نمبر زیرو تھری زیرو ون ٹو تھری فور'); assert.deepEqual(short.missing, ['phone']); assert.deepEqual(short.actions, add('0301234'));
  assert.equal(ask('علی نے زیرو تھری زیرو ون ٹو تھری فور دیے'), null); // digits are not money
  assert.equal(ask('علی کو سیون اپ کا 100 روپے کا بل بھیجیں').actions[0].items[0].name, 'سیون اپ'); assert.equal(ask('علی کو ہیڈ فون کا 900 کا بل بھیجیں').actions[0].items[0].name, 'ہیڈ فون');
});
test('goods given to a customer are never accepted as a purchase', () => {
  const buy = [{type: 'purchase.create', supplier: 'سلیم', items: [{name: 'چاول', quantity: 2, cost: 300}]}];
  assert.equal(groundedActions('سلیم کو دو کلو چاول 300 روپے کلو کے حساب سے دیے ہیں', buy), false); assert.equal(groundedActions('سلیم سے دو کلو چاول 300 روپے کلو خریدے ہیں', buy), true);
});
test('a slow language model ends with a clear answer, and its prompt stays short', async () => {
  const before = globalThis.fetch, limit = process.env.OLLAMA_TIMEOUT_MS; process.env.OLLAMA_TIMEOUT_MS = '30'; assert.ok(MODEL_PROMPT.length < 1200, String(MODEL_PROMPT.length));
  globalThis.fetch = (_, o) => new Promise((_, no) => { const hold = setTimeout(() => {}, 2000); o.signal.addEventListener('abort', () => { clearTimeout(hold); no(o.signal.reason); }); });
  try { await assert.rejects(interpretText('یہ کوئی عام سا جملہ ہے', 'ur'), /UNSUPPORTED_OR_MISSING/); globalThis.fetch = async () => { throw Error('refused'); }; await assert.rejects(interpretText('یہ کوئی عام سا جملہ ہے', 'ur'), /AI_UNAVAILABLE/); }
  finally { globalThis.fetch = before; if (limit === undefined) delete process.env.OLLAMA_TIMEOUT_MS; else process.env.OLLAMA_TIMEOUT_MS = limit; }
});
test('sentences as the live speech model wrote them are kept, not thrown away', async () => {
  const hear = async s => { try { return await interpretText(s, 'ur', {allowModel: false}); } catch (e) { return {error: e.message, actions: e.partial, missing: e.missing}; } };
  const verb = await hear('احمد کو گاہک ملیں، فون، زیرو تھری، زیرو زیرو، ون، دو، تھری، فور، فائیس، سک سیون ہیں،'); assert.deepEqual(verb.actions, [{type: 'customer.add', name: 'احمد', phone: '03001234567'}]); assert.ok(verb.assumed.includes('partlyHeard'));
  const near = await hear('احمد کو گاہک ایٹ کرو اور اسکا نمبر ہے زیرو ٹی میرو زیرو، ٹو ون، ون، ٹری، ٹری فور سکس'); assert.equal(near.error, 'INCOMPLETE'); assert.deepEqual(near.missing, ['phone']); assert.deepEqual(near.actions, [{type: 'customer.add', name: 'احمد', phone: '03002113346'}]);
  const lost = await hear('پھلی ہوئے ادائیگ ایڈ کرو اور اس کا نمبر زیرو تین زیرو زیرو ایک دو تین چار پان کے ساتھ ہے'); assert.equal(lost.error, 'INCOMPLETE'); assert.deepEqual(lost.missing, ['name', 'phone']); assert.equal(lost.actions[0].phone, '030012345?7');
  const verbless = await hear('احمد کو گاہک بلائیں'); assert.deepEqual([verbless.error, verbless.missing, verbless.actions[0].name], ['INCOMPLETE', ['phone'], 'احمد']);
  for (const s of ['موسم کیسا ہے', 'علی کو بلاؤ', 'سب بل ختم کر دو']) assert.equal((await hear(s)).error, 'UNSUPPORTED_OR_MISSING', s);
});
test('English words inside Urdu sentences', () => {
  const cases = [['علی کو فائیو تھاؤزنڈ روپے کا بل سینڈ کرو', 'invoice.create', 5000], ['علی کو چائے کا ٹو تھاؤزنڈ روپے کا بل کریئیٹ کرو', 'invoice.create', 2000], ['علی نے ٹو تھاؤزنڈ پے کیے', 'payment.record', 2000], ['علی سے 2000 روپے ریسیو ہوئے', 'payment.record', 2000], ['علی کی پیمنٹ 2000 روپے ایڈ کرو', 'payment.record', 2000], ['علی نے 2000 payment کی', 'payment.record', 2000], ['علی کو فائیو ہنڈرڈ ڈسکاؤنٹ دو', 'invoice.discount', 500], ['شاپ کا رینٹ 12000 روپے ایکسپینس ایڈ کرو', 'expense.add', 12000], ['علی کو پیمنٹ کا ریمائنڈر سینڈ کرو', 'reminder.send'], ['علی کا بیلنس بتاؤ', 'report.dues'], ['ٹوڈے کی سیل بتاؤ', 'report.sales'], ['آج کی سیلز رپورٹ دکھاؤ', 'report.sales'], ['اس منتھ کا پرافٹ بتاؤ', 'report.profit'], ['بیسٹ کسٹمر کون ہے', 'report.best'], ['علی customer add کرو phone 03001234567', 'customer.add'], ['چینی کے ٹین پیکٹ 200 روپے فی پیکٹ ایڈ کرو', 'stock.update', 200]];
  for (const [s, type, money] of cases) { const r = interpretRules(s, 'ur'), a = r?.actions[0]; assert.ok(a && !r.missing.length, s); assert.equal(a.type, type, s); if (money) assert.equal(a.amount ?? a.price ?? a.items[0].price, money, s); }
  assert.equal(interpretRules('علی کو سیون اپ کا ففٹی روپے کا بل بھیجیں', 'ur').actions[0].items[0].name, 'سیون اپ');
});
