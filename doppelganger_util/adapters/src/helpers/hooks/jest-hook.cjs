// Loaded into Jest with `setupFilesAfterEnv`, so it runs before the test file loads any of the app's code.
const fs = require('fs');
const path = require('path');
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
