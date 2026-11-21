import type { Health } from '@__SLUG__/shared';
import { Router } from 'express';

export function healthRoutes(): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const health: Health = { ok: true };
    res.json(health);
  });

  return router;
}
