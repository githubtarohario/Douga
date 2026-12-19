import { redis } from '../lib/redis.js';
import { json } from '../lib/auth.js';
import { BUILTIN, ID_RULE, loadConfig, listSets, getItems } from '../lib/sets.js';

const pick = (s) => ({ id: s.id, label: s.label, count: s.count, ...(s.builtin ? { file: s.file } : {}) });

// GET /api/sets        … 公開中の問題セット一覧
// GET /api/sets?id=xxx … そのセットの中身（組み込みセットは file を返すのでCSVを直接読む）
export async function GET(request) {
  if (!redis) return json(200, { sets: BUILTIN.map((b) => pick({ ...b, builtin: true })) });
  const id = new URL(request.url).searchParams.get('id');
  const sets = listSets(await loadConfig()).filter((s) => s.enabled);

  if (!id) return json(200, { sets: sets.map(pick) });
  if (!ID_RULE.test(id)) return json(400, { error: '不正なIDです' });
  const set = sets.find((s) => s.id === id);
  if (!set) return json(404, { error: 'この問題セットは公開されていません' });
  if (set.builtin) return json(200, pick(set));
  return json(200, { ...pick(set), items: (await getItems(id)) || [] });
}
