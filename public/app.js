import { h, input, select, table, exhibit, drawTask } from './tasks.js';

const main = document.getElementById('main');
const top = document.getElementById('top');
const live = document.getElementById('live');
let me = null;
let stopTimer = () => {};
let caseId = null;

async function call(path, body, method) {
  let res;
  try {
    res = await fetch(`/api${path}`, { method: method || (body ? 'POST' : 'GET'), headers: { 'X-Trainer': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { throw new Error('The server can\'t be reached. Check your connection and try again.'); }
  const data = await res.json().catch(() => ({ error: 'The server sent an unreadable reply. Try again.' }));
  if (res.status === 401 && me) { me = null; go('/'); }
  if (!res.ok) throw new Error(data.error);
  return data;
}
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* drafts are optional */ } }, drop(k) { try { localStorage.removeItem(k); } catch { /* fine */ } } };
const show = (...kids) => { main.replaceChildren(...kids.flat().filter(Boolean)); };
const link = (href, text, cls) => h('a', { href, class: cls, 'data-link': true }, text);
function go(path) { if (path !== location.pathname) history.pushState({}, '', path); return route(); }
document.addEventListener('click', (e) => { const a = e.target.closest('a[data-link]'); if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); go(a.getAttribute('href')); } });
addEventListener('popstate', () => route());

// Runs a button's work once, and shows what went wrong beside it.
function act(label, fn, cls) {
  const b = h('button', { type: 'button', class: cls, onclick: async () => { b.disabled = true; try { await fn(b); } catch (err) { fail(b, err); } finally { b.disabled = false; } } }, label);
  return b;
}
function fail(near, err) { near.parentElement?.querySelector(':scope > .error')?.remove(); near.after(h('p', { class: 'error', role: 'alert' }, err.message)); }
function form(fields, label, fn) {
  const b = h('button', {}, label);
  const f = h('form', { class: 'stack', onsubmit: async (e) => { e.preventDefault(); b.disabled = true; f.querySelector('.error')?.remove(); try { await fn(); } catch (err) { fail(b, err); } finally { b.disabled = false; } } }, fields, h('div', { class: 'stack' }, h('div', {}, b)));
  return f;
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function countdown(seconds, onEnd) {
  const el = h('span', { class: 'time', role: 'timer' });
  const end = Date.now() + seconds * 1000;
  const tick = () => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); el.textContent = `${fmt(s)} left`; el.classList.toggle('low', s <= 60 && seconds > 90 || s <= 10); if (s === 60 && seconds > 90) live.textContent = 'One minute left'; if (!s) { stopTimer(); onEnd(); } };
  const t = setInterval(tick, 500);
  stopTimer = () => { clearInterval(t); stopTimer = () => {}; };
  tick();
  return el;
}
document.addEventListener('visibilitychange', () => { if (document.hidden && caseId) call(`/student/attempts/${caseId}/away`, {}).catch(() => {}); });

function header() {
  top.replaceChildren(h('nav', { class: 'bar', 'aria-label': 'Main' }, link('/', 'Security Trainer', 'brand'), me && h('span', {}, me.name), me && link('/account', 'Account'), me && act('Sign out', async () => { await call('/logout', {}); me = null; go('/'); }, 'plain')));
}

// ---------- Signed out ----------
function welcome(mode = 'in') {
  const v = {};
  const f = (label, key, attrs) => input(label, { required: true, ...attrs }, '', (x) => { v[key] = x; });
  const user = () => f('Username', 'username', { autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  const done = async (path) => { await call(path, v); await start(); };
  const panels = {
    in: ['Sign in', form([user(), f('Password', 'password', { type: 'password', autocomplete: 'current-password' })], 'Sign in', () => done('/login'))],
    up: ['Join your class', form([f('Class code from your teacher', 'classCode', { autocomplete: 'off' }), f('Your name', 'name', { autocomplete: 'name' }), user(), f('Password, at least 10 characters', 'password', { type: 'password', autocomplete: 'new-password', minlength: '10' })], 'Create my account', () => done('/signup'))],
    teach: ['Create a teacher account', form([f('Setup code', 'setupCode', { type: 'password', autocomplete: 'off' }), f('Your name', 'name', { autocomplete: 'name' }), user(), f('Password, at least 10 characters', 'password', { type: 'password', autocomplete: 'new-password', minlength: '10' })], 'Create teacher account', () => done('/teacher-signup'))],
  };
  const others = { in: [['up', 'Join a class'], ['teach', 'Teacher setup']], up: [['in', 'I have an account']], teach: [['in', 'I have an account']] }[mode];
  show(h('div', { class: 'split' },
    h('section', { class: 'stack' }, h('h1', {}, 'Work real security cases, one at a time'), h('p', { class: 'brief' }, 'Read a login log. Write firewall rules. Decide which certificate to trust. Every case is built for you, so nobody else has your answers.'), h('p', {}, 'After each case you answer a timed question about your own work.')),
    h('section', { class: 'sheet stack' }, h('h2', {}, panels[mode][0]), panels[mode][1], h('div', { class: 'row' }, others.map(([m, t]) => h('button', { type: 'button', class: 'plain', onclick: () => welcome(m) }, t))))));
}

// ---------- Student ----------
const light = (m) => (m.mark == null ? '' : m.mark >= 80 ? 'pass' : 'try');
const jack = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 52 44'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<path d="M3 41V13h10V8h7V3h12v5h7v5h10v28z" fill="#0c2530" stroke="#6b93a1" stroke-width="2"/><path d="M12 40V29m4 11V29m4 11V29m4 11V29m4 11V29m4 11V29m4 11V29m4 11V29" stroke="#e2b13c" stroke-width="1.8"/>'; return s; };
async function home() {
  const d = await call('/student/home');
  const passed = d.modules.filter((m) => m.mark >= 80).length;
  const code = {};
  show(
    h('div', {}, h('h1', {}, d.className), h('p', { class: 'soft' }, passed ? `You have ${passed} of 15 lights on green.` : 'Pick a module to start. A mark of 80 turns its light green.')),
    d.checkpoints.filter((c) => c.seconds > 0).map((c) => checkpointCard(c, d.modules)),
    h('section', { class: 'plate', 'aria-label': 'Modules' },
      h('div', { class: 'plate-head' }, h('h2', {}, 'Practice'), h('div', { class: 'legend' }, [['', 'Not tried'], ['try', 'Practicing'], ['pass', '80 or more']].map(([c, t]) => h('span', {}, h('i', { class: `led ${c}` }), t)))),
      h('ul', { class: 'ports' }, d.modules.map((m) => h('li', {}, h('a', { class: 'port', href: `/module/${m.module}`, 'data-link': true }, jack(), h('b', {}, `${m.module}. ${m.title}`), h('small', {}, h('i', { class: `led ${light(m)} ${m.open ? 'now' : ''}` }), m.open ? 'Case open' : m.mark == null ? 'Not tried' : `Mark ${m.mark}`)))))),
    h('div', { class: 'split' },
      h('section', { class: 'sheet stack' }, h('h2', {}, 'Join a checkpoint'), h('p', {}, 'Your teacher gives the code in class.'), form([input('Checkpoint code', { required: true, autocomplete: 'off', maxlength: '12' }, '', (x) => { code.v = x; })], 'Join checkpoint', async () => { await call('/student/checkpoint', { code: code.v }); await home(); })),
      h('section', { class: 'sheet stack' }, h('h2', {}, 'How your mark works'), h('p', {}, 'Each case is worth 100: 75 for the case and 25 for the timed question after it. Your practice mark is your best average of three cases in a row, so keep going after a good one.'), h('p', {}, 'Your teacher can see your answers, your time and how often you left the page during a case.'), d.checkpoints.some((c) => c.seconds <= 0) && h('div', { class: 'stack' }, h('h3', {}, 'Finished checkpoints'), d.checkpoints.filter((c) => c.seconds <= 0).map((c) => h('p', {}, `${c.title}: `, c.tries.length ? c.tries.sort((a, b) => a.module - b.module).map((t, i) => [i ? ', ' : '', link(`/case/${t.id}`, `module ${t.module}, ${t.done ? t.score : 0}`)]) : 'no cases started'))))));
}
function checkpointCard(c, modules) {
  return h('section', { class: 'sheet stack' }, h('div', { class: 'row spread' }, h('h2', {}, c.title), h('b', {}, `About ${Math.max(1, Math.round(c.seconds / 60))} minutes left`)), h('p', {}, 'You get one try at each case.'), h('div', { class: 'row' }, c.modules.map((m) => { const t = c.tries.find((x) => x.module === m); const name = modules.find((x) => x.module === m).title; return t?.done ? h('span', { class: 'good' }, `${name}: done`) : act(t ? `Continue ${name}` : `Start ${name}`, async () => { const r = await call('/student/attempts', { module: m, checkpointId: c.id }); go(`/case/${r.id}`); }); })));
}
async function modulePage(num) {
  const d = await call('/student/home');
  const m = d.modules.find((x) => x.module === num);
  if (!m) return missing();
  const begin = (level) => async () => { const r = await call('/student/attempts', { module: num, level }); go(`/case/${r.id}`); };
  show(h('p', {}, link('/', 'All modules')), h('div', {}, h('h1', {}, `${m.module}. ${m.title}`), h('p', { class: 'brief' }, `${m.skill}.`)),
    h('section', { class: 'sheet stack' }, h('div', { class: 'row' }, h('i', { class: `led ${light(m)}` }), h('b', {}, m.mark == null ? 'No mark yet' : `Practice mark ${m.mark}`)), m.recent.length > 0 && h('p', {}, `Latest scores: ${m.recent.join(', ')}.`),
      h('p', {}, `You have ${m.minutes} minutes for the case, then a short timed question. Finish or give up the case that you have open before you can get a new one.`),
      m.open ? h('div', {}, act('Continue your open case', begin(1))) : h('div', { class: 'row' }, [1, 2, 3].map((l) => (l <= m.unlocked ? act(`Start level ${l}`, begin(l), l < m.unlocked ? 'quiet' : '') : h('span', { class: 'soft' }, l === m.unlocked + 1 ? `Score 80 on level ${m.unlocked} to open level ${l}.` : ''))))));
}
async function casePage(id) { draw(await call(`/student/attempts/${id}`)); }
function draw(a) {
  stopTimer();
  caseId = a.stage === 'done' ? null : a.id;
  const key = `draft-${a.id}`;
  const focus = () => { main.focus({ preventScroll: true }); scrollTo(0, 0); };
  if (a.stage === 'task') {
    const t = drawTask(a.view.task, store.get(key), (x) => store.set(key, x));
    let sent = false;
    const send = async () => { if (sent) return; sent = true; try { const next = await call(`/student/attempts/${a.id}/submit`, { answer: t.answer() }); store.drop(key); draw(next); } catch (e) { sent = false; throw e; } };
    let warned = false;
    const out = h('p', { class: 'note', hidden: true, role: 'status' });
    show(h('div', { class: 'casebar' }, h('span', {}, `${a.title}, level ${a.level}${a.checkpoint ? ', checkpoint' : ''}`), countdown(a.seconds, () => send().catch(() => casePage(a.id)))),
      h('h1', {}, a.title), h('p', { class: 'brief' }, a.view.brief), a.view.exhibits.map(exhibit), t.el, out,
      h('div', { class: 'row spread' }, act('Submit case', async () => { const n = t.missing(); if (n && !warned) { warned = true; out.hidden = false; out.textContent = `${n} ${n === 1 ? 'answer is' : 'answers are'} still blank. Fill ${n === 1 ? 'it' : 'them'} in, or press Submit case again to send it as it is.`; return; } await send(); }),
        !a.checkpoint && act('Give up this case', async (b) => { if (b.dataset.sure) draw(await call(`/student/attempts/${a.id}/giveup`, {})); else { b.dataset.sure = '1'; b.textContent = 'Give up and score 0'; } }, 'danger')));
  } else if (a.stage === 'ready') {
    show(h('section', { class: 'sheet stack' }, h('h1', {}, 'Case submitted'), h('p', { class: 'brief' }, `Now one question about your own case. You have ${a.seconds} seconds once it appears, and it is worth 25 points.`), h('p', {}, 'Start within 10 minutes, or the question scores 0.'), h('div', {}, act('Show the question', async () => draw(await call(`/student/attempts/${a.id}/ready`, {}))))));
  } else if (a.stage === 'question') {
    let choice = null;
    const send = async () => draw(await call(`/student/attempts/${a.id}/followup`, { choice }));
    const b = act('Send answer', send);
    b.disabled = true;
    show(h('div', { class: 'casebar' }, h('span', {}, `${a.title}, final question`), countdown(a.seconds, () => send().catch(() => casePage(a.id)))),
      a.question.context && exhibit({ caption: 'For reference', ...a.question.context }),
      h('fieldset', { class: 'choices' }, h('legend', {}, a.question.q), a.question.options.map((o) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'c', value: o, onchange: () => { choice = o; b.disabled = false; } }), h('span', {}, o)))), h('div', {}, b));
  } else {
    store.drop(key);
    show(h('p', {}, link('/', 'All modules')), h('section', { class: 'sheet stack' }, h('h1', {}, a.title), h('div', { class: 'row' }, h('span', { class: 'score' }, a.score), h('p', {}, `Case ${a.task} out of 100, final question ${a.follow} out of 100.`)), h('div', {}, a.checkpoint ? link('/', 'Back to the checkpoint', 'button') : act('Get a new case', async () => { const r = await call('/student/attempts', { module: a.module, level: a.level }); go(`/case/${r.id}`); }))),
      a.sealed ? h('p', { class: 'note' }, 'The answers open here when the checkpoint ends.') : [review(a.notes, a.followups)]);
    live.textContent = `Score ${a.score}`;
  }
  focus();
}
const review = (notes, qs) => h('section', { class: 'stack' }, h('h2', {}, 'What happened'), h('ul', { class: 'notes' }, notes.map((x) => h('li', { class: x.info ? 'info' : x.ok ? '' : 'no' }, !x.info && h('b', {}, x.ok ? 'Good. ' : 'Fix. '), x.text))), qs.map((q) => h('div', { class: 'sheet stack' }, h('h3', {}, q.q), h('p', {}, h('b', { class: q.chosen === q.correct ? 'good' : 'poor' }, `${q.chosen ? `Answered: ${q.chosen}` : 'No answer in time'}. `), q.chosen !== q.correct && `Correct: ${q.correct}. `, q.why))));

// ---------- Teacher ----------
async function classes() {
  const d = await call('/teacher/classes');
  const v = {};
  if (d.classes.length === 1 && location.pathname === '/') return classPage(d.classes[0].id);
  show(h('h1', {}, 'Your classes'), d.classes.length ? table(['Class', 'Class code', 'Students'], d.classes.map((c) => [link(`/class/${c.id}`, c.name), c.join_code, c.students])) : null,
    h('section', { class: 'sheet stack', style: 'max-width:34rem' }, h('h2', {}, 'Add a class'), form([input('Class name', { required: true, placeholder: 'System Security, Spring 2027' }, '', (x) => { v.name = x; })], 'Add class', async () => { const c = await call('/teacher/classes', v); go(`/class/${c.id}`); })));
}
async function classPage(id) {
  const d = await call(`/teacher/classes/${id}`);
  const v = { title: '', modules: [], level: '1', minutes: '25', lockNetwork: false };
  const openOnes = d.checkpoints.filter((c) => !c.over);
  const mark = (n) => (n == null ? h('span', { class: 'dim' }, '–') : h('span', { class: n >= 80 ? 'good' : n < 60 ? 'poor' : '' }, n));
  show(h('div', { class: 'row spread' }, h('div', {}, h('h1', {}, d.name), h('p', {}, 'Class code ', h('b', {}, d.joinCode), d.open ? ', open to new students' : ', closed to new students')), h('div', { class: 'row' }, act(d.open ? 'Close sign-ups' : 'Open sign-ups', async () => { await call(`/teacher/classes/${id}/open`, { open: !d.open }); await classPage(id); }, 'quiet'), h('a', { class: 'button', href: `/api/teacher/classes/${id}/grades.csv` }, 'Download grades'), link('/classes', 'All classes'))),
    openOnes.map((c) => h('section', { class: 'plate stack' }, h('div', { class: 'row spread' }, h('div', {}, h('h2', {}, c.title), h('p', {}, `Modules ${c.modules.join(', ')}. ${c.minutes} minutes from ${new Date(c.starts_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.${c.network ? ' Classroom network only.' : ''}`)), h('span', { class: 'code' }, c.code)), h('div', {}, act('End checkpoint', async () => { await call(`/teacher/checkpoints/${c.id}/close`, {}); await classPage(id); })))),
    h('section', { class: 'stack' }, h('h2', {}, 'Marks'), d.rows.length ? h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Marks' }, h('table', { class: 'marks' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Student'), h('th', { scope: 'col', class: 'num' }, 'Talk'), d.checkpoints.map((c) => h('th', { scope: 'col', class: 'num' }, c.title)), d.catalog.map((m) => h('th', { scope: 'col', class: 'num', title: m.title }, `M${m.module}`)))), h('tbody', {}, d.rows.map((s) => h('tr', {}, h('th', { scope: 'row' }, link(`/student/${s.id}`, s.name)), h('td', { class: 'num' }, s.gap >= 25 ? h('b', { class: 'poor' }, `${s.gap} gap`) : ''), d.checkpoints.map((c) => h('td', { class: 'num' }, mark(s.checks[c.id]))), d.catalog.map((m) => h('td', { class: 'num', title: `${s.practice[m.module].tries} tries` }, mark(s.practice[m.module].mark)))))))) : h('p', { class: 'sheet' }, `No students yet. Give them the class code ${d.joinCode}.`), h('p', { class: 'soft' }, '"Talk" shows students whose practice is 25 or more points above their checkpoint work on the same modules. Nerves, illness and outside help can all cause a gap, so treat it as a reason to talk and not as proof.')),
    h('section', { class: 'sheet stack' }, h('h2', {}, 'Start a checkpoint in class'), h('p', {}, 'Each student gets one try at a different case in each module. Read the code aloud when you are ready. The clock starts now, for everyone.'),
      form([h('div', { class: 'fields' }, input('Title', { required: true, placeholder: 'Checkpoint 1' }, '', (x) => { v.title = x; }), input('Minutes', { type: 'number', min: '5', max: '180', required: true }, v.minutes, (x) => { v.minutes = x; }), select('Level', ['1', '2', '3'], '1', (x) => { v.level = x; }, null)),
        h('fieldset', { class: 'choices' }, h('legend', {}, 'Modules'), h('div', { class: 'fields', style: 'gap:.2rem 1rem' }, d.catalog.map((m) => h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => { v.modules = e.target.checked ? [...v.modules, m.module] : v.modules.filter((x) => x !== m.module); } }), `${m.module}. ${m.title} (${m.minutes} min)`)))),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => { v.lockNetwork = e.target.checked; } }), 'Allow only the network that I am on now')], 'Start checkpoint', async () => { await call(`/teacher/classes/${id}/checkpoints`, v); await classPage(id); scrollTo(0, 0); })));
}
async function studentPage(id) {
  const s = await call(`/teacher/students/${id}`);
  const name = (m) => s.catalog.find((c) => c.module === m).title;
  const out = h('p', { class: 'note', hidden: true, role: 'status' });
  show(h('p', {}, link(`/class/${s.class_id}`, 'Back to class')), h('div', {}, h('h1', {}, s.name), h('p', { class: 'soft' }, `Username ${s.username}`)),
    h('section', { class: 'sheet row' }, select('Time allowed', ['1', '1.25', '1.5', '2', '3'], String(s.time_mult), async (x) => { try { await call(`/teacher/students/${id}`, { timeMult: Number(x) }); out.textContent = `${s.name} now gets ${x} times the normal time.`; } catch (e) { out.textContent = e.message; } out.hidden = false; }, null),
      act('Reset password', async () => { const r = await call(`/teacher/students/${id}`, { resetPassword: true }); out.hidden = false; out.textContent = `New password: ${r.password}  Give it to ${s.name}, who can change it under Account. It is shown only once.`; }, 'quiet'),
      act('Delete student', async (b) => { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Delete student and all work'; return; } await call(`/teacher/students/${id}`, null, 'DELETE'); go(`/class/${s.class_id}`); }, 'danger')), out,
    s.tries.length ? table(['Case', 'Kind', 'Level', 'Score', 'Time on case', 'Left the page', 'Started'], s.tries.map((t) => [link(`/attempt/${t.id}`, `${t.module}. ${name(t.module)}`), t.checkpoint || 'Practice', t.level, t.finished_at ? t.score : 'Open', t.seconds == null ? '' : fmt(Math.max(0, t.seconds)), t.away, new Date(t.started_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })]), 'Cases') : h('p', { class: 'sheet' }, 'No cases yet.'));
}
async function attemptPage(id) {
  const a = await call(`/teacher/attempts/${id}`);
  show(h('p', {}, link(`/student/${a.studentId}`, `Back to ${a.student}`)), h('div', {}, h('h1', {}, `${a.student}: ${a.view.title}`), h('p', { class: 'soft' }, `${a.checkpoint || 'Practice'}, level ${a.level}. ${a.finished ? `Score ${a.score}.` : 'Still open.'} ${a.seconds == null ? 'Not submitted.' : `Submitted after ${fmt(a.seconds)}.`} Left the page ${a.away} ${a.away === 1 ? 'time' : 'times'}.`)),
    h('section', { class: 'sheet stack' }, h('h2', {}, 'Ask in person'), h('p', {}, 'The student has not seen these questions. They are about this exact case, so the person who solved it should answer in a minute or two.'), a.talk.length ? a.talk.map((q) => h('div', {}, h('h3', {}, q.q), h('p', {}, h('b', {}, `${q.correct}. `), q.why))) : h('p', {}, 'Ask the student to explain how they reached the answer below.')),
    h('p', { class: 'brief' }, a.view.brief), a.view.exhibits.map(exhibit), h('h2', {}, a.answer == null ? 'No answer was submitted' : 'Submitted answer'), drawTask(a.view.task, a.answer, () => {}, true).el, review(a.notes, a.followups));
}

function account() {
  const v = {};
  show(h('h1', {}, 'Account'), h('section', { class: 'sheet stack', style: 'max-width:34rem' }, h('h2', {}, 'Change password'), form([input('Current password', { type: 'password', required: true, autocomplete: 'current-password' }, '', (x) => { v.current = x; }), input('New password, at least 10 characters', { type: 'password', required: true, minlength: '10', autocomplete: 'new-password' }, '', (x) => { v.next = x; })], 'Change password', async () => { await call('/password', v); show(h('h1', {}, 'Password changed'), h('p', {}, link('/', 'Back to start'))); })));
}
const missing = () => show(h('h1', {}, 'Nothing is here'), h('p', {}, link('/', 'Go to the start page')));

async function route() {
  stopTimer();
  caseId = null;
  header();
  if (!me) return welcome();
  const [, page, raw] = location.pathname.split('/');
  const id = Number(raw);
  const pages = me.role === 'teacher' ? { '': classes, classes, class: () => classPage(id), student: () => studentPage(id), attempt: () => attemptPage(id), account } : { '': home, module: () => modulePage(id), case: () => casePage(id), account };
  try { await (pages[page] || missing)(); } catch (e) { show(h('p', { class: 'error', role: 'alert' }, e.message), h('p', {}, link('/', 'Go to the start page'))); }
  document.title = `${main.querySelector('h1')?.textContent || 'Security Trainer'} | Security Trainer`;
}
async function start() { me = (await call('/me')).user; await go('/'); }
call('/me').then((d) => { me = d.user; return route(); }).catch((e) => { header(); show(h('p', { class: 'error', role: 'alert' }, e.message)); });
