'use strict';

const bcrypt = require('bcrypt');

const SAMPLE_TICKETS = Object.freeze([
  Object.freeze({
    title: 'No puedo acceder al correo institucional',
    description: 'Al ingresar con mi cuenta institucional aparece un error de sesión expirada en el navegador.',
    status: 'open',
    priority: 'high'
  }),
  Object.freeze({
    title: 'Impresora del laboratorio sin respuesta',
    description: 'Los documentos enviados desde la estación de trabajo quedan en cola y no se imprimen.',
    status: 'in_progress',
    priority: 'medium'
  })
]);

const SAMPLE_OBSERVATION_NOTE =
  'Se verificó la cola de impresión; pendiente reinicio del servicio de spooler en el equipo.';

function ensureSeedUser(db, { name, email, password, role }, bcryptRounds) {
  const findByEmail = db.prepare('SELECT id, role FROM users WHERE email = ?');
  const existing = findByEmail.get(email);

  if (existing) {
    return { user: existing, created: false, skippedMissingPassword: false };
  }

  if (!password) {
    return { user: null, created: false, skippedMissingPassword: true };
  }

  const passwordHash = bcrypt.hashSync(password, bcryptRounds);
  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role)
    VALUES (?, ?, ?, ?)
  `);
  const result = insertUser.run(name, email, passwordHash, role);

  return {
    user: { id: Number(result.lastInsertRowid), role },
    created: true,
    skippedMissingPassword: false
  };
}

function seedDatabase(db, config, logger) {
  const summary = {
    usersCreated: 0,
    ticketsCreated: 0,
    observationsCreated: 0,
    skippedUsers: []
  };

  const runSeed = db.transaction(() => {
    const adminResult = ensureSeedUser(
      db,
      {
        name: config.seed.adminName,
        email: config.seed.adminEmail,
        password: config.seed.adminPassword,
        role: 'admin'
      },
      config.bcryptRounds
    );

    if (adminResult.created) {
      summary.usersCreated += 1;
    } else if (adminResult.skippedMissingPassword) {
      summary.skippedUsers.push(config.seed.adminEmail);
    }

    const demoUserResult = ensureSeedUser(
      db,
      {
        name: config.seed.userName,
        email: config.seed.userEmail,
        password: config.seed.userPassword,
        role: 'user'
      },
      config.bcryptRounds
    );

    if (demoUserResult.created) {
      summary.usersCreated += 1;
    } else if (demoUserResult.skippedMissingPassword) {
      summary.skippedUsers.push(config.seed.userEmail);
    }

    if (!demoUserResult.user) {
      return;
    }

    const ticketCountRow = db
      .prepare('SELECT COUNT(*) AS count FROM tickets WHERE user_id = ?')
      .get(demoUserResult.user.id);

    if (ticketCountRow.count > 0) {
      return;
    }

    const insertTicket = db.prepare(`
      INSERT INTO tickets (user_id, title, description, status, priority)
      VALUES (?, ?, ?, ?, ?)
    `);

    let inProgressTicketId = null;
    for (const sample of SAMPLE_TICKETS) {
      const result = insertTicket.run(
        demoUserResult.user.id,
        sample.title,
        sample.description,
        sample.status,
        sample.priority
      );
      summary.ticketsCreated += 1;

      if (sample.status === 'in_progress') {
        inProgressTicketId = Number(result.lastInsertRowid);
      }
    }

    if (adminResult.user && inProgressTicketId !== null) {
      db.prepare(`
        INSERT INTO ticket_observations (ticket_id, author_id, note)
        VALUES (?, ?, ?)
      `).run(inProgressTicketId, adminResult.user.id, SAMPLE_OBSERVATION_NOTE);
      summary.observationsCreated += 1;
    }
  });

  runSeed();

  if (logger) {
    if (summary.skippedUsers.length > 0) {
      logger.warn('Se omitieron usuarios ficticios porque faltan sus contraseñas en variables de entorno.', {
        skippedEmails: summary.skippedUsers
      });
    }
    logger.info('Seed de base de datos completado.', summary);
  }

  return summary;
}

module.exports = {
  seedDatabase,
  SAMPLE_TICKETS
};
