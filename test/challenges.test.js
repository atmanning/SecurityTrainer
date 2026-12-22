import test from 'node:test';
import assert from 'node:assert/strict';
import { challenges, build, gradeTask, followUp } from '../src/challenges/index.js';

const solve = (task, s) => {
  if (task.type === 'classify') return Object.fromEntries(Object.entries(s.key).map(([id, f]) => [id, Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value]))]));
  if (task.type === 'select') return s.bad;
  if (task.type === 'matrix') return s.key;
  if (task.type === 'fields') return Object.fromEntries(Object.entries(s.want).map(([k, v]) => [k, String(v)]));
  if (task.type === 'config') return Object.fromEntries(Object.entries(s.want).map(([k, v]) => [k, v.w]));
  if (task.type === 'rules') return s.solution;
  if (task.type === 'rank') return [...s.list].sort((a, b) => { const v = (f) => f.cvss + (f.exploited ? 3 : 0) + (f.where === 'Internet' ? 2 : f.where === 'Isolated' ? -3 : 0) + (f.critical ? 1 : 0); return v(b) - v(a); }).map((x) => x.id);
};
const junk = [null, undefined, '', 5, [], {}, { c1: 'x' }, ['zzz'], [null], { s1: null }, 'constructor'];

for (const c of challenges) {
  test(`${c.module}. ${c.title}`, () => {
    const seen = new Set();
    for (let level = 1; level <= 3; level++) {
      for (let seed = 1; seed <= 400; seed++) {
        const { view, secret } = build(c.module, level, seed * 7919);
        const at = `module ${c.module} level ${level} seed ${seed}`;
        seen.add(JSON.stringify(view));
        assert.deepEqual(build(c.module, level, seed * 7919).view, view, `${at} repeats`);
        assert.ok(!/undefined|NaN|\[object/.test(JSON.stringify(view)), `${at} text`);
        assert.ok(!('secret' in view));
        for (const f of view.task.fields || []) if (f.options) assert.equal(new Set(f.options).size, f.options.length, `${at} duplicate options`);
        const best = solve(view.task, secret);
        // Everything needed for a perfect answer must be offered on the page.
        if (view.task.type === 'fields') for (const f of view.task.fields) if (f.options) assert.ok(f.options.includes(best[f.id]), `${at} ${f.id} answer offered`);
        const g = gradeTask(c.module, secret, best);
        assert.equal(Math.round(g.score * 1000), 1000, `${at} perfect: ${JSON.stringify(g.notes)}`);
        if (view.task.type === 'rules') assert.ok(best.length <= view.task.max, `${at} rule limit`);
        for (const j of junk) { const r = gradeTask(c.module, secret, j); assert.ok(r.score >= 0 && r.score <= 1, `${at} junk`); followUp(c.module, secret, j, seed); }
        for (const q of followUp(c.module, secret, best, seed)) {
          assert.ok(q.options.includes(q.correct), `${at} follow-up has its answer`);
          assert.equal(new Set(q.options).size, q.options.length, `${at} follow-up options differ`);
          assert.ok(q.options.length >= 2 && q.why && !/undefined|NaN/.test(JSON.stringify(q)), `${at} follow-up text ${JSON.stringify(q)}`);
        }
      }
    }
    assert.ok(seen.size > 900, `only ${seen.size} different cases out of 1200`);
  });
}
test('doing nothing earns nothing on most cases', () => {
  for (const c of challenges) {
    let sum = 0;
    for (let i = 1; i <= 200; i++) { const { secret } = build(c.module, 2, i * 31); sum += gradeTask(c.module, secret, null).score; }
    assert.ok(sum / 200 < 0.35, `module ${c.module}: ${sum / 200}`);
  }
});
