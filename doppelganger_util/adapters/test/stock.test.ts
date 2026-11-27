import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractWithFingerprints, findNumberedTests, findRoutes, findScreens, findTables, PROJECT_LAYOUT, repoRoot } from '@doppelganger/extractor';
import { createAdapterHub, stockAdapters, todoShapedManifest, type AdapterType } from '../src';

// The stock adapters are today's extractor behind the contracts. On the to-do app, each must
// say exactly what the extractor says when it is called directly.

const projectDir = path.join(repoRoot, 'projects', 'todo-app');
const root = 'projects/todo-app';
const hub = createAdapterHub({ projectDir, stock: stockAdapters });

async function output<T extends AdapterType>(type: T) {
  const result = await hub.run(type);
  if (result.status !== 'ok') throw new Error(`${type}: ${JSON.stringify(result)}`);
  return result.output;
}

describe('the to-do app\'s adapters.json', () => {
  it('is the stock manifest for to-do-shaped projects', () => {
    const file = path.join(projectDir, '.doppelganger', 'adapters.json');
    expect(existsSync(file)).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(todoShapedManifest());
  });

  it('every stock entry names a stock adapter that exists', () => {
    for (const item of todoShapedManifest().adapters) expect(stockAdapters[(item.entry as string).replace('stock:', '')]).toBeTypeOf('function');
  });
});

describe('on the to-do app', () => {
  const direct = extractWithFingerprints({ repoRoot, root, packages: PROJECT_LAYOUT.packages });

  it('graph is the extractor\'s graph and fingerprints', async () => {
    const found = await output('graph');
    expect(found.graph).toEqual(direct.graph);
    expect(found.fingerprints).toEqual(direct.fingerprints);
    expect(Object.keys(found.graph.nodes).length).toBeGreaterThan(20);
  });

  it('routes are the graph\'s handlers with an entry', async () => {
    const found = await output('routes');
    const entries = Object.values(direct.graph.nodes).filter((node) => node.entry).map((node) => node.entry).sort();
    expect(found.routes.map((route) => `${route.method} ${route.path}`).sort()).toEqual(entries);
    expect(found.routes.length).toBeGreaterThan(0);
    for (const route of found.routes) expect(direct.graph.nodes[route.handler!]?.entry).toBe(`${route.method} ${route.path}`);
  });

  it('interactions are the extractor\'s, with routes called calls', async () => {
    const found = await output('interactions');
    const expected = findRoutes({ repoRoot, root, client: PROJECT_LAYOUT.client, graph: direct.graph });
    expect(found.interactions).toEqual(expected.map(({ routes, ...rest }) => ({ ...rest, calls: routes })));
    expect(found.interactions.some((item) => item.calls.length > 0)).toBe(true);
  });

  it('screens are the extractor\'s', async () => {
    const found = await output('screens');
    expect(found.screens).toEqual(findScreens(projectDir));
    expect(found.screens.screens.length).toBeGreaterThan(0);
  });

  it('table use is the extractor\'s', async () => {
    const found = await output('table-use');
    expect(found.tables).toEqual(findTables({ repoRoot, root, packages: PROJECT_LAYOUT.packages, graph: direct.graph }));
    expect(Object.keys(found.tables).length).toBeGreaterThan(0);
  });

  it('tests are the extractor\'s', async () => {
    const found = await output('tests');
    expect(found.tests).toEqual(findNumberedTests({ repoRoot, root, packages: PROJECT_LAYOUT.testPackages }));
    expect(found.tests.tests.length).toBeGreaterThan(0);
  });
});

describe('settings', () => {
  it('say where a project that is not laid out like the to-do app keeps things', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-stock-'));
    try {
      const home = path.join(dir, 'app');
      mkdirSync(path.join(home, 'api', 'src'), { recursive: true });
      writeFileSync(path.join(home, 'api', 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, types: [] }, include: ['src'] }));
      writeFileSync(path.join(home, 'api', 'src', 'index.ts'), 'export function ping() { return 1; }\n');
      mkdirSync(path.join(home, '.doppelganger'), { recursive: true });
      writeFileSync(path.join(home, '.doppelganger', 'adapters.json'), JSON.stringify({ adapters: [{ type: 'graph', entry: 'stock:graph', settings: { packages: ['api'] }, contract: 'graph@1', status: 'exact' }] }));
      const result = await createAdapterHub({ projectDir: home, stock: stockAdapters }).run('graph');
      expect(result.status).toBe('ok');
      if (result.status === 'ok') {
        expect(result.output.graph.packages).toEqual(['api']);
        expect(result.output.graph.root).toBe('app');
        expect(Object.keys(result.output.graph.nodes)).toEqual(['api/src/index.ts#ping']);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
