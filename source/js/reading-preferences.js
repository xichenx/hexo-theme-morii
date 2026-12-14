(() => {
  const t = (...args) => window.MoriiI18n ? window.MoriiI18n.t(...args) : args[0].replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i) + 1] ?? ''));
  const article = document.querySelector('.article-body');
  const settings = document.querySelector('.reading-settings');
  if (!article || !settings) return;
  const focus = document.getElementById('reading-focus-toggle');
  const status = document.getElementById('reading-settings-status');
  const key = 'morii-reading-preferences';
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key) || '{}'); } catch { saved = {}; }
  const state = { focus: saved?.focus === true };
  const render = () => {
    document.documentElement.classList.toggle('reading-focus', state.focus);
    focus.setAttribute('aria-pressed', String(state.focus));
    // The reading progress and active heading depend on the new layout.
    window.dispatchEvent(new Event('resize'));
  };
  const persist = message => {
    render();
    try {
      localStorage.setItem(key, JSON.stringify(state));
      status.textContent = message;
    } catch { status.textContent = t("{0} 当前浏览器无法保存，下次进入将恢复默认。", message); }
  };
  focus.addEventListener('click', () => { state.focus = !state.focus; persist(state.focus ? t("已开启专注阅读，目录仍可展开查看。") : t("已退出专注阅读。")); });
  document.getElementById('reading-settings-reset').addEventListener('click', () => {
    state.focus = false;
    render();
    try { localStorage.removeItem(key); } catch { /* Preferences still reset for this page. */ }
    status.textContent = t("已恢复默认阅读布局。");
  });
  document.addEventListener('click', event => {
    if (settings.open && !settings.contains(event.target)) settings.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !settings.open || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    settings.open = false;
    settings.querySelector('summary')?.focus();
  });
  settings.hidden = false;
  render();
})();
