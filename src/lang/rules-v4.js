// Deterministic full-phrase parsing. Uncertain or incomplete phrases are not executed.
import {normalizeDigits,cleanNumberText,parseNumber,parsePhone,N} from './numbers.js';
import {regionalAction,regionalSeparators} from './rules-v4-regional.js';
export {normalizeDigits,parseNumber,parsePhone} from './numbers.js';
const clean=s=>cleanNumberText(s).replace(/[؟?!۔،,।]/g,' ').replace(/\s+/g,' ').trim();
const r=s=>new RegExp('^'+s+'$','i');
function urAction(t){
 let m;
 if((m=t.match(/^(.*?)\s+کو\s+(?:نیا\s+)?(?:گاہک|گاک|کسٹمر)\s+(?:بنائیں|بناؤ|بنا دو|شامل کریں|ایڈ (?:کریں|کرو|کر دو))\s+(?:(?:اس کا )?فون(?: نمبر)?|(?:اس کا )?نمبر)\s*(?:ہے\s*)?(.+)$/u))){
  let phone=parsePhone(m[2]);return phone?{type:'customer.add',name:m[1].trim(),phone}:null;}
 if((m=t.match(r('(.+?) (?:کو|کا) ('+N+') روپے (?:کا )?(.+?) (?:کا )?بل (?:بھیجیں|بھیجو|بھیج دو|بنائیں|بنا دو|بناؤ)')))){
  const price=parseNumber(m[2]);const item=m[3].replace(/ کا$/,'').trim();if(!['کا','کی','کے','بل',''].includes(item))return {type:'invoice.create',customer:m[1],items:[{name:item,quantity:1,price}]};}
 if((m=t.match(r('(.+?) کو (.+?) کا ('+N+') (?:روپے )?کا بل (?:بھیجیں|بھیجو|بھیج دو|بنائیں|بنا دو|بناؤ)'))))return {type:'invoice.create',customer:m[1],items:[{name:m[2],quantity:1,price:parseNumber(m[3])}]};
 if((m=t.match(r('(.+?) نے ('+N+') روپے (?:ادا (?:کر دیے ہیں|کر دیے|کردیے|کیے|کر دئیے)|دے دیے(?: ہیں)?|دے دئیے|دیے|دے دیئے)'))))return {type:'payment.record',customer:m[1],amount:parseNumber(m[2])};
 if((m=t.match(r('(.+?) (?:کے بل میں|کو) ('+N+') (?:روپے(?: کی)? )?رعایت (?:دیں|دو|دے دیں)'))))return {type:'invoice.discount',customer:m[1],amount:parseNumber(m[2])};
 if((m=t.match(/^(.+?) کو (?:بقایا رقم کی )?یاد دہانی (?:بھیجیں|بھیجو|بھیج دو)$/u)))return {type:'reminder.send',customer:m[1]};
 if((m=t.match(r('(.+?) کے ('+N+') (پیکٹ|عدد|ڈبے|بوتلیں) ('+N+') روپے فی (?:پیکٹ|عدد|ڈبہ|بوتل) (?:شامل کریں|ایڈ کریں|شامل کرو)'))))return {type:'stock.update',name:m[1],quantity:parseNumber(m[2]),price:parseNumber(m[4])};
 if(/^(?:آج کتنی فروخت ہوئی(?: ہے)?|آج کی فروخت (?:بتائیں|بتاؤ)|آج کتنی سیل ہوئی(?: ہے)?)$/u.test(t))return {type:'report.sales'};
 if(/^(?:کس کے پیسے باقی ہیں|بقایا رقم بتائیں|کس کی رقم باقی ہے)$/u.test(t))return {type:'report.dues'};
 if(/^(?:اس ماہ میرا بہترین گاہک کون ہے|اس مہینے میرا بہترین گاہک کون ہے)$/u.test(t))return {type:'report.best'};
 return null;
}
export function parseKnown(text,language='ur'){
 const t=clean(text);
 if(!t||t.length>1000)return null;
 const parse=t=>regionalAction(t,language)||urAction(t);
 // An explicit last-price correction is only safe if the original clause
 // identifies a single amount-bearing action; never change a phone or quantity.
 const correction=t.match(r('(.+?) (?:نہیں|نئیں|نہ|نه|نہیں جی|नहीं|नईं|ਨਹੀਂ) ('+N+') (?:روپے |روپۍ |روپيا |रुपये |ਰੁਪਏ )?(?:کر دیں|کر دو|کر دیو|کر ݙیو|کړه|کړئ|یې کړه|ڪريو|कर दो|कर दिओ|ਕਰ ਦਿਓ)'));
 if(correction){
  const whole=parse(correction[1]),value=parseNumber(correction[2]);
  if(!whole||value===null||value<=0)return null;
  if(whole.type==='invoice.create'&&whole.items.length===1&&whole.items[0].quantity===1)return [{...whole,items:[{...whole.items[0],price:value}]}];
  if(['payment.record','invoice.discount'].includes(whole.type))return [{...whole,amount:value}];
  return null;
 }
 // Split conjunctions first. A single customer registration may legitimately
 // contain a connector before its phone label, but cannot swallow another action.
 const separator=regionalSeparators[language]||/\s+اور\s+/u;
 const parts=t.split(separator);
 if(parts.length>1){
  if(parts.length>5)return null;
  const actions=parts.map(parse);
  if(actions.every(Boolean))return actions;
  const whole=parse(t);
  return whole?.type==='customer.add'&&!separator.test(whole.name)?[whole]:null;
 }
 const a=parse(t);return a?[a]:null;
}
