// 誰でも見られる公開URL（本番ドメイン）を返す。
// Vercel のデプロイごとの長いURL（…-projects.vercel.app）はログインが必要なため、共有用のURLには使わない。
// 独自ドメインを使う場合は環境変数 PUBLIC_ORIGIN（例: https://example.com）で変更できる。
const DEFAULT_PUBLIC_ORIGIN = 'https://html-server-eight.vercel.app';

export function publicOrigin(request) {
  if (process.env.PUBLIC_ORIGIN) return process.env.PUBLIC_ORIGIN.replace(/\/$/, '');
  if (process.env.VERCEL) return DEFAULT_PUBLIC_ORIGIN;
  return new URL(request.url).origin; // ローカル確認時
}
