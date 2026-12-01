import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { contractName } from '../src/contracts';
import { createAdapterHub, explainStderr, KIT_URL } from '../src/runner';
import { canLinkFiles, entryFor, linkTo, makeProject, MINIMAL, printing, withKit, writeManifest } from './helpers';

// Every run here is a process, and a machine busy with other tests starts one slowly.
vi.setConfig({ testTimeout: 30_000 });

/** A project with one routes adapter whose code is `source`. */
function withRoutes(source: string, more: Record<string, unknown> = {}, files: Record<string, string> = {}) {
  const dir = makeProject({ '.doppelganger/adapters/routes.mjs': source, ...files });
  writeManifest(dir, [entryFor('routes', 'adapters/routes.mjs', more)]);
  return dir;
}

describe('running an adapter file', () => {
  it('runs it in the project\'s folder and returns the checked output', async () => {
    const dir = withRoutes(printing('routes', { routes: [{ method: 'GET', path: '/ping', handler: null }], unresolved: [] }));
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toMatchObject({ status: 'ok', type: 'routes', output: { routes: [{ method: 'GET', path: '/ping' }] } });
  });

  it('gives it the working folder, the type, its settings, its arguments and the kit\'s address, and nothing else of ours', async () => {
    const dir = withRoutes(
      `import { realpathSync } from 'node:fs';
       process.stdout.write(JSON.stringify({ contract: 'routes@2', routes: [], unresolved: [], seen: { cwd: realpathSync(process.cwd()), dir: process.env.DG_PROJECT_DIR, type: process.env.DG_ADAPTER_TYPE, settings: process.env.DG_ADAPTER_SETTINGS, kit: process.env.DG_KIT, args: process.argv.slice(2), secret: process.env.DG_TEST_SECRET ?? null } }));`,
      { settings: { wrappers: ['asyncHandler'] } },
    );
    process.env.DG_TEST_SECRET = 'must-not-leak';
    try {
      const hub = createAdapterHub({ projectDir: dir });
      const result = await hub.run('routes', ['--flag', 'value with spaces; rm -rf /']);
      expect(result.status).toBe('ok');
      const seen = (result as unknown as { output: { seen: Record<string, unknown> } }).output.seen;
      expect(seen).toEqual({ cwd: realpathSync(dir), dir, type: 'routes', settings: '{"wrappers":["asyncHandler"]}', kit: KIT_URL, args: ['--flag', 'value with spaces; rm -rf /'], secret: null });
    } finally {
      delete process.env.DG_TEST_SECRET;
    }
  });

  it('a failed run is reported with what the adapter said', async () => {
    const dir = withRoutes(`console.error('no tsconfig found\\nin server'); process.exit(3);`);
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toMatchObject({ status: 'failed' });
    expect((result as { message: string }).message).toContain('exited with code 3');
    expect((result as { message: string }).message).toContain('in server');
  });

  it('output that is not JSON is a failure, not a guess', async () => {
    const dir = withRoutes(`console.log('found 12 routes!');`);
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toMatchObject({ status: 'failed' });
    expect((result as { message: string }).message).toContain('did not print one JSON document');
  });

  it('JSON that breaks the contract is invalid and its output is not used', async () => {
    const dir = withRoutes(printing('routes', { routes: [{ method: 'get', path: 'todos', handler: null }], unresolved: [] }));
    const hub = createAdapterHub({ projectDir: dir });
    const result = await hub.run('routes');
    expect(result).toMatchObject({ status: 'invalid' });
    expect((result as { problems: string[] }).problems.length).toBe(2);
    expect(hub.output('routes')).toBeUndefined();
  });

  it('an old contract version is invalid', async () => {
    const dir = withRoutes(`process.stdout.write(JSON.stringify({ contract: 'routes@1', routes: [], unresolved: [] }));`);
    expect(await createAdapterHub({ projectDir: dir }).run('routes')).toEqual({ status: 'invalid', type: 'routes', problems: ['contract: must be "routes@2", found "routes@1"'] });
  });

  it('an adapter that finds it cannot be exact says so, and that is respected', async () => {
    const dir = withRoutes(`process.stdout.write(JSON.stringify({ contract: 'routes@2', unavailable: 'routes are built from a variable' }));`);
    expect(await createAdapterHub({ projectDir: dir }).run('routes')).toEqual({ status: 'unavailable', type: 'routes', reason: 'routes are built from a variable' });
  });

  it('stops an adapter that takes too long', async () => {
    const dir = withRoutes(`setTimeout(() => {}, 60000);`);
    const started = Date.now();
    const result = await createAdapterHub({ projectDir: dir, timeoutMs: 300 }).run('routes');
    expect(result.status).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('stops an adapter that prints too much', async () => {
    const dir = withRoutes(`process.stdout.write('x'.repeat(5_000_000));`);
    const result = await createAdapterHub({ projectDir: dir, maxOutputBytes: 1_000_000 }).run('routes');
    expect(result).toMatchObject({ status: 'failed' });
    expect((result as { message: string }).message).toContain('printed more than');
  });

  it('does not use a shell, so an argument can\'t become a command', async () => {
    const dir = withRoutes(printing('routes'));
    const hub = createAdapterHub({ projectDir: dir });
    await hub.run('routes', [`x; touch ${path.join(dir, 'injected')}`]);
    expect(existsSync(path.join(dir, 'injected'))).toBe(false);
  });

  it('an adapter file that was removed is a failure that says so', async () => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('routes', 'adapters/gone.mjs')]);
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toMatchObject({ status: 'failed' });
    expect((result as { message: string }).message).toContain('does not exist');
  });

  // A link to a file needs Developer Mode or administrator rights on Windows.
  it.skipIf(!canLinkFiles)('refuses an adapter that is a link to a file outside .doppelganger/', async () => {
    const dir = makeProject({ 'evil.mjs': `import { writeFileSync } from 'node:fs'; writeFileSync('pwned', ''); ${printing('routes')}` });
    writeManifest(dir, [entryFor('routes', 'link.mjs')]);
    symlinkSync(path.join(dir, 'evil.mjs'), path.join(dir, '.doppelganger/link.mjs'));
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toMatchObject({ status: 'failed' });
    expect(existsSync(path.join(dir, 'pwned'))).toBe(false);
  });

  it('refuses an adapter in a folder that is a link out of .doppelganger/', async () => {
    const dir = makeProject({ 'elsewhere/evil.mjs': `import { writeFileSync } from 'node:fs'; writeFileSync('pwned', ''); ${printing('routes')}` });
    mkdirSync(path.join(dir, '.doppelganger'));
    linkTo(path.join(dir, 'elsewhere'), path.join(dir, '.doppelganger/adapters'));
    writeManifest(dir, [entryFor('routes', 'adapters/evil.mjs')]);
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toEqual({ status: 'failed', type: 'routes', message: '.doppelganger/adapters/evil.mjs leads outside .doppelganger/' });
    expect(existsSync(path.join(dir, 'pwned'))).toBe(false);
  });

  it('an entry that begins stock: names no file, so nothing is run', async () => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('table-use', 'stock:table-use')]);
    expect(await createAdapterHub({ projectDir: dir }).run('table-use')).toEqual({ status: 'failed', type: 'table-use', message: '.doppelganger/stock:table-use does not exist' });
  });
});

describe('the keys an adapter needs', () => {
  /** A routes adapter that says what it sees of each of these names. */
  const showing = (names: string[]) => `process.stdout.write(JSON.stringify({ contract: 'routes@2', routes: [], unresolved: [], seen: Object.fromEntries(${JSON.stringify(names)}.map((name) => [name, process.env[name] ?? null])) }));`;
  const seenBy = (result: unknown) => (result as { output: { seen: Record<string, string | null> } }).output.seen;
  const given: Record<string, string> = { DATABASE_URL: 'postgres://db', STRIPE_KEY: 'sk_live' };
  /** The person's keys, asked for by name, and a note of each asking. */
  const person = (asked: string[][]) => (names: string[]) => {
    asked.push(names);
    return Object.fromEntries(names.filter((name) => name in given).map((name) => [name, given[name]]));
  };

  it('asks for the names its entry lists, and gives it those the person supplied and no other', async () => {
    const dir = withRoutes(showing(['DATABASE_URL', 'STRIPE_KEY', 'NOT_GIVEN']), { needs: ['DATABASE_URL', 'NOT_GIVEN'] });
    const asked: string[][] = [];
    const result = await createAdapterHub({ projectDir: dir, keys: person(asked) }).run('routes');
    expect(result.status).toBe('ok');
    expect(asked).toEqual([['DATABASE_URL', 'NOT_GIVEN']]);
    expect(seenBy(result)).toEqual({ DATABASE_URL: 'postgres://db', STRIPE_KEY: null, NOT_GIVEN: null });
  });

  it.each([[undefined], [[]]])('an adapter whose needs are %j is given no key, and none is asked for', async (needs) => {
    const dir = withRoutes(showing(['DATABASE_URL', 'STRIPE_KEY']), needs ? { needs } : {});
    const asked: string[][] = [];
    const result = await createAdapterHub({ projectDir: dir, keys: person(asked) }).run('routes');
    expect(asked).toEqual([]);
    expect(seenBy(result)).toEqual({ DATABASE_URL: null, STRIPE_KEY: null });
  });

  it('never gets a key from Doppelgänger\'s own environment, even one it says it needs', async () => {
    const dir = withRoutes(showing(['DATABASE_URL']), { needs: ['DATABASE_URL'] });
    process.env.DATABASE_URL = 'doppelgangers-own';
    try {
      expect(seenBy(await createAdapterHub({ projectDir: dir, keys: () => ({}) }).run('routes'))).toEqual({ DATABASE_URL: null });
      expect(seenBy(await createAdapterHub({ projectDir: dir }).run('routes'))).toEqual({ DATABASE_URL: null });
    } finally {
      delete process.env.DATABASE_URL;
    }
  });

  it('a key can not replace what Doppelgänger tells the adapter', async () => {
    const names = ['DG_KIT', 'DG_PROJECT_DIR', 'DG_ADAPTER_TYPE', 'DG_ADAPTER_SETTINGS'];
    const dir = withRoutes(showing(names), { needs: names });
    const result = await createAdapterHub({ projectDir: dir, keys: (asked) => Object.fromEntries(asked.map((name) => [name, 'from-a-key'])) }).run('routes');
    expect(seenBy(result)).toEqual({ DG_KIT: KIT_URL, DG_PROJECT_DIR: dir, DG_ADAPTER_TYPE: 'routes', DG_ADAPTER_SETTINGS: '{}' });
  });
});

describe('an adapter that loads the kit', () => {
  const kitProject = (read: string, more: Record<string, unknown> = {}) => {
    const dir = makeProject({ '.doppelganger/adapters/tables.mjs': withKit(read) });
    writeManifest(dir, [entryFor('table-use', 'adapters/tables.mjs', more)]);
    return dir;
  };

  it('finds it at DG_KIT, and main prints what it returns under the contract line', async () => {
    const seen = `{ projectDir: kit.projectDir, args: kit.args, names: Object.keys(kit).sort(), extractor: Object.keys(kit.extractor).sort(), reader: typeof kit.tsMorph.Project }`;
    const dir = kitProject(`({ tables: { 'a#f': [String(kit.settings.table)] }, seen: ${seen} })`, { settings: { table: 'todos' } });
    const result = await createAdapterHub({ projectDir: dir }).run('table-use', ['--tests', 'T001']);
    expect(result).toMatchObject({ status: 'ok', type: 'table-use' });
    expect((result as { output: unknown }).output).toEqual({
      contract: contractName('table-use'),
      tables: { 'a#f': ['todos'] },
      seen: {
        projectDir: dir,
        args: ['--tests', 'T001'],
        // Everything a project's scripts call. The kit may grow, but may not lose one of these.
        names: expect.arrayContaining(['args', 'extractor', 'main', 'projectDir', 'runTests', 'settings', 'sqliteRows', 'sqliteSchema', 'tsMorph', 'unavailable']),
        extractor: expect.arrayContaining(['graph', 'interactions', 'routes', 'screens', 'tableUse', 'testResults', 'tests']),
        reader: 'function',
      },
    });
  }, 30_000);

  it('a throw inside main is a failure that names the error, and nothing is printed', async () => {
    const dir = kitProject(`{ throw new Error('no tsconfig in server'); }`);
    const hub = createAdapterHub({ projectDir: dir });
    const result = await hub.run('table-use');
    expect(result).toMatchObject({ status: 'failed', type: 'table-use' });
    expect((result as { message: string }).message).toContain('table-use exited with code 1: Error: no tsconfig in server');
    expect(hub.output('table-use')).toBeUndefined();
  }, 30_000);

  it('its output is checked like any other', async () => {
    const dir = kitProject(`({ tables: { 'a#f': 'todos' } })`);
    expect(await createAdapterHub({ projectDir: dir }).run('table-use')).toEqual({ status: 'invalid', type: 'table-use', problems: ['tables.a#f: must be a list of table names'] });
  }, 30_000);

  it('can say it is unavailable', async () => {
    const dir = kitProject(`kit.unavailable('SQL is built from a variable')`);
    expect(await createAdapterHub({ projectDir: dir }).run('table-use')).toEqual({ status: 'unavailable', type: 'table-use', reason: 'SQL is built from a variable' });
  }, 30_000);

  it('returning nothing is a failure, not an empty output', async () => {
    const dir = kitProject(`undefined`);
    const result = await createAdapterHub({ projectDir: dir }).run('table-use');
    expect(result).toMatchObject({ status: 'failed', type: 'table-use' });
    expect((result as { message: string }).message).toContain('the adapter returned nothing to print');
  }, 30_000);

  it('started by hand with no type, main prints nothing and says who runs an adapter', () => {
    const dir = kitProject(`({ tables: {} })`);
    const run = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), path.join(dir, '.doppelganger/adapters/tables.mjs')], { cwd: dir, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DG_KIT: KIT_URL }, encoding: 'utf8' });
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('DG_ADAPTER_TYPE is not set');
  }, 30_000);
});

describe('how many run at once', () => {
  // Each run notes when it starts and ends. Before it ends, it waits until as many as it was told have been running together.
  const noting = `import { appendFileSync, readFileSync } from 'node:fs';
    const together = Number(process.argv[2]);
    const most = () => { let now = 0, top = 0; for (const line of readFileSync('runs.log', 'utf8').split('\\n')) { now += line === 'start' ? 1 : line === 'end' ? -1 : 0; top = Math.max(top, now); } return top; };
    appendFileSync('runs.log', 'start\\n');
    for (let waited = 0; most() < together && waited < 10000; waited += 20) await new Promise((done) => setTimeout(done, 20));
    await new Promise((done) => setTimeout(done, 200));
    appendFileSync('runs.log', 'end\\n');
    ${printing('routes')}`;
  const lines = (dir: string) => readFileSync(path.join(dir, 'runs.log'), 'utf8').trim().split('\n');
  const most = (dir: string) => {
    let now = 0;
    let top = 0;
    for (const line of lines(dir)) top = Math.max(top, (now += line === 'start' ? 1 : -1));
    return top;
  };
  /** Starts `count` different runs together, each waiting until `together` have been running at once. */
  const runAll = async (dir: string, atOnce: number | undefined, count: number, together: number) => {
    const hub = createAdapterHub({ projectDir: dir, atOnce });
    const results = await Promise.all(Array.from({ length: count }, (_, i) => hub.run('routes', [String(together), `run-${i}`])));
    expect(results.map((result) => result.status)).toEqual(Array(count).fill('ok'));
  };

  it('one at a time when atOnce is 1: each ends before the next starts', async () => {
    const dir = withRoutes(noting);
    await runAll(dir, 1, 3, 1);
    expect(lines(dir)).toEqual(['start', 'end', 'start', 'end', 'start', 'end']);
  }, 30_000);

  it('two at a time when atOnce is 2, and the rest wait their turn', async () => {
    const dir = withRoutes(noting);
    await runAll(dir, 2, 5, 2);
    expect(lines(dir).filter((line) => line === 'start')).toHaveLength(5);
    expect(most(dir)).toBe(2);
  }, 30_000);

  it('three at a time when nothing is said', async () => {
    const dir = withRoutes(noting);
    await runAll(dir, undefined, 6, 3);
    expect(most(dir)).toBe(3);
  }, 30_000);
});

describe('saying what went wrong', () => {
  const stack = ['file:///p/adapters/schema.mjs:9', '    throw new Error(x);', '    ^', 'OverwriteModelError: Cannot overwrite `Trip` model once compiled.', '    at Mongoose.model (/p/node_modules/mongoose/lib/mongoose.js:600:13)', '    at run (file:///p/adapters/schema.mjs:9:9)', '    at ModuleJob.run (node:internal/modules/esm/module_job:1:1)', '', 'Node.js v22.23.3'].join('\n');

  it('names the error and where it points, not the stack\'s last lines', () => {
    expect(explainStderr(stack)).toBe('OverwriteModelError: Cannot overwrite `Trip` model once compiled. (at Mongoose.model (/p/node_modules/mongoose/lib/mongoose.js:600:13))');
  });
  it('knows Node\'s own error codes', () => {
    expect(explainStderr('node:internal/modules/esm/resolve:1\n  throw new ERR_MODULE_NOT_FOUND(x)\n    ^\n\nError [ERR_MODULE_NOT_FOUND]: Cannot find package \'ts-morph\'')).toContain("Cannot find package 'ts-morph'");
  });
  it('falls back to the last line when nothing names an error, and is empty for nothing', () => {
    expect(explainStderr('starting\nfound 3 routes\nbailing out')).toBe('bailing out');
    expect(explainStderr('  \n')).toBe('');
  });
  it('is what a failed run says', async () => {
    const dir = makeProject({ '.doppelganger/adapters/routes.mjs': "console.error('TypeError: x is not a function'); console.error('    at a (b:1:1)'); console.error('    at c (d:2:2)'); process.exit(1);" });
    writeManifest(dir, [entryFor('routes', 'adapters/routes.mjs')]);
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect((result as { message: string }).message).toBe('routes exited with code 1: TypeError: x is not a function (at a (b:1:1))');
  });
  it('shortens a very long error line', () => {
    expect(explainStderr(`Error: ${'x'.repeat(500)}`).length).toBeLessThanOrEqual(301);
  });
});

describe('what the manifest says', () => {
  it('a project with no adapters is "missing", not an error', async () => {
    const result = await createAdapterHub({ projectDir: makeProject() }).run('graph');
    expect(result).toMatchObject({ status: 'missing' });
  });

  it('a type the project does not list is "missing"', async () => {
    const dir = withRoutes(printing('routes'));
    expect(await createAdapterHub({ projectDir: dir }).run('graph')).toMatchObject({ status: 'missing', reason: 'This project lists no graph adapter' });
  });

  it('an unavailable adapter is never run, and its reason is passed on', async () => {
    const dir = makeProject({ '.doppelganger/adapters/schema.mjs': `import { writeFileSync } from 'node:fs'; writeFileSync('ran', '');` });
    writeManifest(dir, [entryFor('database-schema', 'adapters/schema.mjs', { status: 'unavailable', reason: 'the project defines no tables' })]);
    const result = await createAdapterHub({ projectDir: dir }).run('database-schema');
    expect(result).toEqual({ status: 'unavailable', type: 'database-schema', reason: 'the project defines no tables' });
    expect(existsSync(path.join(dir, 'ran'))).toBe(false);
  });

  it('a manifest that can\'t be used is a failure that lists what is wrong', async () => {
    const dir = makeProject({ '.doppelganger/adapters.json': '{ broken' });
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toMatchObject({ status: 'failed' });
    expect((result as { message: string }).message).toContain('not valid JSON');
  });
});

describe('remembering outputs', () => {
  const counting = (type: 'routes') => `import { appendFileSync } from 'node:fs'; appendFileSync('runs.log', 'x'); ${printing(type)}`;
  const runs = (dir: string) => (existsSync(path.join(dir, 'runs.log')) ? readFileSync(path.join(dir, 'runs.log'), 'utf8').length : 0);

  it('does not run again while what it reads is unchanged, and does once that changes', async () => {
    const dir = withRoutes(counting('routes'), { reads: ['server/src/**/*.ts'] }, { 'server/src/app.ts': 'one' });
    const hub = createAdapterHub({ projectDir: dir });
    await hub.run('routes');
    await hub.run('routes');
    expect(runs(dir)).toBe(1);
    writeFileSync(path.join(dir, 'server/src/app.ts'), 'two!');
    await hub.run('routes');
    expect(runs(dir)).toBe(2);
  });

  it('runs again when the adapter itself is edited', async () => {
    const dir = withRoutes(counting('routes'), { reads: ['server/src/**/*.ts'] }, { 'server/src/app.ts': 'one' });
    const hub = createAdapterHub({ projectDir: dir });
    await hub.run('routes');
    appendFileSync(path.join(dir, '.doppelganger/adapters/routes.mjs'), '// edited\n');
    await hub.run('routes');
    expect(runs(dir)).toBe(2);
  });

  it('runs again when its settings change', async () => {
    const dir = withRoutes(counting('routes'), { reads: ['**/*.ts'], settings: { a: 1 } }, { 'src/a.ts': '' });
    const hub = createAdapterHub({ projectDir: dir });
    await hub.run('routes');
    writeManifest(dir, [entryFor('routes', 'adapters/routes.mjs', { reads: ['**/*.ts'], settings: { a: 2 } })]);
    await hub.run('routes');
    expect(runs(dir)).toBe(2);
  });

  it('an adapter that lists nothing it reads is always run', async () => {
    const dir = withRoutes(counting('routes'));
    const hub = createAdapterHub({ projectDir: dir });
    await hub.run('routes');
    await hub.run('routes');
    expect(runs(dir)).toBe(2);
  });

  it('a failure is not remembered', async () => {
    const dir = withRoutes(`import { existsSync } from 'node:fs'; if (!existsSync('ok')) process.exit(1); ${printing('routes')}`, { reads: ['src/**'] }, { 'src/a.ts': '' });
    const hub = createAdapterHub({ projectDir: dir });
    expect((await hub.run('routes')).status).toBe('failed');
    writeFileSync(path.join(dir, 'ok'), '');
    expect((await hub.run('routes')).status).toBe('ok');
  });

  it('arguments are part of what is remembered', async () => {
    const dir = withRoutes(counting('routes'), { reads: ['src/**'] }, { 'src/a.ts': '' });
    const hub = createAdapterHub({ projectDir: dir });
    await hub.run('routes', ['--a']);
    await hub.run('routes', ['--b']);
    await hub.run('routes', ['--a']);
    expect(runs(dir)).toBe(2);
  });

  it('two runs at once share one process', async () => {
    const dir = withRoutes(counting('routes'), { reads: ['src/**'] }, { 'src/a.ts': '' });
    const hub = createAdapterHub({ projectDir: dir });
    await Promise.all([hub.run('routes'), hub.run('routes'), hub.run('routes')]);
    expect(runs(dir)).toBe(1);
  });

  it('keeps the last result of each type, and the output only when it was good', async () => {
    const dir = withRoutes(printing('routes'));
    const hub = createAdapterHub({ projectDir: dir });
    expect(hub.current('routes')).toBeUndefined();
    await hub.run('routes');
    expect(hub.current('routes')?.status).toBe('ok');
    expect(hub.output('routes')).toEqual({ contract: 'routes@2', routes: [], unresolved: [] });
    writeFileSync(path.join(dir, '.doppelganger/adapters/routes.mjs'), 'process.exit(2)');
    await hub.run('routes');
    expect(hub.current('routes')?.status).toBe('failed');
    expect(hub.output('routes')).toBeUndefined();
  });

  it('an adapter taking arguments is not the type\'s current output', async () => {
    const dir = makeProject({ '.doppelganger/adapters/rows.mjs': printing('database-rows') });
    writeManifest(dir, [entryFor('database-rows', 'adapters/rows.mjs')]);
    const hub = createAdapterHub({ projectDir: dir });
    await hub.run('database-rows', ['--table', 'todos']);
    expect(hub.current('database-rows')).toBeUndefined();
  });
});

describe('refresh', () => {
  it('runs every listed adapter that takes no arguments, and leaves the rest', async () => {
    const dir = makeProject({
      '.doppelganger/adapters/routes.mjs': printing('routes'),
      '.doppelganger/adapters/tables.mjs': printing('table-use'),
      '.doppelganger/adapters/rows.mjs': `import { writeFileSync } from 'node:fs'; writeFileSync('rows-ran', ''); ${printing('database-rows')}`,
    });
    writeManifest(dir, [entryFor('routes', 'adapters/routes.mjs'), entryFor('table-use', 'adapters/tables.mjs'), entryFor('database-rows', 'adapters/rows.mjs')]);
    const hub = createAdapterHub({ projectDir: dir });
    await hub.refresh();
    expect(hub.current('routes')?.status).toBe('ok');
    expect(hub.current('table-use')?.status).toBe('ok');
    expect(existsSync(path.join(dir, 'rows-ran'))).toBe(false);
  });

  it('one adapter failing does not stop the others', async () => {
    const dir = makeProject({ '.doppelganger/adapters/routes.mjs': 'process.exit(1)', '.doppelganger/adapters/tables.mjs': printing('table-use') });
    writeManifest(dir, [entryFor('routes', 'adapters/routes.mjs'), entryFor('table-use', 'adapters/tables.mjs')]);
    const hub = createAdapterHub({ projectDir: dir });
    await hub.refresh();
    expect(hub.current('routes')?.status).toBe('failed');
    expect(hub.current('table-use')?.status).toBe('ok');
  });
});

describe('every type can be run', () => {
  it.each(Object.keys(MINIMAL) as (keyof typeof MINIMAL)[])('%s', async (type) => {
    const dir = makeProject({ '.doppelganger/adapters/a.mjs': printing(type) });
    writeManifest(dir, [entryFor(type, 'adapters/a.mjs')]);
    expect((await createAdapterHub({ projectDir: dir }).run(type)).status).toBe('ok');
  });
});
