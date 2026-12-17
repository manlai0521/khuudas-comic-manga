// Компьютер дээр ажиллуулах сервер: npm run dev  →  http://localhost:3000
// Vercel дээр энэ файл ашиглагдахгүй.
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';

try { process.loadEnvFile('.env.local'); } catch {}

const { GET, POST } = await import('./api/library.js');
const upload = await import('./api/upload.js');
const { checkKey, mode, saveLocalFile } = await import('./lib/store.js');

const PORT = +process.env.PORT || 3000;
const PUB = path.resolve('.');
const HIDDEN = /(^|\/)(\.[^/]*|node_modules|api|lib|dev\.js|package(-lock)?\.json)(\/|$)/;
const FILES = path.resolve('.data/files');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };

const readBody = async (req) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
};

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

async function sendFile(res, file) {
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const p = url.pathname;
    if (p === '/api/library' || p === '/api/upload') {
      const body = req.method === 'POST' ? await readBody(req) : undefined;
      const request = new Request(url, { method: req.method, headers: req.headers, body });
      const fn = p === '/api/upload' ? upload.POST : req.method === 'POST' ? POST : GET;
      return send(res, await fn(request));
    }
    if (p === '/api/upload-local' && req.method === 'POST') {
      if (mode() !== 'local') return send(res, Response.json({ error: 'not_local' }, { status: 400 }));
      if (!checkKey(req.headers['x-admin-key'])) return send(res, Response.json({ error: 'unauthorized' }, { status: 401 }));
      if (!/^image\/(jpeg|png|webp|gif)$/.test(req.headers['content-type'] || '')) return send(res, Response.json({ error: 'bad_type' }, { status: 400 }));
      const urlOut = await saveLocalFile(url.searchParams.get('name') || 'page.jpg', await readBody(req));
      return send(res, Response.json({ url: urlOut }));
    }
    if (p.startsWith('/files/')) return sendFile(res, path.join(FILES, path.basename(p)));
    let rel = path.normalize(decodeURIComponent(p)).replace(/^([/\\])+/, '');
    if (rel === '.') rel = '';
    const file = path.join(PUB, rel);
    if (!file.startsWith(PUB) || HIDDEN.test(rel.replace(/\\/g, '/'))) return res.writeHead(404).end('Not found');
    const st = await fs.stat(file).catch(() => null);
    if (st?.isDirectory()) return sendFile(res, path.join(file, 'index.html'));
    if (!st && !path.extname(file)) return sendFile(res, file + '.html'); // Vercel-ийн cleanUrls-тэй адил
    return sendFile(res, file);
  } catch (e) {
    console.error(e);
    res.writeHead(500).end('Server error');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Хуудас: http://localhost:${PORT}  (хадгалах сан: ${mode() === 'blob' ? 'Vercel Blob' : '.data хавтас'})`);
});
