import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BcryptPasswordHasher } from '../src/adapters/password/BcryptPasswordHasher.js';

const hasher = new BcryptPasswordHasher(4);

test('bcrypt: gera um hash diferente da senha e confere a senha certa', async () => {
  const hash = await hasher.hash('senha-secreta');

  assert.match(hash, /^\$2[aby]\$04\$/);
  assert.notEqual(hash, 'senha-secreta');
  assert.equal(await hasher.verify('senha-secreta', hash), true);
  assert.equal(await hasher.verify('senha-errada', hash), false);
});

test('bcrypt: a mesma senha gera hashes diferentes (salt aleatório)', async () => {
  const [a, b] = await Promise.all([hasher.hash('senha-secreta'), hasher.hash('senha-secreta')]);
  assert.notEqual(a, b);
});
