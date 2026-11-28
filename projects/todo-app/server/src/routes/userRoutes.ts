import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth';
import { getUserProfile } from '../services/friendService';
import type { Store } from '../store/store';

export function userRoutes(store: Store): Router {
  const router = Router();
  router.use(requireAuth(store));

  router.get('/:id/profile', (req, res) => {
    const profile = getUserProfile(store, res.locals.userId, req.params.id);
    if (!profile) {
      res.status(404).json({ error: 'No one has that profile' });
      return;
    }
    res.json(profile);
  });

  return router;
}
