'use strict';

const { AppError } = require('../utils/errors');

function notFoundHandler(req, _res, next) {
  const safePath = req.path || '/';
  next(
    new AppError(404, 'Recurso no encontrado.', {
      code: 'NOT_FOUND',
      internalMessage: `Ruta no encontrada: ${req.method} ${safePath}`
    })
  );
}

// Express y body-parser marcan los errores del cliente con `status` 4xx
// (URL mal codificada, charset o Content-Encoding no soportado).
function getClientErrorStatus(err) {
  const status = err ? err.status : undefined;
  return Number.isInteger(status) && status >= 400 && status < 500 ? status : null;
}

function createErrorHandler(logger) {
  return function errorHandler(err, req, res, next) {
    if (res.headersSent) {
      next(err);
      return;
    }

    let statusCode = 500;
    let code = 'INTERNAL_ERROR';
    let publicMessage = 'Error interno del servidor.';

    if (err instanceof AppError && err.isOperational) {
      statusCode = err.statusCode;
      code = err.code;
      publicMessage = err.publicMessage;
    } else if (err && err.type === 'entity.parse.failed') {
      statusCode = 400;
      code = 'INVALID_JSON';
      publicMessage = 'El cuerpo de la solicitud no es JSON válido.';
    } else if (err && err.type === 'entity.too.large') {
      statusCode = 413;
      code = 'PAYLOAD_TOO_LARGE';
      publicMessage = 'La solicitud excede el tamaño máximo permitido.';
    } else if (getClientErrorStatus(err) !== null) {
      statusCode = getClientErrorStatus(err);
      code = 'BAD_REQUEST';
      publicMessage = 'La solicitud no es válida.';
    }

    if (logger) {
      const logLevel = statusCode >= 500 ? 'error' : 'warn';
      logger[logLevel]('request_error', {
        method: req.method,
        path: req.path || '/',
        ip: req.ip,
        statusCode,
        code,
        error: err
      });
    }

    res.status(statusCode).json({
      error: {
        code,
        message: publicMessage
      }
    });
  };
}

module.exports = {
  notFoundHandler,
  createErrorHandler
};
