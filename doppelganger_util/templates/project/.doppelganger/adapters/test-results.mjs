// Test results adapter: runs the numbered Vitest tests (`--all`, or `--tests T001,T002`) and says what each did,
// with the response of every request a test sends and the functions that ran. The runner is the shared helper.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { adapt } from '@doppelganger/adapters/kit';

/** Vitest as the project installed it: in its own node_modules, or in the nearest folder above that has it. */
function findVitest(from) {
  for (let at = from; ; at = path.dirname(at)) {
    const cli = path.join(at, 'node_modules', 'vitest', 'vitest.mjs');
    if (existsSync(cli)) return cli;
    if (path.dirname(at) === at) throw new Error('vitest is not installed: run the install step first');
  }
}

await adapt(async (context, { helpers, extractor }) => {
  const { repoRoot, root, layout } = helpers.where(context);
  const ids = helpers.parseTestArgs(context.args);
  const list = extractor.findNumberedTests({ repoRoot, root, packages: layout.testPackages });
  return { results: await helpers.runVitestTests({ appRoot: context.projectDir, vitest: findVitest(context.projectDir), packages: layout.testPackages, list, ids }) };
});
