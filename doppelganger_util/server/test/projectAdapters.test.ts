import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProjectAdapters } from '../src/projectAdapters';
import { setEnv } from '../src/projectEnv';
import './helpers/keys';

// How the workspace reads a project. The adapters here are scripts that only print what the test
// gives them, so no code is read and each run is quick.

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

interface Scripted {
  contract: string;
  /** What the script prints, after its contract line. */
  prints?: Record<string, unknown>;
  /** The script itself, when printing fixed fields is not enough. */
  source?: string;
  needs?: string[];
}

/** A project whose adapters are these scripts. Each reads `server/**`, so it runs once and is then remembered. */
function project(adapters: Record<string, Scripted>) {
  const dir = mkdtempSync(path.join(tmpdir(), 'dg-project-adapters-'));
  cleanup.push(dir);
  mkdirSync(path.join(dir, '.doppelganger', 'adapters'), { recursive: true });
  mkdirSync(path.join(dir, 'server'));
  writeFileSync(path.join(dir, 'server', 'app.ts'), '');
  const listed = Object.entries(adapters).map(([type, { contract, prints, source, needs }]) => {
    writeFileSync(path.join(dir, '.doppelganger', 'adapters', `${type}.mjs`), source ?? `process.stdout.write(JSON.stringify({ contract: ${JSON.stringify(contract)}, ...${JSON.stringify(prints)} }));\n`);
    return { type, entry: `adapters/${type}.mjs`, contract, status: 'exact', reads: ['server/**'], ...(needs ? { needs } : {}) };
  });
  writeFileSync(path.join(dir, '.doppelganger', 'adapters.json'), JSON.stringify({ adapters: listed }));
  const log: string[] = [];
  return { dir, log, adapters: createProjectAdapters({ projectDir: dir, log: (line) => log.push(line) }) };
}

const MODULE = 'server/src/app.ts#‹module›';
const CREATE = 'server/src/app.ts#createApp';
const AUTH = 'server/src/auth.ts#requireAuth';
const REMOVE = 'server/src/todos.ts#removeTodo';
const FIND = 'server/src/todos.ts#findTodo';
const UNUSED = 'server/src/todos.ts#unused';
const fn = (id: string, line: number) => ({ package: 'server', file: id.slice(0, id.indexOf('#')), lines: [line, line + 2], owner: null, role: 'plain' });

/** What a Graph adapter says: functions and calls, and nothing about routes. */
const graph: Scripted = {
  contract: 'graph@2',
  prints: {
    graph: {
      root: 'projects/demo',
      packages: ['server'],
      nodes: { [MODULE]: fn(MODULE, 1), [CREATE]: fn(CREATE, 5), [AUTH]: fn(AUTH, 1), [REMOVE]: fn(REMOVE, 1), [FIND]: fn(FIND, 9), [UNUSED]: fn(UNUSED, 20) },
      calls: { [MODULE]: [CREATE], [REMOVE]: [FIND] },
      unresolved: {},
      startup: [MODULE],
    },
    fingerprints: { [REMOVE]: 'abc123' },
  },
};
/** What a Routes adapter says. The last route names a function the graph does not have. */
const routes: Scripted = {
  contract: 'routes@2',
  prints: {
    routes: [
      { method: 'DELETE', path: '/todos/:id', handler: REMOVE, before: [AUTH] },
      { method: 'GET', path: '/docs', handler: null },
      { method: 'GET', path: '/gone', handler: 'server/src/gone.ts#gone' },
    ],
    unresolved: [],
  },
};
/** The phone app names the route's data its own way, and makes one call no route answers. */
const press = { key: 'mobile/src/TodoItem.tsx#TodoItem/Pressable/onPress', file: 'mobile/src/TodoItem.tsx', line: 12, component: 'TodoItem', element: 'Pressable', name: 'Delete', nameFrom: 'label', event: 'onPress', data: ['todo.id'], handler: 'onDelete' };
const interactions: Scripted = { contract: 'interactions@1', prints: { interactions: [{ ...press, calls: ['DELETE /todos/:todoId', 'POST /nothing'], unresolved: [] }] } };

describe('the graph Doppelgänger shows', () => {
  it('is the Graph adapter\'s functions with the Routes adapter\'s routes put on them', async () => {
    const { adapters, log } = project({ graph, routes });
    const found = await adapters.graph();

    const shown = Object.fromEntries(Object.entries(found.graph.nodes).map(([id, node]) => [id, [node.role, node.phase, node.entry]]));
    expect(shown).toEqual({
      [MODULE]: ['plain', 'setup', undefined],
      [CREATE]: ['plain', 'setup', undefined],
      [AUTH]: ['middleware', 'request', undefined],
      [REMOVE]: ['handler', 'request', 'DELETE /todos/:id'],
      [FIND]: ['plain', 'request', undefined],
      [UNUSED]: ['plain', 'unreached', undefined],
    });
    expect(found.graph.calls).toEqual({ [MODULE]: [CREATE], [REMOVE]: [FIND] });
    // What runs before a handler comes from the route's `before`.
    expect(found.graph.next).toEqual({ [AUTH]: [REMOVE] });
    expect(found.graph).toMatchObject({ root: 'projects/demo', packages: ['server'], unresolved: {} });
    expect(found.fingerprints).toEqual({ [REMOVE]: 'abc123' });

    // A route that names a function the graph does not have is said, not dropped in silence.
    expect(found.problems).toEqual(['GET /gone is answered by: server/src/gone.ts#gone is not a function in the graph']);
    expect(log).toContain('routes: GET /gone is answered by: server/src/gone.ts#gone is not a function in the graph');
  }, 30_000);

  it('has no routes on it when the project lists no Routes adapter, and says so', async () => {
    const { adapters } = project({ graph });
    const found = await adapters.graph();
    expect(Object.values(found.graph.nodes).filter((node) => node.entry !== undefined || node.role !== 'plain')).toEqual([]);
    expect(found.graph.next).toEqual({});
    expect(found.graph.nodes[CREATE].phase).toBe('setup');
    expect(found.graph.nodes[REMOVE].phase).toBe('unreached');
    expect(found.fingerprints).toEqual({ [REMOVE]: 'abc123' });
    expect(found.problems).toEqual(['No routes: the Routes adapter This project lists no routes adapter']);
  }, 30_000);

  it('has no fingerprints when the Graph adapter gives none', async () => {
    const { adapters } = project({ graph: { contract: 'graph@2', prints: { graph: graph.prints!.graph } }, routes });
    expect((await adapters.graph()).fingerprints).toEqual({});
  }, 30_000);

  it('is refused with why when there is no Graph adapter', async () => {
    const { adapters } = project({ routes });
    await expect(adapters.graph()).rejects.toThrow('the graph adapter: This project lists no graph adapter');
  }, 30_000);

  it('is refused when the Graph adapter writes routes itself: they come from the Routes adapter only', async () => {
    const nodes = { [REMOVE]: { ...fn(REMOVE, 1), role: 'handler', entry: 'DELETE /todos/:id' } };
    const { adapters } = project({ graph: { contract: 'graph@2', prints: { graph: { root: 'projects/demo', packages: ['server'], nodes, calls: {}, next: {}, unresolved: {} } } }, routes });
    const refusal = await adapters.graph().then(() => 'not refused', (error: Error) => error.message);
    expect(refusal).toContain('the graph adapter: its output does not match the contract');
    expect(refusal).toContain('routes come from the Routes adapter');
  }, 30_000);
});

describe('what a press in the app leads to', () => {
  it('is each call matched to the route the Routes adapter lists, and a call no route answers is kept and reported', async () => {
    const { adapters } = project({ graph, routes, interactions });
    await adapters.refresh();
    expect(adapters.interactions()).toEqual([
      {
        ...press,
        // Written `:todoId` in the phone app and `:id` on the server: the same route.
        routes: ['DELETE /todos/:id', 'POST /nothing'],
        unresolved: [{ file: 'mobile/src/TodoItem.tsx', line: 12, code: 'POST /nothing', why: 'No route in the Routes adapter answers POST /nothing' }],
      },
    ]);
  }, 30_000);

  it('is as the app wrote it when there is no Routes adapter to match against', async () => {
    const { adapters } = project({ interactions });
    await adapters.refresh();
    expect(adapters.interactions()).toEqual([{ ...press, routes: ['DELETE /todos/:todoId', 'POST /nothing'], unresolved: [] }]);
  }, 30_000);

  it('is nothing before the adapters have run', () => {
    expect(project({ graph, routes, interactions }).adapters.interactions()).toEqual([]);
  });
});

describe('the keys an adapter is given', () => {
  // Prints the two keys as it sees them.
  const source = "process.stdout.write(JSON.stringify({ contract: 'database-rows@1', columns: ['DATABASE_URL', 'JWT_SECRET'], rows: [[process.env.DATABASE_URL ?? null, process.env.JWT_SECRET ?? null]], total: 1 }));\n";
  const rows = async (needs: string[] | undefined) => {
    const { dir, adapters } = project({ 'database-rows': { contract: 'database-rows@1', source, needs } });
    setEnv(dir, 'DATABASE_URL', 'postgres://db');
    setEnv(dir, 'JWT_SECRET', 's3cret');
    const result = await adapters.hub.run('database-rows', ['--table', 'todos', '--limit', '1', '--offset', '0']);
    if (result.status !== 'ok') throw new Error(JSON.stringify(result));
    return result.output.rows;
  };

  it('are the ones its adapters.json entry names under needs, and no others the person gave', async () => {
    expect(await rows(['DATABASE_URL'])).toEqual([['postgres://db', null]]);
  }, 30_000);

  it('are none when its entry names none', async () => {
    expect(await rows(undefined)).toEqual([[null, null]]);
  }, 30_000);
});
