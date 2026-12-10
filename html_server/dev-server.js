// ローカル確認用サーバー（Vercel を使わずに動かす）: npm run local → http://localhost:3000
// Redis の環境変数が無い場合はメモリに保存されます（再起動で消えます）。
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as pagesApi from './api/pages.js';
import * as viewApi from './api/view.js';
import * as adminApi from './api/admin.js';

const PORT = Number(process.env.PORT) || 3000;
const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
const STATIC = new Set(['/index.html', '/style.css', '/app.js', '/admin.html', '/admin.css', '/admin.js']);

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
    const m = pathname.match(/^\/v\/([^/]+)(?:\/(.*))?$/);
    if (m) {
      req.url = `/api/view?id=${encodeURIComponent(m[1])}&file=${encodeURIComponent(m[2] ?? '')}`;
      return send(res, await viewApi.GET(await toRequest(req)));
    }
    if (pathname === '/api/pages' || pathname === '/api/admin') {
      const fn = (pathname === '/api/admin' ? adminApi : pagesApi)[req.method];
      if (!fn) return send(res, new Response('Method Not Allowed', { status: 405 }));
      return send(res, await fn(await toRequest(req)));
    }
    const file = pathname === '/' ? '/index.html' : pathname === '/admin' ? '/admin.html' : pathname;
    if (!STATIC.has(file)) return send(res, new Response('Not Found', { status: 404 }));
    const data = await readFile(path.join(root, file));
    res.writeHead(200, { 'content-type': types[path.extname(file)] });
    res.end(data);
  } catch (err) {
    console.error(err);
    res.writeHead(500);
    res.end('Internal Server Error');
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
