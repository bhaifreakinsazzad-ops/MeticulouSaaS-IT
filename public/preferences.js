// Apply a returning visitor's preferences before the first stylesheet paints.
try {
  const root = document.documentElement;
  root.classList.toggle('dark', localStorage.getItem('msit_pref_theme') !== 'light');
  root.lang = localStorage.getItem('msit_pref_locale') === 'en' ? 'en' : 'bn';
} catch {
  // Keep the defaults in index.html if storage is unavailable.
}
