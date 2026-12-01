import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  createAdapterHub,
  manifestPath,
  OWN_DIR,
  readManifest,
  stockAdapters,
  todoShapedManifest,
  watchedFolders,
  type AdapterResult,
  type AdapterType,
  type TestRunResult,
} from '@doppelganger/adapters';
import type { InteractionRoutes, RouteEntry, TestList } from '@doppelganger/extractor/schema';
import { TestsUnavailable } from './miniAppTests';
import type { ScreenMap } from '@doppelganger/extractor';

// How the workspace reads a project: only through its adapters (vault/Decisions/0041). This
// wraps the adapter hub with what the services need, which is the last good output of each
// adapter, read without waiting. When an adapter has no good output, the read is empty and
// `statuses()` says why, so a tab can show the reason.

export interface AdapterStatus {
  type: AdapterType;
  /** `on-request` is an adapter that is asked about one thing at a time (a table's rows, a run of tests), so it has no standing output. */
  status: AdapterResult['status'] | 'on-request';
  /** Why, in words, when the status is not `ok`. */
  reason?: string;
}

export function describeResult(result: AdapterResult): string {
  switch (result.status) {
    case 'ok':
      return 'ok';
    case 'invalid':
      return `its output does not match the contract: ${result.problems.slice(0, 3).join('; ')}`;
    case 'unavailable':
    case 'missing':
      return result.reason;
    default:
      return result.message;
  }
}

/**
 * A project made before adapters, laid out like the to-do app (a phone app in mobile/ and a
 * server in server/), is given the stock adapters, written down in its adapters.json so
 * that it is plain what reads it. A project that was imported, or has any adapters.json at
 * all, is left alone: nothing guesses that its code is shaped like the to-do app's.
 */
export function ensureManifest(projectDir: string, log: (message: string) => void = () => undefined): boolean {
  if (existsSync(manifestPath(projectDir))) return false;
  if (existsSync(path.join(projectDir, OWN_DIR, 'import.json'))) return false;
  if (!existsSync(path.join(projectDir, 'server', 'tsconfig.json')) || !existsSync(path.join(projectDir, 'mobile', 'package.json'))) return false;
  mkdirSync(path.dirname(manifestPath(projectDir)), { recursive: true });
  writeFileSync(manifestPath(projectDir), JSON.stringify(todoShapedManifest(), null, 2) + '\n');
  log(`gave ${path.basename(projectDir)} the stock adapters: it is laid out like the to-do app`);
  return true;
}

export function createProjectAdapters(options: { projectDir: string; log?: (message: string) => void }) {
  const log = options.log ?? (() => undefined);
  const hub = createAdapterHub({ projectDir: options.projectDir, stock: stockAdapters, log });

  const reason = (type: AdapterType): string => {
    const result = hub.current(type);
    return result ? describeResult(result) : `${type} has not been run`;
  };

  return {
    hub,
    /** Runs the graph adapter now (or returns its remembered output) and gives its output, or throws why not. */
    async graph() {
      const result = await hub.run('graph');
      if (result.status !== 'ok') throw new Error(`the graph adapter: ${describeResult(result)}`);
      return result.output;
    },
    /** The routes the Routes adapter reported: the only copy of the routes. Empty when it has nothing. */
    async routes(): Promise<{ routes: RouteEntry[]; reason?: string }> {
      const result = await hub.run('routes');
      if (result.status !== 'ok') return { routes: [], reason: describeResult(result) };
      return { routes: result.output.routes };
    },
    /** Runs every adapter the project lists again, remembering those whose files have not changed. */
    refresh: (types?: AdapterType[]) => hub.refresh(types),

    interactions(): InteractionRoutes[] {
      // `calls` are the routes an action leads to, written as a route is: this is where the older field name returns.
      return (hub.output('interactions')?.interactions ?? []).map(({ calls, ...rest }) => ({ ...rest, routes: calls }));
    },
    tables: (): Record<string, string[]> => hub.output('table-use')?.tables ?? {},
    tests(): TestList {
      return hub.output('tests')?.tests ?? { tests: [], unnumbered: [], duplicates: [], unstructured: [] };
    },
    screens(): ScreenMap {
      return hub.output('screens')?.screens ?? { screens: [], unlisted: [], problems: [`The screens adapter has nothing: ${reason('screens')}`] };
    },

    /** Runs the tests with these numbers through the Test results adapter. Throws TestsUnavailable when it can't. */
    async testResults(ids: string[]): Promise<TestRunResult[]> {
      const result = await hub.run('test-results', ['--tests', ids.join(',')]);
      if (result.status !== 'ok') throw new TestsUnavailable(`The Test results adapter can't run the tests: ${describeResult(result)}`);
      return result.output.results;
    },

    /** Each listed adapter, and whether it is working. */
    statuses(): AdapterStatus[] {
      const read = readManifest(options.projectDir);
      if (!read.ok) return [];
      return read.manifest.adapters.map(({ type }) => {
        const result = hub.current(type);
        if (!result && (type === 'database-rows' || type === 'test-results')) return { type, status: 'on-request' as const };
        return result ? { type, status: result.status, ...(result.status === 'ok' ? {} : { reason: describeResult(result) }) } : { type, status: 'missing' as const, reason: 'not run yet' };
      });
    },

    /** The folders under the project to watch so a change to anything an adapter reads is noticed. */
    watchFolders(): string[] {
      const read = readManifest(options.projectDir);
      if (!read.ok) return [];
      const globs = read.manifest.adapters.filter((item) => item.status === 'exact').flatMap((item) => item.reads ?? []);
      return watchedFolders(globs).map((folder) => path.join(options.projectDir, folder));
    },
  };
}

export type ProjectAdapters = ReturnType<typeof createProjectAdapters>;
