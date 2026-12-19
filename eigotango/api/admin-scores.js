import { redis, SCORES_KEY, parseEntry } from '../lib/redis.js';
import { toRanking } from '../lib/ranking.js';
import { guard, json } from '../lib/auth.js';

// 管理者：全記録（最大500件）
export async function GET(request) {
  const denied = guard(request);
  if (denied) return denied;
  if (!redis) return json(503, { error: 'データベースが未設定です' });
  return json(200, { scores: toRanking(await redis.zrange(SCORES_KEY, 0, -1)) });
}

// 管理者：記録の削除 { ids: [...] } または { all: true }
export async function DELETE(request) {
  const denied = guard(request);
  if (denied) return denied;
  if (!redis) return json(503, { error: 'データベースが未設定です' });

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: '不正なリクエストです' });
  }

  if (body.all === true) {
    const count = await redis.zcard(SCORES_KEY);
    await redis.del(SCORES_KEY);
    return json(200, { removed: count });
  }

  const ids = new Set(Array.isArray(body.ids) ? body.ids.map(String).slice(0, 500) : []);
  if (!ids.size) return json(400, { error: '削除する記録を選んでください' });

  // メンバーはJSON文字列なので、元の文字列のまま zrem する
  const rows = await redis.zrange(SCORES_KEY, 0, -1);
  const targets = rows
    .map((r) => (typeof r === 'string' ? r : JSON.stringify(r)))
    .filter((s) => ids.has(parseEntry(s).id));
  const removed = targets.length ? await redis.zrem(SCORES_KEY, ...targets) : 0;
  return json(200, { removed });
}
