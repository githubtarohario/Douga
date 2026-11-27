import { timingSafeEqual, createHash } from 'node:crypto';

// 先生用の ID とパスワードは Vercel の環境変数で設定する
//   ADMIN_USER     … ユーザーID（未設定なら "admin"）
//   ADMIN_PASSWORD … パスワード（必須。名前が "admin" の環境変数でも可）
const USER = process.env.ADMIN_USER || 'admin';
const PASSWORD = process.env.ADMIN_PASSWORD || process.env.admin || '';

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
