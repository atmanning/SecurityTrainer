export const PEOPLE = ['Ana', 'Ben', 'Carla', 'Dev', 'Elena', 'Farid', 'Grace', 'Hugo', 'Ines', 'Jonah', 'Kira', 'Liam', 'Mona', 'Noah', 'Priya', 'Ruth', 'Sami', 'Tess', 'Umar', 'Wen'];
export const ORGS = ['a regional hospital', 'a county water utility', 'a small credit union', 'a private college', 'a parts manufacturer', 'a law office', 'a grocery chain', 'a charity', 'a city library', 'a trucking company'];
export const pad = (n) => String(n).padStart(2, '0');
export const clock = (min) => `${pad(Math.floor((((min % 1440) + 1440) % 1440) / 60))}:${pad(((min % 60) + 60) % 60)}`;
export const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// A follow-up question. Options are shuffled and stay on the server until asked.
export function question(rng, q, correct, wrong, why, context) {
  const options = rng.shuffle([...new Set([correct, ...wrong].map(String))]).slice(0, 8);
  if (!options.includes(String(correct))) options[0] = String(correct);
  return { q, options, correct: String(correct), why, context };
}

// Counting question with four nearby choices.
export function countQuestion(rng, q, n, max, why) {
  const near = [];
  for (let d = 1; near.length < 3 && d <= max + 3; d++) {
    if (n - d >= 0) near.push(n - d);
    if (near.length < 3 && n + d <= max) near.push(n + d);
  }
  for (let v = max + 1; near.length < 3; v++) near.push(v);
  const options = [n, ...near].sort((a, b) => a - b).map(String);
  return { q, options, correct: String(n), why };
}

// Grade a "classify" task: every field of every item counts once.
export function gradeClassify(key, answer, label) {
  let right = 0;
  let total = 0;
  const notes = [];
  for (const [id, fields] of Object.entries(key)) {
    for (const [field, want] of Object.entries(fields)) {
      total++;
      const got = answer?.[id]?.[field];
      const ok = got === want.value;
      if (ok) right++;
      notes.push({ ok, text: `${label(id, field)}: ${ok ? want.value : `you chose ${got || 'nothing'}, and the answer is ${want.value}`}. ${want.why}` });
    }
  }
  return { score: total ? right / total : 0, notes };
}

// Grade picking rows from a table. Wrong picks cancel right ones.
export function gradeSelect(keyIds, answer, allIds, explain) {
  const chosen = new Set(Array.isArray(answer) ? answer.filter((x) => allIds.includes(x)) : []);
  const want = new Set(keyIds);
  let hit = 0;
  let wrong = 0;
  const notes = [];
  for (const id of allIds) {
    const should = want.has(id);
    const did = chosen.has(id);
    if (should && did) hit++;
    if (!should && did) wrong++;
    if (should || did) notes.push({ ok: should === did, text: `${should && !did ? 'Missed. ' : ''}${!should && did ? 'Should not be marked. ' : ''}${explain(id)}` });
  }
  return { score: want.size ? Math.max(0, hit - wrong) / want.size : wrong ? 0 : 1, notes };
}
