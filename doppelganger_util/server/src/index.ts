import path from 'node:path';
import { extract, graphFile, repoRoot, target, toJson } from '@doppelganger/extractor';
import { createGraphService } from './graphService';
import { createHttpServer } from './http';
import { watchFolders } from './watch';

const port = Number(process.env.PORT ?? 4000);
const webDir = path.join(repoRoot, 'doppelganger_util', 'web', 'dist');
const packageDirs = target.packages.map((pkg) => path.join(repoRoot, target.root, pkg));

const service = createGraphService({
  build: () => toJson(extract({ repoRoot, ...target })),
  outFile: graphFile,
});
service.subscribe(() => console.log(`graph changed, rewrote ${path.relative(repoRoot, graphFile)}`));

console.log('extracting the graph...');
await service.refresh();
watchFolders(packageDirs, () => void service.refresh());

// Local only: the page and the graph are for this machine.
createHttpServer(service, webDir).listen(port, '127.0.0.1', () => {
  console.log(`Stack Overview on http://localhost:${port}`);
  console.log(`watching ${packageDirs.map((dir) => path.relative(repoRoot, dir)).join(', ')}`);
});
