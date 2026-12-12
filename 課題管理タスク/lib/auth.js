import { timingSafeEqual, createHash } from 'node:crypto';

// 先生用パスワードは Vercel の環境変数 ADMIN_PASSWORD で設定する
const PASSWORD = process.env.ADMIN_PASSWORD || '';

const digest = (s) => createHash('sha256').update(String(s)).digest();

export const adminConfigured = PASSWORD.length > 0;

export function isAdmin(request) {
  if (!adminConfigured) return false;
  const pass = request.headers.get('x-admin-password') ?? '';
  return timingSafeEqual(digest(pass), digest(PASSWORD));
}
