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
// GET /events      server-sent events: `graph` with the full graph on connect and on every
//                  change, then each of `extras.streams` the same way, plus one-off messages
// GET /            the built page (doppelganger_util/web/dist/index.html)
// GET /__dg/*      the page's files
// anything else    `extras.fallback` (the real app), or 404

/** A named piece of state the page keeps in step with, such as `features` or `explanations`. */
export interface EventStream {
  event: string;
  /** The whole state as text, sent on connect. */
  current(): string;
  /** Called with the whole new state whenever it changes. */
  subscribe(listener: (text: string) => void): () => void;
}

/** One-off events, such as `chat` and `command`. Sent to the pages connected now and never replayed. */
export interface MessageSource {
  subscribe(listener: (event: string, text: string) => void): () => void;
  /** Told how many pages are connected, whenever that changes. */
  connected?(count: number): void;
}

export interface HttpExtras {
  /** Handles a request and returns true, or returns false to leave it alone. */
  handle?: (req: IncomingMessage, res: ServerResponse, pathname: string) => boolean;
  /** Sent in this order after the graph, on connect and on every change. */
  streams?: EventStream[];
  messages?: MessageSource;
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
  for (const stream of extras.streams ?? []) {
    stream.subscribe((text) => {
      for (const client of clients) sendEvent(client, stream.event, text);
    });
  }
  extras.messages?.subscribe((event, text) => {
    for (const client of clients) sendEvent(client, event, text);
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
      for (const stream of extras.streams ?? []) sendEvent(res, stream.event, stream.current());
      clients.add(res);
      extras.messages?.connected?.(clients.size);
      req.on('close', () => {
        clients.delete(res);
        extras.messages?.connected?.(clients.size);
      });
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
