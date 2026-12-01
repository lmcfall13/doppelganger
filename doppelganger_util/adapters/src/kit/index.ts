import { extractWithFingerprints, findNumberedTests, findRoutes, findScreens, findTableUse, type RouteOptions } from '@doppelganger/extractor';
import type { Graph } from '@doppelganger/extractor/schema';
import { contractName, isAdapterType } from '../contracts';
import type { GraphFunction, GraphOutput, InteractionsOutput, RoutesOutput, ScreensOutput, TableUseOutput, TestResultsOutput, TestsOutput } from '../contracts';
import type { KitContext } from './context';
import { parseRunnerSettings, testResultsRunner } from './runnerTests';
import { databaseRowsSqlite, databaseSchemaSqlite } from './sqlite';
import { testResults } from './testResults';
import { where } from './where';

// The kit: what a project's adapter scripts can call (vault/Decisions/0041). An adapter is a
// file in the project's own .doppelganger/adapters/ folder. Doppelgänger runs it with `node`, and
// it loads this kit with
//
//   const kit = await import(process.env.DG_KIT);
//   await kit.main(() => kit.extractor.graph({ packages: ['server'] }));
//
// There is no adapter that lives inside Doppelgänger: every project, the to-do app included, is
// read by scripts in its own folder. The kit only holds code those scripts share:
// - `extractor`: the readers for code written the way the to-do app is (an Express server in
//   TypeScript, a React Native app that calls `request(method, path)`, numbered Vitest tests);
// - `runTests`: runs any project's Jest or Vitest tests and records which functions each ran;
// - `sqliteSchema` and `sqliteRows`: read a SQLite database's tables and rows;
// - `tsMorph`: the TypeScript reader, for adapters that read code themselves.

/** Absolute path of the project being read. Also the adapter's working folder. */
export const projectDir: string = process.env.DG_PROJECT_DIR ?? process.cwd();
/** The adapter's `settings` from the project's adapters.json. */
export const settings: Record<string, unknown> = JSON.parse(process.env.DG_ADAPTER_SETTINGS ?? '{}');
/** What the adapter was asked, such as `--tests T001,T002` or `--table todos --limit 50 --offset 0`. */
export const args: string[] = process.argv.slice(2);

/** Says the adapter can't answer exactly, and why. Return it from `main`'s function. */
export const unavailable = (why: string): { unavailable: string } => ({ unavailable: why });

/**
 * Runs an adapter: calls `read`, and prints what it returns as the one JSON document Doppelgänger
 * reads, with the contract line added. If `read` throws, the error goes to stderr and the adapter
 * fails, so nothing half-read is ever printed.
 */
export async function main(read: () => unknown | Promise<unknown>): Promise<void> {
  const type = process.env.DG_ADAPTER_TYPE;
  if (!isAdapterType(type)) {
    console.error('DG_ADAPTER_TYPE is not set: an adapter is run by Doppelgänger, or with run_adapter');
    process.exitCode = 2;
    return;
  }
  try {
    const fields = await read();
    if (typeof fields !== 'object' || fields === null) throw new Error('the adapter returned nothing to print');
    await new Promise<void>((resolve, reject) => process.stdout.write(JSON.stringify({ contract: contractName(type), ...fields }), (error) => (error ? reject(error) : resolve())));
  } catch (error) {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exitCode = 1;
  }
}

/** Where a project written the way the to-do app is keeps things. Each has the to-do app's place as its default. */
export interface Layout {
  /** The server folders the graph is read from, each with a tsconfig.json. Default `['server']`. */
  packages?: string[];
  /** The folders with numbered tests. Default `['server', 'shared']`. */
  testPackages?: string[];
  /** The phone app's folder. Default `mobile`. */
  client?: string;
  /** The file that registers every screen. Default `mobile/src/navigation/RootNavigator.tsx`. */
  navigator?: string;
  /** Where screen files are. Default `mobile/src/screens`. */
  screensDir?: string;
  /**
   * The project's functions that wrap a handler and hand it back, such as `asyncHandler` or
   * `route`. A handler written inside one is read as the handler.
   */
  wrappers?: string[];
  /** Where each test package keeps its test files, as globs relative to the package. Default: `test/**` files ending in `.test.ts(x)`. */
  testFiles?: string[];
}

/** How a project's phone app is read, on top of where it is. */
export interface ClientReading extends Layout {
  /** The client's source files, as globs relative to the client folder. Default: `*.tsx` and `src/**`. */
  sources?: RouteOptions['sources'];
  /** More attributes that name an element in this project, such as `label` on its own button. */
  naming?: RouteOptions['naming'];
  /** `'usage'`: one of the project's own components given a handler is the interaction, at the place it is used. */
  components?: RouteOptions['components'];
  /**
   * Says whether a call in the client's code is a request to the server, and for what. With it, each
   * call is reported as the client writes it (`DELETE /todos/:id`), and Doppelgänger matches it to the
   * Routes adapter's routes. Without it, requests are `request('METHOD', path)`, matched to the server here.
   */
  request?: RouteOptions['request'];
}

const context = (layout: Layout, given: string[] = args): KitContext => ({ projectDir, settings: { ...layout }, args: given });

function extraction(layout: Layout) {
  const { repoRoot, root, layout: full } = where(context(layout));
  return { ...extractWithFingerprints({ repoRoot, root, packages: full.packages, wrappers: layout.wrappers }), repoRoot, root, layout: full };
}

/** The extractor's graph as the Graph contract has it: functions and calls, with nothing about routes. */
export function graphOutput(graph: Graph, fingerprints?: Record<string, string>): GraphOutput {
  const nodes: Record<string, GraphFunction> = {};
  for (const [id, node] of Object.entries(graph.nodes)) {
    const role = node.role === 'handler' || node.role === 'middleware' ? 'plain' : node.role;
    nodes[id] = { package: node.package, file: node.file, lines: node.lines, owner: node.owner, role };
  }
  return {
    graph: { root: graph.root, packages: graph.packages, nodes, calls: graph.calls, unresolved: graph.unresolved, startup: Object.keys(graph.nodes).filter((id) => id.endsWith('#‹module›')).sort() },
    ...(fingerprints ? { fingerprints } : {}),
  };
}

/**
 * Readers for a project written the way the to-do app is. They read every file a package's
 * tsconfig.json includes. They read only that way of writing code: an adapter for a project
 * written another way reads it with its own code.
 */
export const extractor = {
  /** The server's functions and who calls whom. */
  graph(layout: Layout = {}): GraphOutput {
    const found = extraction(layout);
    return graphOutput(found.graph, found.fingerprints);
  },

  /** Each Express route: its full path, the function that answers it, and the middleware before it. */
  routes(layout: Layout = {}): RoutesOutput {
    const { graph, routes } = extraction(layout);
    const output: RoutesOutput = { routes: routes.map((route) => ({ ...route })), unresolved: [] };
    output.routes.sort((a, b) => `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`));
    // Middleware registered with use() that no route's chain includes, such as an error handler.
    const chained = new Set(routes.flatMap((route) => route.before));
    const global = Object.keys(graph.nodes).filter((id) => graph.nodes[id].role === 'middleware' && !chained.has(id)).sort();
    if (global.length) output.global = global;
    // Whatever the reader could not follow stays visible here, with the file it was in.
    for (const [id, items] of Object.entries(graph.unresolved)) {
      for (const item of items) output.unresolved.push({ file: graph.nodes[id]?.file ?? id, ...item });
    }
    return output;
  },

  /** What a person can press in the phone app, and the server calls each press leads to. */
  interactions(reading: ClientReading = {}): InteractionsOutput {
    const { sources, naming, components, request, ...layout } = reading;
    if (request) {
      // The client is read on its own: its calls are reported as written, for Doppelgänger to match with the routes.
      const { repoRoot, root, layout: full } = where(context(layout));
      return { interactions: findRoutes({ repoRoot, root, client: full.client, sources, naming, components, request }).map(({ routes, ...rest }) => ({ ...rest, calls: routes })) };
    }
    const { graph, repoRoot, root, layout: full } = extraction(layout);
    return { interactions: findRoutes({ repoRoot, root, client: full.client, graph, sources, naming, components }).map(({ routes, ...rest }) => ({ ...rest, calls: routes })) };
  },

  /** The screens the navigator registers. */
  screens(layout: Layout = {}): ScreensOutput {
    return { screens: findScreens(projectDir, where(context(layout)).layout) };
  },

  /**
   * For each function, the database tables its SQL touches. With `operations: true` it also says what the function
   * does to each (select, insert, update, delete): for a project whose functions run their queries themselves,
   * so Doppelgänger can draw a node per table and operation.
   */
  tableUse(layout: Layout & { operations?: boolean } = {}): TableUseOutput {
    const { graph, repoRoot, root, layout: full } = extraction(layout);
    const found = findTableUse({ repoRoot, root, packages: full.packages, graph });
    return {
      tables: found.tables,
      writes: found.writes,
      ...(layout.operations ? { operations: found.operations } : {}),
      ...(found.unresolved.length ? { unresolved: found.unresolved } : {}),
    };
  },

  /** The numbered tests (`T001 …`) and their headers. */
  tests(layout: Layout = {}): TestsOutput {
    const { repoRoot, root, layout: full } = where(context(layout));
    const files = layout.testFiles;
    return { tests: findNumberedTests({ repoRoot, root, packages: full.testPackages, ...(files ? { files } : {}) }), searched: full.testPackages.map((pkg) => `${(files ?? ['test/**/*.test.{ts,tsx}']).join(', ')} in ${pkg}/`) };
  },

  /** Runs the numbered Vitest tests asked for, recording each request's answer and the functions that ran. */
  testResults(layout: Layout = {}, asked: string[] = args): Promise<TestResultsOutput> {
    return testResults(context(layout, asked)) as Promise<TestResultsOutput>;
  },
};

/**
 * Runs any project's own tests with its own Jest or Vitest, and says what happened to each and
 * which of the app's functions it ran. `options` is `{ runner: 'jest' | 'vitest', cwd: 'server' }`,
 * or `cwds` for tests in several folders.
 */
export function runTests(options: Record<string, unknown>, asked: string[] = args): Promise<TestResultsOutput | { unavailable: string }> {
  parseRunnerSettings(options);
  return testResultsRunner({ projectDir, settings: options, args: asked }) as Promise<TestResultsOutput | { unavailable: string }>;
}

/** The tables and columns a folder of `.sql` files makes, applied in file-name order to an empty database. `options` is `{ migrations: 'server/db' }`. */
export const sqliteSchema = (options: Record<string, unknown>) => databaseSchemaSqlite({ projectDir, settings: options, args: [] });

/** One page of one table of a SQLite file, read-only. `options` is `{ file: 'server/app.sqlite' }` or `{ dir: 'server' }`. */
export const sqliteRows = (options: Record<string, unknown>, asked: string[] = args) => databaseRowsSqlite({ projectDir, settings: options, args: asked });

export { parseRowsArgs } from './sqlite';
export { parseTestArgs } from './testResults';
export * as tsMorph from 'ts-morph';
