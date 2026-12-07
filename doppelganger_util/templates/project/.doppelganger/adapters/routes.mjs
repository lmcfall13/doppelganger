// Routes adapter: every route the server answers, with its full path and the function that answers it.
// Whatever the extractor could not follow stays visible as `unresolved`, with the file it was in.
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers, extractor }) => {
  const { repoRoot, root, layout } = helpers.where(context);
  const { graph, routes } = extractor.extractWithFingerprints({ repoRoot, root, packages: layout.packages });
  const unresolved = Object.entries(graph.unresolved).flatMap(([id, items]) => items.map((item) => ({ file: graph.nodes[id]?.file ?? id, ...item })));
  return { routes, unresolved };
});
