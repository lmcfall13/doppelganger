// Loaded into Vitest with `setupFiles`, so it runs before the test file loads any of the app's code.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { createRecorder } = require('./core.cjs');

const appRoot = realpath(process.env.DG_APP_ROOT);
const recorder = createRecorder({ appRoot, out: process.env.DG_OUT, traceMapping: process.env.DG_TRACE_MAPPING });
const started = recorder.start();

beforeEach(async () => {
  await started;
  await recorder.reset();
});
afterEach(async () => {
  const state = expect.getState();
  await recorder.flush(path.relative(appRoot, realpath(state.testPath)).split(path.sep).join('/'), state.currentTestName);
});

function realpath(file) {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return file;
  }
}
