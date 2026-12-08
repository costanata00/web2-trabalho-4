import 'dotenv/config';
import express from 'express';
import { createClient } from 'redis';
import { z } from 'zod';
import type { EmailSender } from './application/ports/EmailSender.js';
import { RegisterUser } from './application/commands/RegisterUser.js';
import { VerifyUser } from './application/commands/VerifyUser.js';
import { StartLogin } from './application/commands/StartLogin.js';
import { VerifyLoginCode } from './application/commands/VerifyLoginCode.js';
import { ListUsers } from './application/queries/ListUsers.js';
import { GetMe } from './application/queries/GetMe.js';
import { ListLoginAttempts } from './application/queries/ListLoginAttempts.js';
import { InMemoryDatabase } from './adapters/memory/InMemoryDatabase.js';
import { InMemoryUserRepository } from './adapters/memory/InMemoryUserRepository.js';
import { InMemoryUserQueries } from './adapters/memory/InMemoryUserQueries.js';
import { InMemoryLoginAttemptRepository } from './adapters/memory/InMemoryLoginAttemptRepository.js';
import { InMemoryLoginAttemptQueries } from './adapters/memory/InMemoryLoginAttemptQueries.js';
import { SystemClock } from './adapters/clock/SystemClock.js';
import { RandomCodeGenerator } from './adapters/code/RandomCodeGenerator.js';
import { RandomTokenGenerator } from './adapters/code/RandomTokenGenerator.js';
import { RedisChallengeStore } from './adapters/redis/RedisChallengeStore.js';
import { RedisSessionStore } from './adapters/redis/RedisSessionStore.js';
import { BcryptPasswordHasher } from './adapters/password/BcryptPasswordHasher.js';
import { ConsoleEmailSender } from './adapters/email/ConsoleEmailSender.js';
import { NodemailerEmailSender } from './adapters/email/NodemailerEmailSender.js';
import { createUserRoutes } from './adapters/http/userRoutes.js';
import { createAuthRoutes } from './adapters/http/authRoutes.js';
import { createMeRoutes } from './adapters/http/meRoutes.js';
import { errorHandler } from './adapters/http/errorHandler.js';
import { loadConfig, type AppConfig } from './config.js';

/**
 * HEXAGONAL: COMPOSITION ROOT. É o único arquivo que:
 *   1. lê `process.env` (validado pelo Zod em `config.ts`);
 *   2. conhece os adaptadores concretos;
 *   3. conecta adaptadores -> portas -> casos de uso -> HTTP.
 *
 * A escolha da estratégia de e-mail acontece em `createEmailSender()`:
 * trocar `EMAIL_STRATEGY` no `.env` muda o comportamento da aplicação
 * sem alterar uma linha do domínio nem dos casos de uso.
 */

// Mensagens de validação do Zod em português (vale para toda a aplicação).
z.config(z.locales.pt());

const config = loadConfig(process.env);

function createEmailSender(email: AppConfig['email']): EmailSender {
  if (email.strategy === 'nodemailer') {
    return new NodemailerEmailSender(email.smtp);
  }
  return new ConsoleEmailSender();
}

let conectou = false;
const redis = createClient({
  url: config.redisUrl,
  disableOfflineQueue: true,
  socket: {
    reconnectStrategy: (tentativas, erro) => {
      if (!conectou) return erro;
      return Math.min(tentativas * 100, 2000);
    },
  },
});
redis.on('error', (err: Error & { code?: string }) => {
  if (conectou) console.error('Erro no Redis:', err.message || err.code);
});

try {
  await redis.connect();
  conectou = true;
} catch {
  console.error(`Não foi possível conectar ao Redis em ${config.redisUrl}. Rode \`docker compose up -d\`.`);
  process.exit(1);
}

// --- adaptadores secundários ---
// CQRS: escrita e leitura têm portas e adaptadores próprios, mas
// compartilham o mesmo armazenamento.
const db = new InMemoryDatabase();
const userRepository = new InMemoryUserRepository(db);
const userQueries = new InMemoryUserQueries(db);
const emailSender = createEmailSender(config.email);
const codeGenerator = new RandomCodeGenerator();
const passwordHasher = new BcryptPasswordHasher();
const tokenGenerator = new RandomTokenGenerator();
const challengeStore = new RedisChallengeStore(redis);
const sessionStore = new RedisSessionStore(redis);
const loginAttemptRepository = new InMemoryLoginAttemptRepository(db, new SystemClock());
const loginAttemptQueries = new InMemoryLoginAttemptQueries(db);

// --- commands (escrita) e queries (leitura): recebem só interfaces ---
const registerUser = new RegisterUser(userRepository, emailSender, codeGenerator, passwordHasher);
const verifyUser = new VerifyUser(userRepository);
const startLogin = new StartLogin(
  userRepository,
  passwordHasher,
  codeGenerator,
  tokenGenerator,
  challengeStore,
  emailSender,
  loginAttemptRepository,
  config.twoFactorTtlSeconds,
);
const verifyLoginCode = new VerifyLoginCode(
  challengeStore,
  sessionStore,
  tokenGenerator,
  loginAttemptRepository,
  config.maxCodeAttempts,
  config.sessionTtlSeconds,
);
const listUsers = new ListUsers(userQueries);
const getMe = new GetMe(sessionStore, userQueries);
const listLoginAttempts = new ListLoginAttempts(loginAttemptQueries);

// --- adaptador primário HTTP ---
const app = express();
app.use(express.json());
app.use('/users', createUserRoutes({ registerUser, verifyUser, listUsers }));
app.use('/auth', createAuthRoutes({ startLogin, verifyLoginCode, listLoginAttempts }));
app.use('/me', createMeRoutes({ getMe }));
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`Cadastro rodando em http://localhost:${config.port} (e-mail: ${emailSender.constructor.name})`);
});
