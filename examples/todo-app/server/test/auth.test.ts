import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { freshApp, loginAs } from './helpers';

describe('login', () => {
  // Usernames reach SQL as bound parameters, so SQL typed into one is only text.
  it("T001 treats SQL in a username as plain text, so it can't log in as someone else", async () => {
    const app = freshApp();
    const alice = await loginAs(app, 'alice');

    for (const username of ["alice' OR '1'='1", "alice'; DROP TABLE users; --"]) {
      const res = await request(app).post('/auth/login').send({ username });
      expect(res.status).toBe(200);
      expect(res.body.user.username).toBe(username);
      expect(res.body.token).not.toBe(alice.token);
    }

    // The users table is still there, and alice is still alice.
    expect((await loginAs(app, 'alice')).token).toBe(alice.token);
  });
});
