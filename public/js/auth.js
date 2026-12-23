(function initAuthPage() {
  'use strict';

  const {
    apiFetch,
    setCsrfToken,
    showAlert,
    hideAlert,
    byteLengthUtf8,
    setButtonLoading
  } = window.DTickets;

  const MAX_PASSWORD_BYTES = 72;
  const mode = document.body.getAttribute('data-auth-mode');
  const alertBox = document.getElementById('auth-alert');

  function redirectByRole(user) {
    window.location.href = user && user.role === 'admin' ? '/admin.html' : '/dashboard.html';
  }

  async function checkExistingSession() {
    try {
      const data = await apiFetch('/api/auth/me');
      if (data && data.user) {
        redirectByRole(data.user);
      }
    } catch {
      // 401 esperado cuando el usuario todavía no inició sesión.
    }
  }

  function showPostRegisterNotice() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('registered') === '1') {
      showAlert(alertBox, 'Cuenta creada correctamente. Ya puedes iniciar sesión.', 'success');
    }
  }

  function setupLoginForm() {
    const form = document.getElementById('login-form');
    const submitBtn = document.getElementById('login-submit');
    const emailInput = document.getElementById('login-email');
    const passwordInput = document.getElementById('login-password');

    if (!form) {
      return;
    }

    showPostRegisterNotice();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      hideAlert(alertBox);

      const email = emailInput.value.trim();
      const password = passwordInput.value;

      if (!email || !password) {
        showAlert(alertBox, 'Completa tu correo electrónico y contraseña.');
        return;
      }

      if (byteLengthUtf8(password) > MAX_PASSWORD_BYTES) {
        showAlert(alertBox, 'La contraseña no debe superar 72 bytes.');
        return;
      }

      setButtonLoading(submitBtn, true, 'Verificando...', 'Iniciar sesión');
      try {
        const data = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: { email, password }
        });
        setCsrfToken(data.csrfToken);
        passwordInput.value = '';
        redirectByRole(data.user);
      } catch (error) {
        showAlert(alertBox, error.message);
      } finally {
        setButtonLoading(submitBtn, false, 'Verificando...', 'Iniciar sesión');
      }
    });
  }

  function setupRegisterForm() {
    const form = document.getElementById('register-form');
    const submitBtn = document.getElementById('register-submit');
    const nameInput = document.getElementById('register-name');
    const emailInput = document.getElementById('register-email');
    const passwordInput = document.getElementById('register-password');
    const confirmInput = document.getElementById('register-password-confirm');

    if (!form) {
      return;
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      hideAlert(alertBox);

      const name = nameInput.value.trim();
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      const passwordConfirm = confirmInput.value;

      if (name.length < 2 || name.length > 100) {
        showAlert(alertBox, 'El nombre debe tener entre 2 y 100 caracteres.');
        return;
      }

      if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
        showAlert(alertBox, 'Ingresa un correo electrónico válido.');
        return;
      }

      if (password.length < 10) {
        showAlert(alertBox, 'La contraseña debe tener al menos 10 caracteres.');
        return;
      }

      if (byteLengthUtf8(password) > MAX_PASSWORD_BYTES) {
        showAlert(alertBox, 'La contraseña no debe superar 72 bytes.');
        return;
      }

      if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
        showAlert(alertBox, 'La contraseña debe incluir minúscula, mayúscula y número.');
        return;
      }

      if (password !== passwordConfirm) {
        showAlert(alertBox, 'Las contraseñas no coinciden.');
        return;
      }

      setButtonLoading(submitBtn, true, 'Creando cuenta...', 'Registrarme');
      try {
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: { name, email, password }
        });
        passwordInput.value = '';
        confirmInput.value = '';
        window.location.href = '/login.html?registered=1';
      } catch (error) {
        showAlert(alertBox, error.message);
      } finally {
        setButtonLoading(submitBtn, false, 'Creando cuenta...', 'Registrarme');
      }
    });
  }

  void checkExistingSession();
  if (mode === 'login') {
    setupLoginForm();
  } else if (mode === 'register') {
    setupRegisterForm();
  }
})();
