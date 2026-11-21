import { expect } from 'vitest';
import { integrationTest } from './spec';

// Given users are created with the password 'password123' (GIVEN_PASSWORD in spec.ts).

integrationTest({
  id: 'T001',
  name: 'Login is safe from SQL injection',
  given: { users: ['alice'] },
  steps: [
    {
      request: { method: 'POST', path: '/auth/login', body: { username: "alice' OR '1'='1", password: 'password123' } },
      expect: { status: 200, body: { user: { username: "alice' OR '1'='1" } } },
    },
    {
      request: {
        method: 'POST',
        path: '/auth/login',
        body: { username: "alice'; DROP TABLE users; --", password: 'password123' },
      },
      expect: { status: 200, body: { user: { username: "alice'; DROP TABLE users; --" } } },
    },
    {
      request: { method: 'POST', path: '/auth/login', body: { username: 'alice', password: 'password123' } },
      expect: { status: 200, body: { token: '{tokens.alice}' } },
    },
  ],
  // The SQL was stored as plain text: neither name got alice's account.
  check: ({ tokens, responses }) => {
    expect(responses[0].body).not.toMatchObject({ token: tokens.alice });
    expect(responses[1].body).not.toMatchObject({ token: tokens.alice });
  },
});

integrationTest({
  id: 'T003',
  name: 'Login needs the right password',
  given: { users: ['alice'] },
  steps: [
    {
      request: { method: 'POST', path: '/auth/login', body: { username: 'alice', password: 'wrong-password' } },
      expect: { status: 401, body: { error: 'Wrong username or password' } },
    },
    {
      request: { method: 'POST', path: '/auth/login', body: { username: 'alice' } },
      expect: { status: 400, body: { error: 'password must be at least 8 characters' } },
    },
    {
      request: { method: 'POST', path: '/auth/login', body: { username: 'alice', password: 'password123' } },
      expect: { status: 200, body: { token: '{tokens.alice}' } },
    },
  ],
  // The hash never leaves the server.
  check: ({ responses }) => {
    expect(JSON.stringify(responses[2].body)).not.toContain('password');
  },
});
