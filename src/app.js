'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');

const { isDatabaseHealthy } = require('./db/database');
const { SqliteSessionStore, DEFAULT_TTL_MS } = require('./session/sqliteSessionStore');
const { createSecurityHeaders, noStoreHeaders } = require('./middleware/securityHeaders');
const { createRateLimiters } = require('./middleware/rateLimiter');
const { createCsrfProtection } = require('./middleware/csrf');
const { createAuthMiddleware } = require('./middleware/auth');
const { notFoundHandler, createErrorHandler } = require('./middleware/errorHandler');

const { createAuthRepository } = require('./modules/auth/auth.repository');
const { createAuthService } = require('./modules/auth/auth.service');
const { createAuthController } = require('./modules/auth/auth.controller');
const { createAuthRouter } = require('./modules/auth/auth.routes');

const { createTicketsRepository } = require('./modules/tickets/tickets.repository');
const { createTicketsService } = require('./modules/tickets/tickets.service');
const { createTicketsController } = require('./modules/tickets/tickets.controller');
const { createTicketsRouter } = require('./modules/tickets/tickets.routes');

const SESSION_COOKIE_NAME = 'dtickets.sid';

function resolveSessionSecret(config, logger) {
  if (config.sessionSecret) {
    return config.sessionSecret;
  }

  if (config.isProduction) {
    throw new Error('En producción SESSION_SECRET es obligatoria.');
  }

  if (logger) {
    logger.warn('SESSION_SECRET no definida; usando secreto efímero en memoria para desarrollo/pruebas.');
  }

  return crypto.randomBytes(48).toString('base64url');
}

function createApp({ db, config = {}, logger, sessionStore, rateLimits }) {
  const effectiveConfig = {
    isProduction: Boolean(config.isProduction),
    sessionSecret: config.sessionSecret || null,
    bcryptRounds: config.bcryptRounds ?? 12
  };

  const app = express();
  app.disable('x-powered-by');

  if (effectiveConfig.isProduction) {
    // Render termina TLS en el proxy inverso.
    app.set('trust proxy', 1);
  }

  app.use(createSecurityHeaders({ isProduction: effectiveConfig.isProduction }));

  // Archivos estáticos servidos antes de express.json y session para evitar
  // parseo innecesario y consultas de sesión en recursos públicos.
  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir, { index: 'index.html', dotfiles: 'deny' }));

  app.use(express.json({ limit: '16kb' }));

  const store = sessionStore || new SqliteSessionStore({ db });
  const cookieBaseOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: effectiveConfig.isProduction,
    path: '/'
  };

  app.use(
    session({
      name: SESSION_COOKIE_NAME,
      secret: resolveSessionSecret(effectiveConfig, logger),
      store,
      resave: false,
      saveUninitialized: false,
      cookie: {
        ...cookieBaseOptions,
        maxAge: DEFAULT_TTL_MS
      }
    })
  );

  app.locals.sessionStore = store;

  app.get(['/health', '/healthz'], noStoreHeaders, (_req, res) => {
    const healthy = isDatabaseHealthy(db);
    const statusCode = healthy ? 200 : 503;

    res.status(statusCode).json({
      status: healthy ? 'ok' : 'error',
      database: healthy ? 'up' : 'down',
      timestamp: new Date().toISOString()
    });
  });

  const { loginLimiter, registerLimiter, apiLimiter } = createRateLimiters({
    db,
    logger,
    limits: rateLimits
  });
  const { requireCsrf, requireSameOrigin } = createCsrfProtection({ db, logger });
  const { requireAuth, requireRole } = createAuthMiddleware({
    db,
    logger,
    sessionCookieName: SESSION_COOKIE_NAME,
    cookieClearOptions: cookieBaseOptions
  });

  const authRepository = createAuthRepository(db);
  const authService = createAuthService({
    authRepository,
    bcryptRounds: effectiveConfig.bcryptRounds
  });
  const authController = createAuthController({
    authService,
    db,
    logger,
    sessionCookieName: SESSION_COOKIE_NAME,
    cookieClearOptions: cookieBaseOptions
  });

  const ticketsRepository = createTicketsRepository(db);
  const ticketsService = createTicketsService({ ticketsRepository });
  const ticketsController = createTicketsController({ ticketsService, db, logger });

  app.use('/api', apiLimiter);
  app.use(
    '/api/auth',
    createAuthRouter({
      authController,
      requireAuth,
      requireCsrf,
      requireSameOrigin,
      loginLimiter,
      registerLimiter
    })
  );
  app.use(
    '/api/tickets',
    createTicketsRouter({
      ticketsController,
      requireAuth,
      requireRole,
      requireCsrf
    })
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}

module.exports = {
  createApp,
  SESSION_COOKIE_NAME
};
