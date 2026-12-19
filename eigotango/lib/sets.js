import { randomBytes } from 'node:crypto';
import { redis } from './redis.js';

// 問題セット
//  - 組み込みセット: data/ フォルダのCSV（中身は変更不可、公開/非公開だけ切り替え）
//  - 登録セット:     管理画面から登録。中身は Redis に保存
// 設定は1つのキーにまとめて保存する
//   flashcard:sets:config = { order: [id], enabled: { id: bool }, custom: { id: { label, count, updatedAt } } }
//   flashcard:set:<id>    = 項目の配列
export const BUILTIN = [
  { id: 'eiken_words', label: '英検準2級 英単語（単語→意味）', file: 'data/eiken_pre2.csv', count: 500 },
  { id: 'eiken_grammar', label: '英検準2級 文法・語法（4択問題）', file: 'data/eiken_pre2_questions.csv', count: 30 },
];

const CONFIG_KEY = 'flashcard:sets:config';
const itemsKey = (id) => `flashcard:set:${id}`;
export const ID_RULE = /^[a-z0-9_]{3,30}$/;

export async function loadConfig() {
  const c = (await redis.get(CONFIG_KEY)) || {};
  return { order: c.order || [], enabled: c.enabled || {}, custom: c.custom || {} };
}

const saveConfig = (c) => redis.set(CONFIG_KEY, c);

// すべてのセット（並び順どおり）。未設定の組み込みセットは公開扱い
export function listSets(c) {
  const all = [
    ...BUILTIN.map((b) => ({ ...b, builtin: true })),
    ...Object.entries(c.custom).map(([id, v]) => ({ id, ...v, builtin: false })),
  ];
  const pos = (id) => { const i = c.order.indexOf(id); return i < 0 ? 1e9 : i; };
  return all
    .map((s) => ({ ...s, enabled: c.enabled[s.id] ?? s.builtin }))
    .sort((a, b) => pos(a.id) - pos(b.id));
}

export async function getItems(id) {
  return (await redis.get(itemsKey(id))) || null;
}

export async function createSet(label, items) {
  const c = await loadConfig();
  const id = `set_${randomBytes(4).toString('hex')}`;
  await redis.set(itemsKey(id), items);
  c.custom[id] = { label, count: items.length, updatedAt: new Date().toISOString() };
  c.enabled[id] = true;
  c.order = [...listSets(c).map((s) => s.id).filter((x) => x !== id), id];
  await saveConfig(c);
  return id;
}

// { label?, enabled?, items? } を更新。見つからなければ false
export async function updateSet(id, { label, enabled, items }) {
  const c = await loadConfig();
  const builtin = BUILTIN.some((b) => b.id === id);
  if (!builtin && !c.custom[id]) return false;
  if (typeof enabled === 'boolean') c.enabled[id] = enabled;
  if (!builtin) {
    if (label) c.custom[id].label = label;
    if (items) {
      await redis.set(itemsKey(id), items);
      c.custom[id].count = items.length;
    }
    c.custom[id].updatedAt = new Date().toISOString();
  }
  await saveConfig(c);
  return true;
}

export async function moveSet(id, dir) {
  const c = await loadConfig();
  const ids = listSets(c).map((s) => s.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return false;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  c.order = ids;
  await saveConfig(c);
  return true;
}

export async function deleteSet(id) {
  const c = await loadConfig();
  if (!c.custom[id]) return false;
  delete c.custom[id];
  delete c.enabled[id];
  c.order = c.order.filter((x) => x !== id);
  await redis.del(itemsKey(id));
  await saveConfig(c);
  return true;
}
