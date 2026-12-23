'use strict';

const { AppError } = require('../../utils/errors');

function createTicketsService({ ticketsRepository }) {
  return Object.freeze({
    getStats() {
      return ticketsRepository.getStats();
    },

    listTickets(currentUser, filters) {
      if (currentUser.role === 'admin') {
        return ticketsRepository.listAll(filters);
      }
      return ticketsRepository.listForUser(currentUser.id, filters);
    },

    getTicketById(currentUser, ticketId) {
      const ticket = ticketsRepository.findById(ticketId);
      if (!ticket) {
        throw new AppError(404, 'Ticket no encontrado.', {
          code: 'TICKET_NOT_FOUND'
        });
      }

      if (currentUser.role !== 'admin' && ticket.user_id !== currentUser.id) {
        throw new AppError(403, 'No tienes permisos para acceder a este ticket.', {
          code: 'FORBIDDEN',
          internalMessage: `Usuario ${currentUser.id} intentó acceder al ticket ${ticketId} de usuario ${ticket.user_id}.`
        });
      }

      const observations = ticketsRepository.findObservations(ticketId);
      return { ...ticket, observations };
    },

    createTicket(currentUser, input) {
      return ticketsRepository.create({
        userId: currentUser.id,
        title: input.title,
        description: input.description,
        priority: input.priority
      });
    },

    updateTicket(ticketId, updates) {
      const updated = ticketsRepository.update(ticketId, updates);
      if (!updated) {
        throw new AppError(404, 'Ticket no encontrado.', {
          code: 'TICKET_NOT_FOUND'
        });
      }
      return updated;
    },

    addObservation(currentUser, ticketId, input) {
      const ticket = ticketsRepository.findById(ticketId);
      if (!ticket) {
        throw new AppError(404, 'Ticket no encontrado.', {
          code: 'TICKET_NOT_FOUND'
        });
      }

      return ticketsRepository.addObservation({
        ticketId,
        authorId: currentUser.id,
        note: input.note
      });
    }
  });
}

module.exports = {
  createTicketsService
};
