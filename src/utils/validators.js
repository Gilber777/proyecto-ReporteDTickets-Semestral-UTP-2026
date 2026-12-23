'use strict';

const { AppError } = require('./errors');

const TICKET_STATUSES = Object.freeze(['open', 'in_progress', 'resolved', 'closed']);
const TICKET_PRIORITIES = Object.freeze(['low', 'medium', 'high', 'critical']);

const TICKET_STATUS_SET = new Set(TICKET_STATUSES);
const TICKET_PRIORITY_SET = new Set(TICKET_PRIORITIES);

// Las etiquetas del dominio excluyen el punto: no hay ambigüedad ni backtracking (CWE-1333).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const POSITIVE_ID_PATTERN = /^[1-9]\d{0,15}$/;
const MAX_PASSWORD_BYTES = 72;

function ensurePlainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'El cuerpo de la solicitud debe ser un objeto JSON válido.', {
      code: 'VALIDATION_ERROR'
    });
  }
}

function validateStringField(value, fieldLabel, min, max, { trim = true } = {}) {
  if (typeof value !== 'string') {
    throw new AppError(400, `El campo ${fieldLabel} debe ser una cadena de texto.`, {
      code: 'VALIDATION_ERROR'
    });
  }

  const normalized = trim ? value.trim() : value;
  const effectiveLength = trim ? normalized.length : normalized.trim().length;

  if (effectiveLength === 0 || normalized.length < min || normalized.length > max) {
    throw new AppError(400, `El campo ${fieldLabel} debe tener entre ${min} y ${max} caracteres.`, {
      code: 'VALIDATION_ERROR'
    });
  }

  return normalized;
}

function validateEmail(rawEmail) {
  const email = validateStringField(rawEmail, 'correo electrónico', 5, 254).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new AppError(400, 'El correo electrónico no tiene un formato válido.', {
      code: 'VALIDATION_ERROR'
    });
  }
  return email;
}

function validatePasswordField(value, minLength) {
  if (typeof value !== 'string') {
    throw new AppError(400, 'El campo contraseña debe ser una cadena de texto.', {
      code: 'VALIDATION_ERROR'
    });
  }

  if (value.trim().length === 0 || value.length < minLength) {
    throw new AppError(400, `El campo contraseña debe tener al menos ${minLength} caracteres.`, {
      code: 'VALIDATION_ERROR'
    });
  }

  // bcrypt procesa únicamente los primeros 72 bytes UTF-8; rechazamos en lugar de truncar.
  if (Buffer.byteLength(value, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new AppError(400, `La contraseña no debe superar ${MAX_PASSWORD_BYTES} bytes.`, {
      code: 'VALIDATION_ERROR'
    });
  }

  return value;
}

function validateRegisterInput(body) {
  ensurePlainObject(body);

  const name = validateStringField(body.name, 'nombre', 2, 100);
  const email = validateEmail(body.email);
  const password = validatePasswordField(body.password, 10);

  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    throw new AppError(
      400,
      'La contraseña debe incluir al menos una minúscula, una mayúscula y un número.',
      { code: 'WEAK_PASSWORD' }
    );
  }

  // Nunca aceptamos `role` desde el cliente para evitar mass assignment.
  return { name, email, password };
}

function validateLoginInput(body) {
  ensurePlainObject(body);

  const email = validateStringField(body.email, 'correo electrónico', 1, 254).toLowerCase();
  const password = validatePasswordField(body.password, 1);

  return { email, password };
}

function validatePositiveId(rawId) {
  if (typeof rawId !== 'string' || !POSITIVE_ID_PATTERN.test(rawId)) {
    throw new AppError(400, 'El identificador proporcionado no es válido.', {
      code: 'INVALID_ID'
    });
  }
  return Number(rawId);
}

function validateCreateTicketInput(body) {
  ensurePlainObject(body);

  const title = validateStringField(body.title, 'título', 5, 120);
  const description = validateStringField(body.description, 'descripción', 10, 2000);

  let priority = 'medium';
  if (body.priority !== undefined) {
    if (typeof body.priority !== 'string' || !TICKET_PRIORITY_SET.has(body.priority)) {
      throw new AppError(400, 'La prioridad indicada no es válida.', {
        code: 'VALIDATION_ERROR'
      });
    }
    priority = body.priority;
  }

  // `user_id` y `status` inicial siempre los decide el servidor.
  return { title, description, priority };
}

function validateUpdateTicketInput(body) {
  ensurePlainObject(body);

  const updates = {};
  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !TICKET_STATUS_SET.has(body.status)) {
      throw new AppError(400, 'El estado indicado no es válido.', {
        code: 'VALIDATION_ERROR'
      });
    }
    updates.status = body.status;
  }

  if (body.priority !== undefined) {
    if (typeof body.priority !== 'string' || !TICKET_PRIORITY_SET.has(body.priority)) {
      throw new AppError(400, 'La prioridad indicada no es válida.', {
        code: 'VALIDATION_ERROR'
      });
    }
    updates.priority = body.priority;
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'Debes indicar al menos estado o prioridad para actualizar.', {
      code: 'VALIDATION_ERROR'
    });
  }

  return updates;
}

function validateTicketFilters(query) {
  const filters = {};
  if (!query || typeof query !== 'object') {
    return filters;
  }

  if (query.status !== undefined && query.status !== '') {
    if (typeof query.status !== 'string' || !TICKET_STATUS_SET.has(query.status)) {
      throw new AppError(400, 'El filtro de estado no es válido.', {
        code: 'VALIDATION_ERROR'
      });
    }
    filters.status = query.status;
  }

  if (query.priority !== undefined && query.priority !== '') {
    if (typeof query.priority !== 'string' || !TICKET_PRIORITY_SET.has(query.priority)) {
      throw new AppError(400, 'El filtro de prioridad no es válido.', {
        code: 'VALIDATION_ERROR'
      });
    }
    filters.priority = query.priority;
  }

  return filters;
}

function validateObservationInput(body) {
  ensurePlainObject(body);
  const note = validateStringField(body.note, 'observación', 2, 1000);
  return { note };
}

module.exports = {
  TICKET_STATUSES,
  TICKET_PRIORITIES,
  MAX_PASSWORD_BYTES,
  validateRegisterInput,
  validateLoginInput,
  validatePositiveId,
  validateCreateTicketInput,
  validateUpdateTicketInput,
  validateTicketFilters,
  validateObservationInput
};
