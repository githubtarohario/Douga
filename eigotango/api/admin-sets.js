import { redis } from '../lib/redis.js';
import { guard, json } from '../lib/auth.js';
import { normalizeItems, cleanLabel } from '../lib/items.js';
import { ID_RULE, loadConfig, listSets, getItems, createSet, updateSet, moveSet, deleteSet } from '../lib/sets.js';

async function readBody(request) {
  try { return await request.json(); } catch { return null; }
}

function check(request) {
  const denied = guard(request);
  if (denied) return denied;
  if (!redis) return json(503, { error: 'データベースが未設定です' });
  return null;
}

// 管理者：全セット一覧（非公開も含む）／ ?id=xxx でそのセットの中身
export async function GET(request) {
  const denied = check(request);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get('id');
  const sets = listSets(await loadConfig());
  if (!id) return json(200, { sets });
  const set = sets.find((s) => s.id === id);
  if (!set) return json(404, { error: '問題セットが見つかりません' });
  return json(200, { ...set, items: set.builtin ? null : (await getItems(id)) || [] });
}

// 管理者：新しいセットを登録 { label, items }
export async function POST(request) {
  const denied = check(request);
  if (denied) return denied;
  const body = await readBody(request);
  const label = cleanLabel(body?.label);
  if (!label) return json(400, { error: '問題セットの名前を入力してください' });
  const { items, error } = normalizeItems(body?.items);
  if (error) return json(400, { error });
  const id = await createSet(label, items);
  return json(201, { id, count: items.length });
}

// 管理者：更新 { id, label?, enabled?, items?, move?: -1|1 }
export async function PUT(request) {
  const denied = check(request);
  if (denied) return denied;
  const body = await readBody(request);
  const id = String(body?.id ?? '');
  if (!ID_RULE.test(id)) return json(400, { error: '不正なIDです' });

  if (body.move === -1 || body.move === 1) {
    return (await moveSet(id, body.move)) ? json(200, { ok: true }) : json(400, { error: 'これ以上移動できません' });
  }
  const patch = {};
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
  if (body.label !== undefined) {
    patch.label = cleanLabel(body.label);
    if (!patch.label) return json(400, { error: '問題セットの名前を入力してください' });
  }
  if (body.items !== undefined) {
    const { items, error } = normalizeItems(body.items);
    if (error) return json(400, { error });
    patch.items = items;
  }
  if (!(await updateSet(id, patch))) return json(404, { error: '問題セットが見つかりません' });
  return json(200, { ok: true, count: patch.items?.length });
}

// 管理者：登録セットを削除 { id }（組み込みセットは削除できない。非公開にする）
export async function DELETE(request) {
  const denied = check(request);
  if (denied) return denied;
  const body = await readBody(request);
  const id = String(body?.id ?? '');
  if (!ID_RULE.test(id)) return json(400, { error: '不正なIDです' });
  if (!(await deleteSet(id))) return json(400, { error: '組み込みの問題セットは削除できません（非公開にしてください）' });
  return json(200, { ok: true });
}
