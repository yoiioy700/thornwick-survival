import { createReadStream, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME_ROOT = resolve(fileURLToPath(new URL('./game', import.meta.url)));

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
};

function resolvePort(): number {
  const args = process.argv.slice(2);
  const flagIndex = args.indexOf('--port');
  const cliPort = flagIndex >= 0 ? Number(args[flagIndex + 1]) : NaN;
  if (Number.isInteger(cliPort) && cliPort > 0 && cliPort < 65536) {
    return cliPort;
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) {
    return envPort;
  }
  return 8080;
}

function sendText(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(body);
}

function serveStaticFile(req: IncomingMessage, res: ServerResponse): void {
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(res, 405, 'Method Not Allowed');
    return;
  }

  let pathname: string;
  try {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    pathname = decodeURIComponent(reqUrl.pathname);
  } catch {
    sendText(res, 400, 'Bad Request');
    return;
  }

  if (pathname === '/' || pathname.endsWith('/')) {
    pathname += 'index.html';
  }

  const sanitized = normalize(pathname).replace(/^[/\\]+/, '');
  const candidate = resolve(join(GAME_ROOT, sanitized));
  if (candidate !== GAME_ROOT && !candidate.startsWith(GAME_ROOT + sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  let byteSize = 0;
  try {
    const fileStats = statSync(candidate);
    if (!fileStats.isFile()) {
      sendText(res, 404, 'Not Found');
      return;
    }
    byteSize = fileStats.size;
  } catch {
    sendText(res, 404, 'Not Found');
    return;
  }

  const ext = extname(candidate).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME_TYPES[ext] ?? 'application/octet-stream',
    'content-length': String(byteSize),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });

  if (method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(candidate).pipe(res);
}

const port = resolvePort();
const httpServer = createServer(serveStaticFile);

httpServer.listen(port, '127.0.0.1', () => {
  console.log(`Thornwick static server running at http://127.0.0.1:${port}/`);
});
