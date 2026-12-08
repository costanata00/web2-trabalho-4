import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  listLoginAttemptsQuerySchema,
  listUsersQuerySchema,
  loginSchema,
  registerUserSchema,
  verifyLoginCodeSchema,
  verifyUserSchema,
} from '../src/adapters/http/schemas.js';

// Os schemas são funções puras: dá para testá-los sem Express e sem HTTP.
function failedFields(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }): string[] {
  return result.error?.issues.map((issue) => issue.path.join('.')) ?? [];
}

test('cadastro: aceita um corpo válido e remove espaços do nome', () => {
  const input = registerUserSchema.parse({ name: '  Ana  ', email: 'ana@ifrs.edu.br', password: 'senha-secreta' });
  assert.deepEqual(input, { name: 'Ana', email: 'ana@ifrs.edu.br', password: 'senha-secreta' });
});

test('cadastro: aponta todos os campos inválidos de uma vez', () => {
  const result = registerUserSchema.safeParse({ name: 42, email: 'sem-arroba' });
  assert.equal(result.success, false);
  assert.deepEqual(failedFields(result), ['name', 'email', 'password']);
});

test('cadastro: descarta campos que não fazem parte do contrato', () => {
  // Proteção contra "mass assignment": o cliente não consegue se marcar como verificado.
  const input = registerUserSchema.parse({ name: 'Ana', email: 'ana@ifrs.edu.br', password: 'senha-secreta', verified: true });
  assert.equal('verified' in input, false);
});

test('cadastro: senha precisa ter entre 4 e 20 caracteres', () => {
  const body = (password: unknown) => ({ name: 'Ana', email: 'ana@ifrs.edu.br', password });

  assert.deepEqual(failedFields(registerUserSchema.safeParse(body('123'))), ['password']);
  assert.equal(registerUserSchema.safeParse(body('1234')).success, true);
  assert.equal(registerUserSchema.safeParse(body('a'.repeat(20))).success, true);
  assert.deepEqual(failedFields(registerUserSchema.safeParse(body('a'.repeat(21)))), ['password']);
  assert.deepEqual(failedFields(registerUserSchema.safeParse(body(12345678))), ['password']);
});

test('cadastro: espaços fazem parte da senha (sem trim)', () => {
  const input = registerUserSchema.parse({ name: 'Ana', email: 'ana@ifrs.edu.br', password: '  senha 123  ' });
  assert.equal(input.password, '  senha 123  ');
});

test('cadastro: erro da senha não mostra a senha digitada', () => {
  const result = registerUserSchema.safeParse({ name: 'Ana', email: 'ana@ifrs.edu.br', password: 'xyz' });
  assert.equal(JSON.stringify(result.error?.issues).includes('xyz'), false);
});

test('verificação: o código precisa ter exatamente 6 dígitos', () => {
  assert.equal(verifyUserSchema.safeParse({ email: 'ana@ifrs.edu.br', code: '123456' }).success, true);
  assert.deepEqual(failedFields(verifyUserSchema.safeParse({ email: 'ana@ifrs.edu.br', code: '12a' })), ['code']);
  assert.deepEqual(failedFields(verifyUserSchema.safeParse({ email: 'ana@ifrs.edu.br', code: 123456 })), ['code']);
});

test('nome com 1 letra passa no Zod: essa regra é do domínio, não do adaptador', () => {
  assert.equal(registerUserSchema.safeParse({ name: 'A', email: 'a@ifrs.edu.br', password: 'senha-secreta' }).success, true);
});

test('query string: converte texto em número/boolean e aplica os padrões', () => {
  assert.deepEqual(listUsersQuerySchema.parse({}), { page: 1, pageSize: 10 });
  assert.deepEqual(listUsersQuerySchema.parse({ verified: 'false', page: '3', pageSize: '5' }), {
    verified: false,
    page: 3,
    pageSize: 5,
  });
  assert.deepEqual(failedFields(listUsersQuerySchema.safeParse({ page: '0', pageSize: '1000' })), ['page', 'pageSize']);
});

test('login: email inválido e senha vazia dão erro no Zod', () => {
  assert.equal(loginSchema.safeParse({ email: 'ana@ifrs.edu.br', password: 'abcd' }).success, true);
  assert.deepEqual(failedFields(loginSchema.safeParse({ email: 'sem-arroba', password: '' })), ['email', 'password']);
});

test('2fa: código com letra ou sem challengeId dá erro no Zod', () => {
  assert.equal(verifyLoginCodeSchema.safeParse({ challengeId: 'abc', code: '123456' }).success, true);
  assert.deepEqual(failedFields(verifyLoginCodeSchema.safeParse({ challengeId: 'abc', code: '12a456' })), ['code']);
  assert.deepEqual(failedFields(verifyLoginCodeSchema.safeParse({ code: '123456' })), ['challengeId']);
});

test('histórico: valida status, page, pageSize e email', () => {
  assert.deepEqual(listLoginAttemptsQuerySchema.parse({ status: 'SUCCESS', page: '2' }), { status: 'SUCCESS', page: 2, pageSize: 10 });
  assert.deepEqual(
    failedFields(listLoginAttemptsQuerySchema.safeParse({ email: 'sem-arroba', status: 'OK', page: '0', pageSize: '51' })),
    ['email', 'status', 'page', 'pageSize'],
  );
});
