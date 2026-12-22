'use strict';

const express = require('express');
const { noStoreHeaders } = require('../../middleware/securityHeaders');

function createAuthRouter({
  authController,
  requireAuth,
  requireCsrf,
  requireSameOrigin,
  loginLimiter,
  registerLimiter
}) {
  const router = express.Router();

  router.use(noStoreHeaders);

  router.post('/register', registerLimiter, requireSameOrigin, authController.register);
  router.post('/login', loginLimiter, requireSameOrigin, authController.login);
  router.post('/logout', requireAuth, requireCsrf, authController.logout);
  router.get('/me', requireAuth, authController.me);

  return router;
}

module.exports = {
  createAuthRouter
};
