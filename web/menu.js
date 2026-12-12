/* The menus and small windows of the app: opening and closing only (the app's own pages hold these in a file that also has calculations). */
(function () {
  const $ = id => document.getElementById(id), show = (id, on) => $(id) && $(id).classList.toggle('show', on);
  const bind = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', fn); };
  bind('openMenuBtn', () => show('mainMenuModal', true));
  bind('mainMenuClose', () => show('mainMenuModal', false));
  bind('contactDevBtn', () => { show('mainMenuModal', false); show('contactModal', true); });
  bind('contactModalClose', () => show('contactModal', false));
  ['newProfileBtn', 'deleteProfileBtn', 'exportReportBtn'].forEach(id => bind(id, () => show('mainMenuModal', false)));
  ['mainMenuModal', 'contactModal'].forEach(id => bind(id, e => { if (e.target.id === id) show(id, false); }));
})();
