'use strict';

const { sanitizeValue, safeJsonStringify } = require('./logger');

const VALID_OUTCOMES = new Set(['success', 'failure', 'blocked']);
const MAX_DETAILS_LENGTH = 1000;

function normalizePositiveInteger(value) {
  return Number.isInteger(value) && value > 0 ? value : null;
}

function formatDetails(details) {
  if (details === undefined || details === null) {
    return { dbDetails: null, logDetails: undefined };
  }

  const sanitized = sanitizeValue(details);

  if (typeof sanitized === 'string') {
    const truncated = sanitized.slice(0, MAX_DETAILS_LENGTH);
    return { dbDetails: truncated, logDetails: truncated };
  }

  const serialized = safeJsonStringify(sanitized);
  if (serialized.length <= MAX_DETAILS_LENGTH) {
    return { dbDetails: serialized, logDetails: sanitized };
  }

  // Garantiza JSON válido incluso cuando excede el límite máximo.
  const summary = {
    truncated: true,
    originalLength: serialized.length
  };
  return {
    dbDetails: JSON.stringify(summary),
    logDetails: summary
  };
}

function resolveLogLevel(persisted, outcome) {
  if (!persisted) {
    return 'error';
  }
  return outcome === 'success' ? 'info' : 'warn';
}

function recordAuditEvent(db, logger, event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    if (logger) {
      logger.error('Evento de auditoría inválido recibido.', {
        eventType: 'INVALID_AUDIT_EVENT',
        outcome: 'failure',
        persisted: false
      });
    }
    return false;
  }

  const outcome = VALID_OUTCOMES.has(event.outcome) ? event.outcome : 'failure';
  const eventType = String(event.eventType || 'UNKNOWN_EVENT').slice(0, 80);
  const userId = normalizePositiveInteger(event.userId);
  const ipAddress = event.ipAddress ? String(event.ipAddress).slice(0, 64) : null;
  const targetType = event.targetType ? String(event.targetType).slice(0, 40) : null;
  const targetId = normalizePositiveInteger(event.targetId);
  const { dbDetails, logDetails } = formatDetails(event.details);

  let persisted = false;
  try {
    const stmt = db.prepare(`
      INSERT INTO audit_logs (
        event_type,
        user_id,
        ip_address,
        target_type,
        target_id,
        outcome,
        details
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(eventType, userId, ipAddress, targetType, targetId, outcome, dbDetails);
    persisted = true;
  } catch (error) {
    if (logger) {
      logger.error('No se pudo persistir el evento en audit_logs.', {
        eventType,
        outcome,
        persisted: false,
        error
      });
    }
  }

  if (logger) {
    const level = resolveLogLevel(persisted, outcome);
    const payload = {
      eventType,
      userId,
      ipAddress,
      targetType,
      targetId,
      outcome,
      persisted
    };
    if (logDetails !== undefined) {
      payload.details = logDetails;
    }
    logger[level]('audit_event', payload);
  }

  return persisted;
}

module.exports = {
  recordAuditEvent,
  formatDetails,
  MAX_DETAILS_LENGTH
};
