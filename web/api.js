/* Sign-in (Supabase REST, no library) and calls to the calculation API. */
(function () {
  const C = window.CONFIG, SK = 'vax_sb_session';
  let sess = null; const cache = new Map();
  try { sess = JSON.parse(localStorage.getItem(SK) || 'null'); } catch (e) {}
  const save = s => { sess = s; try { s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK); } catch (e) {} };
  const norm = j => j && j.access_token ? { access_token: j.access_token, refresh_token: j.refresh_token, email: (j.user && j.user.email) || (sess && sess.email) || '', expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600) } : null;
  const fail = (message, status, extra) => Object.assign(new Error(message), { status }, extra);

  async function sb(path, opt) {
    opt = opt || {};
    let r;
    try { r = await fetch(C.SUPABASE_URL + path, Object.assign({}, opt, { headers: Object.assign({ apikey: C.SUPABASE_KEY, 'Content-Type': 'application/json' }, opt.headers) })); }
    catch (e) { throw fail('Could not reach the login server (Supabase). Check your internet or try another network.', 0); }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
    if (!r.ok) throw fail((j && (j.error_description || j.msg || j.message)) || 'Request failed', r.status);
    return j;
  }
  async function token() {
    if (!sess) return null;
    if (sess.expires_at * 1000 - Date.now() < 60000) {
      try { save(norm(await sb('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: sess.refresh_token }) }))); }
      catch (e) { if (e.status === 400 || e.status === 401) save(null); throw e; }
    }
    return sess && sess.access_token;
  }
  const rest = async (path, opt) => { const t = await token(); opt = opt || {}; opt.headers = Object.assign({ Authorization: 'Bearer ' + t }, opt.headers); return sb('/rest/v1/' + path, opt); };

  // Dates and infinite numbers survive the trip (same rule as the server)
  const revive = text => JSON.parse(text, (k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const ks = Object.keys(v);
      if (ks.length === 1 && ks[0] === '$date') return v.$date === null ? null : new Date(v.$date);
      if (ks.length === 1 && ks[0] === '$num') return Number(v.$num);
    }
    return v;
  });
  const WORDS = { 400: 'Please check the details you entered.', 401: 'Please sign in again.', 402: 'This part is in Premium. Upgrade to open it.', 403: 'This account cannot use the service.', 429: 'Too many requests. Please wait a few minutes.', 503: 'The service is under maintenance.' };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Same-origin first: /api/* on this site is forwarded to the API (vercel.json), which skips the browser's extra permission round trip.
  // It is used only if it answers like the real API within 3 s; otherwise the address in config.js is used.
  let basePromise = null;
  const apiBase = () => basePromise || (basePromise = (async () => {
    try {
      const r = await fetch('/api/health', { signal: AbortSignal.timeout ? AbortSignal.timeout(3000) : undefined, cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j && j.ok === true && 'build' in j) return '';
    } catch (e) { /* not forwarded (yet) */ }
    return C.API_BASE;
  })());
  // A signed 15-minute pass from the API: with it the server need not ask the login service again on every tap. Optional: any failure just means calls work as before.
  let pass = null, passAt = 0;
  async function getPass() {
    if (pass && pass.exp * 1000 - Date.now() > 60000) return pass.token;
    if (Date.now() - passAt < 30000) return pass && pass.exp * 1000 > Date.now() ? pass.token : null;   // do not hammer after a failure
    passAt = Date.now();
    try { const j = await call('/api/auth/entitlement', {}, { ms: 8000, noPass: true }); pass = j && j.token ? { token: j.token, exp: j.exp } : null; } catch (e) { pass = null; }
    return pass ? pass.token : null;
  }
  // opt.ms = how long to wait (15 s for a tap, 20 s for background loading); opt.signal = lets the page cancel.
  // One retry only, after 500 ms, and only for a dropped connection or a 502/503. Never after a timeout, a cancel or a 4xx.
  async function call(path, body, opt) {
    opt = opt || {};
    if (!C.API_BASE) throw fail('The calculation server is not connected yet.', 0);
    const t = await token(); let r;
    const base = await apiBase(), ent = opt.noPass ? null : await getPass();
    const send = () => {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(new DOMException('timeout', 'TimeoutError')), opt.ms || 15000);
      if (opt.signal) { if (opt.signal.aborted) ctl.abort(opt.signal.reason); else opt.signal.addEventListener('abort', () => ctl.abort(opt.signal.reason), { once: true }); }
      return fetch(base + path, { method: body ? 'POST' : 'GET', signal: ctl.signal, headers: Object.assign({ Authorization: 'Bearer ' + t }, ent ? { 'X-Entitlement': ent } : {}, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }).finally(() => clearTimeout(timer));
    };
    const why = e => e && e.name === 'TimeoutError' ? fail('The server took too long. Please try again.', 0, { timeout: true }) : e && e.name === 'AbortError' ? fail('Cancelled.', 0, { aborted: true }) : null;
    try { r = await send(); }
    catch (e) {
      if (why(e)) throw why(e);
      await sleep(500);
      try { r = await send(); } catch (e2) { throw why(e2) || fail('Could not reach the server. Check your connection.', 0); }
    }
    if (r.status === 502 || r.status === 503) { await sleep(500); try { r = await send(); } catch (e3) { throw why(e3) || fail('Could not reach the server. Check your connection.', 0); } }
    let j = {}; try { j = revive(await r.text()); } catch (e) {}
    if (!r.ok || j.ok === false) throw fail(WORDS[r.status] || 'Something went wrong. Please try again.', r.status, { feature: j.feature, locked: j.locked === true });
    return j;
  }

  window.API = {
    get session() { return sess; },
    async signIn(email, password) { save(norm(await sb('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) }))); },
    async signUp(email, password) { const s = norm(await sb('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email, password }) })); if (s) save(s); return !!s; },
    async recover(email) { await sb('/auth/v1/recover', { method: 'POST', body: JSON.stringify({ email }) }); },
    async signOut() { try { const t = sess && sess.access_token; if (t) await sb('/auth/v1/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }); } catch (e) {} save(null); cache.clear(); pass = null; passAt = 0; try { await caches.delete('a69-chart'); await caches.delete('a69-screens'); } catch (e) {} },
    me: () => call('/api/me'),
    call: (path, body, opt) => call(path, body, opt),
    screen: (body, opt) => call('/api/screen', body, Object.assign({ ms: 15000 }, opt)),
    bundle: (body, opt) => call('/api/bundle', body, Object.assign({ ms: 20000 }, opt)),
    async calc(name, body) {
      const key = name + JSON.stringify(body);
      if (cache.has(key)) return cache.get(key);
      const data = (await call('/api/calc/' + name, body)).data;
      cache.set(key, data); if (cache.size > 40) cache.delete(cache.keys().next().value);
      return data;
    },
    // saved birth details, shared with the app through the same table
    cloudList: () => rest('chart_profiles?select=*&order=saved_at.desc'),
    cloudSave: row => rest('chart_profiles?on_conflict=user_id,client_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([row]) }),
    cloudDelete: id => rest('chart_profiles?client_id=eq.' + encodeURIComponent(id), { method: 'DELETE' }),
  };
})();

// Wake the server early, and show a "calculating" animation while a tap waits for its result
(function () {
  if (!window.API || !window.document) return;
  setTimeout(() => window.API.call('/api/warm').catch(() => {}), 50);   // unknown path: only starts the calculation function and gets the login pass
  const real = window.fetch.bind(window);
  let tapped = 0, waiting = 0, box, timer;
  ['click', 'change'].forEach(e => document.addEventListener(e, () => { tapped = Date.now(); }, true));
  const STEPS = ['Reading planet positions', 'Finding Moon nakshatra', 'Dividing the signs', 'Working out periods', 'Checking the results'];
  function make() {
    const d = document.createElement('div'); d.setAttribute('role', 'status');
    d.innerHTML = '<style>.a69c{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:99999;display:flex;gap:10px;align-items:center;padding:9px 16px;border-radius:30px;background:#111a24;color:#e8edf2;font:13px system-ui,sans-serif;box-shadow:0 6px 24px #0006;pointer-events:none;white-space:nowrap}.a69c i{width:26px;height:26px;border-radius:50%;border:1px dashed #2dd4bf;position:relative;animation:a69s 1.4s linear infinite}.a69c i:before,.a69c i:after{content:"";position:absolute;width:6px;height:6px;border-radius:50%;background:#fbbf24;top:-3px;left:10px}.a69c i:after{top:10px;left:10px;background:#2dd4bf}@keyframes a69s{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.a69c i{animation:none}}</style><div class="a69c"><i></i><span></span></div>';
    return d;
  }
  function show() {
    if (box || !document.body) return;
    box = make(); document.body.append(box);
    let i = 0; const s = box.querySelector('span'), step = () => { s.textContent = STEPS[i++ % STEPS.length] + '…'; };
    step(); timer = setInterval(step, 900);
  }
  function hide() { clearInterval(timer); if (box) box.remove(); box = null; }
  window.fetch = function (input, init) {
    const url = String(input && input.url || input);
    const mine = /\/api\/(view|calc|screen|chart)/.test(url) && Date.now() - tapped < 1500;
    if (!mine) return real(input, init);
    waiting++; const t = setTimeout(() => { if (waiting) show(); }, 250);
    return real(input, init).finally(() => { clearTimeout(t); if (!--waiting) hide(); });
  };
})();
