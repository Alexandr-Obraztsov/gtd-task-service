// Раздача собранного клиента client/dist-e2e на 127.0.0.1:<PORT> (по умолчанию 4174)
// для сквозных тестов. Статический сервер на Node без внешних зависимостей:
// файлы отдаются по расширению, любой путь без файла получает index.html (SPA).

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'client', 'dist-e2e');
const HOST = '127.0.0.1';
const PORT = Number.parseInt(process.env.PORT || '4174', 10);

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
});

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, `http://${HOST}:${PORT}`).pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const filePath = path.join(DIST_DIR, path.normalize(urlPath));
  // Защита от выхода за пределы каталога сборки (../ и абсолютные пути).
  if (!filePath.startsWith(DIST_DIR + path.sep) && filePath !== DIST_DIR) {
    res.writeHead(403).end();
    return;
  }
  fs.stat(filePath, (error, stats) => {
    if (!error && stats.isFile()) {
      sendFile(res, filePath);
      return;
    }
    // SPA: /tasks, /tasks/12 и прочие маршруты клиента отдаются index.html.
    sendFile(res, path.join(DIST_DIR, 'index.html'));
  });
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`клиент раздаётся на http://${HOST}:${PORT}\n`);
});
