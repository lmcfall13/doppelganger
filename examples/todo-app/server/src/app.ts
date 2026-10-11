import cors from 'cors';
import express from 'express';
import { authRoutes } from './routes/authRoutes';
import { todoRoutes } from './routes/todoRoutes';
import type { Store } from './store/memoryStore';

// The app is built from a store so tests can start each case with an empty one.
export function createApp(store: Store) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.use('/auth', authRoutes(store));
  app.use('/todos', todoRoutes(store));

  return app;
}
