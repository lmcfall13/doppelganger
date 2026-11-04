import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { freshApp, loginAs } from './helpers';

describe('todo routes', () => {
  it('T002 rejects a todo with an empty title', async () => {
    const app = freshApp();
    const { auth } = await loginAs(app, 'luke');
    const res = await request(app).post('/todos').set('Authorization', auth).send({ title: '  ' });
    expect(res.status).toBe(400);
  });
});
