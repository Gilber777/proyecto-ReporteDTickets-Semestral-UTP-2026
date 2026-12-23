(function initAdminPage() {
  'use strict';

  const ui = window.DTickets;

  let currentTickets = [];
  let selectedTicketId = null;
  let detailRequestId = 0;

  const userNameEl = document.getElementById('current-user-name');
  const logoutBtn = document.getElementById('logout-btn');
  const refreshBtn = document.getElementById('refresh-btn');
  const pageAlert = document.getElementById('page-alert');
  const actionAlert = document.getElementById('action-alert');

  const statTotal = document.getElementById('stat-total');
  const statOpen = document.getElementById('stat-open');
  const statInProgress = document.getElementById('stat-in-progress');
  const statResolved = document.getElementById('stat-resolved');
  const statClosed = document.getElementById('stat-closed');
  const statCritical = document.getElementById('stat-critical');

  const searchInput = document.getElementById('search-input');
  const filterStatus = document.getElementById('filter-status');
  const filterPriority = document.getElementById('filter-priority');
  const clearFiltersBtn = document.getElementById('clear-filters-btn');
  const ticketsListEl = document.getElementById('tickets-list');
  const detailContainer = document.getElementById('ticket-detail');
  const adminControls = document.getElementById('admin-controls');

  const updateForm = document.getElementById('update-ticket-form');
  const updateStatus = document.getElementById('update-status');
  const updatePriority = document.getElementById('update-priority');
  const updateSubmit = document.getElementById('update-submit');

  const observationForm = document.getElementById('observation-form');
  const observationNote = document.getElementById('observation-note');
  const observationCounter = document.getElementById('observation-counter');
  const observationSubmit = document.getElementById('observation-submit');

  function renderStats(stats) {
    const byStatus = stats.byStatus || {};
    const byPriority = stats.byPriority || {};
    statTotal.textContent = String(stats.total ?? 0);
    statOpen.textContent = String(byStatus.open ?? 0);
    statInProgress.textContent = String(byStatus.in_progress ?? 0);
    statResolved.textContent = String(byStatus.resolved ?? 0);
    statClosed.textContent = String(byStatus.closed ?? 0);
    statCritical.textContent = String(byPriority.critical ?? 0);
  }

  function renderTickets() {
    const query = searchInput.value.trim().toLowerCase();
    const filtered = currentTickets.filter((ticket) => {
      if (!query) {
        return true;
      }
      return `#${ticket.id} ${ticket.title} ${ticket.author_name} ${ticket.author_email}`
        .toLowerCase()
        .includes(query);
    });

    ui.renderTicketList(ticketsListEl, filtered, {
      selectedTicketId,
      emptyMessage: 'No hay solicitudes que coincidan con la búsqueda o filtros.',
      buildExtraMeta: (ticket) => [
        ui.createEl('span', null, `${ticket.author_name} (${ticket.author_email})`)
      ],
      onSelect: (ticketId) => {
        void loadTicketDetail(ticketId);
      }
    });
  }

  function renderTicketDetail(ticket) {
    ui.renderTicketDetailContent(detailContainer, ticket, {
      showAuthor: true,
      observationsHeading: 'Historial de observaciones',
      emptyObservationsText: 'Sin observaciones todavía.'
    });
    updateStatus.value = ticket.status;
    updatePriority.value = ticket.priority;
    adminControls.classList.remove('hidden');
  }

  async function loadStats() {
    const data = await ui.apiFetch('/api/tickets/stats');
    renderStats(data.stats || {});
  }

  async function loadTickets() {
    const params = new URLSearchParams();
    if (filterStatus.value) {
      params.set('status', filterStatus.value);
    }
    if (filterPriority.value) {
      params.set('priority', filterPriority.value);
    }
    const queryString = params.toString();
    const data = await ui.apiFetch(queryString ? `/api/tickets?${queryString}` : '/api/tickets');
    currentTickets = Array.isArray(data.tickets) ? data.tickets : [];
    renderTickets();
  }

  async function refreshAll() {
    ui.hideAlert(pageAlert);
    ui.setButtonLoading(refreshBtn, true, 'Actualizando...', 'Actualizar datos');
    try {
      await Promise.all([loadStats(), loadTickets()]);
    } catch (error) {
      if (error.status === 401) {
        window.location.href = '/login.html';
        return;
      }
      if (error.status === 403) {
        window.location.href = '/dashboard.html';
        return;
      }
      ui.showAlert(pageAlert, error.message);
    } finally {
      ui.setButtonLoading(refreshBtn, false, 'Actualizando...', 'Actualizar datos');
    }
  }

  async function loadTicketDetail(ticketId) {
    selectedTicketId = ticketId;
    const requestId = ++detailRequestId;

    await ui.fetchTicketDetailGuarded({
      ticketId,
      detailContainer,
      alertContainer: actionAlert,
      isCurrent: () => requestId === detailRequestId && selectedTicketId === ticketId,
      onBeforeLoad: () => {
        renderTickets();
        adminControls.classList.add('hidden');
      },
      onLoaded: renderTicketDetail
    });
  }

  function updateObsCounter() {
    observationCounter.textContent = `${observationNote.value.length} / 1000 caracteres`;
  }

  function setupEvents() {
    logoutBtn.addEventListener('click', () => ui.logoutAndRedirect(logoutBtn));
    refreshBtn.addEventListener('click', () => refreshAll());
    searchInput.addEventListener('input', renderTickets);
    filterStatus.addEventListener('change', () => refreshAll());
    filterPriority.addEventListener('change', () => refreshAll());
    observationNote.addEventListener('input', updateObsCounter);

    clearFiltersBtn.addEventListener('click', () => {
      searchInput.value = '';
      filterStatus.value = '';
      filterPriority.value = '';
      void refreshAll();
    });

    updateForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!selectedTicketId) {
        return;
      }
      const targetTicketId = selectedTicketId;
      const requestId = ++detailRequestId;
      ui.hideAlert(actionAlert);
      ui.setButtonLoading(updateSubmit, true, 'Guardando...', 'Guardar cambios');

      try {
        await ui.apiFetch(`/api/tickets/${targetTicketId}`, {
          method: 'PATCH',
          body: { status: updateStatus.value, priority: updatePriority.value }
        });
        ui.showAlert(actionAlert, `Ticket #${targetTicketId} actualizado correctamente.`, 'success');
        await Promise.all([loadStats(), loadTickets()]);
        if (requestId !== detailRequestId || selectedTicketId !== targetTicketId) {
          return;
        }
        const detail = await ui.apiFetch(`/api/tickets/${targetTicketId}`);
        if (requestId === detailRequestId && selectedTicketId === targetTicketId) {
          renderTicketDetail(detail.ticket);
        }
      } catch (error) {
        if (error.status === 401) {
          window.location.href = '/login.html';
          return;
        }
        ui.showAlert(actionAlert, error.message);
      } finally {
        ui.setButtonLoading(updateSubmit, false, 'Guardando...', 'Guardar cambios');
      }
    });

    observationForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!selectedTicketId) {
        return;
      }
      const targetTicketId = selectedTicketId;
      const requestId = ++detailRequestId;
      ui.hideAlert(actionAlert);

      const note = observationNote.value.trim();
      if (note.length < 2 || note.length > 1000) {
        ui.showAlert(actionAlert, 'La observación debe tener entre 2 y 1000 caracteres.');
        return;
      }

      ui.setButtonLoading(observationSubmit, true, 'Registrando...', 'Registrar observación');
      try {
        await ui.apiFetch(`/api/tickets/${targetTicketId}/observations`, {
          method: 'POST',
          body: { note }
        });
        observationForm.reset();
        updateObsCounter();
        ui.showAlert(actionAlert, 'Observación registrada correctamente.', 'success');
        if (requestId !== detailRequestId || selectedTicketId !== targetTicketId) {
          return;
        }
        const detail = await ui.apiFetch(`/api/tickets/${targetTicketId}`);
        if (requestId === detailRequestId && selectedTicketId === targetTicketId) {
          renderTicketDetail(detail.ticket);
        }
      } catch (error) {
        if (error.status === 401) {
          window.location.href = '/login.html';
          return;
        }
        ui.showAlert(actionAlert, error.message);
      } finally {
        ui.setButtonLoading(observationSubmit, false, 'Registrando...', 'Registrar observación');
      }
    });
  }

  async function init() {
    setupEvents();
    updateObsCounter();

    try {
      const data = await ui.apiFetch('/api/auth/me');
      if (!data || !data.user) {
        window.location.href = '/login.html';
        return;
      }
      if (data.user.role !== 'admin') {
        window.location.href = '/dashboard.html';
        return;
      }
      ui.setCsrfToken(data.csrfToken);
      userNameEl.textContent = data.user.name;
      await refreshAll();
    } catch {
      window.location.href = '/login.html';
    }
  }

  void init();
})();
