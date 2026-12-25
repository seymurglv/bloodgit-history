// Runs before the first paint, so a saved theme doesn't flash.
(() => {
  document.documentElement.classList.add('js');
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch { /* storage may be off */ }
  document.documentElement.dataset.theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
})();
