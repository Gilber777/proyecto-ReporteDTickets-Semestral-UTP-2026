'use strict';

const {
  validatePositiveId,
  validateCreateTicketInput,
  validateUpdateTicketInput,
  validateTicketFilters,
  validateObservationInput
} = require('../../utils/validators');
const { recordAuditEvent } = require('../../utils/audit');

function createTicketsController({ ticketsService, db, logger }) {
  return Object.freeze({
    stats(_req, res, next) {
      try {
        const stats = ticketsService.getStats();
        res.status(200).json({ stats });
      } catch (error) {
        next(error);
      }
    },

    list(req, res, next) {
      try {
        const filters = validateTicketFilters(req.query);
        const tickets = ticketsService.listTickets(req.currentUser, filters);
        res.status(200).json({ tickets });
      } catch (error) {
        next(error);
      }
    },

    getById(req, res, next) {
      let ticketId = null;
      try {
        ticketId = validatePositiveId(req.params.id);
        const ticket = ticketsService.getTicketById(req.currentUser, ticketId);
        res.status(200).json({ ticket });
      } catch (error) {
        if (error && error.code === 'FORBIDDEN') {
          recordAuditEvent(db, logger, {
            eventType: 'TICKET_ACCESS_DENIED',
            userId: req.currentUser.id,
            ipAddress: req.ip,
            targetType: 'ticket',
            targetId: ticketId,
            outcome: 'blocked',
            details: {
              method: req.method,
              path: req.path || '/'
            }
          });
        }
        next(error);
      }
    },

    create(req, res, next) {
      try {
        const input = validateCreateTicketInput(req.body);
        const ticket = ticketsService.createTicket(req.currentUser, input);

        recordAuditEvent(db, logger, {
          eventType: 'TICKET_CREATED',
          userId: req.currentUser.id,
          ipAddress: req.ip,
          targetType: 'ticket',
          targetId: ticket.id,
          outcome: 'success',
          details: { priority: ticket.priority }
        });

        res.status(201).json({ ticket });
      } catch (error) {
        next(error);
      }
    },

    update(req, res, next) {
      try {
        const ticketId = validatePositiveId(req.params.id);
        const updates = validateUpdateTicketInput(req.body);
        const ticket = ticketsService.updateTicket(ticketId, updates);

        recordAuditEvent(db, logger, {
          eventType: 'TICKET_UPDATED',
          userId: req.currentUser.id,
          ipAddress: req.ip,
          targetType: 'ticket',
          targetId: ticket.id,
          outcome: 'success',
          details: updates
        });

        res.status(200).json({ ticket });
      } catch (error) {
        next(error);
      }
    },

    addObservation(req, res, next) {
      try {
        const ticketId = validatePositiveId(req.params.id);
        const input = validateObservationInput(req.body);
        const observation = ticketsService.addObservation(req.currentUser, ticketId, input);

        recordAuditEvent(db, logger, {
          eventType: 'TICKET_OBSERVATION_ADDED',
          userId: req.currentUser.id,
          ipAddress: req.ip,
          targetType: 'ticket',
          targetId: ticketId,
          outcome: 'success',
          details: { observationId: observation.id }
        });

        res.status(201).json({ observation });
      } catch (error) {
        next(error);
      }
    }
  });
}

module.exports = {
  createTicketsController
};
