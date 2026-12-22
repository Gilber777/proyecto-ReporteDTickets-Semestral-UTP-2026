'use strict';

class AppError extends Error {
  constructor(statusCode, publicMessage, options = {}) {
    super(options.internalMessage || publicMessage);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.publicMessage = publicMessage;
    this.code = options.code || 'APP_ERROR';
    this.isOperational = true;

    if (options.cause) {
      this.cause = options.cause;
    }

    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = {
  AppError
};
