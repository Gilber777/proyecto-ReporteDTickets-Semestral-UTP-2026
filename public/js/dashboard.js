(function initDashboardPage() {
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

  let allTickets = [];
  let selectedTicketId = null;
  let detailRequestId = 0;

  const userNameEl = document.getElementById('current-user-name');
  const userRoleEl = document.getElementById('current-user-role');
  const adminPanelLink = document.getElementById('admin-panel-link');
  const logoutBtn = document.getElementById('logout-btn');
  const refreshBtn = document.getElementById('refresh-btn');
  const pageAlert = document.getElementById('page-alert');

  const statTotal = document.getElementById('stat-total');
  const statOpen = document.getElementById('stat-open');
  const statInProgress = document.getElementById('stat-in-progress');
  const statDone = document.getElementById('stat-done');

  const searchInput = document.getElementById('search-input');
  const filterStatus = document.getElementById('filter-status');
  const filterPriority = document.getElementById('filter-priority');
  const clearFiltersBtn = document.getElementById('clear-filters-btn');
  const ticketsListEl = document.getElementById('tickets-list');
  const detailContainer = document.getElementById('ticket-detail');

  const createForm = document.getElementById('create-ticket-form');
  const createAlert = document.getElementById('create-alert');
  const createSubmit = document.getElementById('create-submit');
  const titleInput = document.getElementById('ticket-title');
  const priorityInput = document.getElementById('ticket-priority');
  const descriptionInput = document.getElementById('ticket-description');
  const titleCounter = document.getElementById('title-counter');
  const descriptionCounter = document.getElementById('description-counter');

  function updateStats(tickets) {
    const counts = { open: 0, in_progress: 0, resolved: 0, closed: 0 };
    for (const ticket of tickets) {
      if (Object.hasOwn(counts, ticket.status)) {
        counts[ticket.status] += 1;
      }
    }
    statTotal.textContent = String(tickets.length);
    statOpen.textContent = String(counts.open);
    statInProgress.textContent = String(counts.in_progress);
    statDone.textContent = String(counts.resolved + counts.closed);
  }

  function renderTickets() {
    clearElement(ticketsListEl);

    const query = searchInput.value.trim().toLowerCase();
    const status = filterStatus.value;
    const priority = filterPriority.value;

    const filtered = allTickets.filter((ticket) => {
      if (status && ticket.status !== status) {
        return false;
      }
      if (priority && ticket.priority !== priority) {
        return false;
      }
      if (query) {
        const haystack = `#${ticket.id} ${ticket.title}`.toLowerCase();
        return haystack.includes(query);
      }
      return true;
    });

    if (filtered.length === 0) {
      const msg = allTickets.length === 0
        ? 'Todavía no has creado solicitudes de soporte.'
        : 'No se encontraron tickets con los filtros aplicados.';
      ticketsListEl.appendChild(createEl('div', 'empty-state', msg));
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

    const statusBox = createEl('div');
    statusBox.appendChild(createEl('span', 'detail-meta-label', 'Estado'));
    statusBox.appendChild(createStatusBadge(ticket.status));

    const priorityBox = createEl('div');
    priorityBox.appendChild(createEl('span', 'detail-meta-label', 'Prioridad'));
    priorityBox.appendChild(createPriorityBadge(ticket.priority));

    const createdBox = createEl('div');
    createdBox.appendChild(createEl('span', 'detail-meta-label', 'Creado'));
    createdBox.appendChild(createEl('span', null, formatDate(ticket.created_at)));

    const updatedBox = createEl('div');
    updatedBox.appendChild(createEl('span', 'detail-meta-label', 'Actualizado'));
    updatedBox.appendChild(createEl('span', null, formatDate(ticket.updated_at)));

    meta.appendChild(statusBox);
    meta.appendChild(priorityBox);
    meta.appendChild(createdBox);
    meta.appendChild(updatedBox);

    const descHeading = createEl('h4', 'card-title', 'Descripción');
    const descBody = createEl('p', 'detail-description', ticket.description);

    const divider = createEl('hr', 'section-divider');
    const obsHeading = createEl('h4', 'card-title', 'Observaciones del equipo técnico');
    const obsList = createEl('div', 'observations-list');

    const observations = Array.isArray(ticket.observations) ? ticket.observations : [];
    if (observations.length === 0) {
      obsList.appendChild(
        createEl('div', 'empty-state', 'Aún no hay observaciones registradas para este ticket.')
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
  }

  async function loadTicketDetail(ticketId) {
    selectedTicketId = ticketId;
    const requestId = ++detailRequestId;

    hideAlert(pageAlert);
    renderTickets();
    clearElement(detailContainer);
    detailContainer.appendChild(
      createEl('div', 'empty-state', 'Cargando detalle...')
    );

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
      detailContainer.appendChild(
        createEl('div', 'empty-state', 'No se pudo cargar el detalle del ticket.')
      );
      showAlert(pageAlert, error.message);
    }
  }

  async function loadTickets() {
    hideAlert(pageAlert);
    setButtonLoading(refreshBtn, true, 'Actualizando...', 'Actualizar lista');
    clearElement(ticketsListEl);
    ticketsListEl.appendChild(createEl('div', 'empty-state', 'Cargando tus solicitudes...'));

    try {
      const data = await apiFetch('/api/tickets');
      allTickets = Array.isArray(data.tickets) ? data.tickets : [];
      updateStats(allTickets);
      renderTickets();
    } catch (error) {
      if (error.status === 401) {
        window.location.href = '/login.html';
        return;
      }
      clearElement(ticketsListEl);
      showAlert(pageAlert, error.message);
    } finally {
      setButtonLoading(refreshBtn, false, 'Actualizando...', 'Actualizar lista');
    }
  }

  function updateCounters() {
    titleCounter.textContent = `${titleInput.value.length} / 120 caracteres (mínimo 5)`;
    descriptionCounter.textContent = `${descriptionInput.value.length} / 2000 caracteres (mínimo 10)`;
  }

  function setupEvents() {
    logoutBtn.addEventListener('click', () => logoutAndRedirect(logoutBtn));
    refreshBtn.addEventListener('click', () => loadTickets());

    searchInput.addEventListener('input', renderTickets);
    filterStatus.addEventListener('change', renderTickets);
    filterPriority.addEventListener('change', renderTickets);

    clearFiltersBtn.addEventListener('click', () => {
      searchInput.value = '';
      filterStatus.value = '';
      filterPriority.value = '';
      renderTickets();
    });

    titleInput.addEventListener('input', updateCounters);
    descriptionInput.addEventListener('input', updateCounters);

    createForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      hideAlert(createAlert);

      const title = titleInput.value.trim();
      const description = descriptionInput.value.trim();
      const priority = priorityInput.value;

      if (title.length < 5 || title.length > 120) {
        showAlert(createAlert, 'El título debe tener entre 5 y 120 caracteres.');
        return;
      }

      if (description.length < 10 || description.length > 2000) {
        showAlert(createAlert, 'La descripción debe tener entre 10 y 2000 caracteres.');
        return;
      }

      setButtonLoading(createSubmit, true, 'Creando...', 'Crear ticket');
      try {
        const data = await apiFetch('/api/tickets', {
          method: 'POST',
          body: { title, description, priority }
        });
        createForm.reset();
        updateCounters();
        showAlert(createAlert, `Ticket #${data.ticket.id} creado correctamente.`, 'success');
        await loadTickets();
        await loadTicketDetail(data.ticket.id);
      } catch (error) {
        if (error.status === 401) {
          window.location.href = '/login.html';
          return;
        }
        showAlert(createAlert, error.message);
      } finally {
        setButtonLoading(createSubmit, false, 'Creando...', 'Crear ticket');
      }
    });
  }

  async function init() {
    setupEvents();
    updateCounters();

    try {
      const data = await apiFetch('/api/auth/me');
      setCsrfToken(data.csrfToken);
      userNameEl.textContent = data.user.name;
      userRoleEl.textContent = data.user.role === 'admin' ? 'admin' : 'usuario';
      if (data.user.role === 'admin') {
        adminPanelLink.classList.remove('hidden');
      }
      await loadTickets();
    } catch {
      window.location.href = '/login.html';
    }
  }

  void init();
})();
