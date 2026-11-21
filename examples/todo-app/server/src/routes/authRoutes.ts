import { Router } from 'express';
import type { LoginRequest } from '@todo/shared';
import { login } from '../services/authService';
import type { Store } from '../store/store';

export function authRoutes(store: Store): Router {
  const router = Router();

  router.post('/login', (req, res) => {
    const { username, password } = (req.body ?? {}) as Partial<LoginRequest>;
    if (typeof username !== 'string' || username.trim() === '') {
      res.status(400).json({ error: 'username is required' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'password must be at least 8 characters' });
      return;
    }
    const result = login(store, username.trim(), password);
    if (!result) {
      // The same answer whether the username or the password is wrong.
      res.status(401).json({ error: 'Wrong username or password' });
      return;
    }
    res.json(result);
  });

  return router;
}
