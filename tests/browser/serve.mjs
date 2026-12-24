// npm run test:browser: сайтыг энэ компьютер дээр нээж, хөтчийн тестийн хаягийг хэвлэнэ.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), PORT = +process.env.PORT || 4173;
const TYPES = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const file = (f) => stat(f).then((s) => s.isFile(), () => false);
http.createServer(async (req, res) => {
  const p = path.join(ROOT, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (p.startsWith(ROOT) && !/[\\/](\.|node_modules)/.test(p.slice(ROOT.length))) {
    for (const f of [p, p + '.html', path.join(p, 'index.html')]) if (await file(f)) {
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
      return res.end(await readFile(f));
    }
  }
  res.writeHead(404).end('Not found');
}).listen(PORT, '127.0.0.1', () => console.log(`Хөтчөөр нээнэ үү: http://localhost:${PORT}/tests/browser/`));
