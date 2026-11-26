import { getPage } from '../lib/store.js';

const notFound = `<!doctype html><meta charset="utf-8"><title>見つかりません</title>
<body style="font-family:sans-serif;padding:40px;text-align:center">
<h1>ページが見つかりません</h1><p>URL が間違っているか、保存期限が切れています。</p><p><a href="/">トップへ戻る</a></p>`;

export async function GET(request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const page = /^[a-z0-9]{6,20}$/.test(id) ? await getPage(id) : null;

  if (!page) {
    return new Response(notFound, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }

  return new Response(page.html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      // 生徒の HTML を別オリジン扱いで隔離（JavaScript は動くが、このサイトの API や Cookie には触れられない）
      'content-security-policy': 'sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox',
      'x-content-type-options': 'nosniff',
    },
  });
}
