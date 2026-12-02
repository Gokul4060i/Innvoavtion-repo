/* Applies the saved colour theme before the page paints (no flash of the wrong theme).
   Loaded as a file, not inline, so it passes the Content-Security-Policy (script-src 'self'). */
(function () {
  var theme = 'dark';
  try {
    var saved = localStorage.getItem('ownora-theme');
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch (_) { /* storage blocked: keep the default */ } // eslint-disable-line no-unused-vars
  var root = document.documentElement;
  root.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#ffffff' : '#111111');
})();
