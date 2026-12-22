'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Writable } = require('node:stream');

const { startServer } = require('../src/server');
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

function createFakeProcess() {
  const emitter = new EventEmitter();
  const exitCodes = [];
  emitter.exit = (code) => {
    exitCodes.push(code);
  };
  return { processRef: emitter, exitCodes };
}

test('startServer cierra la base de datos cuando falla initializeDatabase o seedDatabase', () => {
  for (const failingStage of ['init', 'seed']) {
    let closeCalls = 0;
    const { logger } = createCaptureLogger();
    const { processRef } = createFakeProcess();
    const fakeDb = {
      close() {
        closeCalls += 1;
      }
    };

    assert.throws(() => {
      startServer({
        loadConfig: () => ({ port: 0, nodeEnv: 'test', dbPath: ':memory:', logLevel: 'debug' }),
        createLogger: () => logger,
        openDatabase: () => fakeDb,
        initializeDatabase: () => {
          if (failingStage === 'init') {
            throw new Error('init-failure');
          }
        },
        seedDatabase: () => {
          if (failingStage === 'seed') {
            throw new Error('seed-failure');
          }
        },
        createSessionStore: () => ({ stopCleanup: () => {} }),
        createApp: () => ({ listen: () => new EventEmitter() }),
        processRef
      });
    }, new RegExp(`${failingStage}-failure`));

    assert.equal(closeCalls, 1, `db.close debe ejecutarse una vez cuando falla ${failingStage}`);
  }
});

test('startServer maneja errores del servidor HTTP y cierra la base de datos', () => {
  let closeCalls = 0;
  const { logger, entries } = createCaptureLogger();
  const { processRef, exitCodes } = createFakeProcess();
  const fakeServer = new EventEmitter();
  const fakeDb = {
    close() {
      closeCalls += 1;
    }
  };

  startServer({
    loadConfig: () => ({ port: 0, nodeEnv: 'test', dbPath: ':memory:', logLevel: 'debug' }),
    createLogger: () => logger,
    openDatabase: () => fakeDb,
    initializeDatabase: () => {},
    seedDatabase: () => {},
    createSessionStore: () => ({ stopCleanup: () => {} }),
    createApp: () => ({
      listen: (_port, cb) => {
        cb();
        return fakeServer;
      }
    }),
    processRef
  });

  fakeServer.emit('error', new Error('EADDRINUSE'));

  assert.equal(closeCalls, 1);
  assert.deepEqual(exitCodes, [1]);
  assert.equal(entries.some((entry) => entry.message === 'Error en el servidor HTTP.'), true);
});

test('shutdown no se ejecuta dos veces ante múltiples señales SIGINT/SIGTERM', () => {
  let serverCloseCalls = 0;
  let idleCloseCalls = 0;
  let dbCloseCalls = 0;
  const { logger } = createCaptureLogger();
  const { processRef, exitCodes } = createFakeProcess();
  const fakeServer = new EventEmitter();
  fakeServer.closeIdleConnections = () => {
    idleCloseCalls += 1;
  };
  fakeServer.close = (cb) => {
    serverCloseCalls += 1;
    cb();
  };
  const fakeDb = {
    close() {
      dbCloseCalls += 1;
    }
  };

  startServer({
    loadConfig: () => ({ port: 0, nodeEnv: 'test', dbPath: ':memory:', logLevel: 'debug' }),
    createLogger: () => logger,
    openDatabase: () => fakeDb,
    initializeDatabase: () => {},
    seedDatabase: () => {},
    createSessionStore: () => ({ stopCleanup: () => {} }),
    createApp: () => ({
      listen: () => fakeServer
    }),
    processRef,
    shutdownTimeoutMs: 500
  });

  processRef.emit('SIGINT');
  processRef.emit('SIGTERM');
  processRef.emit('SIGINT');

  assert.equal(serverCloseCalls, 1);
  assert.equal(idleCloseCalls, 1);
  assert.equal(dbCloseCalls, 1);
  assert.deepEqual(exitCodes, [0]);
});

test('shutdown fuerza cierre y libera BD si server.close supera el límite de tiempo', async () => {
  let forceCloseAllCalls = 0;
  let dbCloseCalls = 0;
  const { logger } = createCaptureLogger();
  const { processRef, exitCodes } = createFakeProcess();
  const fakeServer = new EventEmitter();
  fakeServer.closeAllConnections = () => {
    forceCloseAllCalls += 1;
  };
  fakeServer.close = () => {
    // Simula conexión bloqueada que nunca completa server.close.
  };
  const fakeDb = {
    close() {
      dbCloseCalls += 1;
    }
  };

  const { shutdown } = startServer({
    loadConfig: () => ({ port: 0, nodeEnv: 'test', dbPath: ':memory:', logLevel: 'debug' }),
    createLogger: () => logger,
    openDatabase: () => fakeDb,
    initializeDatabase: () => {},
    seedDatabase: () => {},
    createSessionStore: () => ({ stopCleanup: () => {} }),
    createApp: () => ({
      listen: () => fakeServer
    }),
    processRef,
    shutdownTimeoutMs: 30
  });

  shutdown('SIGTERM');
  shutdown('SIGINT');

  await new Promise((resolve) => {
    setTimeout(resolve, 60);
  });

  assert.equal(forceCloseAllCalls, 1);
  assert.equal(dbCloseCalls, 1);
  assert.deepEqual(exitCodes, [1]);
});
