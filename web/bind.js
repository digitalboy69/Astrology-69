/* Fills a page's named spots from the API's JSON. No calculation, no page-building: the page's HTML lives in web/pages/<name>.html with
   data-* names, and the API sends matching names. Spots:
   data-t="a.b"            text (data-pre: text before the children)            data-if="a" / "!a" / "a=x"   show only if (checked first)
   data-with="a"           look inside a    data-each="list" on a <template>   one copy per item
   data-style="prop:path"  style ("w:pct%" adds %)    data-var="--x:path"   css variable
   data-attr="name:path"   attribute       data-cls="path" / data-clsif="cls:path;..."   classes
   data-off="path"         disabled        data-act, data-i="path|number"   buttons the page runner listens to */
(function () {
  const get = (o, p) => p === '' || p == null ? o : String(p).split('.').reduce((v, k) => v == null ? undefined : v[k], o);
  const test = (o, e) => { e = e.trim(); const neg = e[0] === '!'; if (neg) e = e.slice(1); const eq = e.indexOf('='); const v = eq < 0 ? (x => x != null && x !== false && x !== '')(get(o, e)) : String(get(o, e.slice(0, eq))) === e.slice(eq + 1); return neg ? !v : v; };
  const pairs = s => s.split(';').filter(Boolean).map(x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; });
  const val = (o, spec) => { const pct = spec.endsWith('%'), v = get(o, pct ? spec.slice(0, -1) : spec); return v == null ? '' : v + (pct ? '%' : ''); };
  function bind(el, o) {
    if (el.nodeType !== 1) return;
    if (el.hasAttribute('data-if') && !test(o, el.getAttribute('data-if'))) { el.remove(); return; }
    if (el.hasAttribute('data-with')) o = get(o, el.getAttribute('data-with')) || {};
    for (const [k, p] of pairs(el.getAttribute('data-style') || '')) el.style[k] = val(o, p);
    for (const [k, p] of pairs(el.getAttribute('data-var') || '')) el.style.setProperty(k, val(o, p));
    for (const [k, p] of pairs(el.getAttribute('data-attr') || '')) el.setAttribute(k, val(o, p));
    for (const [k, p] of pairs(el.getAttribute('data-clsif') || '')) if (get(o, p)) el.classList.add(k);
    if (el.hasAttribute('data-cls')) { const c = get(o, el.getAttribute('data-cls')); if (c) el.classList.add(c); }
    if (el.hasAttribute('data-off') && test(o, el.getAttribute('data-off'))) el.setAttribute('disabled', '');
    if (el.hasAttribute('data-i')) { const s = el.getAttribute('data-i'), v = get(o, s); el.setAttribute('data-i', v === undefined ? s : v); }
    if (el.hasAttribute('data-pre')) el.prepend(document.createTextNode(String(get(o, el.getAttribute('data-pre')) ?? '')));
    if (el.hasAttribute('data-t')) { const v = get(o, el.getAttribute('data-t')); el.textContent = v == null ? '' : v; return; }
    for (const c of [...el.children]) {
      if (c.localName === 'template' && c.hasAttribute('data-each')) {
        const list = get(o, c.getAttribute('data-each')) || [];
        for (const item of list) { const f = c.content.cloneNode(true); for (const n of [...f.children]) bind(n, item); c.parentNode.insertBefore(f, c); }
        c.remove();
      } else bind(c, o);
    }
  }
  window.A69Bind = { fill(box, tpl, data, old, keepSel) { const root = document.createElement('div'); root.innerHTML = tpl; for (const n of [...root.children]) bind(n, data); if (old && old.parentNode) { const keep = keepSel ? [...old.querySelectorAll(keepSel)].filter(k => k.parentNode === old) : []; old.replaceWith(...root.children); if (keep.length) (box.querySelector(':scope > .dx') || box).append(...keep); } else box.prepend(...root.children); } };
})();

/* Page runner: which pages come from JSON, what they ask the API, and what a tap changes. */
(function () {
  // A page is { mount, file, + either url (a view route that takes the page's own state) or calc (one of the API's single calculations, whose JSON is used as it comes) }
  const PAGES = {
    'panel-bhava': { calc: 'view-bhava', mount: '.bh', file: 'pages/bhava.html', state: () => ({}), act: () => false },
    'panel-avakahada': { calc: 'avakahada', mount: '.avk', file: 'pages/avakahada.html', state: () => ({}), act: () => false },
    'panel-dasha': {
      url: '/api/view/dasha', mount: '.dx', keep: ':scope > .dtf', file: 'pages/dasha.html', state: () => ({ path: null, at: null, chk: null }),
      // what each button does to the request (the server works out the new page)
      act: (a, s, v, el) => {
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
        else return false;
        return true;
      },
    },
  };
  const tpls = new Map(), seen = new Map();
  let ctx = null;   // { birth, tz, ... } of the open chart
  const pad = n => String(n).padStart(2, '0');
  const local = (iso, tz) => { const d = new Date(Date.parse(iso) + tz * 3600000); return [`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`]; };
  async function show(id) {
    const P = PAGES[id], box = document.getElementById(id); if (!P || !box || !ctx) return;
    const st = ctx.state[id] || (ctx.state[id] = P.state());
    const body = P.calc ? { birth: ctx.birth, params: {} } : { birth: ctx.birth, path: st.path, at: st.at, chk: st.chk }, key = (P.calc || P.url) + JSON.stringify(body) + new Date().toDateString();
    let v = ctx.cache.get(key);
    if (!v) { try { const r = await window.API.call(P.calc ? '/api/calc/' + P.calc : P.url, body, { ms: 15000 }); v = P.calc ? r.data : r.view; } catch (e) { return; } ctx.cache.set(key, v); }   // locked or offline: the server-drawn block stays
    ctx.last[id] = v; if (st.path === null && v.nav) st.path = v.nav.path;   // the server picks the first view
    if (!tpls.has(id)) tpls.set(id, await (await fetch('../../web/' + P.file)).text());
    window.A69Bind.fill(box, tpls.get(id), v, box.querySelector(P.mount), P.keep);   // only this page's main block; other blocks of the panel are still the server's
    const d = document.getElementById('dxDate'), t = document.getElementById('dxTime');
    if (d && v.check) { const [ds, ts] = local(v.check.at, ctx.birth.tz); d.value = ds; t.value = ts; }
  }
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-act]'), box = el && el.closest('.app-panel'), P = box && PAGES[box.id];
    if (!P || !ctx || el.disabled) return;
    const st = ctx.state[box.id]; if (P.act(el.getAttribute('data-act'), st, ctx.last[box.id], el)) show(box.id);
  });
  let timer = 0;
  document.addEventListener('input', e => {
    const el = e.target, box = el.closest && el.closest('.app-panel'), P = box && PAGES[box.id]; if (!P || !ctx || el.getAttribute('data-act') !== 'chk') return;
    clearTimeout(timer); timer = setTimeout(() => {
      const [y, m, d] = document.getElementById('dxDate').value.split('-').map(Number), [hh, mm] = (document.getElementById('dxTime').value || '00:00').split(':').map(Number);
      if (!y) return; ctx.state[box.id].chk = new Date(Date.UTC(y, m - 1, d, hh, mm) - ctx.birth.tz * 3600000).toISOString(); show(box.id);
    }, 300);
  });
  window.A69Pages = {
    ids: Object.keys(PAGES),
    reset(birth) { ctx = birth ? { birth, state: {}, cache: new Map(), last: {} } : null; },
    open(id) { if (PAGES[id]) show(id); },
    refresh(id) { if (PAGES[id] && ctx && ctx.last[id]) { const v = ctx.last[id]; show(id); } },
  };
})();
