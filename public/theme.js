// Runs before the first paint so the app never flashes the wrong theme.
(function () {
  var choice = 'auto';
  try {
    choice = localStorage.getItem('theme') || 'auto';
  } catch (e) {}
  // Set only when the app is shown inside another page that has its own theme.
  var host = document.documentElement.dataset.theme || '';
  document.documentElement.dataset.hostTheme = host;
  var auto = host || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  var dark = (choice === 'auto' ? auto : choice) === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#11180c' : '#f2f6ec';
})();
