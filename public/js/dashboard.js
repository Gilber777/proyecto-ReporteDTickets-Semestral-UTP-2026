(function initDashboardPage() {
  'use strict';

  const ui = window.DTickets;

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
      return !query || `#${ticket.id} ${ticket.title}`.toLowerCase().includes(query);
    });

    const emptyMessage = allTickets.length === 0
      ? 'Todavía no has creado solicitudes de soporte.'
      : 'No se encontraron tickets con los filtros aplicados.';

    ui.renderTicketList(ticketsListEl, filtered, {
      selectedTicketId,
      emptyMessage,
      onSelect: (ticketId) => {
        void loadTicketDetail(ticketId);
      }
    });
  }

  function renderTicketDetail(ticket) {
    ui.renderTicketDetailContent(detailContainer, ticket, {
      showUpdated: true,
      observationsHeading: 'Observaciones del equipo técnico',
      emptyObservationsText: 'Aún no hay observaciones registradas para este ticket.'
    });
  }

  async function loadTicketDetail(ticketId) {
    selectedTicketId = ticketId;
    const requestId = ++detailRequestId;

    await ui.fetchTicketDetailGuarded({
      ticketId,
      detailContainer,
      alertContainer: pageAlert,
      errorFallbackText: 'No se pudo cargar el detalle del ticket.',
      isCurrent: () => requestId === detailRequestId && selectedTicketId === ticketId,
      onBeforeLoad: renderTickets,
      onLoaded: renderTicketDetail
    });
  }

  async function loadTickets() {
    ui.hideAlert(pageAlert);
    ui.setButtonLoading(refreshBtn, true, 'Actualizando...', 'Actualizar lista');
    ui.clearElement(ticketsListEl);
    ticketsListEl.appendChild(ui.createEl('div', 'empty-state', 'Cargando tus solicitudes...'));

    try {
      const data = await ui.apiFetch('/api/tickets');
      allTickets = Array.isArray(data.tickets) ? data.tickets : [];
      updateStats(allTickets);
      renderTickets();
    } catch (error) {
      if (error.status === 401) {
        window.location.href = '/login.html';
        return;
      }
      ui.clearElement(ticketsListEl);
      ui.showAlert(pageAlert, error.message);
    } finally {
      ui.setButtonLoading(refreshBtn, false, 'Actualizando...', 'Actualizar lista');
    }
  }

  function updateCounters() {
    titleCounter.textContent = `${titleInput.value.length} / 120 caracteres (mínimo 5)`;
    descriptionCounter.textContent = `${descriptionInput.value.length} / 2000 caracteres (mínimo 10)`;
  }

  function setupEvents() {
    logoutBtn.addEventListener('click', () => ui.logoutAndRedirect(logoutBtn));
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
      ui.hideAlert(createAlert);

      const title = titleInput.value.trim();
      const description = descriptionInput.value.trim();
      const priority = priorityInput.value;

      if (title.length < 5 || title.length > 120) {
        ui.showAlert(createAlert, 'El título debe tener entre 5 y 120 caracteres.');
        return;
      }

      if (description.length < 10 || description.length > 2000) {
        ui.showAlert(createAlert, 'La descripción debe tener entre 10 y 2000 caracteres.');
        return;
      }

      ui.setButtonLoading(createSubmit, true, 'Creando...', 'Crear ticket');
      try {
        const data = await ui.apiFetch('/api/tickets', {
          method: 'POST',
          body: { title, description, priority }
        });
        createForm.reset();
        updateCounters();
        ui.showAlert(createAlert, `Ticket #${data.ticket.id} creado correctamente.`, 'success');
        await loadTickets();
        await loadTicketDetail(data.ticket.id);
      } catch (error) {
        if (error.status === 401) {
          window.location.href = '/login.html';
          return;
        }
        ui.showAlert(createAlert, error.message);
      } finally {
        ui.setButtonLoading(createSubmit, false, 'Creando...', 'Crear ticket');
      }
    });
  }

  async function init() {
    setupEvents();
    updateCounters();

    try {
      const data = await ui.apiFetch('/api/auth/me');
      ui.setCsrfToken(data.csrfToken);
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
