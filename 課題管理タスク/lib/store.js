import { Redis } from '@upstash/redis';
import { randomBytes } from 'node:crypto';

// Upstash for Redis（Vercel Marketplace）が注入する環境変数を利用。
// 未設定の場合はローカル確認用のメモリ保存（再起動で消える）に切り替える。
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

export const usingMemory = !redis;

const TASKS_KEY = 'kadai:tasks'; // hash: taskId → Task(JSON)
const doneKey = (id) => `kadai:done:${id}`; // hash: 出席番号 → { name, at }

const mem = { tasks: new Map(), done: new Map() };

const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
const newId = () => randomBytes(8).toString('hex').slice(0, 12);

async function hgetallParsed(key) {
  const obj = (await redis.hgetall(key)) ?? {};
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, parse(v)]));
}

// ---- 課題 ----
// Task = { id, title, description, deadline(ISO|null), createdAt(ISO) }

export async function listTasks() {
  const tasks = redis ? Object.values(await hgetallParsed(TASKS_KEY)) : [...mem.tasks.values()];
  // 締切の近い順（締切なしは最後）、同じなら新しい順
  return tasks.sort((a, b) => {
    if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
    if (a.deadline) return -1;
    if (b.deadline) return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function getTask(id) {
  if (redis) {
    const raw = await redis.hget(TASKS_KEY, id);
    return raw ? parse(raw) : null;
  }
  return mem.tasks.get(id) ?? null;
}

export async function createTask({ title, description, deadline }) {
  const task = { id: newId(), title, description, deadline, createdAt: new Date().toISOString() };
  if (redis) await redis.hset(TASKS_KEY, { [task.id]: JSON.stringify(task) });
  else mem.tasks.set(task.id, task);
  return task;
}

export async function updateTask(id, { title, description, deadline }) {
  const current = await getTask(id);
  if (!current) return null;
  const task = { ...current, title, description, deadline };
  if (redis) await redis.hset(TASKS_KEY, { [id]: JSON.stringify(task) });
  else mem.tasks.set(id, task);
  return task;
}

export async function deleteTask(id) {
  if (redis) {
    const removed = await redis.hdel(TASKS_KEY, id);
    await redis.del(doneKey(id));
    return removed > 0;
  }
  mem.done.delete(id);
  return mem.tasks.delete(id);
}

// ---- 完了記録 ----

export async function setDone(taskId, no, name) {
  const record = { name, at: new Date().toISOString() };
  if (redis) await redis.hset(doneKey(taskId), { [String(no)]: JSON.stringify(record) });
  else {
    if (!mem.done.has(taskId)) mem.done.set(taskId, new Map());
    mem.done.get(taskId).set(String(no), record);
  }
  return record;
}

export async function unsetDone(taskId, no) {
  if (redis) await redis.hdel(doneKey(taskId), String(no));
  else mem.done.get(taskId)?.delete(String(no));
}

// 1人分: { taskId: { name, at } | null }
export async function doneOfStudent(taskIds, no) {
  const result = {};
  if (redis && taskIds.length) {
    const p = redis.pipeline();
    for (const id of taskIds) p.hget(doneKey(id), String(no));
    const rows = await p.exec();
    taskIds.forEach((id, i) => (result[id] = rows[i] ? parse(rows[i]) : null));
  } else {
    for (const id of taskIds) result[id] = mem.done.get(id)?.get(String(no)) ?? null;
  }
  return result;
}

// 課題1件分: { 出席番号: { name, at } }
export async function doneOfTask(taskId) {
  if (redis) return hgetallParsed(doneKey(taskId));
  return Object.fromEntries(mem.done.get(taskId) ?? []);
}
