/**
 * Slot-filling grammar for the five regional languages plus Roman Urdu.
 *
 * Unlike fixed sentence patterns, it labels each word with the business concepts
 * it can express, finds number spans, then fills the slots of ONE intent. Every
 * content word must end up in a slot; otherwise the clause is rejected and the
 * caller falls back to the language model or to the manual form.
 */
import {fold, stripMarks} from './fold.js';
import {cleanNumberText, isHeardDigit, isNumericWord, isPhoneWord, isScaleWord, nearDigit, parseNumber, parsePhone, phoneDraft, readEnglishAmounts} from './numbers.js';

const LEXICON = {
  CUST: 'کسٹمرز کسٹمبر کسٹمار کلائنٹ کلائینٹ گاہک گاک گاہگ کسٹمر خریدار customer client gahak gahek پېرودونکی پیرودونکی پېرودونکي اخیستونکی مشتري مشتری ګاهک گراهڪ گراهک ڪسٽمر गाहक गाक ग्राहक कस्टमर ਗਾਹਕ ਕਸਟਮਰ',
  SUPPLIER: 'سپلائر سپلائیر سپلایر سپلائرز سپلاير supplier بیوپاری عرضه‌کوونکی عرضه_کوونکی',
  BILL: 'انوائیس انویس بل بِل انوائس بلونه invoice bill बिल ਬਿੱਲ بلز انوائيس',
  PHONEW: 'موبائیل کانٹیکٹ کنٹیکٹ فون موبائل موبایل ټېلیفون تلیفون شمېره شمیره نمبر نمبراے phone number mobile फोन फ़ोन नंबर नम्बर मोबाइल ਫੋਨ ਫ਼ੋਨ ਨੰਬਰ ٽيليفون رابطہ',
  CUR: 'روپے روپیہ روپیے روپیاں روپئے روپۍ روپی روپيا روپين روپیا رپيا رپين رپۍ rs rs. pkr rupees rupee rupay rupaye rupey रुपये रुपए रुपया रुपे ਰੁਪਏ ਰੁਪਏਆਂ',
  MAKE: 'سینڈ کریئیٹ کریٹ جنریٹ send create بھیجیں بھیجو بھیج بھیجنا بنائیں بناؤ بنا بݨاؤ بݨا بنادو بڻايو بڻاءِ گھلو گھل ولېږه ولېږئ واستوه واستوئ جوړ جوړه موڪليو موڪل ٺاهيو ٺاهه banao banado bhejo bhejdo bhej bana banaen भेजो भेज बनाओ बनाव बना घल्लो ਭੇਜੋ ਬਣਾਓ ਬਣਾ کاٹو کاٹ',
  ADD: 'ایڈڈ سیو رجسٹرڈ save شامل ایڈ اضافه اضافہ زیات زياته ثبت درج رجسٹر پاؤ ڈالیں ڈالو ڈال داخل ايڊ رجسٽر رجسټر لکھو لکھیں لکھ لکو ولیکه وليکه add register shamil ऐड एड शामिल रजिस्टर पाओ ਐਡ ਸ਼ਾਮਲ ਰਜਿਸਟਰ ਪਾਓ چڑھاؤ چڑھا چاڙهيو',
  PAY: 'پیمنٹ پیمینٹ پیڈ ریسیو ریسیوڈ رسیو رسیوڈ payment received receive ادا ادائیگی ادائيگي دیے دئیے دیئے دیا دتے دِتے دتا ݙتے ݙتا ورکړې ورکړې ورکړي ورکړل راکړې راکړي راکړل تادیه تاديه ڏنا ڏنو جمع وصول ملے ملا ملے لے paid pay diye diya ada दित्ते दिते दिए अदा ਦਿੱਤੇ ਅਦਾ وصولي چکائے ترلاسه مليا',
  GIVE: 'دیں دیو ݙیو ڈیو دیجیے دیجئے ورکړه ورکړئ ڏيو ڏي do dein den de दिओ दियो देओ ਦਿਓ دے',
  DISC: 'ڈسکائونٹ ڈسکونٹ ڈسکاؤنڈ رعایت رعائت رعایتی ڈسکاؤنٹ ڈسکاونٹ چھوٹ چھُوٹ تخفیف رعايت ڊسڪائونٽ discount riayat chhoot रिआयत रियायत छूट डिस्काउंट ਰਿਆਇਤ ਛੋਟ ਡਿਸਕਾਊਂਟ',
  REMIND: 'ریمائینڈر رمائنڈر ریمانڈر یاددہانی دہانی ریمائنڈر یادونه يادونه ياددهاني ڏياريو ڏيارڻ reminder remind yaad याद दिहानी दहानी रिमाइंडर ਯਾਦ ਦਿਹਾਨੀ ਰਿਮਾਈਂਡਰ یاد ياد یادګیري',
  SALE: 'سیلز فروخت سیل وکری وِکری بکری خرڅلاو پلور وڪرو سيل sale sales bikri farokht विक्री विकरी बिक्री फरोख्त सेल ਵਿਕਰੀ ਸੇਲ',
  DUE: 'بیلنس ڈیوز پینڈنگ balance pending بقایا بقایاجات باقی باقي پاتې پور پوروړی پوروړي رهيل ادھار اُدھار ادھاری واجبات udhaar udhar baqaya baqi baki dues बकाया बाकी ਬਕਾਇਆ ਬਾਕੀ لینے',
  BEST: 'بیسٹ بہترین چنگا ودھیا غوره بهترين سٺو best behtareen चंगा वधिया बेहतरीन ਵਧੀਆ ਚੰਗਾ',
  EXPENSE: 'ایکسپینس ایکسپنس ایکسپینسز اکسپنس خرچ خرچہ خرچا اخراجات خرچے خرچیاں لګښت لګښتونه خرچو خرچا expense expenses kharcha kharch ikhrajat',
  PROFIT: 'پرافٹ منافع نفع نفعہ منافعو ګټه نفعو profit munafa',
  BUY: 'پرچیز خریدے خریدا خریدی خرید واخیستل واخيستل وپېرل خريد خريديا ورتو ورتا kharide khareeda kharida bought purchased',
  LOW: 'کم ختم کمه لږ گهٽ low',
  TODAY: 'ٹوڈے آج اج اڄ نن today aaj aj अज अज्ज आज ਅੱਜ', YESTERDAY: 'کل کلھ پرون ڪالهه yesterday',
  WEEK: 'ہفتے ہفتہ هفته هفتې اونۍ هفتي هفتو week hafte hafta', MONTH: 'منتھ مہینے مہینہ ماہ میاشت مياشت میاشتې مهيني مهينو month maheene mahine महीने ਮਹੀਨੇ', YEAR: 'سال سالہ کال year saal',
  WHO: 'کس کسی کیں کہڑا کیہڑا کون څوک چا ڪنهن ڪير کنھاں kis who kaun किस किं कौन ਕਿਸ ਕੌਣ',
  HOWMUCH: 'کتنی کتنا کتنے کتݨے کتݨی کتݨا کنی کنا کنے کِنی کنیاں څومره څه څو ڪيترو ڪيتري ڪيترا ڪيترن kitni kitna kitne किन्नी किनी कितनी कन्नी ਕਿੰਨੀ',
  TELL: 'بتائیں بتاؤ بتا دسو دسّو ݙسو ڈسو ووایه ووایئ وښیه وښایه وښایئ راوښیه ٻڌايو ڏيکاريو دکھائیں دکھاؤ دکھا وکھاؤ ݙکھاؤ show tell batao dikhao दसो दस्सो बताओ ਦੱਸੋ ਦਸੋ رپورٹ راپور رپورٽ report',
  UNIT: 'کارٹن پیس پیکٹ پیکٹاں عدد ڈبے ڈبہ ڈبا بوتلیں بوتل بوتلاں کلو کلوگرام لیٹر درجن بوری بوریاں تھیلے تھیلا گز میٹر پاکټ پاکټونه پيڪٽ پيڪيٽ پڪيٽ ڪلو دبا دٻا بوتلون packet packets piece pieces kg kilo litre dozen box boxes bottle bottles adad पैकेट पेकट पैकट पैकिट ਪੈਕੇਟ ਪੈਕਟ دانې دانے بوتلونه',
  PER: 'فی في per each प्रति फी ਪ੍ਰਤੀ ਫੀ', EVERY: 'هر ہر हर',
  PERCENT: 'فیصد فیصدی فی‌صد سلنه سيڪڙو فيصد percent % fisad fee-sad',
  TO: 'کو نوں کوں ته کي نو ko nu nun koon को नूं नूँ नू नु कूं कूँ कू ਨੂੰ ਨੂ', FOR: 'لیے لئے لئی کیتے لاءِ لاء لپاره liye lai',
  ERG: 'نے ne ने ਨੇ', FROM: 'سے توں کنوں کولوں نه څخه له کان se ton',
  GEN: 'کا کے کی دا دے دی د جو جي جا ka ke ki da di का के की दा दे दी ਦਾ ਦੇ ਦੀ', LOC: 'میں وچ اچ ۾ کې پر mein me vich in میں‌سے बिल_विच विच में ਵਿੱਚ ਵਿਚ په',
  PRON: 'اسکا اسکی اسکے انکا اس اسے اسکو اُس اوہنوں اوہدا اوہدے اوہدی اوہ اوس اوندا اوندے اوندی اونکوں اوکوں اوں هغه هغې ده ورته هن هنن ان us usko use uska uske uski ओहदा उन्दा उंदा उसका ਉਹਦਾ ਓਹਦਾ انہاں اوہندا اوہندے',
  MY: 'میرا میرے میری میݙا میڈا میڈے زما منهنجو منهنجا mera mere मेरा मेंडा ਮੇਰਾ', THIS: 'ایس ایں دا‌ په‌دې هن‌ this is इस एस ऐस ਇਸ',
  NEG: 'نہیں نئیں نہ نه نا بلکہ nahi nahin nai no not नहीं नईं ਨਹੀਂ', MONEYW: 'پیسے پیسہ پیسیاں رقم پیسې پيسې پئسا پيسا paise paisa raqam पैसे ਪੈਸੇ',
  NEW: 'نیو نیا نئی نئے نواں نویں نوی نوې نئون نئين new naya नवां नया ਨਵਾਂ', STOCKW: 'اسٹاک سٹاک ذخیرہ گودام ګودام اسٽاڪ stock inventory مال سامان مصنوعات',
  CASH: 'نقد کیش نغد cash naqad', BANK: 'بینک بینڪ بانک بئنڪ bank', EASY: 'ایزی‌پیسہ ایزیپیسہ easypaisa', JAZZ: 'جازکیش جاز‌کیش jazzcash', BYM: 'ذریعے ذریعہ ذريعي tarah via',
  CANCEL: 'منسوخ کینسل لغوه رد cancel', TOTAL: 'کل ټول ڪل total kul', SUM: 'مبلغ',
  STOP: 'پلیز اوکے طور توګه حیثیت حيثيت طرف وٹوں ول_ ہے ہیں ہو ہوئی ہوئے ہوا ہئی اے نیں ہن ہنڑ ہِن گئی گئے گیا کر کریں کرو کردو کردیں کردیو کرݨ کیے کیتے‌ کئے کیتا کیتی دو ہی بھی سب توں_ زیادہ صرف پھر جی صاحب بھائی والا والے والی ده دی دي شو شوی شوي وشو وشوه وکړه وکړئ کړه کړئ کړې کړي یې يې آهي آھي آهن ٿيو ٿي ٿيا ڪيو ڪيا ڪريو ڪر ڪري پيا ایڈ‌ لئے‌ hai hain hui hua hue ho kar karo kardo karen kiye kiya gaya gaye please the a an to है हैं ऐ ने_ हुई होई करो कर दो हो गई किए कीते ਹੈ ਐ ਏ ਹਨ ਕਰੋ ਕੀਤੇ ਹੋਈ تر ټولو یو‌ سڀ کان_ وڌيڪ دیں‌ لیں لو کہ ڈتے‌ وے ہِے تھئی تھیا تھی ڳئی ڳیا اتے‌ جڈݨ رکھو رکھیں وکړو لرم لري',
  CONJ: 'اور تے او ۽ and aur te और ते ਤੇ ਅਤੇ پھر فیر ول then phir بیا پوءِ اتے'
};
// Exact spelling wins over the folded form: Urdu "کے", Sindhi "کي" and Pashto "کې" fold
// to the same letters but are different grammatical markers.
const words = new Map(), exact = new Map();
const raw1 = s => stripMarks(s).toLowerCase();
for (const [concept, list] of Object.entries(LEXICON)) for (const raw of list.split(' ')) {
  const clean = raw.replace(/[_\u200c]$/, '').replace(/_/g, ' '), w = fold(clean); if (!w) continue;
  for (const [map, key] of [[words, w], [exact, raw1(clean)]]) { if (!map.has(key)) map.set(key, new Set()); map.get(key).add(concept); }
}
// Phrases are joined before tokenising so they behave like one word.
const PHRASES = [
  [/(^| )پے(?= (?:کر|کی|کیا|کیے|کئے|کیں|کرو|کریں)(?: |$))/g, '$1ادا'],
  [/(^| )ہیڈ(?= (?:کر|کرو|کریں|کردو|کردیں|کر دو)(?: |$))/g, '$1ایڈ'], // "add" as speech recognition often writes it; "ہیڈ فون" is untouched
  [/(^| )یاد (?=دہانی|دہانی)/g, '$1'], [/(^| )ایزی پیسہ(?= |$)/g, '$1ایزیپیسہ'], [/(^| )easy paisa(?= |$)/g, '$1easypaisa'],
  [/(^| )جاز کیش(?= |$)/g, '$1جازکیش'], [/(^| )jazz cash(?= |$)/g, '$1jazzcash'], [/(^| )فی صد(?= |$)/g, '$1فیصد'],
  [/(^| )اس کو(?= |$)/g, '$1اسے'], [/(^| )us ko(?= |$)/g, '$1usko'], [/(^| )(?:هن|ان) کی(?= |$)/g, '$1ورته'], [/(^| )(?:هغہ|ہغہ) تہ(?= |$)/g, '$1ورته'],
  [/(^| )میں سے(?= |$)/g, '$1میں'], [/(^| )(?:how much|how many)(?= |$)/g, '$1kitna'], [/(^| )to(?= |$)/g, '$1to']
];
const CATEGORY = [
  ['rent', 'کرایہ کرايو کراې رینٹ rent kiraya کرایا'], ['utilities', 'الیکٹرسٹی الیکٹریسٹی بجلی گیس پانی برېښنا بجلي گئس پاڻي electricity gas water bijli انٹرنیٹ انٽرنيٽ'],
  ['salaries', 'سیلری سیلریز تنخواہ تنخواہیں تنخواه تنخواهون معاش salary tankhwah مزدوری'], ['transport', 'پٹرول پیٹرول پيٽرول ٹرانسپورٹ ٽرانسپورٽ پټرول petrol fuel transport گاڑی گاڏي ڈیزل'],
  ['food', 'کھانا کھانے چائے روٹی ماني ډوډۍ food khana چاہ چانهه'], ['maintenance', 'مرمت ترمیم repair marammat'], ['supplies', 'کاغذ سٹیشنری stationery پیکنگ پيڪنگ']
].map(([k, v]) => [k, new Set(v.split(' ').map(fold))]);
export const GENERIC_ITEM = {ur:'متفرق سامان', pa:'متفرق مال', ps:'متفرقه توکي', sd:'متفرق سامان', skr:'متفرق سامان', en:'General items'};

const PUNCT = /[؟?!۔،,;:؛।()"'“”’]/g;
const URDU_KI = new Set(['ur', 'pa', 'skr']);
export function tokenize(text, language) {
  let s = cleanNumberText(readEnglishAmounts(stripMarks(text))).replace(/(?<=[a-z])-(?=[a-z])/gi, ' ').replace(/\+(?=\d)/g, ' +').replace(/(\d)\s*%/g, '$1 percent ').replace(PUNCT, ' ').replace(/\.(?=\s|$)/g, ' ').replace(/(\d)(?=[\u0600-\u06ffa-z])/gi, '$1 ').replace(/\s+/g, ' ').trim();
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  return s.split(' ').filter(Boolean).map((w, i, all) => {
    // "add" is often heard as eight (ایٹ). After a digit it stays a digit.
    if (/^(?:ایٹ|ایٹھ|ایت|ہیٹ|ایڑ)$/.test(w) && /^کر/.test(all[i + 1] || '') && !isPhoneWord(all[i - 1] || '')) w = 'ایڈ';
    // An Arabic-keyboard "کي" typed in Urdu/Punjabi/Saraiki is the genitive, not the Sindhi dative.
    const key = URDU_KI.has(language) && w === 'کي' ? 'کی' : raw1(w);
    return {w, f: fold(w), c: exact.get(key) || words.get(fold(w)) || new Set()};
  });
}
const has = (t, ...cs) => Boolean(t) && cs.some(c => t.c.has(c));

/**
 * A phone number spoken digit by digit. A word that is not a digit inside it is kept as "?",
 * so the owner sees exactly where the number was unclear instead of losing the whole command.
 */
function phoneRun(tokens, i) {
  const low = k => tokens[k]?.w.toLowerCase() ?? ''; if (!isPhoneWord(low(i)) || /^\d{10,}$/.test(low(i))) return null;
  let last = i, count = 0, digits = 0, gap = false; const named = [1, 2, 3].some(k => has(tokens[i - k], 'PHONEW'));
  for (let j = i; j < tokens.length;) {
    if (isPhoneWord(low(j))) { if (j - last > 1) gap = true; count++; digits += /^\d+$/.test(low(j)) ? low(j).length : 1; last = j++; continue; }
    // "چھ سات" (six, seven) is often heard as "کے ساتھ" (together with).
    if (named && low(j) === 'کے' && low(j + 1) === 'ساتھ' && digits >= 7) { gap = true; count += 2; digits += 2; last = j + 1; j += 2; continue; }
    if (tokens[j].c.size === 0 && nearDigit(low(j), digits === 1) !== null && (isPhoneWord(low(j + 1)) || (digits < 11 && !has(tokens[j + 1], 'TO', 'GEN', 'ERG', 'FROM')))) { gap = true; count++; digits++; last = j++; continue; }
    if (j - last > 2 || !(tokens[j].c.size === 0 || tokens[j].w === 'جی') || isNumericWord(low(j))) break; j++;
  }
  if (isScaleWord(low(last + 1)) || !(count >= 6 || (named && (digits >= 7 || count >= 4)))) return null;
  const run = tokens.slice(i, last + 1), text = run.map(t => t.w.toLowerCase()).join(' ');
  return {last, span: {w: run.map(t => t.w).join(' '), f: text, c: new Set(), num: true, phone: gap ? null : parsePhone(text), value: null, digits: run.length, draft: phoneDraft(run.map(t => t.w.toLowerCase()), true), heard: run.some(t => isHeardDigit(t.w.toLowerCase()))}};
}

/** Merge adjacent numeric words into typed spans: phone | percent | money | qty | unitPrice | number. */
function spans(tokens) {
  const out = []; const low = t => t.w.toLowerCase();
  const verbish = p => has(p, 'ADD', 'MAKE', 'DISC', 'REMIND', 'GIVE', 'TELL') || ['کر', 'دے', 'kar', 'de', 'कर', 'बना', 'भेज', 'दे'].includes(p?.w) || p?.w === 'ڪري';
  const indefinite = i => /^(?:ایک|اک|یو|يو|هڪ|ہک|ek|one)$/.test(tokens[i].w) && has(tokens[i + 1], 'BILL', 'CUST', 'NEW', 'SUPPLIER', 'REMIND');
  const numeric = i => {
    const t = tokens[i]; if (!t || !isNumericWord(low(t))) return false;
    const next = tokens[i + 1], prev = tokens[i - 1];
    if (['دو', 'do', 'दो', 'ڈو'].includes(t.w)) { if (!next || verbish(prev) || has(next, 'CONJ')) return false; if (t.w === 'do' && !(isNumericWord(low(next)) || has(next, 'UNIT', 'CUR'))) return false; }
    // Indefinite "a/one": "یو بل", "ایک نیا گاہک".
    if (indefinite(i)) return false;
    if (t.w === 'یو' && has(prev, 'EVERY')) return false;
    if (/^(?:نو|نوی|نوي|ست|سل|اسي|اوه)$/.test(t.w) && !(isNumericWord(low(next || {w: ''})) || has(next, 'CUR', 'UNIT', 'PERCENT') || isNumericWord(low(prev || {w: ''})))) return false;
    return true;
  };
  for (let i = 0; i < tokens.length; i++) {
    const spoken = phoneRun(tokens, i); if (spoken) { out.push(spoken.span); i = spoken.last; continue; }
    if (!numeric(i)) { out.push(indefinite(i) ? {...tokens[i], c: new Set(['STOP'])} : tokens[i]); continue; }
    let j = i; while (j < tokens.length && (numeric(j) || (low(tokens[j]) === 'نیم' && j > i))) j++;
    const run = tokens.slice(i, j), text = run.map(low).join(' ');
    out.push({w: run.map(t => t.w).join(' '), f: text, c: new Set(), num: true, phone: parsePhone(text), value: parseNumber(text), digits: run.length});
    i = j - 1;
  }
  return out;
}

function classify(list) {
  const drop = new Set();
  list.forEach((t, i) => {
    if (!t.num) return;
    const next = list[i + 1], prev = list[i - 1];
    if (t.phone) { t.kind = 'phone'; return; }
    if (has(next, 'PERCENT')) { t.kind = 'percent'; drop.add(i + 1); return; }
    let money = false, end = i + 1, per = false;
    if (has(next, 'CUR')) { money = true; drop.add(i + 1); end = i + 2; } else if (has(prev, 'CUR')) { money = true; drop.add(i - 1); }
    // Per-unit markers after ("400 روپے فی پیکٹ") or before ("هر یو 400", "فی پیکٹ 400").
    if (has(list[end], 'PER', 'EVERY') && !(has(list[end + 1], 'PERCENT'))) { per = true; drop.add(end); if (list[end + 1] && !list[end + 1].num && !has(list[end + 1], 'ADD', 'MAKE', 'CONJ', 'BUY', 'STOP')) { drop.add(end + 1); if (!has(list[end + 1], 'UNIT')) list[end + 1].perItem = true; } }
    else if (has(list[end], 'UNIT', 'BILL') && has(list[end + 1], 'PER')) { /* "400 پیکٹ فی" is not a known form */ }
    for (const back of [1, 2]) { const p = list[i - back]; if (has(p, 'PER', 'EVERY') && list.slice(i - back + 1, i).every(x => has(x, 'UNIT') || /^(?:یو|يو|ایک|هڪ|ہک)$/.test(x.w))) { per = true; for (let k = i - back; k < i; k++) drop.add(k); } }
    if (per) t.kind = 'unitPrice';
    else if (money) t.kind = 'money';
    else if (has(next, 'UNIT')) { t.kind = 'qty'; drop.add(i + 1); }
    else t.kind = 'number';
  });
  return list.filter((_, i) => !drop.has(i));
}

const PROTECT = new Set(['PHONEW', 'STOCKW', 'UNIT', 'NEW', 'BANK', 'CASH', 'MONEYW', 'TOTAL', 'LOW']); // may legitimately be part of a product name
const isContent = (t, soft) => !t.num && (t.c.size === 0 || (soft && [...t.c].every(c => PROTECT.has(c))));
const text = run => run.map(t => t.w).join(' ');

/** Contiguous content runs with the positions that delimit them. */
function runs(list, soft = false) {
  const out = []; let cur = null;
  list.forEach((t, i) => { if (isContent(t, soft)) { if (cur && cur.end === i - 1) { cur.tokens.push(t); cur.end = i; } else out.push(cur = {start: i, end: i, tokens: [t]}); } else cur = null; });
  // "Name bin/and Name" fragments joined by a genitive inside one item are kept as separate runs.
  return out;
}
const method = list => has2(list, 'EASY') ? 'easypaisa' : has2(list, 'JAZZ') ? 'jazzcash' : has2(list, 'BANK') ? 'bank' : has2(list, 'CASH') ? 'cash' : undefined;
const has2 = (list, ...c) => list.some(t => has(t, ...c));
const period = list => has2(list, 'YESTERDAY') ? 'yesterday' : has2(list, 'WEEK') ? 'week' : has2(list, 'MONTH') ? 'month' : has2(list, 'YEAR') ? 'year' : has2(list, 'TODAY') ? 'today' : undefined;

function customerRun(list, rs, markers) {
  for (const r of rs) { const after = list[r.end + 1]; if (has(after, ...markers)) return r; }
  return null;
}
const validName = r => Boolean(r) && r.tokens.length <= 5;

/** Parse exactly one clause. Returns {action, missing, assumed} or null. */
export function parseClause(tokens, ctx = {}) {
  let list = classify(spans(tokens)).filter(t => t.w !== 'صاحب' && t.w !== 'भाई');
  // A bare "hundred/thousand" may have lost its multiplier in recognition: ask for the amount, never assume one.
  const isVague = t => t.num && t.kind !== 'phone' && t.value === null && [t.f, t.w].some(s => s.split(' ').every(isScaleWord)), vague = list.some(isVague); if (vague) list = list.filter(t => !isVague(t));
  const H = (...c) => has2(list, ...c), nums = list.filter(t => t.num);
  if (vague && !H('PAY', 'BILL', 'DISC', 'EXPENSE')) return null;
  if (!list.length || nums.some(n => n.kind !== 'phone' && n.value === null && !n.draft && !H('PHONEW'))) return null;
  if (nums.some(n => n.draft && n.kind !== 'phone') && !H('CUST', 'SUPPLIER')) return null; // an unclear phone number is never an amount
  const phones = nums.filter(n => n.kind === 'phone'), others = nums.filter(n => n.kind !== 'phone');
  const result = (action, missing = [], assumed = []) => ({action, missing, assumed});
  const strict = runs(list), soft = runs(list, true);
  const pronoun = H('PRON');
  const who = (rs, markers) => customerRun(list, rs, markers) || null;
  // The person may be given as a phone number instead of a name.
  const refer = r => r ? (validName(r) ? text(r.tokens) : null) : phones[0]?.phone || (ctx.customer ?? null);

  // ---- registration ----
  // "Make X a new customer, number ..." often uses only a light verb in Pashto.
  // The verb was not recognised ("گاہک ملیں" for "بنائیں"), but "X to customer, phone ..." can mean only one thing.
  const told = strict.find(r => has(list[r.end + 1], 'TO') && list.slice(r.end + 2, r.end + 4).some(t => has(t, 'CUST')));
  if (told && strict.length > 1 && validName(told) && H('PHONEW') && nums.length === 1 && (phones.length || nums[0].draft) && !H('BILL', 'DISC', 'REMIND', 'BUY', 'EXPENSE', 'SUPPLIER')) {
    const phone = phones[0]?.phone; return result({type: 'customer.add', name: text(told.tokens), phone: phone || nums[0].draft}, phone ? [] : ['phone'], phone ? [...(nums[0].heard ? ['phoneHeard'] : []), 'partlyHeard'] : []);
  }
  if (H('CUST', 'SUPPLIER') && (H('ADD', 'MAKE') || told || (H('NEW') && phones.length === 1)) && !H('BILL', 'DISC', 'REMIND', 'SALE', 'PAY', 'BUY', 'EXPENSE')) {
    const type = H('SUPPLIER') ? 'supplier.add' : 'customer.add';
    if (strict.length !== 1 || !validName(strict[0])) return null;
    const name = text(strict[0].tokens), phone = phones[0]?.phone;
    if (phones.length > 1) return null;
    const bad = others.map(n => n.draft ?? n.w).join(' '), heard = nums.some(n => n.heard) ? ['phoneHeard'] : [];
    if (type === 'supplier.add') return bad ? result({type, name, phone: ''}, ['phone']) : result({type, name, ...(phone ? {phone} : {})}, [], heard);
    return phone && !bad ? result({type, name, phone}, [], heard) : result({type, name, phone: cleanNumberText(bad).replace(/\s/g, '').slice(0, 15)}, ['phone']);
  }

  // ---- reports (no numbers, no leftover words) ----
  const quiet = !nums.length && !H('MAKE', 'DISC');
  if (quiet && !strict.length) {
    const p = period(list), withP = p ? {period: p} : {};
    if (H('BEST') && H('CUST')) return result({type: 'report.best'});
    if (H('SALE') && H('HOWMUCH', 'TELL', 'TODAY', 'YESTERDAY', 'WEEK', 'MONTH', 'YEAR')) return result({type: 'report.sales', ...(p && p !== 'today' ? withP : {})});
    if (H('PROFIT') && H('HOWMUCH', 'TELL', 'TODAY', 'MONTH', 'WEEK', 'YEAR', 'YESTERDAY')) return result({type: 'report.profit', ...withP});
    if (H('EXPENSE') && H('HOWMUCH', 'TELL', 'TODAY', 'MONTH', 'WEEK', 'YEAR', 'YESTERDAY')) return result({type: 'report.expenses', ...withP});
    if (H('STOCKW') && H('LOW')) return result({type: 'report.stock'});
    if (H('DUE') && H('WHO', 'TELL', 'HOWMUCH') && !H('REMIND')) return result({type: 'report.dues'});
  }
  if (quiet && strict.length === 1 && H('DUE') && H('HOWMUCH', 'TELL') && !H('REMIND', 'PAY') && validName(strict[0]) && has(list[strict[0].end + 1], 'GEN', 'TO', 'FROM', 'LOC')) return result({type: 'report.dues', customer: text(strict[0].tokens)});

  const cashWord = method(list), withMethod = cashWord ? {method: cashWord} : {};
  const amounts = others.filter(n => ['money', 'number'].includes(n.kind));

  // ---- reminder ----
  if (H('REMIND') && !nums.some(n => n.kind !== 'phone') && !H('BILL_') && !H('DISC')) {
    const r = strict.length === 1 ? strict[0] : null; if (strict.length > 1) return null;
    const customer = r ? (has(list[r.end + 1], 'TO', 'FOR', 'GEN') ? refer(r) : null) : (pronoun || phones[0] || !strict.length ? refer(null) : null);
    return customer ? result({type: 'reminder.send', customer}) : result({type: 'reminder.send', customer: ''}, ['customer']);
  }

  // ---- discount ----
  if (H('DISC')) {
    const pct = others.filter(n => n.kind === 'percent');
    if (others.length > 1 || strict.length > 1) return null;
    let r = strict[0] || null;
    if (r && !(has(list[r.end + 1], 'TO', 'GEN', 'BILL', 'FOR') || has(list[r.start - 1], 'GEN'))) return null;
    const customer = refer(r), action = {type: 'invoice.discount', customer: customer || ''}, missing = [];
    if (!customer) missing.push('customer');
    if (pct.length) { if (pct[0].value < 1 || pct[0].value > 100) return null; action.percent = pct[0].value; }
    else if (amounts.length) action.amount = amounts[0].value; else { action.amount = ''; missing.push('amount'); }
    return result(action, missing);
  }

  // ---- expense ----
  if (H('EXPENSE') && !H('CUST', 'BILL_')) {
    const unsaid = vague && !others.length; if ((!unsaid && (amounts.length !== 1 || others.length !== 1)) || H('HOWMUCH')) return null;
    const note = runs(list, true).map(r => text(r.tokens)).join(' ').slice(0, 80);
    const fw = list.flatMap(t => t.f.split(' ')), category = CATEGORY.find(([, set]) => fw.some(w => set.has(w)))?.[0] || 'other';
    return result({type: 'expense.add', category, amount: unsaid ? '' : amounts[0].value, ...(note ? {note} : {}), ...withMethod}, unsaid ? ['amount'] : []);
  }

  // ---- purchase from a supplier ----
  if (H('BUY')) {
    const r = strict.find(r => has(list[r.end + 1], 'FROM')); const rest = soft.filter(x => !r || x.start > r.end || x.end < r.start);
    if (!r || rest.length !== 1 || !validName(rest[0])) return null;
    const goods = itemFrom(others, rest[0]); if (!goods) return null;
    return result({type: 'purchase.create', supplier: text(r.tokens), items: [{name: goods.item.name, quantity: goods.item.quantity, cost: goods.item.price}]}, goods.missing, goods.assumed);
  }

  // ---- invoice ----
  const makeOrGive = H('MAKE', 'ADD', 'GIVE');
  if (H('BILL') && (makeOrGive || amounts.length) && !H('PAY', 'REMIND', 'CANCEL', 'HOWMUCH') || (H('BILL') && H('MAKE') && !H('CANCEL'))) {
    const rs = soft;
    let r = who(rs, ['TO', 'FOR']) || (rs.length === 2 && has(list[rs[0].end + 1], 'GEN') ? rs[0] : null) || (rs.length === 1 && has(list[rs[0].end + 1], 'GEN') && !others.some((n, i) => list.indexOf(n) < rs[0].start) && !ctx.customer && !phones.length && !pronoun ? rs[0] : null);
    if (rs.length === 2 && !r) return null;
    // "for" introduces the customer in regional grammar ("احمد لاءِ"، "کے لیے").
    if (!r && rs.length) { const g = rs.find(x => has(list[x.end + 1], 'GEN') && has(list[x.end + 2], 'FOR')); if (g) r = g; }
    let rest = rs.filter(x => x !== r);
    if (rest.length > 1) return null;
    if (rest.length && !validName(rest[0])) return null;
    const customer = r ? (validName(r) ? text(r.tokens) : null) : phones[0]?.phone || ctx.customer || null;
    if (r && !validName(r)) return null;
    const goods = itemFrom(others, rest[0], ctx.language); if (!goods) return null;
    const missing = [...goods.missing]; if (!customer) missing.unshift('customer');
    return result({type: 'invoice.create', customer: customer || '', items: [goods.item]}, missing, goods.assumed);
  }

  // ---- payment ----
  if (H('PAY') && !H('BILL_')) {
    const unsaid = !others.length && (vague || H('CUR')); if ((!unsaid && (amounts.length !== 1 || others.length !== 1)) || H('HOWMUCH')) return null; const amount = unsaid ? '' : amounts[0].value, gap = unsaid ? ['amount'] : [];
    if (H('SUPPLIER')) { const r = strict[0]; return strict.length === 1 && validName(r) && H('TO') ? result({type: 'supplier.pay', supplier: text(r.tokens), amount, ...withMethod}, gap) : null; }
    if (strict.length > 1) return null;
    const r = strict[0] || null;
    // "gave TO Ali" means money left the shop, so it is not recorded as a customer payment.
    if (r && has(list[r.end + 1], 'TO')) return null;
    if (r && !has(list[r.end + 1], 'ERG', 'FROM', 'GEN') && !(r.start === 0 && (list[r.end + 1]?.num || has(list[r.end + 1], 'BANK', 'CASH', 'EASY', 'JAZZ') || (unsaid && (vague || has(list[r.end + 1], 'CUR')))))) return null;
    const customer = refer(r);
    return customer ? result({type: 'payment.record', customer, amount, ...withMethod}, gap) : result({type: 'payment.record', customer: '', amount}, ['customer', ...gap]);
  }

  // ---- stock intake ----
  if (H('ADD', 'MAKE_') && others.length && !H('CUST', 'BILL', 'SALE')) {
    const rs = runs(list, false); if (rs.length !== 1 || !validName(rs[0]) || H('TO', 'ERG')) return null;
    const goods = itemFrom(others, rs[0], ctx.language, true); if (!goods) return null;
    return result({type: 'stock.update', name: goods.item.name, quantity: goods.item.quantity, price: goods.item.price}, goods.missing, goods.assumed);
  }
  return null;
}

/** Turn the numbers of a clause into quantity and unit price without guessing. */
function itemFrom(nums, run, language = 'ur', stock = false) {
  const by = k => nums.filter(n => n.kind === k), missing = [], assumed = [];
  let qty = by('qty'), unit = by('unitPrice'), money = by('money'); const bare = by('number');
  if (nums.length > 2 || by('percent').length) return null;
  if (bare.length === 2) { if (qty.length || unit.length || money.length) return null; qty = [bare[0]]; money = [bare[1]]; }
  else if (bare.length === 1) { if (money.length || unit.length) qty = qty.length ? null : [bare[0]]; else money = [bare[0]]; }
  if (!qty || qty.length > 1 || money.length + unit.length > 1) return null;
  const quantity = qty.length ? qty[0].value : 1; if (!(quantity > 0)) return null;
  let price;
  if (unit.length) price = unit[0].value;
  else if (money.length) {
    price = money[0].value;
    // "2 chairs, 10,000 rupees": a stated bill amount is the total, not a per-item price.
    if (quantity > 1 && !stock) { if (price % quantity) { price = ''; missing.push('price'); } else { price /= quantity; assumed.push('totalSplit'); } }
  } else { price = ''; missing.push('price'); }
  if (price === 0) return null;
  let name = run ? text(run.tokens) : '';
  if (!name) { if (missing.length || stock) { missing.unshift('item'); } else { name = GENERIC_ITEM[language] || GENERIC_ITEM.ur; assumed.push('genericItem'); } }
  return {item: {name, quantity, price}, missing, assumed};
}

/** "…, no, make it 4000": the last explicit value replaces the single amount in the clause. */
function corrected(tokens, ctx) {
  for (let i = tokens.length - 2; i > 1; i--) {
    if (!has(tokens[i], 'NEG')) continue;
    const head = parseClause(tokens.slice(0, i), ctx), tail = classify(spans(tokens.slice(i + 1)));
    const values = tail.filter(t => t.num && t.kind !== 'phone' && t.value > 0);
    if (!head || head.missing.length || values.length !== 1 || tail.some(t => isContent(t) && !['make', 'it'].includes(t.w.toLowerCase())) || tail.some(t => t.kind === 'phone')) return null;
    const a = structuredClone(head.action), v = values[0];
    if (v.kind === 'percent') { if (a.type !== 'invoice.discount') return null; delete a.amount; a.percent = v.value; }
    else if (a.amount !== undefined || a.percent !== undefined) { delete a.percent; a.amount = v.value; }
    else if (a.items?.length === 1) { if (a.items[0].quantity === 1) a.items[0].price = v.value; else if (head.assumed.includes('totalSplit') && v.value % a.items[0].quantity === 0) a.items[0].price = v.value / a.items[0].quantity; else return null; }
    else if (a.type === 'stock.update' && v.kind === 'unitPrice') a.price = v.value;
    else return null;
    return {action: a, missing: [], assumed: [...head.assumed, 'corrected']};
  }
  return undefined;
}
const clause = (tokens, ctx) => { const c = corrected(tokens, ctx); return c === undefined ? parseClause(tokens, ctx) : c; };

/**
 * Parse up to five clauses. Conjunctions are only treated as separators when every
 * part is a complete command, so "phone number and ..." inside one command survives.
 */
export function parseGrammar(input, language = 'ur') {
  const tokens = tokenize(input, language); if (!tokens.length || tokens.length > 160) return null;
  const cuts = tokens.map((t, i) => has(t, 'CONJ') && i > 0 && i < tokens.length - 1 ? i : -1).filter(i => i > 0).slice(0, 12);
  const memoFail = new Set();
  const walk = (start, ctx, depth) => {
    if (depth > 5 || memoFail.has(start + '|' + (ctx.customer || ''))) return null;
    for (const cut of [...cuts.filter(c => c > start), tokens.length]) {
      if (depth === 5 && cut !== tokens.length) continue;
      const part = clause(tokens.slice(start, cut), ctx); if (!part || part.missing.length) continue;
      if (cut === tokens.length) return [part];
      const a = part.action, rest = walk(cut + 1, {...ctx, customer: a.customer || (a.type === 'customer.add' ? a.name : ctx.customer)}, depth + 1);
      if (rest) return [part, ...rest];
    }
    memoFail.add(start + '|' + (ctx.customer || '')); return null;
  };
  const complete = walk(0, {language}, 1) || (() => { const one = clause(tokens.filter(t => !has(t, 'CONJ')), {language}); return one && !one.missing.length ? [one] : null; })();
  if (complete) return {actions: complete.map(p => p.action), missing: [], assumed: [...new Set(complete.flatMap(p => p.assumed))]};
  const partial = clause(tokens.filter(t => !has(t, 'CONJ')), {language});
  return partial ? {actions: [partial.action], missing: partial.missing, assumed: partial.assumed} : null;
}
/**
 * Keep whatever was understood when the full sentence was not. The result is always incomplete:
 * it opens as a form for a person to finish and is never offered for direct confirmation.
 */
export function recover(input, language = 'ur') {
  const tokens = tokenize(input, language); if (!tokens.length || tokens.length > 60) return null;
  const list = classify(spans(tokens)), H = (...c) => has2(list, ...c), rs = runs(list), nums = list.filter(t => t.num), phone = nums.find(n => n.kind === 'phone' || n.draft);
  if (H('CANCEL') || H('HOWMUCH')) return null;
  const before = (...c) => { const r = rs.find(r => validName(r) && has(list[r.end + 1], ...c)); return r ? text(r.tokens) : ''; };
  const only = kinds => { const v = nums.filter(n => kinds.includes(n.kind) && n.value > 0); return v.length === 1 && nums.length === 1 ? v[0].value : ''; }, amount = only(['money', 'number']);
  const open = (action, need) => ({actions: [action], missing: need.filter(([, v]) => !v).map(([k]) => k).concat(need.every(([, v]) => v) ? ['details'] : []), assumed: []});
  if (phone && H('CUST', 'PHONEW') && !H('BILL', 'DISC', 'REMIND', 'BUY', 'EXPENSE', 'SUPPLIER')) { const name = before('TO'); return open({type: 'customer.add', name, phone: phone.phone || phone.draft}, [['name', name], ['phone', phone.phone]]); }
  if (phone) return null;
  if (H('DISC')) { const customer = before('TO', 'GEN'); return customer || amount ? open({type: 'invoice.discount', customer, amount}, [['customer', customer], ['amount', amount]]) : null; }
  if (H('EXPENSE')) return amount ? open({type: 'expense.add', category: 'other', amount}, [['category', '']]) : null;
  if (H('BILL')) { const customer = before('TO', 'FOR'); return customer && (H('MAKE', 'ADD', 'GIVE') || amount) ? open({type: 'invoice.create', customer, items: [{name: '', quantity: 1, price: amount}]}, [['customer', customer], ['item', ''], ['price', amount]]) : null; }
  if (H('PAY') && !H('TO', 'SUPPLIER', 'BUY')) { const customer = before('ERG', 'FROM', 'GEN'); return customer && amount ? open({type: 'payment.record', customer, amount}, [['customer', customer], ['amount', amount]]) : null; }
  if (H('CUST') && !H('SUPPLIER', 'SALE', 'DUE', 'PROFIT', 'BEST') && (H('ADD', 'MAKE') || list.some((t, i) => has(t, 'TO') && has(list[i + 1], 'CUST')))) { const name = before('TO'); return name ? open({type: 'customer.add', name, phone: ''}, [['phone', '']]) : null; }
  return null;
}
/** Guard for the older sentence patterns: a "name" must not contain command words. */
export function plausibleName(s) {
  const t = tokenize(s); return t.length > 0 && t.length <= 5 && !t.some(x => ['CUST', 'BILL', 'CUR', 'MAKE', 'ADD', 'PAY', 'DISC', 'REMIND', 'SALE', 'DUE', 'TO', 'ERG', 'NEG', 'CONJ', 'EXPENSE', 'PROFIT', 'WHO', 'HOWMUCH'].some(c => x.c.has(c)));
}
