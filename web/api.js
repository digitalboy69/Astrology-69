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
  // opt.ms = how long to wait (15 s for a tap, 20 s for background loading); opt.signal = lets the page cancel.
  // One retry only, after 500 ms, and only for a dropped connection or a 502/503. Never after a timeout, a cancel or a 4xx.
  async function call(path, body, opt) {
    opt = opt || {};
    if (!C.API_BASE) throw fail('The calculation server is not connected yet.', 0);
    const t = await token(); let r;
    const send = () => {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(new DOMException('timeout', 'TimeoutError')), opt.ms || 15000);
      if (opt.signal) { if (opt.signal.aborted) ctl.abort(opt.signal.reason); else opt.signal.addEventListener('abort', () => ctl.abort(opt.signal.reason), { once: true }); }
      return fetch(C.API_BASE + path, { method: body ? 'POST' : 'GET', signal: ctl.signal, headers: Object.assign({ Authorization: 'Bearer ' + t }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }).finally(() => clearTimeout(timer));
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
    if (!r.ok || j.ok === false) throw fail(WORDS[r.status] || 'Something went wrong. Please try again.', r.status, { feature: j.feature });
    return j;
  }

  window.API = {
    get session() { return sess; },
    async signIn(email, password) { save(norm(await sb('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) }))); },
    async signUp(email, password) { const s = norm(await sb('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email, password }) })); if (s) save(s); return !!s; },
    async recover(email) { await sb('/auth/v1/recover', { method: 'POST', body: JSON.stringify({ email }) }); },
    async signOut() { try { const t = sess && sess.access_token; if (t) await sb('/auth/v1/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }); } catch (e) {} save(null); cache.clear(); try { await caches.delete('a69-chart'); await caches.delete('a69-screens'); } catch (e) {} },
    me: () => call('/api/me'),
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
