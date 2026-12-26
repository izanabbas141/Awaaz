// Complete, anchored command patterns. Names and product names are copied from
// the transcript, not guessed or silently transliterated. Punjabi's alternate
// scripts are recognized as command vocabulary, preserving literal entity text.
import {N,parseNumber,parsePhone} from './numbers.js';
const M='('+N+')', NAME='(.+?)', PHONE='(.+)', CURRENCY='(?:روپے|روپیہ|روپیاں|روپۍ|روپی|روپيا|روپين|روپیا|رپيا|رپين|रुपये|रुपए|रुपएँ|रुपइया|रुपए|रुपया|रुपे|ਰੁਪਏ|ਰੁਪਏਆਂ|rs|pkr)';
const patterns={ur:[],pa:[],skr:[],ps:[],sd:[]};
const add=(langs,source,build)=>{for(const l of langs)patterns[l].push([new RegExp('^'+source+'$','iu'),build]);};
const customer=m=>{const phone=parsePhone(m[2].replace(/ (?:اے|ہے|ده|دی|آهي|آھي|آہے|है|ऐ|ਹੈ|ਐ)$/u,''));return phone?{type:'customer.add',name:m[1],phone}:null;};
const invoice=(m)=>({type:'invoice.create',customer:m[1],items:[{name:m[2],quantity:1,price:parseNumber(m[3])}]});
const invoiceReverse=(m)=>({type:'invoice.create',customer:m[1],items:[{name:m[3],quantity:1,price:parseNumber(m[2])}]});
const payment=m=>({type:'payment.record',customer:m[1],amount:parseNumber(m[2])});
const discount=m=>({type:'invoice.discount',customer:m[1],amount:parseNumber(m[2])});
const stock=m=>({type:'stock.update',name:m[1],quantity:parseNumber(m[2]),price:parseNumber(m[3])});
const reminder=m=>({type:'reminder.send',customer:m[1]});
const report=type=>()=>({type:'report.'+type});
const P=['pa','skr'];
// Shahmukhi Punjabi and Saraiki. Include the attested Pakistani orthographies.
const TO='(?:نوں|کوں|کو)';
const CLIENT='(?:گاہک|گاک|گاہگ|کسٹمر|customer)';
const ADD='(?:بناؤ|بݨاؤ|بنا دو|بݨا ݙیو|بنا دیو|ایڈ کرو|ایڈ کر دو|شامل کرو|شامل کریں|رجسٹر کرو|رجسٹر کر دو)';
const PH='(?:(?:تے |اور )?(?:اوہدا |اوہ دا |اس دا |اس کا |اوندا |اوندے |اوہندا |انہاں دا )?(?:فون(?: نمبر)?|موبائل(?: نمبر)?|نمبر)(?: اے| ہے| ہِے)? )';
add(P,NAME+' '+TO+' (?:نواں |نیا )?'+CLIENT+' '+ADD+' '+PH+PHONE,customer);
add(P,NAME+' '+TO+' '+M+' '+CURRENCY+' (?:دا |دی )?'+NAME+' (?:دا |دی )?بل (?:بھیجو|گھلو|گھل ݙیو|بنا دیو|بنا دو|بناؤ|بݨاؤ)',invoiceReverse);
add(P,NAME+' '+TO+' '+NAME+' (?:دا|دی) '+M+' (?:'+CURRENCY+' )?(?:دا|دی) بل (?:بھیجو|گھلو|بنا دیو|بنا دو|بناؤ|بݨاؤ)',invoice);
add(P,NAME+' (?:نے )?'+M+' '+CURRENCY+' (?:دے دتے(?: نیں| ہن| ہنڑ| اے)?|دے دِتے(?: نیں)?|دتے(?: نیں| ہن)?|ݙتے(?: ہن| ہنڑ| ہنیں)?|ادا کیتے(?: نیں| ہن)?|ادا کر دتے(?: نیں| ہن)?)',payment);
add(P,NAME+' (?:دے بل وچ|'+TO+') '+M+' (?:'+CURRENCY+'(?: دی)? )?رعایت (?:دیو|دے دیو|ݙیو|کرو|کر ݙیو|دے دو)',discount);
add(P,NAME+' '+TO+' (?:بقایا(?: رقم)? دی |باقی پیسیاں دی |باقی رقم دی )?یاد دہانی (?:بھیجو|گھلو|گھل ݙیو|کرو)',reminder);
add(P,NAME+' دے '+M+' (?:پیکٹ|عدد|ڈبے|بوتلیں) '+M+' '+CURRENCY+' (?:فی پیکٹ|فی عدد|فی ڈبہ|فی بوتل) (?:پاؤ|شامل کرو|ایڈ کرو)',stock);
add(P,'(?:اج|آج|اڄ) (?:(?:کنی|کنی|کتنی) (?:وکری|فروخت|سیل) (?:ہوئی(?: اے| ہے| ہئی)?|ہو گئی اے)|دی (?:وکری|فروخت|سیل) (?:دسو|ݙسو|بتاؤ))',report('sales'));
add(P,'(?:کس|کیں) دے پیسے باقی (?:نیں|ہن|ہنڑ|ہیں|اے)',report('dues'));
add(P,'(?:ایس|ایں|اس) (?:مہینے|ماہ) (?:میرا|میݙا) (?:سب توں )?(?:ودھیا|چنگا|بہترین) گاہک کون (?:اے|ہے)',report('best'));
// Punjabi transcription can be written by ASR in Devanagari or Gurmukhi.
// Accept known grammar in those scripts; leave entity names untouched for review.
const D=['pa','skr'];
add(D,NAME+' (?:नूं|नूँ|नू|नु|कूं|कूँ|कू|को) (?:नवां |नया )?(?:गाहक|गाक|ग्राहक|कस्टमर) (?:बनाओ|बनाव|बना दो|ऐड करो|एड करो|शामिल करो|रजिस्टर करो) (?:(?:ते |और )?(?:ओहदा |उन्दा |उंदा |उसका |उस दा |ओदा |ओह दा )?(?:फोन(?: नंबर| नम्बर)?|फ़ोन(?: नंबर| नम्बर)?|मोबाइल(?: नंबर)?|नंबर|नम्बर)(?: है| ऐ)? )'+PHONE,customer);
add(D,NAME+' (?:नूं|नू|नु|कूं|को) '+M+' '+CURRENCY+' (?:दा |का )?'+NAME+' (?:दा |का )?बिल (?:भेजो|भेज दो|बनाओ|घल्लो)',invoiceReverse);
add(D,NAME+' (?:नूं|नू|नु|कूं|को) '+NAME+' (?:दा|का) '+M+' '+CURRENCY+' (?:दा|का) बिल (?:भेजो|भेज दो|बनाओ|घल्लो)',invoice);
add(D,NAME+' (?:ने )?'+M+' '+CURRENCY+' (?:दे दित्ते(?: ने| हैं)?|दे दिते(?: ने| हैं)?|दे दिए(?: हैं)?|अदा कीते(?: ने)?|अदा किए)',payment);
add(D,NAME+' (?:दे बिल विच|के बिल में|नूं|नू|कूं|को) '+M+' (?:'+CURRENCY+'(?: दी| की)? )?(?:रिआयत|रियायत|छूट|डिस्काउंट) (?:दिओ|दियो|देओ|दो|करो)',discount);
add(D,NAME+' (?:नूं|नू|नु|कूं|को) (?:बकाया(?: रकम)? दी |बाकी पैसियां दी |बाकी रकम दी )?(?:याद दिहानी|याद दहानी|याद दिलानी|रिमाइंडर) (?:भेजो|घल्लो)',reminder);
add(D,NAME+' (?:दे|के) '+M+' (?:पैकेट|पेकट|पैकट|पैकिट) '+M+' '+CURRENCY+' (?:फी पैकेट|प्रति पैकेट|हर पैकेट) (?:पाओ|शामिल करो|ऐड करो)',stock);
add(D,'(?:अज|अज्ज|आज) (?:(?:किन्नी|किनी|कितनी|कन्नी) (?:विक्री|विकरी|बिक्री|फरोख्त|सेल) (?:होई(?: ऐ| है)?|हुई(?: है)?|हो गई(?: ऐ| है)?)|दी (?:विक्री|विकरी|बिक्री|सेल) (?:दसो|दस्सो|बताओ))',report('sales'));
add(D,'(?:किस|किसदे|किं) (?:दे )?पैसे बाकी (?:ने|हैं|हण|हन)',report('dues'));
add(D,'(?:इस|एस|ऐस) महीने (?:मेरा|मेंडा) (?:सब तों )?(?:चंगा|वधिया|बेहतरीन) (?:गाहक|ग्राहक) कौन (?:ऐ|है)',report('best'));
add(D,NAME+' (?:ਨੂੰ|ਨੂ) (?:ਨਵਾਂ )?(?:ਗਾਹਕ|ਕਸਟਮਰ) (?:ਬਣਾਓ|ਬਣਾ ਦਿਓ|ਐਡ ਕਰੋ|ਸ਼ਾਮਲ ਕਰੋ|ਰਜਿਸਟਰ ਕਰੋ) (?:(?:ਤੇ )?(?:ਉਹਦਾ |ਓਹਦਾ |ਉਸ ਦਾ )?(?:ਫੋਨ(?: ਨੰਬਰ)?|ਫ਼ੋਨ(?: ਨੰਬਰ)?|ਨੰਬਰ)(?: ਹੈ| ਐ)? )'+PHONE,customer);
add(D,NAME+' ਨੂੰ '+M+' '+CURRENCY+' (?:ਦਾ )?'+NAME+' (?:ਦਾ )?ਬਿੱਲ (?:ਭੇਜੋ|ਬਣਾਓ)',invoiceReverse);
add(D,NAME+' ਨੂੰ '+NAME+' ਦਾ '+M+' '+CURRENCY+' ਦਾ ਬਿੱਲ (?:ਭੇਜੋ|ਬਣਾਓ)',invoice);
add(D,NAME+' ਨੇ '+M+' '+CURRENCY+' (?:ਦੇ ਦਿੱਤੇ(?: ਨੇ)?|ਅਦਾ ਕੀਤੇ(?: ਨੇ)?)',payment);
add(D,NAME+' (?:ਦੇ ਬਿੱਲ ਵਿੱਚ|ਦੇ ਬਿੱਲ ਵਿਚ|ਨੂੰ) '+M+' (?:'+CURRENCY+'(?: ਦੀ)? )?(?:ਰਿਆਇਤ|ਛੋਟ|ਡਿਸਕਾਊਂਟ) (?:ਦਿਓ|ਕਰੋ)',discount);
add(D,NAME+' ਨੂੰ (?:ਬਕਾਇਆ ਰਕਮ ਦੀ |ਬਾਕੀ ਪੈਸਿਆਂ ਦੀ )?(?:ਯਾਦ ਦਿਵਾਉਣੀ|ਯਾਦ ਦਿਹਾਨੀ|ਰਿਮਾਈਂਡਰ) ਭੇਜੋ',reminder);
add(D,NAME+' ਦੇ '+M+' (?:ਪੈਕੇਟ|ਪੈਕਟ) '+M+' '+CURRENCY+' (?:ਪ੍ਰਤੀ ਪੈਕੇਟ|ਫੀ ਪੈਕੇਟ) (?:ਪਾਓ|ਸ਼ਾਮਲ ਕਰੋ)',stock);
add(D,'ਅੱਜ (?:(?:ਕਿੰਨੀ) (?:ਵਿਕਰੀ|ਸੇਲ) (?:ਹੋਈ(?: ਹੈ| ਏ)?)|ਦੀ (?:ਵਿਕਰੀ|ਸੇਲ) (?:ਦੱਸੋ|ਦਸੋ))',report('sales'));
add(D,'ਕਿਸ ਦੇ ਪੈਸੇ ਬਾਕੀ (?:ਨੇ|ਹਨ)',report('dues'));
add(D,'ਇਸ ਮਹੀਨੇ ਮੇਰਾ (?:ਸਭ ਤੋਂ )?(?:ਵਧੀਆ|ਚੰਗਾ) ਗਾਹਕ ਕੌਣ ਹੈ',report('best'));
// Pashto: explicit conventional phrases, including native numerals and mixed digits.
const PS=['ps'];
add(PS,NAME+' (?:د |یو |نوی )?(?:پېرودونکی|پیرودونکی|اخیستونکی|مشتري|مشتری|ګاهک) (?:اضافه کړه|اضافه کړئ|ثبت کړه|ثبت کړئ|جوړ کړه|جوړ کړئ|زیات کړه) (?:(?:د هغه |د ده |د هغه د )?(?:شمېره|شمیره|نمبر|فون نمبر|ټېلیفون شمېره)(?: ده| دی| دا ده)? )'+PHONE,customer);
add(PS,NAME+' ته د '+NAME+' '+M+' '+CURRENCY+' بل (?:ولېږه|ولېږئ|واستوه|واستوئ|جوړ کړه|جوړ کړئ)',invoice);
add(PS,NAME+' ته '+M+' '+CURRENCY+' د '+NAME+' بل (?:ولېږه|ولېږئ|واستوه|واستوئ|جوړ کړه|جوړ کړئ)',invoiceReverse);
add(PS,NAME+' '+M+' '+CURRENCY+' (?:ورکړې|راکړې|ورکړي|تادیه کړې|تادیه کړي|ادا کړې)',payment);
add(PS,'(?:د )?'+NAME+' (?:بل ته|ته|په بل کې) '+M+' (?:'+CURRENCY+' )?تخفیف (?:ورکړه|ورکړئ|کړه|کړئ)',discount);
add(PS,NAME+' ته (?:د پور|د پاتې پور|د پاتې پیسو) یادونه (?:ولېږه|ولېږئ|واستوه|واستوئ|وکړه|وکړئ)',reminder);
add(PS,M+' '+NAME+' (?:پاکټونه|پاکټ|عدد) هر یو '+M+' '+CURRENCY+' (?:اضافه کړه|اضافه کړئ|زیات کړه|زیات کړئ)',m=>({type:'stock.update',name:m[2],quantity:parseNumber(m[1]),price:parseNumber(m[3])}));
add(PS,'نن (?:(?:څومره|څه قدر) (?:خرڅلاو|پلور) (?:وشو|شوی دی|شوی|وکړو)|(?:خرڅلاو|پلور) (?:ووایه|وښیه|وښایئ))',report('sales'));
add(PS,'(?:څوک پوروړی دی|د چا پیسې پاتې دي|څوک پور لري)',report('dues'));
add(PS,'(?:دا|په دې) میاشت(?: کې)? زما (?:غوره|تر ټولو ښه|ښه) (?:پېرودونکی|پیرودونکی|مشتري) څوک دی',report('best'));
// Sindhi
const SD=['sd'];
add(SD,NAME+' (?:کي )?(?:نئون )?(?:گراهڪ|گراهک|ڪسٽمر) (?:شامل ڪريو|شامل ڪر|ٺاهيو|رجسٽر ڪريو|ايڊ ڪريو) (?:(?:ان جو |هن جو )?(?:فون(?: نمبر)?|موبائل(?: نمبر)?|نمبر)(?: آھي| آهي)? )'+PHONE,customer);
add(SD,NAME+' کي '+NAME+' (?:جو|جي) '+M+' (?:'+CURRENCY+' )?(?:(?:جو|جي) )?بل (?:موڪليو|موڪل|ٺاهيو)',invoice);
add(SD,NAME+' کي '+M+' '+CURRENCY+' (?:جو|جي) '+NAME+' (?:جو|جي) بل (?:موڪليو|موڪل|ٺاهيو)',invoiceReverse);
add(SD,NAME+' '+M+' '+CURRENCY+' (?:ادا ڪيا|ادا ڪيا آهن|ڏنا|ڏنا آهن)',payment);
add(SD,NAME+' (?:جي بل ۾|کي) '+M+' (?:'+CURRENCY+'(?: جي)? )?(?:رعايت) (?:ڏيو|ڪريو)',discount);
add(SD,NAME+' کي (?:رهيل رقم |باقي رقم )?(?:ياد ڏياريو|ياد ڏيارڻ موڪليو)',reminder);
add(SD,NAME+' جا '+M+' (?:پيڪٽ|پيڪيٽ|عدد) '+M+' '+CURRENCY+' (?:في پيڪٽ|في عدد) شامل ڪريو',stock);
add(SD,'اڄ (?:(?:ڪيترو|ڪيتري) (?:وڪرو|سيل) (?:ٿيو|ٿي آهي)|جو (?:وڪرو|سيل) (?:ٻڌايو|ڏيکاريو))',report('sales'));
add(SD,'(?:ڪنهن تي رقم رهيل آهي|ڪنهن جا پئسا باقي آهن|ڪنهن وٽ رقم رهيل آهي)',report('dues'));
add(SD,'هن مهيني منهنجو (?:بهترين|سٺو) گراهڪ ڪير آهي',report('best'));
// Conjunctions are language-specific; a full phrase match is mandatory.
export const regionalSeparators={pa:/\s+(?:تے|اور|ते|और|ਤੇ|ਅਤੇ)\s+/u,skr:/\s+(?:تے|اور|ते|और|تے|اتھے)\s+/u,ps:/\s+او\s+/u,sd:/\s+۽\s+/u};
export function regionalAction(text,language){
 for(const [pattern,build] of patterns[language]||[]){
  const m=text.match(pattern);if(m){const a=build(m);if(a)return a;}
 }
 return null;
}
