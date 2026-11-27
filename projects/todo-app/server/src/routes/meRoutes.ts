import { Router } from 'express';
import type { UpdateMyProfileInput } from '@todo/shared';
import { requireAuth } from '../middleware/requireAuth';
import { getMyProfile, renameMe } from '../services/profileService';
import type { Store } from '../store/store';

export function meRoutes(store: Store): Router {
  const router = Router();
  router.use(requireAuth(store));

  router.get('/profile', (_req, res) => {
    const profile = getMyProfile(store, res.locals.userId);
    if (!profile) {
      res.status(401).json({ error: 'Not logged in' });
      return;
    }
    res.json(profile);
  });

  router.patch('/profile', (req, res) => {
    const { username } = (req.body ?? {}) as Partial<UpdateMyProfileInput>;
    if (typeof username !== 'string') {
      res.status(400).json({ error: 'username is required' });
      return;
    }
    const result = renameMe(store, res.locals.userId, username);
    if (!result.ok) {
      res.status(result.error === 'taken' ? 409 : 400).json({ error: result.message });
      return;
    }
    res.json(result.profile);
  });

  return router;
}
