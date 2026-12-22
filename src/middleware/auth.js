'use strict';

const { AppError } = require('../utils/errors');
const { recordAuditEvent } = require('../utils/audit');

function createAuthMiddleware({ db, logger, sessionCookieName, cookieClearOptions }) {
  const findUserById = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?');

  function requireAuth(req, res, next) {
    const sessionUserId = req.session ? req.session.userId : null;

    if (!Number.isInteger(sessionUserId) || sessionUserId <= 0) {
      recordAuditEvent(db, logger, {
        eventType: 'ACCESS_DENIED_UNAUTHENTICATED',
        ipAddress: req.ip,
        targetType: 'route',
        outcome: 'failure',
        details: {
          method: req.method,
          path: req.path || '/'
        }
      });

      next(
        new AppError(401, 'Debes iniciar sesión para acceder a este recurso.', {
          code: 'AUTH_REQUIRED'
        })
      );
      return;
    }

    const user = findUserById.get(sessionUserId);
    if (!user) {
      recordAuditEvent(db, logger, {
        eventType: 'ACCESS_DENIED_INVALID_USER',
        userId: sessionUserId,
        ipAddress: req.ip,
        targetType: 'user',
        targetId: sessionUserId,
        outcome: 'failure',
        details: {
          method: req.method,
          path: req.path || '/'
        }
      });

      req.session.destroy(() => {
        if (sessionCookieName) {
          res.clearCookie(sessionCookieName, cookieClearOptions);
        }
        next(
          new AppError(401, 'La sesión ya no es válida.', {
            code: 'AUTH_REQUIRED'
          })
        );
      });
      return;
    }

    // Siempre leemos el rol actual desde BD para evitar privilegios obsoletos en sesión.
    req.currentUser = Object.freeze({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    });

    next();
  }

  function requireRole(...allowedRoles) {
    const allowedSet = new Set(allowedRoles);

    return function roleGuard(req, _res, next) {
      if (!req.currentUser) {
        next(
          new AppError(401, 'Debes iniciar sesión para acceder a este recurso.', {
            code: 'AUTH_REQUIRED'
          })
        );
        return;
      }

      if (!allowedSet.has(req.currentUser.role)) {
        recordAuditEvent(db, logger, {
          eventType: 'ACCESS_DENIED_FORBIDDEN',
          userId: req.currentUser.id,
          ipAddress: req.ip,
          targetType: 'route',
          outcome: 'blocked',
          details: {
            method: req.method,
            path: req.path || '/',
            role: req.currentUser.role,
            requiredRoles: allowedRoles
          }
        });

        next(
          new AppError(403, 'No tienes permisos para realizar esta acción.', {
            code: 'FORBIDDEN'
          })
        );
        return;
      }

      next();
    };
  }

  return Object.freeze({
    requireAuth,
    requireRole
  });
}

module.exports = {
  createAuthMiddleware
};
