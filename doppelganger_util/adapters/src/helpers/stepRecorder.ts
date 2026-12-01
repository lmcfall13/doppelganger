import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Session } from 'node:inspector/promises';
import { fileURLToPath } from 'node:url';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';

// Loaded into the mini-app's test processes when Doppelganger runs its tests, with
// Node's --import, before any of the app's code. It records which functions ran during each step of a test,
// using V8's own coverage counters, so the app needs no changes. A test helper
// that finds globalThis.__doppelgangerRecordStep passes each step through it.

/** A function that ran, as written in the source: absolute file, 1-based line, and how many times. */
export interface RanFunction {
  file: string;
  line: number;
  name: string;
  count: number;
}

interface Coverage {
  result: {
    scriptId: string;
    url: string;
    functions: { functionName: string; ranges: { startOffset: number; count: number }[] }[];
  }[];
}

/** This file, which is loaded into the test process and so is among the scripts that ran. */
const SELF = fileURLToPath(import.meta.url);

const session = new Session();
session.connect();
const ready = (async () => {
  await session.post('Profiler.enable');
  await session.post('Debugger.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
})();

const scripts = new Map<string, { code: string; map: TraceMap | null; file: string }>();

async function scriptOf(scriptId: string, url: string) {
  let script = scripts.get(scriptId);
  if (!script) {
    const { scriptSource } = (await session.post('Debugger.getScriptSource', { scriptId })) as { scriptSource: string };
    // Vitest wraps each module, so the map's comment isn't necessarily the last line.
    const inline = [...scriptSource.matchAll(/\/\/# sourceMappingURL=data:application\/json;(?:charset=utf-8;)?base64,([A-Za-z0-9+/=]+)/g)].at(-1);
    let file = fileURLToPath(url);
    try {
      file = realpathSync.native(file);
    } catch {
      // Keep the path as given.
    }
    script = { code: scriptSource, map: inline ? new TraceMap(JSON.parse(Buffer.from(inline[1], 'base64').toString())) : null, file };
    scripts.set(scriptId, script);
  }
  return script;
}

/**
 * Test code is not the app: a test helper's functions run during every step, but they are
 * not what is being tested. Judged by the path from the folder the tests run in, so a project
 * that itself sits in a folder called `test` is not mistaken for tests.
 */
function isTestCode(file: string): boolean {
  // The recorder's own functions run during every step too.
  if (file === SELF) return true;
  const relative = path.relative(process.cwd(), file).split(path.sep).join('/');
  return /(^|\/)(__tests__|__mocks__|tests?)\//.test(relative) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(relative) || relative.includes('/.doppelganger/') || relative.startsWith('.doppelganger/');
}

/** Runs one step and reports the app's functions that ran during it. */
export async function recordStep<T>(run: () => Promise<T>): Promise<{ value: T; ran: RanFunction[] }> {
  await ready;
  await session.post('Profiler.takePreciseCoverage'); // resets the counters
  const value = await run();
  const coverage = (await session.post('Profiler.takePreciseCoverage')) as Coverage;

  const ran: RanFunction[] = [];
  for (const entry of coverage.result) {
    if (!entry.url.startsWith('file:') || entry.url.includes('/node_modules/') || isTestCode(fileURLToPath(entry.url))) continue;
    const counted = entry.functions.filter((fn) => fn.ranges[0] && fn.ranges[0].count > 0);
    if (counted.length === 0) continue;
    const script = await scriptOf(entry.scriptId, entry.url);
    for (const fn of counted) {
      const { startOffset, count } = fn.ranges[0];
      const before = script.code.slice(0, startOffset);
      const line = before.split('\n').length;
      const column = startOffset - before.lastIndexOf('\n') - 1;
      const original = script.map ? originalPositionFor(script.map, { line, column }) : null;
      if (script.map && !original?.line) continue; // code the transform added
      ran.push({ file: script.file, line: original?.line ?? line, name: fn.functionName, count });
    }
  }
  return { value, ran };
}

(globalThis as { __doppelgangerRecordStep?: typeof recordStep }).__doppelgangerRecordStep = recordStep;
