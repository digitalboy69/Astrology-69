/* Fills a page's named spots from the API's JSON. No calculation, no page-building: the page's HTML lives in web/pages/<name>.html with
   data-* names, and the API sends matching names. Spots:
   data-t="a.b"            text (data-pre: text before the children)            data-if="a" / "!a" / "a=x"   show only if (checked first)
   data-with="a"           look inside a    data-each="list" on a <template>   one copy per item
   data-style="prop:path"  style ("w:pct%" adds %)    data-var="--x:path"   css variable
   data-attr="name:path"   attribute       data-cls="path" / data-clsif="cls:path;..."   classes
   data-before="a"       text placed just before this element
   data-off="path"         disabled        data-act, data-i="path|number"   buttons the page runner listens to */
(function () {
  const get = (o, p) => p === '' || p === '.' || p == null ? o : String(p).split('.').reduce((v, k) => v == null ? undefined : v[k], o);
  const test = (o, e) => { e = e.trim(); const neg = e[0] === '!'; if (neg) e = e.slice(1); const eq = e.indexOf('='); const v = eq < 0 ? (x => x != null && x !== false && x !== '')(get(o, e)) : String(get(o, e.slice(0, eq))) === e.slice(eq + 1); return neg ? !v : v; };
  const pairs = s => s.split(';').filter(Boolean).map(x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; });
  const val = (o, spec) => { const pct = spec.endsWith('%'), v = get(o, pct ? spec.slice(0, -1) : spec); return v == null ? '' : v + (pct ? '%' : ''); };
  function bind(el, o) {
    if (el.nodeType !== 1) return;
    if (el.hasAttribute('data-if') && !test(o, el.getAttribute('data-if'))) { el.remove(); return; }
    if (el.hasAttribute('data-with')) o = get(o, el.getAttribute('data-with')) || {};
    for (const [k, p] of pairs(el.getAttribute('data-style') || '')) el.style[k] = val(o, p);
    for (const [k, p] of pairs(el.getAttribute('data-var') || '')) el.style.setProperty(k, val(o, p));
    for (const [k, p] of pairs(el.getAttribute('data-attr') || '')) { const v = val(o, p); if (v !== '') el.setAttribute(k, v); }
    for (const [k, p] of pairs(el.getAttribute('data-clsif') || '')) if (get(o, p)) el.classList.add(k);
    if (el.hasAttribute('data-cls')) { const c = get(o, el.getAttribute('data-cls')); if (c) el.classList.add(...String(c).split(/\s+/).filter(Boolean)); }
    if (el.hasAttribute('data-off') && test(o, el.getAttribute('data-off'))) el.setAttribute('disabled', '');
    if (el.hasAttribute('data-i')) { const s = el.getAttribute('data-i'), v = get(o, s); el.setAttribute('data-i', v === undefined ? s : v); }
    if (el.hasAttribute('data-pre')) el.prepend(document.createTextNode(String(get(o, el.getAttribute('data-pre')) ?? '')));
    if (el.hasAttribute('data-before')) el.before(document.createTextNode(String(get(o, el.getAttribute('data-before')) ?? '')));
    if (el.hasAttribute('data-post')) el.append(document.createTextNode(String(get(o, el.getAttribute('data-post')) ?? '')));
    if (el.hasAttribute('data-t')) { const v = get(o, el.getAttribute('data-t')); el.textContent = v == null ? '' : v; return; }
    for (const c of [...el.children]) {
      if (c.localName === 'template' && c.hasAttribute('data-each')) {
        const list = get(o, c.getAttribute('data-each')) || [];
        for (const item of list) { const f = c.content.cloneNode(true); for (const n of [...f.children]) bind(n, item); c.parentNode.insertBefore(f, c); }
        c.remove();
      } else bind(c, o);
    }
  }
  window.A69Bind = { render(tpl, data) { const root = document.createElement('div'); root.innerHTML = tpl; bind(root, data); return [...root.childNodes]; }, fill(box, tpl, data, old, keepSel) { const root = document.createElement('div'); root.innerHTML = tpl; for (const n of [...root.children]) bind(n, data); if (old && old.parentNode) { const keep = keepSel ? [...old.querySelectorAll(keepSel)].filter(k => k.parentNode === old) : []; old.replaceWith(...root.children); if (keep.length) (box.querySelector(':scope > .dx') || box).append(...keep); } else box.prepend(...root.children); } };
})();

/* Page runner: which pages come from JSON, what they ask the API, and what a tap changes. */
(function () {
  // A page is { mount, file, + either url (a view route that takes the page's own state) or calc (one of the API's single calculations, whose JSON is used as it comes) }
  const PAGES = {
    'panel-sandhi': { calc: 'view-sandhi', mount: '#sandhiResults', file: 'pages/sandhi.html', manual: true, live: true, state: () => ({}), act: () => false },
    'panel-vargatimeline': { calc: 'view-vargatimeline', mount: '.tt-panel-card', file: 'pages/vargatimeline.html', state: () => ({ sel: 'D9', varga: '' }),
      params: (c, st) => st.varga ? { varga: st.varga } : {},
      shape: (v, st) => Object.assign({}, v, { options: v.options.map(o => Object.assign({}, o, { sel: o.k === st.sel ? 'selected' : '' })) }),
      act: () => false },   // the Varga Timeline block sits inside another panel, so its button has its own handler below
    'panel-vimshopaka': { calc: 'view-vimshopaka', own: true, mount: '.vim', file: 'pages/vimshopaka.html', state: () => ({ set: 'Shadvarga', open: '' }),
      shape: (v, st) => { const s = v.sets.find(x => x.key === st.set) || v.sets[0]; return { label: s.label, tabs: v.sets.map(x => ({ key: x.key, on: x === s })), planets: s.planets.map(p => Object.assign({}, p, { open: p.name === st.open, tbl: p.name === st.open ? [{ rows: p.rows }] : [] })) }; },
      act: (a, s, v, el) => { if (a === 'vim-set') s.set = el.getAttribute('data-s'); else if (a === 'vim-open') s.open = s.open === el.getAttribute('data-p') ? '' : el.getAttribute('data-p'); else return false; return true; } },
    'panel-vargamatrix': { calc: 'view-vargamatrix', own: true, mount: '.vmx', file: 'pages/vargamatrix.html', state: () => ({ set: 'shodasha', id: 'D1|Sun' }),
      shape: (v, st) => { const s = v.sets.find(x => x.id === st.set) || v.sets[1]; return Object.assign({}, s, { lagna: v.lagna, tabs: v.sets.map(x => ({ id: x.id, t: x.t, on: x === s })), detail: v.det[st.id] ? [v.det[st.id]] : [] }); },
      act: (a, s, v, el) => { if (a === 'vmx-set') s.set = el.getAttribute('data-s'); else if (a === 'vmx-tap' && el.getAttribute('data-id')) s.id = el.getAttribute('data-id'); else return false; return true; } },
    'panel-sudarshana': { calc: 'view-sudarshana', own: true, mount: '.sdc', file: 'pages/sudarshana.html', state: () => ({ year: 0 }),
      shape: (v, st) => { const y = st.year || v.now, h = v.houses[v.map[y - 1]]; return Object.assign({}, h, { year: y, note: v.note }); },
      act: (a, s, v, el) => { const y = s.year || v.now; if (a === 'sdc-prev') s.year = Math.max(1, y - 1); else if (a === 'sdc-next') s.year = Math.min(120, y + 1); else if (a === 'sdc-now') s.year = 0; else if (a === 'sdc-year' && el.value) s.year = Math.min(120, Math.max(1, parseInt(el.value, 10) || 1)); else return false; return true; },
      after: (v, st) => { const y = st.year || v.now, w = document.getElementById('sdcWheel'); if (w) w.innerHTML = sdcSvg({ year: y, house: v.map[y - 1] + 1, wheel: v.wheel }); } },
    'panel-transits': { calc: 'view-transits', own: true, mount: '.tr', file: 'pages/transits.html', state: () => ({ tab: 'Saturn', all: false }),
      shape: (v, st) => { const L = v.lists[st.tab], far = L.filter(r => r.far).length; return Object.assign({}, v, { tabs: v.tabs.map(t => Object.assign({}, t, { on: t.n === st.tab })), rows: st.all ? L : L.filter(r => !r.far), more: !st.all && far ? [{ text: 'Show full timeline (' + far + ' more)' }] : [] }); },
      act: (a, s, v, el) => { if (a === 'tr-tab') { s.tab = el.getAttribute('data-n'); s.all = false; } else if (a === 'tr-all') s.all = true; else return false; return true; } },
    'panel-bhavabala': { calc: 'view-bhavabala', mount: '.bb', file: 'pages/bhavabala.html', state: () => ({ mode: 'house' }),
      shape: (v, st) => Object.assign({}, v, { list: st.mode === 'rank' ? v.rankOrder.map(i => v.rows[i]) : v.rows, isHouse: st.mode !== 'rank', isRank: st.mode === 'rank' }),
      act: (a, s) => { if (a === 'bb-house') s.mode = 'house'; else if (a === 'bb-rank') s.mode = 'rank'; else return false; return true; } },
    'panel-ashtakavarga': { calc: 'view-ashtakavarga', mount: '.avx', file: 'pages/ashtakavarga.html', state: () => ({}), act: () => false, after: v => { window.__avV = v; } },
    'panel-yogas': { calc: 'view-yogas', mount: '.yg', file: 'pages/yogas.html', state: () => ({}), act: () => false },
    'panel-overview': { calc: 'view-overview', mount: '.ov', file: 'pages/overview.html', state: () => ({}), act: () => false,
      params: (ctx) => ({ name: ctx.name || '', place: ctx.place || '' }),
      after: () => paintOverviewChart() },
    'panel-shadbala': { calc: 'view-shadbala', mount: '.sb', file: 'pages/shadbala.html', state: () => ({}), act: () => false },
    'panel-panchanga': { calc: 'view-panchanga', mount: '.pn', file: 'pages/panchanga.html', state: () => ({ date: null, time: null, mode: 'birth' }),
      params: (ctx, st) => ({ date: st.date, time: st.time, place: ctx.place || '' }),
      shape: (v, st) => Object.assign({}, v, { atBirth: st.mode === 'birth', atNow: st.mode === 'now' }),
      act: (a, s, v, el, ctx) => {
        if (a === 'pn-birth') { s.date = null; s.time = null; s.mode = 'birth'; }
        else if (a === 'pn-now') { const n = new Date(Date.now() + ctx.birth.tz * 3600000), p2 = x => String(x).padStart(2, '0'); s.date = n.getUTCFullYear() + '-' + p2(n.getUTCMonth() + 1) + '-' + p2(n.getUTCDate()); s.time = p2(n.getUTCHours()) + ':' + p2(n.getUTCMinutes()); s.mode = 'now'; }
        else if (a === 'pn-in') { const d = document.getElementById('pnDate').value; if (!d) return false; s.date = d; s.time = document.getElementById('pnTime').value || '00:00'; s.mode = null; }
        else return false;
        return true;
      } },
    'panel-planets': { calc: 'view-planets', mount: '.pl', file: 'pages/planets.html', state: () => ({}), act: () => false },
    'panel-bhava': { calc: 'view-bhava', mount: '.bh', file: 'pages/bhava.html', state: () => ({}), act: () => false },
    'panel-avakahada': { calc: 'avakahada', mount: '.avk', file: 'pages/avakahada.html', state: () => ({}), act: () => false },
    'panel-dasha': {
      own: true, url: '/api/view/dasha', mount: '.dx', file: 'pages/dasha.html', state: () => ({ path: null, at: null, chk: null }),
      // what each button does to the request (the server works out the new page)
      act: (a, s, v, el, ctx) => {
        const i = +el.getAttribute('data-i'), w = (v && v.where) || {};
        if (a === 'jump') { s.at = null; s.path = (w.now || []).slice(0, Math.min(5, i + 1)); }
        else if (a === 'md') { s.at = null; s.path = [i]; }
        else if (a === 'in') s.path = s.path.concat([i]);
        else if (a === 'lvl') s.path = s.path.slice(0, i);
        else if (a === 'up') s.path = s.path.slice(0, -1);
        else if (a === 'sib') s.path = s.path.slice(0, -1).concat([s.path[s.path.length - 1] + i]);
        else if (a === 'now') { s.at = null; s.path = (w.now || []).slice(0, 2); }
        else if (a === 'q-now') s.chk = new Date().toISOString();
        else if (a === 'q-birth') s.chk = new Date(Date.parse(w.birth) + 10000).toISOString();
        else if (a === 'q-open') { s.at = s.chk || (v && v.check && v.check.at); s.path = (w.chk || []).slice(0, 4); }
        else if (a === 'chk') { const [y, m, d] = document.getElementById('dxDate').value.split('-').map(Number), [hh, mm] = (document.getElementById('dxTime').value || '00:00').split(':').map(Number); if (!y) return false; s.chk = new Date(Date.UTC(y, m - 1, d, hh, mm) - ctx.birth.tz * 3600000).toISOString(); }
        else return false;
        return true;
      },
      after: (v, st, ctx, local) => { dtf.view ? dtfPaint() : dtfGo(); const d = document.getElementById('dxDate'), t = document.getElementById('dxTime'); if (d && v.check) { const [ds, ts] = local(v.check.at, ctx.birth.tz); d.value = ds; t.value = ts; } },
    },
  };
  const tpls = new Map(), seen = new Map();
  let ctx = null;   // { birth, tz, ... } of the open chart
  const pad = n => String(n).padStart(2, '0');
  const local = (iso, tz) => { const d = new Date(Date.parse(iso) + tz * 3600000); return [`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`]; };
  // One page's data: from memory, else from the phone's cache (fresh for a day), else from the API. Used by show() and by the quiet pre-loader.
  const VCACHE = 'a69-views', hashOf = k => { let h = 5381; for (let i = 0; i < k.length; i++) h = (h * 33 ^ k.charCodeAt(i)) >>> 0; return h.toString(36) + k.length; };
  const vreq = k => new Request('https://a69.local/v/' + hashOf(k));
  function sdcSvg(D) {
    const cx = 180, cy = 180, band = [[46, 86], [88, 128], [130, 170]], pt = (r, a) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
    const ang = h => Math.PI / 2 + (h - 1) * Math.PI / 6; /* house 1 starts at the top and runs anticlockwise */
    let o = `<svg class="sdc-svg" viewBox="0 0 360 360" role="img" aria-label="Sudarshana Chakra, year ${D.year}"><defs><linearGradient id="sdcGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1cf7d"/><stop offset="1" stop-color="#b98a2c"/></linearGradient></defs>`;
    D.wheel.forEach((R, ri) => {
      const [r0, r1] = band[ri];
      for (let h = 1; h <= 12; h++) {
        const a0 = ang(h), a1 = a0 + Math.PI / 6, p = [pt(r1, a0), pt(r1, a1), pt(r0, a1), pt(r0, a0)];
        const on = h === D.house;
        o += `<path d="M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}A${r1} ${r1} 0 0 0 ${p[1][0].toFixed(1)} ${p[1][1].toFixed(1)}L${p[2][0].toFixed(1)} ${p[2][1].toFixed(1)}A${r0} ${r0} 0 0 1 ${p[3][0].toFixed(1)} ${p[3][1].toFixed(1)}Z" class="sdc-cell${on ? ' on' : ''}" ${on ? 'style="fill:url(#sdcGold)"' : ''}/>`;
        const am = a0 + Math.PI / 12, rm = (r0 + r1) / 2, np = R[h - 1].length;
        const hn = pt(r0 + 7, am); o += `<text x="${hn[0].toFixed(1)}" y="${(hn[1] + 3).toFixed(1)}" class="sdc-hn${on ? ' on' : ''}" text-anchor="middle">${h}</text>`;
        R[h - 1].forEach((n, k) => {
          const rows = np > 3 ? 2 : 1, row = rows === 2 ? k % 2 : 0, col = rows === 2 ? Math.floor(k / 2) : k, inRow = rows === 2 ? Math.ceil((np - row) / 2) : np;
          const rr = rm + (rows === 2 ? (row ? 8 : -2) : 4) + 3, da = (col - (inRow - 1) / 2) * (ri === 0 ? 0.2 : ri === 1 ? 0.14 : 0.11), q = pt(rr, am + da * (ri === 0 ? 1 : 1.0));
          o += `<text x="${q[0].toFixed(1)}" y="${(q[1] + 4).toFixed(1)}" class="sdc-pl${on ? ' on' : ''}" text-anchor="middle">${n}</text>`;
        });
      }
    });
    o += `<circle cx="180" cy="180" r="42" class="sdc-core"/><text x="180" y="176" text-anchor="middle" class="sdc-cy">Year</text><text x="180" y="198" text-anchor="middle" class="sdc-cn">${D.year}</text></svg>`;
    return o;
  }
  // Live Sky: the form lives on the website; the API only sends the result rows
  async function openTransit() {
    const box = document.getElementById('panel-transit'); if (!box || box.querySelector('#transitLiveCard')) return;
    if (!tpls.has('transit')) tpls.set('transit', await (await fetch('../../web/pages/transit.html')).text());
    if (box.querySelector('#transitLiveCard')) return;
    box.innerHTML = tpls.get('transit');
    const $ = s => box.querySelector(s), inp = $('#transitPlaceInput'), list = $('#transitLocationResults'), tz = $('#transitTzInput'), out = $('#transitLiveResults');
    TZ_OPTIONS.forEach(v => tz.add(new Option(fmtTz(v), v))); setTzSelect(tz, -new Date().getTimezoneOffset() / 60);
    let at = null, wait;
    const pick = r => { inp.value = r.display_name; at = { lat: +r.lat, lon: +r.lon }; list.classList.remove('open'); setTzSelect(tz, estimateTz(at.lat, at.lon, r)); };
    try { window.parent.LocPicker.attach(document, inp, pick, { title: 'Where are you now?', get: () => at }); } catch (e) {}
    inp.addEventListener('input', () => { at = null; clearTimeout(wait); const q = inp.value.trim(); if (q.length < 3) return list.classList.remove('open');
      wait = setTimeout(async () => { try { const d = await (await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=' + encodeURIComponent(q), { headers: { 'Accept-Language': 'en' } })).json();
        list.replaceChildren(...d.map(r => { const e = el('div', 'location-item'); e.append(el('span', 'lname', r.display_name.split(',')[0]), el('span', 'lsub', r.display_name)); e.onclick = () => pick(r); return e; })); list.classList.toggle('open', !!d.length); } catch (e) {} }, 1000); });
    $('#transitLocationForm').addEventListener('submit', async e => {
      e.preventDefault(); if (!at) { out.textContent = 'Please select your current location from the suggestions list.'; return; }
      out.textContent = 'Calculating…';
      try {
        const v = (await window.API.call('/api/calc/view-transit', { birth: ctx.birth, params: at })).data;
        const wrap = el('div', 'planet-table-wrap'), t = el('table', 'planet-table'), head = el('tr');
        ['Planet', 'Transit Sign', 'Degree', 'Nakshatra', 'Speed', 'Falls in Natal House', 'Natal House Theme'].forEach(h => head.append(el('th', '', h)));
        t.append(head); v.rows.forEach(r => { const tr = el('tr'), n = el('td', 'planet-name-cell'); n.append(el('span', 'planet-glyph', r.glyph), r.name); if (r.retro) n.append(el('span', 'retro-tag', 'Retro'));
          tr.append(n, el('td', '', r.sign), el('td', 'mono', r.deg), el('td', '', r.nak), el('td', 'mono', r.speed), el('td', 'dig-good', r.house), el('td', '', r.theme)); t.append(tr); });
        wrap.append(t); out.replaceChildren(el('div', 'transit-live-meta', 'Sky as of ' + v.at + ' · ' + at.lat.toFixed(2) + '°, ' + at.lon.toFixed(2) + '° · ' + fmtTz(+tz.value)), wrap,
          el('div', 'transit-note', "This compares today's real sky against the whole-sign houses of your birth chart. Check again later, since positions change."));
      } catch (err) { out.textContent = err && err.locked ? '🔒 This part is in Premium.' : 'Could not load. Check your internet and try again.'; }
    });
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  async function viewData(id, quiet) {
    const P = PAGES[id], st = ctx.state[id] || (ctx.state[id] = P.state());
    const body = P.calc ? { birth: ctx.birth, params: P.params ? P.params(ctx, st) : {} } : { birth: ctx.birth, path: st.path, at: st.at, chk: st.chk }, key = (P.calc || P.url) + JSON.stringify(body) + (P.live ? Date.now() : new Date().toDateString());
    let v = ctx.cache.get(key); if (v) return v;
    if (!P.live && window.caches) { try { const c = await (await caches.open(VCACHE)).match(vreq(key)); if (c) { const j = await c.json(); if (j.k === key && Date.now() - j.t < 216e5) { ctx.cache.set(key, j.v); return j.v; } } } catch (e) {} }
    const r = await window.API.call(P.calc ? '/api/calc/' + P.calc : P.url, body, { ms: quiet ? 30000 : 15000 }); v = P.calc ? r.data : r.view; ctx.cache.set(key, v);
    if (!P.live && window.caches) { try { (await caches.open(VCACHE)).put(vreq(key), new Response(JSON.stringify({ k: key, t: Date.now(), v }))); } catch (e) {} }
    return v;
  }
  async function show(id) {
    const P = PAGES[id], box = document.getElementById(id); if (!P || !box || !ctx) return;
    const st = ctx.state[id] || (ctx.state[id] = P.state());
    // pages the server no longer draws show their own loading / locked / offline note
    const note = text => { if (!P.own || box.querySelector(P.mount)) return; let n = box.querySelector(':scope > .a69-note'); if (!n) { n = document.createElement('div'); n.className = 'section-card a69-note'; n.style.textAlign = 'center'; box.append(n); } n.textContent = text; };
    note('Loading…');
    let v; try { v = await viewData(id); } catch (e) { note(e && (e.locked || e.status === 402 || e.status === 403) ? '🔒 This part is in Premium.' : 'Could not load this page. Check your internet and open it again.'); return; }
    if (!v || v.locked) { note('🔒 This part is in Premium.'); return; }
    ctx.last[id] = v; if (st.path === null && v.nav) st.path = v.nav.path;   // the server picks the first view
    if (!tpls.has(id)) tpls.set(id, await (await fetch('../../web/' + P.file)).text());
    window.A69Bind.fill(box, tpls.get(id), P.shape ? P.shape(v, st) : v, box.querySelector(P.mount), P.keep);
    const n = box.querySelector(':scope > .a69-note'); if (n) n.remove();   // only this page's main block; other blocks of the panel are still the server's
    if (P.after) P.after(v, st, ctx, local);
  }
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-act]'), box = el && el.closest('.app-panel'), P = box && PAGES[box.id];
    if (!P || !ctx || el.disabled) return;
    const st = ctx.state[box.id]; if (P.act(el.getAttribute('data-act'), st, ctx.last[box.id], el, ctx)) show(box.id);
  });
  let timer = 0;
  document.addEventListener('input', e => {
    const el = e.target, box = el.closest && el.closest('.app-panel'), P = box && PAGES[box.id]; if (!P || !ctx || !el.getAttribute('data-act')) return;
    clearTimeout(timer); timer = setTimeout(() => { if (P.act(el.getAttribute('data-act'), ctx.state[box.id], ctx.last[box.id], el, ctx)) show(box.id); }, 300);
  });
  // The Overview chart picture is drawn here from the chart JSON (web/draw.js); North / South Indian is a display choice.
  let ovStyle = 'n';
  function paintOverviewChart() {
    const D = window.A69Draw, box = document.getElementById('ovChartSvg'); if (!box) return;
    const go = () => { box.innerHTML = D.svg('D1', ovStyle) || '<div class="ov-empty">Chart could not be drawn.</div>'; };
    if (D && D.data) go(); else if (D) D.pending = go;
  }
  document.addEventListener('click', e => {
    const s = e.target.closest && e.target.closest('[data-ov-style]'); if (!s || s.__srv) return;
    ovStyle = s.getAttribute('data-ov-style') === 'south' ? 's' : 'n'; document.querySelectorAll('[data-ov-style]').forEach(x => x.classList.toggle('on', x === s)); paintOverviewChart();
  });
  // The planet popup (one shared window, opened from any page): the API sends its contents as JSON, the page's own HTML frame stays.
  let mtpl = null;
  async function planetPopup(name) {
    if (!ctx) return;
    let v; const key = 'planet:' + name;
    try { v = ctx.cache.get(key) || (await window.API.call('/api/calc/view-planet', { birth: ctx.birth, params: { planet: name } }, { ms: 15000 })).data; } catch (e) { return; }
    if (!v) return; ctx.cache.set(key, v);
    if (!mtpl) { const d = document.createElement('div'); d.innerHTML = await (await fetch('../../web/pages/planet-modal.html')).text(); mtpl = { pills: d.querySelector('#tplPills').innerHTML, blocks: d.querySelector('#tplBlocks').innerHTML }; }
    const $ = id => document.getElementById(id);
    $('pdBox').style.setProperty('--pc', v.color); $('pdGlyph').textContent = v.glyph; $('pdTitle').textContent = v.title; $('pdSubtitle').textContent = v.subtitle; $('pdNote').textContent = v.note;
    $('pdPills').replaceChildren(...window.A69Bind.render(mtpl.pills, v)); $('pdStatGrid').replaceChildren(...window.A69Bind.render(mtpl.blocks, v));
    $('pdStrengthBtn').style.display = v.outer ? 'none' : ''; $('pdBox').scrollTop = 0; $('planetDetailModal').classList.add('show'); $('planetDetailModal').dataset.prev = v.nav.prev; $('planetDetailModal').dataset.next = v.nav.next;
  }
  // Ashtakavarga: a sign tile opens its detail, which the JSON already holds
  function avDetail(t) {
    const P = window.__avV.panels.find(p => p.k === t.dataset.k), T = P.tiles.find(x => String(x.s) === t.dataset.s), D = T.det, el = id => document.createElement(id);
    t.closest('.avx-panel').querySelectorAll('.avx-t').forEach(x => x.classList.toggle('sel', x === t));
    const mk = (tag, cls, txt) => { const n = el(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
    const head = mk('div', 'avx-dh'); head.append(mk('b', '', D.head.name), mk('span', '', D.head.span), mk('em', '', D.head.em));
    const box = document.getElementById('avd-' + t.dataset.k), body = mk('div', D.chips ? 'avx-ch' : '');
    if (D.rows) D.rows.forEach(r => { const row = mk('div', 'avx-r'), i = el('i'), u = el('u'); u.style.width = r.w + '%'; i.append(u); row.append(mk('span', '', r.label), i, mk('b', '', r.v)); body.append(row); });
    if (D.chips) D.chips.forEach(c => { const s = mk('span', c.cls, c.mark); s.append(mk('small', '', c.small)); body.append(s); });
    box.replaceChildren(head, ...(D.rows ? [...body.children] : [body]));
  }
  // taps that only change what is shown (no data): the planet filter chips, the popup's close / previous / next
  document.addEventListener('click', e => {
    const t = e.target, pc = t.closest && t.closest('[data-planet-click]');
    if (pc && ctx) { e.preventDefault(); e.stopImmediatePropagation(); planetPopup(pc.getAttribute('data-planet-click')); return; }
    const f = t.closest && t.closest('[data-pl-f]');
    if (f && !f.__srv) { const k = f.getAttribute('data-pl-f'); let shown = 0; document.querySelectorAll('.pl-chip').forEach(c => c.classList.toggle('on', c === f));
      document.querySelectorAll('.pl-card').forEach(c => { const ok = k === 'all' || (c.dataset.flags || '').split(' ').includes(k); c.hidden = !ok; if (ok) shown++; }); const em = document.getElementById('plEmpty'); if (em) em.hidden = shown > 0; return; }
    if (ctx && t.closest && t.closest('#vtMapBtn')) { const sel = document.getElementById('vtVarga'), st = ctx.state['panel-vargatimeline'] || (ctx.state['panel-vargatimeline'] = PAGES['panel-vargatimeline'].state()); if (sel) { st.sel = sel.value; st.varga = sel.value; } e.preventDefault(); show('panel-vargatimeline'); return; }
    if (ctx && t.closest && t.closest('#sandhiCalcBtn')) { e.preventDefault(); show('panel-sandhi'); return; }
    const br = t.closest && t.closest('.bb-row');
    if (br && !br.__srv && ctx) { e.preventDefault(); const d = document.getElementById('bb' + br.dataset.h); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } return; }
    const at = t.closest && t.closest('.avx-tab');
    if (at && !at.__srv && window.__avV) { const r = at.closest('.avx'); r.querySelectorAll('.avx-tab').forEach(x => x.classList.toggle('on', x === at)); r.querySelectorAll('.avx-panel').forEach(x => x.classList.toggle('on', x.dataset.p === at.dataset.p)); return; }
    const av = t.closest && t.closest('.avx-t');
    if (av && !av.__srv && window.__avV) { avDetail(av); return; }
    const yf = t.closest && t.closest('[data-yg-f]');
    if (yf && !yf.__srv) { const k = yf.getAttribute('data-yg-f'); document.querySelectorAll('.yg-chip').forEach(c => c.classList.toggle('on', c === yf)); document.querySelectorAll('.yg-card').forEach(c => { c.hidden = !(k === 'all' || c.dataset.ygCat === k); }); return; }
    const yo = t.closest && t.closest('[data-yg-open]');
    if (yo && !yo.__srv) { const card = yo.closest('.yg-card'), full = card.querySelector('.yg-full'), sum = card.querySelector('.yg-sum'), open = full.hidden; full.hidden = !open; sum.hidden = open; card.classList.toggle('open', open); return; }
    const so = t.closest && t.closest('[data-sb-open]');
    if (so && !so.__srv) { const row = so.closest('.sb-row'), body = row.querySelector('.sb-body'); body.hidden = !body.hidden; row.classList.toggle('open', !body.hidden); return; }
    const m = document.getElementById('planetDetailModal'), go = t.closest && t.closest('[data-pd-go]');
    if (go && m && m.classList.contains('show') && ctx) { e.preventDefault(); e.stopImmediatePropagation(); planetPopup(go.getAttribute('data-pd-go') === '1' ? m.dataset.next : m.dataset.prev); return; }
    if (m && (t.closest('#pdModalClose') || t === m)) m.classList.remove('show');
  }, true);
  // live countdowns: any cell with data-until counts down to that moment (display only; the moment itself comes from the API)
  const hms = ms => { let s = Math.max(0, Math.round(ms / 1000)); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); s %= 60;
    return d > 0 ? d + 'd ' + h + 'h ' + pad(m) + 'm' : h > 0 ? h + 'h ' + pad(m) + 'm ' + pad(s) + 's' : m > 0 ? m + 'm ' + pad(s) + 's' : s + 's'; };
  setInterval(() => { if (document.hidden) return; document.querySelectorAll('[data-until]').forEach(c => { if (!c.offsetParent) return; const r = +c.getAttribute('data-until') - Date.now(); c.textContent = r <= 0 ? 'now →' : hms(r); }); }, 1000);
  // Quiet pre-loading: a few seconds after a chart is cast, one page at a time while the phone is idle, the most used pages' data and templates
  // are fetched and kept (memory + phone cache), so opening those tabs needs no wait. A tap on anything else always goes first (requests are sequential).
  const FIRST = ['panel-overview', 'panel-planets', 'panel-dasha', 'panel-panchanga', 'panel-ashtakavarga', 'panel-shadbala', 'panel-yogas', 'panel-bhava', 'panel-bhavabala', 'panel-avakahada'];
  async function preload(mine) {
    await new Promise(r => setTimeout(r, 3500));
    for (const id of FIRST) {
      if (ctx !== mine) return;                                             // another chart was cast meanwhile
      const P = PAGES[id]; if (!P || P.manual || P.live) continue;
      while (document.hidden || Date.now() - (window.__lastTap || 0) < 1500) { await new Promise(r => setTimeout(r, 1000)); if (ctx !== mine) return; }
      try { await viewData(id, true); if (!tpls.has(id)) tpls.set(id, await (await fetch('../../web/' + P.file)).text()); } catch (e) { /* locked or offline: nothing to keep */ }
    }
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(t => document.addEventListener(t, () => { window.__lastTap = Date.now(); }, { capture: true, passive: true }));
  // Dasha Time Finder (the block under the Dasha page): six cards, one planet per level. The choices are kept here, the API answers each tap with the whole block's values.
  const dtf = { sel: [null, null, null, null, null, null], occ: [0, 0, 0, 0, 0, 0], depth: 0, busy: false, view: null };
  async function dtfPaint() {
    if (!tpls.has('dtf')) tpls.set('dtf', await (await fetch('../../web/pages/dtf.html')).text());
    const root = document.getElementById('dtfRoot'); if (root && dtf.view) root.replaceChildren(...window.A69Bind.render(tpls.get('dtf'), dtf.view));
  }
  let dtfQ = Promise.resolve();
  const dtfGo = useNow => (dtfQ = dtfQ.then(() => dtfRun(useNow)));   // taps are answered one after the other, none is lost
  async function dtfRun(useNow) {
    const root = document.getElementById('dtfRoot'); if (!root || !ctx) return;
    try {
      const r = await window.API.call('/api/view/dtf', { birth: ctx.birth, sel: dtf.sel, occ: dtf.occ, useNow: !!useNow }, { ms: 15000 }), v = r.view;
      dtf.sel = v.sel; dtf.occ = v.occ; dtf.depth = v.depth;
      dtf.view = v; await dtfPaint();
    } catch (e) { if (!dtf.view) root.textContent = e && e.locked ? '🔒 This part is in Premium.' : 'Could not load the Time Finder. Check your internet and open this page again.'; }
  }
  document.addEventListener('click', e => {
    const t = e.target; if (!ctx || !t.closest || !t.closest('#dtfRoot')) return;
    const pick = t.closest('[data-dtf-pick]'), occ = t.closest('[data-dtf-occ]');
    const clearFrom = i => { for (let j = i; j < 6; j++) { dtf.sel[j] = null; dtf.occ[j] = 0; } };
    if (pick) { const [a, lord] = pick.dataset.dtfPick.split(':'), i = +a;
      if (dtf.sel[i] === lord && dtf.depth > i) clearFrom(i); else { dtf.sel[i] = lord; dtf.occ[i] = 0; clearFrom(i + 1); }
      dtfGo().then(() => { const nx = document.getElementById('dtfCard' + (i + 1)); if (nx && dtf.sel[i]) nx.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }); return; }
    if (occ) { const [a, b] = occ.dataset.dtfOcc.split(':'), i = +a; dtf.occ[i] = +b; clearFrom(i + 1); dtfGo(); return; }
    if (t.closest('[data-dtf-clear]')) { clearFrom(0); dtfGo(); return; }
    if (t.closest('[data-dtf-now]')) dtfGo(true);
  });
  window.A69Pages = {
    ids: Object.keys(PAGES),
    reset(birth, place, name) { ctx = birth ? { birth, place, name, state: {}, cache: new Map(), last: {} } : null; dtf.sel = [null, null, null, null, null, null]; dtf.occ = [0, 0, 0, 0, 0, 0]; dtf.depth = 0; dtf.view = null; if (ctx) preload(ctx); },
    open(id) { const P = PAGES[id], r = document.getElementById('results'); if (((P && P.own) || id === 'panel-transit') && ctx && r && !document.getElementById(id)) { const d = document.createElement('div'); d.className = 'app-panel active'; d.id = id; r.append(d); } if (id === 'panel-transit' && ctx) openTransit(); if (P && !P.manual) show(id); },
    refresh(id) { const box = document.getElementById(id); if (PAGES[id] && !PAGES[id].manual && ctx && (ctx.last[id] || (box && box.classList.contains('active')))) show(id); },
  };
})();
