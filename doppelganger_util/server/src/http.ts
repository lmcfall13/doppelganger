import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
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
// anything else    the built page (doppelganger_util/web/dist), unless `extras` claims the request
export interface HttpExtras {
  /** Handles a request and returns true, or returns false to leave it alone. */
  handle?: (req: IncomingMessage, res: ServerResponse, pathname: string) => boolean;
  /** Text sent as a `features` event on connect and on every change. */
  features?: { current(): string; subscribe(listener: (json: string) => void): () => void };
}

export function createHttpServer(service: GraphService, webDir: string, extras: HttpExtras = {}): Server {
  const clients = new Set<ServerResponse>();
  service.subscribe((json) => {
    for (const client of clients) sendGraph(client, json);
  });
  extras.features?.subscribe((json) => {
    for (const client of clients) sendEvent(client, 'features', json);
  });

  return createServer((req, res) => {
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

    serveStatic(webDir, pathname, res);
  });
}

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
    res.end('The Stack Overview page is not built yet. Run `npm run dg:build`, or use `npm run dg`.');
    return;
  }
  const requested = path.join(webDir, path.normalize(decodeURIComponent(pathname)));
  const inside = requested.startsWith(webDir + path.sep);
  const file = inside && existsSync(requested) && statSync(requested).isFile() ? requested : index;
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
}
