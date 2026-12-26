import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {interpretRules} from '../../src/ai.js';
import {actionsSchema} from '../../src/catalogue.js';
import {cases, languages, matches} from './cases.js';
const summary = {};
for (const lang of languages) test(lang + ': labelled text commands', () => {
  const list = cases.filter(c => c.lang === lang), unique = new Set(list.map(c => c.text)); assert.equal(unique.size, list.length, 'no duplicate cases'); assert.ok(list.length >= 100, String(list.length)); const bad = [];
  for (const c of list) { const r = interpretRules(c.text, lang); if (!matches(c.expected, r)) bad.push(c.text + '\n    expected ' + JSON.stringify(c.expected) + '\n    received ' + JSON.stringify(r)); else if (c.expected) actionsSchema.parse(r.actions); }
  summary[lang] = {cases: list.length, passed: list.length - bad.length}; assert.equal(bad.length, 0, bad.length + ' of ' + list.length + '\n' + bad.slice(0, 200).join('\n'));
});
test('summary', () => { const total = Object.values(summary).reduce((n, s) => n + s.cases, 0); assert.ok(total >= 500); if (process.env.EVIDENCE) writeFileSync(process.env.EVIDENCE, JSON.stringify({kind: 'automated text cases (no audio, no live model)', total, languages: summary, at: new Date().toISOString()}, null, 1)); });
