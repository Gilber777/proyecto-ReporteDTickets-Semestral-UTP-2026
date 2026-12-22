'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadConfig } = require('../src/config/env');

test('loadConfig aplica valores seguros por defecto en desarrollo', () => {
  const config = loadConfig({});

  assert.equal(config.nodeEnv, 'development');
  assert.equal(config.isProduction, false);
  assert.equal(config.port, 3000);
  assert.equal(config.bcryptRounds, 12);
  assert.equal(config.logLevel, 'info');
  assert.equal(config.sessionSecret, null);
  assert.equal(config.seed.adminPassword, null);
  assert.equal(config.seed.userPassword, null);
});

test('loadConfig falla en producción si falta SESSION_SECRET o es corta', () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: 'production' }),
    /SESSION_SECRET es obligatoria/
  );

  assert.throws(
    () => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'demasiado-corta' }),
    /al menos 32 caracteres/
  );

  const validSecret = crypto.randomBytes(32).toString('hex');
  const config = loadConfig({ NODE_ENV: 'production', SESSION_SECRET: validSecret });
  assert.equal(config.isProduction, true);
  assert.equal(config.sessionSecret, validSecret);
});

test('loadConfig valida NODE_ENV, PORT, BCRYPT_ROUNDS y contraseñas seed', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'staging' }), /NODE_ENV inválido/);
  assert.throws(() => loadConfig({ PORT: '70000' }), /PORT/);
  assert.throws(() => loadConfig({ BCRYPT_ROUNDS: '8' }), /BCRYPT_ROUNDS/);
  assert.throws(() => loadConfig({ SEED_ADMIN_PASSWORD: 'corta' }), /SEED_ADMIN_PASSWORD/);
  assert.throws(() => loadConfig({ SEED_ADMIN_PASSWORD: '          ' }), /SEED_ADMIN_PASSWORD/);
  assert.throws(() => loadConfig({ SEED_USER_PASSWORD: '            ' }), /SEED_USER_PASSWORD/);
  assert.throws(() => loadConfig({ SEED_ADMIN_NAME: '   ' }), /SEED_ADMIN_NAME/);
  assert.throws(() => loadConfig({ SEED_USER_NAME: 'A' }), /SEED_USER_NAME/);
  assert.throws(() => loadConfig({ LOG_LEVEL: 'verbose' }), /LOG_LEVEL inválido/);

  const trimmed = loadConfig({ NODE_ENV: ' development ', LOG_LEVEL: ' warn ' });
  assert.equal(trimmed.nodeEnv, 'development');
  assert.equal(trimmed.logLevel, 'warn');
});
