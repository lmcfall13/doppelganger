import type { IncomingMessage, ServerResponse } from 'node:http';
import { request } from 'node:http';
import { connect } from 'node:net';
import type { Duplex } from 'node:stream';
import { isLocalHost } from './api';

const PREFIX = '/app';

// Serves the real app from this server's own port, so the page and the app share
// an origin and the page can look inside the app's frame. The app is reached at
// /app/, and everything this server doesn't claim (the app's scripts, assets and
// live-reload connection) goes to its dev server unchanged.
export interface AppProxy {
  handle(req: IncomingMessage, res: ServerResponse, pathname: string): boolean;
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
}

// The app is served under /app/ here, but its own router (Expo Router, React Router) reads the
// browser address as a page name and finds no page called "app". So the page it is sent first
// sets the address to / before any of the app's scripts run. Doppelgänger's proxy does this;
// the app's code is not touched. Everything the app then asks for goes through as before.
const ROOT_ADDRESS = '<script>try{history.replaceState(history.state,"","/"+location.search+location.hash)}catch(e){}</script>';

export function withRootAddress(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + ROOT_ADDRESS + html.slice(head.index + head[0].length);
  return ROOT_ADDRESS + html;
}

export function createAppProxy(options: { port: number }): AppProxy {
  const target = (url: string) => {
    const stripped = url === PREFIX || url.startsWith(`${PREFIX}/`) || url.startsWith(`${PREFIX}?`) ? url.slice(PREFIX.length) : url;
    return stripped.startsWith('/') ? stripped : `/${stripped}`;
  };

  return {
    handle(req, res) {
      if (!isLocalHost(req)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('This server only answers to localhost');
        return true;
      }
      const url = req.url ?? '/';
      const underPrefix = url === PREFIX || url.startsWith(`${PREFIX}/`) || url.startsWith(`${PREFIX}?`);
      // The app's own page (not its scripts) is read whole, so the address reset can go in.
      const wantsPage = underPrefix && req.method === 'GET' && String(req.headers.accept ?? '').includes('text/html');
      const headers = wantsPage ? { ...req.headers, 'accept-encoding': 'identity' } : req.headers;
      const forward = request(
        { host: '127.0.0.1', port: options.port, method: req.method, path: target(url), headers },
        (answer) => {
          const isHtml = wantsPage && String(answer.headers['content-type'] ?? '').includes('text/html');
          if (!isHtml) {
            res.writeHead(answer.statusCode ?? 502, answer.headers);
            answer.pipe(res);
            return;
          }
          const chunks: Buffer[] = [];
          answer.on('data', (chunk: Buffer) => chunks.push(chunk));
          answer.on('end', () => {
            const html = withRootAddress(Buffer.concat(chunks).toString('utf8'));
            const out = { ...answer.headers };
            delete out['content-length'];
            delete out['content-encoding'];
            res.writeHead(answer.statusCode ?? 502, out);
            res.end(html);
          });
          answer.on('error', () => res.destroy());
        },
      );
      forward.on('error', () => {
        if (res.headersSent) {
          res.destroy();
          return;
        }
        res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(`The app is not answering on port ${options.port}`);
      });
      req.pipe(forward);
      return true;
    },

    // A websocket (the dev server's live reload): replay the request, then pass bytes both ways.
    upgrade(req, socket, head) {
      if (!isLocalHost(req)) {
        socket.destroy();
        return;
      }
      const upstream = connect(options.port, '127.0.0.1', () => {
        const lines = [`${req.method} ${target(req.url ?? '/')} HTTP/${req.httpVersion}`];
        for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
        upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
        if (head.length) upstream.write(head);
        upstream.pipe(socket);
        socket.pipe(upstream);
      });
      upstream.on('error', () => socket.destroy());
      socket.on('error', () => upstream.destroy());
    },
  };
}
