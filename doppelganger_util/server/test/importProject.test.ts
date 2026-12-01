import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync as readText } from 'node:fs';
import { hashFiles, IGNORE_BEGIN, IMPORTED, importProject, parseSource, readImportRecord } from '../src/importProject';
import { ProjectError } from '../src/projects';
import { linkFolder, noFileLinks } from './helpers/links';
import { gitKeepsLineEndings, makeRepo } from './helpers/repo';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});
let restoreGit = () => {};
beforeAll(() => void (restoreGit = gitKeepsLineEndings()));
afterAll(() => restoreGit());
const temp = (prefix: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  cleanup.push(dir);
  return dir;
};

describe('parseSource', () => {
  it.each([
    ['https://github.com/warteamx/lab1-todoApp', 'https://github.com/warteamx/lab1-todoApp.git', 'lab1-todoApp'],
    ['https://github.com/warteamx/lab1-todoApp.git', 'https://github.com/warteamx/lab1-todoApp.git', 'lab1-todoApp'],
    ['  https://github.com/vicksidhu/TripN/ ', 'https://github.com/vicksidhu/TripN.git', 'TripN'],
  ])('reads %s', (input, url, name) => {
    expect(parseSource(input)).toEqual({ url, name });
  });

  it.each([
    'http://github.com/a/b',
    'https://gitlab.com/a/b',
    'https://github.com/a',
    'https://github.com/a/b/tree/main',
    'https://github.com.evil.example/a/b',
    'git@github.com:a/b.git',
    'ext::sh -c "touch pwned"',
    '--upload-pack=touch pwned',
    '/etc/passwd',
    'file:///tmp/repo',
    '',
  ])('refuses %j', (input) => {
    expect(() => parseSource(input)).toThrow(ProjectError);
  });

  it('accepts a local repository only when told to', () => {
    expect(() => parseSource('/tmp/some/repo')).toThrow();
    expect(parseSource('/tmp/some/repo.git', true)).toEqual({ url: '/tmp/some/repo.git', name: 'repo' });
  });
});

describe('importProject', () => {
  const setup = (files: Record<string, string> = { 'README.md': '# app', 'client/App.tsx': 'export default 1;\n', 'server/src/server.ts': 'x\n', 'server/test/a.test.ts': 'it("a", () => {});\n' }) => {
    const repo = makeRepo(files);
    const projectsDir = path.join(temp('dg-projects-'), 'projects');
    return { repo, projectsDir, run: (taken: string[] = []) => importProject({ url: repo.dir, projectsDir, taken: new Set(taken), allowLocal: true, now: () => new Date('2026-11-27T10:00:00Z') }) };
  };

  it('puts the code in projects/<slug>/ with no .git, and records where it came from', async () => {
    const { repo, projectsDir, run } = setup();
    const imported = await run();
    expect(imported.slug).toBe('imported-lab-one-app');
    expect(imported.dir).toBe(path.join(projectsDir, 'imported-lab-one-app'));
    expect(existsSync(path.join(imported.dir, '.git'))).toBe(false);
    expect(readFileSync(path.join(imported.dir, 'client/App.tsx'), 'utf8')).toBe('export default 1;\n');
    const record = readImportRecord(imported.dir)!;
    expect(record).toMatchObject({ source: repo.dir, commit: repo.commit, importedAt: '2026-11-27T10:00:00.000Z' });
  });

  it('keeps it out of git with a block in .gitignore', async () => {
    const { run } = setup({ 'README.md': 'x', '.gitignore': 'node_modules\n.env' });
    const { dir } = await run();
    const ignore = readFileSync(path.join(dir, '.gitignore'), 'utf8');
    expect(ignore).toBe(`node_modules\n.env\n${IGNORE_BEGIN}\n*\n# END doppelganger-import\n`);
  });

  it('makes a .gitignore when the project has none', async () => {
    const { run } = setup({ 'README.md': 'x' });
    const { dir } = await run();
    expect(readFileSync(path.join(dir, '.gitignore'), 'utf8')).toBe(`${IGNORE_BEGIN}\n*\n# END doppelganger-import\n`);
  });

  it('records a hash of every file as it arrived, with our .gitignore block, and not our own files', async () => {
    const { run } = setup();
    const { dir, record } = await run();
    expect(Object.keys(record.files).sort()).toEqual(['.gitignore', 'README.md', 'client/App.tsx', 'server/src/server.ts', 'server/test/a.test.ts']);
    expect(record.files).toEqual(hashFiles(dir));
  });

  it('chooses a folder name that is not taken', async () => {
    const { run } = setup();
    expect((await run(['imported-lab-one-app'])).slug).toBe('imported-lab-one-app-2');
    expect((await run(['imported-lab-one-app', 'imported-lab-one-app-2'])).slug).toBe('imported-lab-one-app-3');
  });

  it('leaves nothing behind when the clone fails', async () => {
    const projectsDir = path.join(temp('dg-projects-'), 'projects');
    await expect(importProject({ url: '/no/such/repo', projectsDir, taken: new Set(), allowLocal: true })).rejects.toThrow(/Could not clone/);
    expect(existsSync(projectsDir) ? readdirSync(projectsDir) : []).toEqual([]);
  });

  it.skipIf(noFileLinks)('hashes a link by what it points at, and does not follow it', () => {
    const dir = temp('dg-hash-');
    writeFileSync(path.join(dir, 'a.txt'), 'a');
    symlinkSync('/etc/hosts', path.join(dir, 'link'));
    const hashes = hashFiles(dir);
    expect(Object.keys(hashes).sort()).toEqual(['a.txt', 'link']);
    writeFileSync(path.join(dir, 'b.txt'), 'b');
    expect(hashFiles(dir)['link']).toBe(hashes['link']);
  });

  it('hashes a link to a folder the same way, and does not go into it', () => {
    const outside = temp('dg-hash-out-');
    writeFileSync(path.join(outside, 'inside.txt'), 'one');
    const dir = temp('dg-hash-');
    writeFileSync(path.join(dir, 'a.txt'), 'a');
    linkFolder(outside, path.join(dir, 'link'));
    const hashes = hashFiles(dir);
    expect(Object.keys(hashes).sort()).toEqual(['a.txt', 'link']);
    // What is in the folder it leads to is not part of the project, so changing it changes nothing.
    writeFileSync(path.join(outside, 'inside.txt'), 'two');
    expect(hashFiles(dir)).toEqual(hashes);
  });

  it('skips installed packages and caches', () => {
    const dir = temp('dg-hash-');
    for (const file of ['node_modules/x/i.js', '.expo/a', '.doppelganger/graph.json', 'src/a.ts']) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), 'x');
    }
    expect(Object.keys(hashFiles(dir))).toEqual(['src/a.ts']);
  });
});

describe('keeping every project out of the shared install', () => {
  // Each project has its own install, in its own folder: none of them is part of the repo's. Two projects can both have
  // a `server` (importing the same one twice once made every npm command in the repo fail), and an import's packages
  // are whatever its authors chose. An import's folder still starts with `imported-`, so it is plain what it is.
  const json = (file: string) => JSON.parse(readText(path.join(__dirname, '../../..', file), 'utf8')) as { workspaces: string[] };

  it('the root package.json lists only Doppelgänger\'s own packages, and no project', () => {
    expect(json('package.json').workspaces).toEqual(['doppelganger_util/*']);
  });

  it('the to-do app and the template each list their own packages', () => {
    expect(json('projects/todo-app/package.json').workspaces).toEqual(['shared', 'server', 'mobile']);
    expect(json('doppelganger_util/templates/project/package.json').workspaces).toEqual(['shared', 'server', 'mobile']);
  });

  it('an import\'s folder starts with imported-', () => {
    expect(IMPORTED).toBe('imported-');
  });

  it('an import is always given that name, however the repository is called', async () => {
    const repo = makeRepo({ 'README.md': 'x' }, 'Server');
    const projectsDir = path.join(temp('dg-projects-'), 'projects');
    const imported = await importProject({ url: repo.dir, projectsDir, taken: new Set(['imported-server']), allowLocal: true });
    expect(imported.slug).toBe('imported-server-2');
    expect(imported.dir).toBe(path.join(projectsDir, 'imported-server-2'));
  });
});
