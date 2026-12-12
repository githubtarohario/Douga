import { getTask, setDone, unsetDone } from '../lib/store.js';
import { json, readJson, parseNo, parseName, isTaskId } from '../lib/http.js';

async function parseBody(request, needName) {
  const body = await readJson(request);
  if (!body) return { error: json(400, { error: '不正なリクエストです' }) };
  if (!isTaskId(body.taskId)) return { error: json(400, { error: '課題の指定が正しくありません' }) };
  const no = parseNo(body.no);
  if (!no) return { error: json(400, { error: '出席番号は1〜999の数字で入力してください' }) };
  const name = needName ? parseName(body.name) : '';
  if (needName && !name) return { error: json(400, { error: '名前を入力してください（30文字まで）' }) };
  if (!(await getTask(body.taskId))) return { error: json(404, { error: 'この課題は削除されました' }) };
  return { taskId: body.taskId, no, name };
}

// 完了にする { taskId, no, name }
export async function POST(request) {
  const r = await parseBody(request, true);
  if (r.error) return r.error;
  const record = await setDone(r.taskId, r.no, r.name);
  return json(200, { done: record });
}

// 完了を取り消す { taskId, no }
export async function DELETE(request) {
  const r = await parseBody(request, false);
  if (r.error) return r.error;
  await unsetDone(r.taskId, r.no);
  return json(200, { done: null });
}
