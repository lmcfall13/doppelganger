import { integrationTest } from './spec';

integrationTest({
  id: 'T001',
  name: 'The server answers',
  steps: [{ request: { method: 'GET', path: '/health' }, expect: { status: 200, body: { ok: true } } }],
});
