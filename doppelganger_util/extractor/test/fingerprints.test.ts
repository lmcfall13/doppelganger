import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractWithFingerprints, repoRoot, todoFixture } from '../src';

// Fingerprints let an explanation follow a function that was renamed or moved, and
// notice one whose code was edited (vault/Decisions/0023).

const TSCONFIG = JSON.stringify({
  compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, noEmit: true, skipLibCheck: true },
  include: ['src'],
});

/** Extracts a one-file package and returns the fingerprint of each process. */
function fingerprints(source: string): Record<string, string> {
  const root = mkdtempSync(path.join(tmpdir(), 'dg-fp-'));
  mkdirSync(path.join(root, 'pkg', 'src'), { recursive: true });
  writeFileSync(path.join(root, 'pkg', 'tsconfig.json'), TSCONFIG);
  writeFileSync(path.join(root, 'pkg', 'src', 'a.ts'), source);
  return extractWithFingerprints({ repoRoot: root, root: '.', packages: ['pkg'] }).fingerprints;
}

const ORIGINAL = `export function toTodo(row: { id: string }) {\n  return { id: row.id };\n}\n`;

describe('fingerprints', () => {
  it('stay the same when a function is renamed', () => {
    const before = fingerprints(ORIGINAL)['pkg/src/a.ts#toTodo'];
    const after = fingerprints(ORIGINAL.replace('toTodo', 'rowToTodo'))['pkg/src/a.ts#rowToTodo'];
    expect(before).toMatch(/^[0-9a-f]{16}$/);
    expect(after).toBe(before);
  });

  it('ignore whitespace, but change when the code is edited', () => {
    const before = fingerprints(ORIGINAL)['pkg/src/a.ts#toTodo'];
    expect(fingerprints(`export function toTodo(row: { id: string }) { return { id: row.id }; }`)['pkg/src/a.ts#toTodo']).toBe(before);
    expect(fingerprints(ORIGINAL.replace('row.id }', 'row.id.trim() }'))['pkg/src/a.ts#toTodo']).not.toBe(before);
    expect(fingerprints(ORIGINAL.replace('row: { id: string }', 'row: { id: number }'))['pkg/src/a.ts#toTodo']).not.toBe(before);
  });

  it('cover every process of the toy server, and are the same on every run', () => {
    const first = extractWithFingerprints({ repoRoot, root: todoFixture.root, packages: todoFixture.packages });
    expect(Object.keys(first.fingerprints).sort()).toEqual(Object.keys(first.graph.nodes).sort());
    expect(extractWithFingerprints({ repoRoot, root: todoFixture.root, packages: todoFixture.packages }).fingerprints).toEqual(first.fingerprints);
  }, 120_000);
});
