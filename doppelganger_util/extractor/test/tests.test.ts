import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { miniApp, repoRoot } from '../src/config';
import { findNumberedTests } from '../src/tests';

const fixtures = path.dirname(fileURLToPath(new URL('./fixtures/numbered/', import.meta.url)));

describe('the real mini-app', () => {
  const list = findNumberedTests({ repoRoot, root: miniApp.root, packages: miniApp.testPackages });

  it('has T001 to T009, all numbered and none repeated', () => {
    expect(list.tests.map((test) => test.id)).toEqual(['T001', 'T002', 'T003', 'T004', 'T005', 'T006', 'T007', 'T008', 'T009']);
    expect(list.unnumbered).toEqual([]);
    expect(list.duplicates).toEqual([]);
  });

  it.runIf(process.platform === 'win32')('finds them however the path to the repo is capitalized', () => {
    const lower = findNumberedTests({ repoRoot: repoRoot.toLowerCase(), root: miniApp.root, packages: miniApp.testPackages });
    expect(lower.tests).toEqual(list.tests);
  });

  it('knows which package and file each test lives in', () => {
    expect(list.tests[6]).toMatchObject({
      id: 'T007',
      name: 'rejects a todo with an empty title',
      package: 'server',
      file: 'server/test/todos.test.ts',
    });
    expect(list.tests[8]).toMatchObject({ id: 'T009', package: 'shared', file: 'shared/test/stats.test.ts' });
  });
});

describe('the rules', () => {
  const list = findNumberedTests({ repoRoot: fixtures, root: 'numbered', packages: ['pkg'] });

  it('sorts numbered tests by number', () => {
    expect(list.tests.map((test) => test.id)).toEqual(['T001', 'T002', 'T003', 'T003', 'T004']);
  });

  it('reports tests with no readable number', () => {
    expect(list.unnumbered.map((test) => test.name)).toEqual(['has no number', 'T02 has a number in the wrong form', 'computedName()']);
  });

  it('reports a number used twice', () => {
    expect(list.duplicates).toEqual(['T003']);
  });
});
