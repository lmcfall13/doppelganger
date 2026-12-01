import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkAdaptation } from './adaptation';
import { isApproved } from './adaptationPlan';
import { readRun } from './adaptationResults';
import { OWN_DIR, readImportRecord } from './importProject';

// The agent says when it is done, and what it did, so the page can tell the person
// (vault/Specs/Import Spec.md). The server only lets it say so when the work holds up: the plan was approved, every
// change is logged and none is outside adapters and tests, and for a project with tests the tests have been run again.

export interface Finished {
  at: string;
  summary: string;
}

export class FinishError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const file = (projectDir: string) => path.join(projectDir, OWN_DIR, 'finished.json');

export function readFinished(projectDir: string): Finished | null {
  if (!existsSync(file(projectDir))) return null;
  try {
    return JSON.parse(readFileSync(file(projectDir), 'utf8')) as Finished;
  } catch {
    return null;
  }
}

/** True from the moment a project is imported until its adaptation is finished. The import's write limits hold only then. */
export function importRunning(projectDir: string): boolean {
  return readImportRecord(projectDir) !== null && readFinished(projectDir) === null;
}

/** What stops the adaptation being finished, in words, or null. `testCount` is how many tests the project has (null if not known). */
export function whyNotFinished(projectDir: string, testCount: number | null): string | null {
  if (!isApproved(projectDir)) return 'The plan has not been approved yet';
  const check = checkAdaptation(projectDir);
  if (check.outsideTests.length) return `Files of the app itself changed, and only adapters and test files may: ${check.outsideTests.slice(0, 3).join(', ')}`;
  if (check.unlogged.length) return `Changed files that are not in the log (use log_change): ${check.unlogged.slice(0, 3).join(', ')}`;
  if (check.loggedButUnchanged.length) return `Logged files that did not change: ${check.loggedButUnchanged.slice(0, 3).join(', ')}`;
  if (testCount !== null && testCount > 0 && !readRun(projectDir, 'after')) return 'The project has tests, and they have not been run again after your changes: use check_tests with "after"';
  return null;
}

export function finish(projectDir: string, summary: unknown, testCount: number | null, now: () => Date = () => new Date()): Finished {
  if (typeof summary !== 'string' || summary.trim() === '' || summary.length > 4000) throw new FinishError(400, 'Say what you did, in a few plain sentences (up to 4000 characters)');
  const why = whyNotFinished(projectDir, testCount);
  if (why) throw new FinishError(409, why);
  const done: Finished = { at: now().toISOString(), summary: summary.trim() };
  mkdirSync(path.dirname(file(projectDir)), { recursive: true });
  writeFileSync(file(projectDir), JSON.stringify(done, null, 2) + '\n');
  return done;
}
