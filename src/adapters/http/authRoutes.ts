import { Router } from 'express';
import type { StartLogin } from '../../application/commands/StartLogin.js';
import type { VerifyLoginCode } from '../../application/commands/VerifyLoginCode.js';
import type { ListLoginAttempts } from '../../application/queries/ListLoginAttempts.js';
import { listLoginAttemptsQuerySchema, loginSchema, verifyLoginCodeSchema } from './schemas.js';

export function createAuthRoutes(useCases: {
  startLogin: StartLogin;
  verifyLoginCode: VerifyLoginCode;
  listLoginAttempts: ListLoginAttempts;
}): Router {
  const router = Router();

  router.post('/login', async (req, res) => {
    const input = loginSchema.parse(req.body);
    res.json(await useCases.startLogin.execute(input));
  });

  router.post('/2fa/verify', async (req, res) => {
    const input = verifyLoginCodeSchema.parse(req.body);
    res.json(await useCases.verifyLoginCode.execute(input));
  });

  router.get('/attempts', async (req, res) => {
    const input = listLoginAttemptsQuerySchema.parse(req.query);
    res.json(await useCases.listLoginAttempts.execute(input));
  });

  return router;
}
