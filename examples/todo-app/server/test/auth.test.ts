import { expect } from 'vitest';
import { integrationTest } from './spec';

integrationTest({
  id: 'T001',
  name: 'Login is safe from SQL injection',
  given: { users: ['alice'] },
  steps: [
    {
      request: { method: 'POST', path: '/auth/login', body: { username: "alice' OR '1'='1" } },
      expect: { status: 200, body: { user: { username: "alice' OR '1'='1" } } },
    },
    {
      request: { method: 'POST', path: '/auth/login', body: { username: "alice'; DROP TABLE users; --" } },
      expect: { status: 200, body: { user: { username: "alice'; DROP TABLE users; --" } } },
    },
    {
      request: { method: 'POST', path: '/auth/login', body: { username: 'alice' } },
      expect: { status: 200, body: { token: '{tokens.alice}' } },
    },
  ],
  // The SQL was stored as plain text: neither name got alice's account.
  check: ({ tokens, responses }) => {
    expect(responses[0].body).not.toMatchObject({ token: tokens.alice });
    expect(responses[1].body).not.toMatchObject({ token: tokens.alice });
  },
});
