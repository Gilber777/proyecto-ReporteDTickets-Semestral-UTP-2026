'use strict';

const express = require('express');
const { noStoreHeaders } = require('../../middleware/securityHeaders');

function createTicketsRouter({
  ticketsController,
  requireAuth,
  requireRole,
  requireCsrf
}) {
  const router = express.Router();

  router.use(noStoreHeaders);
  router.use(requireAuth);

  router.get('/stats', requireRole('admin'), ticketsController.stats);
  router.get('/', ticketsController.list);
  router.get('/:id', ticketsController.getById);
  router.post('/', requireCsrf, ticketsController.create);
  router.patch('/:id', requireRole('admin'), requireCsrf, ticketsController.update);
  router.post('/:id/observations', requireRole('admin'), requireCsrf, ticketsController.addObservation);

  return router;
}

module.exports = {
  createTicketsRouter
};
