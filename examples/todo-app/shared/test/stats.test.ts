import { describe, expect, it } from 'vitest';
import { computeStats } from '../src/stats';
import type { Todo } from '../src/types';

function todo(done: boolean): Todo {
  return { id: crypto.randomUUID(), ownerId: 'u1', title: 't', done, createdAt: '' };
}

describe('computeStats', () => {
  it('T008 returns zeros for an empty list', () => {
    expect(computeStats([])).toEqual({ total: 0, done: 0, open: 0, percentDone: 0 });
  });

  it('T009 counts done and open todos and rounds the percentage', () => {
    expect(computeStats([todo(true), todo(false), todo(false)])).toEqual({
      total: 3,
      done: 1,
      open: 2,
      percentDone: 33,
    });
  });
});
