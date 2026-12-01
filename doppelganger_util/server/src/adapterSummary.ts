import type { AdapterResult, OutputOf } from '@doppelganger/adapters';

// What the agent is told after it runs an adapter: whether it worked, and counts it can check
// against its own count of the project's code. The whole output only when asked for, since a
// graph is large.

const SAMPLE = 10;
const total = (record: Record<string, unknown[]>) => Object.values(record).reduce((n, items) => n + items.length, 0);

export function summarize(result: AdapterResult, full: boolean): Record<string, unknown> {
  switch (result.status) {
    case 'ok': {
      const { counts, sample } = countsOf(result);
      const summary: Record<string, unknown> = { status: 'ok', type: result.type, ms: result.ms, counts };
      if (sample !== undefined) summary.sample = sample;
      if (full) summary.output = result.output;
      return summary;
    }
    case 'invalid':
      return { status: 'invalid', type: result.type, problems: result.problems, note: 'The output does not match the contract, so Doppelgänger does not use it.' };
    case 'unavailable':
    case 'missing':
      return { status: result.status, type: result.type, reason: result.reason };
    default:
      return { status: result.status, type: result.type, message: result.message };
  }
}

function countsOf(result: Extract<AdapterResult, { status: 'ok' }>): { counts: Record<string, unknown>; sample?: unknown } {
  const output = result.output as OutputOf[keyof OutputOf];
  switch (result.type) {
    case 'graph': {
      const { graph, fingerprints } = output as OutputOf['graph'];
      return { counts: { nodes: Object.keys(graph.nodes).length, calls: total(graph.calls), startup: (graph.startup ?? []).length, unresolved: total(graph.unresolved), fingerprints: Object.keys(fingerprints ?? {}).length } };
    }
    case 'routes': {
      const { routes, unresolved } = output as OutputOf['routes'];
      return { counts: { routes: routes.length, withoutHandler: routes.filter((route) => route.handler === null).length, withBefore: routes.filter((route) => (route.before ?? []).length > 0).length, unresolved: unresolved.length }, sample: routes.slice(0, SAMPLE) };
    }
    case 'interactions': {
      const { interactions } = output as OutputOf['interactions'];
      return {
        counts: { actions: interactions.length, withCalls: interactions.filter((item) => item.calls.length > 0).length, unresolved: interactions.reduce((n, item) => n + item.unresolved.length, 0) },
        sample: interactions.slice(0, SAMPLE).map((item) => ({ key: item.key, calls: item.calls, unresolved: item.unresolved.length })),
      };
    }
    case 'screens': {
      const { screens } = output as OutputOf['screens'];
      return { counts: { screens: screens.screens.length, unlisted: screens.unlisted.length, problems: screens.problems.length }, sample: screens.problems.slice(0, SAMPLE) };
    }
    case 'table-use': {
      const { tables } = output as OutputOf['table-use'];
      return { counts: { functions: Object.keys(tables).length, tables: [...new Set(Object.values(tables).flat())].sort() } };
    }
    case 'database-schema': {
      const { tables, enforcedBy } = output as OutputOf['database-schema'];
      return { counts: { tables: tables.length, columns: tables.reduce((n, table) => n + table.columns.length, 0), enforcedBy: enforcedBy ?? null }, sample: tables.map((table) => table.name) };
    }
    case 'database-rows': {
      const { columns = [], rows = [], total: all = 0 } = output as OutputOf['database-rows'];
      return { counts: { columns: columns.length, rows: rows.length, total: all } };
    }
    case 'tests': {
      const { tests } = output as OutputOf['tests'];
      return { counts: { tests: tests.tests.length, unnumbered: tests.unnumbered.length, duplicates: tests.duplicates.length, unstructured: tests.unstructured.length } };
    }
    case 'test-results': {
      const { results } = output as OutputOf['test-results'];
      const by = (status: string) => results.filter((item) => item.status === status).length;
      return {
        counts: {
          results: results.length,
          passed: by('passed'),
          failed: by('failed'),
          skipped: by('skipped'),
          notTestingTheApp: results.filter((item) => item.testsApp === false).length,
          ranUnavailable: results.filter((item) => item.ran === 'unavailable').length,
        },
      };
    }
    case 'run': {
      const run = output as OutputOf['run'];
      return {
        counts: { install: run.install.length, start: run.start.length, web: run.web?.url ?? null, needs: run.needs.map((need) => (need.fallback ? `${need.name} (has a fallback)` : need.name)), problems: run.problems ?? [] },
      };
    }
  }
}
