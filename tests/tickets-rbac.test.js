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

function makePassword() {
  return `Aa1${crypto.randomBytes(10).toString('base64url')}`;
}

function getCookie(res) {
  return res.headers['set-cookie']
    .find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`))
    .split(';')[0];
}

async function registerAndLogin(app, { name, email, password }) {
  await request(app).post('/api/auth/register').send({ name, email, password });
  const login = await request(app).post('/api/auth/login').send({ email, password });
  return {
    user: login.body.user,
    cookie: getCookie(login),
    csrfToken: login.body.csrfToken
  };
}

function buildContext() {
  const db = openDatabase(':memory:');
  initializeDatabase(db);
  const logger = createSilentLogger();
  const sessionStore = new SqliteSessionStore({ db, cleanupIntervalMs: 60 * 60 * 1000 });
  const app = createApp({
    db,
    logger,
    sessionStore,
    config: {
      isProduction: false,
      sessionSecret: crypto.randomBytes(32).toString('base64url'),
      bcryptRounds: 10
    }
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

test('endpoints de tickets exigen autenticación y envían cabeceras Helmet/CSP/no-store', async () => {
  const ctx = buildContext();
  try {
    const res = await request(ctx.app).get('/api/tickets');
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'AUTH_REQUIRED');
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    assert.equal(res.headers['content-security-policy'].includes('unsafe-inline'), false);
  } finally {
    ctx.cleanup();
  }
});

test('propiedad de tickets (anti-IDOR), RBAC de admin, CSRF y flujo completo de observaciones', async () => {
  const ctx = buildContext();

  try {
    const userA = await registerAndLogin(ctx.app, {
      name: 'Usuario Uno',
      email: 'uno@dtickets.local',
      password: makePassword()
    });
    const userB = await registerAndLogin(ctx.app, {
      name: 'Usuario Dos',
      email: 'dos@dtickets.local',
      password: makePassword()
    });

    const adminPassword = makePassword();
    const adminHash = await bcrypt.hash(adminPassword, 10);
    ctx.db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin Tecnico', 'admin@dtickets.local', adminHash, 'admin');

    const adminLogin = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'admin@dtickets.local', password: adminPassword });
    const admin = {
      user: adminLogin.body.user,
      cookie: getCookie(adminLogin),
      csrfToken: adminLogin.body.csrfToken
    };

    // Sin CSRF debe fallar con 403.
    const noCsrf = await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [userA.cookie])
      .send({ title: 'Sin token CSRF', description: 'Intento de creación sin cabecera CSRF.' });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.body.error.code, 'CSRF_INVALID');

    // Usuario A intenta forzar user_id de B y status closed -> servidor los ignora.
    const createA = await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [userA.cookie])
      .set('X-CSRF-Token', userA.csrfToken)
      .send({
        title: 'Problema de red',
        description: 'No tengo conexión desde el aula 204 esta mañana.',
        priority: 'high',
        user_id: userB.user.id,
        status: 'closed'
      });
    assert.equal(createA.status, 201);
    assert.equal(createA.body.ticket.user_id, userA.user.id);
    assert.equal(createA.body.ticket.status, 'open');

    const createB = await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [userB.cookie])
      .set('X-CSRF-Token', userB.csrfToken)
      .send({
        title: 'Falla de proyector',
        description: 'El proyector del laboratorio no detecta la entrada HDMI.',
        priority: 'medium'
      });
    assert.equal(createB.status, 201);

    // Listado filtrado por propietario para usuarios normales.
    const listA = await request(ctx.app).get('/api/tickets').set('Cookie', [userA.cookie]);
    assert.equal(listA.status, 200);
    assert.equal(listA.body.tickets.length, 1);
    assert.equal(listA.body.tickets[0].id, createA.body.ticket.id);

    // IDOR: Usuario A no puede consultar el ticket de Usuario B.
    const idorAttempt = await request(ctx.app)
      .get(`/api/tickets/${createB.body.ticket.id}`)
      .set('Cookie', [userA.cookie]);
    assert.equal(idorAttempt.status, 403);
    const idorAudit = ctx.db
      .prepare("SELECT outcome, target_id FROM audit_logs WHERE event_type = 'TICKET_ACCESS_DENIED'")
      .get();
    assert.ok(idorAudit);
    assert.equal(idorAudit.outcome, 'blocked');
    assert.equal(idorAudit.target_id, createB.body.ticket.id);

    // RBAC: Usuario A no puede modificar estado ni agregar observaciones.
    const userPatch = await request(ctx.app)
      .patch(`/api/tickets/${createA.body.ticket.id}`)
      .set('Cookie', [userA.cookie])
      .set('X-CSRF-Token', userA.csrfToken)
      .send({ status: 'resolved' });
    assert.equal(userPatch.status, 403);

    const userObs = await request(ctx.app)
      .post(`/api/tickets/${createA.body.ticket.id}/observations`)
      .set('Cookie', [userA.cookie])
      .set('X-CSRF-Token', userA.csrfToken)
      .send({ note: 'Intento no autorizado.' });
    assert.equal(userObs.status, 403);

    // Admin ve todos, actualiza estado/prioridad y agrega observación.
    const listAdmin = await request(ctx.app).get('/api/tickets').set('Cookie', [admin.cookie]);
    assert.equal(listAdmin.status, 200);
    assert.equal(listAdmin.body.tickets.length, 2);

    const patchAdmin = await request(ctx.app)
      .patch(`/api/tickets/${createA.body.ticket.id}`)
      .set('Cookie', [admin.cookie])
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'in_progress', priority: 'critical' });
    assert.equal(patchAdmin.status, 200);
    assert.equal(patchAdmin.body.ticket.status, 'in_progress');
    assert.equal(patchAdmin.body.ticket.priority, 'critical');

    const obsAdmin = await request(ctx.app)
      .post(`/api/tickets/${createA.body.ticket.id}/observations`)
      .set('Cookie', [admin.cookie])
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ note: 'Se escaló al equipo de redes.' });
    assert.equal(obsAdmin.status, 201);

    const detailA = await request(ctx.app)
      .get(`/api/tickets/${createA.body.ticket.id}`)
      .set('Cookie', [userA.cookie]);
    assert.equal(detailA.status, 200);
    assert.equal(detailA.body.ticket.observations.length, 1);
    assert.equal(detailA.body.ticket.observations[0].note, 'Se escaló al equipo de redes.');
  } finally {
    ctx.cleanup();
  }
});

test('protección contra SQL Injection en filtros/IDs/payloads y bloqueo de origen cruzado', async () => {
  const ctx = buildContext();

  try {
    const crossSite = await request(ctx.app)
      .post('/api/auth/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ email: 'a@dtickets.local', password: makePassword() });
    assert.equal(crossSite.status, 403);
    assert.equal(crossSite.body.error.code, 'ORIGIN_FORBIDDEN');

    const badOrigin = await request(ctx.app)
      .post('/api/auth/login')
      .set('Origin', 'https://attacker.example')
      .send({ email: 'a@dtickets.local', password: makePassword() });
    assert.equal(badOrigin.status, 403);
    assert.equal(badOrigin.body.error.code, 'ORIGIN_FORBIDDEN');

    const user = await registerAndLogin(ctx.app, {
      name: 'SQLi Tester',
      email: 'sqli@dtickets.local',
      password: makePassword()
    });

    const badFilter = await request(ctx.app)
      .get("/api/tickets?status=open' OR '1'='1")
      .set('Cookie', [user.cookie]);
    assert.equal(badFilter.status, 400);

    const badId = await request(ctx.app)
      .get('/api/tickets/1;DROP TABLE tickets;--')
      .set('Cookie', [user.cookie]);
    assert.equal(badId.status, 400);
    assert.equal(badId.body.error.code, 'INVALID_ID');

    const sqliPayload = await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [user.cookie])
      .set('X-CSRF-Token', user.csrfToken)
      .send({
        title: "Ticket '; DROP TABLE tickets;--",
        description: "Descripción con payload ' OR '1'='1 almacenado como texto literal."
      });
    assert.equal(sqliPayload.status, 201);
    assert.equal(sqliPayload.body.ticket.title, "Ticket '; DROP TABLE tickets;--");
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 1);
  } finally {
    ctx.cleanup();
  }
});

test('requireSameOrigin valida protocolo según req.secure/trust proxy y rechaza hosts distintos', async () => {
  const dbProd = openDatabase(':memory:');
  initializeDatabase(dbProd);
  const storeProd = new SqliteSessionStore({ db: dbProd, cleanupIntervalMs: 60 * 60 * 1000 });
  const appProd = createApp({
    db: dbProd,
    logger: createSilentLogger(),
    sessionStore: storeProd,
    config: {
      isProduction: true,
      sessionSecret: crypto.randomBytes(32).toString('base64url'),
      bcryptRounds: 10
    },
    rateLimits: { loginMax: 20, registerMax: 20, apiMax: 50 }
  });

  const dbDev = openDatabase(':memory:');
  initializeDatabase(dbDev);
  const storeDev = new SqliteSessionStore({ db: dbDev, cleanupIntervalMs: 60 * 60 * 1000 });
  const appDev = createApp({
    db: dbDev,
    logger: createSilentLogger(),
    sessionStore: storeDev,
    config: {
      isProduction: false,
      sessionSecret: crypto.randomBytes(32).toString('base64url'),
      bcryptRounds: 10
    },
    rateLimits: { loginMax: 20, registerMax: 20, apiMax: 50 }
  });

  try {
    // Producción HTTPS con Origin HTTPS válido -> pasa CSRF/Origin (llega a 401 credenciales).
    const httpsValid = await request(appProd)
      .post('/api/auth/login')
      .set('Host', 'dtickets.onrender.com')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://dtickets.onrender.com')
      .send({ email: 'nobody@dtickets.local', password: makePassword() });
    assert.equal(httpsValid.status, 401);

    // Producción HTTPS con Origin HTTP degradado -> rechazado 403.
    const httpsDowngrade = await request(appProd)
      .post('/api/auth/login')
      .set('Host', 'dtickets.onrender.com')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'http://dtickets.onrender.com')
      .send({ email: 'nobody@dtickets.local', password: makePassword() });
    assert.equal(httpsDowngrade.status, 403);
    assert.equal(httpsDowngrade.body.error.code, 'ORIGIN_FORBIDDEN');

    // Producción HTTPS con host diferente -> rechazado 403.
    const httpsDiffHost = await request(appProd)
      .post('/api/auth/login')
      .set('Host', 'dtickets.onrender.com')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://otro-dominio.example')
      .send({ email: 'nobody@dtickets.local', password: makePassword() });
    assert.equal(httpsDiffHost.status, 403);
    assert.equal(httpsDiffHost.body.error.code, 'ORIGIN_FORBIDDEN');

    // Desarrollo local HTTP con Origin HTTP válido -> pasa CSRF/Origin (llega a 401).
    const httpLocalValid = await request(appDev)
      .post('/api/auth/login')
      .set('Host', 'localhost:3000')
      .set('Origin', 'http://localhost:3000')
      .send({ email: 'nobody@dtickets.local', password: makePassword() });
    assert.equal(httpLocalValid.status, 401);

    // Desarrollo local sin trust proxy ignora X-Forwarded-Proto falsificado por el cliente.
    const spoofedProto = await request(appDev)
      .post('/api/auth/login')
      .set('Host', 'localhost:3000')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://localhost:3000')
      .send({ email: 'nobody@dtickets.local', password: makePassword() });
    assert.equal(spoofedProto.status, 403);
    assert.equal(spoofedProto.body.error.code, 'ORIGIN_FORBIDDEN');

    // Desarrollo local HTTP con host diferente -> rechazado 403.
    const httpDiffHost = await request(appDev)
      .post('/api/auth/login')
      .set('Host', 'localhost:3000')
      .set('Origin', 'http://attacker.example:3000')
      .send({ email: 'nobody@dtickets.local', password: makePassword() });
    assert.equal(httpDiffHost.status, 403);
    assert.equal(httpDiffHost.body.error.code, 'ORIGIN_FORBIDDEN');
  } finally {
    storeProd.stopCleanup();
    dbProd.close();
    storeDev.stopCleanup();
    dbDev.close();
  }
});
