// images/login/ にある画像の一覧（list.json）を作り直す。
// 画像を追加・削除したら `node tools/make-login-list.mjs` を実行してからアップする。
import { readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../images/login/', import.meta.url));
const files = readdirSync(dir)
  .filter((f) => /\.(png|jpe?g|gif|webp|svg)$/i.test(f))
  .sort();
writeFileSync(dir + 'list.json', JSON.stringify(files, null, 2) + '\n');
console.log(`${files.length}枚を list.json に書き込みました`);
