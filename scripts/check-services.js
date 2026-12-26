import {all, print} from './services.js';
console.log('\n  Awaaz Business V5 - service check\n'); const rows = await all(); print(rows);
const failed = rows.filter(([, r]) => !r.ok); console.log(failed.length ? '\n  ' + failed.length + ' item(s) need attention. Without AWS services, typed commands and forms still work; voice does not.\n' : '\n  Everything is working.\n');
await new Promise(r => setTimeout(r, 400)); process.exit(rows.some(([, r, need]) => need && !r.ok) ? 1 : 0);
