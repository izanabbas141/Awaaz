/**
 * Script folding used for MATCHING only. The original spelling of names,
 * products and transcripts is always what gets stored and displayed.
 */
const MAP = {
  'ي':'ی','ى':'ی','ې':'ی','ۍ':'ی','ئ':'ی','ے':'ی','ێ':'ی','ۓ':'ی',
  'ك':'ک','ڪ':'ک','ګ':'گ','ڳ':'گ',
  'ھ':'ہ','ة':'ہ','ۀ':'ہ','ه':'ہ','ە':'ہ','ۂ':'ہ','ۃ':'ہ',
  'ڼ':'ن','ݨ':'ن','ڻ':'ن','ں':'ن',
  'ݙ':'ڈ','ڏ':'ڈ','ډ':'ڈ','ڊ':'ڈ',
  'ؤ':'و','أ':'ا','إ':'ا','آ':'ا','ٱ':'ا',
  'ړ':'ڑ','ڙ':'ڑ','ټ':'ٹ','ٽ':'ٹ','ڄ':'ج','ٻ':'ب','ڇ':'چ'
};
export const stripMarks = s => String(s).normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0610-\u061a\u06d6-\u06ed\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '');
export const fold = s => stripMarks(s).toLowerCase().replace(/[\u0600-\u077f]/g, c => MAP[c] || c).replace(/ہ{2,}/g, 'ہ').replace(/ء/g, '').trim();
export const nameKey = s => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Devanagari / Gurmukhi -> Shahmukhi. Some Punjabi checkpoints emit Indian scripts.
const DEVA = {'क':'ک','ख':'کھ','ग':'گ','घ':'گھ','ङ':'ن','च':'چ','छ':'چھ','ज':'ج','झ':'جھ','ञ':'ن','ट':'ٹ','ठ':'ٹھ','ड':'ڈ','ढ':'ڈھ','ण':'ݨ','त':'ت','थ':'تھ','द':'د','ध':'دھ','न':'ن','प':'پ','फ':'پھ','ब':'ب','भ':'بھ','म':'م','य':'ی','र':'ر','ल':'ل','व':'و','श':'ش','ष':'ش','स':'س','ह':'ہ','ळ':'ل',
  'अ':'ا','आ':'آ','इ':'ا','ई':'ای','उ':'ا','ऊ':'او','ए':'اے','ऐ':'اے','ओ':'او','औ':'او','ा':'ا','ि':'','ी':'ی','ु':'','ू':'و','े':'ے','ै':'ے','ो':'و','ौ':'و','ं':'ں','ँ':'ں','्':'','़':'','ः':''};
const GURU = {'ਕ':'ک','ਖ':'کھ','ਗ':'گ','ਘ':'گھ','ਚ':'چ','ਛ':'چھ','ਜ':'ج','ਝ':'جھ','ਟ':'ٹ','ਠ':'ٹھ','ਡ':'ڈ','ਢ':'ڈھ','ਣ':'ݨ','ਤ':'ت','ਥ':'تھ','ਦ':'د','ਧ':'دھ','ਨ':'ن','ਪ':'پ','ਫ':'پھ','ਬ':'ب','ਭ':'بھ','ਮ':'م','ਯ':'ی','ਰ':'ر','ਲ':'ل','ਵ':'و','ਸ':'س','ਹ':'ہ','ੜ':'ڑ',
  'ਅ':'ا','ਆ':'آ','ਇ':'ا','ਈ':'ای','ਉ':'ا','ਊ':'او','ਏ':'اے','ਐ':'اے','ਓ':'او','ਔ':'او','ਾ':'ا','ਿ':'','ੀ':'ی','ੁ':'','ੂ':'و','ੇ':'ے','ੈ':'ے','ੋ':'و','ੌ':'و','ਂ':'ں','ੰ':'ن','ੱ':'','਼':'','੍':''};
const NUKTA = [['क़','ق'],['ख़','خ'],['ग़','غ'],['ज़','ز'],['फ़','ف'],['ड़','ڑ'],['ਜ਼','ز'],['ਫ਼','ف'],['ਸ਼','ش'],['ਖ਼','خ']].map(([a,b]) => [a.normalize('NFC'), a.normalize('NFD'), b]);
export const hasIndicScript = s => /[\u0900-\u097f\u0a00-\u0a7f]/u.test(s);
export function toShahmukhi(text) {
  let s = String(text);
  for (const [a, b, out] of NUKTA) s = s.replaceAll(a, out).replaceAll(b, out);
  s = [...s].map(c => DEVA[c] ?? GURU[c] ?? c).join('');
  // Word-final yeh is written as bari yeh only for the "e" vowel, already mapped above.
  return s.replace(/ے(?=[\u0600-\u06ff])/g, 'ی').normalize('NFC');
}
// Rough consonant skeleton, for RANKING suggestions only - never for auto-selecting a person.
const LAT = {'ب':'b','پ':'p','ت':'t','ٹ':'t','ث':'s','ج':'j','چ':'ch','ح':'h','خ':'kh','د':'d','ڈ':'d','ذ':'z','ر':'r','ڑ':'r','ز':'z','ژ':'z','س':'s','ش':'sh','ص':'s','ض':'z','ط':'t','ظ':'z','غ':'gh','ف':'f','ق':'q','ک':'k','گ':'g','ل':'l','م':'m','ن':'n','ہ':'h','و':'w','ی':'y','ا':'a','ع':'a','څ':'s','ځ':'z','ښ':'sh','ږ':'g'};
export const skeleton = s => [...fold(hasIndicScript(s) ? toShahmukhi(s) : s)].map(c => LAT[c] ?? c).join('').replace(/[aeiouwy\s]/g, '').replace(/q/g, 'k').replace(/(.)\1+/g, '$1');
export function distance(a, b) {
  let row = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j-1] + 1, row[j] + 1, row[j-1] + (a[i-1] === b[j-1] ? 0 : 1)); row = next; }
  return row[b.length];
}
export function similarity(a, b) {
  const x = nameKey(a), y = nameKey(b); if (!x || !y) return 0; if (x === y) return 1;
  const direct = 1 - distance(x, y) / Math.max(x.length, y.length), p = skeleton(a), q = skeleton(b);
  const sound = p && q ? (1 - distance(p, q) / Math.max(p.length, q.length)) * 0.85 : 0;
  return Math.max(direct, sound, x.startsWith(y) || y.startsWith(x) ? 0.7 : 0);
}
/** Text-level language detection from script cues. Returns null when undecided. */
export function detectLanguage(text) {
  const s = String(text), count = re => (s.match(re) || []).length;
  const score = {
    sd: count(/[ڪٿڦڃڱ۾۽ڌڊٺٽڻ]/g) * 2 + count(/(?:^|\s)(?:کي|جو|جي|آهي|آهن)(?=\s|$)/g),
    ps: count(/[ښږځڅېۍړټډګڼ]/g) * 2 + count(/(?:^|\s)(?:ته|د|زما|نن)(?=\s|$)/g),
    skr: count(/[ݙݨ]/g) * 3 + count(/(?:^|\s)(?:کوں|کیتے|گھلو|ول|میکوں|کائنی)(?=\s|$)/g) * 2,
    pa: count(/(?:^|\s)(?:نوں|دا|دے|دی|اے|وچ|تے|اوہدا|نیں|اج|کنی|دیو)(?=\s|$)/g) + count(/[\u0a00-\u0a7f\u0900-\u097f]/g),
    ur: count(/(?:^|\s)(?:کو|کا|کے|کی|ہے|ہیں|میں|آج|نے|اور|سے|کریں|دیں)(?=\s|$)/g)
  };
  if (score.skr && score.sd) score.sd -= count(/[ڳٻڄ]/g);
  const [best, second] = Object.entries(score).sort((a, b) => b[1] - a[1]);
  return best[1] > 0 && best[1] > second[1] ? best[0] : null;
}
