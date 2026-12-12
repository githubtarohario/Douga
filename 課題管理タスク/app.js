// 生徒用ページ: 出席番号と名前を覚えておき、課題ごとに「完了」をつけたり取り消したりする
const $ = (id) => document.getElementById(id);
const STORE_KEY = 'kadai-user';

const toHalf = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

function loadUser() {
  try {
    const u = JSON.parse(localStorage.getItem(STORE_KEY));
    return u && u.no && u.name ? u : null;
  } catch {
    return null;
  }
}

let user = loadUser();
let tasks = [];

const fmt = (iso) =>
  new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

function showLogin() {
  $('board').hidden = true;
  $('changeUser').hidden = true;
  $('login').hidden = false;
  $('no').value = user?.no ?? '';
  $('name').value = user?.name ?? '';
  $('no').focus();
}

function showBoard() {
  $('login').hidden = true;
  $('board').hidden = false;
  $('changeUser').hidden = false;
  $('who').textContent = `出席番号 ${user.no}　${user.name} さん`;
  load();
}

$('loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const noText = toHalf($('no').value.trim());
  const name = $('name').value.replace(/\s+/g, '');
  const n = Number(noText);
  if (!/^\d{1,3}$/.test(noText) || n < 1) return ($('loginError').textContent = '出席番号は1〜999の数字で入力してください');
  if (!name) return ($('loginError').textContent = '名前を入力してください');
  $('loginError').textContent = '';
  user = { no: n, name };
  localStorage.setItem(STORE_KEY, JSON.stringify(user));
  showBoard();
});

$('changeUser').addEventListener('click', showLogin);

async function load() {
  try {
    const res = await fetch(`/api/tasks?no=${encodeURIComponent(user.no)}`, { cache: 'no-store' });
    if (!res.ok) throw new Error();
    tasks = (await res.json()).tasks;
    $('message').textContent = '';
    render();
  } catch {
    $('message').textContent = '課題を読み込めませんでした。通信状態を確認して、ページを開き直してください。';
  }
}

function render() {
  const now = Date.now();
  const list = $('tasks');
  list.replaceChildren();
  $('empty').hidden = tasks.length > 0;
  for (const t of tasks) {
    const over = t.deadline && new Date(t.deadline).getTime() < now;
    const li = document.createElement('li');
    li.className = 'task' + (t.done ? ' is-done' : '');

    const body = document.createElement('div');
    body.className = 'task-body';
    const h = document.createElement('h3');
    h.className = 'task-title';
    h.textContent = t.title;
    body.append(h);
    if (t.description) {
      const p = document.createElement('p');
      p.className = 'task-desc';
      p.textContent = t.description;
      body.append(p);
    }
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.append(t.deadline ? `締切 ${fmt(t.deadline)}` : '締切なし');
    if (t.done) {
      const late = t.deadline && t.done.at > t.deadline;
      meta.append(tag(late ? 'late' : 'ok', late ? '遅れて完了' : '完了'), `${fmt(t.done.at)}`);
    } else if (over) {
      meta.append(tag('over', '締切すぎ'));
    }
    body.append(meta);

    const btn = document.createElement('button');
    btn.className = 'check';
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(!!t.done));
    btn.setAttribute('aria-label', `${t.title} を${t.done ? '未完了に戻す' : '完了にする'}`);
    btn.textContent = t.done ? '✓ 完了' : '完了';
    btn.addEventListener('click', () => toggle(t, btn));

    li.append(body, btn);
    list.append(li);
  }
}

function tag(kind, text) {
  const s = document.createElement('span');
  s.className = `tag ${kind}`;
  s.textContent = text;
  return s;
}

async function toggle(task, btn) {
  const undo = !!task.done;
  if (undo && !confirm(`「${task.title}」の完了を取り消しますか？`)) return;
  btn.disabled = true;
  $('message').textContent = '';
  try {
    const res = await fetch('/api/done', {
      method: undo ? 'DELETE' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ taskId: task.id, no: user.no, name: user.name }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) {
      await load();
      $('message').textContent = data.error || 'この課題は削除されました';
      return;
    }
    if (!res.ok) throw new Error(data.error);
    task.done = data.done;
    render();
  } catch (err) {
    $('message').textContent = err.message || '保存できませんでした。もう一度押してください。';
    btn.disabled = false;
  }
}

// 別のタブから戻ってきたときに最新の状態にする
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && user && !$('board').hidden) load();
});

if (user) showBoard();
else showLogin();
