import { describe, expect, it } from 'vitest';
import type { AdapterResult } from '@doppelganger/adapters';
import { rowsReader } from '../src/workspace';

const tables = [
  { name: 'users', columns: [{ name: 'id' }, { name: 'email' }] },
  { name: 'trips', columns: [{ name: 'id' }] },
];

describe('reading a project database through its adapters', () => {
  it("shows each table's rows, and says why for a table that could not be read", async () => {
    const asked: string[] = [];
    const read = rowsReader();
    const dump = await read(tables, async (table): Promise<AdapterResult> => {
      asked.push(table);
      if (table === 'users') return { status: 'ok', type: 'database-rows', output: { columns: ['id', 'email'], rows: [[1, 'a@b.c']], total: 1 }, ranAt: 0, ms: 1 } as AdapterResult;
      return { status: 'failed', type: 'database-rows', message: 'MONGO_URI is not defined' };
    });
    expect(dump.missing).toBe(false);
    expect(dump.tables[0]).toMatchObject({ name: 'users', rows: [[1, 'a@b.c']], truncated: false });
    expect(dump.tables[0].why).toBeUndefined();
    expect(dump.tables[1]).toMatchObject({ name: 'trips', columns: ['id'], rows: [], why: 'MONGO_URI is not defined' });

    // Asked again at once, it answers from memory.
    await read(tables, async () => {
      throw new Error('should not ask again');
    });
    expect(asked).toEqual(['users', 'trips']);
  });

  it('marks a table as cut short when the adapter has more rows than it returned', async () => {
    const dump = await rowsReader()([tables[0]], async () => ({ status: 'ok', type: 'database-rows', output: { columns: ['id'], rows: [[1]], total: 500 }, ranAt: 0, ms: 1 }) as AdapterResult);
    expect(dump.tables[0].truncated).toBe(true);
  });
});
