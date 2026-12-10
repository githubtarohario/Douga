import { savePage, TTL_DAYS } from '../lib/store.js';
import { publicOrigin } from '../lib/origin.js';

const MAX_BYTES = 500 * 1024; // HTML 本体の上限 500KB
const MAX_FILES = 20; // 添付ファイル（画像・CSS・JS）の数
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 添付 1 つの上限 2MB
const MAX_TOTAL_BYTES = 3 * 1024 * 1024; // 添付の合計 3MB（Vercel の送信上限 4.5MB に収めるため）

// 受け付ける添付ファイルの種類（拡張子 → 配信時の Content-Type）
export const FILE_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif',
  css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
};
const DATA_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/x-icon', 'image/avif', 'text/css', 'text/javascript']);

// 添付ファイルを検査して { name, type, data, size } の配列にする（不正なら Error）
function checkFiles(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new Error('添付ファイルの形式が不正です');
  if (list.length > MAX_FILES) throw new Error(`添付ファイルは ${MAX_FILES} 個までです`);
  const seen = new Set();
  let total = 0;
  return list.map((f) => {
    const name = String(f?.name ?? '').split(/[\\/]/).pop().trim();
    const ext = name.split('.').pop().toLowerCase();
    if (!/^[^\u0000-\u001f<>:"|?*]{1,100}$/.test(name) || !FILE_TYPES[ext]) {
      throw new Error(`「${name || '(名前なし)'}」は添付できない種類のファイルです（画像・CSS・JS のみ）`);
    }
    if (seen.has(name.toLowerCase())) throw new Error(`「${name}」が 2 つあります`);
    seen.add(name.toLowerCase());
    const data = String(f?.data ?? '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw new Error(`「${name}」のデータが不正です`);
    const size = Math.floor((data.length * 3) / 4);
    if (size > MAX_FILE_BYTES) throw new Error(`「${name}」が大きすぎます（1 つ ${MAX_FILE_BYTES / 1024 / 1024}MB まで）`);
    total += size;
    if (total > MAX_TOTAL_BYTES) throw new Error(`添付ファイルの合計が大きすぎます（${MAX_TOTAL_BYTES / 1024 / 1024}MB まで）`);
    // 画像を縮小したときは中身の種類が変わる（例: photo.png の中身が JPEG）ので、送られた種類を優先する
    const sent = String(f?.type ?? '').split(';')[0];
    const type = DATA_TYPES.has(sent) && sent.startsWith('image/') && FILE_TYPES[ext].startsWith('image/') ? sent : FILE_TYPES[ext];
    return { name, type, data, size };
  });
}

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

  let files;
  try {
    files = checkFiles(body.files);
  } catch (err) {
    return json(400, { error: err.message });
  }

  const page = {
    id: newId(), name, title, size, date: new Date().toISOString(), html,
    files: files.map(({ name: n, type, size: s }) => ({ name: n, type, size: s })),
  };
  const meta = await savePage(page, files);
  // 末尾の / が大事: HTML の中の src="photo.png" が /v/<ID>/photo.png を指すようになる
  return json(201, { page: meta, url: `${publicOrigin(request)}/v/${page.id}/`, ttlDays: TTL_DAYS });
}
