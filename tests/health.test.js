'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Writable } = require('node:stream');
const express = require('express');
const request = require('supertest');

const { openDatabase, initializeDatabase } = require('../src/db/database');
const { createApp } = require('../src/app');
const { createErrorHandler } = require('../src/middleware/errorHandler');
const { createLogger } = require('../src/utils/logger');

function createCaptureLogger() {
  const entries = [];
  const sink = new Writable({
    write(chunk, _encoding, callback) {
      entries.push(JSON.parse(chunk.toString('utf8')));
      callback();
    }
  });
  return {
    entries,
    logger: createLogger({ level: 'debug', stdout: sink, stderr: sink })
  };
}

test('GET /healthz devuelve 200 cuando SQLite responde y oculta x-powered-by', async () => {
  const db = openDatabase(':memory:');
  const { logger } = createCaptureLogger();

  try {
    initializeDatabase(db);
    const app = createApp({ db, logger });
    const res = await request(app).get('/healthz');

    assert.equal(res.status, 200);
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'up');
    assert.equal(typeof res.body.timestamp, 'string');
  } finally {
    db.close();
  }
});

test('GET /health responde igual que /healthz', async () => {
  const db = openDatabase(':memory:');
  const { logger } = createCaptureLogger();

  try {
    initializeDatabase(db);
    const res = await request(createApp({ db, logger })).get('/health');

    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.headers['cache-control'], 'no-store');
  } finally {
    db.close();
  }
});

test('GET /healthz devuelve 503 sin filtrar detalles cuando SQLite está cerrada', async () => {
  const db = openDatabase(':memory:');
  const { logger } = createCaptureLogger();
  initializeDatabase(db);

  const app = createApp({
    db,
    logger,
    config: { sessionSecret: crypto.randomBytes(32).toString('base64url'), bcryptRounds: 10 }
  });
  db.close();

  const res = await request(app).get('/healthz');

  assert.equal(res.status, 503);
  assert.deepEqual(Object.keys(res.body).sort(), ['database', 'status', 'timestamp']);
  assert.equal(res.body.status, 'error');
  assert.equal(res.body.database, 'down');
});

test('rutas inexistentes devuelven 404 genérico sin stack trace ni query string en logs', async () => {
  const db = openDatabase(':memory:');
  const { logger, entries } = createCaptureLogger();

  try {
    initializeDatabase(db);
    const app = createApp({
      db,
      logger,
      config: { sessionSecret: crypto.randomBytes(32).toString('base64url'), bcryptRounds: 10 }
    });
    const res = await request(app).get('/ruta-que-no-existe?token=secreto-123&email=test@example.com');

    assert.equal(res.status, 404);
    assert.deepEqual(res.body, {
      error: {
        code: 'NOT_FOUND',
        message: 'Recurso no encontrado.'
      }
    });
    assert.equal(entries.length, 1);
    assert.equal(entries[0].path, '/ruta-que-no-existe');
    assert.equal(JSON.stringify(entries[0]).includes('secreto-123'), false);
    assert.equal(JSON.stringify(entries[0]).includes('test@example.com'), false);
  } finally {
    db.close();
  }
});

test('JSON inválido devuelve 400 genérico', async () => {
  const db = openDatabase(':memory:');
  const { logger } = createCaptureLogger();

  try {
    initializeDatabase(db);
    const app = createApp({ db, logger });
    const res = await request(app)
      .post('/healthz')
      .set('Content-Type', 'application/json')
      .send('{json-invalido');

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  } finally {
    db.close();
  }
});

test('errorHandler oculta errores internos y los registra en el logger del servidor', async () => {
  const { logger, entries } = createCaptureLogger();
  const app = express();

  app.get('/boom', () => {
    throw new Error('SQLITE_ERROR: detalle interno sensible');
  });
  app.use(createErrorHandler(logger));

  const res = await request(app).get('/boom');

  assert.equal(res.status, 500);
  assert.deepEqual(res.body, {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Error interno del servidor.'
    }
  });
  assert.equal(JSON.stringify(res.body).includes('SQLITE_ERROR'), false);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].level, 'error');
  assert.equal(entries[0].error.message, 'SQLITE_ERROR: detalle interno sensible');
});
