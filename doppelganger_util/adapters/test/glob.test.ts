import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fingerprintFiles, globToRegExp, watchedFolders } from '../src/glob';
import { makeProject } from './helpers';

describe('globToRegExp', () => {
  const matches = (glob: string, file: string) => globToRegExp(glob).test(file);

  it('** crosses folders, * does not', () => {
    expect(matches('server/src/**/*.ts', 'server/src/a/b/c.ts')).toBe(true);
    expect(matches('server/src/**/*.ts', 'server/src/c.ts')).toBe(true);
    expect(matches('server/src/*.ts', 'server/src/a/c.ts')).toBe(false);
    expect(matches('server/src/**', 'server/src/a/b')).toBe(true);
  });

  it('braces and question marks', () => {
    expect(matches('src/*.{ts,tsx}', 'src/a.tsx')).toBe(true);
    expect(matches('src/*.{ts,tsx}', 'src/a.js')).toBe(false);
    expect(matches('a?.ts', 'ab.ts')).toBe(true);
  });

  it('dots and brackets are plain characters', () => {
    expect(matches('package.json', 'package.json')).toBe(true);
    expect(matches('package.json', 'packageXjson')).toBe(false);
    expect(matches('app/(user)/*.tsx', 'app/(user)/x.tsx')).toBe(true);
  });
});

describe('fingerprintFiles', () => {
  it('changes when a matching file changes, and only then', () => {
    const dir = makeProject({ 'src/a.ts': 'one', 'docs/readme.md': 'x' });
    const before = fingerprintFiles(dir, ['src/**/*.ts']);
    expect(fingerprintFiles(dir, ['src/**/*.ts'])).toBe(before);
    writeFileSync(path.join(dir, 'docs/readme.md'), 'changed');
    expect(fingerprintFiles(dir, ['src/**/*.ts'])).toBe(before);
    writeFileSync(path.join(dir, 'src/a.ts'), 'two!');
    expect(fingerprintFiles(dir, ['src/**/*.ts'])).not.toBe(before);
  });

  it('notices a new file and a touched file', () => {
    const dir = makeProject({ 'src/a.ts': 'one' });
    const before = fingerprintFiles(dir, ['src/**/*.ts']);
    writeFileSync(path.join(dir, 'src/b.ts'), '');
    const added = fingerprintFiles(dir, ['src/**/*.ts']);
    expect(added).not.toBe(before);
    utimesSync(path.join(dir, 'src/a.ts'), new Date(2020, 1, 1), new Date(2020, 1, 1));
    expect(fingerprintFiles(dir, ['src/**/*.ts'])).not.toBe(added);
  });

  it('skips node_modules and Doppelgänger\'s own folder', () => {
    const dir = makeProject({ 'src/a.ts': 'x' });
    const before = fingerprintFiles(dir, ['**/*.ts']);
    mkdirSync(path.join(dir, 'node_modules/p'), { recursive: true });
    writeFileSync(path.join(dir, 'node_modules/p/i.ts'), 'x');
    mkdirSync(path.join(dir, '.doppelganger'), { recursive: true });
    writeFileSync(path.join(dir, '.doppelganger/adapter.ts'), 'x');
    expect(fingerprintFiles(dir, ['**/*.ts'])).toBe(before);
  });
});

describe('watchedFolders', () => {
  it('is each glob\'s path up to its first wildcard', () => {
    expect(watchedFolders(['server/src/**/*.ts', 'mobile/**/*.{ts,tsx}'])).toEqual(['mobile', 'server/src']);
  });

  it('a glob with no wildcard names a file, so its folder is watched', () => {
    expect(watchedFolders(['server/tsconfig.json'])).toEqual(['server']);
    expect(watchedFolders(['server/tsconfig.json', 'package.json'])).toEqual(['.']);
  });

  it('leaves out folders inside another listed folder', () => {
    expect(watchedFolders(['server/src/**', 'server/**', 'server/test/*.ts'])).toEqual(['server']);
    expect(watchedFolders(['a/**', '**/*.ts'])).toEqual(['.']);
  });
});
