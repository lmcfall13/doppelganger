import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createSqliteStore } from '../src/store/sqliteStore';
import { loginAs } from './helpers';

// Two apps on the same database file stand in for a server restart.
describe('sqlite store', () => {
  it('T004 keeps users and todos across a restart', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'todo-')), 'todo.sqlite');

    const before = createApp(createSqliteStore(file));
    const { auth } = await loginAs(before, 'luke');
    const created = await request(before).post('/todos').set('Authorization', auth).send({ title: 'Survive a restart' });
    await request(before).patch(`/todos/${created.body.id}`).set('Authorization', auth).send({ done: true });

    const after = createApp(createSqliteStore(file));
    expect((await loginAs(after, 'luke')).auth).toBe(auth);
    const listed = await request(after).get('/todos').set('Authorization', auth);
    expect(listed.body).toEqual([{ ...created.body, done: true }]);
  });
});
