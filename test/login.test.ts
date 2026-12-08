import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RegisterUser } from '../src/application/commands/RegisterUser.js';
import { StartLogin } from '../src/application/commands/StartLogin.js';
import { VerifyLoginCode } from '../src/application/commands/VerifyLoginCode.js';
import { VerifyUser } from '../src/application/commands/VerifyUser.js';
import type { Clock } from '../src/application/ports/Clock.js';
import type { EmailSender } from '../src/application/ports/EmailSender.js';
import type { PasswordHasher } from '../src/application/ports/PasswordHasher.js';
import { GetMe } from '../src/application/queries/GetMe.js';
import { ListLoginAttempts } from '../src/application/queries/ListLoginAttempts.js';
import { InMemoryDatabase } from '../src/adapters/memory/InMemoryDatabase.js';
import { InMemoryLoginAttemptRepository } from '../src/adapters/memory/InMemoryLoginAttemptRepository.js';
import { InMemoryLoginAttemptQueries } from '../src/adapters/memory/InMemoryLoginAttemptQueries.js';
import { InMemorySessionStore } from '../src/adapters/memory/InMemorySessionStore.js';
import { InMemoryChallengeStore } from '../src/adapters/memory/InMemoryChallengeStore.js';
import { InMemoryUserQueries } from '../src/adapters/memory/InMemoryUserQueries.js';
import { InMemoryUserRepository } from '../src/adapters/memory/InMemoryUserRepository.js';
import { InvalidCredentialsError, InvalidLoginCodeError, TooManyAttemptsError } from '../src/domain/errors.js';

class FakeClock implements Clock {
  private ms = 1_700_000_000_000;
  now(): number {
    return this.ms;
  }
  advanceSeconds(seconds: number): void {
    this.ms += seconds * 1000;
  }
}

class SpyEmailSender implements EmailSender {
  loginCodes: { email: string; code: string }[] = [];
  async sendVerificationCode(): Promise<void> {}
  async sendLoginCode(to: { email: string }, code: string): Promise<void> {
    this.loginCodes.push({ email: to.email, code });
  }
}

const fakeHasher: PasswordHasher = {
  hash: async (plain) => `hash(${plain})`,
  verify: async (plain, hash) => hash === `hash(${plain})`,
};

function sequence(prefix: string) {
  let n = 0;
  return { generate: () => `${prefix}-${++n}` };
}

const SENHA = 'senha123';

async function setup() {
  const db = new InMemoryDatabase();
  const users = new InMemoryUserRepository(db);
  const clock = new FakeClock();
  const challenges = new InMemoryChallengeStore(clock);
  const sessions = new InMemorySessionStore(clock);
  const attemptRepository = new InMemoryLoginAttemptRepository(db, clock);
  const email = new SpyEmailSender();

  const register = new RegisterUser(users, email, { generate: () => '111111' }, fakeHasher);
  const verifyUser = new VerifyUser(users);
  const startLogin = new StartLogin(users, fakeHasher, { generate: () => '123456' }, sequence('desafio'), challenges, email, attemptRepository, 60);
  const verifyCode = new VerifyLoginCode(challenges, sessions, sequence('token'), attemptRepository, 5, 1800);
  const getMe = new GetMe(sessions, new InMemoryUserQueries(db));
  const history = new ListLoginAttempts(new InMemoryLoginAttemptQueries(db));

  await register.execute({ name: 'Ana', email: 'ana@ifrs.edu.br', password: SENHA });
  await verifyUser.execute({ email: 'ana@ifrs.edu.br', code: '111111' });
  await register.execute({ name: 'Bia', email: 'bia@ifrs.edu.br', password: SENHA });

  return { startLogin, verifyCode, getMe, history, email, clock };
}

test('login certo manda o código e devolve o challengeId', async () => {
  const { startLogin, email } = await setup();

  const result = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });

  assert.deepEqual(result, { challengeId: 'desafio-1', expiresIn: 60 });
  assert.deepEqual(email.loginCodes, [{ email: 'ana@ifrs.edu.br', code: '123456' }]);
});

test('senha errada, email que não existe e email não verificado dão o mesmo erro', async () => {
  const { startLogin, email } = await setup();

  const errors = await Promise.all([
    startLogin.execute({ email: 'ana@ifrs.edu.br', password: 'errada' }).catch((e) => e),
    startLogin.execute({ email: 'ninguem@ifrs.edu.br', password: SENHA }).catch((e) => e),
    startLogin.execute({ email: 'bia@ifrs.edu.br', password: SENHA }).catch((e) => e),
  ]);

  for (const err of errors) assert.ok(err instanceof InvalidCredentialsError);
  assert.equal(new Set(errors.map((e) => e.message)).size, 1);
  assert.deepEqual(email.loginCodes, []);
});

test('código certo no prazo devolve token e o /me funciona com ele', async () => {
  const { startLogin, verifyCode, getMe, clock } = await setup();
  const { challengeId } = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });

  clock.advanceSeconds(59);
  const result = await verifyCode.execute({ challengeId, code: '123456' });

  assert.deepEqual(result, { token: 'token-1', expiresIn: 1800 });
  assert.deepEqual(await getMe.execute('token-1'), { name: 'Ana', email: 'ana@ifrs.edu.br' });
});

test('/me com token inválido ou sessão vencida não devolve usuário', async () => {
  const { startLogin, verifyCode, getMe, clock } = await setup();
  const { challengeId } = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });
  const { token } = await verifyCode.execute({ challengeId, code: '123456' });

  assert.equal(await getMe.execute('token-falso'), undefined);
  clock.advanceSeconds(1800);
  assert.equal(await getMe.execute(token), undefined);
});

test('código usado depois de 60s não vale mais', async () => {
  const { startLogin, verifyCode, clock } = await setup();
  const { challengeId } = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });

  clock.advanceSeconds(60);
  await assert.rejects(verifyCode.execute({ challengeId, code: '123456' }), InvalidLoginCodeError);
});

test('o mesmo código não funciona duas vezes', async () => {
  const { startLogin, verifyCode } = await setup();
  const { challengeId } = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });

  await verifyCode.execute({ challengeId, code: '123456' });
  await assert.rejects(verifyCode.execute({ challengeId, code: '123456' }), InvalidLoginCodeError);
});

test('challengeId que não existe dá erro', async () => {
  const { verifyCode } = await setup();
  await assert.rejects(verifyCode.execute({ challengeId: 'nao-existe', code: '123456' }), InvalidLoginCodeError);
});

test('depois de 5 erros a 6ª tentativa é bloqueada', async () => {
  const { startLogin, verifyCode, history } = await setup();
  const { challengeId } = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });

  for (let i = 1; i <= 5; i++) {
    await assert.rejects(verifyCode.execute({ challengeId, code: '000000' }), InvalidLoginCodeError);
  }
  await assert.rejects(verifyCode.execute({ challengeId, code: '000000' }), TooManyAttemptsError);
  await assert.rejects(verifyCode.execute({ challengeId, code: '123456' }), InvalidLoginCodeError);

  const blocked = await history.execute({ status: 'BLOCKED', page: 1, pageSize: 10 });
  assert.equal(blocked.total, 1);
});

test('duas verificações ao mesmo tempo: só uma ganha token', async () => {
  const { startLogin, verifyCode } = await setup();
  const { challengeId } = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });

  const results = await Promise.allSettled([
    verifyCode.execute({ challengeId, code: '123456' }),
    verifyCode.execute({ challengeId, code: '123456' }),
  ]);

  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
});

test('tentativas vão pro histórico, mais nova primeiro, sem código nem senha', async () => {
  const { startLogin, verifyCode, history } = await setup();

  await startLogin.execute({ email: 'ANA@ifrs.edu.br', password: 'errada' }).catch(() => {});
  const { challengeId } = await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });
  await verifyCode.execute({ challengeId, code: '000000' }).catch(() => {});
  await verifyCode.execute({ challengeId, code: '123456' });
  await verifyCode.execute({ challengeId, code: '123456' }).catch(() => {});

  const page = await history.execute({ page: 1, pageSize: 10 });
  assert.deepEqual(
    page.items.map((a) => [a.email, a.status]),
    [
      [null, 'INVALID_CHALLENGE'],
      ['ana@ifrs.edu.br', 'SUCCESS'],
      ['ana@ifrs.edu.br', 'INVALID_CODE'],
      ['ana@ifrs.edu.br', 'CODE_SENT'],
      ['ana@ifrs.edu.br', 'INVALID_CREDENTIALS'],
    ],
  );

  const json = JSON.stringify(page);
  assert.equal(json.includes('123456'), false);
  assert.equal(json.includes('000000'), false);
  assert.equal(json.includes(SENHA), false);
});

test('histórico filtra por email e status e pagina', async () => {
  const { startLogin, history, clock } = await setup();
  const t0 = new Date(clock.now());

  await startLogin.execute({ email: 'ana@ifrs.edu.br', password: 'errada' }).catch(() => {});
  clock.advanceSeconds(10);
  await startLogin.execute({ email: 'ninguem@ifrs.edu.br', password: SENHA }).catch(() => {});
  await startLogin.execute({ email: 'ana@ifrs.edu.br', password: SENHA });

  const ana = await history.execute({ email: 'ANA@ifrs.edu.br', page: 1, pageSize: 10 });
  assert.deepEqual(ana.items.map((a) => a.status), ['CODE_SENT', 'INVALID_CREDENTIALS']);

  const failures = await history.execute({ status: 'INVALID_CREDENTIALS', page: 2, pageSize: 1 });
  assert.equal(failures.total, 2);
  assert.deepEqual(failures.items, [{ email: 'ana@ifrs.edu.br', status: 'INVALID_CREDENTIALS', occurredAt: t0 }]);
});
