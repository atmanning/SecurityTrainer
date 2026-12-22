import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { one, query } from './db.js';

const scrypt = promisify(crypto.scrypt);
const DAYS = 14;
const digest = (t) => crypto.createHash('sha256').update(t).digest('hex');

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}
export async function checkPassword(password, stored) {
  const [salt, hash] = (stored || `${'00'.repeat(16)}:${'00'.repeat(64)}`).split(':');
  const got = await scrypt(password, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex')) && Boolean(stored);
}
export const sameText = (a, b) => crypto.timingSafeEqual(Buffer.from(digest(String(a))), Buffer.from(digest(String(b))));
// Letters and digits that are hard to confuse when read aloud.
export const makeCode = (n) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[crypto.randomInt(31)]).join('');

const cookie = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: DAYS * 864e5 };
export async function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await query(`INSERT INTO sessions VALUES ($1,$2, now() + interval '${DAYS} days')`, [digest(token), userId]);
  await query('DELETE FROM sessions WHERE expires_at < now()');
  res.cookie('sid', token, cookie);
}
export async function endSession(req, res) {
  const t = readToken(req);
  if (t) await query('DELETE FROM sessions WHERE token=$1', [digest(t)]);
  res.clearCookie('sid', { path: '/' });
}
const readToken = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
export async function loadUser(req, res, next) {
  const t = readToken(req);
  if (t) req.user = await one('SELECT u.id, u.role, u.username, u.name, u.class_id, u.time_mult FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires_at > now()', [digest(t)]);
  next();
}
export const need = (role) => (req, res, next) => (req.user?.role === role ? next() : res.status(req.user ? 403 : 401).json({ error: req.user ? 'Your account can\'t open this.' : 'Sign in to continue.' }));

// Slows down password and code guessing. Counts live in memory, which is enough for one server.
const tries = new Map();
export function tooMany(key, max, minutes = 15) {
  const now = Date.now();
  if (tries.size > 5000) for (const [k, v] of tries) if (v.until < now) tries.delete(k);
  const t = tries.get(key);
  if (!t || t.until < now) { tries.set(key, { n: 1, until: now + minutes * 6e4 }); return false; }
  return ++t.n > max;
}
export const clearTries = (key) => tries.delete(key);
