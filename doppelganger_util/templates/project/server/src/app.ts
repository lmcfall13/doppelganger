import cors from 'cors';
import express from 'express';
import { healthRoutes } from './routes/healthRoutes';

// The app is built by a function so tests can start each case with a fresh one.
export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.use('/health', healthRoutes());

  return app;
}
