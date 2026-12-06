// Production bundle server and same-origin API proxy; no npm dependencies.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
}
const host = option('--host', '127.0.0.1');
const port = Number(option('--port', '5173'));
const apiPort = Number(option('--api-port', '8000'));
if (![port, apiPort].every(value => Number.isInteger(value) && value > 0 && value < 65536)) {
  throw new Error('Invalid server port');
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), 'dist');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
};
const server = http.createServer(async (request, response) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400).end(); return; }
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const upstream = http.request({
      hostname: '127.0.0.1', port: apiPort, path: request.url,
      method: request.method, headers: { ...request.headers, host: `127.0.0.1:${apiPort}` },
    }, incoming => {
      response.writeHead(incoming.statusCode ?? 502, incoming.headers);
      incoming.pipe(response);
    });
    upstream.setTimeout(30000, () => upstream.destroy(new Error('API timeout')));
    upstream.on('error', () => {
      if (!response.headersSent) response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ success: false, data: null, message: 'Сервер API недоступен', error_code: 'BAD_GATEWAY' }));
    });
    request.on('aborted', () => upstream.destroy());
    request.pipe(upstream);
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end(); return;
  }
  let target = resolve(root, '.' + pathname);
  if (target !== root && !target.startsWith(root + sep)) { response.writeHead(403).end(); return; }
  try {
    let info;
    try { info = await stat(target); } catch { /* SPA route or missing asset. */ }
    if (!info?.isFile()) {
      if (extname(pathname)) { response.writeHead(404).end(); return; }
      target = resolve(root, 'index.html'); info = await stat(target);
    }
    response.writeHead(200, {
      'Content-Type': mime[extname(target)] ?? 'application/octet-stream',
      'Content-Length': info.size, 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': extname(target) === '.html' ? 'no-store' : 'public, max-age=3600',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(target).on('error', () => response.destroy()).pipe(response);
  } catch { response.writeHead(503).end('Build web/dist before starting the website.'); }
});
server.listen(port, host, () => console.log(`Web: http://${host}:${port}`));
