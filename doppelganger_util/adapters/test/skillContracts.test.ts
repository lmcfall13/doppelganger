import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ADAPTER_TYPES } from '../src';

// The agent reads contracts.md, in the skill, because it can't read this repo. So that file must not drift
// from the contracts in src/contracts.ts: every adapter type is there, and every field of every output is named.

const here = path.dirname(fileURLToPath(import.meta.url));
const code = readFileSync(path.join(here, '../src/contracts.ts'), 'utf8');
const doc = readFileSync(path.join(here, '../../server/agent-plugin/skills/adapt/contracts.md'), 'utf8');

/** The field names of an exported interface in contracts.ts. */
function fields(name: string): string[] {
  const body = new RegExp(`export interface ${name}(?: extends [^{]+)? \\{([\\s\\S]*?)\\n\\}`).exec(code)?.[1];
  if (body === undefined) throw new Error(`no interface ${name} in contracts.ts`);
  return [...body.matchAll(/^ {2}(\w+)\??:/gm)].map((match) => match[1]);
}

describe('contracts.md', () => {
  it.each(ADAPTER_TYPES)('has a section for %s', (type) => {
    expect(doc).toMatch(new RegExp(`^## ${type}$`, 'm'));
  });

  it.each(['RunOutput', 'CommandStep', 'StartStep', 'Need', 'GraphOutput', 'RouteEntry', 'RoutesOutput', 'ScreensOutput', 'TableUseOutput', 'SchemaColumn', 'SchemaTable', 'DatabaseSchemaOutput', 'DatabaseRowsOutput', 'TestsOutput', 'RanFunction', 'TestStepResult', 'TestRunResult', 'TestResultsOutput'])(
    'names every field of %s',
    (name) => {
      for (const field of fields(name)) expect(doc, `${name}.${field}`).toMatch(new RegExp(`\\b${field}\\b`));
    },
  );

  it('has the settings the kit readers really take', () => {
    const where = readFileSync(path.join(here, '../src/kit/where.ts'), 'utf8');
    for (const setting of ['client', 'navigator', 'screensDir', 'packages', 'testPackages']) {
      expect(where).toContain(`'${setting}'`);
      expect(doc).toContain(`\`${setting}\``);
    }
    const kit = readFileSync(path.join(here, '../src/kit/index.ts'), 'utf8');
    for (const setting of ['wrappers', 'testFiles', 'sources', 'naming', 'components', 'request']) {
      expect(kit).toMatch(new RegExp(`\\b${setting}\\?:`));
      expect(doc).toContain(`\`${setting}`);
    }
    // There are no adapters inside Doppelgänger any more: the skill must not send the agent to one.
    expect(doc).not.toMatch(/stock:/);
  });
});
