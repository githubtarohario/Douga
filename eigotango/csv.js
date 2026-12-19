'use strict';

// アプリと管理画面で共通のCSV処理
//
// 対応する2つの形式（1行目の見出しで自動判別）
//  1) 単語形式   english,japanese[,page]
//       → 英単語を表示し、日本語訳の4択を自動で作る        項目: { en, ja }
//  2) 問題形式   question,choice1,choice2,choice3,choice4,answer[,explanation][,page]
//       → 問題文と選択肢をそのまま出題（answer は正解の番号 1〜）
//                                                          項目: { q, choices, answer(0始まり), ex }
//     日本語の見出し（問題,選択肢1〜,正解,解説）も使える

function splitCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v));
}

const PAGE_HEADERS = ['page', 'pages', 'ページ', '頁'];

function questionColumns(header) {
  const h = header.map((v) => v.toLowerCase().replace(/\s/g, ''));
  const find = (...names) => h.findIndex((v) => names.includes(v));
  const q = find('question', '問題', '問題文');
  if (q < 0) return null;
  const choices = h
    .map((v, i) => (/^(choice|option|選択肢)\d+$/.test(v) ? i : -1))
    .filter((i) => i >= 0);
  return { q, choices, answer: find('answer', '正解', '答え'), ex: find('explanation', '解説'), page: find(...PAGE_HEADERS) };
}

// 1行の問題を項目に変換。不正なら null
function toQuestion(r, col) {
  const q = r[col.q] || '';
  const choices = col.choices.map((i) => r[i] || '').filter((v) => v);
  if (!q || choices.length < 2) return null;
  const a = r[col.answer] || '';
  const answer = /^\d+$/.test(a) ? Number(a) - 1 : choices.indexOf(a); // 番号 または 選択肢の文字
  if (!(answer >= 0 && answer < choices.length)) return null;
  const item = { q, choices, answer };
  const ex = col.ex >= 0 ? r[col.ex] : '';
  if (ex) item.ex = ex;
  const page = col.page >= 0 ? r[col.page] : '';
  if (page) item.page = page;
  return item;
}

const WORD_HEADERS = ['english', 'word', 'words', '単語', '英単語', '英語'];

// 戻り値は項目の配列。読み飛ばした行数を .skipped に入れる
function parseCSV(text) {
  const rows = splitCSV(text);
  const result = [];
  let skipped = 0;
  const col = rows.length ? questionColumns(rows[0]) : null;

  if (col) {
    rows.slice(1).forEach((r) => {
      const item = toQuestion(r, col);
      if (item) result.push(item); else skipped++;
    });
  } else {
    // 見出し行に page（ページ）列があれば、その列も読む
    const head = (rows[0] || []).map((v) => v.toLowerCase().replace(/ /g, ''));
    const pageCol = WORD_HEADERS.includes(head[0]) ? head.findIndex((v) => PAGE_HEADERS.includes(v)) : -1;
    rows.forEach((r, idx) => {
      const en = r[0] || '';
      const ja = r[1] || '';
      const page = pageCol >= 2 ? r[pageCol] || '' : '';
      if (idx === 0 && WORD_HEADERS.includes(en.toLowerCase().replace(/\s/g, ''))) return; // 見出し行
      if (en && ja) result.push(page ? { en, ja, page } : { en, ja }); else skipped++;
    });
  }
  result.skipped = skipped;
  return result;
}

const isQuestion = (item) => Array.isArray(item.choices);

// 項目 → 画面表示用 { prompt: 出題文, answer: 正解の文字 }
function describeItem(item) {
  return isQuestion(item)
    ? { prompt: item.q, answer: item.choices[item.answer] }
    : { prompt: item.en, answer: item.ja };
}

function csvEscape(v) {
  v = String(v);
  return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function toCSV(header, rows) {
  return [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
}

// 項目の配列をCSVに。問題形式が1つでもあれば問題形式の行だけを書き出す
function itemsToCSV(items) {
  const hasPage = items.some((w) => w.page); // ページが1件でもあれば page 列を付ける
  const pageCell = (w) => (hasPage ? [w.page || ''] : []);
  const pageHead = hasPage ? ['page'] : [];
  if (!items.some(isQuestion)) {
    return toCSV(['english', 'japanese', ...pageHead], items.map((w) => [w.en, w.ja, ...pageCell(w)]));
  }
  const qs = items.filter(isQuestion);
  const n = Math.max(...qs.map((q) => q.choices.length));
  const header = ['question', ...Array.from({ length: n }, (_, i) => `choice${i + 1}`), 'answer', 'explanation', ...pageHead];
  return toCSV(header, qs.map((q) => [
    q.q, ...Array.from({ length: n }, (_, i) => q.choices[i] || ''), q.answer + 1, q.ex || '', ...pageCell(q),
  ]));
}

function downloadCSV(filename, csv) {
  // Excelで文字化けしないようBOM付きで保存
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
