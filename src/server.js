'use strict';

const { loadConfig } = require('./config/env');
const { createLogger } = require('./utils/logger');
const { openDatabase, initializeDatabase } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { SqliteSessionStore } = require('./session/sqliteSessionStore');
const { createApp } = require('./app');

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10000;

function startServer(overrides = {}) {
  const resolveConfig = overrides.loadConfig || loadConfig;
  const makeLogger = overrides.createLogger || createLogger;
  const openDb = overrides.openDatabase || openDatabase;
  const initDb = overrides.initializeDatabase || initializeDatabase;
  const seedDb = overrides.seedDatabase || seedDatabase;
  const makeApp = overrides.createApp || createApp;
  const makeSessionStore = overrides.createSessionStore || ((options) => new SqliteSessionStore(options));
  const processRef = overrides.processRef || process;
  const shutdownTimeoutMs = overrides.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;

  const config = resolveConfig();
  const logger = makeLogger({ level: config.logLevel });
  const db = openDb(config.dbPath);

  let dbClosed = false;
  let isShuttingDown = false;
  let server = null;
  let sessionStore = null;

  function closeDbOnce() {
    if (sessionStore && typeof sessionStore.stopCleanup === 'function') {
      sessionStore.stopCleanup();
    }
    if (dbClosed || !db) {
      return;
    }
    dbClosed = true;
    try {
      db.close();
      logger.info('Conexión a base de datos cerrada.');
    } catch (error) {
      logger.error('Error al cerrar la base de datos.', { error });
    }
  }

  function shutdown(signal) {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    logger.info('Cerrando servidor de forma controlada.', { signal });

    const forceTimer = setTimeout(() => {
      logger.error('Tiempo límite de apagado alcanzado; forzando cierre.', { signal });
      if (server && typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      closeDbOnce();
      processRef.exit(1);
    }, shutdownTimeoutMs);

    if (typeof forceTimer.unref === 'function') {
      forceTimer.unref();
    }

    if (!server) {
      clearTimeout(forceTimer);
      closeDbOnce();
      processRef.exit(0);
      return;
    }

    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }

    server.close((closeError) => {
      clearTimeout(forceTimer);
      if (closeError) {
        logger.error('Error al cerrar el servidor HTTP.', { error: closeError });
      }
      closeDbOnce();
      processRef.exit(closeError ? 1 : 0);
    });
  }

  let app;
  try {
    initDb(db);
    seedDb(db, config, logger);
    sessionStore = makeSessionStore({ db });
    app = makeApp({ db, config, logger, sessionStore });
  } catch (error) {
    logger.error('Error al inicializar DTickets; cerrando recursos.', { error });
    closeDbOnce();
    throw error;
  }

  server = app.listen(config.port, () => {
    logger.info('Servidor DTickets iniciado.', {
      port: config.port,
      nodeEnv: config.nodeEnv
    });
  });

  server.on('error', (error) => {
    logger.error('Error en el servidor HTTP.', { error });
    closeDbOnce();
    if (!isShuttingDown) {
      isShuttingDown = true;
      processRef.exit(1);
    }
  });

  const onSigint = () => shutdown('SIGINT');
  const onSigterm = () => shutdown('SIGTERM');

  processRef.on('SIGINT', onSigint);
  processRef.on('SIGTERM', onSigterm);

  return { server, db, shutdown };
}

if (require.main === module) {
  startServer();
}

module.exports = {
  startServer,
  DEFAULT_SHUTDOWN_TIMEOUT_MS
};
