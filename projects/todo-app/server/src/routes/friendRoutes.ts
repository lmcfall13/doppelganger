import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth';
import { listFriendProgress } from '../services/friendService';
import type { Store } from '../store/store';

export function friendRoutes(store: Store): Router {
  const router = Router();
  router.use(requireAuth(store));

  router.get('/', (_req, res) => {
    res.json(listFriendProgress(store, res.locals.userId));
  });

  return router;
}
