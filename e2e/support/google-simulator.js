/*
 * Stand-in for https://accounts.google.com/gsi/client (Google Identity Services), served by Playwright
 * route interception. renderButton() draws a "Sign in with Google (test)" button; clicking it asks the
 * e2e API for a simulated ID token for window.__googleIdentity ({ email, name, ... }) and passes it to
 * the callback given to initialize(), exactly like the real library.
 */
(function () {
  var config = null;
  function identity() {
    return window.__googleIdentity || JSON.parse(window.localStorage.getItem('__googleIdentity') || 'null') || { email: 'tester@gmail.com', name: 'Google Tester' };
  }
  window.google = {
    accounts: {
      id: {
        initialize: function (c) {
          config = c;
        },
        renderButton: function (el) {
          var b = document.createElement('button');
          b.type = 'button';
          b.textContent = 'Sign in with Google (test)';
          b.setAttribute('aria-label', 'Sign in with Google (test)');
          b.style.cssText = 'height:40px;padding:0 16px;border:1px solid #dadce0;border-radius:20px;background:#fff;font:14px sans-serif';
          b.addEventListener('click', function () {
            fetch('/api/__e2e/google/credential', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ aud: config.client_id }, identity())) })
              .then(function (r) { return r.json(); })
              .then(function (j) { config.callback({ credential: j.data.credential, select_by: 'btn' }); });
          });
          el.innerHTML = '';
          el.appendChild(b);
        },
        prompt: function () {},
        disableAutoSelect: function () {},
        cancel: function () {},
      },
    },
  };
})();
