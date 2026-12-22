'use strict';

const { loadConfig } = require('../config/env');
const { createLogger } = require('../utils/logger');
const { openDatabase, initializeDatabase } = require('./database');
const { seedDatabase } = require('./seed');

function run() {
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel });
  const db = openDatabase(config.dbPath);

  try {
    initializeDatabase(db);
    seedDatabase(db, config, logger);
    logger.info('Base de datos inicializada correctamente.');
  } finally {
    db.close();
  }
}

run();
