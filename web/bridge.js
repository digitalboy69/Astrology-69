/* Connects the app's own pages to the private API. The server calculates and sends back the parts of the screen that changed. */
(function () {
  const $ = id => document.getElementById(id), API = window.API;
  let profile = null, events = [], busy = false;
  let lastTry = null;
  const toast = (text, action) => { let n = $('a69Toast'); if (!n) { n = document.createElement('div'); n.id = 'a69Toast'; n.style.cssText = 'position:fixed;left:16px;right:16px;bottom:96px;z-index:100001;padding:12px 14px;border-radius:12px;background:#151827;border:1px solid #8a6d2f;color:#f5d97b;font:14px system-ui;text-align:center'; document.body.append(n); } n.textContent = text; if (action) { const b = document.createElement('button'); b.textContent = action; b.style.cssText = 'margin-left:10px;padding:4px 12px;border-radius:99px;border:1px solid #8a6d2f;background:transparent;color:#f5d97b'; b.onclick = () => { n.hidden = true; lastTry && lastTry(); }; n.append(b); } n.hidden = false; clearTimeout(n._t); n._t = setTimeout(() => { n.hidden = true; }, action ? 12000 : 5000); };

  window.openExportModal = () => toast('Export is not connected to the server yet.');

  /* sign in */
  function gate() {
    if (API.session || $('a69Gate')) return;
    const box = document.createElement('div'); box.id = 'a69Gate';
    box.innerHTML = '<form><h2>Vedic Astro Suite</h2><p>Sign in to see your chart.</p><input type="email" autocomplete="email" placeholder="Email" required><input type="password" autocomplete="current-password" placeholder="Password" minlength="6" required><button type="submit">Continue with sign in</button><button type="button" data-a="new">Create account</button><button type="button" data-a="forgot">Forgot password</button><p class="err"></p></form>';
    document.body.append(box);
    const form = box.querySelector('form'), [email, pw] = box.querySelectorAll('input'), msg = box.querySelector('.err');
    const run = async fn => { msg.textContent = ''; try { await fn(); if (API.session) { box.remove(); const s = $('profileSelect'); if (s.value !== '') s.dispatchEvent(new Event('change')); } } catch (e) { msg.textContent = /invalid login/i.test(e.message) ? 'Wrong email or password.' : e.message; } };
    form.addEventListener('submit', e => { e.preventDefault(); run(() => API.signIn(email.value.trim(), pw.value)); });
    form.querySelector('[data-a=new]').onclick = () => form.reportValidity() && run(async () => { if (!await API.signUp(email.value.trim(), pw.value)) msg.textContent = 'Check your email to confirm, then sign in.'; });
    form.querySelector('[data-a=forgot]').onclick = () => email.reportValidity() && run(async () => { await API.recover(email.value.trim()); msg.textContent = 'If that email has an account, a reset link is on its way.'; });
  }

  /* put the server's parts on the page */
  const own = n => { n.__srv = true; for (const c of n.children) own(c); };
  function apply(parts) {
    // which page is open and where the visitor has scrolled belong to this screen, not to the server
    const open = document.querySelector('#results .app-panel.active'), y = window.scrollY;
    for (const p of parts) {
      const el = $(p.id); if (!el) continue;
      for (const [k, v] of Object.entries(p.attrs)) if (!/^on/i.test(k)) el.setAttribute(k, v);
      if (!('class' in p.attrs)) el.removeAttribute('class'); if (!('style' in p.attrs)) el.removeAttribute('style');
      if (p.id === 'intakeSection') continue;
      el.innerHTML = p.html;
      el.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name)) n.removeAttribute(a.name); }));
      own(el);
    }
    if (open && $(open.id)) { document.querySelectorAll('#results .app-panel').forEach(x => x.classList.toggle('active', x.id === open.id)); $('results').classList.add('show'); window.scrollTo(0, y); }
  }

  async function ask(extra) {
    const next = extra ? [...events, extra] : [];
    const slow = setTimeout(() => toast('Waking up the server, one moment...'), 4000);
    busy = true; const veil = setTimeout(() => $('loadingOverlay') && $('loadingOverlay').classList.add('show'), 700);
    try {
      const out = await API.screen({ profile, events: next.slice(-40), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ayanamsa: ($('aynSel') && $('aynSel').value) || 'lahiri' });
      apply(out.parts); if (!extra || out.parts.length) events = next;
      return out;
    } catch (e) {
      lastTry = () => ask(extra); toast(e.message, e.status === 402 ? null : 'Try again'); if (e.status === 401) { await API.signOut(); gate(); }
    } finally { clearTimeout(slow); clearTimeout(veil); busy = false; $('loadingOverlay') && $('loadingOverlay').classList.remove('show'); }
  }

  /* the birth form: same checks as the app, calculation on the server */
  $('birthForm').addEventListener('submit', async e => {
    e.preventDefault(); e.stopImmediatePropagation();
    if (busy) return;
    const banner = $('errorBanner'), fail = t => { banner.textContent = t; banner.classList.add('show'); };
    banner.classList.remove('show');
    const name = $('profileName').value.trim(), dob = window.inDobValue ? inDobValue() : $('dobInput').value, tob = $('tobInput').value, tz = parseFloat($('tzInput').value);
    if (!name || !dob || !tob) return fail('Almost there! Please add: ' + [!name && 'your name', !dob && 'the date you were born', !tob && 'the time you were born (tap "No idea" if unsure)'].filter(Boolean).join(', ') + '.');
    if (selectedLat === null || selectedLon === null) return fail('Please tap your city in the list that appears under the box (or use the map pin) so we know where you were born.');
    profile = { name, dob, tob: tob.slice(0, 5), tz, place: placeInput.value, lat: selectedLat, lon: selectedLon, savedAt: Date.now() };
    try { const all = loadProfiles(), i = all.findIndex(p => p.name === name && p.dob === dob && p.tob === profile.tob && p.place === profile.place); i >= 0 ? all[i] = profile : all.push(profile); saveProfiles(all); refreshProfileSelect(); } catch (x) { /* storage full or blocked */ }
    cast(profile);
  }, true);

  /* screen modes, as the app switches them */
  const chartScreen = on => { $('intakeSection').style.display = on ? 'none' : ''; $('appTabbar').classList.toggle('show', on); if (!on) $('results').classList.remove('show'); };
  async function cast(p) {
    profile = p; events = []; opened.clear(); $('results').classList.remove('show'); $('intakeSection').style.display = 'none';
    const key = JSON.stringify([await buildId(), p.name, p.dob, p.tob, p.tz, p.lat, p.lon, p.place, $('aynSel') && $('aynSel').value, new Date().toDateString()]);
    const saved = await recall(key);
    if (saved) apply(saved);
    else { const out = await ask(); if (!out) return chartScreen(false); remember(key, out.parts); }
    if (profile !== p) return;
    chartScreen(true); $('results').classList.add('show'); try { switchAppTab('panel-home'); } catch (x) {} window.scrollTo(0, 0);
  }

  /* the last chart stays on this phone, so reopening it the same day needs no waiting (cleared on sign out) */
  // the saved chart is only reused while the server is the same version, so an update always shows up
  let build = null;
  const buildId = () => build || (build = Promise.race([fetch(window.CONFIG.API_BASE + '/api/health').then(r => r.json()).then(j => (j.data || j).build || ''), new Promise(r => setTimeout(() => r(''), 2500))]).catch(() => ''));
  const STORE = 'a69-chart', SLOT = '/__last-chart';
  async function recall(key) {
    try { const hit = await (await caches.open(STORE)).match(SLOT); const v = hit && await hit.json(); return v && v.key === key && Date.now() - v.at < 6 * 3600e3 ? v.parts : null; } catch (e) { return null; }
  }
  async function remember(key, parts) {
    try { await (await caches.open(STORE)).put(SLOT, new Response(JSON.stringify({ key, at: Date.now(), parts }), { headers: { 'Content-Type': 'application/json' } })); } catch (e) { /* storage full or blocked */ }
  }
  // two pages take long to work out, so the server draws them only when they are opened
  const opened = new Set(), switchTo = window.switchAppTab;
  window.switchAppTab = function (id) {
    const r = switchTo.apply(this, arguments);
    if ((id === 'panel-vbday' || id === 'panel-tithi') && profile && !busy && !opened.has(id)) ask({ type: 'open', id, path: [] }).then(out => { if (out) opened.add(id); });
    return r;
  };
  function fill(p) {
    $('profileName').value = p.name || ''; $('dobInput').value = p.dob || ''; $('tobInput').value = p.tob || ''; placeInput.value = p.place || '';
    selectedLat = p.lat ?? null; selectedLon = p.lon ?? null;
    if ($('coordReadout')) $('coordReadout').textContent = p.lat != null ? p.lat.toFixed(4) + '°, ' + p.lon.toFixed(4) + '°' : '— not yet selected —';
    [...$('tzInput').options].forEach(o => { if (parseFloat(o.value) === p.tz) o.selected = true; });
    try { if (window.inLoadDob) inLoadDob(p.dob); inSyncFriendly(); inUpdate(); } catch (x) {}
  }
  function blank() { $('birthForm').reset(); selectedLat = selectedLon = null; $('profileSelect').value = ''; profile = null; chartScreen(false); window.scrollTo(0, 0); }
  $('profileSelect').addEventListener('change', e => {
    const p = e.target.value === '' ? null : loadProfiles()[e.target.value];
    try { p ? localStorage.setItem('VedicAstrology_lastProfileIdx', e.target.value) : localStorage.removeItem('VedicAstrology_lastProfileIdx'); } catch (x) {}
    if (!p) return chartScreen(false);
    fill(p); if (API.session) cast(p);
  });
  $('newProfileBtn') && $('newProfileBtn').addEventListener('click', blank);
  $('deleteProfileBtn') && $('deleteProfileBtn').addEventListener('click', () => {
    const i = $('profileSelect').value; if (i === '') return;
    if (!confirm('Delete this profile from this browser?')) return;
    const all = loadProfiles(); all.splice(i, 1); saveProfiles(all); refreshProfileSelect(); blank();
  });
  $('aynSel') && $('aynSel').addEventListener('change', () => { if (profile) cast(profile); });

  /* taps and choices inside the server-drawn parts go back to the server */
  function address(el) {
    const path = [];
    while (el && !(el.id && el.__srv)) {
      const parent = el.parentElement; if (!parent || !el.__srv) return null;
      path.unshift([el.localName.toLowerCase(), [...parent.children].filter(c => c.__srv && c.localName === el.localName).indexOf(el)]);
      el = parent;
    }
    return el ? { id: el.id, path } : null;
  }
  document.addEventListener('click', e => {
    // anything drawn by the server may have a tap handler on the server (often one shared handler on the page), so every tap there is sent
    const t = e.target; if (!t || !t.__srv) return;
    const go = t.closest('[data-go]'); if (go) { e.preventDefault(); e.stopPropagation(); switchAppTab(go.dataset.go); return; }
    if (t.closest('summary,select,input,textarea,label') || t.closest('a[href^="http"],a[href^="mailto:"],a[href^="tel:"]')) return;
    const at = address(t); if (!at || !profile) return;
    e.preventDefault(); e.stopPropagation();
    if (!busy) ask(Object.assign({ type: 'click' }, at));
  }, true);
  document.addEventListener('change', e => {
    const t = e.target; if (!t.__srv || !t.closest('[data-rl]')) return;
    const at = address(t); if (at && !busy && profile) ask(Object.assign({ type: 'change', value: t.value }, t.type === 'checkbox' || t.type === 'radio' ? { checked: t.checked } : {}, at));
  }, true);
  gate();
  // wake the server while the visitor is still reading the first screen
  fetch(window.CONFIG.API_BASE + '/api/health').catch(() => {});
})();
