import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshApp, loginAs } from './helpers';

// Verifies the ACCESS RULE in src/services/todoService.ts:
// a user can only read or change their own todos.
describe('access rule: users only see and change their own todos', () => {
  let app: ReturnType<typeof freshApp>;
  let alice: string;
  let bob: string;
  let aliceTodoId: string;

  beforeEach(async () => {
    app = freshApp();
    alice = (await loginAs(app, 'alice')).auth;
    bob = (await loginAs(app, 'bob')).auth;
    const res = await request(app).post('/todos').set('Authorization', alice).send({ title: 'alice only' });
    aliceTodoId = res.body.id;
  });

  it("T001 does not list another user's todos", async () => {
    const res = await request(app).get('/todos').set('Authorization', bob);
    expect(res.body).toEqual([]);
  });

  it("T002 cannot toggle another user's todo", async () => {
    const res = await request(app).patch(`/todos/${aliceTodoId}`).set('Authorization', bob).send({ done: true });
    expect(res.status).toBe(404);
  });

  it("T003 cannot delete another user's todo", async () => {
    const res = await request(app).delete(`/todos/${aliceTodoId}`).set('Authorization', bob);
    expect(res.status).toBe(404);
    expect((await request(app).get('/todos').set('Authorization', alice)).body).toHaveLength(1);
  });
});
