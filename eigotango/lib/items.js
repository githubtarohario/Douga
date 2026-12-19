// 問題データの1項目を検証・整形する（単語形式 / 問題形式）
export const MAX_ITEMS = 3000;

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

// 単語形式 { en, ja } または 問題形式 { q, choices, answer, ex } に整える。不正なら null
// page（ページ）はどちらの形式でも省略可。「124」「124-125」のような文字列で保存する
export function normalizeItem(w) {
  const page = clean(w?.page, 20);
  if (Array.isArray(w?.choices)) {
    const q = clean(w.q, 300);
    const choices = w.choices.slice(0, 6).map((c) => clean(c, 150));
    const answer = Number(w.answer);
    if (!q || choices.length < 2 || choices.some((c) => !c)) return null;
    if (!Number.isInteger(answer) || answer < 0 || answer >= choices.length) return null;
    const item = { q, choices, answer };
    const ex = clean(w.ex, 300);
    if (ex) item.ex = ex;
    if (page) item.page = page;
    return item;
  }
  const en = clean(w?.en, 100);
  const ja = clean(w?.ja, 150);
  if (!en || !ja) return null;
  return page ? { en, ja, page } : { en, ja };
}

// 配列を整形。{ items } または { error }
export function normalizeItems(list) {
  if (!Array.isArray(list)) return { error: 'items が必要です' };
  const items = list.map(normalizeItem).filter(Boolean);
  if (!items.length) return { error: '問題が1つもありません' };
  if (items.length > MAX_ITEMS) return { error: `問題は${MAX_ITEMS}件までです` };
  return { items };
}

export const cleanLabel = (s) => clean(s, 40);
