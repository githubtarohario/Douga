import { listPages, deletePages, TTL_DAYS } from '../lib/store.js';
import { isAdmin, adminConfigured } from '../lib/auth.js';
import { publicOrigin } from '../lib/origin.js';

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function guard(request) {
  if (!adminConfigured) return json(503, { error: '管理パスワード（ADMIN_PASSWORD）が設定されていません' });
  if (!isAdmin(request)) return json(401, { error: 'ユーザーIDまたはパスワードが違います' });
  return null;
}

// 全ページの一覧
export async function GET(request) {
  const denied = guard(request);
  if (denied) return denied;
  return json(200, { pages: await listPages(1000), ttlDays: TTL_DAYS, origin: publicOrigin(request) });
}

// 選択したページを削除 { ids: [...] }
export async function DELETE(request) {
  const denied = guard(request);
  if (denied) return denied;
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: '不正なリクエストです' });
  }
  const ids = Array.isArray(body.ids) ? body.ids.filter((id) => /^[a-z0-9]{6,20}$/.test(id)).slice(0, 500) : [];
  if (!ids.length) return json(400, { error: '削除するページを選んでください' });
  const removed = await deletePages(ids);
  return json(200, { removed });
}
