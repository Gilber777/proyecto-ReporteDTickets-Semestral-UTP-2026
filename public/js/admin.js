(function initAdminPage() {
  'use strict';

  const {
    apiFetch,
    setCsrfToken,
    clearElement,
    createEl,
    showAlert,
    hideAlert,
    createStatusBadge,
    createPriorityBadge,
    formatDate,
    setButtonLoading,
    logoutAndRedirect
  } = window.DTickets;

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
    clearElement(ticketsListEl);

    const query = searchInput.value.trim().toLowerCase();
    const filtered = currentTickets.filter((ticket) => {
      if (!query) {
        return true;
      }
      const haystack = `#${ticket.id} ${ticket.title} ${ticket.author_name} ${ticket.author_email}`.toLowerCase();
      return haystack.includes(query);
    });

    if (filtered.length === 0) {
      ticketsListEl.appendChild(
        createEl('div', 'empty-state', 'No hay solicitudes que coincidan con la búsqueda o filtros.')
      );
      return;
    }

    for (const ticket of filtered) {
      const item = createEl(
        'button',
        ticket.id === selectedTicketId ? 'ticket-item ticket-item--active' : 'ticket-item'
      );
      item.type = 'button';

      const top = createEl('div', 'ticket-item-top');
      top.appendChild(createEl('h3', 'ticket-item-title', ticket.title));
      top.appendChild(createEl('span', 'ticket-id', `#${ticket.id}`));

      const meta = createEl('div', 'ticket-item-meta');
      meta.appendChild(createStatusBadge(ticket.status));
      meta.appendChild(createPriorityBadge(ticket.priority));
      meta.appendChild(createEl('span', null, `${ticket.author_name} (${ticket.author_email})`));
      meta.appendChild(createEl('span', null, formatDate(ticket.created_at)));

      item.appendChild(top);
      item.appendChild(meta);

      item.addEventListener('click', () => {
        void loadTicketDetail(ticket.id);
      });

      ticketsListEl.appendChild(item);
    }
  }

  function renderTicketDetail(ticket) {
    clearElement(detailContainer);

    const header = createEl('div', 'ticket-item-top');
    header.appendChild(createEl('h3', 'card-title', ticket.title));
    header.appendChild(createEl('span', 'ticket-id', `#${ticket.id}`));

    const meta = createEl('div', 'detail-meta');

    const authorBox = createEl('div');
    authorBox.appendChild(createEl('span', 'detail-meta-label', 'Solicitante'));
    authorBox.appendChild(createEl('span', null, `${ticket.author_name} (${ticket.author_email})`));

    const statusBox = createEl('div');
    statusBox.appendChild(createEl('span', 'detail-meta-label', 'Estado'));
    statusBox.appendChild(createStatusBadge(ticket.status));

    const priorityBox = createEl('div');
    priorityBox.appendChild(createEl('span', 'detail-meta-label', 'Prioridad'));
    priorityBox.appendChild(createPriorityBadge(ticket.priority));

    const createdBox = createEl('div');
    createdBox.appendChild(createEl('span', 'detail-meta-label', 'Creado'));
    createdBox.appendChild(createEl('span', null, formatDate(ticket.created_at)));

    meta.appendChild(authorBox);
    meta.appendChild(statusBox);
    meta.appendChild(priorityBox);
    meta.appendChild(createdBox);

    const descHeading = createEl('h4', 'card-title', 'Descripción');
    const descBody = createEl('p', 'detail-description', ticket.description);

    const divider = createEl('hr', 'section-divider');
    const obsHeading = createEl('h4', 'card-title', 'Historial de observaciones');
    const obsList = createEl('div', 'observations-list');

    const observations = Array.isArray(ticket.observations) ? ticket.observations : [];
    if (observations.length === 0) {
      obsList.appendChild(
        createEl('div', 'empty-state', 'Sin observaciones todavía.')
      );
    } else {
      for (const obs of observations) {
        const obsItem = createEl('article', 'observation-item');
        const obsHeader = createEl('div', 'observation-header');
        obsHeader.appendChild(createEl('span', 'observation-author', obs.author_name));
        obsHeader.appendChild(createEl('span', null, formatDate(obs.created_at)));
        obsItem.appendChild(obsHeader);
        obsItem.appendChild(createEl('p', 'observation-note', obs.note));
        obsList.appendChild(obsItem);
      }
    }

    detailContainer.appendChild(header);
    detailContainer.appendChild(meta);
    detailContainer.appendChild(descHeading);
    detailContainer.appendChild(descBody);
    detailContainer.appendChild(divider);
    detailContainer.appendChild(obsHeading);
    detailContainer.appendChild(obsList);

    updateStatus.value = ticket.status;
    updatePriority.value = ticket.priority;
    adminControls.classList.remove('hidden');
  }

  async function loadStats() {
    const data = await apiFetch('/api/tickets/stats');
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
    const url = queryString ? `/api/tickets?${queryString}` : '/api/tickets';

    const data = await apiFetch(url);
    currentTickets = Array.isArray(data.tickets) ? data.tickets : [];
    renderTickets();
  }

  async function refreshAll() {
    hideAlert(pageAlert);
    setButtonLoading(refreshBtn, true, 'Actualizando...', 'Actualizar datos');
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
      showAlert(pageAlert, error.message);
    } finally {
      setButtonLoading(refreshBtn, false, 'Actualizando...', 'Actualizar datos');
    }
  }

  async function loadTicketDetail(ticketId) {
    selectedTicketId = ticketId;
    const requestId = ++detailRequestId;

    hideAlert(actionAlert);
    renderTickets();
    adminControls.classList.add('hidden');
    clearElement(detailContainer);
    detailContainer.appendChild(createEl('div', 'empty-state', 'Cargando detalle...'));

    try {
      const data = await apiFetch(`/api/tickets/${ticketId}`);

      if (requestId !== detailRequestId || selectedTicketId !== ticketId) {
        return;
      }

      renderTicketDetail(data.ticket);
    } catch (error) {
      if (requestId !== detailRequestId || selectedTicketId !== ticketId) {
        return;
      }

      if (error.status === 401) {
        window.location.href = '/login.html';
        return;
      }
      clearElement(detailContainer);
      showAlert(actionAlert, error.message);
    }
  }

  function updateObsCounter() {
    observationCounter.textContent = `${observationNote.value.length} / 1000 caracteres`;
  }

  function setupEvents() {
    logoutBtn.addEventListener('click', () => logoutAndRedirect(logoutBtn));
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
      hideAlert(actionAlert);
      setButtonLoading(updateSubmit, true, 'Guardando...', 'Guardar cambios');

      try {
        await apiFetch(`/api/tickets/${targetTicketId}`, {
          method: 'PATCH',
          body: {
            status: updateStatus.value,
            priority: updatePriority.value
          }
        });
        showAlert(actionAlert, `Ticket #${targetTicketId} actualizado correctamente.`, 'success');
        await Promise.all([loadStats(), loadTickets()]);
        if (requestId !== detailRequestId || selectedTicketId !== targetTicketId) {
          return;
        }
        const detail = await apiFetch(`/api/tickets/${targetTicketId}`);
        if (requestId !== detailRequestId || selectedTicketId !== targetTicketId) {
          return;
        }
        renderTicketDetail(detail.ticket);
      } catch (error) {
        if (error.status === 401) {
          window.location.href = '/login.html';
          return;
        }
        showAlert(actionAlert, error.message);
      } finally {
        setButtonLoading(updateSubmit, false, 'Guardando...', 'Guardar cambios');
      }
    });

    observationForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!selectedTicketId) {
        return;
      }
      const targetTicketId = selectedTicketId;
      const requestId = ++detailRequestId;
      hideAlert(actionAlert);

      const note = observationNote.value.trim();
      if (note.length < 2 || note.length > 1000) {
        showAlert(actionAlert, 'La observación debe tener entre 2 y 1000 caracteres.');
        return;
      }

      setButtonLoading(observationSubmit, true, 'Registrando...', 'Registrar observación');
      try {
        await apiFetch(`/api/tickets/${targetTicketId}/observations`, {
          method: 'POST',
          body: { note }
        });
        observationForm.reset();
        updateObsCounter();
        showAlert(actionAlert, 'Observación registrada correctamente.', 'success');
        if (requestId !== detailRequestId || selectedTicketId !== targetTicketId) {
          return;
        }
        const detail = await apiFetch(`/api/tickets/${targetTicketId}`);
        if (requestId !== detailRequestId || selectedTicketId !== targetTicketId) {
          return;
        }
        renderTicketDetail(detail.ticket);
      } catch (error) {
        if (error.status === 401) {
          window.location.href = '/login.html';
          return;
        }
        showAlert(actionAlert, error.message);
      } finally {
        setButtonLoading(observationSubmit, false, 'Registrando...', 'Registrar observación');
      }
    });
  }

  async function init() {
    setupEvents();
    updateObsCounter();

    try {
      const data = await apiFetch('/api/auth/me');
      if (!data || !data.user) {
        window.location.href = '/login.html';
        return;
      }
      if (data.user.role !== 'admin') {
        window.location.href = '/dashboard.html';
        return;
      }
      setCsrfToken(data.csrfToken);
      userNameEl.textContent = data.user.name;
      await refreshAll();
    } catch {
      window.location.href = '/login.html';
    }
  }

  void init();
})();
