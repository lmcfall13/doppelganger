import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

// A person's keys are kept in their home folder (~/.doppelganger/keys). A test file that could
// read or write keys imports this, so its keys go in a temporary folder and nothing is ever
// written to the real home folder.

const before = process.env.DG_KEYS_DIR;

/** The folder this test file's keys are kept in. */
export const testKeysDir = mkdtempSync(path.join(tmpdir(), 'dg-keys-'));
process.env.DG_KEYS_DIR = testKeysDir;

afterAll(() => {
  if (before === undefined) delete process.env.DG_KEYS_DIR;
  else process.env.DG_KEYS_DIR = before;
  rmSync(testKeysDir, { recursive: true, force: true });
});
