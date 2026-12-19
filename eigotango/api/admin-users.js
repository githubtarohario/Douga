import { redis } from '../lib/redis.js';
import { guard, json } from '../lib/auth.js';
import { ID_RULE, PASS_MIN, PASS_MAX, listUsers, deleteUsers, resetPassword } from '../lib/users.js';

async function readBody(request) {
  try { return await request.json(); } catch { return null; }
}

// 管理者：ユーザー一覧
export async function GET(request) {
  const denied = guard(request);
  if (denied) return denied;
  if (!redis) return json(503, { error: 'データベースが未設定です' });
  return json(200, { users: await listUsers() });
}

// 管理者：パスワード再設定 { id, password }
export async function PUT(request) {
  const denied = guard(request);
  if (denied) return denied;
  if (!redis) return json(503, { error: 'データベースが未設定です' });
  const body = await readBody(request);
  const id = String(body?.id ?? '');
  const password = String(body?.password ?? '');
  if (!ID_RULE.test(id)) return json(400, { error: 'ユーザーIDが不正です' });
  if (password.length < PASS_MIN || password.length > PASS_MAX) {
    return json(400, { error: `パスワードは${PASS_MIN}〜${PASS_MAX}文字にしてください` });
  }
  if (!(await resetPassword(id, password))) return json(404, { error: 'ユーザーが見つかりません' });
  return json(200, { ok: true });
}

// 管理者：ユーザー削除 { ids: [...] }（ランキングの記録は残る）
export async function DELETE(request) {
  const denied = guard(request);
  if (denied) return denied;
  if (!redis) return json(503, { error: 'データベースが未設定です' });
  const body = await readBody(request);
  const ids = Array.isArray(body?.ids) ? body.ids.map(String).filter((id) => ID_RULE.test(id)).slice(0, 500) : [];
  if (!ids.length) return json(400, { error: '削除するユーザーを選んでください' });
  return json(200, { removed: await deleteUsers(ids) });
}
