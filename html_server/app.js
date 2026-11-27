const $ = (id) => document.getElementById(id);
const MAX_BYTES = 500 * 1024;
let mode = 'file';
let fileText = '';
let pages = [];

// 名前は次回のために記憶
try { $('name').value = localStorage.getItem('html-server:name') || ''; } catch {}

// ---- タブ切り替え ----
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    mode = tab.dataset.mode;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    $('mode-file').hidden = mode !== 'file';
    $('mode-paste').hidden = mode !== 'paste';
  });
});

// ---- ファイル選択・ドラッグ&ドロップ ----
async function readFile(file) {
  $('error').textContent = '';
  if (!file) return;
  if (!/\.html?$/i.test(file.name)) {
    $('error').textContent = '.html または .htm ファイルを選んでください';
    return;
  }
  if (file.size > MAX_BYTES) {
    $('error').textContent = 'ファイルが大きすぎます（上限 500KB）';
    return;
  }
  fileText = await file.text();
  $('drop').classList.add('has-file');
  $('drop-text').textContent = `選択中: ${file.name}（${Math.ceil(file.size / 1024)}KB）`;
}

$('file').addEventListener('change', (e) => readFile(e.target.files[0]));
const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => readFile(e.dataTransfer.files[0]));

// ---- アップロード ----
$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  const html = mode === 'file' ? fileText : $('code').value;
  if (!html.trim()) {
    $('error').textContent = mode === 'file' ? 'ファイルを選んでください' : 'コードを貼り付けてください';
    return;
  }
  const name = $('name').value.trim();
  try { localStorage.setItem('html-server:name', name); } catch {}

  $('submit').disabled = true;
  $('submit').textContent = 'アップロード中…';
  try {
    const res = await fetch('/api/pages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, title: $('title').value, html }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'アップロードに失敗しました');

    const url = data.url;
    $('url').value = url;
    $('open').href = url;
    $('result').hidden = false;
    addMine({ ...data.page, url });
    renderList();
  } catch (err) {
    $('error').textContent = err.message;
  } finally {
    $('submit').disabled = false;
    $('submit').textContent = 'アップロード';
  }
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('url').value);
  } catch {
    $('url').select();
    document.execCommand('copy');
  }
  $('copy').textContent = 'コピーしました';
  setTimeout(() => ($('copy').textContent = 'コピー'), 1500);
});

// ---- 自分のアップロード（このブラウザに記録） ----
const MINE_KEY = 'html-server:mine';
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

function loadMine() {
  try {
    const rows = JSON.parse(localStorage.getItem(MINE_KEY) || '[]');
    return rows.filter((p) => Date.now() - new Date(p.date).getTime() < TTL_MS);
  } catch {
    return [];
  }
}

function addMine(page) {
  const rows = [page, ...loadMine()].slice(0, 50);
  try { localStorage.setItem(MINE_KEY, JSON.stringify(rows)); } catch {}
}

// 公開URL（ログインが必要な長いURLの記録は短い本番URLに置き換える）
function pageUrl(p) {
  return p.url && !/-projects.vercel.app/.test(p.url) ? p.url : `https://html-server-eight.vercel.app/v/${p.id}`;
}

function formatDate(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function renderList() {
  const rows = loadMine();
  const list = $('list');
  list.replaceChildren();
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'まだアップロードはありません';
    list.append(li);
    return;
  }
  for (const p of rows) {
    const li = document.createElement('li');
    const info = document.createElement('div');
    info.className = 'info';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = p.title;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${p.name} ・ ${formatDate(p.date)} ・ ${pageUrl(p)}`;
    info.append(title, meta);
    const a = document.createElement('a');
    a.className = 'button';
    a.href = pageUrl(p);
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = '開く';
    li.append(info, a);
    list.append(li);
  }
}

renderList();
