'use strict';

const { validateRegisterInput, validateLoginInput } = require('../../utils/validators');
const { recordAuditEvent } = require('../../utils/audit');
const { ensureCsrfToken } = require('../../middleware/csrf');

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function createAuthController({ authService, db, logger, sessionCookieName, cookieClearOptions }) {
  return Object.freeze({
    async register(req, res, next) {
      try {
        const input = validateRegisterInput(req.body);
        const user = await authService.register(input);

        recordAuditEvent(db, logger, {
          eventType: 'AUTH_REGISTER_SUCCESS',
          userId: user.id,
          ipAddress: req.ip,
          targetType: 'user',
          targetId: user.id,
          outcome: 'success'
        });

        res.status(201).json({ user });
      } catch (error) {
        if (error && (error.code === 'EMAIL_TAKEN' || error.code === 'VALIDATION_ERROR' || error.code === 'WEAK_PASSWORD')) {
          recordAuditEvent(db, logger, {
            eventType: 'AUTH_REGISTER_FAILED',
            ipAddress: req.ip,
            targetType: 'user',
            outcome: 'failure',
            details: { reason: error.code }
          });
        }
        next(error);
      }
    },

    async login(req, res, next) {
      try {
        const input = validateLoginInput(req.body);
        const user = await authService.verifyCredentials(input);

        // Regenera el ID de sesión para prevenir session fixation.
        await regenerateSession(req);
        req.session.userId = user.id;
        const csrfToken = ensureCsrfToken(req);
        await saveSession(req);

        recordAuditEvent(db, logger, {
          eventType: 'AUTH_LOGIN_SUCCESS',
          userId: user.id,
          ipAddress: req.ip,
          targetType: 'user',
          targetId: user.id,
          outcome: 'success'
        });

        res.status(200).json({ user, csrfToken });
      } catch (error) {
        if (error && (error.code === 'INVALID_CREDENTIALS' || error.code === 'VALIDATION_ERROR')) {
          recordAuditEvent(db, logger, {
            eventType: 'AUTH_LOGIN_FAILED',
            ipAddress: req.ip,
            targetType: 'user',
            outcome: 'failure',
            details: { reason: error.code }
          });
        }
        next(error);
      }
    },

    async logout(req, res, next) {
      const userId = req.currentUser ? req.currentUser.id : null;
      try {
        await destroySession(req);
        res.clearCookie(sessionCookieName, cookieClearOptions);

        recordAuditEvent(db, logger, {
          eventType: 'AUTH_LOGOUT',
          userId,
          ipAddress: req.ip,
          targetType: 'user',
          targetId: userId,
          outcome: 'success'
        });

        res.status(200).json({ ok: true });
      } catch (error) {
        next(error);
      }
    },

    me(req, res) {
      const csrfToken = ensureCsrfToken(req);
      res.status(200).json({
        user: req.currentUser,
        csrfToken
      });
    }
  });
}

module.exports = {
  createAuthController
};
