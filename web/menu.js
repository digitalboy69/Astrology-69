/* The menus and small windows of the app: opening and closing only (the app's own pages hold these in a file that also has calculations). */
(function () {
  const $ = id => document.getElementById(id), show = (id, on) => $(id) && $(id).classList.toggle('show', on);
  const bind = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', fn); };
  // sign in / sign out, inside the profiles menu
  function account() {
    const dev = $('contactDevBtn'); if (!dev || !window.API) return;
    let box = $('a69Acct'); if (!box) { box = document.createElement('div'); box.id = 'a69Acct'; box.style.cssText = 'grid-column:1/-1;flex:none!important;width:100%!important;height:auto!important;min-height:0!important;box-sizing:border-box;margin:12px 0;padding:12px 14px;border:1px solid var(--border-light,#2a2f45);border-radius:14px;display:flex;align-items:center;gap:10px;justify-content:space-between'; dev.parentNode.insertBefore(box, dev); }
    const s = API.session;
    box.innerHTML = '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:.85rem;color:var(--text-muted,#9aa0b8)">' + (s ? 'Signed in<br><b style="color:var(--text-main,#e9e6df)"></b>' : 'Not signed in') + '</span><button type="button" style="flex:none;min-height:40px;padding:0 18px;border-radius:99px;border:1px solid var(--border-lighter,#8a6d2f);background:transparent;color:var(--gold-bright,#f5d97b);font-weight:600"></button>';
    if (s) box.querySelector('b').textContent = s.email || '';
    const b = box.querySelector('button'); b.textContent = s ? 'Sign out' : 'Sign in';
    b.onclick = async () => { b.disabled = true; try { await API.signOut(); } finally { location.reload(); } };
    setTimeout(() => { const note = document.querySelector('#vxProfHero p'); if (note && s) note.textContent = 'Save a chart to see it here. You are signed in, so use Sign out below when you are done.'; }, 80);
  }
  bind('openMenuBtn', () => { account(); show('mainMenuModal', true); });
  bind('mainMenuClose', () => show('mainMenuModal', false));
  bind('contactDevBtn', () => { show('mainMenuModal', false); show('contactModal', true); });
  bind('contactModalClose', () => show('contactModal', false));
  ['newProfileBtn', 'deleteProfileBtn', 'exportReportBtn'].forEach(id => bind(id, () => show('mainMenuModal', false)));
  ['mainMenuModal', 'contactModal'].forEach(id => bind(id, e => { if (e.target.id === id) show(id, false); }));
})();
