import request from 'supertest';
import {createApp} from '../src/server.js';
export async function setup(options = {}) { const instance = await createApp({demo: true, ...options}); return {...instance, http: request(instance.app)}; }
export async function login(http, phone, role = 'owner', extra = {}) {
  const o = await http.post('/api/auth/request').send({phone}); if (o.status !== 200) throw Error(JSON.stringify(o.body));
  const v = await http.post('/api/auth/verify').send({phone, code: o.body.demoCode, role, ...extra}); if (v.status !== 200) throw Error(JSON.stringify(v.body)); return v.body;
}
export const headers = t => ({Authorization: 'Bearer ' + t.access});
const drain = async bus => { for (let i = 0; i < 4; i++) { await bus.queue; await new Promise(r => setImmediate(r)); } };
export async function command(instance, t, text, confirm = true, language = 'ur') {
  const {http, bus} = instance, r = await http.post('/api/commands/text').set(headers(t)).send({text, language}); if (r.status !== 202) throw Error(JSON.stringify(r.body)); await drain(bus);
  const read = async () => (await http.get('/api/commands/' + r.body.id).set(headers(t))).body; let c = await read();
  if (confirm && c.status === 'ready') { const z = await http.post('/api/commands/' + c.id + '/decision').set(headers(t)).send({decision: 'confirm'}); if (z.status !== 202) throw Error(JSON.stringify(z.body)); await drain(bus); c = await read(); } return c;
}
/** Run strict actions through the review-and-confirm path. */
export async function act(instance, t, actions) {
  const {http, bus} = instance, r = await http.post('/api/commands/manual').set(headers(t)).send({language: 'ur', actions}); if (r.status !== 201) return {status: 'rejected', http: r.status, error: r.body.error}; if (r.body.status !== 'ready') return r.body;
  const z = await http.post('/api/commands/' + r.body.id + '/decision').set(headers(t)).send({decision: 'confirm'}); await drain(bus); return {...r.body, http: z.status, status: z.body.status || 'failed', error: z.body.error, detail: z.body.detail, outputs: z.body.outputs};
}
export const get = async (instance, t, path) => { const r = await instance.http.get('/api' + path).set(headers(t)); if (r.status !== 200) throw Error(path + ' ' + r.status + ' ' + JSON.stringify(r.body)); return r.body; };
