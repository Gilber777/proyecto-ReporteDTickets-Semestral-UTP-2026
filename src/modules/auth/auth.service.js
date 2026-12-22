'use strict';

const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { AppError } = require('../../utils/errors');

function createAuthService({ authRepository, bcryptRounds = 12 }) {
  let dummyHashPromise = null;

  function getDummyHash() {
    if (!dummyHashPromise) {
      const randomValue = crypto.randomBytes(32).toString('hex');
      dummyHashPromise = bcrypt.hash(randomValue, bcryptRounds);
    }
    return dummyHashPromise;
  }

  return Object.freeze({
    async register({ name, email, password }) {
      const existing = authRepository.findByEmail(email);
      if (existing) {
        throw new AppError(409, 'No se pudo completar el registro con ese correo electrónico.', {
          code: 'EMAIL_TAKEN',
          internalMessage: 'Intento de registro con correo ya existente.'
        });
      }

      const passwordHash = await bcrypt.hash(password, bcryptRounds);

      try {
        // El registro público siempre asigna rol `user`.
        return authRepository.createUser({
          name,
          email,
          passwordHash,
          role: 'user'
        });
      } catch (error) {
        if (error && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
          throw new AppError(409, 'No se pudo completar el registro con ese correo electrónico.', {
            code: 'EMAIL_TAKEN',
            cause: error
          });
        }
        throw error;
      }
    },

    async verifyCredentials({ email, password }) {
      const user = authRepository.findByEmail(email);

      if (!user) {
        // Comparación ficticia para mitigar enumeración por diferencia de tiempo.
        const dummyHash = await getDummyHash();
        await bcrypt.compare(password, dummyHash);
        throw new AppError(401, 'Credenciales inválidas.', {
          code: 'INVALID_CREDENTIALS',
          internalMessage: 'Intento de login con correo inexistente.'
        });
      }

      const validPassword = await bcrypt.compare(password, user.password_hash);
      if (!validPassword) {
        throw new AppError(401, 'Credenciales inválidas.', {
          code: 'INVALID_CREDENTIALS',
          internalMessage: `Contraseña incorrecta para usuario ${user.id}.`
        });
      }

      return Object.freeze({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        created_at: user.created_at
      });
    }
  });
}

module.exports = {
  createAuthService
};
