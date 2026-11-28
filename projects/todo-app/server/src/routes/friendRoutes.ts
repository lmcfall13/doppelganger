import { Router } from 'express';
import type { AddFriendInput } from '@todo/shared';
import { requireAuth } from '../middleware/requireAuth';
import { addFriend, listFriendProgress } from '../services/friendService';
import type { Store } from '../store/store';

export function friendRoutes(store: Store): Router {
  const router = Router();
  router.use(requireAuth(store));

  router.get('/', (_req, res) => {
    res.json(listFriendProgress(store, res.locals.userId));
  });

  router.post('/', (req, res) => {
    const { userId } = (req.body ?? {}) as Partial<AddFriendInput>;
    if (typeof userId !== 'string' || userId === '') {
      res.status(400).json({ error: 'userId is required' });
      return;
    }
    const result = addFriend(store, res.locals.userId, userId);
    if (!result.ok) {
      if (result.error === 'self') res.status(400).json({ error: "You can't add yourself as a friend" });
      else res.status(404).json({ error: 'No one has that profile' });
      return;
    }
    res.json(result.friend);
  });

  return router;
}
