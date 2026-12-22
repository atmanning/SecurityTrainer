import { PEOPLE, question, countQuestion, gradeClassify, gradeSelect } from './common.js';

// ---------- Module 5: process triage ----------
export const m5 = {
  module: 5, title: 'Process triage', skill: 'Spot malware in a process list', minutes: 8,
  make(rng, level) {
    const user = rng.pick(PEOPLE).toLowerCase();
    const S = 'C:\\Windows\\System32\\';
    const pf = 'C:\\Program Files\\';
    const home = `C:\\Users\\${user}\\`;
    const ip = () => `${rng.pick(['203.0.113', '198.51.100'])}.${rng.int(2, 250)}`;
    const normal = [
      ['svchost.exe', 'services.exe', S, 'Microsoft', 'none'], ['lsass.exe', 'wininit.exe', S, 'Microsoft', 'none'],
      ['explorer.exe', 'userinit.exe', 'C:\\Windows\\', 'Microsoft', 'none'], ['winword.exe', 'explorer.exe', `${pf}Office\\`, 'Microsoft', '443 to office host'],
      ['browser.exe', 'explorer.exe', `${pf}Browser\\`, 'Browser Project', '443 to several hosts'], ['backupagent.exe', 'services.exe', `${pf}Backup\\`, 'Backup Vendor', '443 to backup server'],
      ['spoolsv.exe', 'services.exe', S, 'Microsoft', '9100 to printer'], ['powershell.exe', 'explorer.exe', S, 'Microsoft', 'none'], ['notepad.exe', 'explorer.exe', S, 'Microsoft', 'none'],
    ];
    const bad = [
      [['svchost.exe', 'explorer.exe', `${home}AppData\\Local\\Temp\\`, 'none', `443 to ${ip()}`], 'svchost.exe runs from System32 with services.exe as its parent. This copy runs from a user\'s Temp folder.', 'The folder is wrong for this Windows file'],
      [['scvhost.exe', 'services.exe', S, 'none', `8080 to ${ip()}`], 'The name is misspelled to look like svchost.exe, and it is unsigned.', 'The name imitates a Windows file'],
      [['powershell.exe -enc', 'winword.exe', S, 'Microsoft', `443 to ${ip()}`], 'A document should not start PowerShell with hidden commands.', 'A document editor started a hidden command'],
      [[`invoice_${rng.int(100, 999)}.exe`, 'outlook.exe', `${home}Downloads\\`, 'none', `4444 to ${ip()}`], 'An unsigned program started from email and connected to an unknown address.', 'An unsigned program was started by the mail app'],
      [['lsass.exe', 'cmd.exe', 'C:\\ProgramData\\', 'none', 'none'], 'The real lsass.exe has wininit.exe as its parent and runs from System32.', 'The parent and folder are wrong for this Windows file'],
    ];
    const nBad = 1 + level;
    const chosen = rng.sample(bad, nBad);
    const all = rng.shuffle([...rng.sample(normal, 5 + level).map((r) => ({ r })), ...chosen.map(([r, why, short]) => ({ r, why, short }))]);
    const pids = rng.sample(Array.from({ length: 900 }, (_, i) => 400 + i * 7), all.length);
    const rows = all.map((x, i) => ({ id: `p${pids[i]}`, cells: [pids[i], ...x.r] }));
    const info = {};
    all.forEach((x, i) => { info[`p${pids[i]}`] = { why: x.why, short: x.short, name: x.r[0] }; });
    return {
      brief: `${user[0].toUpperCase()}${user.slice(1)}'s computer has become slow. Mark every process that you would investigate as malware. Real Windows files can appear with odd parents, folders or names.`,
      task: { type: 'select', cols: ['PID', 'Process', 'Started by', 'Folder', 'Signed by', 'Network'], rows },
      secret: { bad: rows.filter((r) => info[r.id].why).map((r) => r.id), ids: rows.map((r) => r.id), info },
    };
  },
  grade: (s, a) => gradeSelect(s.bad, a, s.ids, (id) => `PID ${id.slice(1)} ${s.info[id].name}. ${s.info[id].why || 'Its parent, folder and signer are normal.'}`),
  follow(s, a, rng) {
    const id = rng.pick(s.bad);
    const all = ['The folder is wrong for this Windows file', 'The name imitates a Windows file', 'A document editor started a hidden command', 'An unsigned program was started by the mail app', 'The parent and folder are wrong for this Windows file'];
    const ok = s.info[id].short;
    const wrong = all.filter((x) => x !== ok && !(ok.includes('older is wrong') && x.includes('older')) && !(ok.includes('parent and folder') && x.includes('folder')));
    return [question(rng, `You are writing the report. PID ${id.slice(1)} (${s.info[id].name}) is malware. What is the best evidence?`, ok, rng.sample(wrong, 3), s.info[id].why)];
  },
};

// ---------- Module 6: mobile fleet compliance ----------
export const m6 = {
  module: 6, title: 'Fleet check', skill: 'Enforce a mobile device policy', minutes: 8,
  make(rng, level) {
    const p = { os: rng.int(14, 17), lock: rng.pick([2, 5]), days: rng.pick([7, 14, 30]) };
    const n = 6 + level * 2;
    const names = rng.sample(PEOPLE, n);
    const devices = names.map((name) => {
      const flaw = rng.chance(0.55) ? rng.pick(['os', 'lock', 'enc', 'side', 'days']) : null;
      return {
        name, model: rng.pick(['Phone A', 'Phone B', 'Tablet C']), own: rng.pick(['BYOD', 'COPE', 'CYOD']),
        os: flaw === 'os' ? p.os - rng.int(1, 2) : p.os + rng.int(0, 2), lock: flaw === 'lock' ? p.lock + rng.pick([1, 5, 10]) : rng.int(1, p.lock),
        enc: flaw !== 'enc', side: flaw === 'side', days: flaw === 'days' ? p.days + rng.int(1, 20) : rng.int(0, p.days),
      };
    });
    const fails = (d, q) => [d.os < q.os && `OS ${d.os} is below ${q.os}`, d.lock > q.lock && `it locks after ${d.lock} minutes`, !d.enc && 'storage is not encrypted', d.side && 'it allows apps from outside the store', d.days > q.days && `its last check-in was ${d.days} days ago`].filter(Boolean);
    if (!devices.some((d) => fails(d, p).length)) devices[0].enc = false;
    const rows = devices.map((d, i) => ({ id: `d${i}`, cells: [d.name, d.model, d.own, d.os, `${d.lock} min`, d.enc ? 'On' : 'Off', d.side ? 'Allowed' : 'Blocked', `${d.days} days ago`] }));
    return {
      brief: `Mark every device that must be blocked from email. The policy applies to all owners. OS version ${p.os} or newer. Screen locks within ${p.lock} minutes. Encryption on. Apps from outside the store blocked. Checked in within the last ${p.days} days.`,
      task: { type: 'select', cols: ['User', 'Device', 'Ownership', 'OS', 'Screen lock', 'Encryption', 'Outside apps', 'Last check-in'], rows },
      secret: { bad: rows.filter((_, i) => fails(devices[i], p).length).map((r) => r.id), ids: rows.map((r) => r.id), why: devices.map((d) => `${d.name}: ${fails(d, p).join(', ') || 'meets every rule'}.`), devices, p, rows: rows.map((r) => [r.cells[0], r.cells[3]]) },
    };
  },
  grade: (s, a) => gradeSelect(s.bad, a, s.ids, (id) => s.why[Number(id.slice(1))]),
  follow(s, a, rng) {
    const v = s.p.os + 1;
    const q = countQuestion(rng, `The policy changes, and OS version ${v} is now the oldest allowed. Look only at the OS rule. How many of these devices fail it?`, s.devices.filter((d) => d.os < v).length, s.devices.length, `Count the devices with an OS below ${v}.`);
    q.context = { type: 'table', cols: ['User', 'OS'], rows: s.rows };
    return [q];
  },
};

// ---------- Module 7: least privilege ----------
const PERMS = ['Read grades', 'Edit grades', 'Read billing', 'Edit billing', 'Reset passwords', 'Read server logs', 'Restart servers', 'Edit website'];
const DUTIES = [
  ['answers questions about grades but never changes them', ['Read grades']], ['records final grades', ['Read grades', 'Edit grades']],
  ['checks whether invoices were paid', ['Read billing']], ['corrects invoice errors', ['Read billing', 'Edit billing']],
  ['helps people who are locked out', ['Reset passwords']], ['reviews server activity for signs of attack', ['Read server logs']],
  ['reviews server activity and brings servers back after a crash', ['Read server logs', 'Restart servers']], ['posts news on the public site', ['Edit website']],
];
const setEq = (x, y) => x.length === y.length && x.every((v) => y.includes(v));
export const m7 = {
  module: 7, title: 'Access matrix', skill: 'Assign least privilege', minutes: 9,
  make(rng, level) {
    const people = rng.sample(PEOPLE, 3 + level);
    const key = {};
    const rows = people.map((name, i) => {
      const duties = rng.sample(DUTIES, level === 1 ? 1 : rng.int(1, 2));
      const id = `u${i}`;
      key[id] = [...new Set(duties.flatMap((d) => d[1]))];
      return { id, label: name, detail: `${name} ${duties.map((d) => d[0]).join(', and ')}.` };
    });
    return {
      brief: 'Give each person every permission that the job needs and nothing more. "Edit" does not include "Read", so a person who edits also needs to read.',
      task: { type: 'matrix', cols: PERMS, rows },
      secret: { key, rows },
    };
  },
  grade(s, a) {
    let sum = 0;
    const notes = s.rows.map((r) => {
      const want = s.key[r.id];
      const got = (Array.isArray(a?.[r.id]) ? a[r.id] : []).filter((x) => PERMS.includes(x));
      const extra = got.filter((x) => !want.includes(x));
      const missing = want.filter((x) => !got.includes(x));
      const v = Math.max(0, (want.length - missing.length - extra.length) / want.length);
      sum += v;
      return { ok: v === 1, text: `${r.label} needs: ${want.join(', ')}.${missing.length ? ` Missing: ${missing.join(', ')}.` : ''}${extra.length ? ` Too much: ${extra.join(', ')}.` : ''}` };
    });
    return { score: sum / s.rows.length, notes };
  },
  follow(s, a, rng) {
    const r = rng.pick(s.rows);
    const have = s.key[r.id];
    const duty = rng.pick(DUTIES.filter((d) => !setEq(d[1], have)));
    const say = (add, drop) => `Add ${add.join(' and ') || 'nothing'}; remove ${drop.join(' and ') || 'nothing'}`;
    const add = duty[1].filter((x) => !have.includes(x));
    const drop = have.filter((x) => !duty[1].includes(x));
    const spare = rng.sample(PERMS.filter((x) => !have.includes(x) && !duty[1].includes(x)), 2);
    const wrong = [say(add, []), say([], drop), say([...add, spare[0]], drop), say([spare[1]], have)].filter((x) => x !== say(add, drop));
    return [question(rng, `${r.label} has exactly these permissions: ${have.join(', ')}. ${r.label} moves to a new job and now only ${duty[0]}. What should change?`, say(add, drop), rng.sample([...new Set(wrong)], 3), 'Add what the new job needs, and remove what only the old job needed. Skipping the removal causes privilege creep.')];
  },
};
