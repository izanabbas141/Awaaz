import {distance, fold} from './fold.js';
// Number recognition is intentionally conservative. Never guess a missing phone digit
// or add adjacent unit words together ("one two" is not an amount of three).
const wordGroups = [
 'صفر زیرو zero ٻڙي زيرو शून्य ज़ीरो जीरो ਜ਼ੀਰੋ ਸਿਫ਼ਰ',
 'ایک اک ہک یک one يو یو يوه یوه هڪ ھڪ एक इक ਇੱਕ ਇਕ',
 'دو ٻه دوه two दो ਦੋ',
 'تین ترے تِن درې دري دری ٽي three तीन तिन ਤਿੰਨ',
 'چار څلور four चार ਚਾਰ',
 'پانچ پنج پینځه پنځه  five पाँच पांच पंज ਪੰਜ',
 'چھ شپږ ڇهه ڇھ ڇہ six छह छे ਛੇ',
 'سات ست اووه اوو ستہ ستہ seven ستہ ست सात ਸੱਤ',
 'آٹھ اٹھ اٺ اته eight आठ ਅੱਠ',
 'نو نهه nine नौ ਨੌਂ ਨੌ',
 'دس لس ڏهه ڏھ ten दस ਦਸ',
 'گیارہ یاراں eleven یولس يارهن यारह ग्यारह ਗਿਆਰਾਂ',
 'بارہ باراں ٻارهن دولس twelve बारह ਬਾਰਾਂ',
 'تیرہ تیرہ ديارلس دیارلس تيرهن thirteen तेरह ਤੇਰਾਂ',
 'چودہ څوارلس چوڏهن fourteen चौदह ਚੌਦਾਂ',
 'پندرہ پندرا پنځلس پندرهن fifteen पंद्रह ਪੰਦਰਾਂ',
 'سولہ شپاړس سورهن sixteen सोलह ਸੋਲਾਂ',
 'سترہ اوولس سترهن seventeen सत्रह ਸਤਾਰਾਂ',
 'اٹھارہ اتلس ارڙهن eighteen अठारह ਅਠਾਰਾਂ',
 'انیس نولس اوڻيهه nineteen उन्नीस ਉੱਨੀ'
];
const digitWords=Object.create(null);
wordGroups.forEach((group,n)=>{for(const w of group.trim().split(/\s+/))digitWords[w.normalize('NFKC')]=n;});
// Explicit forms only: do not infer unfamiliar regional number words.
const tensGroups={20:'بیس ویہہ ویہ شل ويهه ويھ twenty बीस वीह ਵੀਹ',25:'پچیس پچی twenty-five पच्चीस ਪੱਚੀ',30:'تیس تیہہ دېرش ٽيهه ٽيه thirty तीस ਤੀਹ',40:'چالیس چالی څلوېښت چاليهه forty चालीस चाली ਚਾਲੀ',50:'پچاس پنځوس پنجاہ  پنجاه fifty पचास पंजाह ਪੰਜਾਹ',60:'ساٹھ شپیته شپېته سٺ sixty साठ साठ ਸੱਠ',70:'ستر اویا seventy सत्तर ਸੱਤਰ',80:'اسی اسّی اتیا اسي eighty अस्सी ਅੱਸੀ',90:'نوے نوي نوی  ninety नब्बे नबे ਨੱਬੇ'};
const numberWords={...digitWords};
// Urdu 21-99 are irregular single words, so each is listed explicitly.
const urdu21='اکیس بائیس تئیس چوبیس پچیس چھبیس ستائیس اٹھائیس انتیس تیس اکتیس بتیس تینتیس چونتیس پینتیس چھتیس سینتیس اڑتیس انتالیس چالیس اکتالیس بیالیس تینتالیس چوالیس پینتالیس چھیالیس سینتالیس اڑتالیس انچاس پچاس اکیاون باون ترپن چون پچپن چھپن ستاون اٹھاون انسٹھ ساٹھ اکسٹھ باسٹھ تریسٹھ چونسٹھ پینسٹھ چھیاسٹھ سڑسٹھ اڑسٹھ انہتر ستر اکہتر بہتر تہتر چوہتر پچھتر چھہتر ستتر اٹھہتر اناسی اسی اکیاسی بیاسی تراسی چوراسی پچاسی چھیاسی ستاسی اٹھاسی نواسی نوے اکیانوے بانوے ترانوے چورانوے پچانوے چھیانوے ستانوے اٹھانوے ننانوے';
urdu21.split(' ').forEach((w,i)=>{numberWords[w]=21+i;});
// Common regional and Roman forms. Uncertain dialect forms are left out on purpose.
const regionalWords={1:'ہکو aik ek hik',2:'ݙو ڈو do',3:'ترائے ٽيئي teen',4:'chaar char',5:'paanch panch panj',6:'چھی ڇه chay chhe',7:'saat',8:'aath',9:'nau',10:'ݙاہ ڏه das',11:'gyarah',12:'barah',15:'پندراں pandrah',20:'ویہہ ویھ bees',25:'پنجھی پنجي پنجويهه پنجويه pachees pachis',30:'تریہ تریہہ tees',35:'پینتی',40:'چالھی chalees',45:'پنتالی',50:'پنجاہ پنجاهه pachas pachaas',60:'سٹھ شپېته saath',70:'اویا sattar',75:'پنجھتر پنجهتر pachhattar',80:'اتيا assi',90:'نوی nabbay navay'};
for(const [n,g] of Object.entries(regionalWords))for(const w of g.split(' '))numberWords[w.normalize('NFKC')]??=+n;
for(const [n,g] of Object.entries(regionalWords))if(+n<10)for(const w of g.split(' '))digitWords[w.normalize('NFKC')]??=+n;
// Pashto says the unit first: "پنځه دېرش" is 35.
export const pashtoTens={'ویشت':20,'ويشت':20,'دېرش':30,'دیرش':30,'څلوېښت':40,'پنځوس':50,'شپېته':60,'اویا':70,'اتیا':80,'نوي':90};
for(const [w,n] of Object.entries(pashtoTens))numberWords[w]??=n;
// Half/quarter words: only valid directly in front of a scale (or number + scale).
const fractions={'ڈیڑھ':1.5,'ڈیڈھ':1.5,'ݙیڈھ':1.5,'ݙیڑھ':1.5,'ڏيڍ':1.5,'dedh':1.5,'derh':1.5,'ڈھائی':2.5,'ڈھائ':2.5,'اڍائي':2.5,'اڈھائی':2.5,'dhai':2.5};
const adders={'ساڑھے':0.5,'ساڈھے':0.5,'ساڍا':0.5,'saadhe':0.5,'sarhe':0.5,'سوا':0.25,'sawa':0.25,'پونے':-0.25,'پوڻا':-0.25,'paune':-0.25};
for(const [n,group] of Object.entries(tensGroups))for(const w of group.trim().split(/\s+/))numberWords[w.normalize('NFKC')]=+n;
const scales={'سو':100,'سؤ':100,'سئو':100,'سل':100,'سوه':100,'سَو':100,'hundred':100,'सौ':100,'ਸੌ':100,'ہزار':1000,'هزار':1000,'زره':1000,'زر':1000,'ھزار':1000,'thousand':1000,'हजार':1000,'हज़ार':1000,'ਹਜ਼ਾਰ':1000,'ਹਜ਼ਾਰ':1000,'لاکھ':100000,'لک':100000,'لکه':100000,'لکها':100000,'lakh':100000,'لکھ':100000,'لاکه':100000,'لاک':100000,'کروڑ':10000000,'ڪروڙ':10000000,'کروړ':10000000,'crore':10000000,'karor':10000000,'hazar':1000,'hazaar':1000,'ہزاراں':1000,'هزارن':1000,'sau':100,'लाख':100000,'ਲੱਖ':100000};
const offsets=[0x660,0x6f0,0x966,0xa66];
export const normalizeDigits=s=>String(s).normalize('NFKC').replace(/[٠-٩۰-۹०-९੦-੯]/g,c=>String(c.charCodeAt(0)-offsets.find(o=>c.charCodeAt(0)>=o&&c.charCodeAt(0)<=o+9)));
export const cleanNumberText=s=>normalizeDigits(s).replace(/[\u064b-\u065f\u0670]/g,'').replace(/(?<=\d)[,،](?=\d{3}(?:\D|$))/g,'');
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const numberToken='(?:[0-9]+|'+[...new Set([...Object.keys(numberWords),...Object.keys(scales),...Object.keys(fractions),...Object.keys(adders),'نیم','and'])].sort((a,b)=>b.length-a.length).map(escapeRegex).join('|')+')';
export const N=numberToken+'(?:\\s+'+numberToken+')*';
// Returns undefined when no fraction word is present, null when it is misused.
function fractional(words){
 const i=words.findIndex(w=>Object.hasOwn(fractions,w)||Object.hasOwn(adders,w)||w==='نیم');
 if(i<0)return undefined;
 let base,next;
 if(words[i]==='نیم'){if(i!==1)return null;const n=parseNumber(words[0]);if(n===null)return null;base=n+0.5;next=2;}
 else if(i!==0)return null;
 else if(Object.hasOwn(fractions,words[0])){base=fractions[words[0]];next=1;}
 else{const n=Object.hasOwn(scales,words[1])?1:parseNumber(words[1]||'x');if(n===null)return null;base=n+adders[words[0]];next=Object.hasOwn(scales,words[1])?1:2;}
 const scale=scales[words[next]];if(!scale)return null;
 let value=base*scale;if(!Number.isInteger(value))return null;
 const rest=words.slice(next+1);if(rest.length){const tail=parseNumber(rest.join(' '));if(tail===null||tail>=scale)return null;value+=tail;}
 return value;
}
export function parseNumber(input){
 if(typeof input!=='string'&&typeof input!=='number')return null;
 let s=cleanNumberText(input).trim().toLowerCase();
 if(/^\d+$/.test(s)){const n=Number(s);return Number.isSafeInteger(n)?n:null;}
 // Allow English hyphens only between number words, not negative signs.
 s=s.replace(/(?<=[a-z])-(?=[a-z])/g,' ');
 const words=s.split(/\s+/);const mixed=fractional(words);if(mixed!==undefined)return mixed;
 let total=0,part=null,lastScale=Infinity,previous=null;
 for(const word of words){
  if(word==='and'){if(previous!=='scale'&&previous!=='hundred')return null;previous=previous==='hundred'?'hundred-and':'and';continue;}
  if(Object.hasOwn(scales,word)){
   const scale=scales[word];
   if(scale===100){if(previous!=='number'||part<1||(part>9&&(part<11||part%10===0)))return null;part*=100;previous='hundred';}
   else{if(part===null||part<1||scale>=lastScale||part>=scale)return null;total+=part*scale;part=null;lastScale=scale;previous='scale';}
   continue;
  }
  const v=/^\d+$/.test(word)?Number(word):Object.hasOwn(numberWords,word)?numberWords[word]:null;
  if(v===null||!Number.isSafeInteger(v))return null;
  if(part===null)part=v;
  else if((previous==='hundred'||previous==='hundred-and')&&v<100)part+=v;
  else if(previous==='number'&&part%100>=20&&part%10===0&&v>0&&v<10)part+=v;
  else if(previous==='number'&&part<10&&part>0&&Object.hasOwn(pashtoTens,word))part+=v;
  else return null;
  previous='number';
 }
 if(previous==='and'||previous==='hundred-and'||previous===null)return null;
 const value=total+(part??0);return Number.isSafeInteger(value)?value:null;
}
const repeats={double:2,triple:3,'ڈبل':2,'ٹرپل':3,'ډبل':2,'ټرپل':3,'ڊبل':2,'ٽرپل':3,'ݙبل':2,'دبل':2,'डबल':2,'ट्रिपल':3};
/** True for any token that can be part of a spoken number or phone number. */
export const isNumericWord=t=>/^\+?\d+$/.test(t)||Object.hasOwn(numberWords,t)||Object.hasOwn(scales,t)||Object.hasOwn(fractions,t)||Object.hasOwn(adders,t)||Object.hasOwn(repeats,t);
export const isScaleWord=t=>Object.hasOwn(scales,t);
// English digits as Urdu-script recognition spells them ("تھری", "فائیف", "سیمن"). They count only inside a
// phone number, never as an amount or in a product name, and the owner is asked to check the number.
const heardDigits=Object.create(null);
Object.entries({0:'ذیرو زیروو میرو',1:'ون وان',2:'ٹو',3:'تھری تری ٹھری ٹری',4:'فور',5:'فائیو فائو فائیف فائف فائی فائیس',6:'سکس سیکس سک',7:'سیون سیوین سیمن سیمین',8:'ایٹ ایٹھ',9:'نائن نائین'}).forEach(([n,g])=>{for(const w of g.split(' '))heardDigits[w.normalize('NFKC')]=+n;});
export const isHeardDigit=t=>Object.hasOwn(heardDigits,t);
export const isPhoneWord=t=>/^\d+$/.test(t)||Object.hasOwn(digitWords,t)||isHeardDigit(t)||Object.hasOwn(repeats,t);
// English amounts in Urdu script ("ٹو تھاؤزنڈ", "ففٹی روپے"). Converted only next to a scale, a currency word or a unit,
// so product names such as "سیون اپ" stay as they are.
const heardScales={hundred:'ہنڈرڈ ہنڈریڈ ہندرڈ',thousand:'تھاؤزنڈ تھاوزنڈ تھاؤزینڈ تھاوزینڈ تھاؤزن'},heardAmounts={ten:'ٹین',eleven:'الیون',twelve:'ٹویلو',fifteen:'ففٹین',twenty:'ٹوینٹی ٹونٹی',thirty:'تھرٹی',forty:'فورٹی',fifty:'ففٹی',sixty:'سکسٹی',seventy:'سیونٹی',eighty:'ایٹی',ninety:'نائنٹی'};
const english=Object.create(null),heardWord=Object.create(null);
for(const [k,g] of Object.entries(heardScales))for(const w of g.split(' '))english[w.normalize('NFKC')]=k;
for(const [k,g] of Object.entries(heardAmounts))for(const w of g.split(' '))heardWord[w.normalize('NFKC')]=k;
const ONES=['zero','one','two','three','four','five','six','seven','eight','nine'];for(const [w,n] of Object.entries(heardDigits))if(n>0)heardWord[w]=ONES[n];
export function readEnglishAmounts(text){
 const parts=String(text).normalize('NFKC').split(/\s+/),core=w=>w.replace(/[،,۔.؟?!]+$/,'');
 for(let i=0;i<parts.length;i++){
  if(!Object.hasOwn(heardWord,core(parts[i])))continue;let j=i;while(j<parts.length&&Object.hasOwn(heardWord,core(parts[j])))j++;
  const next=core(parts[j]||''),scale=Object.hasOwn(english,next)||Object.hasOwn(scales,next);if(j-i<=2&&(scale||/^(?:روپے|روپیہ|روپیے|روپئے|روپۍ|روپيا|روپين|rupees|rs|پیکٹ|کلو|لیٹر|بوتل|بوتلیں|عدد|درجن|ڈبے|کارٹن|پیس)$/i.test(next)))for(let k=i;k<j;k++)parts[k]=heardWord[core(parts[k])];
  i=j-1;
 }
 return parts.map((w,i)=>Object.hasOwn(english,core(w))&&i>0&&(isNumericWord(core(parts[i-1]).toLowerCase()))?english[core(w)]:w).join(' ');
}
/** The one digit whose spelling starts the same and is a single letter away, or null. It is only ever a suggestion inside the form. */
export function nearDigit(t,second=false){
 const w=fold(t),found=new Set();if(w.length<2)return null;
 for(const map of [digitWords,heardDigits])for(const [k,n] of Object.entries(map)){const f=fold(k);if(n<10&&f[0]===w[0]&&/[\u0600-\u06ff]/.test(f)&&Math.max(f.length,w.length)>=3&&Math.abs(f.length-w.length)<=1&&distance(f,w)<=1)found.add(n);}
 if(second&&found.has(3))return 3; // every Pakistani mobile number starts with 03
 return found.size===1?[...found][0]:null;
}
/** Digits exactly as heard, with "?" for every word that is not a digit. Shown for correction, never completed. */
export function phoneDraft(tokens,suggest=false){
 let out='',repeat=1;
 for(const t of tokens){if(Object.hasOwn(repeats,t)){repeat=repeats[t];continue;}const p=/^\d+$/.test(t)?t:Object.hasOwn(digitWords,t)&&digitWords[t]<10?String(digitWords[t]):isHeardDigit(t)?String(heardDigits[t]):suggest?String(nearDigit(t,out==='0')??'?'):'?';out+=p.length===1?p.repeat(repeat):p;repeat=1;}
 return out;
}
export function parsePhone(input){
 if(typeof input!=='string')return null;
 const normalized=normalizeDigits(input).replace(/[\u064b-\u065f\u0670]/g,'').trim().toLowerCase();
 let s=normalized.replace(/[-()\s,،]+/g,'');
 if(/^\+923\d{9}$/.test(s))s='0'+s.slice(3);
 if(/^923\d{9}$/.test(s))s='0'+s.slice(2);
 if(/^03\d{9}$/.test(s))return s;
 let digits='',repeat=1,previousTens=false;
 for(const token of normalized.replace(/^\+/,'').split(/[\s,،-]+/)){
  if(Object.hasOwn(repeats,token)){if(repeat!==1)return null;repeat=repeats[token];continue;}
  let piece;
  if(/^\d+$/.test(token))piece=token;
  else{
   const n=Object.hasOwn(digitWords,token)?digitWords[token]:isHeardDigit(token)?heardDigits[token]:numberWords[token];
   // "twenty three" / "پنځه دېرش" could be 23 or 20-3; never guess which one was meant.
   if(n==null||(previousTens&&n>0&&n<10)||(Object.hasOwn(pashtoTens,token)&&/[1-9]$/.test(digits)))return null;
   piece=String(n);previousTens=n>=20&&n%10===0;
  }
  if(repeat>1&&piece.length!==1)return null;
  digits+=piece.repeat(repeat);repeat=1;
 }
 if(repeat!==1)return null;
 if(/^923\d{9}$/.test(digits))digits='0'+digits.slice(2);
 return /^03\d{9}$/.test(digits)?digits:null;
}

// Extract maximal spoken-number spans. This is a grounding check for the model,
// not an inference of which customer or action should receive an amount.
export function spokenEvidence(text){
 const s=cleanNumberText(readEnglishAmounts(text)).replace(/[؟?!۔،,।;:()]/g,' ').replace(/(?<=[a-z])-(?=[a-z])/gi,' ').replace(/\s+/g,' ').trim();
 const parts=s.split(' ');const phones=new Set(),amounts=new Set();
 const numericToken=t=>isNumericWord(t)||t==='and'||t==='نیم';
 for(let i=0;i<parts.length;i++){
  const start=parts[i].toLowerCase();
  const direct=parsePhone(start);if(direct)phones.add(direct);
  if(!numericToken(start)||start==='and')continue;
  let j=i;
  while(j<parts.length&&numericToken(parts[j].toLowerCase()))j++;
  while(j>i&&parts[j-1].toLowerCase()==='and')j--;
  if(j===i)continue;
  const span=parts.slice(i,j).join(' ');
  const phone=parsePhone(span);
  if(phone)phones.add(phone);
  else{const value=parseNumber(span);if(value!==null&&value>0)amounts.add(value);}
  i=j-1;
 }
 return {phones,amounts};
}
