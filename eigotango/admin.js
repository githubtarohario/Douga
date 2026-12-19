'use strict';

const $ = (id) => document.getElementById(id);
const KEY_AUTH = 'flashcard.admin';   // ログイン情報（タブを閉じると消える sessionStorage）

let auth = null;        // { user, pass }
let scores = [];        // サーバーの全記録
let words = [];         // 編集中のセットの項目
let dirty = false;      // 未保存の変更
let sets = [];          // 全問題セット
let editing = null;     // 編集中のセット
let editIndex = -1;     // 書き換え中の項目（-1 なら追加）
let addFile = null;     // 新規登録用に選んだCSVの中身

// ===== API =====
async function api(path, method = 'GET', body) {
  const headers = { 'x-admin-user': auth.user, 'x-admin-password': auth.pass };
  if (body) headers['content-type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { logout('ユーザーIDまたはパスワードが違います'); throw new Error('unauthorized'); }
  if (!res.ok) throw new Error(data.error || `エラー (${res.status})`);
  return data;
}

// ===== ログイン =====
async function login(user, pass) {
  auth = { user, pass };
  await api('/api/admin-scores').then((d) => { scores = d.scores; });
  sessionStorage.setItem(KEY_AUTH, JSON.stringify(auth));
  $('admin-nav').hidden = false;
  showView('scores');
  drawScores();
  loadSets();
  reloadUsers();
}

function logout(message = '') {
  auth = null;
  sessionStorage.removeItem(KEY_AUTH);
  $('admin-nav').hidden = true;
  $('login-pass').value = '';
  $('login-error').textContent = message;
  showView('login');
}

function showView(name) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $(`view-${name}`).classList.add('active');
  document.querySelectorAll('.tab[data-view]').forEach((t) =>
    t.classList.toggle('active', t.dataset.view === name));
}

function formatDate(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function cells(tr, values) {
  values.forEach((v) => {
    const td = document.createElement('td');
    if (v instanceof Node) td.appendChild(v); else td.textContent = v;
    tr.appendChild(td);
  });
}

// ===== ランキング管理 =====
async function reloadScores() {
  $('score-status').textContent = '読み込み中…';
  try {
    scores = (await api('/api/admin-scores')).scores;
    drawScores();
  } catch (e) {
    if (auth) $('score-status').textContent = e.message;
  }
}

function filteredScores() {
  const f = $('score-filter').value.trim();
  return scores.filter((s) => !f || s.name.includes(f));
}

function drawScores() {
  const list = filteredScores();
  $('score-status').textContent = `全 ${scores.length} 件` + (list.length !== scores.length ? `（表示 ${list.length} 件）` : '');
  const tbody = $('score-list');
  tbody.innerHTML = '';
  if (!list.length) tbody.innerHTML = '<tr><td colspan="7">記録がありません</td></tr>';
  list.forEach((s) => {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = s.id;
    cb.className = 'score-check';
    const tr = document.createElement('tr');
    cells(tr, [cb, s.rank, s.name, s.userId || '-', s.score, `${s.correct}/${s.total}`, formatDate(s.date)]);
    tbody.appendChild(tr);
  });
  $('score-check-all').checked = false;
  updateDeleteButton();
}

function checkedIds() {
  return [...document.querySelectorAll('.score-check:checked')].map((c) => c.value);
}

function updateDeleteButton() {
  const n = checkedIds().length;
  $('score-delete').disabled = n === 0;
  $('score-delete').textContent = n ? `選んだ記録を削除（${n}件）` : '選んだ記録を削除';
}

async function deleteScores(body, message) {
  if (!confirm(message)) return;
  try {
    const { removed } = await api('/api/admin-scores', 'DELETE', body);
    await reloadScores();
    $('score-status').textContent += ` ／ ${removed} 件削除しました`;
  } catch (e) {
    if (auth) alert(e.message);
  }
}

// ===== ユーザー管理 =====
let users = [];

async function reloadUsers() {
  $('user-status').textContent = '読み込み中…';
  try {
    users = (await api('/api/admin-users')).users;
    drawUsers();
  } catch (e) {
    if (auth) $('user-status').textContent = e.message;
  }
}

function drawUsers() {
  const f = $('user-filter').value.trim().toLowerCase();
  const list = users.filter((u) => !f || u.id.toLowerCase().includes(f) || u.name.toLowerCase().includes(f));
  $('user-status').textContent = `全 ${users.length} 人` + (list.length !== users.length ? `（表示 ${list.length} 人）` : '');
  const tbody = $('user-list');
  tbody.innerHTML = '';
  if (!list.length) tbody.innerHTML = '<tr><td colspan="5">ユーザーがいません</td></tr>';
  list.forEach((u) => {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = u.id;
    cb.className = 'user-check';
    const btn = document.createElement('button');
    btn.textContent = 'パスワード再設定';
    btn.dataset.reset = u.id;
    const tr = document.createElement('tr');
    cells(tr, [cb, u.id, u.name, formatDate(u.createdAt), btn]);
    tbody.appendChild(tr);
  });
  $('user-check-all').checked = false;
  updateUserDeleteButton();
}

function checkedUserIds() {
  return [...document.querySelectorAll('.user-check:checked')].map((c) => c.value);
}

function updateUserDeleteButton() {
  const n = checkedUserIds().length;
  $('user-delete').disabled = n === 0;
  $('user-delete').textContent = n ? `選んだユーザーを削除（${n}人）` : '選んだユーザーを削除';
}

// ===== 問題セット管理 =====
async function loadSets() {
  $('sets-status').textContent = '読み込み中…';
  try {
    sets = (await api('/api/admin-sets')).sets;
    drawSets();
  } catch (e) {
    if (auth) $('sets-status').textContent = e.message;
  }
}

function drawSets() {
  const open = sets.filter((x) => x.enabled).length;
  $('sets-status').textContent = `全 ${sets.length} セット（公開中 ${open}）` +
    (open ? '' : '　※公開中のセットがないため、アプリで出題できません');
  const tbody = $('set-list');
  tbody.innerHTML = '';
  sets.forEach((x, i) => {
    const tr = document.createElement('tr');
    if (editing?.id === x.id) tr.className = 'me';
    const order = document.createElement('span');
    order.className = 'btn-group';
    order.append(btn('↑', { move: -1, id: x.id }, i === 0), btn('↓', { move: 1, id: x.id }, i === sets.length - 1));
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = x.enabled;
    cb.dataset.toggle = x.id;
    const ops = document.createElement('span');
    ops.className = 'btn-group';
    ops.append(btn(x.builtin ? '中身を見る' : '編集', { edit: x.id }), btn('CSV保存', { export: x.id }));
    if (!x.builtin) ops.append(btn('削除', { del: x.id }));
    cells(tr, [order, x.label, x.builtin ? '組み込み' : '登録', x.count ?? '-', cb, ops]);
    tbody.appendChild(tr);
  });
}

function btn(text, data, disabled = false) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.disabled = disabled;
  Object.entries(data).forEach(([k, v]) => { b.dataset[k] = v; });
  return b;
}

// セットの中身を取得（組み込みセットはCSVファイルを読む）
async function fetchSetItems(set) {
  const data = await api(`/api/admin-sets?id=${encodeURIComponent(set.id)}`);
  if (data.items) return data.items;
  const text = await fetch(set.file, { cache: 'no-cache' }).then((r) => r.text());
  return parseCSV(text);
}

async function openEditor(id) {
  if (dirty && !confirm('編集中のセットに未保存の変更があります。破棄して開きますか？')) return;
  const set = sets.find((x) => x.id === id);
  if (!set) return;
  try {
    const items = await fetchSetItems(set);
    editing = set;
    dirty = false;
    resetItemForms();
    $('editor').hidden = false;
    $('editor').classList.toggle('readonly', set.builtin);
    $('editor-title').textContent = `${set.builtin ? '中身を見る' : '編集'}：${set.label}`;
    $('editor-label').value = set.label;
    $('editor-label').disabled = set.builtin;
    $('editor-readonly').hidden = !set.builtin;
    $('word-filter').value = '';
    setWords(items, false);
    $('words-status').textContent = `${items.length}件` + (set.updatedAt ? `（最終更新 ${formatDate(set.updatedAt)}）` : '');
    drawSets();
    $('editor').scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    if (auth) alert(e.message);
  }
}

function closeEditor() {
  if (dirty && !confirm('未保存の変更があります。破棄して閉じますか？')) return;
  dirty = false;
  editing = null;
  $('editor').hidden = true;
  drawSets();
}

function setWords(list, changed = true) {
  words = list;
  if (changed) {
    dirty = true;
    $('words-status').textContent = `編集中：${words.length}件`;
  }
  $('words-dirty').hidden = !dirty;
  updateSaveButton();
  drawWords();
}

function updateSaveButton() {
  const renamed = editing && !editing.builtin && $('editor-label').value.trim() !== editing.label;
  $('words-save').disabled = !editing || editing.builtin || !(dirty || renamed);
}

function drawWords() {
  const f = $('word-filter').value.trim().toLowerCase();
  const tbody = $('word-list');
  tbody.innerHTML = '';
  const readonly = editing?.builtin;
  let shown = 0;
  words.forEach((w, i) => {
    const d = describeItem(w);
    const text = (d.prompt + ' ' + (isQuestion(w) ? w.choices.join(' ') : d.answer) + ' ' + (w.page || '')).toLowerCase();
    if (f && !text.includes(f)) return;
    if (++shown > 1000) return; // 表示は1000件まで（検索で絞り込める）
    const tr = document.createElement('tr');
    if (i === editIndex) tr.className = 'me';
    const answerText = isQuestion(w)
      ? w.choices.map((c, k) => `${k + 1}. ${c}`).join(' ／ ') + `　→ 正解 ${w.answer + 1}` + (w.ex ? `（${w.ex}）` : '')
      : d.answer;
    const ops = document.createElement('span');
    ops.className = 'btn-group';
    if (!readonly) ops.append(btn('修正', { fix: i }), btn('削除', { i }));
    cells(tr, [i + 1, d.prompt, answerText, w.page || '', ops]);
    tbody.appendChild(tr);
  });
}

async function saveWords() {
  if (!editing || editing.builtin) return;
  const label = $('editor-label').value.trim();
  if (!label) { alert('問題セットの名前を入力してください'); return; }
  if (!words.length) { alert('問題が1つもありません'); return; }
  if (!confirm(`「${label}」を ${words.length}件で保存します。公開中ならすぐにアプリに反映されます。よろしいですか？`)) return;
  try {
    await api('/api/admin-sets', 'PUT', { id: editing.id, label, items: words });
    dirty = false;
    await loadSets();
    editing = sets.find((x) => x.id === editing.id) || null;
    $('editor-title').textContent = `編集：${label}`;
    setWords(words, false);
    $('words-status').textContent = `保存しました：${words.length}件`;
  } catch (e) {
    if (auth) alert(e.message);
  }
}

// 項目の追加・修正フォーム
function resetItemForms() {
  editIndex = -1;
  $('word-add-form').reset();
  $('question-add-form').reset();
  $('item-form-title').textContent = '単語を追加';
  $('word-add-form').querySelector('button').textContent = '追加';
  $('question-add-form').querySelector('button').textContent = '追加';
  $('editing-note').hidden = true;
}

function startFix(i) {
  const w = words[i];
  resetItemForms();
  editIndex = i;
  $('editing-note').hidden = false;
  $('editing-note').textContent = `${i + 1}番を修正中です。内容を変えて「修正」を押してください（やめるときは Esc）。`;
  if (isQuestion(w)) {
    $('question-form-box').open = true;
    $('qa-q').value = w.q;
    ['qa-c1', 'qa-c2', 'qa-c3', 'qa-c4'].forEach((id, k) => { $(id).value = w.choices[k] || ''; });
    $('qa-answer').value = String(w.answer + 1);
    $('qa-ex').value = w.ex || '';
    $('qa-page').value = w.page || '';
    $('question-add-form').querySelector('button').textContent = '修正';
    $('qa-q').focus();
  } else {
    $('item-form-title').textContent = '単語を修正';
    $('word-en').value = w.en;
    $('word-ja').value = w.ja;
    $('word-page').value = w.page || '';
    $('word-add-form').querySelector('button').textContent = '修正';
    $('word-en').focus();
  }
  drawWords();
}

function putItem(item) {
  const list = words.slice();
  if (editIndex >= 0) list[editIndex] = item; else list.push(item);
  resetItemForms();
  setWords(list);
}

window.addEventListener('beforeunload', (e) => {
  if (dirty) { e.preventDefault(); e.returnValue = ''; }
});

// ===== イベント =====
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-error').textContent = '';
  try {
    await login($('login-user').value.trim(), $('login-pass').value);
  } catch (err) {
    if (err.message !== 'unauthorized') logout(err.message);
  }
});
$('logout-btn').addEventListener('click', () => {
  if (dirty && !confirm('未保存の単語の変更があります。ログアウトしますか？')) return;
  dirty = false;
  logout();
});
document.querySelectorAll('.tab[data-view]').forEach((t) =>
  t.addEventListener('click', () => showView(t.dataset.view)));

$('score-filter').addEventListener('input', drawScores);
$('score-reload').addEventListener('click', reloadScores);
$('score-list').addEventListener('change', updateDeleteButton);
$('score-check-all').addEventListener('change', (e) => {
  document.querySelectorAll('.score-check').forEach((c) => { c.checked = e.target.checked; });
  updateDeleteButton();
});
$('score-delete').addEventListener('click', () => {
  const ids = checkedIds();
  deleteScores({ ids }, `選んだ ${ids.length} 件の記録を削除します。元に戻せません。よろしいですか？`);
});
$('score-delete-all').addEventListener('click', () =>
  deleteScores({ all: true }, 'ランキングの全記録を削除します。元に戻せません。よろしいですか？'));
$('score-export').addEventListener('click', () => {
  const rows = filteredScores().map((s) =>
    [s.rank, s.name, s.score, s.correct, s.total, s.source || '', formatDate(s.date)]);
  downloadCSV('ranking.csv', toCSV(['rank', 'name', 'score', 'correct', 'total', 'data', 'date'], rows));
});

$('user-filter').addEventListener('input', drawUsers);
$('user-reload').addEventListener('click', reloadUsers);
$('user-check-all').addEventListener('change', (e) => {
  document.querySelectorAll('.user-check').forEach((c) => { c.checked = e.target.checked; });
  updateUserDeleteButton();
});
$('user-list').addEventListener('change', updateUserDeleteButton);
$('user-list').addEventListener('click', async (e) => {
  const id = e.target.dataset.reset;
  if (!id) return;
  const password = prompt(`${id} の新しいパスワード（4文字以上）`);
  if (password === null) return;
  try {
    await api('/api/admin-users', 'PUT', { id, password });
    alert(`${id} のパスワードを再設定しました`);
  } catch (err) {
    if (auth) alert(err.message);
  }
});
$('user-delete').addEventListener('click', async () => {
  const ids = checkedUserIds();
  if (!confirm(`選んだ ${ids.length} 人のユーザーを削除します。元に戻せません。よろしいですか？`)) return;
  try {
    const { removed } = await api('/api/admin-users', 'DELETE', { ids });
    await reloadUsers();
    $('user-status').textContent += ` ／ ${removed} 人削除しました`;
  } catch (err) {
    if (auth) alert(err.message);
  }
});

// 問題セット一覧
$('set-list').addEventListener('change', async (e) => {
  const id = e.target.dataset.toggle;
  if (!id) return;
  try {
    await api('/api/admin-sets', 'PUT', { id, enabled: e.target.checked });
    await loadSets();
  } catch (err) {
    e.target.checked = !e.target.checked;
    if (auth) alert(err.message);
  }
});
$('set-list').addEventListener('click', async (e) => {
  const d = e.target.dataset;
  try {
    if (d.move) {
      await api('/api/admin-sets', 'PUT', { id: d.id, move: Number(d.move) });
      await loadSets();
    } else if (d.edit) {
      await openEditor(d.edit);
    } else if (d.export) {
      const set = sets.find((x) => x.id === d.export);
      downloadCSV(`${set.label}.csv`, itemsToCSV(await fetchSetItems(set)));
    } else if (d.del) {
      const set = sets.find((x) => x.id === d.del);
      if (!confirm(`問題セット「${set.label}」（${set.count}件）を削除します。元に戻せません。よろしいですか？`)) return;
      await api('/api/admin-sets', 'DELETE', { id: d.del });
      if (editing?.id === d.del) { dirty = false; editing = null; $('editor').hidden = true; }
      await loadSets();
    }
  } catch (err) {
    if (auth) alert(err.message);
  }
});

// 新しいセットの登録
$('set-add-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  addFile = null;
  $('set-add-file-name').textContent = '';
  if (!file) return;
  const list = parseCSV(await file.text());
  if (!list.length) { alert('問題を読み込めませんでした。CSVの形式を確認してください。'); return; }
  addFile = list;
  if (!$('set-add-label').value.trim()) $('set-add-label').value = file.name.replace(/\.csv$/i, '').slice(0, 40);
  $('set-add-file-name').textContent = `${file.name}：${list.some(isQuestion) ? '問題形式' : '単語形式'} ${list.length}件` +
    (list.skipped ? `（形式が正しくない ${list.skipped}行は読み飛ばします）` : '');
});
$('set-add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!addFile) { alert('CSVファイルを選んでください'); return; }
  const label = $('set-add-label').value.trim();
  try {
    const { id, count } = await api('/api/admin-sets', 'POST', { label, items: addFile });
    addFile = null;
    $('set-add-form').reset();
    $('set-add-file-name').textContent = `「${label}」を ${count}件で登録し、公開しました`;
    await loadSets();
    await openEditor(id);
  } catch (err) {
    if (auth) alert(err.message);
  }
});

// 編集画面
$('words-save').addEventListener('click', saveWords);
$('editor-label').addEventListener('input', updateSaveButton);
$('editor-close').addEventListener('click', closeEditor);
$('editor-copy').addEventListener('click', async () => {
  if (!editing || !words.length) return;
  const label = `${editing.label}（コピー）`.slice(0, 40);
  if (!confirm(`「${label}」として新しい問題セットを登録します（公開状態で登録されます）。`)) return;
  try {
    const { id } = await api('/api/admin-sets', 'POST', { label, items: words });
    dirty = false;
    await loadSets();
    await openEditor(id);
  } catch (err) {
    if (auth) alert(err.message);
  }
});
$('words-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || !editing || editing.builtin) return;
  const list = parseCSV(await file.text());
  if (!list.length) { alert('問題を読み込めませんでした。CSVの形式を確認してください。'); return; }
  const kind = list.some(isQuestion) ? '問題形式' : '単語形式';
  if (!confirm(`${file.name} の ${list.length}件（${kind}）で中身を置き換えます` +
    (list.skipped ? `（形式が正しくない ${list.skipped}行は読み飛ばします）` : '') + '。「保存」を押すまでは反映されません。')) return;
  resetItemForms();
  setWords(list);
});
$('words-export').addEventListener('click', () => {
  if (editing) downloadCSV(`${editing.label}.csv`, itemsToCSV(words));
});
$('word-add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const en = $('word-en').value.trim();
  const ja = $('word-ja').value.trim();
  if (!en || !ja) return;
  if (editIndex < 0 && words.some((w) => !isQuestion(w) && w.en.toLowerCase() === en.toLowerCase()) &&
      !confirm(`「${en}」はすでに登録されています。追加しますか？`)) return;
  const page = $('word-page').value.trim();
  putItem(page ? { en, ja, page } : { en, ja });
  $('word-en').focus();
});
$('question-add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('qa-q').value.trim();
  const choices = ['qa-c1', 'qa-c2', 'qa-c3', 'qa-c4'].map((id) => $(id).value.trim()).filter(Boolean);
  const answer = Number($('qa-answer').value) - 1;
  if (!q || choices.length < 2) { alert('問題文と、選択肢を2つ以上入力してください'); return; }
  if (answer >= choices.length) { alert('正解の番号に対応する選択肢が入力されていません'); return; }
  const item = { q, choices, answer };
  const ex = $('qa-ex').value.trim();
  if (ex) item.ex = ex;
  const page = $('qa-page').value.trim();
  if (page) item.page = page;
  putItem(item);
  $('qa-q').focus();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && editIndex >= 0) { resetItemForms(); drawWords(); }
});
$('word-filter').addEventListener('input', drawWords);
$('word-list').addEventListener('click', (e) => {
  const d = e.target.dataset;
  if (d.fix !== undefined) { startFix(Number(d.fix)); return; }
  if (d.i === undefined) return;
  const i = Number(d.i);
  const name = describeItem(words[i]).prompt;
  if (!confirm(`${i + 1}番「${name.slice(0, 30)}」を削除します（「保存」を押すまでは反映されません）。`)) return;
  resetItemForms();
  setWords(words.filter((_, idx) => idx !== i));
});

// ===== 起動：同じタブで再読み込みしたらログイン状態を復元 =====
const saved = sessionStorage.getItem(KEY_AUTH);
if (saved) {
  try {
    const a = JSON.parse(saved);
    login(a.user, a.pass).catch(() => {});
  } catch (_) { sessionStorage.removeItem(KEY_AUTH); }
}
