'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

function openDatabase(dbPath) {
  if (!dbPath || typeof dbPath !== 'string') {
    throw new Error('Se requiere una ruta válida para la base de datos SQLite.');
  }

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o700 });
  }

  const db = new Database(dbPath);
  try {
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');

    if (dbPath !== ':memory:') {
      db.pragma('journal_mode = WAL');
    }
  } catch (error) {
    db.close();
    throw error;
  }

  return db;
}

function initializeDatabase(db) {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);
}

function isDatabaseHealthy(db) {
  try {
    if (!db || !db.open) {
      return false;
    }
    const row = db.prepare('SELECT 1 AS ok').get();
    return Boolean(row && row.ok === 1);
  } catch {
    return false;
  }
}

module.exports = {
  openDatabase,
  initializeDatabase,
  isDatabaseHealthy,
  SCHEMA_PATH
};
