/** OTP / reminder delivery. The console channel is refused in production. */
export class ConsoleOTP { async send(phone, code) { console.log(JSON.stringify({event: 'dev_otp', phone: '•••••••' + phone.slice(-4), code})); } }
/** Generic HTTPS gateway: POST {to, message} with a bearer key. Requires a contracted provider. */
export class HttpSMS {
  constructor(url, key) { if (!url?.startsWith('https://') || !key) throw Error('SMS_NOT_CONFIGURED'); this.url = url; this.key = key; }
  async message(phone, text) { const r = await fetch(this.url, {method: 'POST', headers: {'content-type': 'application/json', authorization: 'Bearer ' + this.key}, body: JSON.stringify({to: '+92' + phone.slice(1), message: text}), signal: AbortSignal.timeout(10000)}).catch(() => null); if (!r?.ok) throw Error('SMS_FAILED'); }
  async send(phone, code) { await this.message(phone, 'Awaaz Business code: ' + code + '. Valid for 5 minutes. Do not share it.'); }
}
export function otpDelivery(env = process.env) {
  if (env.OTP_PROVIDER === 'http') return new HttpSMS(env.SMS_API_URL, env.SMS_API_KEY);
  if (env.NODE_ENV === 'production') return {send: async () => { throw Error('SMS_NOT_CONFIGURED'); }};
  return new ConsoleOTP();
}
