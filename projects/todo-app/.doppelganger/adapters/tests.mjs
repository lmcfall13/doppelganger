// Tests adapter: the numbered tests (T001, ...) in the server and shared packages.
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers, extractor }) => {
  const { repoRoot, root, layout } = helpers.where(context);
  return { tests: extractor.findNumberedTests({ repoRoot, root, packages: layout.testPackages }) };
});
