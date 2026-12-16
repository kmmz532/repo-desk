// Apply before CSS/paint; this preference is independent of GitHub credentials.
(() => {
  const key = 'repoops4gh:theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const valid = (value) => (['light', 'dark', 'auto'].includes(value) ? value : 'auto');
  let preference = 'auto';
  try {
    preference = valid(localStorage.getItem(key));
  } catch {}
  function apply() {
    const dark = preference === 'dark' || (preference === 'auto' && system.matches);
    document.documentElement.dataset.theme = preference;
    document.querySelector('meta[name="theme-color"]').content = dark ? '#1e2027' : '#f0f0f7';
    const select = document.getElementById('theme-preference');
    if (select) select.value = preference;
  }
  apply();
  system.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) {
      preference = valid(event.newValue);
      apply();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('theme-preference');
    select.value = preference;
    select.addEventListener('change', () => {
      preference = valid(select.value);
      try {
        localStorage.setItem(key, preference);
      } catch {}
      apply();
    });
  });
})();
