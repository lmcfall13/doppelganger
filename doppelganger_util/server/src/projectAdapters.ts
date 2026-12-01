import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import {
  assembleGraph,
  createAdapterHub,
  manifestPath,
  matchInteractions,
  OWN_DIR,
  readManifest,
  watchedFolders,
  type AdapterResult,
  type AdapterType,
  type TestRunResult,
} from '@doppelganger/adapters';
import type { Graph, InteractionRoutes, TestList } from '@doppelganger/extractor/schema';
import { TestsUnavailable } from './miniAppTests';
import { templatesDir, type ScreenMap } from '@doppelganger/extractor';
import { keysFor } from './projectEnv';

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
 * A project made from the template before adapters existed has none of its own. It is given a
 * copy of the template's adapter scripts, in its own .doppelganger/ folder, so that it is plain
 * what reads it and the scripts can be changed with the project. A project that was imported, or
 * has any adapters.json at all, is left alone: nothing guesses that its code is the template's.
 */
export function ensureManifest(projectDir: string, log: (message: string) => void = () => undefined, template: string = path.join(templatesDir, 'project')): boolean {
  if (existsSync(manifestPath(projectDir))) return false;
  if (existsSync(path.join(projectDir, OWN_DIR, 'import.json'))) return false;
  if (!existsSync(path.join(projectDir, 'server', 'tsconfig.json')) || !existsSync(path.join(projectDir, 'mobile', 'package.json'))) return false;
  const from = path.join(template, OWN_DIR);
  if (!existsSync(path.join(from, 'adapters.json'))) return false;
  cpSync(path.join(from, 'adapters'), path.join(projectDir, OWN_DIR, 'adapters'), { recursive: true });
  cpSync(path.join(from, 'adapters.json'), manifestPath(projectDir));
  log(`gave ${path.basename(projectDir)} the template's adapter scripts: it was made from the template before projects had their own`);
  return true;
}

export function createProjectAdapters(options: { projectDir: string; log?: (message: string) => void }) {
  const log = options.log ?? (() => undefined);
  const hub = createAdapterHub({ projectDir: options.projectDir, keys: keysFor(options.projectDir), log });

  const reason = (type: AdapterType): string => {
    const result = hub.current(type);
    return result ? describeResult(result) : `${type} has not been run`;
  };

  return {
    hub,
    /**
     * The graph Doppelgänger shows: the Graph adapter's functions with the Routes adapter's routes
     * put on them. Routes come only from the Routes adapter. Throws why not when there is no graph.
     */
    async graph(): Promise<{ graph: Graph; fingerprints: Record<string, string>; problems: string[] }> {
      const [found, routes, tableUse] = await Promise.all([hub.run('graph'), hub.run('routes'), hub.run('table-use')]);
      if (found.status !== 'ok') throw new Error(`the graph adapter: ${describeResult(found)}`);
      // With `operations` from the Table use adapter, the database gets a node per table and operation.
      const assembled = assembleGraph(found.output.graph, routes.status === 'ok' ? routes.output : undefined, tableUse.status === 'ok' ? tableUse.output.operations : undefined);
      const problems = routes.status === 'ok' ? assembled.problems : [`No routes: the Routes adapter ${describeResult(routes)}`];
      for (const problem of problems.slice(0, 5)) log(`routes: ${problem}`);
      return { graph: assembled.graph, fingerprints: found.output.fingerprints ?? {}, problems };
    },
    /** Runs every adapter the project lists again, remembering those whose files have not changed. */
    refresh: (types?: AdapterType[]) => hub.refresh(types),

    interactions(): InteractionRoutes[] {
      // `calls` are what the client asks for; each is matched to a route the Routes adapter lists, so the two
      // adapters never need to spell a route the same way. This is where the older field name returns.
      return matchInteractions(hub.output('interactions')?.interactions ?? [], hub.output('routes')).map(({ calls, ...rest }) => ({ ...rest, routes: calls }));
    },
    tables: (): Record<string, string[]> => hub.output('table-use')?.tables ?? {},
    /** For each function, the tables it changes. Null when the Table use adapter doesn't say which uses are changes. */
    tableWrites: (): Record<string, string[]> | null => hub.output('table-use')?.writes ?? null,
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
