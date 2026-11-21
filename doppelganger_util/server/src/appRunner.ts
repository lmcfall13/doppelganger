import { existsSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_LAYOUT } from '@doppelganger/extractor';
import { isAnswering, PortTaken, startMiniApp, waitForFree } from './miniApp';
import type { ProjectInfo } from './projects';

// Runs one project at a time, on the same ports, so the page's phone (/app/) always shows
// whichever project is open. Opening another one stops this one first. Every project
// starts the same way: its server from server/, its phone app from mobile/.

export interface AppRunnerOptions {
  repoRoot: string;
  ports: { server: number; client: number };
  /** Runs before a project starts. */
  beforeStart?: (project: ProjectInfo) => Promise<void> | void;
  /** Runs after a project starts and before open() resolves, such as reading its graph. */
  onStart?: (project: ProjectInfo) => Promise<void> | void;
  log?: (message: string) => void;
}

export function createAppRunner(options: AppRunnerOptions) {
  const log = options.log ?? console.log;
  let active: ProjectInfo | null = null;
  let stop: (() => void) | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function start(project: ProjectInfo, first: boolean) {
    if (active?.slug === project.slug) return;
    if (stop) {
      log(`stopping ${active?.name}`);
      stop();
      stop = null;
      active = null;
      if (!(await waitForFree(options.ports.client))) {
        throw new PortTaken(`Port ${options.ports.client} did not free up after stopping the last project`);
      }
    }
    await options.beforeStart?.(project);
    log(`starting ${project.name} from ${project.root}`);
    const hasServer = existsSync(path.join(options.repoRoot, project.root, PROJECT_LAYOUT.packages[0], 'src', 'index.ts'));
    stop = await startMiniApp({
      repoRoot: options.repoRoot,
      root: project.root,
      name: project.slug,
      client: PROJECT_LAYOUT.client,
      server: hasServer ? { port: options.ports.server } : undefined,
      clientPort: options.ports.client,
      // Only the very first start may pick up a project left running by a killed server.
      reuse: first,
      log,
    });
    active = project;
    await options.onStart?.(project);
  }

  return {
    /** Starts the project, after any open or start already under way. */
    open(project: ProjectInfo, first = false): Promise<void> {
      const next = queue.then(() => start(project, first));
      queue = next.catch(() => undefined);
      return next;
    },
    active: () => active,
    /** True once the phone app's dev server answers, which is when the phone can load it. */
    ready: () => (active ? isAnswering(options.ports.client) : Promise.resolve(false)),
  };
}

export type AppRunner = ReturnType<typeof createAppRunner>;
