import { getPage, getFile } from '../lib/store.js';

const notFound = `<!doctype html><meta charset="utf-8"><title>見つかりません</title>
<body style="font-family:sans-serif;padding:40px;text-align:center">
<h1>ページが見つかりません</h1><p>URL が間違っているか、保存期限が切れています。</p><p><a href="/">トップへ戻る</a></p>`;

// 生徒のファイルを別オリジン扱いで隔離（JavaScript は動くが、このサイトの API や Cookie には触れられない）
const SANDBOX = 'sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox';

const missing = (status = 404) =>
  new Response(notFound, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

// 添付ファイルを探す。HTML の書き方（images/photo.png、./Photo.PNG など）が違っても、ファイル名で見つける
function findFile(page, path) {
  const files = page.files ?? [];
  const wanted = path.split('/').pop().toLowerCase();
  return files.find((f) => f.name === path) ?? files.find((f) => f.name.toLowerCase() === wanted) ?? null;
}

// 添付ファイルがあるページは <base> を入れて、/v/<ID>（末尾 / なし）で開かれても画像が出るようにする
function withBase(html, id) {
  if (/<base[\s>]/i.test(html)) return html;
  const tag = `<base href="/v/${id}/">`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + tag);
  return tag + html;
}

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const id = params.get('id') ?? '';
  let path = params.get('file') ?? '';
  try {
    path = decodeURIComponent(path);
  } catch {}
  path = path.replace(/^\/+/, '');

  if (!/^[a-z0-9]{6,20}$/.test(id)) return missing();
  const page = await getPage(id);
  if (!page) return missing();

  // ページ本体（/v/<ID> または /v/<ID>/、index.html）
  if (!path || /^index\.html?$/i.test(path)) {
    const html = page.files?.length ? withBase(page.html, id) : page.html;
    return new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': SANDBOX,
        'x-content-type-options': 'nosniff',
      },
    });
  }

  // 添付ファイル（画像・CSS・JS）
  const meta = findFile(page, path);
  const file = meta ? await getFile(id, meta.name) : null;
  if (!file) return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  return new Response(Buffer.from(file.data, 'base64'), {
    status: 200,
    headers: {
      'content-type': file.type,
      'cache-control': 'no-store', // 削除したらすぐ見えなくなるよう、キャッシュしない
      'content-security-policy': SANDBOX,
      'x-content-type-options': 'nosniff',
    },
  });
}
