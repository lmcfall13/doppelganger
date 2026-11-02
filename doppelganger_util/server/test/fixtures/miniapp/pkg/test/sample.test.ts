// Run by miniApp.test.ts through the real test command. T102 fails on purpose.
import { expect, it } from 'vitest';

it('T101 passes', () => {
  expect(1 + 1).toBe(2);
});

it('T102 fails', () => {
  expect(1 + 1).toBe(3);
});

it('T103 passes too', () => {
  expect(2 + 2).toBe(4);
});
