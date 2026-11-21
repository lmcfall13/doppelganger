import { integrationTest } from './spec';

integrationTest({
  id: 'T002',
  name: 'Rejects a todo with an empty title',
  given: { users: ['luke'] },
  steps: [
    {
      as: 'luke',
      request: { method: 'POST', path: '/todos', body: { title: '  ' } },
      expect: { status: 400, body: { error: 'title is required' } },
    },
  ],
});

integrationTest({
  id: 'T005',
  name: 'Adding a todo is safe from SQL injection',
  given: { users: ['luke', 'leia'], todos: { luke: ['Buy milk'], leia: ['Secret plans'] } },
  steps: [
    {
      as: 'luke',
      request: { method: 'POST', path: '/todos', body: { title: "x'); DROP TABLE todos; --" } },
      expect: { status: 201, body: { title: "x'); DROP TABLE todos; --", done: false } },
    },
    {
      as: 'luke',
      request: {
        method: 'POST',
        path: '/todos',
        body: { title: "y', 1, 'now'), ('evil', '{steps.0.body.ownerId}', 'injected" },
      },
      expect: { status: 201, body: { title: "y', 1, 'now'), ('evil', '{steps.0.body.ownerId}', 'injected", done: false } },
    },
    // The SQL was stored as plain text: luke has exactly his three todos.
    {
      as: 'luke',
      request: { method: 'GET', path: '/todos' },
      expect: {
        status: 200,
        body: [
          { title: 'Buy milk' },
          { title: "x'); DROP TABLE todos; --" },
          { title: "y', 1, 'now'), ('evil', '{steps.0.body.ownerId}', 'injected" },
        ],
      },
    },
    // The todos table was not dropped: leia's todo is still there.
    {
      as: 'leia',
      request: { method: 'GET', path: '/todos' },
      expect: { status: 200, body: [{ title: 'Secret plans' }] },
    },
  ],
});

integrationTest({
  id: 'T006',
  name: 'Changing a todo is safe from SQL injection',
  given: { users: ['luke', 'leia'], todos: { luke: ['Buy milk'], leia: ['Secret plans'] } },
  steps: [
    // An id of  ' OR '1'='1  would match every todo if it were spliced into the SQL.
    {
      as: 'luke',
      request: { method: 'PATCH', path: "/todos/'%20OR%20'1'%3D'1", body: { done: true } },
      expect: { status: 404, body: { error: 'Todo not found' } },
    },
    {
      as: 'luke',
      request: { method: 'PATCH', path: "/todos/x'%3B%20DROP%20TABLE%20todos%3B%20--", body: { done: true } },
      expect: { status: 404, body: { error: 'Todo not found' } },
    },
    // Nothing changed, for either user.
    {
      as: 'luke',
      request: { method: 'GET', path: '/todos' },
      expect: { status: 200, body: [{ title: 'Buy milk', done: false }] },
    },
    {
      as: 'leia',
      request: { method: 'GET', path: '/todos' },
      expect: { status: 200, body: [{ title: 'Secret plans', done: false }] },
    },
    // The real id still works.
    {
      as: 'luke',
      request: { method: 'PATCH', path: '/todos/{steps.2.body.0.id}', body: { done: true } },
      expect: { status: 200, body: { title: 'Buy milk', done: true } },
    },
  ],
});
