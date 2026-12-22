'use strict';

const session = require('express-session');

const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas
const DEFAULT_CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutos

/**
 * Almacén persistente de sesiones sobre la tabla SQLite `sessions`.
 * La columna `expired` almacena marcas de tiempo Unix en milisegundos.
 */
class SqliteSessionStore extends session.Store {
  constructor(options = {}) {
    super();

    if (!options.db) {
      throw new Error('SqliteSessionStore requiere una instancia de base de datos SQLite.');
    }

    this.db = options.db;
    this.ttlMs = Number.isInteger(options.ttlMs) && options.ttlMs > 0
      ? options.ttlMs
      : DEFAULT_TTL_MS;
    this.cleanupIntervalMs = Number.isInteger(options.cleanupIntervalMs) && options.cleanupIntervalMs > 0
      ? options.cleanupIntervalMs
      : DEFAULT_CLEANUP_INTERVAL_MS;

    this.stmtGet = this.db.prepare('SELECT sess, expired FROM sessions WHERE sid = ?');
    this.stmtSet = this.db.prepare(`
      INSERT INTO sessions (sid, sess, expired)
      VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET
        sess = excluded.sess,
        expired = excluded.expired
    `);
    this.stmtTouch = this.db.prepare('UPDATE sessions SET expired = ? WHERE sid = ?');
    this.stmtDestroy = this.db.prepare('DELETE FROM sessions WHERE sid = ?');
    this.stmtClearExpired = this.db.prepare('DELETE FROM sessions WHERE expired <= ?');

    // Limpieza inicial segura de sesiones vencidas al arrancar el almacén.
    try {
      this.clearExpired();
    } catch {
      // No bloquea el arranque; get() también valida y elimina sesiones expiradas.
    }

    this.cleanupTimer = setInterval(() => {
      try {
        this.clearExpired();
      } catch {
        // Si la BD ya fue cerrada durante el apagado, ignoramos la limpieza periódica.
      }
    }, this.cleanupIntervalMs);

    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  computeExpiry(sess) {
    if (sess && sess.cookie) {
      if (sess.cookie.expires) {
        const expiresMs = new Date(sess.cookie.expires).getTime();
        if (Number.isFinite(expiresMs)) {
          return expiresMs;
        }
      }
      if (Number.isFinite(sess.cookie.originalMaxAge) && sess.cookie.originalMaxAge > 0) {
        return Date.now() + sess.cookie.originalMaxAge;
      }
    }
    return Date.now() + this.ttlMs;
  }

  get(sid, callback) {
    try {
      const row = this.stmtGet.get(sid);
      if (!row) {
        callback(null, null);
        return;
      }

      if (row.expired <= Date.now()) {
        this.stmtDestroy.run(sid);
        callback(null, null);
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(row.sess);
      } catch {
        this.stmtDestroy.run(sid);
        callback(null, null);
        return;
      }

      callback(null, parsed);
    } catch (error) {
      callback(error);
    }
  }

  set(sid, sess, callback) {
    try {
      const serialized = JSON.stringify(sess);
      const expired = this.computeExpiry(sess);
      this.stmtSet.run(sid, serialized, expired);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, sess, callback) {
    try {
      const expired = this.computeExpiry(sess);
      this.stmtTouch.run(expired, sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback) {
    try {
      this.stmtDestroy.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  clearExpired(now = Date.now()) {
    const result = this.stmtClearExpired.run(now);
    return result.changes;
  }

  stopCleanup() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}

module.exports = {
  SqliteSessionStore,
  DEFAULT_TTL_MS,
  DEFAULT_CLEANUP_INTERVAL_MS
};
