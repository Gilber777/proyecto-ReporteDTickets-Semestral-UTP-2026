'use strict';

const { rateLimit } = require('express-rate-limit');
const { recordAuditEvent } = require('../utils/audit');

function createBlockedHandler({ db, logger, eventType, message }) {
  return (req, res) => {
    // Solo se audita el primer bloqueo de cada ventana por IP: registrar cada
    // solicitud rechazada permitiría llenar audit_logs sin autenticarse (CWE-770).
    if (req.rateLimit.used === req.rateLimit.limit + 1) {
      recordAuditEvent(db, logger, {
        eventType,
        userId: req.session ? req.session.userId : null,
        ipAddress: req.ip,
        targetType: 'route',
        outcome: 'blocked',
        details: {
          method: req.method,
          path: req.path || '/'
        }
      });
    }

    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message
      }
    });
  };
}

function createRateLimiters({ db, logger, limits = {} }) {
  const loginLimiter = rateLimit({
    windowMs: limits.loginWindowMs ?? 15 * 60 * 1000,
    limit: limits.loginMax ?? 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: createBlockedHandler({
      db,
      logger,
      eventType: 'AUTH_LOGIN_RATE_LIMITED',
      message: 'Demasiados intentos de inicio de sesión. Intenta más tarde.'
    })
  });

  const registerLimiter = rateLimit({
    windowMs: limits.registerWindowMs ?? 60 * 60 * 1000,
    limit: limits.registerMax ?? 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: createBlockedHandler({
      db,
      logger,
      eventType: 'AUTH_REGISTER_RATE_LIMITED',
      message: 'Demasiados intentos de registro. Intenta más tarde.'
    })
  });

  const apiLimiter = rateLimit({
    windowMs: limits.apiWindowMs ?? 15 * 60 * 1000,
    limit: limits.apiMax ?? 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: createBlockedHandler({
      db,
      logger,
      eventType: 'API_RATE_LIMITED',
      message: 'Límite de solicitudes excedido. Intenta más tarde.'
    })
  });

  return Object.freeze({
    loginLimiter,
    registerLimiter,
    apiLimiter
  });
}

module.exports = {
  createRateLimiters
};
