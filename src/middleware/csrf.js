'use strict';

const crypto = require('node:crypto');
const { AppError } = require('../utils/errors');
const { recordAuditEvent } = require('../utils/audit');

function ensureCsrfToken(req) {
  if (!req.session) {
    throw new Error('La sesión debe estar inicializada antes de generar un token CSRF.');
  }

  if (typeof req.session.csrfToken !== 'string' || req.session.csrfToken.length < 32) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  return req.session.csrfToken;
}

function tokensMatch(expected, received) {
  if (typeof expected !== 'string' || typeof received !== 'string') {
    return false;
  }

  const expectedBuffer = Buffer.from(expected, 'utf8');
  const receivedBuffer = Buffer.from(received, 'utf8');

  if (expectedBuffer.length !== receivedBuffer.length || expectedBuffer.length === 0) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
}

function createCsrfProtection({ db, logger }) {
  function requireCsrf(req, _res, next) {
    const expectedToken = req.session ? req.session.csrfToken : undefined;
    const receivedToken = req.get('X-CSRF-Token');

    if (!tokensMatch(expectedToken, receivedToken)) {
      recordAuditEvent(db, logger, {
        eventType: 'CSRF_VALIDATION_FAILED',
        userId: req.session ? req.session.userId : null,
        ipAddress: req.ip,
        targetType: 'route',
        outcome: 'blocked',
        details: {
          method: req.method,
          path: req.path || '/'
        }
      });

      next(
        new AppError(403, 'Token CSRF inválido o ausente.', {
          code: 'CSRF_INVALID'
        })
      );
      return;
    }

    next();
  }

  function requireSameOrigin(req, _res, next) {
    const fetchSite = req.get('Sec-Fetch-Site');
    if (fetchSite && fetchSite.toLowerCase() === 'cross-site') {
      recordAuditEvent(db, logger, {
        eventType: 'ORIGIN_CHECK_FAILED',
        ipAddress: req.ip,
        targetType: 'route',
        outcome: 'blocked',
        details: {
          method: req.method,
          path: req.path || '/',
          reason: 'cross-site fetch metadata'
        }
      });
      next(
        new AppError(403, 'Solicitud de origen cruzado no permitida.', {
          code: 'ORIGIN_FORBIDDEN'
        })
      );
      return;
    }

    const originHeader = req.get('Origin');
    if (originHeader) {
      const host = req.get('Host');
      let parsedOrigin;
      try {
        parsedOrigin = new URL(originHeader);
      } catch {
        parsedOrigin = null;
      }

      const expectedProtocol = req.secure ? 'https:' : 'http:';
      const invalidOrigin = !parsedOrigin || !host;
      const hostMismatch = !invalidOrigin && parsedOrigin.host !== host;
      const protocolMismatch = !invalidOrigin && !hostMismatch && parsedOrigin.protocol !== expectedProtocol;

      if (invalidOrigin || hostMismatch || protocolMismatch) {
        let reason = 'origin host mismatch';
        if (invalidOrigin) {
          reason = 'invalid origin header';
        } else if (protocolMismatch) {
          reason = 'origin protocol mismatch';
        }

        recordAuditEvent(db, logger, {
          eventType: 'ORIGIN_CHECK_FAILED',
          ipAddress: req.ip,
          targetType: 'route',
          outcome: 'blocked',
          details: {
            method: req.method,
            path: req.path || '/',
            reason
          }
        });
        next(
          new AppError(403, 'Solicitud de origen cruzado no permitida.', {
            code: 'ORIGIN_FORBIDDEN'
          })
        );
        return;
      }
    }

    next();
  }

  return Object.freeze({
    requireCsrf,
    requireSameOrigin
  });
}

module.exports = {
  ensureCsrfToken,
  createCsrfProtection
};
