/* Web account deletion (delete-account.html): log in once with a short-lived session, then delete the account. */
(function () {
  const cfg = window.NN.config;
  const base = String(cfg.apiBase || '').replace(/\/+$/, '');
  const form = document.getElementById('del');
  const err = form.querySelector('.form-err');
  const btn = form.querySelector('button');
  if (!base) {
    form.innerHTML = '<p>This version of Ekigo has no online accounts, so there is nothing to delete here. Progress is stored only on your device: remove it in the app with <b>Me → Delete All My Data</b>, or by uninstalling the app.</p>';
    return;
  }
  async function call(path, body, token) {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    let res;
    try { res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); } catch (e) { throw new Error('Can\'t reach the Ekigo server. Check your connection and try again.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
    return data;
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const login = form.login.value.trim();
    const password = form.password.value;
    if (!login || !password) { err.textContent = 'Enter your email or username and your password.'; return; }
    if (!form.querySelector('#sure').checked) { err.textContent = 'Tick the box to confirm.'; return; }
    btn.disabled = true; btn.textContent = 'Deleting…';
    try {
      const s = await call('/v1/auth/login', { login, password, device: 'Account Deletion Page' });
      await call('/v1/me/delete', { password }, s.token);
      document.getElementById('doc').innerHTML = '<div class="acct-head"><h1>Your Account Has Been Deleted</h1><p class="muted">Your account and its synced progress have been erased. We\'ve sent a confirmation to your email address. Sorry to see you go, and good luck with your Japanese. またね！</p></div>';
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false; btn.textContent = 'Delete My Account Permanently';
    } finally { form.password && (form.password.value = ''); }
  });
})();
