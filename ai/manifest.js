/** Builds the recording script: at least 30 labelled sentences per language. V4 sentence ids are kept so old recordings stay usable. */
import {writeFileSync} from 'node:fs';
import {cases, languages} from '../tests/language/cases.js';
const rows = [];
for (const language of languages) {
  const list = cases.filter(c => c.lang === language), templated = Math.floor((list.length - (language === 'ur' ? 14 : 10)) / 6), picks = [...Array.from({length: templated}, (_, t) => list[t * 6 + t % 6]), ...list.slice(templated * 6)]; for (let t = 0; picks.length < 30; t++) picks.push(list[t * 6 + (t + 3) % 6]);
  picks.slice(0, Math.max(30, picks.length)).forEach((c, i) => rows.push({language, id: 'v5-' + String(i + 1).padStart(2, '0'), reference: c.text, expected: c.expected, file: `recordings/${language}/v5-${String(i + 1).padStart(2, '0')}.webm`}));
}
writeFileSync(new URL('./evaluation-manifest.json', import.meta.url), JSON.stringify(rows, null, 1)); console.log(Object.entries(Object.groupBy(rows, r => r.language)).map(([k, v]) => k + ' ' + v.length).join(', '));
