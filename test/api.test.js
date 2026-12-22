// Runs against a real database: DATABASE_URL must point to an EMPTY test database.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

const skip = !process.env.TEST_DATABASE_URL && 'set TEST_DATABASE_URL to run';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://unused';
process.env.TEACHER_SETUP_CODE = 'setup-code-for-tests';
process.env.PORT = '3999';
const base = 'http://127.0.0.1:3999/api';
function person() {
  let cookie = '';
  return async (path, body, method, extra = {}) => {
    const r = await fetch(base + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'X-Trainer': '1', cookie, 'Content-Type': 'application/json', ...extra }, body: body ? JSON.stringify(body) : undefined });
    const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0];
    const t = await r.text();
    let data; try { data = JSON.parse(t); } catch { data = t; }
    return { status: r.status, data };
  };
}
let db;
if (!skip) { await import('../src/server.js'); db = await import('../src/db.js'); await new Promise((r) => setTimeout(r, 300)); }
after(() => setTimeout(() => process.exit(), 100).unref());

test('class, practice, checkpoint and privacy', { skip }, async () => {
  const t = person(), s = person(), x = person(), t2 = person();
  const pw = 'correct horse 9';
  assert.equal((await t('/teacher-signup', { name: 'T', username: 'teach', password: pw, setupCode: 'wrong' })).status, 403);
  assert.equal((await t('/teacher-signup', { name: 'T', username: 'teach', password: pw, setupCode: 'setup-code-for-tests' })).status, 200);
  await t2('/teacher-signup', { name: 'T2', username: 'teach2', password: pw, setupCode: 'setup-code-for-tests' });
  const classId = (await t('/teacher/classes', { name: 'Class A' })).data.id;
  const { joinCode } = (await t(`/teacher/classes/${classId}`)).data;
  assert.equal((await s('/signup', { name: '=cmd()', username: 'sam', password: pw, classCode: 'NOPE' })).status, 400);
  assert.equal((await s('/signup', { name: '=cmd()', username: 'sam', password: pw, classCode: joinCode.toLowerCase() })).status, 200);
  assert.equal((await x('/signup', { name: 'Xi', username: 'xiu', password: pw, classCode: joinCode })).status, 200);
  assert.equal((await person()('/signup', { name: 'Dup', username: 'SAM', password: pw, classCode: joinCode })).status, 409);

  // Roles and forged requests.
  assert.equal((await s('/teacher/classes')).status, 403);
  assert.equal((await person()('/student/home')).status, 401);
  assert.equal((await t2(`/teacher/classes/${classId}`)).status, 404);
  assert.equal((await fetch(`${base}/login`, { method: 'POST' })).status, 403);

  // One open case per module, and levels are earned.
  const a = (await s('/student/attempts', { module: 9, level: 1 })).data.id;
  assert.equal((await s('/student/attempts', { module: 9, level: 1 })).data.id, a);
  assert.equal((await s('/student/attempts', { module: 8, level: 3 })).status, 403);
  const first = (await s(`/student/attempts/${a}`)).data;
  assert.equal(first.stage, 'task');
  assert.ok(!/secret|solution|"want"/.test(JSON.stringify(first)));
  assert.equal((await x(`/student/attempts/${a}`)).status, 404);

  // Solve it with the answer from the database.
  const { solution } = (await db.one('SELECT secret FROM attempts WHERE id=$1', [a])).secret;
  await s(`/student/attempts/${a}/away`, {});
  let r = (await s(`/student/attempts/${a}/submit`, { answer: solution })).data;
  assert.equal(r.stage, 'ready');
  assert.ok(!('question' in r));
  r = (await s(`/student/attempts/${a}/ready`, {})).data;
  assert.equal(r.stage, 'question');
  assert.ok(!('correct' in r.question) && !('why' in r.question));
  const qs = (await db.one('SELECT followups FROM attempts WHERE id=$1', [a])).followups;
  r = (await s(`/student/attempts/${a}/followup`, { choice: qs[0].correct })).data;
  assert.equal(r.stage, 'done');
  assert.equal(r.score, 100);
  await s(`/student/attempts/${a}/submit`, { answer: [] });
  assert.equal((await s(`/student/attempts/${a}`)).data.score, 100, 'a finished case can\'t change');
  let home = (await s('/student/home')).data;
  assert.equal(home.modules[8].mark, 33, 'one perfect case is worth a third');
  assert.equal(home.modules[8].unlocked, 2);

  // Late work: no answer scores zero, and an unanswered question costs its 25 points.
  const b = (await s('/student/attempts', { module: 15, level: 1 })).data.id;
  await db.query("UPDATE attempts SET deadline=now() - interval '1 minute' WHERE id=$1", [b]);
  r = (await s(`/student/attempts/${b}/submit`, { answer: {} })).data;
  assert.deepEqual([r.stage, r.score], ['done', 0]);
  const c = (await s('/student/attempts', { module: 15, level: 1 })).data.id;
  const w = (await db.one('SELECT secret FROM attempts WHERE id=$1', [c])).secret.want;
  await s(`/student/attempts/${c}/submit`, { answer: w });
  await s(`/student/attempts/${c}/ready`, {});
  await db.query("UPDATE attempts SET step_ends=now() - interval '1 minute' WHERE id=$1", [c]);
  r = (await s(`/student/attempts/${c}`)).data;
  assert.deepEqual([r.stage, r.score], ['done', 75]);

  // Checkpoint: code, one try, sealed answers, network lock, extra time.
  const { id: sid } = (await t(`/teacher/classes/${classId}`)).data.rows.find((q) => q.username === 'sam');
  await t(`/teacher/students/${sid}`, { timeMult: 2 });
  const p = (await t(`/teacher/classes/${classId}/checkpoints`, { title: 'CP1', modules: [9, 15], level: 1, minutes: 5, lockNetwork: true }, 'POST', { 'cf-connecting-ip': '192.0.2.7' })).data;
  assert.equal((await s('/student/attempts', { module: 9, checkpointId: p.id })).status, 400, 'must join first');
  assert.equal((await s('/student/checkpoint', { code: 'BADBAD' })).status, 400);
  assert.equal((await s('/student/checkpoint', { code: p.code }, 'POST', { 'cf-connecting-ip': '198.51.100.1' })).status, 403);
  const inRoom = { 'cf-connecting-ip': '192.0.2.7' };
  assert.equal((await s('/student/checkpoint', { code: p.code.toLowerCase() }, 'POST', inRoom)).status, 200);
  home = (await s('/student/home')).data;
  assert.ok(home.checkpoints[0].seconds > 590, 'double time');
  const k = (await s('/student/attempts', { module: 9, checkpointId: p.id }, 'POST', inRoom)).data.id;
  assert.equal((await s('/student/attempts', { module: 3, checkpointId: p.id }, 'POST', inRoom)).status, 400);
  await s(`/student/attempts/${k}/submit`, { answer: [] });
  await s(`/student/attempts/${k}/ready`, {});
  r = (await s(`/student/attempts/${k}/followup`, { choice: 'It denies everything' })).data;
  assert.equal(r.sealed, true);
  assert.ok(!('notes' in r));
  assert.equal(r.score, 25);
  assert.equal((await s('/student/attempts', { module: 9, checkpointId: p.id }, 'POST', inRoom)).data.id, k, 'one try only');
  assert.equal((await t2(`/teacher/checkpoints/${p.id}/close`, {})).status, 404);
  await t(`/teacher/checkpoints/${p.id}/close`, {});
  assert.ok((await s(`/student/attempts/${k}`)).data.notes.length);

  // Teacher view.
  const roster = (await t(`/teacher/classes/${classId}`)).data;
  assert.equal(roster.rows.find((q) => q.username === 'sam').checks[p.id], 13, '25 and a missing case average 12.5');
  const seen = (await t(`/teacher/attempts/${a}`)).data;
  assert.equal(seen.away, 1);
  assert.ok(seen.talk.length >= 1);
  assert.ok(!seen.talk.some((q) => q.q === qs[0].q));
  assert.equal((await t2(`/teacher/attempts/${a}`)).status, 404);
  const csv = (await t(`/teacher/classes/${classId}/grades.csv`)).data;
  assert.ok(csv.includes("'=cmd(),sam"), csv);
  const reset = (await t(`/teacher/students/${sid}`, { resetPassword: true })).data.password;
  assert.equal((await s('/student/home')).status, 401, 'reset signs the student out');
  assert.equal((await s('/login', { username: 'sam', password: reset })).status, 200);
  assert.equal((await s('/password', { current: reset, next: 'another long one' })).status, 200);
  for (let i = 0; i < 10; i++) await x('/login', { username: 'xiu', password: 'bad' });
  assert.equal((await x('/login', { username: 'xiu', password: pw })).status, 429);
  assert.equal((await t(`/teacher/students/${sid}`, null, 'DELETE')).status, 200);
  assert.equal((await db.one('SELECT count(*) AS n FROM attempts WHERE user_id=$1', [sid])).n, 0);
});
test('every module runs from start to finish through the site', { skip }, async () => {
  const t = person(), s = person();
  await t('/teacher-signup', { name: 'T3', username: 'teach3', password: 'correct horse 9', setupCode: 'setup-code-for-tests' });
  const cid = (await t('/teacher/classes', { name: 'B' })).data.id;
  await s('/signup', { name: 'Al', username: 'alan', password: 'correct horse 9', classCode: (await t(`/teacher/classes/${cid}`)).data.joinCode });
  for (let m = 1; m <= 15; m++) {
    const { id } = (await s('/student/attempts', { module: m, level: 1 })).data;
    await s(`/student/attempts/${id}/submit`, { answer: null });
    const q = (await s(`/student/attempts/${id}/ready`, {})).data.question;
    const r = (await s(`/student/attempts/${id}/followup`, { choice: q.options[0] })).data;
    assert.equal(r.stage, 'done', `module ${m}`);
    assert.equal((await t(`/teacher/attempts/${id}`)).status, 200, `module ${m} replay`);
  }
});
