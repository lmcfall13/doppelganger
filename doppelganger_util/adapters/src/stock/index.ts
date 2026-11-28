import { extractWithFingerprints, findNumberedTests, findRoutes, findScreens, findTables } from '@doppelganger/extractor';
import type { Graph } from '@doppelganger/extractor/schema';
import type { GraphOutput, InteractionsOutput, RoutesOutput, ScreensOutput, TableUseOutput, TestsOutput } from '../contracts';
import type { StockAdapter } from '../runner';
import { run } from './run';
import { databaseRowsSqlite, databaseSchemaSqlite } from './sqlite';
import { testResultsRunner } from './runnerTests';
import { testResults } from './testResults';
import { where } from './where';

// Today's extractor, behind the contracts, for projects shaped like the to-do app
// (vault/Decisions/0041). Each one returns its output's fields; the hub adds the contract
// line and checks them. Run one by listing `stock:<name>` as the adapter's `entry`.

function graphOf(context: Parameters<StockAdapter>[0]) {
  const { repoRoot, root, layout } = where(context);
  return { ...extractWithFingerprints({ repoRoot, root, packages: layout.packages }), repoRoot, root, layout };
}

const graph: StockAdapter = (context): GraphOutput => {
  const { graph, fingerprints } = graphOf(context);
  return { graph, fingerprints };
};

const routes: StockAdapter = (context): RoutesOutput => {
  const { graph } = graphOf(context);
  const found: RoutesOutput = { routes: [], unresolved: [] };
  for (const [id, node] of Object.entries(graph.nodes)) {
    if (node.entry === undefined) continue;
    const space = node.entry.indexOf(' ');
    found.routes.push({ method: node.entry.slice(0, space), path: node.entry.slice(space + 1), handler: id });
  }
  found.routes.sort((a, b) => `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`));
  // Whatever the graph could not follow stays visible here, with the file it was in.
  for (const [id, items] of Object.entries(graph.unresolved)) {
    for (const item of items) found.unresolved.push({ file: graph.nodes[id]?.file ?? id, ...item });
  }
  return found;
};

const interactions: StockAdapter = (context): InteractionsOutput => {
  const { graph, repoRoot, root, layout } = graphOf(context);
  return {
    interactions: findRoutes({ repoRoot, root, client: layout.client, graph }).map(({ routes, ...rest }) => ({ ...rest, calls: routes })),
  };
};

const screens: StockAdapter = (context): ScreensOutput => ({ screens: findScreens(context.projectDir, where(context).layout) });

const tableUse: StockAdapter = (context): TableUseOutput => {
  const { graph, repoRoot, root, layout } = graphOf(context);
  return { tables: findTables({ repoRoot, root, packages: layout.packages, graph: graph as Graph }) };
};

const tests: StockAdapter = (context): TestsOutput => {
  const { repoRoot, root, layout } = where(context);
  return { tests: findNumberedTests({ repoRoot, root, packages: layout.testPackages }) };
};

export const stockAdapters: Record<string, StockAdapter> = { run, 'database-schema-sqlite': databaseSchemaSqlite, 'database-rows-sqlite': databaseRowsSqlite, 'test-results': testResults, 'test-results-runner': testResultsRunner, graph, routes, interactions, screens, 'table-use': tableUse, tests };

/** The adapters.json entries for a project laid out like the to-do app. */
export function todoShapedManifest(): { adapters: Record<string, unknown>[] } {
  const server = ['server/src/**/*.ts', 'server/tsconfig.json', 'server/package.json'];
  const client = ['mobile/**/*.{ts,tsx}', 'mobile/tsconfig.json'];
  const entry = (type: string, reads: string[]) => ({ type, entry: `stock:${type}`, reads, contract: `${type}@1`, status: 'exact' });
  return {
    adapters: [
      entry('run', ['server/package.json', 'server/src/index.ts', 'mobile/package.json', 'server/src/**/*.ts', 'mobile/**/*.{ts,tsx}']),
      entry('graph', server),
      entry('routes', server),
      entry('interactions', [...server, ...client]),
      entry('screens', client),
      entry('table-use', server),
      entry('tests', ['server/**/*.{ts,tsx}', 'shared/**/*.{ts,tsx}']),
      // Asked about one run at a time, so it reads nothing in advance and is never remembered.
      { type: 'test-results', entry: 'stock:test-results', contract: 'test-results@1', status: 'exact' },
    ],
  };
}
