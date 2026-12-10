/* Draws API answers: charts, tables, text and ready-made pages. No astrology is worked out here. */
(function () {
  const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const words = k => String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
  const day = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const when = d => (d.getUTCHours() || d.getUTCMinutes()) ? day(d) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : day(d);
  const deg = x => { const m = Math.round(x * 60); return Math.floor(m / 60) + '° ' + String(m % 60).padStart(2, '0') + '′'; };

  function scalar(v, key) {
    key = String(key || '');
    if (v == null) return '—';
    if (v instanceof Date) return isNaN(v) ? '—' : when(v);
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (typeof v === 'number') {
      if (v > 2300000 && v < 2600000) return when(new Date((v - 2440587.5) * 86400000));
      if (/^(sign|signIdx|signIndex|lagnaSign|ascendantSign|moonSign)$/.test(key) && Number.isInteger(v) && SIGNS[v]) return SIGNS[v];
      if (/^(longitude|degInSign|degree|degRemainingInSign|degInNak)$/.test(key)) return deg(v);
      return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
    }
    return String(v);
  }

  // The server's ready-made pages: keep the layout, drop anything that could run.
  function safeHTML(html) {
    const doc = new DOMParser().parseFromString(String(html), 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,link,meta,base,form,style').forEach(n => n.remove());
    doc.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || /^\s*(javascript|data:text)/i.test(a.value)) n.removeAttribute(a.name); }));
    const box = el('div', 'x-html'); box.append(...doc.body.childNodes); return box;
  }

  const flat = v => v == null || typeof v !== 'object' || v instanceof Date;
  const plainRow = r => r && typeof r === 'object' && !Array.isArray(r) && !(r instanceof Date);

  function pages(items, draw, host, size) {
    let at = 0; const more = el('button', 'x-btn x-ghost', 'Show more');
    const next = () => { items.slice(at, at + size).forEach(draw); at += size; more.hidden = at >= items.length; };
    more.type = 'button'; more.onclick = next; next(); host.append(more);
  }

  function table(rows) {
    const cols = []; rows.slice(0, 30).forEach(r => Object.keys(r).forEach(k => { if (!cols.includes(k) && flat(r[k])) cols.push(k); }));
    const wrap = el('div'), scroll = el('div', 'x-scroll'), t = el('table', 'x-table'), head = t.createTHead().insertRow(), body = t.createTBody();
    cols.forEach(c => head.append(el('th', null, words(c))));
    scroll.append(t); wrap.append(scroll);
    pages(rows, r => { const tr = body.insertRow(); cols.forEach(c => { tr.insertCell().textContent = scalar(r[c], c); }); }, wrap, 60);
    return wrap;
  }

  const rowTitle = (r, i) => { for (const k of ['name', 'title', 'label', 'planet', 'lord', 'key', 'area', 'house']) if (r && r[k] != null && flat(r[k])) return (k === 'house' ? 'House ' : '') + scalar(r[k], k); return 'Item ' + (i + 1); };

  function fold(title, value, key, depth) {
    const d = el('details', 'x-fold'), s = el('summary', null, title); d.append(s);
    let done = false; const fill = () => { if (!done) { done = true; d.append(node(value, key, depth + 1)); } };
    d.addEventListener('toggle', () => d.open && fill());
    if (depth < 1) { d.open = true; fill(); }
    return d;
  }

  function node(v, key, depth) {
    depth = depth || 0;
    if (flat(v)) return el('p', 'x-text', scalar(v, key));
    if (Array.isArray(v)) {
      if (!v.length) return el('p', 'x-muted', 'Nothing to show.');
      if (v.every(flat)) return el('p', 'x-text', v.map(x => scalar(x, key)).join(', '));
      const box = el('div');
      if (v.every(plainRow) && v.every(r => Object.values(r).every(flat))) return table(v);
      pages(v.map((r, i) => [r, i]), ([r, i]) => box.append(fold(rowTitle(r, i), r, key, depth + 1)), box, 25);
      return box;
    }
    if (typeof v.html === 'string') return safeHTML(v.html);
    const box = el('div'), list = el('dl', 'x-pairs'), rest = [];
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === 'function') continue;
      if (flat(x) && !(typeof x === 'string' && x.length > 400)) { list.append(el('dt', null, words(k)), el('dd', null, scalar(x, k))); }
      else rest.push([k, x]);
    }
    if (list.childNodes.length) box.append(list);
    rest.forEach(([k, x]) => {
      if (typeof x === 'string') { const f = el('details', 'x-fold'); f.open = true; f.append(el('summary', null, words(k)), el('pre', 'x-pre', x)); box.append(f); }
      else box.append(fold(words(k), x, k, depth));
    });
    return box;
  }

  // North Indian chart. houses = [{sign, planets:[{name, retrograde}]}] for houses 1..12, as the API sends them.
  const SHORT = { Sun: 'Su', Moon: 'Mo', Mars: 'Ma', Mercury: 'Me', Jupiter: 'Ju', Venus: 'Ve', Saturn: 'Sa', Rahu: 'Ra', Ketu: 'Ke' };
  const SPOT = [[200, 92], [100, 40], [42, 100], [92, 200], [42, 300], [100, 362], [200, 310], [300, 362], [358, 300], [308, 200], [358, 100], [300, 40]];
  function chart(houses) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 400 400'); svg.setAttribute('class', 'x-chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Birth chart, North Indian style');
    const add = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; svg.append(n); };
    add('rect', { x: 2, y: 2, width: 396, height: 396, class: 'x-line' });
    add('path', { d: 'M2 2L398 398M398 2L2 398M200 2L398 200L200 398L2 200Z', class: 'x-line' });
    houses.forEach((h, i) => {
      const [x, y] = SPOT[i], ps = h.planets || [], rows = [];
      for (let n = 0; n < ps.length; n += 2) rows.push(ps.slice(n, n + 2).map(p => (SHORT[p.name] || p.name.slice(0, 2)) + (p.retrograde && p.name !== 'Rahu' && p.name !== 'Ketu' ? 'ᴿ' : '')).join(' '));
      add('text', { x, y: y - rows.length * 8, class: 'x-sign' }, h.sign + 1);
      rows.forEach((r, n) => add('text', { x, y: y - rows.length * 8 + 18 + n * 17, class: 'x-planet' }, r));
    });
    return svg;
  }

  window.UI = { el, words, scalar, node, table, chart, SIGNS, deg, day };
})();
