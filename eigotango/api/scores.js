import { redis, SCORES_KEY as KEY } from '../lib/redis.js';
import { json } from '../lib/auth.js';
import { currentUser } from '../lib/users.js';
import { percent, toRanking } from '../lib/ranking.js';

const KEEP = 500;          // 保持する上位件数
const LIMIT = 100;         // 返す件数
const MAX_TOTAL = 30;      // 1回の最大出題数

function toInt(v, max) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

const ranking = async () => toRanking(await redis.zrange(KEY, 0, -1));

export async function GET() {
  if (!redis) return json(503, { error: 'データベースが未設定です' });
  return json(200, { scores: (await ranking()).slice(0, LIMIT) });
}

export async function POST(request) {
  if (!redis) return json(503, { error: 'データベースが未設定です' });
  const user = await currentUser(request);
  if (!user) return json(401, { error: 'ログインしてください' });

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: '不正なリクエストです' });
  }

  const total = toInt(body.total, MAX_TOTAL);
  const correct = toInt(body.correct, MAX_TOTAL);
  const source = String(body.source ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 40);
  if (!total || correct === null || correct > total) {
    return json(400, { error: '得点が不正です' });
  }
  const score = percent(correct, total); // 得点は送られてきた値を使わず、サーバーで計算する

  // 名前はログイン中のアカウントのものを使う（他人の名前では登録できない）
  const entry = {
    id: crypto.randomUUID(), userId: user.id, name: user.name,
    score, correct, total, source, date: new Date().toISOString(),
  };
  const member = JSON.stringify(entry);
  await redis.zadd(KEY, { score, member });
  await redis.zremrangebyrank(KEY, 0, -(KEEP + 1));

  const rank = (await ranking()).find((r) => r.id === entry.id)?.rank ?? null;
  return json(201, { entry, rank });
}
