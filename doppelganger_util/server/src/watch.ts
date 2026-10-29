import { existsSync, watch } from 'node:fs';

const RELEVANT = /\.(ts|tsx|js|jsx)$|(^|[\\/])(package|tsconfig)\.json$/;

// Calls onChange once a burst of source changes under any of the folders has
// settled. node_modules and non-source files (such as todo.sqlite) are ignored.
export function watchFolders(folders: string[], onChange: () => void, delayMs = 200): () => void {
  let timer: NodeJS.Timeout | undefined;
  const watchers = folders.filter((folder) => existsSync(folder)).map((folder) =>
    watch(folder, { recursive: true }, (_event, name) => {
      if (name && (/node_modules/.test(name) || !RELEVANT.test(name))) return;
      clearTimeout(timer);
      timer = setTimeout(onChange, delayMs);
    }),
  );
  return () => {
    clearTimeout(timer);
    for (const watcher of watchers) watcher.close();
  };
}
