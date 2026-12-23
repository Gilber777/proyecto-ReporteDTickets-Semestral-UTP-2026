(function initIndex() {
  'use strict';

  async function redirectBySession() {
    try {
      const data = await window.DTickets.apiFetch('/api/auth/me');
      if (data && data.user) {
        window.location.replace(data.user.role === 'admin' ? '/admin.html' : '/dashboard.html');
        return;
      }
    } catch {
      // Sin sesión activa: redirigir al login.
    }
    window.location.replace('/login.html');
  }

  void redirectBySession();
})();
