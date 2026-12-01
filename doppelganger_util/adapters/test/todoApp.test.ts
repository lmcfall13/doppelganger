import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractWithFingerprints, findNumberedTests, findRoutes, findScreens, findTables, PROJECT_LAYOUT, repoRoot } from '@doppelganger/extractor';
import { ADAPTER_TYPES, createAdapterHub, type AdapterType } from '../src';
import { KIT } from './helpers';

// The to-do app is read through its own adapters, like any project. Its adapters call the extractor, since the
// app is in its format, so each must say exactly what the extractor says when it is called directly. The
// project template ships the same adapters.

const projectDir = path.join(repoRoot, 'projects', 'todo-app');
const root = 'projects/todo-app';
const hub = createAdapterHub({ projectDir });

async function output<T extends AdapterType>(type: T) {
  const result = await hub.run(type);
  if (result.status !== 'ok') throw new Error(`${type}: ${JSON.stringify(result)}`);
  return result.output;
}

const templateDir = path.join(repoRoot, 'doppelganger_util', 'templates', 'project');

describe.each([
  ['the to-do app', projectDir],
  ['the project template', templateDir],
])("%s's adapters.json", (_name, dir) => {
  const manifest = JSON.parse(readFileSync(path.join(dir, '.doppelganger', 'adapters.json'), 'utf8')) as { adapters: { type: string; entry: string }[] };

  it('lists every type, each a script of its own in .doppelganger/adapters/, and no stock adapter', () => {
    expect(manifest.adapters.map((item) => item.type).sort()).toEqual([...ADAPTER_TYPES].sort());
    for (const item of manifest.adapters) {
      expect(item.entry).toMatch(/^adapters\/[a-z-]+\.mjs$/);
      expect(existsSync(path.join(dir, '.doppelganger', item.entry)), item.entry).toBe(true);
    }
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

  it('routes are the ones the extractor found, each with the node that serves it', async () => {
    const found = await output('routes');
    expect(found.routes).toEqual(direct.routes);
    expect(found.routes.length).toBeGreaterThan(0);
    for (const route of found.routes) expect(direct.graph.nodes[route.handler!]).toBeDefined();
  });

  it('interactions are the extractor\'s, with routes called calls', async () => {
    const found = await output('interactions');
    const expected = findRoutes({ repoRoot, root, client: PROJECT_LAYOUT.client, routes: direct.routes });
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
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-todo-adapters-'));
    try {
      const home = path.join(dir, 'app');
      mkdirSync(path.join(home, 'api', 'src'), { recursive: true });
      writeFileSync(path.join(home, 'api', 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, types: [] }, include: ['src'] }));
      writeFileSync(path.join(home, 'api', 'src', 'index.ts'), 'export function ping() { return 1; }\n');
      mkdirSync(path.join(home, '.doppelganger'), { recursive: true });
      // The same graph adapter the to-do app has, told by its settings where the server is. Outside the repo it names the kit by path.
      const script = readFileSync(path.join(projectDir, '.doppelganger', 'adapters', 'graph.mjs'), 'utf8').replace("'@doppelganger/adapters/kit'", `'${KIT}'`);
      writeFileSync(path.join(home, '.doppelganger', 'graph.mjs'), script);
      writeFileSync(path.join(home, '.doppelganger', 'adapters.json'), JSON.stringify({ adapters: [{ type: 'graph', entry: 'graph.mjs', settings: { packages: ['api'] }, contract: 'graph@1', status: 'exact' }] }));
      const result = await createAdapterHub({ projectDir: home }).run('graph');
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
