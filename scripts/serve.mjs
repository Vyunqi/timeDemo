#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function parsePort(argv) {
  let raw = null;
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' || arg === '-p') {
      raw = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--port=')) {
      raw = arg.slice('--port='.length);
    }
  }
  if (raw === null || raw === undefined) {
    raw = process.env.PORT;
  }
  if (raw === undefined || raw === null || raw === '') {
    return DEFAULT_PORT;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`[serve] 无效端口：${raw}（应为 1-65535 的整数）`);
    process.exit(1);
  }
  return port;
}

function sendError(res, statusCode, message, extraHeaders) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const body = `${statusCode} ${message}`;
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }, extraHeaders || {}));
  res.end(body);
}

async function handleRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
  } catch (error) {
    sendError(res, 400, 'Bad Request');
    return;
  }
  if (pathname.includes('\0')) {
    sendError(res, 400, 'Bad Request');
    return;
  }
  if (pathname === '/' || pathname === '') {
    pathname = '/index.html';
  }

  const segments = pathname.split('/').filter(Boolean);
  if (segments.some((segment) => segment.startsWith('.'))) {
    sendError(res, 403, 'Forbidden');
    return;
  }

  const filePath = path.resolve(ROOT_DIR, `.${pathname}`);
  const rootPrefix = ROOT_DIR.endsWith(path.sep) ? ROOT_DIR : ROOT_DIR + path.sep;
  if (filePath !== ROOT_DIR && !filePath.startsWith(rootPrefix)) {
    sendError(res, 403, 'Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
      sendError(res, 404, 'Not Found');
    } else {
      sendError(res, 403, 'Forbidden');
    }
    return;
  }
  if (!stat.isFile()) {
    sendError(res, 404, 'Not Found');
    return;
  }

  const extension = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendError(res, 500, 'Internal Server Error');
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

const port = parsePort(process.argv);
const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error('[serve] 请求处理失败：', error);
    sendError(res, 500, 'Internal Server Error');
  });
});

server.on('error', (error) => {
  if (error && error.code === 'EADDRINUSE') {
    console.error(`[serve] 端口 ${port} 已被占用，请使用 --port <端口> 或环境变量 PORT 指定其他端口。`);
  } else {
    console.error('[serve] 服务启动失败：', error);
  }
  process.exit(1);
});

server.listen(port, HOST, () => {
  console.log('番茄闹钟 Demo 本地服务已启动');
  console.log(`访问地址：http://${HOST}:${port}`);
  console.log('按 Ctrl+C 停止服务');
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(0);
  }, 1000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
