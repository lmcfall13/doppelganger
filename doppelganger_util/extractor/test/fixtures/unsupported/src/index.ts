// Code the extractor must report as unresolved or unreached, never guess.
import express from 'express';
import { memoryStore, type Store } from './store';

const app = express();
const method = 'get' as string;
const base = '/dyn';

export function count(store: Store): number {
  return store.size();
}

app.get('/count', (_req, res) => {
  res.json(count(memoryStore()));
});

// A computed path: no full path can be given.
app.get(base + '/x', (_req, res) => {
  res.end();
});

// A computed method: the call cannot be resolved, so showUsers looks unreached.
// @ts-expect-error string index on the app
app[method]('/users', showUsers);

function showUsers(_req: express.Request, res: express.Response) {
  res.end();
}

// Handed to other code as a value.
setTimeout(neverCalled, 0);

function neverCalled() {
  return 1;
}

function dead() {
  return 2;
}

app.listen(0);
