import path from 'node:path';
import { createAdapterHub, fillRun } from '@doppelganger/adapters';
import { startFromRun } from './appStart';
import { isAnswering, PortTaken, waitForFree } from './miniApp';
import { neededEnv } from './projectEnv';
import { describeResult, ensureManifest } from './projectAdapters';
import type { ProjectInfo } from './projects';

// Runs one project at a time, on the same ports, so the page's phone (/app/) always shows
// whichever project is open. Opening another one stops this one first. A project starts the
// way its Run adapter says (vault/Specs/Adapters.md), and one with no working Run adapter doesn't
// start: the page says why.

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
  let pageStorage: Record<string, string> = {};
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
    const projectDir = path.join(options.repoRoot, project.root);
    ensureManifest(projectDir, log);
    const found = await createAdapterHub({ projectDir, log }).run('run');
    if (found.status !== 'ok') {
      // Nothing to start. The project is still opened, so its other adapters can be read and its Run adapter written.
      log(`not starting ${project.name}: its Run adapter ${describeResult(found)}`);
      active = project;
      await options.onStart?.(project);
      return;
    }
    pageStorage = fillRun(found.output, options.ports).web?.storage ?? {};
    stop = await startFromRun({
      projectDir,
      run: found.output,
      // The keys the person gave for the names the Run adapter says it needs, and nothing else of ours.
      env: neededEnv(projectDir, found.output.needs),
      ports: options.ports,
      name: project.slug,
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
    /** Stops what is running, such as when the server shuts down. */
    stop(): void {
      stop?.();
      stop = null;
      active = null;
    },
    /**
     * Starts the open project again from its Run adapter. An import is opened before its Run adapter is written, so nothing was
     * started then; when the adapter is there (the agent has finished), this starts it.
     */
    restart(project: ProjectInfo): Promise<void> {
      const next = queue.then(async () => {
        if (active?.slug !== project.slug) return start(project, false);
        if (stop) {
          log(`restarting ${project.name}`);
          stop();
          stop = null;
        }
        active = null;
        for (const port of [options.ports.server, options.ports.client]) await waitForFree(port);
        return start(project, false);
      });
      queue = next.catch(() => undefined);
      return next;
    },
    active: () => active,
    /** What the open project's Run adapter says its page's storage starts with. */
    pageStorage: () => pageStorage,
    /** True once the phone app's dev server answers, which is when the phone can load it. */
    ready: () => (active ? isAnswering(options.ports.client) : Promise.resolve(false)),
  };
}

export type AppRunner = ReturnType<typeof createAppRunner>;
