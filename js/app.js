/* Screens: sign in, birth details, chart, all tools, account. Every result comes from the API. */
(function () {
  const { el, node, table, chart, SIGNS, deg, day, words } = window.UI, { list, options } = window.CATALOG;
  const view = document.getElementById('view'), tabs = document.getElementById('tabs'), banner = document.getElementById('banner');
  const PLANETS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const person = key => store.get('a69_' + key, null);
  const today = (plusDays) => new Date(Date.now() + (plusDays || 0) * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const card = (...kids) => { const c = el('section', 'x-card'); c.append(...kids); return c; };
  const button = (text, onClick, cls) => { const b = el('button', 'x-btn ' + (cls || ''), text); b.type = 'button'; if (onClick) b.onclick = onClick; return b; };
  const link = (text, href, cls) => { const a = el('a', cls, text); a.href = href; return a; };
  function field(label, control, value) { const l = el('label', 'x-field', label); if (value != null) control.value = value; l.append(control); return l; }
  const input = (type, attrs) => Object.assign(el('input'), { type }, attrs || {});
  function select(pairs) { const s = el('select'); pairs.forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.append(o); }); return s; }
  const row = (...kids) => { const r = el('div', 'x-row'); r.append(...kids); return r; };
  const errorBox = e => {
    const box = el('div'); box.append(el('p', 'x-error', e.message));
    if (e.status === 402) box.append(el('p', 'x-muted', 'Your current plan does not include this.'), link('See my plan', '#account', 'x-btn x-ghost'));
    if (e.status === 401) box.append(button('Sign in again', async () => { await API.signOut(); route(); }, 'x-ghost'));
    return box;
  };
  async function fill(host, work) {
    host.replaceChildren(el('p', 'x-muted', 'Calculating…'));
    try { const out = await work(); host.replaceChildren(out); } catch (e) { host.replaceChildren(errorBox(e)); }
  }

  /* ---------- sign in ---------- */
  function signInScreen() {
    const email = input('email', { autocomplete: 'email', required: true }), pw = input('password', { autocomplete: 'current-password', required: true, minLength: 6 }), msg = el('p', 'x-error'), form = el('form');
    const go = button('Continue with sign in', null, 'x-wide'); go.type = 'submit';
    const run = async fn => { msg.textContent = ''; go.disabled = true; try { await fn(); } catch (e) { msg.textContent = /invalid login/i.test(e.message) ? 'Wrong email or password.' : e.message; } go.disabled = false; };
    form.onsubmit = ev => { ev.preventDefault(); run(async () => { await API.signIn(email.value.trim(), pw.value); location.hash = person('birth') ? '#chart' : '#birth'; await sync(); route(); }); };
    form.append(field('Email', email), field('Password', pw), go,
      row(button('Create account', () => { if (!form.reportValidity()) return; run(async () => { if (await API.signUp(email.value.trim(), pw.value)) route(); else msg.textContent = 'Check your email to confirm the account, then sign in.'; }); }, 'x-ghost'),
        button('Forgot password', () => { if (!email.reportValidity()) return; run(async () => { await API.recover(email.value.trim()); msg.textContent = 'If that email has an account, a reset link is on its way.'; }); }, 'x-ghost')), msg);
    view.append(card(el('h1', null, 'See your birth chart'), el('p', 'x-muted', 'Sign in to calculate charts and keep your saved birth details.'), form));
  }

  /* ---------- birth details ---------- */
  const TZS = [-12, -11, -10, -9.5, -9, -8, -7, -6, -5, -4.5, -4, -3.5, -3, -2, -1, 0, 1, 2, 3, 3.5, 4, 4.5, 5, 5.5, 5.75, 6, 6.5, 7, 8, 8.75, 9, 9.5, 10, 10.5, 11, 12, 12.75, 13, 14];
  const tzText = v => 'UTC' + (v < 0 ? '−' : '+') + Math.floor(Math.abs(v)) + ':' + String(Math.round(Math.abs(v) % 1 * 60)).padStart(2, '0');
  const COUNTRY_TZ = { in: 5.5, lk: 5.5, np: 5.75, ir: 3.5, af: 4.5, mm: 6.5, bd: 6, pk: 5, bt: 6, mv: 5, uz: 5, cn: 8, sg: 8, my: 8, ph: 8, hk: 8, tw: 8, kr: 9, jp: 9, th: 7, vn: 7, kh: 7, la: 7, ae: 4, om: 4, sa: 3, qa: 3, kw: 3, gb: 0, fr: 1, de: 1, it: 1, es: 1, nl: 1 };

  const profileId = p => [p.name, p.dob, p.tob, (+p.lat).toFixed(3), (+p.lon).toFixed(3)].join('|');
  const saved = () => store.get('a69_saved', []);
  function remember(p) {
    store.set('a69_saved', [p, ...saved().filter(x => profileId(x) !== profileId(p))].slice(0, 50));
    API.cloudSave({ client_id: profileId(p), name: p.name.slice(0, 80), dob: p.dob, tob: p.tob, tz: p.tz, place: p.place || '', lat: p.lat, lon: p.lon, saved_at: new Date().toISOString() }).catch(() => {});
  }
  async function sync() {
    try { const rows = await API.cloudList(); store.set('a69_saved', rows.map(r => ({ name: r.name, dob: r.dob, tob: String(r.tob).slice(0, 5), tz: +r.tz, place: r.place || '', lat: +r.lat, lon: +r.lon }))); } catch (e) {}
  }

  // A reusable birth-details block. read() returns the person or throws what is missing.
  function personForm(start) {
    const p = Object.assign({ name: '', dob: '', tob: '', tz: 5.5, place: '', lat: '', lon: '' }, start || {});
    const name = input('text', { maxLength: 60 }), dob = input('date', { min: '1000-01-01', max: '2500-12-31' }), tob = input('time'), place = input('text', { placeholder: 'City or town' }),
      tz = select(TZS.map(v => [v, tzText(v)])), lat = input('number', { step: 'any' }), lon = input('number', { step: 'any' }), found = el('div');
    const search = button('Find place', async () => {
      if (!place.value.trim()) return; found.replaceChildren(el('p', 'x-muted', 'Searching…'));
      try {
        const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=' + encodeURIComponent(place.value.trim()));
        const hits = await r.json(); found.replaceChildren(...(hits.length ? hits.map(h => button(h.display_name, () => {
          place.value = h.display_name.split(',').slice(0, 2).join(','); lat.value = (+h.lat).toFixed(4); lon.value = (+h.lon).toFixed(4);
          const cc = h.address && h.address.country_code; tz.value = cc in COUNTRY_TZ ? COUNTRY_TZ[cc] : TZS.reduce((a, b) => Math.abs(b - +h.lon / 15) < Math.abs(a - +h.lon / 15) ? b : a); found.replaceChildren();
        }, 'x-ghost x-wide')) : [el('p', 'x-muted', 'No place found. Try another spelling.')]));
      } catch (e) { found.replaceChildren(el('p', 'x-error', 'Place search is unavailable. Enter latitude and longitude below.')); }
    }, 'x-ghost');
    place.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); search.click(); } };
    const box = el('div');
    box.append(field('Name', name, p.name), row(field('Date of birth', dob, p.dob), field('Time of birth', tob, p.tob)), field('Place of birth', place, p.place), search, found,
      field('Time zone at birth (check it where clocks change for summer)', tz, p.tz), row(field('Latitude', lat, p.lat), field('Longitude', lon, p.lon)));
    box.read = () => {
      if (!dob.value || !tob.value) throw new Error('Enter the date and time of birth.');
      if (lat.value === '' || lon.value === '') throw new Error('Find the place of birth first.');
      return { name: name.value.trim() || 'My chart', dob: dob.value, tob: tob.value.slice(0, 5), tz: +tz.value, place: place.value, lat: +lat.value, lon: +lon.value };
    };
    return box;
  }
  const birthBody = p => { const [year, month, d] = p.dob.split('-').map(Number), [hour, minute] = p.tob.split(':').map(Number); return { year, month, day: d, hour, minute, lat: p.lat, lon: p.lon, tz: p.tz, ayanamsa: store.get('a69_ayanamsa', 'lahiri') }; };

  function birthScreen() {
    const form = personForm(person('birth')), msg = el('p', 'x-error'), ay = select([['lahiri', 'Lahiri'], ['raman', 'Raman'], ['kp', 'KP']]);
    view.append(card(el('h1', null, 'Birth details'), form, field('Ayanamsa', ay, store.get('a69_ayanamsa', 'lahiri')),
      button('Show my chart', () => { try { const p = form.read(); store.set('a69_birth', p); store.set('a69_ayanamsa', ay.value); remember(p); location.hash = '#chart'; } catch (e) { msg.textContent = e.message; } }, 'x-wide'), msg));
    const all = saved();
    if (all.length) view.append(card(el('h2', null, 'Saved'), ...all.map(p => {
      const r = el('div', 'x-item'), open = link(p.name, '#chart'), del = button('Remove', () => { if (!confirm('Remove ' + p.name + '?')) return; store.set('a69_saved', saved().filter(x => profileId(x) !== profileId(p))); API.cloudDelete(profileId(p)).catch(() => {}); route(); }, 'x-ghost');
      open.className = 'x-item'; open.style.cssText = 'border:0;flex:1'; open.onclick = () => store.set('a69_birth', p); open.append(el('small', null, p.dob + ' · ' + p.tob)); r.append(open, del); return r;
    })));
  }

  /* ---------- chart ---------- */
  function chartScreen() {
    const p = person('birth'); if (!p) { location.hash = '#birth'; return; }
    const host = el('div'); view.append(card(el('h1', null, p.name), el('p', 'x-muted', [p.dob, p.tob, p.place].filter(Boolean).join(' · '))), host);
    fill(host, async () => {
      const c = await API.calc('chart', { birth: birthBody(p), params: {} }), out = el('div'), draw = el('div');
      const pick = select(options.vargas.filter(([k]) => c.vargas[k]));
      const show = () => draw.replaceChildren(chart(c.vargas[pick.value].houses)); pick.onchange = show; show();
      const planets = PLANETS.filter(n => c.planets[n]).map(n => { const x = c.planets[n]; return { planet: n + (x.retrograde ? ' (R)' : ''), sign: SIGNS[x.sign], degree: deg(x.degInSign), nakshatra: x.nakshatra.name + ' ' + x.nakshatra.pada, house: x.house, dignity: x.dignity && x.dignity.status }; });
      const now = Date.now(), dashas = c.dashaData.mahadashas.map(d => ({ lord: d.lord + (+d.startDate <= now && now < +d.endDate ? ' (now)' : ''), from: day(new Date(d.startDate)), to: day(new Date(d.endDate)) }));
      const moon = c.planets.Moon;
      const facts = el('dl', 'x-pairs'); [['Ascendant', SIGNS[c.ascendant.sign] + ' ' + deg(c.ascendant.degInSign)], ['Moon sign', SIGNS[moon.sign]], ['Birth star', moon.nakshatra.name + ', pada ' + moon.nakshatra.pada]].forEach(([k, v]) => facts.append(el('dt', null, k), el('dd', null, v)));
      out.append(card(facts, field('Chart', pick), draw), card(el('h2', null, 'Planets'), table(planets)), card(el('h2', null, 'Vimshottari dasha'), table(dashas)), card(link('Readings and all tools →', '#tools', 'x-btn x-wide')));
      return out;
    });
  }

  /* ---------- all tools ---------- */
  const titleOf = c => words(c.name.replace(/^reading-/, '').replace(/^dasha-(?!systems|at-date|lens|reverse)/, ''));
  function toolsScreen() {
    const search = input('search', { placeholder: 'Search ' + list.length + ' tools', className: 'x-search' }), host = el('div');
    const draw = () => {
      const q = search.value.trim().toLowerCase(), groups = {};
      list.filter(c => !q || (c.name + ' ' + c.text + ' ' + c.group).toLowerCase().includes(q)).forEach(c => (groups[c.group] = groups[c.group] || []).push(c));
      host.replaceChildren(...Object.entries(groups).map(([g, items]) => card(el('h2', null, g), ...items.map(c => {
        const a = link('', '#tool/' + c.name, 'x-item'), label = el('span', null, titleOf(c)); label.append(el('small', null, c.text)); a.append(label); if (c.premium) a.append(el('span', 'x-tag', 'PREMIUM')); return a;
      }))));
      if (!host.childNodes.length) host.append(el('p', 'x-muted', 'No tool matches.'));
    };
    search.oninput = draw; view.append(search, host); draw();
  }

  /* ---------- one tool ---------- */
  const EVENTS = [['marriage', 'Marriage / partnership'], ['child', 'Child birth'], ['career', 'Job start / promotion'], ['edu', 'Higher education'], ['foreign', 'Foreign travel / move'], ['property', 'Property / vehicle'], ['gain', 'Big gain / wealth'], ['father', 'Father: major event'], ['mother', 'Mother: major event'], ['health', 'Illness / surgery']];
  const CHOICES = {
    planet: PLANETS, body: ['Ascendant', ...PLANETS], bodyA: PLANETS, bodyB: PLANETS, mover: PLANETS, target: PLANETS, varga: options.vargas, key: options.vargas, area: options.areas, theme: options.themes, topic: options.topics,
    angle: [0, 60, 90, 120, 180], sign: SIGNS.map((s, i) => [i, s]), direction: [['next', 'Next'], ['prev', 'Previous']], combine: [['all', 'All conditions'], ['any', 'Any condition']],
  };
  const choicesFor = (tool, k) => k === 'system' ? (tool === 'numerology' ? ['chaldean', 'pythagorean'] : ['sripati', 'eqmid', 'eqstart', 'placidus', 'porphyry'])
    : k === 'set' ? ['Shadvarga', 'Saptavarga', 'Dashavarga', 'Shodashavarga'] : k === 'planet' && tool === 'sky-retrograde' ? PLANETS.slice(2, 7) : k === 'planet' && tool === 'ashtakavarga-extras' ? PLANETS.slice(0, 7) : k === 'op' ? ['index', 'dasha', 'at', 'periods', 'find'] : CHOICES[k];
  const jd = d => Date.parse(d + 'T00:00:00Z') / 86400000 + 2440587.5;

  function eventsEditor() {
    const box = el('div'), rows = el('div');
    const add = () => { const kind = select(EVENTS), date = input('date'), r = row(field('Event', kind), field('Date', date)); r.get = () => date.value && { c: kind.value, d: date.value }; rows.append(r); };
    add(); box.append(rows, button('Add another event', add, 'x-ghost'));
    box.read = () => { const out = [...rows.children].map(r => r.get()).filter(Boolean); if (!out.length) throw new Error('Add at least one event with its date.'); return out; };
    return box;
  }

  function paramsForm(c) {
    const box = el('div'), readers = [];
    for (const [k, example] of Object.entries(c.params)) {
      if (k === 'events') { const e = eventsEditor(); box.append(e); readers.push(p => { p[k] = e.read(); }); continue; }
      if (example && typeof example === 'object') {
        const t = el('textarea'); t.value = JSON.stringify(example, null, 1); box.append(field(words(k) + ' (advanced)', t));
        readers.push(p => { try { p[k] = JSON.parse(t.value); } catch (e) { throw new Error(words(k) + ' is not written correctly.'); } }); continue;
      }
      const choices = choicesFor(c.name, k);
      if (choices) { const s = select(choices.map(x => Array.isArray(x) ? x : [x, x])); box.append(field(words(k), s, example)); readers.push(p => { p[k] = typeof example === 'number' ? +s.value : s.value; }); continue; }
      if (k === 'startJD' || k === 'endJD') { const d = input('date'); box.append(field(k === 'startJD' ? 'From' : 'To', d, today(k === 'startJD' ? 0 : 365))); readers.push(p => { p[k] = jd(d.value); }); continue; }
      const isDate = typeof example === 'string' && /^\d{4}-\d\d-\d\d$/.test(example), number = typeof example === 'number';
      const i = input(isDate ? 'date' : number ? 'number' : 'text', number ? { step: 'any' } : {});
      const start = k === 'to' ? today(365) : isDate ? today() : k === 'year' && example > 1900 ? new Date().getFullYear() : example;
      box.append(field(k === 'y0' ? 'First year' : k === 'y1' ? 'Last year' : words(k), i, start)); readers.push(p => { p[k] = number ? +i.value : i.value; });
    }
    box.read = () => { const p = {}; readers.forEach(r => r(p)); return p; };
    return box;
  }

  function toolScreen(name) {
    const c = list.find(x => x.name === name); if (!c) { location.hash = '#tools'; return; }
    const p = person('birth'); if (!p && !c.two) { location.hash = '#birth'; return; }
    const params = paramsForm(c), result = el('div'), second = c.two ? [personForm(p), personForm(person('partner'))] : null;
    const head = card(link('← All tools', '#tools', 'x-muted'), el('h1', null, titleOf(c)), el('p', 'x-muted', c.text));
    if (c.premium) head.append(el('span', 'x-tag', 'PREMIUM'));
    if (second) head.append(el('h2', null, 'First person'), second[0], el('h2', null, 'Second person'), second[1]);
    else head.append(el('p', 'x-muted', 'For ' + p.name + ' · ' + p.dob + ' ' + p.tob + (/^sky-/.test(c.name) ? '' : '')), link('Change birth details', '#birth', 'x-muted'));
    const run = () => fill(result, async () => {
      const body = { params: params.read() };
      if (second) { const a = second[0].read(), b = second[1].read(); store.set('a69_partner', b); body.birthA = birthBody(a); body.birthB = birthBody(b); } else body.birth = birthBody(p);
      const data = await API.calc(c.name, body);
      const out = card(data == null ? el('p', 'x-muted', 'No result for these inputs.') : node(data));
      out.append(button('Download result', () => { const a = el('a'); a.href = URL.createObjectURL(new Blob([data && typeof data.text === 'string' ? data.text : JSON.stringify(data, null, 1)])); a.download = c.name + (data && typeof data.text === 'string' ? '.txt' : '.json'); a.click(); URL.revokeObjectURL(a.href); }, 'x-ghost'));
      return out;
    });
    head.append(params, button('Calculate', run, 'x-wide'));
    view.append(head, result);
    if (!second && !Object.keys(c.params).length && !c.slow) run();
  }

  /* ---------- account ---------- */
  function accountScreen() {
    const host = el('div'), out = card(el('h1', null, 'Account'), el('p', 'x-text', API.session.email || 'Signed in'), host, button('Sign out', async () => { await API.signOut(); ['a69_birth', 'a69_partner', 'a69_saved'].forEach(k => { try { localStorage.removeItem(k); } catch (e) {} }); location.hash = ''; route(); }, 'x-ghost'));
    view.append(out);
    fill(host, async () => { const m = await API.me(), d = el('dl', 'x-pairs'); [['Plan', words(m.tier)], ['Trial ends', m.trialEndsAt && m.tier === 'trial' ? day(new Date(m.trialEndsAt)) : null]].forEach(([k, v]) => v && d.append(el('dt', null, k), el('dd', null, v))); return d; });
  }

  function route() {
    view.replaceChildren(); window.scrollTo(0, 0);
    banner.hidden = !!window.CONFIG.API_BASE; banner.textContent = 'The calculation server is not connected yet, so results cannot be shown.';
    tabs.hidden = !API.session;
    if (!API.session) return signInScreen();
    const [screen, arg] = location.hash.slice(1).split('/');
    [...tabs.children].forEach(a => a.classList.toggle('on', a.hash === '#' + (screen === 'tool' ? 'tools' : screen || 'chart')));
    if (screen === 'tools') toolsScreen(); else if (screen === 'tool') toolScreen(arg); else if (screen === 'account') accountScreen(); else if (screen === 'birth') birthScreen(); else chartScreen();
  }
  window.addEventListener('hashchange', route);
  route();
  if (API.session) sync().then(() => { if (location.hash === '#birth' && !person('birth')) route(); });
})();
