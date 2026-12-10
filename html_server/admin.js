const $ = (id) => document.getElementById(id);
const PW_KEY = 'html-server:admin-pw';
const USER_KEY = 'html-server:admin-user';
let user = '';
let password = '';
let pages = [];
let view = 'date';
let origin = location.origin;
const selected = new Set();

try {
  user = sessionStorage.getItem(USER_KEY) || '';
  password = sessionStorage.getItem(PW_KEY) || '';
} catch {}

async function api(method, body) {
  const res = await fetch('/api/admin', {
    method,
    headers: { 'content-type': 'application/json', 'x-admin-user': user, 'x-admin-password': password },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `エラーが発生しました（${res.status}）`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---- ログイン ----
function showPanel(on) {
  $('login').hidden = on;
  $('panel').hidden = !on;
}

async function load() {
  $('error').textContent = '';
  try {
    const data = await api('GET');
    pages = data.pages || [];
    origin = data.origin || location.origin;
    for (const id of [...selected]) if (!pages.some((p) => p.id === id)) selected.delete(id);
    showPanel(true);
    render();
    return true;
  } catch (err) {
    if (err.status === 401 || err.status === 503) {
      logout();
      $('login-error').textContent = err.message;
    } else {
      $('error').textContent = err.message;
    }
    return false;
  }
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-error').textContent = '';
  user = $('user').value.trim();
  password = $('password').value;
  if (await load()) {
    try {
      sessionStorage.setItem(USER_KEY, user);
      sessionStorage.setItem(PW_KEY, password);
    } catch {}
    $('password').value = '';
  }
});

function logout() {
  user = '';
  password = '';
  pages = [];
  selected.clear();
  try {
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(PW_KEY);
  } catch {}
  showPanel(false);
}
$('logout').addEventListener('click', logout);
$('reload').addEventListener('click', load);

// ---- 表示 ----
function formatDate(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function filtered() {
  const q = $('filter').value.trim().toLowerCase();
  return pages.filter((p) => !q || `${p.name} ${p.title}`.toLowerCase().includes(q));
}

function rowEl(p) {
  const row = document.createElement('div');
  row.className = 'row';

  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = selected.has(p.id);
  cb.setAttribute('aria-label', `${p.name} ${p.title} を選択`);
  cb.addEventListener('change', () => {
    cb.checked ? selected.add(p.id) : selected.delete(p.id);
    updateSummary();
  });

  const info = document.createElement('div');
  info.className = 'info';
  const title = document.createElement('div');
  title.className = 'title';
  title.textContent = p.title;
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = `${p.name} ・ ${formatDate(p.date)} ・ ${Math.ceil(p.size / 1024)}KB` + (p.files ? ` ・ 画像など ${p.files} 個` : '');
  info.append(title, meta);

  const actions = document.createElement('div');
  actions.className = 'actions';
  const open = document.createElement('a');
  open.className = 'button primary';
  open.href = `${origin}/v/${p.id}/`;
  open.target = '_blank';
  open.rel = 'noopener';
  open.textContent = '開く';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'URLコピー';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(`${origin}/v/${p.id}/`);
      copy.textContent = 'コピー済み';
      setTimeout(() => (copy.textContent = 'URLコピー'), 1500);
    } catch {}
  });
  actions.append(open, copy);

  row.append(cb, info, actions);
  return row;
}

function render() {
  const rows = filtered();
  const list = $('list');
  list.replaceChildren();

  if (!rows.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = pages.length ? '該当するページはありません' : 'まだアップロードはありません';
    list.append(p);
  } else if (view === 'name') {
    const groups = new Map();
    for (const p of rows) {
      if (!groups.has(p.name)) groups.set(p.name, []);
      groups.get(p.name).push(p);
    }
    const names = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
    for (const name of names) {
      const g = document.createElement('div');
      g.className = 'group';
      const h = document.createElement('h3');
      h.textContent = name;
      const small = document.createElement('small');
      small.textContent = `${groups.get(name).length} 件`;
      h.append(small);
      g.append(h, ...groups.get(name).map(rowEl));
      list.append(g);
    }
  } else {
    list.append(...rows.map(rowEl));
  }
  updateSummary();
}

function updateSummary() {
  const rows = filtered();
  const people = new Set(pages.map((p) => p.name)).size;
  $('count').textContent = `全 ${pages.length} 件（${people} 人）` + (rows.length !== pages.length ? ` ／ 表示 ${rows.length} 件` : '');
  $('check-all').checked = rows.length > 0 && rows.every((p) => selected.has(p.id));
  $('delete').disabled = selected.size === 0;
  $('delete').textContent = selected.size ? `選択した ${selected.size} 件を削除` : '選択したページを削除';
}

$('filter').addEventListener('input', render);

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    view = btn.dataset.view;
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    render();
  });
});

$('check-all').addEventListener('change', (e) => {
  for (const p of filtered()) e.target.checked ? selected.add(p.id) : selected.delete(p.id);
  render();
});

// ---- 削除 ----
$('delete').addEventListener('click', async () => {
  const ids = [...selected];
  if (!ids.length) return;
  if (!confirm(`${ids.length} 件のページを削除します。元に戻せません。よろしいですか？`)) return;
  $('delete').disabled = true;
  try {
    await api('DELETE', { ids });
    selected.clear();
    await load();
  } catch (err) {
    $('error').textContent = err.message;
    updateSummary();
  }
});

if (user && password) load();
