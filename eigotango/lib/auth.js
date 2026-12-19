import { timingSafeEqual, createHash } from 'node:crypto';

// 管理者の ID とパスワードは Vercel の環境変数で設定する
//   ADMIN_USER     … ユーザーID（未設定なら "admin"）
//   ADMIN_PASSWORD … パスワード（必須）
const USER = process.env.ADMIN_USER || 'admin';
const PASSWORD = process.env.ADMIN_PASSWORD || '';

const digest = (s) => createHash('sha256').update(String(s)).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));

export const adminConfigured = PASSWORD.length > 0;

export function isAdmin(request) {
  if (!adminConfigured) return false;
  const user = request.headers.get('x-admin-user') ?? '';
  const pass = request.headers.get('x-admin-password') ?? '';
  // 両方を必ず比較して、どちらが違うかを応答時間から推測されにくくする
  const okUser = same(user, USER);
  const okPass = same(pass, PASSWORD);
  return okUser && okPass;
}

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// 管理APIの入口チェック。問題なければ null
export function guard(request) {
  if (!adminConfigured) return json(503, { error: '管理パスワード（ADMIN_PASSWORD）が設定されていません' });
  if (!isAdmin(request)) return json(401, { error: 'ユーザーIDまたはパスワードが違います' });
  return null;
}
