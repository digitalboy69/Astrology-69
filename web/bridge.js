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
      if (window.A69Pages) A69Pages.refresh(p.id);   // a block of this panel that comes from JSON goes back over the server's drawing
    }
    if (open && $(open.id)) { document.querySelectorAll('#results .app-panel').forEach(x => x.classList.toggle('active', x.id === open.id)); $('results').classList.add('show'); window.scrollTo(0, y); }
  }

  // Every screen the server sends is kept on this phone, so the same screen later needs no waiting. The key holds the server version, the person, the settings, today's date and every tap so far.
  const SCREENS = 'a69-screens', KEEP = 200, FRESH = 24 * 3600e3;
  async function slot(next, zone, ayn) {
    const raw = JSON.stringify([await buildId(), profile.name, profile.dob, profile.tob, profile.tz, profile.lat, profile.lon, profile.place, zone, ayn, new Date().toDateString(), next.slice(-40)]);
    let h; try { h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (e) { h = String(raw.length) + '-' + raw.split('').reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7); }
    return '/__s/' + h;
  }
  // Three places to look, nearest first: memory (this visit) -> the phone's storage (a day, or a week as a backup) -> the server.
  const mem = new Map(), flying = new Map(), STALE = 7 * 24 * 3600e3;
  async function recall(k) {
    if (mem.has(k)) { const m = mem.get(k); return m.to ? recall(m.to) : m; }
    try { const hit = await (await caches.open(SCREENS)).match(k); const v = hit && await hit.json(); if (v && Date.now() - v.at < STALE) { if (v.to) return v.to === k ? null : recall(v.to); mem.set(k, v); return v; } } catch (e) { /* storage blocked: go to the server */ }
    return null;
  }
  async function remember(k, parts, to) {
    const v = to ? { at: Date.now(), to } : { at: Date.now(), parts }; mem.set(k, v); if (mem.size > KEEP) mem.delete(mem.keys().next().value);
    try { const c = await caches.open(SCREENS); await c.put(k, new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } })); const all = await c.keys(); for (const old of all.slice(0, Math.max(0, all.length - KEEP))) await c.delete(old); } catch (e) { /* storage full or blocked */ }
  }
  let pill = null;
  const wait = on => { if (!pill) { pill = document.createElement('div'); pill.textContent = 'Please wait a sec…'; pill.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:100001;padding:10px 18px;border-radius:99px;background:#151827;border:1px solid #8a6d2f;color:#f5d97b;font:14px system-ui'; document.body.append(pill); } pill.hidden = !on; };
  let lastTap = 0, bgCtl = null;
  const bgStop = () => { if (bgCtl) { bgCtl.abort(); bgCtl = null; } };   // priority 0: a tap always goes first, background loading steps aside
  async function ask(extra) {
    if (extra) { lastTap = Date.now(); bgStop(); }
    const next = extra ? [...events, extra] : [];
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, ayn = ($('aynSel') && $('aynSel').value) || 'lahiri';
    const kOne = extra ? await slot([extra], zone, ayn) : null;     // a choice drawn ahead of time (or an opened page) is saved by itself, whatever was tapped before
    const one = kOne && await recall(kOne);
    if (one && Date.now() - one.at < FRESH) { apply(one.parts); events = next; return { parts: one.parts, cached: true }; }
    const k = await slot(extra && extra.type === 'open' ? [extra] : next, zone, ayn), hit = await recall(k), fresh = hit && Date.now() - hit.at < FRESH;
    const show = (parts, note) => { apply(parts); if (!extra || parts.length) events = next; if (note) toast(note); return { parts, cached: true }; };
    if (fresh) return show(hit.parts);                                                         // 1. data is here: no server
    if (navigator.onLine === false) {                                                          // 2. no signal
      if (hit) return show(hit.parts, 'No internet: showing your saved copy.');
      toast('No internet, and this screen is not saved on your phone yet.', 'Try again'); lastTry = () => ask(extra); return;
    }
    const slow = setTimeout(() => toast('Waking up the server, one moment...'), 4000);
    busy = true; const veil = setTimeout(() => { if (extra) wait(true); else $('loadingOverlay') && $('loadingOverlay').classList.add('show'); }, 500);
    try {
      let job = flying.get(k);                                                                  // 3. someone already asked the same thing: share that answer
      if (!job) { job = API.screen({ profile, events: next.slice(-40), zone, ayanamsa: ayn }); flying.set(k, job); job.finally(() => flying.delete(k)).catch(() => {}); }
      const out = await job;
      apply(out.parts); if (!extra || out.parts.length) events = next; remember(k, out.parts);
      return out;
    } catch (e) {
      if (hit && e.status !== 401 && e.status !== 402) return show(hit.parts, 'Server is not answering: showing your older saved copy.');   // 4. server down: use the old copy
      lastTry = () => ask(extra); toast(e.message, e.status === 402 ? null : 'Try again'); if (e.status === 401) { await API.signOut(); gate(); }
    } finally { clearTimeout(slow); clearTimeout(veil); busy = false; wait(false); $('loadingOverlay') && $('loadingOverlay').classList.remove('show'); }
  }

  // Priority 1: background loading. One request at a time, only when the page is idle (no tap for 1.5 s, tab visible),
  // and a tap cancels the request in flight; that job goes back to the front of the line and runs again later.
  const SLICES = 6;
  const quiet = p => new Promise(res => {
    const go = () => {
      if (profile !== p) return res(false);
      if (busy || document.hidden || Date.now() - lastTap < 1500) return setTimeout(go, 500);
      (window.requestIdleCallback || (f => setTimeout(f, 2000)))(() => res(true), { timeout: 2000 });
    };
    go();
  });
  async function warm(p) {
    const c = navigator.connection || {};
    if (c.saveData || navigator.onLine === false) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, ayn = ($('aynSel') && $('aynSel').value) || 'lahiri';
    const bundleKey = await slot([{ type: 'bundle' }], zone, ayn);
    const jobs = [];
    if (!(await recall(bundleKey))) for (let i = 0; i < SLICES; i++) jobs.push({ kind: 'slice', i });
    for (const id of ['panel-vbday', 'panel-tithi', 'panel-reading', 'panel-lagnas', 'panel-transits', 'panel-transit']) jobs.push({ kind: 'open', id });
    let failed = 0, sliceDone = 0, tries = 0;
    while (jobs.length && tries++ < 40) {
      if (!(await quiet(p))) return;
      const job = jobs[0]; bgCtl = new AbortController();
      try {
        if (job.kind === 'slice') {
          const out = await API.bundle({ profile: p, zone, ayanamsa: ayn, shards: SLICES, shard: job.i }, { signal: bgCtl.signal });
          if (profile !== p) return;
          for (const s of out.screens || []) {
            const main = await slot([s.ev], zone, ayn); await remember(main, s.parts);
            for (const a of s.alias || []) await remember(await slot([a], zone, ayn), null, main);   // the same screen under the address of the very first tap
          }
          sliceDone++;
        } else {
          const next = [{ type: 'open', id: job.id, path: [] }], k = await slot(next, zone, ayn), hit = await recall(k);
          if (!(hit && Date.now() - hit.at < FRESH)) { const out = await API.screen({ profile: p, events: next, zone, ayanamsa: ayn }, { ms: 20000, signal: bgCtl.signal }); remember(k, out.parts); }
        }
        jobs.shift();
      } catch (e) {
        if (e && e.aborted) continue;                       // a tap cancelled it: same job again when idle
        jobs.shift(); failed++;                              // timeouts and errors are not retried in the background
      } finally { bgCtl = null; }
    }
    if (sliceDone === SLICES && !failed) remember(bundleKey, []);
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
    const out = await ask(); if (!out) return chartScreen(false);
    if (profile !== p) return;
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (x) {}
    if (window.A69Pages) A69Pages.reset(birthOf(p, ($('aynSel') && $('aynSel').value) || 'lahiri'), (p.place || '').split(',')[0], p.name || '');
    lastTap = Date.now(); loadJson(p); warm(p);          // starts only after 1.5 s without a tap
    chartScreen(true); $('results').classList.add('show'); try { switchAppTab('panel-home'); } catch (x) {} window.scrollTo(0, 0);
  }


  // Plain JSON from the API (chart, every divisional chart, dasha). The chart pictures are drawn from it here, so a D-chart tap shows at once; the server's text for that chart follows.
  const birthOf = (p, ayn) => { const [y, m, d] = p.dob.split('-').map(Number), [hh, mm] = p.tob.split(':').map(Number); return { year: y, month: m, day: d, hour: hh, minute: mm, lat: p.lat, lon: p.lon, tz: p.tz, ayanamsa: ayn }; };
  async function loadJson(p) {
    const D = window.A69Draw; if (!D) return;
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, ayn = ($('aynSel') && $('aynSel').value) || 'lahiri', k = await slot([{ type: 'json' }], zone, ayn);
      let hit = await recall(k), data = hit && Date.now() - hit.at < FRESH ? hit.parts : null;
      if (!data) {
        const [y, m, d] = p.dob.split('-').map(Number), [hh, mm] = p.tob.split(':').map(Number);
        data = (await API.call('/api/chart/bootstrap', { birth: { year: y, month: m, day: d, hour: hh, minute: mm, lat: p.lat, lon: p.lon, tz: p.tz, ayanamsa: ayn } }, { ms: 20000 })).data;
        remember(k, data);                                    // saved with the screens (the field is called parts there)
      }
      if (profile === p) D.set(data.chart);
    } catch (e) { /* the server-drawn screens still work */ }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-varga-quick],#vgRail .vg-tile[data-k]'), D = window.A69Draw;
    if (!b || !D || !D.data) return;
    const key = b.dataset.vargaQuick || b.dataset.k, old = document.querySelector('#vargaDisplayContainer svg.varga-chart-svg');
    if (!old || !D.data.vargas[key]) return;
    const m = /id="([nws])b\d+"/.exec(old.outerHTML), svg = D.svg(key, m ? m[1] : 'n');
    if (svg) old.outerHTML = svg;
  }, true);

  // the saved screens are only reused while the server is the same version, so an update always shows up
  let build = null;
  const buildId = () => build || (build = Promise.race([fetch(window.CONFIG.API_BASE + '/api/health').then(r => r.json()).then(j => (j.data || j).build || ''), new Promise(r => setTimeout(() => r(''), 2500))]).catch(() => ''));
  // two pages take long to work out, so the server draws them only when they are opened
  const SERVER_PAGES = ['panel-vbday', 'panel-tithi', 'panel-reading', 'panel-transits', 'panel-transit', 'panel-lagnas'];   // the first screen leaves these out; each is fetched when opened (and quietly ahead of time)
  const opened = new Set(), switchTo = window.switchAppTab;
  window.switchAppTab = function (id) {
    const r = switchTo.apply(this, arguments);
    if (window.A69Pages && profile) A69Pages.open(id);
    if (SERVER_PAGES.includes(id) && profile && !busy && !opened.has(id)) ask({ type: 'open', id, path: [] }).then(out => { if (out) opened.add(id); });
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
  // Taps that only open, close or copy something on the page. Add a selector here (or mark an element data-ui-only) to keep a tap off the server.
  const UI_ONLY = 'details,summary,[data-ui-only],[data-copy],.copy-btn';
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
    if (t.closest(UI_ONLY)) return;     // pure screen furniture is handled by the page's own scripts, no server
    if (t.closest('summary,select,input,textarea,label') || t.closest('a[href^="http"],a[href^="mailto:"],a[href^="tel:"]')) return;
    const at = address(t.closest('[data-rl]') || t); if (!at || !profile) return;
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
