import { configDefaults, defineConfig } from 'vitest/config';

// Fixtures are sample code for the test runner to run, not tests of this package.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, 'test/fixtures/**'] },
});
