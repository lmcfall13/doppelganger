import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { contractName, isAdapterType, type AdapterType } from './contracts';

// A project's adapters are listed in projects/<slug>/.doppelganger/adapters.json, one entry per
// type (vault/Specs/Adapters.md, "Where adapter code lives"). Doppelgänger reads this file to find them.

export interface ManifestEntry {
  type: AdapterType;
  /** A file under .doppelganger/, such as `adapters/routes.mjs`. */
  entry?: string;
  /** Handed to the adapter, as JSON in DG_ADAPTER_SETTINGS. */
  settings?: Record<string, unknown>;
  /** Keys the adapter needs to do its reading, by name (such as `DATABASE_URL`). It is given the values the person supplied for these, and no others. */
  needs?: string[];
  /** Time allowed for one run of this adapter, in milliseconds, when the usual two minutes is not enough (running every test of a large project, say). */
  timeoutMs?: number;
  /** Globs, relative to the project, of the files it reads. When they change, it is run again. */
  reads?: string[];
  /** The contract and version it was written for, such as `routes@1`. */
  contract: string;
  /** `exact` adapters are run. `unavailable` ones never are, and say why. */
  status: 'exact' | 'unavailable';
  reason?: string;
}

export interface Manifest {
  adapters: ManifestEntry[];
}

export const OWN_DIR = '.doppelganger';
export const manifestPath = (projectDir: string) => path.join(projectDir, OWN_DIR, 'adapters.json');

export type ManifestRead = { ok: true; manifest: Manifest } | { ok: false; missing: boolean; problems: string[] };

const KEY_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;

/** True when `relative` stays inside `base` once resolved. */
export function isInside(base: string, relative: string): boolean {
  if (path.isAbsolute(relative)) return false;
  const resolved = path.resolve(base, relative);
  return resolved === base || resolved.startsWith(base + path.sep);
}

export function readManifest(projectDir: string): ManifestRead {
  const file = manifestPath(projectDir);
  if (!existsSync(file)) return { ok: false, missing: true, problems: [`there is no ${OWN_DIR}/adapters.json`] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return { ok: false, missing: false, problems: [`${OWN_DIR}/adapters.json is not valid JSON: ${error instanceof Error ? error.message : error}`] };
  }
  const problems: string[] = [];
  const list = (parsed as { adapters?: unknown } | null)?.adapters;
  if (!Array.isArray(list)) return { ok: false, missing: false, problems: ['adapters.json must be { "adapters": [ … ] }'] };

  const seen = new Set<string>();
  const adapters: ManifestEntry[] = [];
  list.forEach((raw: unknown, index) => {
    const at = `adapters[${index}]`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return void problems.push(`${at}: must be an object`);
    const item = raw as Record<string, unknown>;
    if (!isAdapterType(item.type)) return void problems.push(`${at}.type: "${String(item.type)}" is not an adapter type`);
    const type = item.type;
    if (seen.has(type)) problems.push(`${at}: ${type} is listed twice`);
    seen.add(type);
    if (item.contract !== contractName(type)) problems.push(`${at}.contract: ${type} needs "${contractName(type)}", found ${JSON.stringify(item.contract ?? null)}`);
    if (item.status !== 'exact' && item.status !== 'unavailable') problems.push(`${at}.status: must be "exact" or "unavailable"`);
    if (item.status === 'unavailable') {
      if (typeof item.reason !== 'string' || item.reason.trim() === '') problems.push(`${at}.reason: an unavailable adapter must say why`);
    } else if (typeof item.entry !== 'string') {
      problems.push(`${at}.entry: an exact adapter needs an entry`);
    } else if (!isInside(path.join(projectDir, OWN_DIR), item.entry)) {
      problems.push(`${at}.entry: "${item.entry}" must be a file inside ${OWN_DIR}/`);
    }
    if (item.needs !== undefined && !(Array.isArray(item.needs) && item.needs.every((name) => typeof name === 'string' && KEY_NAME.test(name)))) {
      problems.push(`${at}.needs: must be a list of key names, such as ["DATABASE_URL"]`);
    }
    if (item.reads !== undefined) {
      const ok = Array.isArray(item.reads) && item.reads.every((glob) => typeof glob === 'string' && isInside(projectDir, glob.replace(/\*+/g, 'x')));
      if (!ok) problems.push(`${at}.reads: must be a list of globs inside the project`);
    }
    if (item.timeoutMs !== undefined && !(typeof item.timeoutMs === 'number' && item.timeoutMs >= 1000 && item.timeoutMs <= 3_600_000)) {
      problems.push(`${at}.timeoutMs: must be between 1000 and 3600000 (one second to one hour)`);
    }
    if (item.settings !== undefined && (typeof item.settings !== 'object' || item.settings === null || Array.isArray(item.settings))) {
      problems.push(`${at}.settings: must be an object`);
    }
    adapters.push(item as unknown as ManifestEntry);
  });
  return problems.length ? { ok: false, missing: false, problems } : { ok: true, manifest: { adapters } };
}

/**
 * The adapter file an entry names, if it really is a file inside .doppelganger/. A link that
 * leads outside it is refused, so an adapter can only be code the project keeps there.
 */
export function resolveEntry(projectDir: string, entry: string): { ok: true; file: string } | { ok: false; why: string } {
  const base = path.join(projectDir, OWN_DIR);
  if (!isInside(base, entry)) return { ok: false, why: `${entry} is outside ${OWN_DIR}/` };
  const file = path.resolve(base, entry);
  if (!existsSync(file) || !statSync(file).isFile()) return { ok: false, why: `${OWN_DIR}/${entry} does not exist` };
  const real = realpathSync.native(file);
  const realBase = realpathSync.native(base);
  if (!real.startsWith(realBase + path.sep)) return { ok: false, why: `${OWN_DIR}/${entry} leads outside ${OWN_DIR}/` };
  return { ok: true, file: real };
}
