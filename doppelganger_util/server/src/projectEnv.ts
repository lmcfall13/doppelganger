import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Need } from '@doppelganger/adapters';
import { OWN_DIR } from './importProject';

// The keys a project needs (a database address, a login secret), given by the person.
//
// Where they are kept: one file per project in the person's own home folder
// (~/.doppelganger/keys/, or DG_KEYS_DIR), never inside the project or the repository. So they
// can't be committed, they aren't copied with the project, and they aren't in a folder that a
// file-syncing service or an agent working on the project reads.
//
// Who gets them, always by name and only the names asked for:
// - the app, when it starts: the names its Run adapter lists under `needs`;
// - an adapter that has to reach something to do its reading (a Database rows adapter and its
//   database address): the names its adapters.json entry lists under `needs`.
// A value is never sent back to the page, and the agents' file tools are refused in this folder.

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
const MAX_VALUE = 4000;

/** The folder every project's keys are kept in, outside any project. */
export const keysDir = (): string => path.resolve(process.env.DG_KEYS_DIR ?? path.join(os.homedir(), '.doppelganger', 'keys'));

/** One project's keys: named after its folder, with a short hash of where it is, so two folders of the same name never share keys. */
export function envFile(projectDir: string): string {
  const where = path.resolve(projectDir);
  const file = path.join(keysDir(), `${path.basename(where)}-${createHash('sha256').update(where.toLowerCase()).digest('hex').slice(0, 8)}.env`);
  // Keys given before they moved out of the project are moved with them, once.
  const old = path.join(projectDir, OWN_DIR, 'env');
  if (!existsSync(file) && existsSync(old)) {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    renameSync(old, file);
  }
  return file;
}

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
  mkdirSync(path.dirname(envFile(projectDir)), { recursive: true, mode: 0o700 });
  writeFileSync(envFile(projectDir), `# Keys for ${path.resolve(projectDir)}, given on this machine. Kept outside the project and the repository.\n${Object.entries(env).map(([key, text]) => `${key}=${text}`).join('\n')}\n`, { mode: 0o600 });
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
  return keysFor(projectDir)(needs.map((need) => need.name));
}

/** The values the person gave for these names, and no others. This is how an adapter that lists `needs` gets them. */
export function keysFor(projectDir: string): (names: string[]) => Record<string, string> {
  return (names) => {
    const have = readEnv(projectDir);
    const wanted = new Set(names);
    return Object.fromEntries(Object.entries(have).filter(([name, value]) => wanted.has(name) && value !== ''));
  };
}
