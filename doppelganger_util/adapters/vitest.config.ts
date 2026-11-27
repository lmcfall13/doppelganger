import { configDefaults, defineConfig } from 'vitest/config';

// Fixtures are sample code to read, not tests of this package.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, 'test/fixtures/**'] },
});
