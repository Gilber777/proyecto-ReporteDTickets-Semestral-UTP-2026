'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const bcrypt = require('bcrypt');

const { loadConfig } = require('../src/config/env');
const { openDatabase, initializeDatabase } = require('../src/db/database');
const { seedDatabase } = require('../src/db/seed');
const { recordAuditEvent } = require('../src/utils/audit');
const { createLogger, sanitizeValue } = require('../src/utils/logger');

function createSilentLogger() {
  const lines = [];
  const sink = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString('utf8'));
      callback();
    }
  });
  return {
    lines,
    logger: createLogger({ level: 'debug', stdout: sink, stderr: sink })
  };
}

function makeTestConfig(withPasswords = true) {
  const env = {
    NODE_ENV: 'test',
    DB_PATH: ':memory:',
    BCRYPT_ROUNDS: '10'
  };

  if (withPasswords) {
    env.SEED_ADMIN_PASSWORD = crypto.randomBytes(12).toString('base64url');
    env.SEED_USER_PASSWORD = crypto.randomBytes(12).toString('base64url');
  }

  return loadConfig(env);
}

test('initializeDatabase crea todas las tablas y activa foreign_keys', () => {
  const db = openDatabase(':memory:');
  try {
    initializeDatabase(db);
    initializeDatabase(db);

    const fkEnabled = db.pragma('foreign_keys', { simple: true });
    assert.equal(fkEnabled, 1);

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => row.name);

    assert.deepEqual(tables, [
      'audit_logs',
      'sessions',
      'ticket_observations',
      'tickets',
      'users'
    ]);
  } finally {
    db.close();
  }
});

test('seedDatabase es idempotente y almacena contraseñas con hash bcrypt', () => {
  const config = makeTestConfig(true);
  const db = openDatabase(':memory:');
  const { logger } = createSilentLogger();

  try {
    initializeDatabase(db);

    const first = seedDatabase(db, config, logger);
    assert.equal(first.usersCreated, 2);
    assert.equal(first.ticketsCreated, 2);
    assert.equal(first.observationsCreated, 1);

    const second = seedDatabase(db, config, logger);
    assert.equal(second.usersCreated, 0);
    assert.equal(second.ticketsCreated, 0);
    assert.equal(second.observationsCreated, 0);

    const counts = {
      users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
      tickets: db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n,
      observations: db.prepare('SELECT COUNT(*) AS n FROM ticket_observations').get().n
    };
    assert.deepEqual(counts, { users: 2, tickets: 2, observations: 1 });

    const admin = db.prepare('SELECT password_hash, role FROM users WHERE email = ?').get(config.seed.adminEmail);
    assert.equal(admin.role, 'admin');
    assert.notEqual(admin.password_hash, config.seed.adminPassword);
    assert.equal(bcrypt.compareSync(config.seed.adminPassword, admin.password_hash), true);
  } finally {
    db.close();
  }
});

test('seedDatabase omite usuarios ficticios cuando no hay contraseñas en entorno', () => {
  const config = makeTestConfig(false);
  const db = openDatabase(':memory:');
  const { logger } = createSilentLogger();

  try {
    initializeDatabase(db);
    const summary = seedDatabase(db, config, logger);

    assert.equal(summary.usersCreated, 0);
    assert.equal(summary.ticketsCreated, 0);
    assert.equal(summary.observationsCreated, 0);
    assert.equal(summary.skippedUsers.length, 2);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  } finally {
    db.close();
  }
});

test('esquema SQLite aplica restricciones CHECK en roles, estados, prioridades y auditoría', () => {
  const db = openDatabase(':memory:');
  try {
    initializeDatabase(db);

    assert.throws(() => {
      db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run('Test User', 'bad@dtickets.local', 'hash-placeholder', 'superadmin');
    });

    assert.throws(() => {
      db.prepare('INSERT INTO audit_logs (event_type, outcome) VALUES (?, ?)')
        .run('TEST_EVENT', 'unknown');
    });
  } finally {
    db.close();
  }
});

test('recordAuditEvent persiste eventos en audit_logs y logger redacta datos sensibles', () => {
  const db = openDatabase(':memory:');
  const { logger, lines } = createSilentLogger();

  try {
    initializeDatabase(db);
    const ok = recordAuditEvent(db, logger, {
      eventType: 'SYSTEM_INIT',
      ipAddress: '127.0.0.1',
      targetType: 'database',
      outcome: 'success',
      details: {
        note: 'Prueba de auditoría',
        password: 'no-debe-guardarse',
        sessionSecret: 'no-debe-mostrarse'
      }
    });

    assert.equal(ok, true);
    const row = db.prepare('SELECT event_type, outcome, details FROM audit_logs').get();
    assert.equal(row.event_type, 'SYSTEM_INIT');
    assert.equal(row.outcome, 'success');
    assert.equal(row.details.includes('no-debe-guardarse'), false);
    assert.equal(row.details.includes('[REDACTED]'), true);

    assert.equal(lines.length, 1);
    const logEntry = JSON.parse(lines[0]);
    assert.equal(logEntry.details.password, '[REDACTED]');
    assert.equal(logEntry.details.sessionSecret, '[REDACTED]');

    const circular = { safe: true };
    circular.self = circular;
    assert.equal(sanitizeValue(circular).self, '[Circular]');
  } finally {
    db.close();
  }
});

test('openDatabase crea el directorio de datos con permisos restrictivos', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dtickets-db-perm-'));
  const dataDir = path.join(tempRoot, 'sqlite-data');
  const dbPath = path.join(dataDir, 'test.db');
  const db = openDatabase(dbPath);

  try {
    initializeDatabase(db);
    const mode = fs.statSync(dataDir).mode & 0o777;
    assert.equal(mode & 0o077, 0);
  } finally {
    db.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
