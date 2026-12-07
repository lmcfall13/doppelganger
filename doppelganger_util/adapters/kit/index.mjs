// What a project's own adapter script imports to reach the shared helpers (vault/Decisions/0041):
//
//   import { adapt } from '@doppelganger/adapters/kit';
//   await adapt(({ projectDir, settings, args }, { helpers, extractor }) => ({ ...the output's fields }));
//
// The helpers are TypeScript, so this registers tsx first. `adapt` tells the function where the project is,
// prints its fields as the one JSON document with the contract line added, and turns a thrown error into
// a message on stderr and a failed exit, which is how Doppelgänger shows an adapter that could not run.
import { register } from 'tsx/esm/api';

register();

/** The helpers in `@doppelganger/adapters`: the SQLite readers, the Jest and Vitest runner, `where`. */
export const helpers = await import('../src/index.ts');
/** The extractor, for a project in its format: `extractWithFingerprints`, `findRoutes`, `findScreens`, `findTables`, `findNumberedTests`. */
export const extractor = await import('@doppelganger/extractor');

export async function adapt(fn) {
  const type = process.env.DG_ADAPTER_TYPE;
  try {
    const context = {
      projectDir: process.env.DG_PROJECT_DIR ?? process.cwd(),
      settings: JSON.parse(process.env.DG_ADAPTER_SETTINGS || '{}'),
      args: process.argv.slice(2),
    };
    const fields = await fn(context, { helpers, extractor });
    process.stdout.write(JSON.stringify({ contract: helpers.contractName(type), ...fields }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
