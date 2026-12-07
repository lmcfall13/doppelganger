import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readManifest, resolveEntry } from '../src/manifest';
import { entryFor, makeProject, writeManifest } from './helpers';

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
    writeManifest(dir, [entryFor('routes', 'adapters/routes.mjs', { reads: ['server/src/**/*.ts'] }), entryFor('graph', 'adapters/graph.mjs', { settings: { packages: ['server'] } })]);
    const read = readManifest(dir);
    expect(read.ok && read.manifest.adapters.map((a) => a.type)).toEqual(['routes', 'graph']);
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
    expect(found).toContain('graph needs "graph@1"');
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

  it('refuses a link that leads outside .doppelganger/', () => {
    const dir = makeProject({ 'secret.mjs': 'console.log(1)' });
    mkdirSync(path.join(dir, '.doppelganger'), { recursive: true });
    symlinkSync(path.join(dir, 'secret.mjs'), path.join(dir, '.doppelganger/link.mjs'));
    const found = resolveEntry(dir, 'link.mjs');
    expect(found.ok).toBe(false);
    expect(!found.ok && found.why).toContain('leads outside');
  });
});
