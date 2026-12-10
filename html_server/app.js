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
const MAX_FILES = 20;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
const SHRINK_OVER = 400 * 1024; // これより大きい写真は縮小する
const MAX_SIDE = 1600; // 縮小後の長い辺（px）
const ATTACH_RE = /\.(png|jpe?g|gif|webp|svg|ico|avif|css|js)$/i;
let attachments = []; // { name, type, data(base64), size, preview, note }

const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.ceil(n / 1024)}KB`);

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// 大きな写真を縮小する（GIF・SVG はそのまま）。名前は変えないので HTML の src はそのまま使える
async function shrink(file) {
  if (file.size <= SHRINK_OVER || !/^image\/(jpeg|png|webp)$/.test(file.type)) return null;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const encode = (type) => new Promise((ok) => canvas.toBlob(ok, type, 0.85));
    let blob = await encode(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp');
    if (blob && blob.size > SHRINK_OVER && blob.type === 'image/png') blob = await encode('image/jpeg');
    return blob && blob.size < file.size ? blob : null;
  } catch {
    return null;
  }
}

async function addAttachment(file) {
  if (!ATTACH_RE.test(file.name)) throw new Error(`「${file.name}」は追加できません（画像・CSS・JS のみ）`);
  const small = await shrink(file);
  const blob = small ?? file;
  if (blob.size > MAX_FILE_BYTES) throw new Error(`「${file.name}」が大きすぎます（1 つ 2MB まで）`);
  const item = {
    name: file.name,
    type: blob.type || file.type,
    data: toBase64(await blob.arrayBuffer()),
    size: blob.size,
    preview: blob.type.startsWith('image/') ? URL.createObjectURL(blob) : '',
    note: small ? `${kb(file.size)} → 縮小` : '',
  };
  const i = attachments.findIndex((a) => a.name.toLowerCase() === file.name.toLowerCase());
  if (i >= 0) attachments.splice(i, 1, item); // 同じ名前は差し替え
  else attachments.push(item);
}

async function setHtml(file) {
  if (file.size > MAX_BYTES) throw new Error('HTML ファイルが大きすぎます（上限 500KB）');
  fileText = await file.text();
  $('drop').classList.add('has-file');
  $('drop-text').textContent = `選択中: ${file.name}（${kb(file.size)}）`;
}

// 選ばれたファイルを HTML と添付に振り分ける
async function addFiles(fileList) {
  $('error').textContent = '';
  const files = [...(fileList || [])];
  const htmls = files.filter((f) => /\.html?$/i.test(f.name));
  if (htmls.length > 1) {
    $('error').textContent = 'HTML ファイルは 1 つだけ選んでください';
    return;
  }
  try {
    if (htmls.length) await setHtml(htmls[0]);
    for (const f of files.filter((f) => !/\.html?$/i.test(f.name))) {
      if (attachments.length >= MAX_FILES && !attachments.some((a) => a.name === f.name)) {
        throw new Error(`画像などのファイルは ${MAX_FILES} 個までです`);
      }
      await addAttachment(f);
    }
  } catch (err) {
    $('error').textContent = err.message;
  }
  renderAttachments();
}

function renderAttachments() {
  const list = $('attach-list');
  list.replaceChildren();
  for (const a of attachments) {
    const li = document.createElement('li');
    let thumb;
    if (a.preview) {
      thumb = document.createElement('img');
      thumb.src = a.preview;
      thumb.alt = '';
    } else {
      thumb = document.createElement('span');
      thumb.className = 'ficon';
      thumb.textContent = a.name.split('.').pop().toUpperCase();
    }
    const name = document.createElement('span');
    name.className = 'fname';
    name.textContent = a.name;
    const size = document.createElement('span');
    size.className = 'fsize';
    size.textContent = kb(a.size);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'small';
    del.textContent = '削除';
    del.setAttribute('aria-label', `${a.name} を削除`);
    del.addEventListener('click', () => {
      if (a.preview) URL.revokeObjectURL(a.preview);
      attachments = attachments.filter((x) => x !== a);
      renderAttachments();
    });
    li.append(thumb, name);
    if (a.note) {
      const note = document.createElement('span');
      note.className = 'note';
      note.textContent = a.note;
      li.append(note);
    }
    li.append(size, del);
    list.append(li);
  }
}

$('file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
$('attach').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));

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
  const total = attachments.reduce((n, a) => n + a.size, 0);
  if (total > MAX_TOTAL_BYTES) {
    $('error').textContent = `画像などの合計が大きすぎます（${kb(total)}、3MB まで）。いくつか削除してください`;
    return;
  }

  $('submit').disabled = true;
  $('submit').textContent = 'アップロード中…';
  try {
    const res = await fetch('/api/pages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name,
        title: $('title').value,
        html,
        files: attachments.map(({ name: n, type, data }) => ({ name: n, type, data })),
      }),
    });
    const data = await res.json().catch(() => ({ error: res.status === 413 ? 'ファイルの合計が大きすぎます' : `アップロードに失敗しました（${res.status}）` }));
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
  return p.url && !/-projects.vercel.app/.test(p.url) ? p.url : `https://html-server-eight.vercel.app/v/${p.id}/`;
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
