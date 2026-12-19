import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { redis } from './redis.js';

const scryptAsync = promisify(scrypt);
const SESSION_DAYS = 30;
const MAX_FAILS = 10;          // この回数ログインに失敗したら一時ロック
const LOCK_SECONDS = 600;      // ロック時間（10分）

export const ID_RULE = /^[A-Za-z0-9_-]{3,20}$/;
export const PASS_MIN = 4;
export const PASS_MAX = 64;

const userKey = (id) => `flashcard:user:${id.toLowerCase()}`;
const sessionKey = (token) => `flashcard:session:${token}`;
const failKey = (id) => `flashcard:loginfail:${id.toLowerCase()}`;

export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);

async function hashPassword(password, salt) {
  const buf = await scryptAsync(String(password), salt, 32);
  return buf.toString('hex');
}

// 新規登録。IDが使われていれば null
export async function createUser(id, name, password) {
  const salt = randomBytes(16).toString('hex');
  const user = { id, name, salt, hash: await hashPassword(password, salt), createdAt: new Date().toISOString() };
  const ok = await redis.set(userKey(id), user, { nx: true });
  return ok ? user : null;
}

// ログイン確認。{ user } または { error, status }
export async function verifyUser(id, password) {
  const fails = Number(await redis.get(failKey(id))) || 0;
  if (fails >= MAX_FAILS) {
    return { status: 429, error: 'ログインの失敗が続いたため、10分ほど待ってからやり直してください' };
  }
  const user = await redis.get(userKey(id));
  // ユーザーがいなくても同じ計算をして、IDの有無を応答時間から推測されにくくする
  const hash = await hashPassword(password, user?.salt ?? 'dummy-salt');
  const ok = user && timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'));
  if (!ok) {
    const n = await redis.incr(failKey(id));
    if (n === 1) await redis.expire(failKey(id), LOCK_SECONDS);
    return { status: 401, error: 'ユーザーIDまたはパスワードが違います' };
  }
  await redis.del(failKey(id));
  return { user };
}

export async function createSession(userId) {
  const token = randomBytes(32).toString('base64url');
  await redis.set(sessionKey(token), userId, { ex: SESSION_DAYS * 86400 });
  return token;
}

function tokenOf(request) {
  const m = (request.headers.get('authorization') ?? '').match(/^Bearer ([A-Za-z0-9_-]{20,100})$/);
  return m ? m[1] : null;
}

// リクエストのトークンからユーザーを取得。未ログインなら null
export async function currentUser(request) {
  if (!redis) return null;
  const token = tokenOf(request);
  if (!token) return null;
  const userId = await redis.get(sessionKey(token));
  if (!userId) return null;
  return (await redis.get(userKey(String(userId)))) ?? null;
}

export async function deleteSession(request) {
  const token = tokenOf(request);
  if (token) await redis.del(sessionKey(token));
}

// 画面に返してよい項目だけ
export const publicUser = (u) => ({ id: u.id, name: u.name });

// ===== 管理者用 =====
export async function listUsers() {
  const users = [];
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, { match: 'flashcard:user:*', count: 500 });
    cursor = String(next);
    if (keys.length) users.push(...(await redis.mget(...keys)).filter(Boolean));
  } while (cursor !== '0');
  return users
    .map((u) => ({ id: u.id, name: u.name, createdAt: u.createdAt }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function deleteUsers(ids) {
  // セッションはユーザー本体が消えると無効になる（currentUser が null を返す）
  return ids.length ? redis.del(...ids.map(userKey)) : 0;
}

export async function resetPassword(id, password) {
  const user = await redis.get(userKey(id));
  if (!user) return false;
  user.salt = randomBytes(16).toString('hex');
  user.hash = await hashPassword(password, user.salt);
  await redis.set(userKey(id), user);
  await redis.del(failKey(id));
  return true;
}
