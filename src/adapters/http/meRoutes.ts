import { Router } from 'express';
import type { GetMe } from '../../application/queries/GetMe.js';
import { UnauthenticatedError } from './errorHandler.js';

export function createMeRoutes(useCases: { getMe: GetMe }): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
    const me = token ? await useCases.getMe.execute(token) : undefined;
    if (!me) {
      throw new UnauthenticatedError();
    }
    res.json(me);
  });

  return router;
}
