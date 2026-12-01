// Graph adapter: the functions of the server and what each calls, read by the extractor, which
// reads an Express server written the way this app's is (the project template's layout).
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers, extractor }) => {
  const { repoRoot, root, layout } = helpers.where(context);
  const { graph, fingerprints } = extractor.extractWithFingerprints({ repoRoot, root, packages: layout.packages });
  return { graph, fingerprints };
});
