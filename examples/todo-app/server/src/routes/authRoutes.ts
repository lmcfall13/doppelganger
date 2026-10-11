import { Router } from 'express';
import type { LoginRequest } from '@todo/shared';
import { login } from '../services/authService';
import type { Store } from '../store/memoryStore';

export function authRoutes(store: Store): Router {
  const router = Router();

  router.post('/login', (req, res) => {
    const { username } = (req.body ?? {}) as Partial<LoginRequest>;
    if (typeof username !== 'string' || username.trim() === '') {
      res.status(400).json({ error: 'username is required' });
      return;
    }
    res.json(login(store, username.trim()));
  });

  return router;
}
