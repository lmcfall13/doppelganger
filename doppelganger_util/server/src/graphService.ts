import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// Holds the current graph.json text. refresh() re-extracts, and when the text
// changes it rewrites the file and tells every subscriber.
export interface GraphService {
  current(): string;
  refresh(): Promise<void>;
  subscribe(listener: (json: string) => void): () => void;
}

export function createGraphService(options: {
  build: () => string | Promise<string>;
  outFile: string;
  log?: (message: string) => void;
}): GraphService {
  const log = options.log ?? console.log;
  const listeners = new Set<(json: string) => void>();
  let current = existsSync(options.outFile) ? readFileSync(options.outFile, 'utf8').replace(/\r\n/g, '\n') : '';
  let running: Promise<void> | undefined;
  let again = false;

  async function runOnce() {
    try {
      const json = await options.build();
      if (json === current) return;
      current = json;
      writeFileSync(options.outFile, json);
      for (const listener of listeners) listener(json);
    } catch (error) {
      // Mid-edit code can fail to extract. Keep serving the last good graph.
      log(`extraction failed, keeping the last graph: ${error instanceof Error ? error.message : error}`);
    }
  }

  return {
    current: () => current,
    refresh() {
      // One extraction at a time. A change during a run queues one more run.
      if (running) {
        again = true;
        return running;
      }
      running = (async () => {
        do {
          again = false;
          await runOnce();
        } while (again);
      })().finally(() => {
        running = undefined;
      });
      return running;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
