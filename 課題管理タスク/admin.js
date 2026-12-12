// 先生用ページ: 課題の作成・編集・削除と、課題ごとの完了者の一覧
const $ = (id) => document.getElementById(id);
const PASS_KEY = 'kadai-admin-pass';
let password = sessionStorage.getItem(PASS_KEY) || '';
let tasks = [];
let editingId = null;

const fmt = (iso) =>
  new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

// ISO 文字列 → datetime-local 入力欄の値（端末の時刻で表示）
function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function api(method, body) {
  const res = await fetch('/api/admin', {
    method,
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-admin-password': password },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    logout('パスワードが違います');
    throw new Error('');
  }
  if (!res.ok) throw new Error(data.error || '通信に失敗しました');
  return data;
}

function logout(msg = '') {
  password = '';
  sessionStorage.removeItem(PASS_KEY);
  $('panel').hidden = true;
  $('logout').hidden = true;
  $('login').hidden = false;
  $('loginError').textContent = msg;
  $('password').value = '';
  $('password').focus();
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  password = $('password').value;
  if (!password) return;
  try {
    await load();
    sessionStorage.setItem(PASS_KEY, password);
    $('login').hidden = true;
    $('panel').hidden = false;
    $('logout').hidden = false;
  } catch (err) {
    if (err.message) $('loginError').textContent = err.message;
  }
});

$('logout').addEventListener('click', () => logout());
$('reload').addEventListener('click', () => load().catch(showError));

function showError(err) {
  if (err.message) $('message').textContent = err.message;
}

async function load() {
  const data = await api('GET');
  tasks = data.tasks;
  $('message').textContent = '';
  render();
}

// ---- 課題フォーム ----
function resetForm() {
  editingId = null;
  $('taskForm').reset();
  $('formTitle').textContent = '課題を追加';
  $('saveBtn').textContent = '追加する';
  $('cancelEdit').hidden = true;
  $('formError').textContent = '';
}

function startEdit(t) {
  editingId = t.id;
  $('title').value = t.title;
  $('description').value = t.description;
  $('deadline').value = t.deadline ? toLocalInput(t.deadline) : '';
  $('formTitle').textContent = '課題を編集';
  $('saveBtn').textContent = '保存する';
  $('cancelEdit').hidden = false;
  $('formError').textContent = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  $('title').focus();
}

$('cancelEdit').addEventListener('click', resetForm);

$('taskForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = $('title').value.trim();
  if (!title) return ($('formError').textContent = 'タイトルを入力してください');
  const dl = $('deadline').value;
  const body = {
    title,
    description: $('description').value.trim(),
    // 入力欄は端末の時刻なので、ここで ISO（UTC）に直して送る
    deadline: dl ? new Date(dl).toISOString() : null,
  };
  $('saveBtn').disabled = true;
  try {
    if (editingId) await api('PUT', { id: editingId, ...body });
    else await api('POST', body);
    resetForm();
    await load();
  } catch (err) {
    if (err.message) $('formError').textContent = err.message;
  } finally {
    $('saveBtn').disabled = false;
  }
});

async function remove(t) {
  const n = Object.keys(t.done).length;
  if (!confirm(`「${t.title}」を削除しますか？\n完了記録（${n}人分）も消え、元に戻せません。`)) return;
  try {
    await api('DELETE', { id: t.id });
    if (editingId === t.id) resetForm();
    await load();
  } catch (err) {
    showError(err);
    load().catch(() => {});
  }
}

// ---- 一覧 ----
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// 完了した最大の出席番号までで、抜けている番号（未提出の目安）
function missingNumbers(nos) {
  if (!nos.length) return [];
  const set = new Set(nos);
  const out = [];
  for (let i = 1; i <= Math.max(...nos); i++) if (!set.has(i)) out.push(i);
  return out;
}

function render() {
  const box = $('tasks');
  box.replaceChildren();
  $('empty').hidden = tasks.length > 0;
  for (const t of tasks) {
    const rows = Object.entries(t.done)
      .map(([no, r]) => ({ no: Number(no), ...r, late: !!(t.deadline && r.at > t.deadline) }))
      .sort((a, b) => a.no - b.no);
    const card = el('article', 'a-task');

    const head = el('div', 'a-head');
    const left = el('div');
    left.append(el('h3', '', t.title));
    const meta = el('p', 'meta');
    meta.append(t.deadline ? `締切 ${fmt(t.deadline)}` : '締切なし');
    if (t.deadline && new Date(t.deadline) < new Date()) meta.append(tagEl('over', '締切すぎ'));
    left.append(meta);

    const right = el('div');
    const count = el('div', 'count', String(rows.length));
    count.append(el('small', '', ' 人完了'));
    const lateCount = rows.filter((r) => r.late).length;
    if (lateCount) count.append(el('small', '', `（うち遅れ ${lateCount}）`));
    const actions = el('div', 'a-actions');
    const edit = el('button', 'secondary small', '編集');
    edit.type = 'button';
    edit.addEventListener('click', () => startEdit(t));
    const del = el('button', 'secondary small danger', '削除');
    del.type = 'button';
    del.addEventListener('click', () => remove(t));
    actions.append(edit, del);
    right.append(count, actions);
    head.append(left, right);
    card.append(head);

    if (t.description) card.append(el('p', 'task-desc', t.description));

    const miss = missingNumbers(rows.map((r) => r.no));
    if (miss.length) card.append(el('p', 'missing', `抜けている番号（未提出の目安）: ${miss.join(', ')}`));

    if (rows.length) {
      const det = el('details');
      det.append(el('summary', '', '完了した生徒を見る'));
      const wrap = el('div', 'table-wrap');
      const table = el('table');
      const thead = el('tr');
      for (const h of ['番号', '名前', '完了日時', '']) thead.append(el('th', '', h));
      table.append(thead);
      for (const r of rows) {
        const tr = el('tr');
        tr.append(el('td', '', String(r.no)), el('td', '', r.name), el('td', '', fmt(r.at)));
        const td = el('td');
        if (r.late) td.append(tagEl('late', '遅れ'));
        tr.append(td);
        table.append(tr);
      }
      wrap.append(table);
      det.append(wrap);
      card.append(det);
    }
    box.append(card);
  }
}

function tagEl(kind, text) {
  return el('span', `tag ${kind}`, text);
}

if (password) {
  load()
    .then(() => {
      $('panel').hidden = false;
      $('logout').hidden = false;
    })
    .catch(() => logout());
} else {
  logout();
}
