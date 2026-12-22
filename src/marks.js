import { query } from './db.js';

// Practice mark: the best average of three finished tries in a row.
// Missing tries count as zero, so a single lucky or borrowed answer is worth little.
export function practiceMark(scores) {
  if (!scores.length) return 0;
  const list = scores.length < 3 ? [...scores, ...Array(3 - scores.length).fill(0)] : scores;
  let best = 0;
  for (let i = 0; i + 3 <= list.length; i++) best = Math.max(best, (list[i] + list[i + 1] + list[i + 2]) / 3);
  return Math.round(best);
}
export const average = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);

// Finish every try whose time ran out. An unanswered task scores zero.
export const sweep = () => query(`
  UPDATE attempts SET finished_at = now(), follow_score = coalesce(follow_score, 0), task_score = coalesce(task_score, 0),
    score = round((coalesce(task_score, 0) * 75)::numeric)
  WHERE finished_at IS NULL AND ((submitted_at IS NULL AND deadline + interval '10 seconds' < now())
    OR (submitted_at IS NOT NULL AND coalesce(step_ends + interval '5 seconds', submitted_at + interval '10 minutes') < now()))`);

export async function classMarks(classId) {
  await sweep();
  const students = await query('SELECT id, name, username, time_mult FROM users WHERE class_id=$1 AND role=\'student\' ORDER BY name', [classId]);
  const points = await query('SELECT c.id, c.title, c.modules, c.level, c.minutes, c.code, c.network, c.starts_at, c.closed_at, coalesce(c.closed_at, c.starts_at + c.minutes * interval \'1 minute\') <= now() AS over FROM checkpoints c WHERE class_id=$1 ORDER BY starts_at', [classId]);
  const tries = await query('SELECT a.user_id, a.module, a.level, a.checkpoint_id, a.score, a.finished_at FROM attempts a JOIN users u ON u.id=a.user_id WHERE u.class_id=$1 AND a.finished_at IS NOT NULL ORDER BY a.started_at, a.id', [classId]);
  const rows = students.map((s) => {
    const mine = tries.filter((t) => t.user_id === s.id);
    const practice = {};
    for (let m = 1; m <= 15; m++) {
      const t = mine.filter((x) => x.module === m && !x.checkpoint_id);
      practice[m] = { mark: t.length ? practiceMark(t.map((x) => x.score)) : null, tries: t.length, level: t.reduce((a, x) => Math.max(a, x.level), 0) };
    }
    const checks = {};
    for (const c of points) {
      const t = mine.filter((x) => x.checkpoint_id === c.id);
      if (t.length || c.over) checks[c.id] = t.length ? Math.round(t.reduce((a, x) => a + x.score, 0) / c.modules.length) : 0;
    }
    // Compare like with like: only modules that were tested in a finished checkpoint.
    const tested = [...new Set(points.filter((c) => c.over && mine.some((x) => x.checkpoint_id === c.id)).flatMap((c) => c.modules))].filter((m) => practice[m].tries >= 3);
    const inClass = average(mine.filter((x) => x.checkpoint_id && tested.includes(x.module)).map((x) => x.score));
    const atHome = average(tested.map((m) => practice[m].mark));
    return { ...s, practice, checks, gap: inClass == null || atHome == null ? null : atHome - inClass };
  });
  return { rows, checkpoints: points };
}
