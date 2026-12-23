'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Writable } = require('node:stream');
const request = require('supertest');
const bcrypt = require('bcrypt');

const { openDatabase, initializeDatabase } = require('../src/db/database');
const { SqliteSessionStore } = require('../src/session/sqliteSessionStore');
const { createLogger } = require('../src/utils/logger');
const { createApp, SESSION_COOKIE_NAME } = require('../src/app');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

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
    },
    rateLimits: { loginMax: 30, registerMax: 30, apiMax: 200 }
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

test('páginas HTML y recursos estáticos se sirven con cabeceras CSP estrictas', async () => {
  const ctx = buildContext();

  try {
    const routes = [
      ['/', 'text/html'],
      ['/login.html', 'text/html'],
      ['/register.html', 'text/html'],
      ['/dashboard.html', 'text/html'],
      ['/admin.html', 'text/html'],
      ['/css/styles.css', 'text/css'],
      ['/js/api.js', 'javascript'],
      ['/js/index.js', 'javascript'],
      ['/js/auth.js', 'javascript'],
      ['/js/dashboard.js', 'javascript'],
      ['/js/admin.js', 'javascript']
    ];

    for (const [route, expectedType] of routes) {
      const res = await request(ctx.app).get(route);
      assert.equal(res.status, 200, `${route} debe responder 200`);
      assert.match(res.headers['content-type'], new RegExp(expectedType, 'i'));
      assert.equal(res.headers['x-powered-by'], undefined);
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
      assert.equal(res.headers['x-frame-options'], 'DENY');
      assert.match(res.headers['content-security-policy'], /default-src 'self'/);
      assert.equal(res.headers['content-security-policy'].includes('unsafe-inline'), false);
    }

    // dotfiles deben estar bloqueados.
    const envAttempt = await request(ctx.app).get('/.env');
    assert.ok([403, 404].includes(envAttempt.status));
    const gitAttempt = await request(ctx.app).get('/.git/HEAD');
    assert.ok([403, 404].includes(gitAttempt.status));
  } finally {
    ctx.cleanup();
  }
});

test('archivos de public/ no contienen código inline, sumideros XSS ni almacenamiento de sesiones', () => {
  const htmlFiles = fs.readdirSync(PUBLIC_DIR).filter((file) => file.endsWith('.html'));
  assert.ok(htmlFiles.length >= 5);

  for (const file of htmlFiles) {
    const content = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
    assert.equal(/<script(?![^>]*\bsrc=)/i.test(content), false, `${file} no debe tener <script> inline`);
    assert.equal(/<style\b/i.test(content), false, `${file} no debe tener <style> inline`);
    assert.equal(/\bon[a-z]+\s*=/i.test(content), false, `${file} no debe tener handlers inline`);
    assert.equal(/\bstyle\s*=/i.test(content), false, `${file} no debe tener atributos style inline`);
    assert.equal(
      /\b(?:href|src|action)\s*=\s*["']?\s*javascript\s*:/i.test(content),
      false,
      `${file} no debe contener URLs javascript:`
    );
  }

  const jsDir = path.join(PUBLIC_DIR, 'js');
  const jsFiles = fs.readdirSync(jsDir).filter((file) => file.endsWith('.js'));
  assert.ok(jsFiles.length >= 5);

  const forbiddenPatterns = [
    /\binnerHTML\b/,
    /\bouterHTML\b/,
    /\binsertAdjacentHTML\b/,
    /\bdocument\.write\b/,
    /\bdocument\.writeln\b/,
    /\bcreateContextualFragment\b/,
    /\bsrcdoc\b/i,
    /\blocalStorage\b/,
    /\bsessionStorage\b/,
    /\beval\s*\(/,
    /\bnew\s+Function\s*\(/,
    /\bFunction\s*\(/,
    // Solo prohibimos cadenas ejecutables en setTimeout/setInterval; callbacks son legítimos.
    /\bset(?:Timeout|Interval)\s*\(\s*['"`]/,
    /\bsetAttribute\s*\(\s*['"`]on[a-z]+['"`]/i,
    /\bjavascript\s*:/i
  ];

  for (const file of jsFiles) {
    const content = fs.readFileSync(path.join(jsDir, file), 'utf8');
    for (const pattern of forbiddenPatterns) {
      assert.equal(pattern.test(content), false, `${file} no debe contener ${pattern}`);
    }
  }

  const dashboardJs = fs.readFileSync(path.join(jsDir, 'dashboard.js'), 'utf8');
  const adminJs = fs.readFileSync(path.join(jsDir, 'admin.js'), 'utf8');
  assert.equal(/\bactionAlert\b/.test(dashboardJs), false, 'dashboard.js no debe referenciar actionAlert');
  assert.equal(/\badminControls\b/.test(dashboardJs), false, 'dashboard.js no debe referenciar adminControls');
  assert.match(dashboardJs, /\bdetailRequestId\b/, 'dashboard.js debe proteger contra condiciones de carrera');
  assert.match(adminJs, /\bdetailRequestId\b/, 'admin.js debe proteger contra condiciones de carrera');
});

test('GET /api/tickets/stats está protegido por rol admin y devuelve conteos reales', async () => {
  const ctx = buildContext();

  try {
    const unauth = await request(ctx.app).get('/api/tickets/stats');
    assert.equal(unauth.status, 401);

    const userPass = makePassword();
    await request(ctx.app).post('/api/auth/register').send({
      name: 'Usuario Stats',
      email: 'statsuser@dtickets.local',
      password: userPass
    });
    const userLogin = await request(ctx.app).post('/api/auth/login').send({
      email: 'statsuser@dtickets.local',
      password: userPass
    });
    const userCookie = getCookie(userLogin);
    const userCsrf = userLogin.body.csrfToken;

    const userStatsAttempt = await request(ctx.app)
      .get('/api/tickets/stats')
      .set('Cookie', [userCookie]);
    assert.equal(userStatsAttempt.status, 403);

    await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [userCookie])
      .set('X-CSRF-Token', userCsrf)
      .send({
        title: 'Ticket crítico',
        description: 'Falla general en servicio de autenticación.',
        priority: 'critical'
      });

    const t2 = await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [userCookie])
      .set('X-CSRF-Token', userCsrf)
      .send({
        title: 'Ticket medio',
        description: 'Consulta general sobre acceso al portal.',
        priority: 'medium'
      });

    const adminPass = makePassword();
    const adminHash = await bcrypt.hash(adminPass, 10);
    ctx.db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin Stats', 'statsadmin@dtickets.local', adminHash, 'admin');

    const adminLogin = await request(ctx.app).post('/api/auth/login').send({
      email: 'statsadmin@dtickets.local',
      password: adminPass
    });
    const adminCookie = getCookie(adminLogin);
    const adminCsrf = adminLogin.body.csrfToken;

    await request(ctx.app)
      .patch(`/api/tickets/${t2.body.ticket.id}`)
      .set('Cookie', [adminCookie])
      .set('X-CSRF-Token', adminCsrf)
      .send({ status: 'resolved' });

    const statsRes = await request(ctx.app)
      .get('/api/tickets/stats')
      .set('Cookie', [adminCookie]);

    assert.equal(statsRes.status, 200);
    assert.deepEqual(statsRes.body.stats, {
      total: 2,
      byStatus: { open: 1, in_progress: 0, resolved: 1, closed: 0 },
      byPriority: { low: 0, medium: 1, high: 0, critical: 1 }
    });
  } finally {
    ctx.cleanup();
  }
});

test('flujo integral de interfaz: XSS literal, aislamiento de tickets, acciones admin y logout', async () => {
  const ctx = buildContext();

  try {
    const passA = makePassword();
    const passB = makePassword();

    await request(ctx.app).post('/api/auth/register').send({
      name: 'Usuario A',
      email: 'a@dtickets.local',
      password: passA
    });
    await request(ctx.app).post('/api/auth/register').send({
      name: 'Usuario B',
      email: 'b@dtickets.local',
      password: passB
    });

    const loginA = await request(ctx.app).post('/api/auth/login').send({
      email: 'a@dtickets.local',
      password: passA
    });
    const cookieA = getCookie(loginA);
    const meA = await request(ctx.app).get('/api/auth/me').set('Cookie', [cookieA]);
    assert.equal(meA.status, 200);
    const csrfA = meA.body.csrfToken;

    const xssTitle = '<img src=x onerror=alert(1)>';
    const createA = await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [cookieA])
      .set('X-CSRF-Token', csrfA)
      .send({
        title: xssTitle,
        description: 'Contenido con <script>alert("xss")</script> tratado como texto.',
        priority: 'high'
      });
    assert.equal(createA.status, 201);
    assert.equal(createA.body.ticket.title, xssTitle);

    const loginB = await request(ctx.app).post('/api/auth/login').send({
      email: 'b@dtickets.local',
      password: passB
    });
    const cookieB = getCookie(loginB);
    const createB = await request(ctx.app)
      .post('/api/tickets')
      .set('Cookie', [cookieB])
      .set('X-CSRF-Token', loginB.body.csrfToken)
      .send({
        title: 'Ticket privado B',
        description: 'Este ticket pertenece únicamente al usuario B.',
        priority: 'low'
      });
    assert.equal(createB.status, 201);

    // Usuario A no puede ver ni modificar ticket de B.
    const aReadsB = await request(ctx.app)
      .get(`/api/tickets/${createB.body.ticket.id}`)
      .set('Cookie', [cookieA]);
    assert.equal(aReadsB.status, 403);

    const aPatchesOwn = await request(ctx.app)
      .patch(`/api/tickets/${createA.body.ticket.id}`)
      .set('Cookie', [cookieA])
      .set('X-CSRF-Token', csrfA)
      .send({ status: 'closed' });
    assert.equal(aPatchesOwn.status, 403);

    // Admin observa y actualiza el ticket de A.
    const adminPass = makePassword();
    const adminHash = await bcrypt.hash(adminPass, 10);
    ctx.db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin Soporte', 'admin-ui@dtickets.local', adminHash, 'admin');

    const adminLogin = await request(ctx.app).post('/api/auth/login').send({
      email: 'admin-ui@dtickets.local',
      password: adminPass
    });
    const adminCookie = getCookie(adminLogin);
    const adminCsrf = adminLogin.body.csrfToken;

    await request(ctx.app)
      .patch(`/api/tickets/${createA.body.ticket.id}`)
      .set('Cookie', [adminCookie])
      .set('X-CSRF-Token', adminCsrf)
      .send({ status: 'in_progress', priority: 'critical' });

    await request(ctx.app)
      .post(`/api/tickets/${createA.body.ticket.id}/observations`)
      .set('Cookie', [adminCookie])
      .set('X-CSRF-Token', adminCsrf)
      .send({ note: 'Revisión técnica iniciada.' });

    const detailA = await request(ctx.app)
      .get(`/api/tickets/${createA.body.ticket.id}`)
      .set('Cookie', [cookieA]);
    assert.equal(detailA.status, 200);
    assert.equal(detailA.body.ticket.status, 'in_progress');
    assert.equal(detailA.body.ticket.priority, 'critical');
    assert.equal(detailA.body.ticket.observations.length, 1);

    // Logout invalida la sesión.
    const logoutA = await request(ctx.app)
      .post('/api/auth/logout')
      .set('Cookie', [cookieA])
      .set('X-CSRF-Token', csrfA);
    assert.equal(logoutA.status, 200);

    const meAfterLogout = await request(ctx.app).get('/api/auth/me').set('Cookie', [cookieA]);
    assert.equal(meAfterLogout.status, 401);
  } finally {
    ctx.cleanup();
  }
});
