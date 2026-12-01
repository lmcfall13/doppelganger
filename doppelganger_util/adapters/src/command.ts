import { existsSync } from 'node:fs';
import path from 'node:path';

// A Run adapter writes its commands as argument lists, such as ['npm', 'install'] or
// ['npx', 'expo', 'start']. They are started with no shell, so nothing in them can become
// another command. On Windows, `npm` and `npx` are .cmd files, which can only be started
// through a shell; so `node`, `npm` and `npx` are started as this Node and its own npm,
// the same on every system.

const NPM_SCRIPTS: Record<string, string> = { npm: 'npm-cli.js', npx: 'npx-cli.js' };

/** Where this Node keeps npm: beside the executable on Windows, under ../lib elsewhere. */
function npmBin(): string | null {
  const home = path.dirname(process.execPath);
  for (const dir of [path.join(home, 'node_modules', 'npm', 'bin'), path.join(home, '..', 'lib', 'node_modules', 'npm', 'bin')]) {
    if (existsSync(path.join(dir, 'npm-cli.js'))) return dir;
  }
  return null;
}

/** The argument list to start: `node`, `npm` and `npx` become this Node (and its npm); anything else is left as written. */
export function resolveCommand(argv: string[]): string[] {
  const [command, ...rest] = argv;
  if (command === 'node') return [process.execPath, ...rest];
  const script = NPM_SCRIPTS[command];
  if (script) {
    const bin = npmBin();
    if (bin) return [process.execPath, path.join(bin, script), ...rest];
  }
  return argv;
}
