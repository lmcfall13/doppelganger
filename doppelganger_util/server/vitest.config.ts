import { configDefaults, defineConfig } from 'vitest/config';

// Fixtures are sample code for the test runner to run, not tests of this package.
//
// Test files run one after another. Several of them watch folders (miniApp, workspace) while
// others write many files or run git (workspace, importProject); run side by side, the watcher's
// events were lost about half the time on macOS. One at a time takes about 23 seconds, not 14.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, 'test/fixtures/**'], fileParallelism: false },
});
