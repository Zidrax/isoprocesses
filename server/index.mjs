import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GASES, simulate, ValidationError } from './model.mjs';

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';
const origin = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8',
};

function respond(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
}

export async function handleRequest(req, res) {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (req.method === 'OPTIONS') return respond(res, 204, null);
  if (req.method === 'GET' && pathname === '/api/health') return respond(res, 200, { status: 'ok' });
  if (req.method === 'GET' && pathname === '/api/gases') return respond(res, 200, { gases: GASES });
  if (req.method === 'POST' && pathname === '/api/simulate') {
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16_384) return respond(res, 413, { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Слишком большой запрос.' } });
      }
      let input;
      try { input = JSON.parse(body); }
      catch { throw new ValidationError('Некорректный JSON.'); }
      return respond(res, 200, simulate(input));
    } catch (error) {
      if (error instanceof ValidationError) return respond(res, 400, { error: { code: 'VALIDATION_ERROR', message: error.message } });
      console.error(error);
      return respond(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Ошибка сервера.' } });
    }
  }
  if (pathname.startsWith('/api/')) return respond(res, 404, { error: { code: 'NOT_FOUND', message: 'Маршрут не найден.' } });
  if (req.method === 'GET' || req.method === 'HEAD') {
    const requested = pathname === '/' ? '/index.html' : pathname;
    const candidate = pathModuleResolve(dist, requested);
    try {
      const data = await readFile(candidate);
      res.writeHead(200, { 'Content-Type': mime[path.extname(candidate)] ?? 'application/octet-stream' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error;
      try {
        const html = await readFile(path.join(dist, 'index.html'));
        res.writeHead(200, { 'Content-Type': mime['.html'] });
        return res.end(req.method === 'HEAD' ? undefined : html);
      } catch {
        return respond(res, 404, { error: { code: 'NOT_FOUND', message: 'Сборка интерфейса не найдена. Запустите npm run build.' } });
      }
    }
  }
  return respond(res, 404, { error: { code: 'NOT_FOUND', message: 'Маршрут не найден.' } });
}

function pathModuleResolve(root, requested) {
  const resolved = path.resolve(root, '.' + requested);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return path.join(root, 'index.html');
  return resolved;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = http.createServer(handleRequest);
  server.listen(port, host, () => console.log(`Gas simulation API: http://${host}:${port}`));
}
