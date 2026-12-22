import { PEOPLE, DAYS, clock, usd, question, countQuestion, gradeClassify } from './common.js';

// ---------- Module 11: cloud settings ----------
export const m11 = {
  module: 11, title: 'Cloud lockdown', skill: 'Fix risky cloud settings', minutes: 8,
  make(rng, level) {
    const o = rng.int(2, 200);
    const admin = `198.51.100.${o}/32`;
    const publicBucket = rng.chance(0.5);
    const what = publicBucket ? rng.pick(['logos and photos for the public website', 'course catalogs that anyone may download']) : rng.pick(['student transcripts', 'medical intake forms', 'payroll reports']);
    const all = 'Anywhere (0.0.0.0/0)';
    const S = [
      ['ssh', 'SSH (port 22) allowed from', [all, admin, '198.51.100.0/24', 'Nowhere'], admin, all, 'Administrators need SSH, but only from the one office address.'],
      ['web', 'HTTPS (port 443) allowed from', [all, admin, 'Nowhere'], all, all, 'This is a public website, so everyone must reach it.'],
      ['db', 'Database port allowed from', [all, 'The web server only', admin, 'Nowhere'], 'The web server only', all, 'Only the web server talks to the database.'],
      ['bucket', `Storage bucket that holds ${what}`, ['Public read', 'Private', 'Public read and write'], publicBucket ? 'Public read' : 'Private', publicBucket ? 'Public read and write' : 'Public read', publicBucket ? 'The files are meant to be public, but nobody outside should be able to change them.' : 'This is private data.'],
      ['mfa', 'Sign-in for the root account', ['Password only', 'Password and MFA', 'Password shared by the team'], 'Password and MFA', 'Password only', 'The root account can do anything, so it needs MFA and should not be shared.'],
      ['keys', 'How the web server gets access to storage', ['Access key saved in the code', 'A role attached to the server', 'The root account\'s access key'], 'A role attached to the server', 'Access key saved in the code', 'A role gives temporary credentials, so no key can leak from the code.'],
      ['log', 'API activity logging', ['Off', 'On, stored in a separate account', 'On, deleted every day'], 'On, stored in a separate account', 'Off', 'An intruder should not be able to erase the record.'],
    ];
    const used = [...S.slice(0, 4), ...rng.sample(S.slice(4), level)];
    const settings = rng.shuffle(used).map(([id, label, options, , current]) => ({ id, label, options: rng.shuffle(options), current }));
    return {
      brief: `A public website runs on one virtual server with a database. Administrators work only from ${admin}. Change what is unsafe, and leave alone what is already right. The site must keep working.`,
      task: { type: 'config', settings },
      secret: { want: Object.fromEntries(used.map(([id, label, , w, c, why]) => [id, { label, w, c, why }])) },
    };
  },
  grade(s, a) {
    const rows = Object.entries(s.want);
    const base = rows.filter(([, x]) => x.w === x.c).length;
    let right = 0;
    const notes = rows.map(([id, x]) => {
      const got = a?.[id] ?? x.c;
      const ok = got === x.w;
      if (ok) right++;
      return { ok, text: `${x.label}: ${x.w}. ${ok ? '' : `You left "${got}". `}${x.why}` };
    });
    return { score: Math.max(0, (right - base) / (rows.length - base)), notes };
  },
  follow(s, a, rng) {
    const [q, k, why] = rng.pick([
      ['The same website moves to a managed platform (PaaS). Who patches the operating system now?', 'The cloud provider', 'In PaaS the provider runs the operating system. The customer still controls code, data and access.'],
      ['The website stays on the virtual server that you just fixed (IaaS). Who patches its operating system?', 'The customer', 'In IaaS the customer is responsible for the operating system and everything above it.'],
      ['The team replaces the website with a finished SaaS product. Who still decides which staff can see the data?', 'The customer', 'The customer always keeps control of its data and of who may use it.'],
    ]);
    return [question(rng, q, k, ['The customer', 'The cloud provider', 'The internet provider', 'Nobody, it is automatic'], why)];
  },
};

// ---------- Module 12: rank vulnerabilities ----------
const vScore = (f) => Math.round((f.cvss + (f.exploited ? 3 : 0) + (f.where === 'Internet' ? 2 : f.where === 'Isolated' ? -3 : 0) + (f.critical ? 1 : 0)) * 10) / 10;
export const m12 = {
  module: 12, title: 'Patch queue', skill: 'Rank vulnerabilities by real risk', minutes: 9,
  make(rng, level) {
    const n = 4 + level;
    const hosts = rng.sample(['Web server', 'Payroll server', 'Lab printer', 'Mail gateway', 'Test server', 'Door controller', 'File server', 'Backup server', 'Kiosk'], n);
    let list;
    do {
      list = hosts.map((h, i) => ({ id: `f${i}`, h, cvss: rng.int(45, 98) / 10, exploited: rng.chance(0.35), where: rng.pick(['Internet', 'Internal', 'Isolated']), critical: rng.chance(0.4) }));
    } while (new Set(list.map(vScore)).size < n || Math.min(...list.map((x) => Math.min(...list.filter((y) => y !== x).map((y) => Math.abs(vScore(x) - vScore(y)))))) < 0.3);
    const byCvss = [...list].sort((a, b) => b.cvss - a.cvss);
    return {
      brief: 'Put these findings in the order in which you would fix them, most urgent first. Your team starts with the CVSS score. It adds 3 if the flaw is being exploited now, adds 2 if the host faces the internet, subtracts 3 if the host is isolated, and adds 1 if the host is critical to the business.',
      task: { type: 'rank', items: byCvss.map((f) => ({ id: f.id, title: f.h, detail: `CVSS ${f.cvss.toFixed(1)}. ${f.exploited ? 'Being exploited now' : 'No known exploit'}. ${f.where === 'Internet' ? 'Faces the internet' : f.where === 'Isolated' ? 'Isolated network' : 'Internal network'}. ${f.critical ? 'Critical host' : 'Not critical'}.` })) },
      secret: { list },
    };
  },
  grade(s, a) {
    const want = [...s.list].sort((x, y) => vScore(y) - vScore(x)).map((f) => f.id);
    const got = Array.isArray(a) ? a.filter((x, i) => want.includes(x) && a.indexOf(x) === i) : [];
    let ok = 0, all = 0;
    for (let i = 0; i < want.length; i++) for (let j = i + 1; j < want.length; j++) { all++; const p = got.indexOf(want[i]); const q = got.indexOf(want[j]); if (p >= 0 && q >= 0 && p < q) ok++; }
    return { score: Math.max(0, (2 * ok) / all - 1), notes: want.map((id, i) => { const f = s.list.find((x) => x.id === id); return { ok: got[i] === id, text: `${i + 1}. ${f.h}, risk ${vScore(f).toFixed(1)}${got[i] === id ? '' : ` (you put it at ${got.indexOf(id) + 1})`}` }; }) };
  },
  follow(s, a, rng) {
    const f = rng.pick(s.list.filter((x) => !x.exploited).length ? s.list.filter((x) => !x.exploited) : s.list);
    const up = !f.exploited;
    const list = s.list.map((x) => (x.id === f.id ? { ...x, exploited: up } : x)).sort((x, y) => vScore(y) - vScore(x));
    const pos = list.findIndex((x) => x.id === f.id) + 1;
    const tie = list.filter((x) => vScore(x) === vScore({ ...f, exploited: up })).length > 1;
    if (tie) return [question(rng, `News arrives that the flaw on ${f.h} is ${up ? 'now being exploited' : 'no longer being exploited'}. By how much does its risk change?`, up ? 'Up 3' : 'Down 3', ['Up 3', 'Down 3', 'Up 1', 'No change'], 'Active exploitation is worth 3 points in this policy.')];
    const q = countQuestion(rng, `News arrives that the flaw on ${f.h} is ${up ? 'now being exploited' : 'no longer being exploited'}. Nothing else changes. What place does it take in the queue?`, pos, s.list.length, `Its risk becomes ${vScore({ ...f, exploited: up }).toFixed(1)}, which is number ${pos}.`);
    q.options = s.list.map((_, i) => String(i + 1));
    q.context = { type: 'table', cols: ['Host', 'CVSS', 'Exploited', 'Network', 'Critical'], rows: s.list.map((x) => [x.h, x.cvss.toFixed(1), x.exploited ? 'Yes' : 'No', x.where, x.critical ? 'Yes' : 'No']) };
    return [q];
  },
};

// ---------- Module 13: recover from ransomware ----------
export const m13 = {
  module: 13, title: 'Recovery clock', skill: 'Work out data loss and recovery time', minutes: 10,
  make(rng, level) {
    const every = rng.pick([2, 3, 4, 6]);
    const first = rng.int(0, every - 1) * 60;
    const times = [];
    for (let t = first; t < 1440; t += every * 60) times.push(t);
    const infectIdx = level === 1 ? times.length - 1 : rng.int(2, times.length - 2);
    const infected = times[infectIdx] + rng.int(1, every * 6 - 1) * 10;
    const crash = level === 1 ? infected : Math.min(1430, infected + rng.int(1, 3) * every * 60);
    const last = times[infectIdx];
    const lost = crash - last;
    const restore = rng.int(4, 24) * 30;
    const back = crash + restore;
    const rpo = rng.pick([2, 4, 6, 8]);
    const rto = rng.pick([4, 6, 8, 12]);
    const yn = (b) => (b ? 'Yes' : 'No');
    return {
      brief: `Ransomware ${level === 1 ? `struck and stopped the server at ${clock(crash)}` : `slipped in at ${clock(infected)}, and the server stopped at ${clock(crash)} on the same day. Any backup taken after it slipped in is infected`}. Restoring takes ${restore / 60} hours and starts at once. The business set an RPO of ${rpo} hours and an RTO of ${rto} hours.`,
      exhibits: [{ type: 'log', caption: 'Backups today', lines: times.filter((t) => t <= crash).map((t) => `${clock(t)}  backup complete`) }],
      task: { type: 'fields', fields: [
        { id: 'use', label: 'Restore from the backup taken at', kind: 'select', options: times.filter((t) => t <= crash).map(clock) },
        { id: 'lost', label: 'Work lost, in minutes', kind: 'number' },
        { id: 'back', label: 'Service returns at (24-hour clock, such as 07:30)', kind: 'text' },
        { id: 'rpo', label: 'Was the RPO met?', kind: 'select', options: ['Yes', 'No'] },
        { id: 'rto', label: 'Was the RTO met?', kind: 'select', options: ['Yes', 'No'] },
      ] },
      secret: { want: { use: clock(last), lost, back: clock(back), rpo: yn(lost <= rpo * 60), rto: yn(restore <= rto * 60) }, rpo, rto, restore, every },
    };
  },
  grade(s, a) {
    const names = { use: 'Backup to use', lost: 'Minutes of work lost', back: 'Service returns', rpo: 'RPO met', rto: 'RTO met' };
    const norm = (k, v) => (k === 'back' ? String(v ?? '').trim().replace(/^(\d):/, '0$1:') : String(v ?? '').trim());
    const notes = Object.entries(s.want).map(([k, v]) => { const ok = norm(k, a?.[k]) === String(v); return { ok, text: `${names[k]}: ${v}${ok ? '' : `. You answered ${a?.[k] || 'nothing'}`}` }; });
    const score = notes.filter((n) => n.ok).length / notes.length;
    notes.push({ ok: true, info: true, text: 'RPO limits how much work is lost, back to the last good backup. RTO limits how long the service is down.' });
    return { score, notes };
  },
  follow(s, a, rng) {
    if (rng.chance(0.5)) {
      const h = rng.pick([1, 2, 3, 5, 8, 12].filter((x) => x !== s.rpo));
      return [question(rng, `The business changes its RPO to ${h} hour${h > 1 ? 's' : ''}. What is the longest time between good backups that always meets it?`, `${h} hour${h > 1 ? 's' : ''}`, [`${h * 2} hours`, `${s.rto + h} hours`, `${s.restore / 60 + h} hours`, `${h + 24} hours`].filter((x) => x !== `${h} hours`).slice(0, 3), 'In the worst case, a failure comes just before the next backup, so the gap can\'t be longer than the RPO.')];
    }
    const more = rng.int(1, 6);
    const total = s.restore / 60 + more;
    const met = total <= s.rto;
    return [question(rng, `The RTO is ${s.rto} hours. The restore took ${s.restore / 60} hours. Suppose replacement parts had added ${more} hour${more > 1 ? 's' : ''}. Would the RTO be met?`, met ? `Yes, ${total} hours is within the limit` : `No, ${total} hours is over the limit`, [`Yes, ${total} hours is within the limit`, `No, ${total} hours is over the limit`, 'Yes, because the RTO counts lost data only', 'No, because the RTO never allows any delay'], `${s.restore / 60} + ${more} = ${total} hours, and the limit is ${s.rto}.`)];
  },
};

// ---------- Module 14: change requests ----------
export const m14 = {
  module: 14, title: 'Change board', skill: 'Review change requests', minutes: 9,
  make(rng, level) {
    const day = rng.int(4, 6);
    const open = rng.pick([20, 21, 22]);
    const len = rng.pick([2, 3]);
    const verdicts = ['Approve', 'Return: no backout plan', 'Return: not tested', 'Return: outside the window', 'Return: approved by the requester'];
    const n = 3 + level;
    const kinds = rng.shuffle([...verdicts, 'Approve']).slice(0, n);
    const what = rng.sample(['Update the core switch', 'Move the mail server', 'Change a firewall rule', 'Upgrade the student portal', 'Replace a certificate', 'Add a wireless network', 'Patch the database'], n);
    const key = {};
    const starts = [];
    const items = kinds.map((kind, i) => {
      const [req, appr] = rng.sample(PEOPLE, 2);
      let d = day;
      let h = open + rng.int(0, len - 1);
      if (kind === 'Return: outside the window') { if (rng.chance(0.5)) d = rng.pick([0, 1, 2, 3]); else h = open - rng.int(1, 3); }
      const id = `r${i + 1}`;
      starts.push({ d, h });
      key[id] = { verdict: { value: kind, why: { Approve: 'Everything the board needs is there.', 'Return: no backout plan': 'If the change fails, nobody has a way to undo it.', 'Return: not tested': 'There is no test result.', 'Return: outside the window': `${DAYS[d]} ${h}:00 is outside the window.`, 'Return: approved by the requester': 'A person cannot approve their own change.' }[kind] } };
      return { id, title: what[i], facts: [['Requested by', req], ['Approved by', kind === 'Return: approved by the requester' ? req : appr], ['Starts', `${DAYS[d]} ${h}:00`], ['Testing', kind === 'Return: not tested' ? rng.pick(['Vendor says it is safe', 'Planned for next week']) : rng.pick(['Passed in the lab', 'Ran one week on a test server'])], ['If it fails', kind === 'Return: no backout plan' ? rng.pick(['Call the vendor', 'Should not fail']) : rng.pick(['Restore the saved configuration', 'Return to the snapshot'])]] };
    });
    return {
      brief: `Changes may start only on ${DAYS[day]} from ${open}:00 up to, but not including, ${open + len}:00. A different person must approve, testing must be finished, and there must be a real way to undo the change. Each bad request has exactly one problem.`,
      task: { type: 'classify', items, fields: [{ id: 'verdict', label: 'Board decision', options: verdicts }] },
      secret: { key, titles: Object.fromEntries(items.map((x) => [x.id, x.title])), starts, day, open, len, rows: items.map((x) => [x.title, x.facts[2][1]]) },
    };
  },
  grade: (s, a) => gradeClassify(s.key, a, (id) => s.titles[id]),
  follow(s, a, rng) {
    const o = s.open + 1;
    const n = s.starts.filter((x) => !(x.d === s.day && x.h >= o && x.h < s.open + s.len)).length;
    const q = countQuestion(rng, `The board now opens the window one hour later, at ${o}:00 on ${DAYS[s.day]}. It still closes at ${s.open + s.len}:00. How many of these requests start outside the new window?`, n, s.starts.length, `Count every request that is on another day, before ${o}:00, or at ${s.open + s.len}:00 or later.`);
    q.context = { type: 'table', cols: ['Change', 'Starts'], rows: s.rows };
    return [q];
  },
};

// ---------- Module 15: risk numbers ----------
export const m15 = {
  module: 15, title: 'Risk ledger', skill: 'Calculate risk and judge a control', minutes: 10,
  make(rng, level) {
    const value = rng.int(4, 40) * 5000;
    const ef = rng.pick([10, 20, 25, 40, 50, 80]);
    const aro = rng.pick(level === 1 ? [1, 2, 4] : [0.1, 0.2, 0.25, 0.5, 2, 3]);
    const factor = rng.pick([0.2, 0.25, 0.5]);
    const sle = (value * ef) / 100;
    const ale = sle * aro;
    const after = ale * factor;
    const saves = ale - after;
    const cost = Math.max(100, Math.round((saves * rng.pick([0.4, 0.6, 0.8, 1.25, 1.5, 2])) / 50) * 50);
    const asset = rng.pick(['a records server', 'an online store', 'a point-of-sale system', 'a building control system']);
    const often = aro >= 1 ? `${aro} time${aro > 1 ? 's' : ''} a year` : `once every ${1 / aro} years`;
    return {
      brief: `${asset[0].toUpperCase()}${asset.slice(1)} is worth ${usd(value)}. One incident destroys ${ef}% of its value. Incidents happen ${often}. A control that costs ${usd(cost)} a year would reduce how often they happen by ${Math.round((1 - factor) * 100)}%. Decide on cost alone.`,
      task: { type: 'fields', fields: [
        { id: 'sle', label: 'Single loss expectancy ($)', kind: 'number' }, { id: 'ale', label: 'Annualized loss expectancy now ($)', kind: 'number' },
        { id: 'after', label: 'Annualized loss expectancy with the control ($)', kind: 'number' }, { id: 'buy', label: 'Buy the control?', kind: 'select', options: ['Yes', 'No'] },
      ] },
      secret: { want: { sle, ale, after, buy: saves > cost ? 'Yes' : 'No' }, saves, cost, sle, aro },
    };
  },
  grade(s, a) {
    const names = { sle: 'SLE', ale: 'ALE now', after: 'ALE with the control', buy: 'Buy it' };
    const num = (v) => (v === '' || v == null ? NaN : Number(String(v).replace(/[$,\s]/g, '')));
    const notes = Object.entries(s.want).map(([k, v]) => { const ok = k === 'buy' ? a?.buy === v : Math.abs(num(a?.[k]) - v) < 1; return { ok, text: `${names[k]}: ${k === 'buy' ? v : usd(v)}${ok ? '' : `. You answered ${a?.[k] || 'nothing'}`}` }; });
    const score = notes.filter((n) => n.ok).length / 4;
    notes.push({ ok: true, info: true, text: `The control saves ${usd(s.saves)} a year and costs ${usd(s.cost)}.` });
    return { score, notes };
  },
  follow(s, a, rng) {
    const k = s.saves;
    return [question(rng, 'What is the most that this control could cost each year before it stops paying for itself?', usd(k), [usd(k * 2), usd(k / 2), usd(s.want.ale), usd(s.want.after), usd(k * 1.5)].filter((x) => x !== usd(k)).slice(0, 3), 'It pays for itself until its yearly cost equals the drop in ALE.')];
  },
};
