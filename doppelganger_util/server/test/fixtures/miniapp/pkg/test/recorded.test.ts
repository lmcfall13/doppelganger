// Run by miniApp.test.ts. Records one step the way the mini-app's test helper does.
import { expect, it } from 'vitest';
import { go } from '../src/lib';

type Record = <T>(run: () => Promise<T>) => Promise<{ value: T; ran: unknown[] }>;

it('T105 records what ran', async ({ task }) => {
  const record = (globalThis as { __doppelgangerRecordStep?: Record }).__doppelgangerRecordStep;
  const step = record ? await record(async () => go()) : { value: go(), ran: undefined };
  (task.meta as { actual?: unknown }).actual = [{ status: 200, body: step.value, ran: step.ran }];
  expect(step.value).toBe(42);
});
