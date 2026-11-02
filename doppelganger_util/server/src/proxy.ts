import { request, type IncomingMessage, type ServerResponse } from 'node:http';
import { findEntryNode } from '@doppelganger/extractor/queries';
import type { Graph, RecordedRequest } from '@doppelganger/extractor/schema';
import { isLocalHost } from './api';

const PREFIX = '/app-api';
const LOG_SIZE = 200;

// Sits between the real app and its server, so we can see which routes an
// interaction hits. Only the method and path are recorded: headers, bodies and
// query strings hold the app's data and tokens, and those stay with the app.
export interface RequestProxy {
  handle(req: IncomingMessage, res: ServerResponse, pathname: string): boolean;
  log(): RecordedRequest[];
  clear(): void;
}

export function createRequestProxy(options: { port: number; graph: () => Graph }): RequestProxy {
  let log: RecordedRequest[] = [];

  return {
    log: () => [...log],
    clear() {
      log = [];
    },
    handle(req, res, pathname) {
      if (pathname !== PREFIX && !pathname.startsWith(`${PREFIX}/`)) return false;

      if (!isLocalHost(req)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('This server only answers to localhost');
        return true;
      }

      const method = req.method ?? 'GET';
      const path = pathname.slice(PREFIX.length) || '/';
      if (method !== 'OPTIONS') {
        const found = findEntryNode(options.graph(), method, path);
        log.push({
          method,
          path,
          entry: found ? (options.graph().nodes[found.id].entry ?? null) : null,
          at: new Date().toISOString(),
        });
        if (log.length > LOG_SIZE) log = log.slice(-LOG_SIZE);
      }

      const query = (req.url ?? '').includes('?') ? (req.url ?? '').slice((req.url ?? '').indexOf('?')) : '';
      const forward = request(
        { host: '127.0.0.1', port: options.port, method, path: `${path}${query}`, headers: req.headers },
        (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(res);
        },
      );
      forward.on('error', () => {
        if (res.headersSent) {
          res.destroy();
          return;
        }
        res.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
        res.end(JSON.stringify({ error: `The mini-app's server is not answering on port ${options.port}` }));
      });
      req.pipe(forward);
      return true;
    },
  };
}
