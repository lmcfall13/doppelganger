import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { freshApp, loginAs } from './helpers';

describe('todo routes', () => {
  it('T005 logs in, creates, lists, toggles and deletes a todo', async () => {
    const app = freshApp();
    const { auth } = await loginAs(app, 'luke');

    const created = await request(app).post('/todos').set('Authorization', auth).send({ title: 'Draw the graph' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ title: 'Draw the graph', done: false });

    const listed = await request(app).get('/todos').set('Authorization', auth);
    expect(listed.body).toHaveLength(1);

    const toggled = await request(app)
      .patch(`/todos/${created.body.id}`)
      .set('Authorization', auth)
      .send({ done: true });
    expect(toggled.body.done).toBe(true);

    const deleted = await request(app).delete(`/todos/${created.body.id}`).set('Authorization', auth);
    expect(deleted.status).toBe(204);
    expect((await request(app).get('/todos').set('Authorization', auth)).body).toHaveLength(0);
  });

  it('T006 rejects requests without a token', async () => {
    const res = await request(freshApp()).get('/todos');
    expect(res.status).toBe(401);
  });

  it('T007 rejects a todo with an empty title', async () => {
    const app = freshApp();
    const { auth } = await loginAs(app, 'luke');
    const res = await request(app).post('/todos').set('Authorization', auth).send({ title: '  ' });
    expect(res.status).toBe(400);
  });
});
