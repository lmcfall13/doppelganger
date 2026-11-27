import { readFileSync } from 'node:fs';
import path from 'node:path';

export const manifestPath = (projectDir: string) => path.join(projectDir, '.doppelganger', 'adapters.json');

export function entryFromManifest(projectDir: string, type: string): Record<string, unknown> | undefined {
  const manifest = JSON.parse(readFileSync(manifestPath(projectDir), 'utf8')) as { adapters: Record<string, unknown>[] };
  return manifest.adapters.find((item) => item.type === type);
}
