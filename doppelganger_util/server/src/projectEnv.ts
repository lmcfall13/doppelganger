import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Need } from '@doppelganger/adapters';
import { OWN_DIR } from './importProject';

// The keys an imported app needs (a database address, a login secret), given by the person. An adapter says which it needs, by
// name, in its Run adapter; the person gives the values; they are kept in one file on this machine, inside the project's own
// folder (which is out of git), readable only by the person, and passed to the app when it starts, and to nothing else.
// A value is never sent back to the page.

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
const MAX_VALUE = 4000;

export const envFile = (projectDir: string) => path.join(projectDir, OWN_DIR, 'env');

export class EnvError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The file's `NAME=value` lines. Blank lines and `#` comments are skipped, and so is anything that is not a name. */
export function readEnv(projectDir: string): Record<string, string> {
  if (!existsSync(envFile(projectDir))) return {};
  const found: Record<string, string> = {};
  for (const line of readFileSync(envFile(projectDir), 'utf8').split('\n')) {
    const text = line.trim();
    if (text === '' || text.startsWith('#')) continue;
    const at = text.indexOf('=');
    if (at < 1) continue;
    const name = text.slice(0, at).trim();
    if (!NAME.test(name)) continue;
    let value = text.slice(at + 1).trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) value = value.slice(1, -1);
    found[name] = value;
  }
  return found;
}

/** Saves one value, keeping the others. The file is readable only by the person who owns it. */
export function setEnv(projectDir: string, name: unknown, value: unknown): void {
  if (typeof name !== 'string' || !NAME.test(name)) throw new EnvError(400, 'That is not a name an environment variable can have');
  if (typeof value !== 'string' || value === '' || value.length > MAX_VALUE) throw new EnvError(400, `Give the value, up to ${MAX_VALUE} characters`);
  if (/[\r\n\0]/.test(value)) throw new EnvError(400, 'A value is one line');
  const env = { ...readEnv(projectDir), [name]: value };
  mkdirSync(path.dirname(envFile(projectDir)), { recursive: true });
  writeFileSync(envFile(projectDir), `# Keys for this app, given on this machine. Kept out of git with the rest of the project.\n${Object.entries(env).map(([key, text]) => `${key}=${text}`).join('\n')}\n`, { mode: 0o600 });
  chmodSync(envFile(projectDir), 0o600);
}

export interface KeyStatus {
  name: string;
  why: string;
  /** The app starts and works without it. */
  fallback: boolean;
  /** The person has given it. Its value is not here, and never is. */
  set: boolean;
}

export function keyStatus(projectDir: string, needs: Need[]): KeyStatus[] {
  const have = readEnv(projectDir);
  return needs.map((need) => ({ name: need.name, why: need.why, fallback: need.fallback === true, set: (have[need.name] ?? '') !== '' }));
}

/** What to pass to the app: the values the person gave, for the names its Run adapter says it needs, and no others. */
export function neededEnv(projectDir: string, needs: Need[]): Record<string, string> {
  const have = readEnv(projectDir);
  const wanted = new Set(needs.map((need) => need.name));
  return Object.fromEntries(Object.entries(have).filter(([name, value]) => wanted.has(name) && value !== ''));
}
