import { savePage, listPages, TTL_DAYS } from '../lib/store.js';

const MAX_BYTES = 500 * 1024; // 500KB

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);

function newId() {
  // 推測されにくい 10 文字の ID
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim() : '';
}

// 一覧を取得
export async function GET() {
  return json(200, { pages: await listPages(), ttlDays: TTL_DAYS });
}

// HTML をアップロード
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: '不正なリクエストです' });
  }

  const html = typeof body.html === 'string' ? body.html : '';
  const size = new TextEncoder().encode(html).length;
  if (!html.trim()) return json(400, { error: 'HTML が空です' });
  if (size > MAX_BYTES) return json(413, { error: `ファイルが大きすぎます（上限 ${MAX_BYTES / 1024}KB）` });

  const name = clean(body.name, 30);
  if (!name) return json(400, { error: '名前を入力してください' });
  const title = clean(body.title, 60) || clean(extractTitle(html), 60) || '(タイトルなし)';

  const page = { id: newId(), name, title, size, date: new Date().toISOString(), html };
  const meta = await savePage(page);
  return json(201, { page: meta, url: `/v/${page.id}` });
}
