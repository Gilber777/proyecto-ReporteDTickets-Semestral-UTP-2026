'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');

const { openDatabase, initializeDatabase } = require('../src/db/database');
const { createLogger } = require('../src/utils/logger');
const { recordAuditEvent, MAX_DETAILS_LENGTH } = require('../src/utils/audit');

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

test('logger impide que meta sobrescriba timestamp, level y message', () => {
  const { logger, entries } = createCaptureLogger();

  logger.error('fallo-real', {
    timestamp: '1999-01-01T00:00:00.000Z',
    level: 'info',
    message: 'mensaje-falsificado',
    requestId: 'req-1'
  });

  assert.equal(entries.length, 1);
  assert.equal(entries[0].level, 'error');
  assert.equal(entries[0].message, 'fallo-real');
  assert.notEqual(entries[0].timestamp, '1999-01-01T00:00:00.000Z');
  assert.equal(entries[0].requestId, 'req-1');
});

test('logger redacta claves sensibles ampliadas, cadenas sensibles y evita falsos positivos', () => {
  const { logger, entries } = createCaptureLogger();

  logger.info('detalle password=mi-clave-en-texto Bearer eyJhbGciOi.test', {
    passwd: 'v1',
    pwd: 'v2',
    apiKey: 'v3',
    api_key: 'v4',
    'set-cookie': 'v5',
    'x-csrf-token': 'v6',
    authorization: 'v7',
    sessionId: 'v8',
    sid: 'v9',
    sess: 'v10',
    password_hash: 'v11',
    query: '/api/tickets?token=abc123&page=2',
    error: new Error('fallo con secret: "valor-oculto"'),
    assessment: 'valor-benigno',
    skippedUsers: ['a@dtickets.local']
  });

  assert.equal(entries.length, 1);
  const entry = entries[0];

  for (const key of [
    'passwd',
    'pwd',
    'apiKey',
    'api_key',
    'set-cookie',
    'x-csrf-token',
    'authorization',
    'sessionId',
    'sid',
    'sess',
    'password_hash'
  ]) {
    assert.equal(entry[key], '[REDACTED]', `La clave ${key} debe redactarse`);
  }

  assert.equal(entry.message.includes('mi-clave-en-texto'), false);
  assert.equal(entry.message.includes('eyJhbGciOi.test'), false);
  assert.equal(entry.query, '/api/tickets?token=[REDACTED]&page=2');
  assert.equal(entry.error.message.includes('valor-oculto'), false);
  assert.equal(entry.assessment, 'valor-benigno');
  assert.deepEqual(entry.skippedUsers, ['a@dtickets.local']);
});

test('logger serializa BigInt, Buffer, Map y Set sin lanzar excepciones', () => {
  const { logger, entries } = createCaptureLogger();

  logger.info('tipos-especiales', {
    rowid: BigInt('9007199254740993'),
    raw: Buffer.from('secreto-binario'),
    mapa: new Map([['token', 'oculto'], ['ok', 1]]),
    conjunto: new Set([BigInt(7), 'Bearer xyz123'])
  });

  assert.equal(entries.length, 1);
  assert.equal(entries[0].rowid, '9007199254740993');
  assert.equal(entries[0].raw, '[Buffer]');
  assert.deepEqual(entries[0].mapa, { token: '[REDACTED]', ok: 1 });
  assert.deepEqual(entries[0].conjunto, ['7', 'Bearer [REDACTED]']);
});

test('recordAuditEvent registra el evento en logger con persisted: false cuando falla SQLite', () => {
  const db = openDatabase(':memory:');
  const { logger, entries } = createCaptureLogger();
  initializeDatabase(db);
  db.close();

  const persisted = recordAuditEvent(db, logger, {
    eventType: 'LOGIN_FAILED',
    userId: -5,
    ipAddress: '127.0.0.1',
    targetType: 'user',
    targetId: 0,
    outcome: 'failure',
    details: {
      reason: 'credenciales inválidas',
      password: 'clave-que-no-debe-filtrarse'
    }
  });

  assert.equal(persisted, false);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].level, 'error');
  assert.equal(entries[0].persisted, false);

  const auditEntry = entries[1];
  assert.equal(auditEntry.message, 'audit_event');
  assert.equal(auditEntry.persisted, false);
  assert.equal(auditEntry.userId, null);
  assert.equal(auditEntry.targetId, null);
  assert.equal(auditEntry.details.password, '[REDACTED]');
  assert.equal(JSON.stringify(auditEntry).includes('clave-que-no-debe-filtrarse'), false);
});

test('recordAuditEvent sanitiza strings, maneja event inválido y evita truncar JSON inválido', () => {
  const db = openDatabase(':memory:');
  const { logger, entries } = createCaptureLogger();

  try {
    initializeDatabase(db);

    assert.equal(recordAuditEvent(db, logger, null), false);
    assert.equal(entries.at(-1).eventType, 'INVALID_AUDIT_EVENT');

    const okString = recordAuditEvent(db, logger, {
      eventType: 'STRING_DETAILS',
      outcome: 'success',
      details: 'Intento con password=mi-super-secreto y ?token=abc999'
    });
    assert.equal(okString, true);

    const rowStr = db.prepare('SELECT details FROM audit_logs WHERE event_type = ?').get('STRING_DETAILS');
    assert.equal(rowStr.details.includes('mi-super-secreto'), false);
    assert.equal(rowStr.details.includes('abc999'), false);
    assert.equal(entries.at(-1).persisted, true);

    const okLarge = recordAuditEvent(db, logger, {
      eventType: 'LARGE_DETAILS',
      outcome: 'success',
      details: {
        payload: 'x'.repeat(MAX_DETAILS_LENGTH + 250),
        apiKey: 'no-debe-aparecer'
      }
    });
    assert.equal(okLarge, true);

    const rowLarge = db.prepare('SELECT details FROM audit_logs WHERE event_type = ?').get('LARGE_DETAILS');
    const parsedLarge = JSON.parse(rowLarge.details);
    assert.equal(parsedLarge.truncated, true);
    assert.equal(typeof parsedLarge.originalLength, 'number');
    assert.equal(rowLarge.details.includes('no-debe-aparecer'), false);
  } finally {
    db.close();
  }
});
