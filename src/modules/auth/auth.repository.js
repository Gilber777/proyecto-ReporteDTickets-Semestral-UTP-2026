'use strict';

function createAuthRepository(db) {
  const stmtFindByEmail = db.prepare(`
    SELECT id, name, email, password_hash, role, created_at
    FROM users
    WHERE email = ?
  `);

  const stmtFindPublicById = db.prepare(`
    SELECT id, name, email, role, created_at
    FROM users
    WHERE id = ?
  `);

  const stmtInsertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role)
    VALUES (?, ?, ?, ?)
  `);

  return Object.freeze({
    findByEmail(email) {
      return stmtFindByEmail.get(email) || null;
    },

    findPublicById(id) {
      return stmtFindPublicById.get(id) || null;
    },

    createUser({ name, email, passwordHash, role }) {
      const result = stmtInsertUser.run(name, email, passwordHash, role);
      return stmtFindPublicById.get(Number(result.lastInsertRowid));
    }
  });
}

module.exports = {
  createAuthRepository
};
