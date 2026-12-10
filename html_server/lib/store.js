import { Redis } from '@upstash/redis';

// Upstash for Redis（Vercel Marketplace）が注入する環境変数を利用。
// 未設定の場合はローカル確認用のメモリ保存（再起動で消える）に切り替える。
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

const LIST_KEY = 'html:list';
const pageKey = (id) => `html:page:${id}`;
const fileKey = (id, name) => `html:file:${id}:${name}`;
export const TTL_DAYS = 30;
const TTL_SEC = TTL_DAYS * 24 * 60 * 60;
const MAX_LIST = 300;

const mem = { pages: new Map(), list: [], files: new Map() };

export const usingMemory = !redis;

// page.files = [{ name, type, size }]、files = [{ name, type, data(base64) }]
export async function savePage(page, files = []) {
  const meta = { id: page.id, name: page.name, title: page.title, size: page.size, date: page.date, files: files.length };
  if (redis) {
    for (const f of files) {
      await redis.set(fileKey(page.id, f.name), JSON.stringify({ type: f.type, data: f.data }), { ex: TTL_SEC });
    }
    await redis.set(pageKey(page.id), JSON.stringify(page), { ex: TTL_SEC });
    await redis.lpush(LIST_KEY, JSON.stringify(meta));
    await redis.ltrim(LIST_KEY, 0, MAX_LIST - 1);
  } else {
    for (const f of files) mem.files.set(fileKey(page.id, f.name), { type: f.type, data: f.data });
    mem.pages.set(page.id, page);
    mem.list.unshift(meta);
    mem.list.length = Math.min(mem.list.length, MAX_LIST);
  }
  return meta;
}

export async function getPage(id) {
  if (redis) {
    const raw = await redis.get(pageKey(id));
    if (!raw) return null;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  }
  return mem.pages.get(id) ?? null;
}

// 添付ファイル（画像など）を取得 → { type, data(base64) } または null
export async function getFile(id, name) {
  if (redis) {
    const raw = await redis.get(fileKey(id, name));
    if (!raw) return null;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  }
  return mem.files.get(fileKey(id, name)) ?? null;
}

export async function listPages(limit = 100) {
  const rows = redis ? await redis.lrange(LIST_KEY, 0, limit - 1) : mem.list.slice(0, limit);
  const metas = rows.map((r) => (typeof r === 'string' ? JSON.parse(r) : r));
  const cutoff = Date.now() - TTL_SEC * 1000;
  return metas.filter((m) => new Date(m.date).getTime() > cutoff);
}

// 指定した ID のページを削除（本体と一覧の両方）
export async function deletePages(ids) {
  const target = new Set(ids);
  if (!target.size) return 0;
  let removed = 0;
  if (redis) {
    const rows = await redis.lrange(LIST_KEY, 0, -1);
    for (const row of rows) {
      const meta = typeof row === 'string' ? JSON.parse(row) : row;
      if (target.has(meta.id)) {
        removed += await redis.lrem(LIST_KEY, 0, typeof row === 'string' ? row : JSON.stringify(row));
      }
    }
    const keys = [];
    for (const id of target) {
      const page = await getPage(id);
      for (const f of page?.files ?? []) keys.push(fileKey(id, f.name));
      keys.push(pageKey(id));
    }
    await redis.del(...keys);
  } else {
    const before = mem.list.length;
    mem.list = mem.list.filter((m) => !target.has(m.id));
    removed = before - mem.list.length;
    for (const id of target) {
      for (const f of mem.pages.get(id)?.files ?? []) mem.files.delete(fileKey(id, f.name));
      mem.pages.delete(id);
    }
  }
  return removed;
}
