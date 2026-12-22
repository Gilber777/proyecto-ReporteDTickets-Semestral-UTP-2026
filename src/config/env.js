'use strict';

const path = require('node:path');

const VALID_NODE_ENVS = new Set(['development', 'test', 'production']);
const VALID_LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);
const MIN_SESSION_SECRET_LENGTH = 32;
const MIN_SEED_PASSWORD_LENGTH = 10;

function parseIntegerInRange(rawValue, fallback, min, max, varName) {
  if (rawValue === undefined || rawValue === '') {
    return fallback;
  }

  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isInteger(parsed) || String(parsed) !== String(rawValue).trim() || parsed < min || parsed > max) {
    throw new Error(`La variable de entorno ${varName} debe ser un entero entre ${min} y ${max}.`);
  }

  return parsed;
}

function normalizeOptionalPassword(rawValue, varName) {
  if (rawValue === undefined || rawValue === '') {
    return null;
  }

  if (rawValue.trim().length < MIN_SEED_PASSWORD_LENGTH) {
    throw new Error(
      `La variable de entorno ${varName} debe tener al menos ${MIN_SEED_PASSWORD_LENGTH} caracteres no vacíos.`
    );
  }

  return rawValue;
}

function normalizeSeedName(rawValue, fallback, varName) {
  if (rawValue === undefined || rawValue === '') {
    return fallback;
  }

  const trimmed = rawValue.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    throw new Error(
      `La variable de entorno ${varName} debe tener entre 2 y 100 caracteres.`
    );
  }

  return trimmed;
}

function loadConfig(env = process.env) {
  const nodeEnv = (env.NODE_ENV || 'development').trim();
  if (!VALID_NODE_ENVS.has(nodeEnv)) {
    throw new Error(`NODE_ENV inválido: "${nodeEnv}". Valores permitidos: development, test, production.`);
  }

  const logLevel = (env.LOG_LEVEL || 'info').trim();
  if (!VALID_LOG_LEVELS.has(logLevel)) {
    throw new Error(`LOG_LEVEL inválido: "${logLevel}". Valores permitidos: debug, info, warn, error.`);
  }

  const port = parseIntegerInRange(env.PORT, 3000, 1, 65535, 'PORT');
  const bcryptRounds = parseIntegerInRange(env.BCRYPT_ROUNDS, 12, 10, 14, 'BCRYPT_ROUNDS');

  const rawDbPath = env.DB_PATH && env.DB_PATH.trim() !== ''
    ? env.DB_PATH.trim()
    : path.join('data', 'dtickets.db');
  const dbPath = rawDbPath === ':memory:' ? ':memory:' : path.resolve(process.cwd(), rawDbPath);

  const sessionSecret = env.SESSION_SECRET && env.SESSION_SECRET.trim() !== ''
    ? env.SESSION_SECRET
    : null;

  if (nodeEnv === 'production') {
    if (!sessionSecret || sessionSecret.length < MIN_SESSION_SECRET_LENGTH) {
      throw new Error(
        `En producción SESSION_SECRET es obligatoria y debe tener al menos ${MIN_SESSION_SECRET_LENGTH} caracteres.`
      );
    }
  } else if (sessionSecret !== null && sessionSecret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error(
      `SESSION_SECRET debe tener al menos ${MIN_SESSION_SECRET_LENGTH} caracteres.`
    );
  }

  return Object.freeze({
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port,
    dbPath,
    sessionSecret,
    bcryptRounds,
    logLevel,
    seed: Object.freeze({
      adminName: normalizeSeedName(env.SEED_ADMIN_NAME, 'Admin Soporte', 'SEED_ADMIN_NAME'),
      adminEmail: (env.SEED_ADMIN_EMAIL || 'admin@dtickets.local').trim().toLowerCase(),
      adminPassword: normalizeOptionalPassword(env.SEED_ADMIN_PASSWORD, 'SEED_ADMIN_PASSWORD'),
      userName: normalizeSeedName(env.SEED_USER_NAME, 'Usuario Demo', 'SEED_USER_NAME'),
      userEmail: (env.SEED_USER_EMAIL || 'usuario@dtickets.local').trim().toLowerCase(),
      userPassword: normalizeOptionalPassword(env.SEED_USER_PASSWORD, 'SEED_USER_PASSWORD')
    })
  });
}

module.exports = {
  loadConfig,
  MIN_SESSION_SECRET_LENGTH,
  MIN_SEED_PASSWORD_LENGTH
};
