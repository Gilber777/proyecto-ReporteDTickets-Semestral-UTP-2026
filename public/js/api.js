(function initApiModule(global) {
  'use strict';

  // El token CSRF vive únicamente en memoria de ejecución (sin persistencia en el navegador).
  let csrfToken = null;

  const STATUS_LABELS = Object.freeze({
    open: 'Abierto',
    in_progress: 'En progreso',
    resolved: 'Resuelto',
    closed: 'Cerrado'
  });

  const PRIORITY_LABELS = Object.freeze({
    low: 'Baja',
    medium: 'Media',
    high: 'Alta',
    critical: 'Crítica'
  });

  function setCsrfToken(token) {
    csrfToken = typeof token === 'string' && token.length > 0 ? token : null;
  }

  function getCsrfToken() {
    return csrfToken;
  }

  async function apiFetch(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    const isMutating = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (isMutating && csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    let response;
    try {
      response = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined
      });
    } catch {
      const error = new Error('No se pudo conectar con el servidor. Verifica tu conexión.');
      error.status = 0;
      error.code = 'NETWORK_ERROR';
      throw error;
    }

    let payload = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const serverMessage = payload && payload.error && payload.error.message
        ? payload.error.message
        : 'Ocurrió un error al procesar la solicitud.';
      const error = new Error(serverMessage);
      error.status = response.status;
      error.code = payload && payload.error && payload.error.code
        ? payload.error.code
        : 'REQUEST_ERROR';
      throw error;
    }

    return payload;
  }

  function clearElement(element) {
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function showAlert(container, message, type = 'error') {
    if (!container) {
      return;
    }
    clearElement(container);
    container.className = `alert alert-${type}`;
    container.textContent = message;
  }

  function hideAlert(container) {
    if (!container) {
      return;
    }
    container.textContent = '';
    container.className = 'alert hidden';
  }

  function statusLabel(status) {
    return STATUS_LABELS[status] || String(status || '');
  }

  function priorityLabel(priority) {
    return PRIORITY_LABELS[priority] || String(priority || '');
  }

  function createStatusBadge(status) {
    const safeStatus = Object.hasOwn(STATUS_LABELS, status) ? status : 'open';
    return createEl('span', `badge badge-status-${safeStatus}`, statusLabel(safeStatus));
  }

  function createPriorityBadge(priority) {
    const safePriority = Object.hasOwn(PRIORITY_LABELS, priority) ? priority : 'medium';
    return createEl('span', `badge badge-priority-${safePriority}`, priorityLabel(safePriority));
  }

  function formatDate(isoString) {
    if (!isoString) {
      return '—';
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return '—';
    }
    return new Intl.DateTimeFormat('es-PA', {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(date);
  }

  function byteLengthUtf8(str) {
    return new TextEncoder().encode(str).length;
  }

  function setButtonLoading(button, isLoading, loadingText, defaultText) {
    if (!button) {
      return;
    }
    button.disabled = isLoading;
    button.textContent = isLoading ? loadingText : defaultText;
  }

  async function logoutAndRedirect(button) {
    const pageAlert = document.getElementById('page-alert');
    hideAlert(pageAlert);
    setButtonLoading(button, true, 'Cerrando...', 'Cerrar sesión');

    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });

      setCsrfToken(null);
      window.location.href = '/login.html';
    } catch {
      setButtonLoading(button, false, 'Cerrando...', 'Cerrar sesión');

      showAlert(
        pageAlert,
        'No se pudo cerrar la sesión. Tu sesión podría seguir activa. Verifica tu conexión e inténtalo nuevamente.'
      );
    }
  }

  function createMetaField(label, content) {
    const box = createEl('div');
    box.appendChild(createEl('span', 'detail-meta-label', label));
    box.appendChild(typeof content === 'string' ? createEl('span', null, content) : content);
    return box;
  }

  function renderTicketList(container, tickets, { selectedTicketId, emptyMessage, buildExtraMeta, onSelect }) {
    clearElement(container);

    if (tickets.length === 0) {
      container.appendChild(createEl('div', 'empty-state', emptyMessage));
      return;
    }

    for (const ticket of tickets) {
      const className = ticket.id === selectedTicketId ? 'ticket-item ticket-item--active' : 'ticket-item';
      const item = createEl('button', className);
      item.type = 'button';

      const top = createEl('div', 'ticket-item-top');
      top.appendChild(createEl('h3', 'ticket-item-title', ticket.title));
      top.appendChild(createEl('span', 'ticket-id', `#${ticket.id}`));

      const meta = createEl('div', 'ticket-item-meta');
      meta.appendChild(createStatusBadge(ticket.status));
      meta.appendChild(createPriorityBadge(ticket.priority));
      if (typeof buildExtraMeta === 'function') {
        for (const extra of buildExtraMeta(ticket)) {
          meta.appendChild(extra);
        }
      }
      meta.appendChild(createEl('span', null, formatDate(ticket.created_at)));

      item.appendChild(top);
      item.appendChild(meta);
      item.addEventListener('click', () => {
        onSelect(ticket.id);
      });

      container.appendChild(item);
    }
  }

  function renderTicketDetailContent(
    container,
    ticket,
    { showAuthor = false, showUpdated = false, observationsHeading, emptyObservationsText }
  ) {
    clearElement(container);

    const header = createEl('div', 'ticket-item-top');
    header.appendChild(createEl('h3', 'card-title', ticket.title));
    header.appendChild(createEl('span', 'ticket-id', `#${ticket.id}`));

    const meta = createEl('div', 'detail-meta');
    if (showAuthor) {
      meta.appendChild(createMetaField('Solicitante', `${ticket.author_name} (${ticket.author_email})`));
    }
    meta.appendChild(createMetaField('Estado', createStatusBadge(ticket.status)));
    meta.appendChild(createMetaField('Prioridad', createPriorityBadge(ticket.priority)));
    meta.appendChild(createMetaField('Creado', formatDate(ticket.created_at)));
    if (showUpdated) {
      meta.appendChild(createMetaField('Actualizado', formatDate(ticket.updated_at)));
    }

    const obsList = createEl('div', 'observations-list');
    const observations = Array.isArray(ticket.observations) ? ticket.observations : [];
    if (observations.length === 0) {
      obsList.appendChild(createEl('div', 'empty-state', emptyObservationsText));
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

    container.appendChild(header);
    container.appendChild(meta);
    container.appendChild(createEl('h4', 'card-title', 'Descripción'));
    container.appendChild(createEl('p', 'detail-description', ticket.description));
    container.appendChild(createEl('hr', 'section-divider'));
    container.appendChild(createEl('h4', 'card-title', observationsHeading));
    container.appendChild(obsList);
  }

  async function fetchTicketDetailGuarded({
    ticketId,
    detailContainer,
    alertContainer,
    isCurrent,
    onLoaded,
    onBeforeLoad,
    errorFallbackText
  }) {
    hideAlert(alertContainer);
    if (typeof onBeforeLoad === 'function') {
      onBeforeLoad();
    }
    clearElement(detailContainer);
    detailContainer.appendChild(createEl('div', 'empty-state', 'Cargando detalle...'));

    try {
      const data = await apiFetch(`/api/tickets/${ticketId}`);
      if (!isCurrent()) {
        return;
      }
      onLoaded(data.ticket);
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      if (error.status === 401) {
        window.location.href = '/login.html';
        return;
      }
      clearElement(detailContainer);
      if (errorFallbackText) {
        detailContainer.appendChild(createEl('div', 'empty-state', errorFallbackText));
      }
      showAlert(alertContainer, error.message);
    }
  }

  global.DTickets = Object.freeze({
    setCsrfToken,
    getCsrfToken,
    apiFetch,
    clearElement,
    createEl,
    showAlert,
    hideAlert,
    statusLabel,
    priorityLabel,
    createStatusBadge,
    createPriorityBadge,
    formatDate,
    byteLengthUtf8,
    setButtonLoading,
    logoutAndRedirect,
    renderTicketList,
    renderTicketDetailContent,
    fetchTicketDetailGuarded
  });
})(window);
