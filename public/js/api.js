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
    logoutAndRedirect
  });
})(window);
