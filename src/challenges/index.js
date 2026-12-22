import { makeRng } from '../rng.js';
import { m1, m2, m3, m4 } from './foundations.js';
import { m5, m6, m7 } from './devices.js';
import { m8, m9, m10 } from './networks.js';
import { m11, m12, m13, m14, m15 } from './operations.js';

export const challenges = [m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11, m12, m13, m14, m15];
const byModule = new Map(challenges.map((c) => [c.module, c]));
export const getChallenge = (module) => byModule.get(Number(module));
export const catalog = challenges.map(({ module, title, skill, minutes }) => ({ module, title, skill, minutes }));

// `view` is safe to send to a student. `secret` never leaves the server.
export function build(module, level, seed) {
  const c = getChallenge(module);
  const { secret, ...view } = c.make(makeRng(seed), level);
  return { view: { module: c.module, title: c.title, skill: c.skill, level, exhibits: [], ...view }, secret };
}
export function gradeTask(module, secret, answer) {
  const { score, notes } = getChallenge(module).grade(secret, answer);
  return { score: Math.min(1, Math.max(0, score || 0)), notes };
}
export const followUp = (module, secret, answer, seed) => getChallenge(module).follow(secret, answer, makeRng(seed ^ 0x5bd1e995));
