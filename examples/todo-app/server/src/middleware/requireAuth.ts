import type { RequestHandler } from 'express';
import { userIdForToken } from '../services/authService';
import type { Store } from '../store/memoryStore';

// Reads "Authorization: Bearer <token>" and puts the caller's id on res.locals.userId.
export function requireAuth(store: Store): RequestHandler {
  return (req, res, next) => {
    const token = req.header('authorization')?.replace(/^Bearer /, '');
    const userId = token ? userIdForToken(store, token) : undefined;
    if (!userId) {
      res.status(401).json({ error: 'Not logged in' });
      return;
    }
    res.locals.userId = userId;
    next();
  };
}
