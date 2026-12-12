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
  async function call(path, body) {
    if (!C.API_BASE) throw fail('The calculation server is not connected yet.', 0);
    const t = await token(); let r;
    // a weak mobile connection must not leave the spinner running for ever: give up after 45s, try once more
    const send = () => fetch(C.API_BASE + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout ? AbortSignal.timeout(45000) : undefined, headers: Object.assign({ Authorization: 'Bearer ' + t }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    try { r = await send().catch(() => send()); }
    catch (e) { throw fail('Could not reach the server. Check your connection.', 0); }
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
    screen: body => call('/api/screen', body),
    bundle: body => call('/api/bundle', body),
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
