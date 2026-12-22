import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { migrate, one, pool, query } from './db.js';
import { checkPassword, clearTries, endSession, hashPassword, loadUser, makeCode, need, sameText, startSession, tooMany } from './auth.js';
import { build, catalog, followUp, getChallenge, gradeTask } from './challenges/index.js';
import { average, classMarks, practiceMark, sweep } from './marks.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const app = express();
const FOLLOW_SECONDS = 60;
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
  });
  if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.get('/healthz', async (req, res) => { await query('SELECT 1'); res.send('ok'); });
app.use('/fonts/barlow', express.static(path.join(root, 'node_modules/@fontsource/barlow/files'), { maxAge: '30d' }));
app.use('/fonts/condensed', express.static(path.join(root, 'node_modules/@fontsource/barlow-semi-condensed/files'), { maxAge: '30d' }));
app.use(express.static(path.join(root, 'public')));

const api = express.Router();
app.use('/api', api);
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // Browsers do not let other sites add this header, so forged requests stop here.
  if (req.method !== 'GET' && req.get('X-Trainer') !== '1') return res.status(403).json({ error: 'Request blocked.' });
  next();
});
api.use(express.json({ limit: '50kb' }), loadUser);

class Oops extends Error { constructor(status, message) { super(message); this.status = status; } }
const stop = (status, message) => { throw new Oops(status, message); };
const text = (v, max = 80) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const id = (v) => (/^\d{1,15}$/.test(String(v)) ? Number(v) : stop(404, 'Not found.'));
const level = (v) => ([1, 2, 3].includes(Number(v)) ? Number(v) : 1);
// Cloudflare, in front of Render, sets the first header. The fallback covers other hosts.
const network = (req) => { const ip = String(req.get('cf-connecting-ip') || req.ip || '').replace('::ffff:', ''); return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; };

// ---------- Accounts ----------
function newAccount(body) {
  const a = { name: text(body?.name), username: text(body?.username, 40).toLowerCase(), password: typeof body?.password === 'string' ? body.password : '' };
  if (!a.name) stop(400, 'Enter your name.');
  if (!/^[a-z0-9._-]{3,40}$/.test(a.username)) stop(400, 'Choose a username of 3 to 40 letters, numbers, dots or dashes.');
  if (a.password.length < 10 || a.password.length > 200) stop(400, 'Choose a password of at least 10 characters.');
  return a;
}
async function addUser(res, role, a, classId) {
  const u = await one('INSERT INTO users (role, username, name, password, class_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (username) DO NOTHING RETURNING id', [role, a.username, a.name, await hashPassword(a.password), classId]);
  if (!u) stop(409, 'That username is taken. Choose another.');
  await startSession(res, u.id);
  return u;
}
api.post('/signup', async (req, res) => {
  if (tooMany(`join:${network(req)}`, 80)) stop(429, 'Too many tries. Wait 15 minutes.');
  const a = newAccount(req.body);
  const c = await one('SELECT id FROM classes WHERE join_code=$1 AND open', [text(req.body.classCode, 20).toUpperCase()]);
  if (!c) stop(400, 'No open class has that code. Check it with your teacher.');
  await addUser(res, 'student', a, c.id);
  res.json({ ok: true });
});
api.post('/teacher-signup', async (req, res) => {
  if (tooMany(`setup:${network(req)}`, 10)) stop(429, 'Too many tries. Wait 15 minutes.');
  const a = newAccount(req.body);
  if (!process.env.TEACHER_SETUP_CODE || !sameText(text(req.body.setupCode, 200), process.env.TEACHER_SETUP_CODE)) stop(403, 'That setup code is not right. It is the TEACHER_SETUP_CODE value in Render.');
  await addUser(res, 'teacher', a, null);
  res.json({ ok: true });
});
api.post('/login', async (req, res) => {
  const username = text(req.body?.username, 40).toLowerCase();
  if (tooMany(`user:${username}`, 10) || tooMany(`ip:${network(req)}`, 200)) stop(429, 'Too many tries. Wait 15 minutes, or ask your teacher to reset your password.');
  const u = await one('SELECT id, password FROM users WHERE username=$1', [username]);
  if (!(await checkPassword(String(req.body?.password ?? '').slice(0, 200), u?.password))) stop(401, 'The username or password is not right.');
  clearTries(`user:${username}`);
  await startSession(res, u.id);
  res.json({ ok: true });
});
api.post('/logout', async (req, res) => { await endSession(req, res); res.json({ ok: true }); });
api.get('/me', (req, res) => res.json({ user: req.user ? { name: req.user.name, role: req.user.role } : null }));
api.post('/password', async (req, res) => {
  if (!req.user) stop(401, 'Sign in to continue.');
  if (tooMany(`pw:${req.user.id}`, 10)) stop(429, 'Too many tries. Wait 15 minutes.');
  const u = await one('SELECT password FROM users WHERE id=$1', [req.user.id]);
  if (!(await checkPassword(String(req.body?.current ?? '').slice(0, 200), u.password))) stop(400, 'The current password is not right.');
  const next = String(req.body?.next ?? '');
  if (next.length < 10 || next.length > 200) stop(400, 'Choose a password of at least 10 characters.');
  await query('UPDATE users SET password=$2 WHERE id=$1', [req.user.id, await hashPassword(next)]);
  await query('DELETE FROM sessions WHERE user_id=$1', [req.user.id]);
  await startSession(res, req.user.id);
  res.json({ ok: true });
});

// ---------- Students ----------
const student = express.Router();
api.use('/student', need('student'), student);
const checkpointEnd = `least(coalesce(c.closed_at, 'infinity'), c.starts_at + c.minutes * u.time_mult * interval '1 minute')`;

student.get('/home', async (req, res) => {
  await sweep();
  const tries = await query('SELECT id, module, level, score, finished_at FROM attempts WHERE user_id=$1 AND checkpoint_id IS NULL ORDER BY started_at, id', [req.user.id]);
  const modules = catalog.map((c) => {
    const t = tries.filter((x) => x.module === c.module);
    const done = t.filter((x) => x.finished_at);
    return { ...c, mark: done.length ? practiceMark(done.map((x) => x.score)) : null, recent: done.slice(-3).map((x) => x.score), tries: done.length, open: t.find((x) => !x.finished_at)?.id ?? null, unlocked: Math.min(3, 1 + done.reduce((m, x) => (x.score >= 80 ? Math.max(m, x.level) : m), 0)) };
  });
  const checkpoints = await query(`SELECT c.id, c.title, c.modules, extract(epoch FROM ${checkpointEnd} - now())::int AS seconds,
      (SELECT coalesce(json_agg(json_build_object('id', a.id, 'module', a.module, 'score', a.score, 'done', a.finished_at IS NOT NULL)), '[]') FROM attempts a WHERE a.checkpoint_id=c.id AND a.user_id=u.id) AS tries
    FROM checkpoint_joins j JOIN checkpoints c ON c.id=j.checkpoint_id JOIN users u ON u.id=j.user_id WHERE u.id=$1 ORDER BY c.starts_at DESC`, [req.user.id]);
  const klass = await one('SELECT name FROM classes WHERE id=$1', [req.user.class_id]);
  res.json({ name: req.user.name, className: klass?.name, modules, checkpoints });
});

student.post('/checkpoint', async (req, res) => {
  if (tooMany(`cp:${req.user.id}`, 12)) stop(429, 'Too many tries. Ask your teacher for the code.');
  const c = await one(`SELECT c.id, c.network FROM checkpoints c, users u WHERE u.id=$1 AND c.class_id=u.class_id AND c.code=$2 AND ${checkpointEnd} > now()`, [req.user.id, text(req.body?.code, 12).toUpperCase()]);
  if (!c) stop(400, 'No checkpoint is open with that code.');
  if (c.network && c.network !== network(req)) stop(403, 'This checkpoint opens only on the classroom network. Turn off any VPN or phone data and try again.');
  await query('INSERT INTO checkpoint_joins VALUES ($1,$2) ON CONFLICT DO NOTHING', [c.id, req.user.id]);
  clearTries(`cp:${req.user.id}`);
  res.json({ ok: true });
});

student.post('/attempts', async (req, res) => {
  await sweep();
  const c = getChallenge(req.body?.module) || stop(404, 'Not found.');
  let lv = level(req.body.level);
  let checkpoint = null;
  let ends = new Date(Date.now() + c.minutes * 6e4 * req.user.time_mult);
  if (req.body.checkpointId) {
    const p = await one(`SELECT c.id, c.level, c.modules, c.network, ${checkpointEnd} AS ends FROM checkpoints c JOIN checkpoint_joins j ON j.checkpoint_id=c.id JOIN users u ON u.id=j.user_id WHERE c.id=$1 AND u.id=$2 AND ${checkpointEnd} > now()`, [id(req.body.checkpointId), req.user.id]);
    if (!p || !p.modules.includes(c.module)) stop(400, 'This checkpoint has ended.');
    if (p.network && p.network !== network(req)) stop(403, 'This checkpoint opens only on the classroom network. Turn off any VPN or phone data and try again.');
    checkpoint = p.id; lv = p.level;
    if (p.ends < ends) ends = p.ends;
    const had = await one('SELECT id FROM attempts WHERE user_id=$1 AND checkpoint_id=$2 AND module=$3', [req.user.id, checkpoint, c.module]);
    if (had) return res.json({ id: had.id });
  } else {
    // An open case is resumed, never swapped for an easier one.
    const open = await one('SELECT id FROM attempts WHERE user_id=$1 AND module=$2 AND checkpoint_id IS NULL AND finished_at IS NULL', [req.user.id, c.module]);
    if (open) return res.json({ id: open.id });
    const best = await one('SELECT coalesce(max(level), 0)::int AS n FROM attempts WHERE user_id=$1 AND module=$2 AND checkpoint_id IS NULL AND score >= 80', [req.user.id, c.module]);
    if (lv > best.n + 1) stop(403, `Score 80 or more on level ${lv - 1} to open level ${lv}.`);
  }
  const seed = crypto.randomInt(2 ** 32);
  const { view, secret } = build(c.module, lv, seed);
  const a = await one('INSERT INTO attempts (user_id, module, level, checkpoint_id, view, secret, seed, deadline) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id', [req.user.id, c.module, lv, checkpoint, view, secret, seed, ends])
    || await one('SELECT id FROM attempts WHERE user_id=$1 AND module=$2 AND checkpoint_id IS NOT DISTINCT FROM $3 ORDER BY id DESC LIMIT 1', [req.user.id, c.module, checkpoint]);
  res.json({ id: a.id });
});

const mine = (req) => one(`SELECT a.*, c.starts_at IS NOT NULL AND ${checkpointEnd} > now() AS sealed FROM attempts a JOIN users u ON u.id=a.user_id LEFT JOIN checkpoints c ON c.id=a.checkpoint_id WHERE a.id=$1 AND a.user_id=$2`, [id(req.params.id), req.user.id]).then((a) => a || stop(404, 'Not found.'));
const left = (t) => Math.max(0, Math.round((new Date(t) - Date.now()) / 1000));
function show(a) {
  const out = { id: a.id, module: a.module, level: a.level, title: a.view.title, checkpoint: Boolean(a.checkpoint_id) };
  if (!a.submitted_at && !a.finished_at) return { ...out, stage: 'task', view: a.view, seconds: left(a.deadline) };
  if (!a.finished_at) {
    if (!a.step_ends) return { ...out, stage: 'ready', seconds: Math.round(FOLLOW_SECONDS * (a.mult || 1)) };
    const { q, options, context } = a.followups[a.step];
    return { ...out, stage: 'question', question: { q, options, context }, seconds: left(a.step_ends) };
  }
  const done = { ...out, stage: 'done', score: a.score, task: Math.round((a.task_score || 0) * 100), follow: Math.round((a.follow_score || 0) * 100) };
  // Checkpoint answers stay hidden until the checkpoint ends for this student.
  if (a.sealed) return { ...done, sealed: true };
  return { ...done, notes: a.notes || gradeTask(a.module, a.secret, null).notes, followups: a.followups?.map(({ q, correct, chosen, why }) => ({ q, correct, chosen: chosen ?? null, why })) ?? [] };
}
student.get('/attempts/:id', async (req, res) => { await sweep(); res.json(show({ ...(await mine(req)), mult: req.user.time_mult })); });

student.post('/attempts/:id/submit', async (req, res) => {
  await sweep();
  const a = await mine(req);
  if (!a.submitted_at && !a.finished_at) {
    const answer = req.body?.answer ?? null;
    const { score, notes } = gradeTask(a.module, a.secret, answer);
    const qs = followUp(a.module, a.secret, answer, a.seed);
    await query('UPDATE attempts SET answer=$2, notes=$3, task_score=$4, followups=$5, submitted_at=now() WHERE id=$1 AND submitted_at IS NULL AND finished_at IS NULL', [a.id, JSON.stringify(answer), JSON.stringify(notes), score, JSON.stringify(qs)]);
  }
  res.json(show({ ...(await mine(req)), mult: req.user.time_mult }));
});
student.post('/attempts/:id/ready', async (req, res) => {
  await sweep();
  await query('UPDATE attempts SET step_ends = now() + $3 * interval \'1 second\' WHERE id=$1 AND user_id=$2 AND submitted_at IS NOT NULL AND finished_at IS NULL AND step_ends IS NULL', [id(req.params.id), req.user.id, FOLLOW_SECONDS * req.user.time_mult]);
  res.json(show({ ...(await mine(req)), mult: req.user.time_mult }));
});
student.post('/attempts/:id/followup', async (req, res) => {
  await sweep();
  const a = await mine(req);
  if (!a.finished_at && a.step_ends) {
    const qs = a.followups;
    qs[a.step].chosen = text(req.body?.choice, 300) || null;
    const last = a.step + 1 >= qs.length;
    const follow = qs.filter((q) => q.chosen === q.correct).length / qs.length;
    await query(`UPDATE attempts SET followups=$2, step=step+1, step_ends=NULL, follow_score=$3, score=$4, finished_at=CASE WHEN $5 THEN now() END WHERE id=$1 AND step=$6 AND finished_at IS NULL`,
      [a.id, JSON.stringify(qs), follow, last ? Math.round(a.task_score * 75 + follow * 25) : null, last, a.step]);
  }
  res.json(show({ ...(await mine(req)), mult: req.user.time_mult }));
});
student.post('/attempts/:id/giveup', async (req, res) => {
  await query('UPDATE attempts SET finished_at=now(), task_score=0, follow_score=0, score=0 WHERE id=$1 AND user_id=$2 AND submitted_at IS NULL AND finished_at IS NULL', [id(req.params.id), req.user.id]);
  res.json(show(await mine(req)));
});
student.post('/attempts/:id/away', async (req, res) => {
  await query('UPDATE attempts SET away=away+1 WHERE id=$1 AND user_id=$2 AND finished_at IS NULL', [id(req.params.id), req.user.id]);
  res.json({ ok: true });
});

// ---------- Teachers ----------
const teacher = express.Router();
api.use('/teacher', need('teacher'), teacher);
const ownClass = (req, classId) => one('SELECT * FROM classes WHERE id=$1 AND teacher_id=$2', [id(classId), req.user.id]).then((c) => c || stop(404, 'Not found.'));
const ownStudent = (req) => one('SELECT u.id, u.name, u.username, u.time_mult, u.class_id FROM users u JOIN classes c ON c.id=u.class_id WHERE u.id=$1 AND c.teacher_id=$2', [id(req.params.id), req.user.id]).then((u) => u || stop(404, 'Not found.'));

teacher.get('/classes', async (req, res) => res.json({ catalog, classes: await query('SELECT c.id, c.name, c.join_code, c.open, (SELECT count(*) FROM users u WHERE u.class_id=c.id) AS students FROM classes c WHERE teacher_id=$1 ORDER BY id', [req.user.id]) }));
teacher.post('/classes', async (req, res) => {
  const name = text(req.body?.name) || stop(400, 'Name the class.');
  res.json(await one('INSERT INTO classes (name, join_code, teacher_id) VALUES ($1,$2,$3) RETURNING id', [name, makeCode(7), req.user.id]));
});
teacher.post('/classes/:id/open', async (req, res) => {
  const c = await ownClass(req, req.params.id);
  await query('UPDATE classes SET open=$2 WHERE id=$1', [c.id, req.body?.open === true]);
  res.json({ ok: true });
});
teacher.get('/classes/:id', async (req, res) => {
  const c = await ownClass(req, req.params.id);
  res.json({ id: c.id, name: c.name, joinCode: c.join_code, open: c.open, catalog, ...(await classMarks(c.id)) });
});
teacher.post('/classes/:id/checkpoints', async (req, res) => {
  const c = await ownClass(req, req.params.id);
  const modules = [...new Set((Array.isArray(req.body?.modules) ? req.body.modules : []).map(Number))].filter((m) => getChallenge(m)).sort((a, b) => a - b);
  if (!modules.length) stop(400, 'Choose at least one module.');
  const minutes = Math.round(Number(req.body.minutes));
  if (!(minutes >= 5 && minutes <= 180)) stop(400, 'Set a time from 5 to 180 minutes.');
  res.json(await one('INSERT INTO checkpoints (class_id, title, code, modules, level, minutes, network) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, code', [c.id, text(req.body.title) || 'Checkpoint', makeCode(6), modules, level(req.body.level), minutes, req.body.lockNetwork ? network(req) : null]));
});
teacher.post('/checkpoints/:id/close', async (req, res) => {
  const p = await one('SELECT p.id FROM checkpoints p JOIN classes c ON c.id=p.class_id WHERE p.id=$1 AND c.teacher_id=$2', [id(req.params.id), req.user.id]) || stop(404, 'Not found.');
  await query('UPDATE checkpoints SET closed_at=now() WHERE id=$1 AND closed_at IS NULL', [p.id]);
  // Cases already open keep their own clock, so nobody loses work in progress.
  res.json({ ok: true });
});
teacher.get('/students/:id', async (req, res) => {
  const s = await ownStudent(req);
  await sweep();
  const tries = await query('SELECT a.id, a.module, a.level, a.score, a.away, a.started_at, a.finished_at, c.title AS checkpoint, extract(epoch FROM coalesce(a.submitted_at, a.finished_at) - a.started_at)::int AS seconds FROM attempts a LEFT JOIN checkpoints c ON c.id=a.checkpoint_id WHERE a.user_id=$1 ORDER BY a.started_at DESC LIMIT 300', [s.id]);
  res.json({ ...s, catalog, tries });
});
teacher.post('/students/:id', async (req, res) => {
  const s = await ownStudent(req);
  if (req.body?.timeMult !== undefined) {
    const m = Number(req.body.timeMult);
    if (![1, 1.25, 1.5, 2, 3].includes(m)) stop(400, 'Choose one of the listed times.');
    await query('UPDATE users SET time_mult=$2 WHERE id=$1', [s.id, m]);
  }
  let password;
  if (req.body?.resetPassword) {
    password = makeCode(12);
    await query('UPDATE users SET password=$2 WHERE id=$1', [s.id, await hashPassword(password)]);
    await query('DELETE FROM sessions WHERE user_id=$1', [s.id]);
    clearTries(`user:${s.username}`);
  }
  res.json({ ok: true, password });
});
teacher.delete('/students/:id', async (req, res) => { const s = await ownStudent(req); await query('DELETE FROM users WHERE id=$1', [s.id]); res.json({ ok: true }); });
teacher.get('/attempts/:id', async (req, res) => {
  await sweep();
  const a = await one('SELECT a.*, u.name, u.id AS student_id, k.title AS checkpoint FROM attempts a JOIN users u ON u.id=a.user_id JOIN classes c ON c.id=u.class_id LEFT JOIN checkpoints k ON k.id=a.checkpoint_id WHERE a.id=$1 AND c.teacher_id=$2', [id(req.params.id), req.user.id]) || stop(404, 'Not found.');
  // Two unused questions about this exact case, for a short talk with the student.
  const asked = new Set((a.followups || []).map((q) => q.q));
  const talk = [];
  for (let i = 1; i < 40 && talk.length < 2; i++) for (const q of followUp(a.module, a.secret, a.answer, (a.seed + i * 104729) % 2 ** 32)) if (!asked.has(q.q)) { asked.add(q.q); talk.push({ q: q.q, correct: q.correct, why: q.why }); }
  res.json({ id: a.id, student: a.name, studentId: a.student_id, checkpoint: a.checkpoint, level: a.level, score: a.score, away: a.away, started: a.started_at, finished: a.finished_at, seconds: a.submitted_at ? Math.round((a.submitted_at - a.started_at) / 1000) : null, view: a.view, answer: a.answer, notes: a.notes || [], followups: a.followups || [], talk });
});
const cell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
teacher.get('/classes/:id/grades.csv', async (req, res) => {
  const c = await ownClass(req, req.params.id);
  const { rows, checkpoints } = await classMarks(c.id);
  const out = [['Name', 'Username', 'Practice average (modules tried)', 'Checkpoint average', ...catalog.map((m) => `M${m.module} ${m.title}`), ...checkpoints.map((p) => p.title)]];
  for (const s of rows) {
    out.push([s.name, s.username, average(Object.values(s.practice).filter((p) => p.tries).map((p) => p.mark)), average(Object.values(s.checks)), ...catalog.map((m) => s.practice[m.module].mark), ...checkpoints.map((p) => s.checks[p.id])]);
  }
  res.type('text/csv').attachment(`${c.name.replace(/[^\w -]/g, '') || 'class'} grades.csv`).send('\ufeff' + out.map((r) => r.map(cell).join(',')).join('\r\n'));
});

api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
app.get('/{*any}', (req, res) => res.sendFile(path.join(root, 'public/index.html')));
app.use((err, req, res, next) => {
  if (!(err instanceof Oops) && !(err.status >= 400 && err.status < 500)) console.error(err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err instanceof Oops ? err.message : err.status < 500 ? 'That request could not be read.' : 'Something went wrong on the server. Try again.' });
});

await migrate();
const server = app.listen(process.env.PORT || 3000, () => console.log(`Security Trainer is running on port ${server.address().port}`));
process.on('SIGTERM', () => server.close(() => pool.end()));
