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
