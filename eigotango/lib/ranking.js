import { parseEntry } from './redis.js';

// 得点は100点満点（正解数 ÷ 出題数）
export const percent = (correct, total) => (total > 0 ? Math.round((correct / total) * 100) : 0);

// 保存済みの記録を順位付きの一覧にする。
// 早押しボーナスがあった頃の記録も正解数から換算する（保存データは書き換えない）。
// 並び順：得点 → 出題数が多い → 早く達成した。同じ得点は同じ順位
export function toRanking(rows) {
  const list = rows.map(parseEntry).map((r) => ({ ...r, score: percent(r.correct, r.total) }));
  list.sort((a, b) => b.score - a.score || b.total - a.total || a.date.localeCompare(b.date));
  list.forEach((r, i) => { r.rank = i && list[i - 1].score === r.score ? list[i - 1].rank : i + 1; });
  return list;
}
