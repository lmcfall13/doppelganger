import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { templatesDir } from '@doppelganger/extractor';
import { ADAPTER_TYPES } from '../src/contracts';
import { readManifest, resolveEntry } from '../src/manifest';
import { canLinkFiles, entryFor, linkTo, makeProject, writeManifest } from './helpers';

const problemsOf = (dir: string) => {
  const read = readManifest(dir);
  return read.ok ? [] : read.problems;
};

describe('readManifest', () => {
  it('says plainly when there is none', () => {
    const read = readManifest(makeProject());
    expect(read).toMatchObject({ ok: false, missing: true });
  });

  it('reads a good one', () => {
    const dir = makeProject();
    const adapters = [
      entryFor('routes', 'adapters/routes.mjs', { reads: ['server/src/**/*.ts'] }),
      entryFor('graph', 'adapters/graph.mjs', { settings: { packages: ['server'] } }),
      entryFor('database-schema', 'adapters/schema.mjs', { needs: ['DATABASE_URL', '_token2'] }),
    ];
    writeManifest(dir, adapters);
    expect(readManifest(dir)).toEqual({ ok: true, manifest: { adapters } });
  });

  it('refuses text that is not JSON, and the wrong shape', () => {
    const dir = makeProject({ '.doppelganger/adapters.json': '{ nope' });
    expect(problemsOf(dir)[0]).toContain('not valid JSON');
    writeFileSync(path.join(dir, '.doppelganger/adapters.json'), '[]');
    expect(problemsOf(dir)[0]).toContain('{ "adapters"');
  });

  it('refuses an unknown type, a repeated type and an old contract', () => {
    const dir = makeProject();
    writeManifest(dir, [{ ...entryFor('routes', 'a.mjs'), type: 'telepathy' }, entryFor('graph', 'a.mjs'), entryFor('graph', 'b.mjs', { contract: 'graph@0' })]);
    const found = problemsOf(dir).join('\n');
    expect(found).toContain('"telepathy" is not an adapter type');
    expect(found).toContain('graph is listed twice');
    expect(found).toContain('adapters[2].contract: graph needs "graph@2", found "graph@0"');
  });

  it.each(['graph', 'routes'] as const)('refuses a %s adapter written for the contract before routes moved', (type) => {
    const dir = makeProject();
    writeManifest(dir, [entryFor(type, 'a.mjs', { contract: `${type}@1` })]);
    expect(problemsOf(dir)).toEqual([`adapters[0].contract: ${type} needs "${type}@2", found "${type}@1"`]);
  });

  it('an unavailable adapter must say why; an exact one needs an entry', () => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('database-schema', 'x', { status: 'unavailable', entry: undefined }), { type: 'tests', contract: 'tests@1', status: 'exact' }]);
    const found = problemsOf(dir).join('\n');
    expect(found).toContain('must say why');
    expect(found).toContain('needs an entry');
  });

  it.each(['../outside.mjs', '/etc/passwd', 'adapters/../../escape.mjs'])('refuses the entry %s', (entry) => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('routes', entry)]);
    expect(problemsOf(dir)[0]).toContain('must be a file inside .doppelganger/');
  });

  it.each([[['DATABASE_URL']], [[]], [['a', 'B_2', '_c']]])('takes the keys %j as what an adapter needs', (needs) => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('routes', 'a.mjs', { needs })]);
    expect(readManifest(dir).ok).toBe(true);
  });

  it.each([['DATABASE_URL'], [['DATABASE URL']], [['2FA_KEY']], [['A-B']], [['A=1']], [['']], [['A'.repeat(101)]], [['OK', 3]], [{ DATABASE_URL: true }], [null]])('refuses %j as what an adapter needs', (needs) => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('routes', 'a.mjs', { needs })]);
    expect(problemsOf(dir)).toEqual(['adapters[0].needs: must be a list of key names, such as ["DATABASE_URL"]']);
  });

  it('refuses settings that are not an object', () => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('routes', 'a.mjs', { settings: ['server'] })]);
    expect(problemsOf(dir)).toEqual(['adapters[0].settings: must be an object']);
  });

  it('refuses reads that leave the project', () => {
    const dir = makeProject();
    writeManifest(dir, [entryFor('routes', 'a.mjs', { reads: ['../other/**'] })]);
    expect(problemsOf(dir)[0]).toContain('inside the project');
  });
});

describe('resolveEntry', () => {
  it('finds a file inside .doppelganger/', () => {
    const dir = makeProject({ '.doppelganger/adapters/a.mjs': '' });
    expect(resolveEntry(dir, 'adapters/a.mjs')).toMatchObject({ ok: true });
  });

  it('refuses a missing file and a folder', () => {
    const dir = makeProject({ '.doppelganger/adapters/a.mjs': '' });
    expect(resolveEntry(dir, 'adapters/none.mjs')).toMatchObject({ ok: false });
    expect(resolveEntry(dir, 'adapters')).toMatchObject({ ok: false });
  });

  it('refuses stock:graph, which once named an adapter inside Doppelgänger and now names no file', () => {
    const dir = makeProject({ '.doppelganger/adapters/graph.mjs': '' });
    expect(resolveEntry(dir, 'stock:graph')).toEqual({ ok: false, why: '.doppelganger/stock:graph does not exist' });
  });

  it('refuses an entry outside .doppelganger/', () => {
    const dir = makeProject({ 'server/a.mjs': '', '.doppelganger/adapters/a.mjs': '' });
    expect(resolveEntry(dir, '../server/a.mjs')).toEqual({ ok: false, why: '../server/a.mjs is outside .doppelganger/' });
    expect(resolveEntry(dir, path.join(dir, '.doppelganger/adapters/a.mjs'))).toMatchObject({ ok: false });
  });

  // A link to a file needs Developer Mode or administrator rights on Windows.
  it.skipIf(!canLinkFiles)('refuses a link that leads outside .doppelganger/', () => {
    const dir = makeProject({ 'secret.mjs': 'console.log(1)' });
    mkdirSync(path.join(dir, '.doppelganger'), { recursive: true });
    symlinkSync(path.join(dir, 'secret.mjs'), path.join(dir, '.doppelganger/link.mjs'));
    const found = resolveEntry(dir, 'link.mjs');
    expect(found.ok).toBe(false);
    expect(!found.ok && found.why).toContain('leads outside');
  });

  it('refuses a file reached through a folder that is a link out of .doppelganger/', () => {
    const dir = makeProject({ 'elsewhere/a.mjs': 'console.log(1)' });
    mkdirSync(path.join(dir, '.doppelganger'), { recursive: true });
    linkTo(path.join(dir, 'elsewhere'), path.join(dir, '.doppelganger/adapters'));
    expect(resolveEntry(dir, 'adapters/a.mjs')).toEqual({ ok: false, why: '.doppelganger/adapters/a.mjs leads outside .doppelganger/' });
  });
});

describe('the adapters.json a new project starts with', () => {
  const template = path.join(templatesDir, 'project');
  const read = readManifest(template);
  const adapters = read.ok ? read.manifest.adapters : [];

  it('lists every adapter type once, for the contract of today', () => {
    expect(read).toMatchObject({ ok: true });
    expect(adapters.map((item) => item.type).sort()).toEqual([...ADAPTER_TYPES].sort());
  });

  it('every adapter it can run is a script in the template that loads the kit', () => {
    const exact = adapters.filter((item) => item.status === 'exact');
    expect(exact.map((item) => item.type)).toEqual(['run', 'graph', 'routes', 'interactions', 'screens', 'table-use', 'tests', 'test-results']);
    for (const item of exact) {
      const found = resolveEntry(template, item.entry!);
      expect(found, item.type).toMatchObject({ ok: true });
      if (found.ok) expect(readFileSync(found.file, 'utf8'), item.type).toContain('await import(process.env.DG_KIT)');
    }
  });

  it('says why it has no database adapters yet', () => {
    const none = adapters.filter((item) => item.status === 'unavailable');
    expect(none.map((item) => item.type)).toEqual(['database-schema', 'database-rows']);
    for (const item of none) expect(item.reason).toContain('no database yet');
  });
});
