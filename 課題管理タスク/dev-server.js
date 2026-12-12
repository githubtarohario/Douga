// ローカル確認用サーバー（Vercel を使わずに動かす）: npm run local → http://localhost:3000
// Redis の環境変数が無い場合はメモリに保存されます（再起動で消えます）。
// 先生ページを試すときは ADMIN_PASSWORD を設定して起動してください。
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as tasksApi from './api/tasks.js';
import * as doneApi from './api/done.js';
import * as adminApi from './api/admin.js';
import { usingMemory } from './lib/store.js';

const PORT = Number(process.env.PORT) || 3000;
const root = path.dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const STATIC = new Set(['/index.html', '/style.css', '/app.js', '/admin.html', '/admin.js']);
const APIS = { '/api/tasks': tasksApi, '/api/done': doneApi, '/api/admin': adminApi };

async function toRequest(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  return new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body });
}

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://x');
    if (APIS[pathname]) {
      const fn = APIS[pathname][req.method];
      if (!fn) return send(res, new Response('Method Not Allowed', { status: 405 }));
      return send(res, await fn(await toRequest(req)));
    }
    const file = pathname === '/' ? '/index.html' : pathname === '/admin' ? '/admin.html' : pathname;
    if (!STATIC.has(file)) return send(res, new Response('Not Found', { status: 404 }));
    res.writeHead(200, { 'content-type': types[path.extname(file)] });
    res.end(await readFile(path.join(root, file)));
  } catch (err) {
    console.error(err);
    res.writeHead(500);
    res.end('Internal Server Error');
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}${usingMemory ? '（メモリ保存モード）' : ''}`));
