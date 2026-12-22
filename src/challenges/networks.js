import { PEOPLE, clock, question, countQuestion, gradeClassify } from './common.js';

// ---------- Module 8: login log hunt ----------
export const m8 = {
  module: 8, title: 'Log hunt', skill: 'Read an attack in a login log', minutes: 10,
  make(rng, level) {
    const kind = rng.pick(['Password spraying', 'Brute force']);
    const users = rng.sample(PEOPLE, 7 + level).map((x) => x.toLowerCase());
    const bad = `203.0.113.${rng.int(2, 250)}`;
    const start = rng.int(120, 1100);
    const won = level === 1 || rng.chance(0.7);
    const events = [];
    let t = start * 60;
    const target = rng.pick(users);
    let fails = 0;
    if (kind === 'Brute force') {
      fails = rng.int(8, 10 + level * 4);
      for (let i = 0; i < fails; i++) events.push([t += rng.int(2, 9), 'FAIL', target, bad]);
      if (won) events.push([t += rng.int(2, 9), 'OK', target, bad]);
    } else {
      const order = rng.shuffle(users);
      const rounds = level > 1 ? 2 : 1;
      for (let r = 0; r < rounds; r++) {
        for (const u of order) {
          if (won && r === rounds - 1 && u === target) events.push([t += rng.int(15, 45), 'OK', u, bad]);
          else { events.push([t += rng.int(15, 45), 'FAIL', u, bad]); fails++; }
        }
        t += 600;
      }
    }
    const end = events.at(-1)[0];
    const homes = Object.fromEntries(users.map((u, i) => [u, `10.20.${rng.int(1, 9)}.${20 + i}`]));
    for (let i = 0; i < 12 + level * 6; i++) {
      const u = rng.pick(users);
      const at = rng.int(start * 60 - 900, end + 600);
      if (rng.chance(0.25)) events.push([at - 8, 'FAIL', u, homes[u]]);
      events.push([at, 'OK', u, homes[u]]);
    }
    events.sort((x, y) => x[0] - y[0]);
    const stamp = (s) => `${clock(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
    const lines = events.map(([s, r, u, ip]) => `${stamp(s)}  login ${r.padEnd(4)}  user=${u.padEnd(7)} from=${ip}`);
    const ips = rng.shuffle([bad, ...rng.sample(Object.values(homes), 4)]);
    const none = 'None. No login from the attacker worked.';
    return {
      brief: 'One outside address attacked this login server. Normal users also mistype their passwords. Work out what happened.',
      exhibits: [{ type: 'log', caption: 'Login log', lines }],
      task: { type: 'fields', fields: [
        { id: 'ip', label: 'Address of the attacker', kind: 'select', options: ips },
        { id: 'kind', label: 'Type of attack', kind: 'select', options: ['Password spraying', 'Brute force', 'Denial of service', 'On-path attack'] },
        { id: 'user', label: 'Account to disable now', kind: 'select', options: [...users].sort().concat(none) },
        { id: 'fails', label: 'Failed logins from the attacker', kind: 'number' },
      ] },
      secret: { want: { ip: bad, kind, user: won ? target : none, fails }, kind, perUser: Math.max(...users.map((u) => events.filter((e) => e[1] === 'FAIL' && e[2] === u && e[3] === bad).length)), fails },
    };
  },
  grade(s, a) {
    const names = { ip: 'Address', kind: 'Attack', user: 'Account', fails: 'Failed logins' };
    const notes = Object.entries(s.want).map(([k, v]) => {
      const ok = k === 'fails' ? Number(a?.[k]) === v && a?.[k] !== '' && a?.[k] != null : a?.[k] === v;
      return { ok, text: `${names[k]}: ${v}${ok ? '' : `. You answered ${a?.[k] || 'nothing'}`}` };
    });
    notes.push({ ok: true, info: true, text: s.kind === 'Brute force' ? 'Brute force tries many passwords on one account.' : 'Spraying tries one or two common passwords on many accounts, which avoids lockouts.' });
    return { score: notes.slice(0, 4).filter((n) => n.ok).length / 4, notes };
  },
  follow(s, a, rng) {
    const limit = rng.pick([4, 5, 6]);
    const caught = s.perUser >= limit;
    const o = {
      a: `Yes, one account had at least ${limit} failures`, b: `No, no single account had ${limit} failures`,
      c: 'Yes, because any failed login locks an account', d: 'No, because lockouts ignore outside addresses',
    };
    return [question(rng, `Suppose this server locked any account after ${limit} failed logins from one address. Would the lockout have stopped the attack that you just found?`, caught ? o.a : o.b, Object.values(o), `The most failures on one account was ${s.perUser}.`)];
  },
};

// ---------- Module 9: build a firewall ----------
const SVC = ['HTTPS', 'SSH', 'DNS', 'Telnet', 'SQL'];
const SRC = ['Staff', 'Guests', 'Management', 'Internet', 'Web server'];
const DST = ['Web server', 'Database', 'Internet'];
export const packets = SRC.flatMap((s) => DST.filter((d) => d !== s).flatMap((d) => SVC.map((v) => ({ s, d, v }))));
export function decide(rules, p) {
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if ((r.src === 'Any' || r.src === p.s) && (r.dst === 'Any' || r.dst === p.d) && (r.svc === 'Any' || r.svc === p.v)) return { action: r.action, rule: i + 1 };
  }
  return { action: 'Deny', rule: 0 };
}
export const cleanRules = (a) => (Array.isArray(a) ? a : []).slice(0, 12).filter((r) => r && ['Allow', 'Deny'].includes(r.action) && ['Any', ...SRC].includes(r.src) && ['Any', ...DST].includes(r.dst) && ['Any', ...SVC].includes(r.svc)).map(({ action, src, dst, svc }) => ({ action, src, dst, svc }));
export const m9 = {
  module: 9, title: 'Firewall builder', skill: 'Write and order firewall rules', minutes: 10,
  make(rng, level) {
    const pool = [
      ['Anyone, inside or outside, can open the web server with HTTPS.', (p) => p.d === 'Web server' && p.v === 'HTTPS', ['Any', 'Web server', 'HTTPS']],
      ['Only the management network can use SSH to reach the web server.', (p) => p.s === 'Management' && p.d === 'Web server' && p.v === 'SSH', ['Management', 'Web server', 'SSH']],
      ['Only the management network can use SSH to reach the database.', (p) => p.s === 'Management' && p.d === 'Database' && p.v === 'SSH', ['Management', 'Database', 'SSH']],
      ['The web server can send SQL to the database.', (p) => p.s === 'Web server' && p.d === 'Database' && p.v === 'SQL', ['Web server', 'Database', 'SQL']],
      ['Guests can use HTTPS to reach the internet.', (p) => p.s === 'Guests' && p.d === 'Internet' && p.v === 'HTTPS', ['Guests', 'Internet', 'HTTPS']],
      ['Guests can use DNS to reach the internet.', (p) => p.s === 'Guests' && p.d === 'Internet' && p.v === 'DNS', ['Guests', 'Internet', 'DNS']],
      ['Staff can send SQL to the database.', (p) => p.s === 'Staff' && p.d === 'Database' && p.v === 'SQL', ['Staff', 'Database', 'SQL']],
    ];
    const not = rng.sample(SVC, 1)[0];
    const tricky = [`Staff can use every service to reach the internet, except ${not}.`, (p) => p.s === 'Staff' && p.d === 'Internet' && p.v !== not, ['Staff', 'Internet', 'Any']];
    const chosen = [...rng.sample(pool, 2 + level), ...(level > 1 ? [tricky] : [])];
    const want = packets.map((p) => chosen.some((c) => c[1](p)));
    const max = chosen.length + (level > 1 ? 1 : 0);
    return {
      brief: 'Write rules that meet every requirement. Everything that is not listed must stay blocked. Rules are read from the top, the first match decides, and traffic that matches no rule is denied. Several different answers can be correct.',
      exhibits: [{ type: 'list', caption: 'Requirements', items: rng.shuffle(chosen.map((c) => c[0])) }],
      task: { type: 'rules', max, src: ['Any', ...SRC], dst: ['Any', ...DST], svc: ['Any', ...SVC] },
      secret: { want, max, solution: [...(level > 1 ? [{ action: 'Deny', src: 'Staff', dst: 'Internet', svc: not }] : []), ...chosen.map(([, , [src, dst, svc]]) => ({ action: 'Allow', src, dst, svc }))] },
    };
  },
  grade(s, a) {
    const rules = cleanRules(a).slice(0, s.max);
    let okA = 0, nA = 0, okD = 0, nD = 0;
    const notes = [];
    packets.forEach((p, i) => {
      const got = decide(rules, p).action === 'Allow';
      const want = s.want[i];
      if (want) { nA++; if (got) okA++; } else { nD++; if (!got) okD++; }
      if (got !== want && notes.length < 8) notes.push({ ok: false, text: `${p.v} from ${p.s} to ${p.d} was ${got ? 'allowed, but it must be blocked' : 'blocked, but it must be allowed'}.` });
    });
    if (!notes.length) notes.push({ ok: true, text: `All ${packets.length} test connections did the right thing.` });
    if (notes[0].ok === false) notes.push({ ok: true, info: true, text: `One correct answer: ${s.solution.map((r, i) => `${i + 1}. ${r.action} ${r.svc} from ${r.src} to ${r.dst}`).join('; ')}.` });
    return { score: (okA / nA) * Math.max(0, 1 - (3 * (nD - okD)) / nD), notes };
  },
  follow(s, a, rng) {
    const rules = cleanRules(a).slice(0, s.max);
    if (!rules.length) return [question(rng, 'You submitted no rules. What does the firewall do with all traffic?', 'It denies everything', ['It allows everything', 'It allows only replies', 'It asks an administrator'], 'Traffic that matches no rule is denied.')];
    const hits = packets.map((p) => ({ p, d: decide(rules, p) }));
    const matched = hits.filter((h) => h.d.rule);
    const x = rng.pick(rng.chance(0.75) && matched.length ? matched : hits);
    const name = (r) => (r ? `Rule ${r}` : 'No rule matches, so the default deny applies');
    const q = question(rng, `These are the rules that you wrote. A connection arrives: ${x.p.v} from ${x.p.s} to ${x.p.d}. Which rule decides what happens?`, name(x.d.rule), rules.map((_, i) => name(i + 1)).concat(name(0)), 'Read from the top and stop at the first rule that matches the source, destination and service.');
    q.options = [...rules.map((_, i) => name(i + 1)), name(0)];
    q.context = { type: 'table', cols: ['Rule', 'Action', 'From', 'To', 'Service'], rows: rules.map((r, i) => [i + 1, r.action, r.src, r.dst, r.svc]) };
    return [q];
  },
};

// ---------- Module 10: wireless survey ----------
export const m10 = {
  module: 10, title: 'Airspace survey', skill: 'Find rogue and evil twin access points', minutes: 9,
  make(rng, level) {
    const hex = () => rng.int(16, 255).toString(16);
    const mac = () => Array.from({ length: 3 }, hex).join(':');
    const vendor = Array.from({ length: 3 }, () => rng.int(16, 127).toString(16)).join(':');
    const ssid = rng.pick(['Campus-Secure', 'Library-Staff', 'Clinic-Net', 'Office-Main']);
    const auth = Array.from({ length: 2 + level }, (_, i) => ({ ssid, bssid: `${vendor}:${mac()}`, ch: [1, 6, 11, 36, 44][i % 5], sec: 'WPA3-Enterprise', wired: 'Yes' }));
    const kinds = ['Authorized', 'Evil twin', 'Rogue access point', 'Neighbor network'];
    const list = auth.slice(0, 1 + level).map((x) => ({ ...x, kind: 'Authorized', why: 'It is on the approved list.' }));
    const twins = level === 3 ? 2 : 1;
    for (let i = 0; i < twins; i++) list.push({ ssid, bssid: `${rng.chance(0.5) ? vendor : `${hex()}:${hex()}:${hex()}`}:${mac()}`, ch: rng.pick([1, 6, 11]), sec: rng.pick(['Open', 'WPA2-Personal']), wired: 'No', kind: 'Evil twin', why: 'It copies your network name, but its address is not approved and it is not on your wired network.' });
    for (let i = 0; i < 1 + (level > 1 ? 1 : 0); i++) list.push({ ssid: rng.pick(['linksys-guest', 'FreeWifi', `${rng.pick(PEOPLE)}s-router`, 'Printer-Setup']), bssid: `${hex()}:${hex()}:${hex()}:${mac()}`, ch: rng.pick([1, 6, 11, 149]), sec: rng.pick(['Open', 'WPA2-Personal']), wired: 'Yes', kind: 'Rogue access point', why: 'It is not approved, and it is plugged into your wired network.' });
    for (let i = 0; i < level; i++) list.push({ ssid: rng.pick(['CoffeeCorner', 'Apt-4B', 'BarberShop', 'Parkside-Home', 'Floor2-Dental']), bssid: `${hex()}:${hex()}:${hex()}:${mac()}`, ch: rng.pick([1, 6, 11, 48]), sec: 'WPA2-Personal', wired: 'No', kind: 'Neighbor network', why: 'It has a different name and is not connected to your wired network.' });
    const items = rng.shuffle(list).map((x, i) => ({ id: `w${i + 1}`, x }));
    return {
      brief: 'A sensor scanned the air in your building. Compare the scan with the approved list and label each radio.',
      exhibits: [{ type: 'table', caption: 'Approved access points', cols: ['SSID', 'BSSID', 'Channel', 'Security'], rows: auth.map((x) => [x.ssid, x.bssid, x.ch, x.sec]) }],
      task: { type: 'classify', items: items.map(({ id, x }) => ({ id, title: x.ssid, facts: [['BSSID', x.bssid], ['Channel', x.ch], ['Security', x.sec], ['Signal', `-${rng.int(38, 84)} dBm`], ['Seen on your wired network', x.wired]] })), fields: [{ id: 'kind', label: 'This is', options: kinds }] },
      secret: { key: Object.fromEntries(items.map(({ id, x }) => [id, { kind: { value: x.kind, why: x.why } }])), names: Object.fromEntries(items.map(({ id, x }) => [id, `${x.ssid} (${x.bssid})`])), kinds, near: list.find((x) => x.kind === 'Neighbor network').ssid, rogue: list.find((x) => x.kind === 'Rogue access point').ssid },
    };
  },
  grade: (s, a) => gradeClassify(s.key, a, (id) => s.names[id]),
  follow(s, a, rng) {
    const [q, k, why] = rng.pick([
      [`A technician finds that the neighbor network "${s.near}" is also plugged into your wired network. What is it now?`, 'Rogue access point', 'An unapproved radio on your own wires is a rogue access point.'],
      [`"${s.rogue}" is unplugged from your wired network, moved next door and keeps its own name. What is it now?`, 'Neighbor network', 'With no link to your wires and no copied name, it is just another network nearby.'],
    ]);
    return [question(rng, q, k, s.kinds, why)];
  },
};
