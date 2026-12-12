import { listTasks, doneOfStudent } from '../lib/store.js';
import { json, parseNo } from '../lib/http.js';

// 生徒用: 課題一覧。?no=出席番号 を付けると、その生徒の完了状況も返す
export async function GET(request) {
  const no = parseNo(new URL(request.url).searchParams.get('no'));
  const tasks = await listTasks();
  const done = no ? await doneOfStudent(tasks.map((t) => t.id), no) : {};
  return json(200, {
    now: new Date().toISOString(),
    tasks: tasks.map((t) => ({ ...t, done: done[t.id] ?? null })),
  });
}
