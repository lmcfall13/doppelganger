// Interactions adapter: what a person can do in the phone app, and the server routes each action leads to.
// The routes are the Routes adapter's: a request counts only if one of them answers it.
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers, extractor }) => {
  const { repoRoot, root, layout } = helpers.where(context);
  const { routes } = extractor.extractWithFingerprints({ repoRoot, root, packages: layout.packages });
  const found = extractor.findRoutes({ repoRoot, root, client: layout.client, routes });
  return { interactions: found.map(({ routes: calls, ...rest }) => ({ ...rest, calls })) };
});
