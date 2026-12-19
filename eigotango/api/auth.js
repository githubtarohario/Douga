import { redis } from '../lib/redis.js';
import { json } from '../lib/auth.js';
import {
  ID_RULE, PASS_MIN, PASS_MAX, cleanName,
  createUser, verifyUser, createSession, currentUser, deleteSession, publicUser,
} from '../lib/users.js';

// ログイン中のユーザー
export async function GET(request) {
  const user = await currentUser(request);
  if (!user) return json(401, { error: 'ログインしていません' });
  return json(200, { user: publicUser(user) });
}

// { action: 'register' | 'login' | 'logout', id, name, password }
export async function POST(request) {
  if (!redis) return json(503, { error: 'データベースが未設定です' });

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: '不正なリクエストです' });
  }

  const id = String(body.id ?? '').trim();
  const password = String(body.password ?? '');

  if (body.action === 'logout') {
    await deleteSession(request);
    return json(200, { ok: true });
  }

  if (body.action === 'register') {
    const name = cleanName(body.name);
    if (!ID_RULE.test(id)) {
      return json(400, { error: 'ユーザーIDは半角英数字・_・- の3〜20文字にしてください' });
    }
    if (!name) return json(400, { error: '表示名を入力してください' });
    if (password.length < PASS_MIN || password.length > PASS_MAX) {
      return json(400, { error: `パスワードは${PASS_MIN}〜${PASS_MAX}文字にしてください` });
    }
    const user = await createUser(id, name, password);
    if (!user) return json(409, { error: 'このユーザーIDはすでに使われています' });
    return json(201, { user: publicUser(user), token: await createSession(user.id) });
  }

  if (body.action === 'login') {
    if (!ID_RULE.test(id) || !password) return json(401, { error: 'ユーザーIDまたはパスワードが違います' });
    const result = await verifyUser(id, password);
    if (!result.user) return json(result.status, { error: result.error });
    return json(200, { user: publicUser(result.user), token: await createSession(result.user.id) });
  }

  return json(400, { error: '不正なリクエストです' });
}
