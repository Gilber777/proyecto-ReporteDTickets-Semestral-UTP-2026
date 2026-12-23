'use strict';

const BASE_TICKET_SELECT = `
  SELECT
    t.id,
    t.user_id,
    u.name AS author_name,
    u.email AS author_email,
    t.title,
    t.description,
    t.status,
    t.priority,
    t.created_at,
    t.updated_at
  FROM tickets t
  INNER JOIN users u ON u.id = t.user_id
`;

function buildFilterClause(filters, initialConditions = [], initialParams = []) {
  const conditions = [...initialConditions];
  const params = [...initialParams];

  if (filters.status) {
    conditions.push('t.status = ?');
    params.push(filters.status);
  }
  if (filters.priority) {
    conditions.push('t.priority = ?');
    params.push(filters.priority);
  }

  const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
}

function createTicketsRepository(db) {
  const stmtFindById = db.prepare(`${BASE_TICKET_SELECT} WHERE t.id = ?`);
  const stmtFindByIdForUser = db.prepare(`${BASE_TICKET_SELECT} WHERE t.id = ? AND t.user_id = ?`);

  const stmtFindObservations = db.prepare(`
    SELECT
      o.id,
      o.ticket_id,
      o.author_id,
      u.name AS author_name,
      u.role AS author_role,
      o.note,
      o.created_at
    FROM ticket_observations o
    INNER JOIN users u ON u.id = o.author_id
    WHERE o.ticket_id = ?
    ORDER BY o.created_at ASC, o.id ASC
  `);

  const stmtInsertTicket = db.prepare(`
    INSERT INTO tickets (user_id, title, description, status, priority)
    VALUES (?, ?, ?, 'open', ?)
  `);

  const stmtInsertObservation = db.prepare(`
    INSERT INTO ticket_observations (ticket_id, author_id, note)
    VALUES (?, ?, ?)
  `);

  const stmtTouchTicket = db.prepare(`
    UPDATE tickets
    SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
    WHERE id = ?
  `);

  const stmtFindObservationById = db.prepare(`
    SELECT
      o.id,
      o.ticket_id,
      o.author_id,
      u.name AS author_name,
      u.role AS author_role,
      o.note,
      o.created_at
    FROM ticket_observations o
    INNER JOIN users u ON u.id = o.author_id
    WHERE o.id = ?
  `);

  const stmtCountAll = db.prepare('SELECT COUNT(*) AS total FROM tickets');
  const stmtCountByStatus = db.prepare('SELECT status, COUNT(*) AS count FROM tickets GROUP BY status');
  const stmtCountByPriority = db.prepare('SELECT priority, COUNT(*) AS count FROM tickets GROUP BY priority');

  const addObservationTx = db.transaction(({ ticketId, authorId, note }) => {
    const result = stmtInsertObservation.run(ticketId, authorId, note);
    stmtTouchTicket.run(ticketId);
    return stmtFindObservationById.get(Number(result.lastInsertRowid));
  });

  return Object.freeze({
    getStats() {
      const total = stmtCountAll.get().total;
      const byStatus = { open: 0, in_progress: 0, resolved: 0, closed: 0 };
      const byPriority = { low: 0, medium: 0, high: 0, critical: 0 };

      for (const row of stmtCountByStatus.all()) {
        if (Object.hasOwn(byStatus, row.status)) {
          byStatus[row.status] = row.count;
        }
      }

      for (const row of stmtCountByPriority.all()) {
        if (Object.hasOwn(byPriority, row.priority)) {
          byPriority[row.priority] = row.count;
        }
      }

      return { total, byStatus, byPriority };
    },

    listForUser(userId, filters = {}) {
      const { whereClause, params } = buildFilterClause(filters, ['t.user_id = ?'], [userId]);
      const stmt = db.prepare(`${BASE_TICKET_SELECT}${whereClause} ORDER BY t.created_at DESC, t.id DESC`);
      return stmt.all(...params);
    },

    listAll(filters = {}) {
      const { whereClause, params } = buildFilterClause(filters);
      const stmt = db.prepare(`${BASE_TICKET_SELECT}${whereClause} ORDER BY t.created_at DESC, t.id DESC`);
      return stmt.all(...params);
    },

    findById(ticketId) {
      return stmtFindById.get(ticketId) || null;
    },

    findByIdForUser(ticketId, userId) {
      return stmtFindByIdForUser.get(ticketId, userId) || null;
    },

    findObservations(ticketId) {
      return stmtFindObservations.all(ticketId);
    },

    create({ userId, title, description, priority }) {
      const result = stmtInsertTicket.run(userId, title, description, priority);
      return stmtFindById.get(Number(result.lastInsertRowid));
    },

    update(ticketId, updates) {
      const setClauses = [];
      const params = [];

      if (updates.status !== undefined) {
        setClauses.push('status = ?');
        params.push(updates.status);
      }
      if (updates.priority !== undefined) {
        setClauses.push('priority = ?');
        params.push(updates.priority);
      }
      setClauses.push("updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')");
      params.push(ticketId);

      const stmt = db.prepare(`UPDATE tickets SET ${setClauses.join(', ')} WHERE id = ?`);
      const result = stmt.run(...params);
      if (result.changes === 0) {
        return null;
      }

      return stmtFindById.get(ticketId);
    },

    addObservation({ ticketId, authorId, note }) {
      return addObservationTx({ ticketId, authorId, note });
    }
  });
}

module.exports = {
  createTicketsRepository
};
