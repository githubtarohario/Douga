import { listTasks, createTask, updateTask, deleteTask, doneOfTask } from '../lib/store.js';
import { isAdmin, adminConfigured } from '../lib/auth.js';
import { json, readJson, isTaskId } from '../lib/http.js';

function guard(request) {
  if (!adminConfigured) return json(503, { error: '先生用パスワード（ADMIN_PASSWORD）が設定されていません' });
  if (!isAdmin(request)) return json(401, { error: 'パスワードが違います' });
  return null;
}

function parseTask(body) {
  const title = String(body.title ?? '').trim();
  const description = String(body.description ?? '').trim();
  if (!title || title.length > 100) return { error: 'タイトルを入力してください（100文字まで）' };
  if (description.length > 2000) return { error: '説明は2000文字までです' };
  let deadline = null;
  if (body.deadline) {
    const d = new Date(body.deadline);
    if (Number.isNaN(d.getTime())) return { error: '締切の日時が正しくありません' };
    deadline = d.toISOString();
  }
  return { title, description, deadline };
}

// 課題一覧と、課題ごとの完了者
export async function GET(request) {
  const denied = guard(request);
  if (denied) return denied;
  const tasks = await listTasks();
  const done = await Promise.all(tasks.map((t) => doneOfTask(t.id)));
  return json(200, { tasks: tasks.map((t, i) => ({ ...t, done: done[i] })) });
}

// 課題を作る { title, description, deadline }
export async function POST(request) {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return json(400, { error: '不正なリクエストです' });
  const t = parseTask(body);
  if (t.error) return json(400, { error: t.error });
  return json(201, { task: await createTask(t) });
}

// 課題を編集する { id, title, description, deadline }
export async function PUT(request) {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body || !isTaskId(body.id)) return json(400, { error: '不正なリクエストです' });
  const t = parseTask(body);
  if (t.error) return json(400, { error: t.error });
  const task = await updateTask(body.id, t);
  return task ? json(200, { task }) : json(404, { error: 'この課題は削除されました' });
}

// 課題を削除する { id }（完了記録もまとめて消える）
export async function DELETE(request) {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body || !isTaskId(body.id)) return json(400, { error: '不正なリクエストです' });
  const ok = await deleteTask(body.id);
  return ok ? json(200, { ok }) : json(404, { error: 'この課題は既に削除されています' });
}
