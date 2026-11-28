import cors from 'cors';
import express from 'express';
import { authRoutes } from './routes/authRoutes';
import { friendRoutes } from './routes/friendRoutes';
import { meRoutes } from './routes/meRoutes';
import { todoRoutes } from './routes/todoRoutes';
import { userRoutes } from './routes/userRoutes';
import type { Store } from './store/store';

// The app is built from a store so tests can start each case with an empty one.
export function createApp(store: Store) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.use('/auth', authRoutes(store));
  app.use('/todos', todoRoutes(store));
  app.use('/friends', friendRoutes(store));
  app.use('/users', userRoutes(store));
  app.use('/me', meRoutes(store));

  return app;
}
