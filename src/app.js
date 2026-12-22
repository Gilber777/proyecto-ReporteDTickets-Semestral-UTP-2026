'use strict';

const express = require('express');
const { isDatabaseHealthy } = require('./db/database');
const { notFoundHandler, createErrorHandler } = require('./middleware/errorHandler');

function createApp({ db, logger }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/healthz', (_req, res) => {
    const healthy = isDatabaseHealthy(db);
    const statusCode = healthy ? 200 : 503;

    res.status(statusCode).json({
      status: healthy ? 'ok' : 'error',
      database: healthy ? 'up' : 'down',
      timestamp: new Date().toISOString()
    });
  });

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}

module.exports = {
  createApp
};
