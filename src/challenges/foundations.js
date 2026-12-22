import { PEOPLE, ORGS, question, countQuestion, gradeClassify, gradeSelect } from './common.js';

// ---------- Module 1: who did it, and what was lost ----------
const ACTORS = {
  'Nation-state actor': ['Custom malware sat unnoticed for eleven months and copied only defense research.', 'The tools match a group that a foreign intelligence service is known to run.', 'The intruders never asked for money and wanted plans that only a rival government could use.'],
  'Organized crime': ['A note demanded payment in cryptocurrency, with a help desk to assist victims.', 'The same crew hit forty businesses this quarter, always for money.', 'The stolen access was offered for sale on a criminal market within a day.'],
  Hacktivist: ['A group posted a statement saying the attack protests a recent policy decision.', 'The attackers announced the target in advance and urged supporters to join in.', 'A political slogan was left behind, and no money was requested.'],
  'Insider threat': ['Every action used a valid badge and the work account of someone who had just resigned.', 'The activity came from a desk inside the office, by a person passed over for promotion.', 'A current employee used access they were given for their job.'],
  'Unskilled attacker': ['The log shows a well-known free tool run with its default settings, typing errors included.', 'The attacker followed a public video step by step and tried Windows commands on a Linux server.', 'The person bragged in a game chat about running a script they did not understand.'],
};
const GOALS = {
  Confidentiality: ['Private records were copied and read by people outside the organization.', 'Copies of internal files turned up on a public website.', 'Someone outside was able to read staff email for weeks.'],
  Integrity: ['Bank account numbers in the vendor file were quietly changed.', 'Several test results were altered, and nobody can tell which are correct.', 'Prices in the ordering system were edited without approval.'],
  Availability: ['Staff could not open the scheduling system for nine hours.', 'The public website could not be reached all weekend.', 'Every file server was offline until Tuesday.'],
};
export const m1 = {
  module: 1, title: 'Breach board', skill: 'Identify threat actors and what was lost', minutes: 8,
  make(rng, level) {
    const n = 2 + level;
    const actors = rng.shuffle(Object.keys(ACTORS));
    const orgs = rng.sample(ORGS, n);
    const items = [];
    const key = {};
    for (let i = 0; i < n; i++) {
      const actor = actors[i % actors.length];
      const goal = rng.pick(Object.keys(GOALS));
      const id = `c${i + 1}`;
      items.push({ id, title: `Case ${i + 1}: ${orgs[i]}`, facts: rng.shuffle([rng.pick(ACTORS[actor]), rng.pick(GOALS[goal])]).map((t) => ['', t]) });
      key[id] = { actor: { value: actor, why: 'Look at the motive, the skill and the access.' }, goal: { value: goal, why: { Confidentiality: 'Data was seen by people who should not see it.', Integrity: 'Data was changed without permission.', Availability: 'People could not use the system.' }[goal] } };
    }
    return {
      brief: 'Investigators sent you these cases. Name the most likely threat actor and the one security goal that was lost.',
      task: { type: 'classify', items, fields: [{ id: 'actor', label: 'Threat actor', options: Object.keys(ACTORS) }, { id: 'goal', label: 'Goal lost', options: Object.keys(GOALS) }] },
      secret: { key, titles: Object.fromEntries(items.map((x) => [x.id, x.title])) },
    };
  },
  grade: (s, a) => gradeClassify(s.key, a, (id, f) => `${s.titles[id]}, ${f === 'actor' ? 'actor' : 'goal'}`),
  follow(s, a, rng) {
    const id = rng.pick(Object.keys(s.key));
    const was = s.key[id].actor.value;
    const now = rng.pick(Object.keys(ACTORS).filter((x) => x !== was));
    return [question(rng, `New evidence replaces the old clue about the attacker in ${s.titles[id]}: "${rng.pick(ACTORS[now])}" Who is the most likely actor now?`, now, Object.keys(ACTORS), `This clue points to: ${now}.`)];
  },
};

// ---------- Module 2: take an email apart ----------
const COMPANIES = ['meadowbank', 'millbrook', 'lakemont', 'fairmile', 'oldmill', 'elmcollege'];
const lookalike = (rng, c) => rng.pick([c.replace('m', 'rn'), c.replace('l', '1'), `${c}-secure`, `${c}-verify`, c.replace(/l/, 'll')]);
export const m2 = {
  module: 2, title: 'Inbox autopsy', skill: 'Find the evidence of phishing in an email', minutes: 8,
  make(rng, level) {
    const c = rng.pick(COMPANIES);
    const good = `${c}.example`;
    const name = rng.pick(PEOPLE);
    const clean = level > 1 && rng.chance(0.25);
    const fake = `${lookalike(rng, c)}.example`;
    const invoice = rng.int(10400, 98900);
    const parts = [
      ['From address', `billing@${good}`, rng.pick([`billing@${fake}`, `billing.${c}@mailbox.example`]), 'the sender must use the real domain'],
      ['Reply-To', `billing@${good}`, `${c}.billing@quickmail.example`, 'replies should go back to the same organization'],
      ['Return-Path', `bounce@mail.${good}`, `x${rng.int(100, 999)}@${rng.pick(['bulk-send', 'promo-hub', 'blastmail'])}.example`, 'a different domain here means that someone else sent it'],
      ['SPF and DKIM result', 'spf=pass; dkim=pass', rng.pick(['spf=fail; dkim=none', 'spf=softfail; dkim=fail']), 'a failure means that the domain did not approve or sign the message'],
      ['Link target', `https://pay.${good}/invoice/${invoice}`, rng.pick([`https://${good}.account-check.example/login`, `https://${fake}/invoice/${invoice}`]), 'read the registered domain, which is the part just before the first single slash'],
      ['Attachment', `invoice-${invoice}.pdf`, rng.pick([`invoice-${invoice}.pdf.exe`, `invoice-${invoice}.html`, `invoice-${invoice}.iso`]), 'an invoice should not be a program, web page or disk image'],
      ['Greeting', `Hello ${name}, account ending ${rng.int(1000, 9999)}`, 'Dear valued customer', 'a real supplier normally knows who you are'],
      ['Request', 'Payment is due in 30 days. No action is needed if autopay is on.', rng.pick(['Pay within 2 hours or your account closes today.', 'Reply with your password so we can release the invoice.', 'Buy gift cards to settle this balance and send the codes.']), 'pressure and unusual payment requests are warning signs'],
    ];
    const used = rng.sample(parts, 5 + level);
    const badCount = clean ? 0 : rng.int(3, 3 + level);
    const badIdx = new Set(rng.sample(used.map((_, i) => i), badCount));
    const rows = used.map((p, i) => ({ id: `e${i}`, cells: [p[0], badIdx.has(i) ? p[2] : p[1]] }));
    return {
      brief: `${name} received this message and asked you to check it. The company's real domain is ${good}. Mark every element that is evidence of phishing. Some elements are normal, and a message can also be genuine.`,
      task: { type: 'select', cols: ['Part of the message', 'What it contains'], rows, emptyLabel: 'If you find no evidence, submit with nothing marked.' },
      secret: { bad: [...badIdx].map((i) => `e${i}`), ids: rows.map((r) => r.id), text: Object.fromEntries(rows.map((r, i) => [r.id, `${r.cells[0]}: ${used[i][3]}.`])), c, good, fake },
    };
  },
  grade(s, a) {
    const g = gradeSelect(s.bad, a, s.ids, (id) => s.text[id]);
    if (!s.bad.length) g.notes.push({ ok: g.score === 1, text: 'This message was genuine.' });
    return g;
  },
  follow(s, a, rng) {
    const real = `https://${rng.pick(['help', 'my', 'forms', 'secure'])}.${s.good}/${rng.pick(['update', 'signin', 'invoice'])}`;
    const w = rng.pick(['login-portal', 'user-check', 'id-verify']);
    return [question(rng, `Four more links arrive that claim to be from the same company. Which one really goes to ${s.good}?`, real, [`https://${s.good}.${w}.example/signin`, `https://${s.fake}/signin`, `https://${w}.example/${s.good}/signin`], 'Read the host name from right to left. The owner is the last part before the first single slash.')];
  },
};

// ---------- Module 3: choose the right key ----------
export const m3 = {
  module: 3, title: 'Key desk', skill: 'Choose the correct cryptographic key', minutes: 8,
  make(rng, level) {
    const [a, b, c] = rng.sample(PEOPLE, 3);
    const pub = (p) => `${p}'s public key`;
    const prv = (p) => `${p}'s private key`;
    const shared = 'One shared symmetric key';
    const none = 'No key, only a hash';
    const thing = rng.pick(['contract', 'budget', 'exam file', 'design drawing']);
    const pool = [
      [`${a} encrypts a short ${thing} so that only ${b} can read it.`, pub(b), 'Encrypt with the public key of the person who will read it.'],
      [`${b} opens the ${thing} that ${a} encrypted.`, prv(b), 'Only the matching private key can open it.'],
      [`${c} signs an announcement so that others can tell who wrote it.`, prv(c), 'A signature is made with the private key of the signer.'],
      [`${a} checks the signature on ${c}'s announcement.`, pub(c), 'Anyone can check a signature with the public key of the signer.'],
      [`${b} publishes a value so that people can tell whether a download was damaged. It does not need to show who published it.`, none, 'A hash shows change, but not who made it.'],
      [`${a} encrypts ${rng.int(2, 9)} TB of backups that only ${a} will restore. Speed matters most.`, shared, 'Symmetric encryption is much faster for large data.'],
      [`${b} replies to ${a} with a secret that only ${a} can read.`, pub(a), 'The reader has changed, so the key changes too.'],
      [`A website stores passwords so that nobody, including its staff, can turn them back into text.`, none, 'Passwords are stored as salted hashes, which can\'t be reversed.'],
      [`${c} encrypts a session key to send to ${b}.`, pub(b), 'Asymmetric encryption protects the small key that the two will share.'],
      [`${b} signs a receipt before sending it to ${c}.`, prv(b), 'The signer is the one whose private key is used.'],
    ];
    const chosen = rng.sample(pool, 4 + level);
    const options = [pub(a), prv(a), pub(b), prv(b), pub(c), prv(c), shared, none];
    const items = chosen.map((p, i) => ({ id: `k${i + 1}`, title: `Request ${i + 1}`, facts: [['', p[0]]] }));
    return {
      brief: `${a}, ${b} and ${c} each have a public and a private key. For each request, choose what the person needs to use.`,
      task: { type: 'classify', items, fields: [{ id: 'key', label: 'Use', options }] },
      secret: { key: Object.fromEntries(chosen.map((p, i) => [`k${i + 1}`, { key: { value: p[1], why: p[2] } }])), p: [a, b, c], options },
    };
  },
  grade: (s, a) => gradeClassify(s.key, a, (id) => `Request ${id.slice(1)}`),
  follow(s, a, rng) {
    const [x, y] = rng.sample(s.p, 2);
    const [q, k, why] = rng.pick([
      [`${x} must send ${y} a message that is secret and also proves that ${x} wrote it. Which two keys does ${x} use?`, `${y}'s public key and ${x}'s private key`, `Encrypt for ${y} with ${y}'s public key, and sign with ${x}'s private key.`],
      [`${y} receives a secret, signed message from ${x}. Which two keys does ${y} use?`, `${y}'s private key and ${x}'s public key`, `Decrypt with ${y}'s private key, and check the signature with ${x}'s public key.`],
    ]);
    return [question(rng, q, k, [`${y}'s public key and ${x}'s private key`, `${y}'s private key and ${x}'s public key`, `${x}'s public key and ${x}'s private key`, `${y}'s public key and ${y}'s private key`], why)];
  },
};

// ---------- Module 4: certificate inspection ----------
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const DAY = 86400000;
export const m4 = {
  module: 4, title: 'Certificate gate', skill: 'Decide which certificates to trust', minutes: 9,
  make(rng, level) {
    const today = Date.UTC(2027, rng.int(0, 11), rng.int(1, 28));
    const trusted = rng.sample(['Northline Root CA', 'Cedar Trust CA', 'Harbor Global CA', 'Summit Root CA'], 2);
    const other = 'Budget Certs CA';
    const verdicts = ['Trust it', 'Reject: expired', 'Reject: not valid yet', 'Reject: wrong name', 'Reject: issuer not trusted', 'Reject: revoked'];
    const n = 3 + level;
    const kinds = rng.shuffle(verdicts).slice(0, Math.min(n, 6));
    if (!kinds.includes('Trust it')) kinds[0] = 'Trust it';
    const names = rng.sample(['library', 'payroll', 'mail', 'grades', 'store', 'clinic', 'tickets'], n);
    const key = {};
    const certs = [];
    const items = rng.shuffle(kinds).map((kind, i) => {
      const site = `${names[i]}.${rng.pick(['orchard', 'pinevale', 'stonegate'])}.example`;
      const base = site.split('.').slice(1).join('.');
      const wild = level > 1 && rng.chance(0.5);
      let want = site;
      let san = wild ? `*.${base}` : `${site}, www.${site}`;
      if (kind === 'Reject: wrong name') {
        if (wild) { want = rng.pick([base, `app.${site}`]); } else san = `${rng.pick(['web', 'old', 'test'])}.${base}, www.${base}`;
      }
      let from = today - rng.int(20, 300) * DAY;
      let to = today + rng.int(15, 200) * DAY;
      if (kind === 'Reject: expired') to = today - rng.int(1, 25) * DAY, from = to - 365 * DAY;
      if (kind === 'Reject: not valid yet') from = today + rng.int(1, 12) * DAY, to = from + 365 * DAY;
      const id = `s${i + 1}`;
      const why = {
        'Trust it': 'The name, dates, issuer and status are all good.',
        'Reject: expired': `It ended on ${iso(to)}.`,
        'Reject: not valid yet': `It starts on ${iso(from)}.`,
        'Reject: wrong name': san.startsWith('*') ? `A wildcard covers exactly one level below ${base}, so it does not cover ${want}.` : `The certificate does not list ${want}.`,
        'Reject: issuer not trusted': `${other} is not in the trust store.`,
        'Reject: revoked': 'The issuer canceled it, even though the dates are good.',
      }[kind];
      key[id] = { verdict: { value: kind, why } };
      certs.push({ from, to });
      return { id, title: `https://${want}`, facts: [['Names on certificate', san], ['Issuer', kind === 'Reject: issuer not trusted' ? other : rng.pick(trusted)], ['Valid from', iso(from)], ['Valid to', iso(to)], ['OCSP status', kind === 'Reject: revoked' ? 'revoked' : 'good']] };
    });
    return {
      brief: `Today is ${iso(today)}. Your trust store holds only ${trusted[0]} and ${trusted[1]}. Decide what a browser should do with each certificate. Each bad certificate has exactly one problem.`,
      task: { type: 'classify', items, fields: [{ id: 'verdict', label: 'Decision', options: verdicts }] },
      secret: { key, today, certs, titles: Object.fromEntries(items.map((x) => [x.id, x.title])), rows: items.map((x) => [x.title, x.facts[2][1], x.facts[3][1]]) },
    };
  },
  grade: (s, a) => gradeClassify(s.key, a, (id) => s.titles[id]),
  follow(s, a, rng) {
    const later = s.today + rng.int(40, 150) * DAY;
    const n = s.certs.filter((c) => c.to < later).length;
    const q = countQuestion(rng, `These are the dates on your certificates. If the date were ${iso(later)}, how many would be past their end date?`, n, s.certs.length, `Compare each "valid to" date with ${iso(later)}.`);
    q.context = { type: 'table', cols: ['Site', 'Valid from', 'Valid to'], rows: s.rows };
    return [q];
  },
};
