'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Writable } = require('node:stream');
const request = require('supertest');

const { openDatabase, initializeDatabase } = require('../src/db/database');
const { SqliteSessionStore } = require('../src/session/sqliteSessionStore');
const { createLogger } = require('../src/utils/logger');
const { validateRegisterInput } = require('../src/utils/validators');
const { createApp } = require('../src/app');

function buildContext(rateLimits) {
  const sink = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    }
  });
  const db = openDatabase(':memory:');
  initializeDatabase(db);
  const sessionStore = new SqliteSessionStore({ db });
  const app = createApp({
    db,
    logger: createLogger({ stdout: sink, stderr: sink }),
    sessionStore,
    rateLimits,
    config: { sessionSecret: crypto.randomBytes(32).toString('base64url'), bcryptRounds: 10 }
  });

  return {
    db,
    app,
    cleanup() {
      sessionStore.stopCleanup();
      db.close();
    }
  };
}

test('H-01: las solicitudes bloqueadas generan un solo evento de auditoría por ventana', async () => {
  const ctx = buildContext({ apiMax: 3 });
  try {
    for (let i = 0; i < 20; i += 1) {
      await request(ctx.app).get('/api/tickets');
    }
    const row = ctx.db
      .prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE event_type = 'API_RATE_LIMITED'")
      .get();
    assert.equal(row.n, 1);
  } finally {
    ctx.cleanup();
  }
});

test('H-02: las solicitudes malformadas devuelven 4xx y no 500', async () => {
  const ctx = buildContext();
  try {
    const badUrl = await request(ctx.app).get('/%E0%A4%A');
    const badParam = await request(ctx.app).get('/api/tickets/%E0%A4%A');
    const badCharset = await request(ctx.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json; charset=foo')
      .send('{"a":1}');
    const badEncoding = await request(ctx.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'foo')
      .send('{"a":1}');

    assert.ok(badUrl.status >= 400 && badUrl.status < 500);
    assert.ok(badParam.status >= 400 && badParam.status < 500);
    assert.equal(badCharset.status, 415);
    assert.equal(badEncoding.status, 415);
    assert.deepEqual(badCharset.body, {
      error: { code: 'BAD_REQUEST', message: 'La solicitud no es válida.' }
    });
  } finally {
    ctx.cleanup();
  }
});

test('H-03: el patrón de correo conserva los casos válidos y rechaza dominios mal formados', () => {
  const base = { name: 'Usuario', password: `Aa1${crypto.randomBytes(8).toString('hex')}` };

  for (const email of ['a@x.co', 'nombre.apellido@sub.utp.ac.pa', 'a+b@mi-dominio.com']) {
    assert.equal(validateRegisterInput({ ...base, email }).email, email);
  }
  for (const email of ['sin-arroba.com', 'a@b', 'a@x..com', 'a@.com', 'a@x.com.', 'a b@x.com']) {
    assert.throws(() => validateRegisterInput({ ...base, email }), { code: 'VALIDATION_ERROR' });
  }
});
