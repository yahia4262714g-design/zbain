// Runs before the first paint so the app never flashes the wrong theme.
(function () {
  var choice = 'auto';
  try {
    choice = localStorage.getItem('theme') || 'auto';
  } catch (e) {}
  var dark = choice === 'dark' || (choice === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#11180c' : '#f2f6ec';
})();
