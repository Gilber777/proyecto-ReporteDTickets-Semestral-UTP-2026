'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Writable } = require('node:stream');
const request = require('supertest');
const bcrypt = require('bcrypt');

const { openDatabase, initializeDatabase } = require('../src/db/database');
const { SqliteSessionStore } = require('../src/session/sqliteSessionStore');
const { createLogger } = require('../src/utils/logger');
const { createApp, SESSION_COOKIE_NAME } = require('../src/app');

function createSilentLogger() {
  const sink = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    }
  });
  return createLogger({ level: 'debug', stdout: sink, stderr: sink });
}

function makeSecret() {
  return crypto.randomBytes(32).toString('base64url');
}

function makePassword() {
  return `Aa1${crypto.randomBytes(10).toString('base64url')}`;
}

function extractCookieValue(setCookieHeader, name) {
  if (!Array.isArray(setCookieHeader)) {
    return null;
  }
  const match = setCookieHeader.find((cookie) => cookie.startsWith(`${name}=`));
  return match ? match.split(';')[0] : null;
}

function buildContext(overrides = {}) {
  const db = openDatabase(':memory:');
  initializeDatabase(db);
  const logger = createSilentLogger();
  const sessionStore = new SqliteSessionStore({ db, cleanupIntervalMs: 60 * 60 * 1000 });
  const app = createApp({
    db,
    logger,
    sessionStore,
    config: {
      isProduction: Boolean(overrides.isProduction),
      sessionSecret: makeSecret(),
      bcryptRounds: 10
    },
    rateLimits: overrides.rateLimits
  });

  return {
    db,
    app,
    sessionStore,
    cleanup() {
      sessionStore.stopCleanup();
      db.close();
    }
  };
}

test('registro crea usuario rol user con hash bcrypt y bloquea mass assignment', async () => {
  const ctx = buildContext();
  const password = makePassword();

  try {
    const res = await request(ctx.app)
      .post('/api/auth/register')
      .send({
        name: 'Ana Soporte',
        email: 'ana@dtickets.local',
        password,
        role: 'admin'
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, 'ana@dtickets.local');
    assert.equal(res.body.user.role, 'user');
    assert.equal(res.body.user.password_hash, undefined);

    const stored = ctx.db.prepare('SELECT password_hash, role FROM users WHERE email = ?').get('ana@dtickets.local');
    assert.equal(stored.role, 'user');
    assert.notEqual(stored.password_hash, password);
    assert.equal(await bcrypt.compare(password, stored.password_hash), true);

    const dup = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Otra Ana', email: 'ANA@dtickets.local', password });
    assert.equal(dup.status, 409);

    const weak = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Pedro', email: 'pedro@dtickets.local', password: 'passworddebil' });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.error.code, 'WEAK_PASSWORD');
  } finally {
    ctx.cleanup();
  }
});

test('login persiste sesión en SQLite, regenera ID, fija flags de cookie y evita enumeración', async () => {
  const ctx = buildContext();
  const password = makePassword();

  try {
    await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Carlos User', email: 'carlos@dtickets.local', password });

    const wrongEmail = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'noexiste@dtickets.local', password });

    const wrongPass = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'carlos@dtickets.local', password: makePassword() });

    assert.equal(wrongEmail.status, 401);
    assert.equal(wrongPass.status, 401);
    assert.deepEqual(wrongEmail.body, wrongPass.body);

    const loginRes = await request(ctx.app)
      .post('/api/auth/login')
      .set('Cookie', [`${SESSION_COOKIE_NAME}=s%3Afixed-session-id.invalid`])
      .send({ email: 'carlos@dtickets.local', password });

    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.user.email, 'carlos@dtickets.local');
    assert.equal(loginRes.body.user.password_hash, undefined);
    assert.equal(typeof loginRes.body.csrfToken, 'string');
    assert.equal(loginRes.body.csrfToken.length >= 32, true);

    const setCookies = loginRes.headers['set-cookie'];
    assert.ok(Array.isArray(setCookies));
    const rawCookie = setCookies.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    assert.ok(rawCookie);
    assert.match(rawCookie, /HttpOnly/i);
    assert.match(rawCookie, /SameSite=Lax/i);
    assert.equal(rawCookie.includes('fixed-session-id'), false);

    const sessionCount = ctx.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n;
    assert.equal(sessionCount, 1);

    const authCookie = extractCookieValue(setCookies, SESSION_COOKIE_NAME);
    const meRes = await request(ctx.app).get('/api/auth/me').set('Cookie', [authCookie]);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.email, 'carlos@dtickets.local');

    // Logout sin CSRF debe fallar con 403.
    const logoutNoCsrf = await request(ctx.app)
      .post('/api/auth/logout')
      .set('Cookie', [authCookie]);
    assert.equal(logoutNoCsrf.status, 403);
    assert.equal(logoutNoCsrf.body.error.code, 'CSRF_INVALID');

    // Logout válido destruye la sesión en SQLite e invalida la cookie.
    const logoutOk = await request(ctx.app)
      .post('/api/auth/logout')
      .set('Cookie', [authCookie])
      .set('X-CSRF-Token', loginRes.body.csrfToken);
    assert.equal(logoutOk.status, 200);
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);

    const afterLogout = await request(ctx.app).get('/api/auth/me').set('Cookie', [authCookie]);
    assert.equal(afterLogout.status, 401);
  } finally {
    ctx.cleanup();
  }
});

test('cookie de sesión lleva flag Secure en producción detrás de proxy HTTPS', async () => {
  const ctx = buildContext({ isProduction: true });
  const password = makePassword();

  try {
    await request(ctx.app)
      .post('/api/auth/register')
      .set('X-Forwarded-Proto', 'https')
      .send({ name: 'Prod User', email: 'prod@dtickets.local', password });

    const loginRes = await request(ctx.app)
      .post('/api/auth/login')
      .set('X-Forwarded-Proto', 'https')
      .send({ email: 'prod@dtickets.local', password });

    assert.equal(loginRes.status, 200);
    const rawCookie = loginRes.headers['set-cookie'].find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    assert.match(rawCookie, /Secure/i);
    assert.match(rawCookie, /HttpOnly/i);
    assert.match(rawCookie, /SameSite=Lax/i);
    assert.match(loginRes.headers['strict-transport-security'], /max-age=/i);
  } finally {
    ctx.cleanup();
  }
});

test('SqliteSessionStore elimina sesiones expiradas y requireAuth rechaza usuarios eliminados', async () => {
  const ctx = buildContext();
  const password = makePassword();

  try {
    const reg = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Temp User', email: 'temp@dtickets.local', password });

    const login = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'temp@dtickets.local', password });

    const cookie = extractCookieValue(login.headers['set-cookie'], SESSION_COOKIE_NAME);

    // Usuario borrado de BD invalida su sesión inmediatamente y limpia la cookie.
    ctx.db.prepare('DELETE FROM users WHERE id = ?').run(reg.body.user.id);
    const meDeleted = await request(ctx.app).get('/api/auth/me').set('Cookie', [cookie]);
    assert.equal(meDeleted.status, 401);
    const clearedCookie = meDeleted.headers['set-cookie']?.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    assert.ok(clearedCookie, 'Debe emitirse Set-Cookie para limpiar la sesión inválida');
    assert.match(clearedCookie, /Expires=Thu, 01 Jan 1970|Max-Age=0/i);

    // Sesión expirada y sesión vigente: la limpieza inicial en constructor borra solo la vencida.
    ctx.db.prepare('INSERT INTO sessions (sid, sess, expired) VALUES (?, ?, ?)').run(
      'expired-on-init',
      JSON.stringify({ cookie: {} }),
      Date.now() - 1000
    );
    ctx.db.prepare('INSERT INTO sessions (sid, sess, expired) VALUES (?, ?, ?)').run(
      'active-on-init',
      JSON.stringify({ cookie: {} }),
      Date.now() + 60_000
    );

    const freshStore = new SqliteSessionStore({ db: ctx.db, cleanupIntervalMs: 60 * 60 * 1000 });
    try {
      assert.equal(ctx.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE sid = 'expired-on-init'").get().n, 0);
      assert.equal(ctx.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE sid = 'active-on-init'").get().n, 1);
    } finally {
      freshStore.stopCleanup();
    }

    // Si clearExpired falla en el arranque, el store no debe tumbar la inicialización.
    const originalClear = SqliteSessionStore.prototype.clearExpired;
    SqliteSessionStore.prototype.clearExpired = () => {
      throw new Error('simulated-cleanup-failure');
    };
    let resilientStore;
    try {
      assert.doesNotThrow(() => {
        resilientStore = new SqliteSessionStore({ db: ctx.db, cleanupIntervalMs: 60 * 60 * 1000 });
      });
    } finally {
      SqliteSessionStore.prototype.clearExpired = originalClear;
      if (resilientStore) {
        resilientStore.stopCleanup();
      }
    }
  } finally {
    ctx.cleanup();
  }
});

test('límite bcrypt de 72 bytes UTF-8 se aplica en registro y login (ASCII y multibyte)', async () => {
  const ctx = buildContext();

  try {
    const ascii72 = `Aa1${'x'.repeat(69)}`;
    const ascii73 = `Aa1${'x'.repeat(70)}`;
    const multibyte72 = `Aa1${'é'.repeat(34)}x`; // 3 + 68 + 1 = 72 bytes (38 chars)
    const multibyte73 = `Aa1${'é'.repeat(35)}`; // 3 + 70 = 73 bytes (38 chars)
    const emoji76 = `Aa1${'🔒'.repeat(18)}a`; // 3 + 72 + 1 = 76 bytes (22 chars)

    assert.equal(Buffer.byteLength(ascii72, 'utf8'), 72);
    assert.equal(Buffer.byteLength(ascii73, 'utf8'), 73);
    assert.equal(Buffer.byteLength(multibyte72, 'utf8'), 72);
    assert.equal(Buffer.byteLength(multibyte73, 'utf8'), 73);
    assert.equal(Buffer.byteLength(emoji76, 'utf8'), 76);

    const regAscii72 = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Ascii SetentaDos', email: 'ascii72@dtickets.local', password: ascii72 });
    assert.equal(regAscii72.status, 201);

    const loginAscii72 = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'ascii72@dtickets.local', password: ascii72 });
    assert.equal(loginAscii72.status, 200);

    const regAscii73 = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Ascii SetentaTres', email: 'ascii73@dtickets.local', password: ascii73 });
    assert.equal(regAscii73.status, 400);
    assert.match(regAscii73.body.error.message, /72 bytes/i);

    const loginAscii73 = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'ascii72@dtickets.local', password: ascii73 });
    assert.equal(loginAscii73.status, 400);
    assert.match(loginAscii73.body.error.message, /72 bytes/i);

    const regMulti72 = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Multi SetentaDos', email: 'multi72@dtickets.local', password: multibyte72 });
    assert.equal(regMulti72.status, 201);

    const loginMulti72 = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'multi72@dtickets.local', password: multibyte72 });
    assert.equal(loginMulti72.status, 200);

    const regMulti73 = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Multi SetentaTres', email: 'multi73@dtickets.local', password: multibyte73 });
    assert.equal(regMulti73.status, 400);
    assert.match(regMulti73.body.error.message, /72 bytes/i);

    const loginEmoji76 = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'multi72@dtickets.local', password: emoji76 });
    assert.equal(loginEmoji76.status, 400);
    assert.match(loginEmoji76.body.error.message, /72 bytes/i);
  } finally {
    ctx.cleanup();
  }
});

test('rate limiting bloquea fuerza bruta en login con 429 y registra auditoría', async () => {
  const ctx = buildContext({
    rateLimits: {
      loginMax: 2,
      loginWindowMs: 60 * 1000,
      registerMax: 10,
      apiMax: 50
    }
  });

  try {
    const r1 = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'victim@dtickets.local', password: makePassword() });
    const r2 = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'victim@dtickets.local', password: makePassword() });
    const r3 = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'victim@dtickets.local', password: makePassword() });

    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 429);
    assert.equal(r3.body.error.code, 'RATE_LIMITED');

    const audit = ctx.db
      .prepare("SELECT outcome FROM audit_logs WHERE event_type = 'AUTH_LOGIN_RATE_LIMITED'")
      .get();
    assert.ok(audit);
    assert.equal(audit.outcome, 'blocked');
  } finally {
    ctx.cleanup();
  }
});
