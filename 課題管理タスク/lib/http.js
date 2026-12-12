export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

// 全角数字を半角にしてから出席番号（1〜999）として解釈する。不正なら null
export function parseNo(value) {
  const s = String(value ?? '').trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 999 ? n : null;
}

// 名前は空白（全角を含む）をすべて取り除いて保存する
export function parseName(value) {
  const s = String(value ?? '').replace(/\s+/g, '');
  return s.length >= 1 && s.length <= 30 ? s : null;
}

export const isTaskId = (id) => typeof id === 'string' && /^[a-z0-9]{8,20}$/.test(id);
