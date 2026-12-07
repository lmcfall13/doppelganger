// Table-use adapter: which tables each function of the server reads or writes.
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers, extractor }) => {
  const { repoRoot, root, layout } = helpers.where(context);
  const { graph } = extractor.extractWithFingerprints({ repoRoot, root, packages: layout.packages });
  return { tables: extractor.findTables({ repoRoot, root, packages: layout.packages, graph }) };
});
