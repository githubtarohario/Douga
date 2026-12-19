'use strict';

// ===== 設定 =====
const CHOICE_COUNT = 4;       // 単語形式で自動生成する選択肢の数
// 得点は100点満点（正解数 ÷ 出題数）
const percent = (correct, total) => (total > 0 ? Math.round((correct / total) * 100) : 0);
const FEEDBACK_MS = 900;      // 正誤表示の時間（解説があれば長め）
const FEEDBACK_EX_MS = 2200;

// 問題セットは管理画面で公開したものを /api/sets から取得する。
// サーバーに接続できないとき（ローカルで開いた場合など）だけ、この組み込みCSVを使う
const BUILTIN_SETS = [
  { id: 'eiken_words', label: '英検準2級 英単語（単語→意味）', file: 'data/eiken_pre2.csv' },
  { id: 'eiken_grammar', label: '英検準2級 文法・語法（4択問題）', file: 'data/eiken_pre2_questions.csv' },
];

const KEY_WORDS = 'flashcard.words';
const KEY_RECORDS = 'flashcard.records';
const KEY_TOKEN = 'flashcard.token';
const KEY_SET = 'flashcard.set';
const KEY_TIME = 'flashcard.time';

// ===== 状態 =====
let words = [];          // 出題する項目 [{en, ja}] または [{q, choices, answer, ex}]
let wordsSource = '';
let sets = [];           // 選べる問題セット [{id, label, file?, items?}]
let quiz = null;         // 実行中のクイズ状態
let user = null;         // ログイン中のユーザー {id, name}

const $ = (id) => document.getElementById(id);

// ===== 問題セット =====
async function fetchCSV(file) {
  const res = await fetch(file, { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  return parseCSV(await res.text());
}

async function initSets() {
  sets = [];
  try {
    const res = await fetch('/api/sets', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    sets = (await res.json()).sets.map((x) => ({ id: x.id, label: x.label, file: x.file, remote: !x.file }));
  } catch (_) {
    sets = BUILTIN_SETS.map((x) => ({ ...x }));
  }
  // この端末で読み込んだCSV・追加した単語
  try {
    const saved = JSON.parse(localStorage.getItem(KEY_WORDS));
    if (Array.isArray(saved?.words) && saved.words.length) {
      sets.push({ id: 'local', label: `この端末のデータ（${saved.source || '保存データ'}）`, items: saved.words });
    }
  } catch (_) { /* 壊れていたら無視 */ }

  renderSetOptions();
  if (!sets.length) {
    setWords([], '', false);
    $('data-info').textContent = '公開中の問題セットがありません。先生（管理者）に問い合わせてください。';
    return;
  }
  const savedId = localStorage.getItem(KEY_SET);
  const first = sets.find((x) => x.id === savedId) || sets[0];
  await selectSet(first.id);
}

async function loadSetItems(set) {
  if (set.items) return set.items;
  if (set.remote) {
    const res = await fetch(`/api/sets?id=${encodeURIComponent(set.id)}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    return (await res.json()).items;
  }
  return fetchCSV(set.file);
}

function renderSetOptions() {
  const sel = $('question-set');
  sel.innerHTML = '';
  sets.forEach((x) => {
    const o = document.createElement('option');
    o.value = x.id;
    o.textContent = x.label;
    sel.appendChild(o);
  });
}

async function selectSet(id) {
  const set = sets.find((x) => x.id === id) || sets[0];
  if (!set) return;
  $('question-set').value = set.id;
  localStorage.setItem(KEY_SET, set.id);
  $('data-info').textContent = '問題データを読み込み中…';
  try {
    set.items = await loadSetItems(set);
    $('page-from').value = '';
    $('page-to').value = '';
    setWords(set.items, set.label, false);
  } catch (_) {
    setWords([], '', false);
    $('data-info').textContent =
      'CSVを読み込めませんでした。ローカルサーバー経由で開くか、「問題データ」タブからCSVファイルを読み込んでください。';
  }
}

// persist=true のときは「この端末のデータ」として保存し、そのセットを選ぶ
function setWords(list, source, persist = true) {
  words = list;
  wordsSource = source;
  if (persist) {
    source = source.replace(/^この端末のデータ（(.*)）$/, '$1');
    localStorage.setItem(KEY_WORDS, JSON.stringify({ words, source }));
    const label = `この端末のデータ（${source}）`;
    const local = sets.find((x) => x.id === 'local');
    if (local) Object.assign(local, { label, items: words });
    else sets.push({ id: 'local', label, items: words });
    wordsSource = label;
    renderSetOptions();
    $('question-set').value = 'local';
    localStorage.setItem(KEY_SET, 'local');
  }
  renderWordInfo();
  renderWordList();
}

// ===== ページ範囲 =====
// 「124」「124-125」などから [最初, 最後] を取り出す。ページがなければ null
function pageSpan(item) {
  const nums = String(item.page || '').normalize('NFKC').match(/[0-9]+/g);
  if (!nums) return null;
  const n = nums.map(Number);
  return [Math.min(...n), Math.max(...n)];
}

// 選択中の範囲。指定なしなら null（片方だけの指定や、逆順の指定もできる）
function pageRange() {
  const from = $('page-from').value;
  const to = $('page-to').value;
  if (!from && !to) return null;
  const a = from ? Number(from) : -Infinity;
  const b = to ? Number(to) : Infinity;
  return a <= b ? [a, b] : [b, a];
}

function rangeLabel() {
  const r = pageRange();
  if (!r) return '';
  const [a, b] = r.map((v) => (Number.isFinite(v) ? v : ''));
  return a === b ? `p.${a}` : `p.${a}-${b}`;
}

// 問題セットに入っているページだけを選択肢にする。ページのないセットでは欄を隠す
function renderPageOptions() {
  const pages = [...new Set(words.flatMap((w) => pageSpan(w) || []))].sort((x, y) => x - y);
  [['page-from', '最初から'], ['page-to', '最後まで']].forEach(([id, none]) => {
    const sel = $(id);
    const prev = sel.value;
    sel.innerHTML = '';
    sel.add(new Option(none, ''));
    pages.forEach((p) => sel.add(new Option(`${p}ページ`, String(p))));
    sel.value = pages.includes(Number(prev)) ? prev : '';
  });
  $('page-range').hidden = pages.length === 0;
}

// 実際に出題できる項目。範囲を指定したときは、ページのない項目は出題しない
function questionPool() {
  // 問題形式はそのまま出題できる。単語形式は意味が4種類以上あるときだけ出題できる
  // （不正解の選択肢はセット全体から選ぶので、狭い範囲でも4択になる）
  const canWords = new Set(words.filter((w) => !isQuestion(w)).map((w) => w.ja)).size >= CHOICE_COUNT;
  const range = pageRange();
  return words.filter((w) => {
    if (!isQuestion(w) && !canWords) return false;
    if (!range) return true;
    const span = pageSpan(w);
    return !!span && span[0] <= range[1] && span[1] >= range[0];
  });
}

function renderWordInfo() {
  const qs = words.filter(isQuestion).length;
  const kind = qs === words.length ? `${words.length}問` : qs ? `${words.length}件（問題形式 ${qs}問）` : `${words.length}語`;
  $('words-count').textContent = `${wordsSource || '未読み込み'}：${kind}`;
  renderPageOptions();
  renderPoolInfo(kind);
  if (words.length && !questionPool().length && !pageRange()) {
    $('words-count').textContent += '（単語形式は意味の違う単語が4語以上必要です）';
  }
}

function renderPoolInfo(kind) {
  const n = questionPool().length;
  $('start-btn').disabled = n === 0;
  if (kind && words.length) $('data-info').textContent = `問題データ：${kind}`;
  const noPage = words.filter((w) => !pageSpan(w)).length;
  $('page-info').textContent = !pageRange() ? 'ページを指定しないと、全体から出題します。'
    : `${rangeLabel()}：${n}件から出題します。` +
      (n < Number($('question-count').value) ? `（出題数は${n}問になります）` : '') +
      (noPage ? ` ページ未登録の${noPage}件は出題されません。` : '');
}

function renderWordList() {
  const tbody = $('word-list');
  tbody.innerHTML = '';
  words.forEach((w, i) => {
    const d = describeItem(w);
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${i + 1}</td><td></td><td></td><td></td><td><button data-i="${i}">削除</button></td>`;
    tr.children[1].textContent = d.prompt;
    tr.children[2].textContent = isQuestion(w)
      ? w.choices.map((c, k) => `${k + 1}. ${c}`).join(' ／ ') + `　→ 正解 ${w.answer + 1}`
      : d.answer;
    tr.children[3].textContent = w.page || '';
    tbody.appendChild(tr);
  });
}

// ===== クイズ =====
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeChoices(answer) {
  // 正解と同じ意味の選択肢が混ざらないようにする
  const others = shuffle(words.filter((w) => !isQuestion(w) && w.ja !== answer.ja).map((w) => w.ja));
  const wrong = [...new Set(others)].slice(0, CHOICE_COUNT - 1);
  return shuffle([answer.ja, ...wrong]);
}

function startQuiz() {
  if (!user) { showView('login'); return; }
  const name = user.name;

  const pool = questionPool();
  if (!pool.length) return;
  const count = Math.min(Number($('question-count').value), pool.length);
  quiz = {
    name,
    source: [wordsSource, rangeLabel()].filter(Boolean).join(' '),
    timeLimit: Number($('time-limit').value) * 1000,
    questions: shuffle(pool).slice(0, count),
    index: 0,
    score: 0,
    correct: 0,
    mistakes: [],
    choices: [],
    answered: false,
    startTime: 0,
    rafId: 0,
  };
  setNavLocked(true);
  showView('quiz');
  nextQuestion();
}

function nextQuestion() {
  const q = quiz.questions[quiz.index];
  if (isQuestion(q)) {
    quiz.choices = q.choices.slice();
    quiz.correctIndex = q.answer;
  } else {
    quiz.choices = makeChoices(q);
    quiz.correctIndex = quiz.choices.indexOf(q.ja);
  }
  quiz.answered = false;

  $('quiz-progress').textContent = `${quiz.index + 1} / ${quiz.questions.length}`;
  $('quiz-score').textContent = `${quiz.score} 点`;
  const prompt = describeItem(q).prompt;
  $('quiz-word').textContent = prompt;
  $('quiz-word').classList.toggle('sentence', isQuestion(q) || prompt.length > 16);
  $('quiz-feedback').textContent = '';
  $('quiz-feedback').className = 'feedback';
  $('quiz-explanation').textContent = '';

  const box = $('choices');
  box.innerHTML = '';
  quiz.choices.forEach((ja, i) => {
    const btn = document.createElement('button');
    btn.className = 'choice';
    btn.innerHTML = `<span class="num">${i + 1}</span><span class="text"></span>`;
    btn.querySelector('.text').textContent = ja;
    btn.addEventListener('click', () => answer(i));
    box.appendChild(btn);
  });

  quiz.startTime = performance.now();
  tick();
}

function tick() {
  const elapsed = performance.now() - quiz.startTime;
  const remain = Math.max(0, quiz.timeLimit - elapsed);
  const ratio = remain / quiz.timeLimit;
  const bar = $('timer-bar');
  bar.style.width = `${ratio * 100}%`;
  bar.className = ratio < 0.25 ? 'danger' : ratio < 0.5 ? 'warn' : '';

  if (remain <= 0) { answer(-1); return; }
  quiz.rafId = requestAnimationFrame(tick);
}

function answer(choiceIndex) {
  if (!quiz || quiz.answered) return;
  quiz.answered = true;
  cancelAnimationFrame(quiz.rafId);

  const q = quiz.questions[quiz.index];
  const correctIndex = quiz.correctIndex;
  const isCorrect = choiceIndex === correctIndex;
  const fb = $('quiz-feedback');

  if (isCorrect) {
    quiz.correct++;
    quiz.score = percent(quiz.correct, quiz.questions.length);
    fb.textContent = '正解！';
    fb.className = 'feedback ok';
  } else {
    fb.textContent = choiceIndex === -1 ? '時間切れ！' : '不正解…';
    fb.className = 'feedback ng';
    const d = describeItem(q);
    quiz.mistakes.push({
      en: d.prompt,
      ja: d.answer + (q.ex ? `（${q.ex}）` : ''),
      yours: choiceIndex === -1 ? '（時間切れ）' : quiz.choices[choiceIndex],
    });
  }

  const buttons = $('choices').children;
  for (let i = 0; i < buttons.length; i++) {
    buttons[i].disabled = true;
    if (i === correctIndex) buttons[i].classList.add('correct');
    else if (i === choiceIndex) buttons[i].classList.add('wrong');
  }
  $('quiz-score').textContent = `${quiz.score} 点`;
  if (q.ex) $('quiz-explanation').textContent = `解説：${q.ex}`;

  setTimeout(() => {
    quiz.index++;
    if (quiz.index < quiz.questions.length) nextQuestion();
    else finishQuiz();
  }, q.ex ? FEEDBACK_EX_MS : FEEDBACK_MS);
}

function finishQuiz() {
  const total = quiz.questions.length;
  const record = {
    userId: user.id,
    name: quiz.name,
    score: quiz.score,
    correct: quiz.correct,
    total,
    source: quiz.source,
    date: new Date().toISOString(),
  };
  const records = loadRecords();
  const past = records.filter((r) => r.userId === record.userId).map((r) => r.score);
  const best = past.length ? Math.max(...past) : -1;
  records.push(record);
  saveRecords(records);

  const bestText = record.score > best ? '自己ベスト更新！'
    : record.score === best ? '自己ベストタイ！' : `自己ベスト：${best}点`;

  $('result-score').textContent = record.score;
  $('result-detail').textContent =
    `${record.name} さん：${total}問中 ${record.correct}問正解（正答率 ${Math.round(record.correct / total * 100)}%）`;
  $('result-saved').textContent = `${bestText} オンラインランキングに登録中…`;
  postScore(record)
    .then((res) => {
      $('result-saved').textContent = `${bestText} ランキング登録完了：全体 ${res.rank ?? '-'} 位`;
    })
    .catch((e) => {
      $('result-saved').textContent = e.message === '401'
        ? `${bestText}（ログインの有効期限が切れたため、この端末にのみ保存しました。ログインし直してください）`
        : `${bestText}（オンライン登録に失敗したため、この端末にのみ保存しました）`;
    });

  const tbody = $('mistake-list');
  tbody.innerHTML = '';
  if (!quiz.mistakes.length) {
    tbody.innerHTML = '<tr><td colspan="3">全問正解です！</td></tr>';
  }
  quiz.mistakes.forEach((m) => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td></td><td></td><td></td>';
    tr.children[0].textContent = m.en;
    tr.children[1].textContent = m.ja;
    tr.children[2].textContent = m.yours;
    tbody.appendChild(tr);
  });

  quiz = null;
  setNavLocked(false);
  showView('result');
}

// ===== 記録 =====
function loadRecords() {
  // 早押しボーナスがあった頃の記録も、正解数から100点満点に換算して使う
  try {
    return (JSON.parse(localStorage.getItem(KEY_RECORDS)) || [])
      .map((r) => ({ ...r, score: percent(r.correct, r.total) }));
  }
  catch (_) { return []; }
}
function saveRecords(records) {
  localStorage.setItem(KEY_RECORDS, JSON.stringify(records));
}

function formatDate(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ===== オンラインランキング (Vercel Function: /api/scores) =====
const API = '/api/scores';
let onlineScores = null;   // 取得済みのオンライン記録

async function postScore(record) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeader() },
    body: JSON.stringify(record),
  });
  if (!res.ok) throw new Error(res.status);
  onlineScores = null; // 次回表示時に再取得
  return res.json();
}

async function fetchOnline() {
  $('ranking-status').textContent = '読み込み中…';
  try {
    const res = await fetch(API, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    onlineScores = (await res.json()).scores;
    $('ranking-status').textContent = 'オンラインランキング（上位100件）';
  } catch (_) {
    onlineScores = [];
    $('ranking-status').textContent =
      'オンラインランキングに接続できません（ローカルで開いている場合は「この端末の記録」を選んでください）';
  }
  drawRanking();
}

function currentRecords() {
  if ($('ranking-scope').value === 'online') return onlineScores || [];
  return loadRecords().filter((r) => !r.userId || r.userId === user?.id);
}

function renderRanking() {
  if ($('ranking-scope').value === 'online') {
    if (onlineScores === null) { fetchOnline(); return; }
  } else {
    $('ranking-status').textContent = 'この端末に保存された記録';
  }
  drawRanking();
}

function drawRanking() {
  const filter = $('ranking-filter').value.trim();
  // 並び順：得点 → 出題数が多い → 早く達成した。同じ得点は同じ順位
  const all = currentRecords().slice()
    .sort((a, b) => b.score - a.score || b.total - a.total || a.date.localeCompare(b.date));
  const rankOf = (r) => all.findIndex((x) => x.score === r.score) + 1;
  const list = all.filter((r) => !filter || r.name.includes(filter));

  const tbody = $('ranking-list');
  tbody.innerHTML = '';
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="5">まだ記録がありません</td></tr>';
    return;
  }
  list.slice(0, 50).forEach((r) => {
    const tr = document.createElement('tr');
    if (user && r.userId === user.id) tr.className = 'me';
    tr.innerHTML = '<td></td><td></td><td></td><td></td><td></td>';
    tr.children[0].textContent = rankOf(r);
    tr.children[1].textContent = r.name;
    tr.children[2].textContent = r.score;
    tr.children[3].textContent = `${r.correct}/${r.total}`;
    tr.children[4].textContent = formatDate(r.date);
    tbody.appendChild(tr);
  });
}

// ===== ログイン・新規登録 =====
function authHeader() {
  const token = localStorage.getItem(KEY_TOKEN);
  return token ? { authorization: `Bearer ${token}` } : {};
}

async function authRequest(body) {
  const res = await fetch('/api/auth', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeader() },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `通信エラー (${res.status})`);
  return data;
}

function setUser(u, token) {
  user = u;
  if (token) localStorage.setItem(KEY_TOKEN, token);
  const loggedIn = !!u;
  $('main-nav').hidden = !loggedIn;
  $('user-box').hidden = !loggedIn;
  if (loggedIn) {
    $('user-label').textContent = `${u.name}（${u.id}）`;
    $('welcome').textContent = `ようこそ、${u.name} さん`;
    onlineScores = null;
    showView('home');
  } else {
    showView('login');
  }
}

async function restoreLogin() {
  if (!localStorage.getItem(KEY_TOKEN)) { setUser(null); return; }
  try {
    const res = await fetch('/api/auth', { headers: authHeader(), cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    setUser((await res.json()).user);
  } catch (_) {
    localStorage.removeItem(KEY_TOKEN);
    setUser(null);
  }
}

async function logout() {
  try { await authRequest({ action: 'logout' }); } catch (_) { /* 期限切れでも画面は戻す */ }
  localStorage.removeItem(KEY_TOKEN);
  $('login-pass').value = '';
  setUser(null);
}

// ===== 画面切り替え =====
// ===== ログイン画面の画像 =====
// images/login/list.json に載っている画像から、ログイン画面を開くたびに1枚をランダムに表示する
let loginImages = null;
async function showLoginImage() {
  const img = $('login-image');
  try {
    if (!loginImages) {
      const res = await fetch('images/login/list.json', { cache: 'no-cache' });
      loginImages = res.ok ? (await res.json()).filter((f) => typeof f === 'string' && f) : [];
    }
  } catch (_) { loginImages = []; }
  if (!loginImages.length) { img.hidden = true; return; }
  const file = loginImages[Math.floor(Math.random() * loginImages.length)];
  img.onerror = () => { img.hidden = true; };
  img.onload = () => { img.hidden = false; };
  img.src = 'images/login/' + encodeURIComponent(file);
}

function showView(name) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $(`view-${name}`).classList.add('active');
  document.querySelectorAll('.tab[data-view]').forEach((t) =>
    t.classList.toggle('active', t.dataset.view === name));
  if (name === 'ranking') renderRanking();
  if (name === 'login') showLoginImage();
}

function setNavLocked(locked) {
  document.querySelectorAll('.tab').forEach((t) => { t.disabled = locked; });
}

// ===== イベント =====
function bindEvents() {
  document.querySelectorAll('.tab[data-view]').forEach((t) =>
    t.addEventListener('click', () => showView(t.dataset.view)));

  // ログイン・新規登録
  document.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    $('login-error').textContent = '';
    $('register-error').textContent = '';
    showView(a.dataset.go);
  }));
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.currentTarget.querySelector('button[type=submit]');
    btn.disabled = true;
    $('login-error').textContent = '';
    try {
      const { user: u, token } = await authRequest({
        action: 'login', id: $('login-id').value.trim(), password: $('login-pass').value,
      });
      $('login-pass').value = '';
      setUser(u, token);
    } catch (err) {
      $('login-error').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
  $('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.currentTarget.querySelector('button[type=submit]');
    $('register-error').textContent = '';
    if ($('reg-pass').value !== $('reg-pass2').value) {
      $('register-error').textContent = 'パスワード（確認）が一致しません';
      return;
    }
    btn.disabled = true;
    try {
      const { user: u, token } = await authRequest({
        action: 'register', id: $('reg-id').value.trim(),
        name: $('reg-name').value.trim(), password: $('reg-pass').value,
      });
      $('register-form').reset();
      setUser(u, token);
    } catch (err) {
      $('register-error').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
  $('logout-btn').addEventListener('click', logout);

  $('start-btn').addEventListener('click', startQuiz);
  $('question-set').addEventListener('change', (e) => selectSet(e.target.value));
  ['page-from', 'page-to', 'question-count'].forEach((id) =>
    $(id).addEventListener('change', () => renderPoolInfo()));
  $('time-limit').value = localStorage.getItem(KEY_TIME) || '5';
  $('time-limit').addEventListener('change', (e) => localStorage.setItem(KEY_TIME, e.target.value));
  $('retry-btn').addEventListener('click', () => showView('home'));
  $('to-ranking-btn').addEventListener('click', () => showView('ranking'));

  // 数字キー 1〜4 で回答
  document.addEventListener('keydown', (e) => {
    if (!quiz || quiz.answered) return;
    const n = Number(e.key);
    if (n >= 1 && n <= quiz.choices.length) answer(n - 1);
  });

  $('ranking-filter').addEventListener('input', drawRanking);
  $('ranking-scope').addEventListener('change', renderRanking);
  $('ranking-reload').addEventListener('click', () => {
    if ($('ranking-scope').value === 'online') fetchOnline(); else renderRanking();
  });
  $('export-records-btn').addEventListener('click', () => {
    const rows = currentRecords().map((r) =>
      [r.name, r.score, r.correct, r.total, r.source, formatDate(r.date)]);
    downloadCSV('records.csv', toCSV(['name', 'score', 'correct', 'total', 'data', 'date'], rows));
  });
  $('clear-records-btn').addEventListener('click', () => {
    if (confirm('この端末に保存された得点記録を消去します（オンラインランキングは消えません）。よろしいですか？')) {
      saveRecords([]);
      drawRanking();
    }
  });

  // 単語データ
  $('csv-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const list = parseCSV(await file.text());
    e.target.value = '';
    if (!list.length) { alert('問題を読み込めませんでした。CSVの形式を確認してください。'); return; }
    setWords(list, file.name);
    const kind = list.some(isQuestion) ? '問題形式' : '単語形式';
    alert(`${file.name} から${kind}で ${list.length}件を読み込みました。` +
      (list.skipped ? `\n形式が正しくない ${list.skipped}行は読み飛ばしました。` : ''));
  });
  $('export-words-btn').addEventListener('click', () => {
    downloadCSV('questions.csv', itemsToCSV(words));
  });
  $('reset-words-btn').addEventListener('click', async () => {
    if (!confirm('この端末で読み込んだCSV・追加した単語を消して、最初の問題セットに戻します。')) return;
    localStorage.removeItem(KEY_WORDS);
    sets = sets.filter((x) => x.id !== 'local');
    renderSetOptions();
    if (sets.length) await selectSet(sets[0].id);
    else setWords([], '', false);
  });
  $('add-word-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const en = $('new-en').value.trim();
    const ja = $('new-ja').value.trim();
    if (!en || !ja) return;
    const page = $('new-page').value.trim();
    setWords([...words, page ? { en, ja, page } : { en, ja }], wordsSource || '追加データ');
    $('new-en').value = '';
    $('new-ja').value = '';
    $('new-page').value = '';
    $('new-en').focus();
  });
  $('word-list').addEventListener('click', (e) => {
    const i = e.target.dataset.i;
    if (i === undefined) return;
    setWords(words.filter((_, idx) => idx !== Number(i)), wordsSource);
  });
}

// ===== 起動 =====
bindEvents();
initSets();
restoreLogin();
