// One live connection to the server's /events, shared by every part of the page.
// State streams (graph, features, explanations, screens, tests) arrive whole on connect and after
// every change; the latest is kept, so a part of the page that subscribes late
// still gets it. Messages (chat, command) are one-off and never kept.
// EventSource reconnects by itself.

const STATE = ['graph', 'features', 'explanations', 'screens', 'tests'] as const;
// chat is the Build agent's; design-chat and test-chat are the Design and Test agents' (vault/Decisions/0040).
const MESSAGES = ['chat', 'design-chat', 'test-chat', 'command'] as const;
export type StateEvent = (typeof STATE)[number];
export type MessageEvent = (typeof MESSAGES)[number];

let source: EventSource | null = null;
const latest = new Map<string, string>();
const handlers = new Map<string, Set<(data: string) => void>>();
const connection = new Set<(live: boolean) => void>();

function connect(): EventSource | null {
  if (source) return source;
  // Outside a browser, such as in tests, there is nothing to connect to.
  if (typeof EventSource === 'undefined') return null;
  source = new EventSource('/events');
  for (const name of [...STATE, ...MESSAGES]) {
    source.addEventListener(name, (event) => {
      const data = (event as globalThis.MessageEvent<string>).data;
      if ((STATE as readonly string[]).includes(name)) latest.set(name, data);
      for (const handler of handlers.get(name) ?? []) handler(data);
    });
  }
  source.onopen = () => {
    for (const listener of connection) listener(true);
  };
  source.onerror = () => {
    for (const listener of connection) listener(false);
  };
  return source;
}

/** Calls `handler` with each event's data. A state stream's latest value is passed at once. */
export function onEvent(name: StateEvent | MessageEvent, handler: (data: string) => void): () => void {
  connect();
  if (!handlers.has(name)) handlers.set(name, new Set());
  handlers.get(name)!.add(handler);
  const known = latest.get(name);
  if (known !== undefined) handler(known);
  return () => handlers.get(name)!.delete(handler);
}

/** Told when the connection opens (true) or drops (false). */
export function onConnection(listener: (live: boolean) => void): () => void {
  connect();
  connection.add(listener);
  return () => connection.delete(listener);
}
