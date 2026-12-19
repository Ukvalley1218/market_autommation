// Runs before the first paint so a dark-theme user never sees a white flash.
(function () {
  var theme = 'system';
  try { theme = JSON.parse(localStorage.getItem('gv-ui')).state.theme; } catch { /* first visit */ }
  var dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
