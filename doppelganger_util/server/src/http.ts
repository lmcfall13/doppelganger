import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import type { GraphService } from './graphService';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// GET /graph.json  the current graph
// GET /events      server-sent events: `graph` with the full graph on connect and on every change
// GET /            the built page (doppelganger_util/web/dist/index.html)
// GET /__dg/*      the page's files
// anything else    `extras.fallback` (the real app), or 404
export interface HttpExtras {
  /** Handles a request and returns true, or returns false to leave it alone. */
  handle?: (req: IncomingMessage, res: ServerResponse, pathname: string) => boolean;
  /** Text sent as a `features` event on connect and on every change. */
  features?: { current(): string; subscribe(listener: (json: string) => void): () => void };
  /** Takes every request nothing else claimed. */
  fallback?: (req: IncomingMessage, res: ServerResponse, pathname: string) => boolean;
  /** Takes websocket upgrades. Without it they are refused. */
  upgrade?: (req: IncomingMessage, socket: Duplex, head: Buffer) => void;
}

export function createHttpServer(service: GraphService, webDir: string, extras: HttpExtras = {}): Server {
  const clients = new Set<ServerResponse>();
  service.subscribe((json) => {
    for (const client of clients) sendGraph(client, json);
  });
  extras.features?.subscribe((json) => {
    for (const client of clients) sendEvent(client, 'features', json);
  });

  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');

    if (extras.handle?.(req, res, pathname)) return;

    if (pathname === '/graph.json') {
      res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
      res.end(service.current());
      return;
    }

    if (pathname === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      sendGraph(res, service.current());
      if (extras.features) sendEvent(res, 'features', extras.features.current());
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    if (pathname === '/' || pathname.startsWith(`${PAGE_PREFIX}/`)) {
      serveStatic(webDir, pathname === '/' ? '/index.html' : pathname.slice(PAGE_PREFIX.length), res);
      return;
    }

    if (extras.fallback?.(req, res, pathname)) return;

    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Nothing at ${pathname}`);
  });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (extras.upgrade) extras.upgrade(req, socket, head);
    else socket.destroy();
  });
  return server;
}

/** The page's built files live under this path, so every other path can belong to the app. */
const PAGE_PREFIX = '/__dg';

// Each line of graph.json goes on its own `data:` line, so the client gets the exact text back.
function sendGraph(res: ServerResponse, json: string) {
  sendEvent(res, 'graph', json);
}

function sendEvent(res: ServerResponse, event: string, text: string) {
  res.write(`event: ${event}\n${text.replace(/\n$/, '').split('\n').map((line) => `data: ${line}`).join('\n')}\n\n`);
}

function serveStatic(webDir: string, pathname: string, res: ServerResponse) {
  const index = path.join(webDir, 'index.html');
  if (!existsSync(index)) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('The page is not built yet. Run `npm run dg:build`, or use `npm run dg`.');
    return;
  }
  const requested = path.join(webDir, path.normalize(decodeURIComponent(pathname)));
  const inside = requested.startsWith(webDir + path.sep);
  if (!inside || !existsSync(requested) || !statSync(requested).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Nothing at ${pathname}`);
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(requested)] ?? 'application/octet-stream' });
  res.end(readFileSync(requested));
}
