import { symlinkSync } from 'node:fs';

/**
 * Makes `link` lead to the folder `target`. On Windows this is a junction, which needs no
 * special rights (a symbolic link does); everywhere else it is a symbolic link.
 */
export function linkFolder(target: string, link: string): void {
  symlinkSync(target, link, 'junction');
}

/** A link to a file needs special rights on Windows, so tests of one are skipped there. */
export const noFileLinks = process.platform === 'win32';
