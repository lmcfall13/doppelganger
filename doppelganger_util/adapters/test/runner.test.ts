import { appendFileSync, existsSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { contractName } from '../src/contracts';
import { createAdapterHub, explainStderr } from '../src/runner';
import { entryFor, makeProject, MINIMAL, printing, writeManifest } from './helpers';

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

  it('gives it the working folder, the type, its settings and its arguments, and nothing else of ours', async () => {
    const dir = withRoutes(
      `import { realpathSync } from 'node:fs';
       process.stdout.write(JSON.stringify({ contract: 'routes@1', routes: [], unresolved: [], seen: { cwd: realpathSync(process.cwd()), dir: process.env.DG_PROJECT_DIR, type: process.env.DG_ADAPTER_TYPE, settings: process.env.DG_ADAPTER_SETTINGS, args: process.argv.slice(2), secret: process.env.DG_TEST_SECRET ?? null, key: process.env.SUPABASE_KEY ?? null } }));`,
      { settings: { wrappers: ['asyncHandler'] } },
    );
    process.env.DG_TEST_SECRET = 'must-not-leak';
    try {
      const hub = createAdapterHub({ projectDir: dir, env: { SUPABASE_KEY: 'given-by-the-person' } });
      const result = await hub.run('routes', ['--flag', 'value with spaces; rm -rf /']);
      expect(result.status).toBe('ok');
      const seen = (result as unknown as { output: { seen: Record<string, unknown> } }).output.seen;
      expect(seen).toMatchObject({ type: 'routes', settings: '{"wrappers":["asyncHandler"]}', key: 'given-by-the-person', secret: null });
      expect(seen.args).toEqual(['--flag', 'value with spaces; rm -rf /']);
      expect(seen.dir).toBe(dir);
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
    const dir = withRoutes(`process.stdout.write(JSON.stringify({ contract: 'routes@0', routes: [], unresolved: [] }));`);
    expect(await createAdapterHub({ projectDir: dir }).run('routes')).toMatchObject({ status: 'invalid' });
  });

  it('an adapter that finds it cannot be exact says so, and that is respected', async () => {
    const dir = withRoutes(`process.stdout.write(JSON.stringify({ contract: 'routes@1', unavailable: 'routes are built from a variable' }));`);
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

  it('refuses an adapter that is a link to a file outside .doppelganger/', async () => {
    const dir = makeProject({ 'evil.mjs': `import { writeFileSync } from 'node:fs'; writeFileSync('pwned', ''); ${printing('routes')}` });
    writeManifest(dir, [entryFor('routes', 'link.mjs')]);
    symlinkSync(path.join(dir, 'evil.mjs'), path.join(dir, '.doppelganger/link.mjs'));
    const result = await createAdapterHub({ projectDir: dir }).run('routes');
    expect(result).toMatchObject({ status: 'failed' });
    expect(existsSync(path.join(dir, 'pwned'))).toBe(false);
  });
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
    expect(hub.output('routes')).toEqual({ contract: 'routes@1', routes: [], unresolved: [] });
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

describe('stock adapters', () => {
  const stockProject = (more: Record<string, unknown> = {}) => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('table-use', 'stock:table-use', more)]);
    return dir;
  };

  it('runs in this process, with its settings, and is checked like any other', async () => {
    const stock = vi.fn(({ settings, projectDir }) => ({ tables: { 'a#f': [String(settings.table)] }, seen: projectDir }));
    const dir = stockProject({ settings: { table: 'todos' } });
    const result = await createAdapterHub({ projectDir: dir, stock: { 'table-use': stock } }).run('table-use');
    expect(result).toMatchObject({ status: 'ok', output: { contract: contractName('table-use'), tables: { 'a#f': ['todos'] } } });
    expect(stock).toHaveBeenCalledWith({ projectDir: dir, settings: { table: 'todos' }, args: [] });
  });

  it('a stock adapter that throws is a failure', async () => {
    const result = await createAdapterHub({ projectDir: stockProject(), stock: { 'table-use': () => { throw new Error('no tsconfig'); } } }).run('table-use');
    expect(result).toMatchObject({ status: 'failed', message: 'stock:table-use threw: no tsconfig' });
  });

  it('a stock adapter\'s output is checked too', async () => {
    const result = await createAdapterHub({ projectDir: stockProject(), stock: { 'table-use': () => ({ tables: { 'a#f': 'todos' } }) } }).run('table-use');
    expect(result).toMatchObject({ status: 'invalid' });
  });

  it('a stock adapter can say it is unavailable', async () => {
    const result = await createAdapterHub({ projectDir: stockProject(), stock: { 'table-use': () => ({ unavailable: 'SQL is built from a variable' }) } }).run('table-use');
    expect(result).toMatchObject({ status: 'unavailable', reason: 'SQL is built from a variable' });
  });

  it('a name that is not shipped is a failure', async () => {
    const result = await createAdapterHub({ projectDir: stockProject() }).run('table-use');
    expect(result).toMatchObject({ status: 'failed', message: 'There is no stock adapter named "table-use"' });
  });

  it('is remembered like a file adapter', async () => {
    const dir = makeProject({ 'src/a.ts': '' });
    writeManifest(dir, [entryFor('table-use', 'stock:table-use', { reads: ['src/**/*.ts'] })]);
    const stock = vi.fn(() => ({ tables: {} }));
    const hub = createAdapterHub({ projectDir: dir, stock: { 'table-use': stock } });
    await hub.run('table-use');
    await hub.run('table-use');
    expect(stock).toHaveBeenCalledTimes(1);
    writeFileSync(path.join(dir, 'src/a.ts'), 'changed');
    utimesSync(path.join(dir, 'src/a.ts'), new Date(), new Date(Date.now() + 5000));
    await hub.run('table-use');
    expect(stock).toHaveBeenCalledTimes(2);
  });
});

describe('every type can be run', () => {
  it.each(Object.keys(MINIMAL) as (keyof typeof MINIMAL)[])('%s', async (type) => {
    const dir = makeProject({ '.doppelganger/adapters/a.mjs': printing(type) });
    writeManifest(dir, [entryFor(type, 'adapters/a.mjs')]);
    expect((await createAdapterHub({ projectDir: dir }).run(type)).status).toBe('ok');
  });
});
