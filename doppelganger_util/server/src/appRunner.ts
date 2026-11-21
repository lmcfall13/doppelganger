import type { AppInfo } from './builtApps';
import { isAnswering, PortTaken, startMiniApp, waitForFree } from './miniApp';

// Runs one app at a time on the client port, so the page's phone (/app/) always
// shows whichever app is open. Opening another app stops this one first.

export interface AppRunnerOptions {
  repoRoot: string;
  clientPort: number;
  /** How to start the to-do app, which has a server and a client folder. */
  example: { slug: string; client: string; serverPort: number; dbFile: string };
  /** Runs before an app starts, such as installing its packages. */
  beforeStart?: (app: AppInfo) => Promise<void> | void;
  /** Runs after an app starts and before open() resolves, such as reading its graph. */
  onStart?: (app: AppInfo) => Promise<void> | void;
  log?: (message: string) => void;
}

export function createAppRunner(options: AppRunnerOptions) {
  const log = options.log ?? console.log;
  let active: AppInfo | null = null;
  let stop: (() => void) | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function start(app: AppInfo, first: boolean) {
    if (active?.slug === app.slug) return;
    if (stop) {
      log(`stopping ${active?.name}`);
      stop();
      stop = null;
      active = null;
      if (!(await waitForFree(options.clientPort))) {
        throw new PortTaken(`Port ${options.clientPort} did not free up after stopping the last app`);
      }
    }
    const example = app.slug === options.example.slug;
    await options.beforeStart?.(app);
    log(`starting ${app.name} from ${app.root}`);
    stop = await startMiniApp({
      repoRoot: options.repoRoot,
      root: app.root,
      name: app.slug,
      client: example ? options.example.client : '',
      server: example ? { port: options.example.serverPort, dbFile: options.example.dbFile } : undefined,
      clientPort: options.clientPort,
      // Only the very first start may pick up an app left running by a killed server.
      reuse: first,
      log,
    });
    active = app;
    await options.onStart?.(app);
  }

  return {
    /** Starts the app, after any open or start already under way. */
    open(app: AppInfo, first = false): Promise<void> {
      const next = queue.then(() => start(app, first));
      queue = next.catch(() => undefined);
      return next;
    },
    active: () => active,
    /** True once the app's dev server answers, which is when the phone can load it. */
    ready: () => (active ? isAnswering(options.clientPort) : Promise.resolve(false)),
  };
}

export type AppRunner = ReturnType<typeof createAppRunner>;
