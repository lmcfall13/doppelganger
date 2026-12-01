import { randomUUID } from 'node:crypto';
import type { MessageSource } from './http';

// One-off messages to the open Workstation pages, over the same server-sent events
// as the graph: chat messages as they stream, and commands such as "show this
// feature". A command can wait for a page to answer, which it does with
// POST /api/page/replies/:id.

/** `stay`: the scope may be shown over the feature that is open on the page, which then stays open. */
export type PageCommand = { type: 'show-feature'; key: string } | { type: 'show-scope'; scope: string; stay?: boolean };

export interface PageChannel extends MessageSource {
  /** Sends an event to every page connected now. */
  send(event: string, data: unknown): void;
  /** Sends a command and waits for the first page to answer. Null when no page is open or none answers in time. */
  request(command: PageCommand, timeoutMs?: number): Promise<unknown | null>;
  /** A page's answer. False when nothing is waiting for that ID. */
  reply(id: string, body: unknown): boolean;
  /** Told by the HTTP server how many pages are connected. */
  connected(count: number): void;
}

export function createPageChannel(): PageChannel {
  const listeners = new Set<(event: string, text: string) => void>();
  const waiting = new Map<string, (body: unknown) => void>();
  let pages = 0;

  const channel: PageChannel = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send(event, data) {
      const text = JSON.stringify(data);
      for (const listener of listeners) listener(event, text);
    },
    request(command, timeoutMs = 3000) {
      if (pages === 0) return Promise.resolve(null);
      const id = randomUUID();
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiting.delete(id);
          resolve(null);
        }, timeoutMs);
        waiting.set(id, (body) => {
          clearTimeout(timer);
          waiting.delete(id);
          resolve(body);
        });
        channel.send('command', { id, ...command });
      });
    },
    reply(id, body) {
      const answer = waiting.get(id);
      if (!answer) return false;
      answer(body);
      return true;
    },
    connected(count) {
      pages = count;
    },
  };
  return channel;
}
