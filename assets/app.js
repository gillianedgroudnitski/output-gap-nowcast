(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const tip = document.getElementById('tooltip');
  let state = { rows: [], meta: {}, range: 'all' };

  // ---------- data -------------------------------------------------------
  function parseCSV(text) {
    const lines = text.trim().split(/\r?\n/);
    const head = lines.shift().split(',');
    return lines.filter(Boolean).map(l => {
      const v = l.split(','); const o = {};
      head.forEach((h, i) => { o[h] = v[i] === undefined ? '' : v[i]; });
      return o;
    });
  }
  const num = s => (s === '' || s == null ? null : Number(s));
  const fmt = (v, d = 1) => {
    if (v == null || isNaN(v)) return '–';
    const a = Math.abs(v).toFixed(d);
    if (Number(a) === 0) return a;                    // no sign on a value that rounds to zero
    return (v > 0 ? '+' : '−') + a;
  };

  async function load() {
    const bust = '?v=' + Date.now();
    const [g, h, m] = await Promise.all([
      fetch('data/output_gap.csv' + bust).then(r => r.text()),
      fetch('data/nowcast_history.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => ''),
      fetch('data/meta.json' + bust).then(r => r.json())
    ]);
    state.rows = parseCSV(g).map(r => ({ q: r.quarter, t: +r.t, gap: num(r.gap), lo: num(r.gap_lo), hi: num(r.gap_hi), kind: r.kind }));
    state.hist = h ? parseCSV(h).map(r => ({ run: r.run_date, q: r.quarter, gap: num(r.gap), lo: num(r.gap_lo), hi: num(r.gap_hi), growth: num(r.growth), glo: num(r.growth_lo), ghi: num(r.growth_hi), nobs: num(r.n_observed), ncol: num(r.n_columns) })) : [];
    state.meta = m;
    const [dS, dV] = await Promise.all([
      fetch('data/info_decomp.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => ''),
      fetch('data/info_decomp_vars.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => '')
    ]);
    state.dec = dS ? parseDecomp(dS) : null;
    state.decVars = dV ? parseDecomp(dV) : null;
    renderTiles(); renderTable(); drawGap(); drawHistory(); renderDecomp();
  }

  // ---------- tiles -------------------------------------------------------
  function setText(id, s) { document.getElementById(id).textContent = s; }
  function renderTiles() {
    const { rows, meta, hist } = state;
    const est = rows.filter(r => r.kind === 'estimate');
    const nc = rows.filter(r => r.kind === 'nowcast');
    const lastEst = est[est.length - 1];
    if (meta.preview || meta.note) {
      const b = document.getElementById('preview-banner');
      b.textContent = meta.note || 'Preview data.'; b.hidden = false;
    }
    if (nc.length) {
      const n = nc[nc.length - 1];
      setText('t1-label', 'Output gap nowcast, ' + n.q);
      setText('t1-value', fmt(n.gap, 2) + '%');
      setText('t1-sub', '68% band ' + fmt(n.lo, 2) + ' to ' + fmt(n.hi, 2) + ' · last estimate ' + lastEst.q + ': ' + fmt(lastEst.gap, 2) + '%');
    } else if (lastEst) {
      setText('t1-label', 'Output gap, ' + lastEst.q);
      setText('t1-value', fmt(lastEst.gap, 2) + '%');
      setText('t1-sub', lastEst.gap >= 0 ? 'Output above trend' : 'Output below trend');
    }
    const h = (hist || []).slice(-1)[0];
    if (h && h.growth != null) {
      setText('t2-label', 'GDP growth nowcast, ' + h.q);
      setText('t2-value', fmt(h.growth, 2) + '%');
      setText('t2-sub', 'q/q · 68% band ' + fmt(h.glo, 2) + ' to ' + fmt(h.ghi, 2));
    } else {
      setText('t2-value', '–'); setText('t2-sub', 'Appears after the next model run');
    }
    const rel = meta.released;
    if (rel && rel.by_month) {
      setText('t4-label', 'Monthly indicators in for ' + rel.quarter);
      setText('t4-value', rel.indicators_any + ' of ' + rel.n_indicators);
      setText('t4-sub', 'Released per month: ' + rel.months.map((mn, i) => mn + ' ' + rel.by_month[i]).join(', ') + '. Quarterly GDP, inflation and US GDP: ' + (rel.quarterly ? rel.quarterly + ' of ' + rel.n_quarterly : 'not yet out') + '.');
    } else if (h && h.nobs != null && h.ncol) {
      setText('t4-label', 'Data released for ' + h.q);
      setText('t4-value', h.nobs + ' of ' + h.ncol);
      setText('t4-sub', 'model inputs: each monthly series counts once per month, plus 3 quarterly series');
    } else {
      setText('t4-value', '–'); setText('t4-sub', 'Appears after the next model run');
    }
    setText('t3-value', meta.updated ? new Date(meta.updated + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Preview');
    setText('t3-sub', 'Estimation sample ends ' + (meta.sample_end || (lastEst && lastEst.q) || ''));
  }

  function renderTable() {
    const tb = document.querySelector('#gap-table tbody'); tb.textContent = '';
    state.rows.slice().reverse().forEach(r => {
      const tr = document.createElement('tr');
      [r.q, fmt(r.gap, 2), r.lo == null ? '' : fmt(r.lo, 2), r.hi == null ? '' : fmt(r.hi, 2), r.kind === 'nowcast' ? 'Nowcast' : 'Estimate'].forEach(v => {
        const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }

  // ---------- svg helpers ------------------------------------------------
  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function niceTicks(lo, hi, n) {
    const span = hi - lo, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => s >= step0);
    const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  }
  function showTip(evt, html) {
    tip.innerHTML = ''; tip.appendChild(html); tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = evt.clientX + 14, y = evt.clientY - h - 10;
    if (x + w > window.innerWidth - 8) x = evt.clientX - w - 14;
    if (y < 8) y = evt.clientY + 16;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { tip.hidden = true; }
  function tipNode(strong, label, extra) {
    const d = document.createElement('div');
    const s = document.createElement('strong'); s.textContent = strong; d.appendChild(s);
    const l = document.createElement('div'); const k = document.createElement('span'); k.className = 'k'; l.appendChild(k);
    l.appendChild(document.createTextNode(label)); d.appendChild(l);
    if (extra) { const e = document.createElement('div'); e.className = 'muted'; e.textContent = extra; d.appendChild(e); }
    return d;
  }

  // ---------- main chart -------------------------------------------------
  function drawGap() {
    const box = document.getElementById('gap-chart'); box.textContent = '';
    const W = box.clientWidth, H = box.clientHeight;
    const m = { l: 40, r: 16, t: 12, b: 28 };
    const all = state.rows;
    if (!all.length) return;
    const tMax = all[all.length - 1].t;
    let tMin = all[0].t;
    if (state.range === '2005') tMin = 2005;
    if (state.range === '5') tMin = tMax - 5;
    const rows = all.filter(r => r.t >= tMin - 1e-9);
    const est = rows.filter(r => r.kind === 'estimate');
    const nc = rows.filter(r => r.kind === 'nowcast');
    let lo = Math.min(...rows.map(r => r.lo != null ? Math.min(r.lo, r.gap) : r.gap), 0);
    let hi = Math.max(...rows.map(r => r.hi != null ? Math.max(r.hi, r.gap) : r.gap), 0);
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const tEnd = tMax + (all.some(r => r.kind === 'nowcast') ? Math.max((tMax - tMin) * 0.025, 0.25) : 0);  // room for the nowcast whisker
    const x = t => m.l + (t - tMin) / Math.max(tEnd - tMin, 0.25) * (W - m.l - m.r);
    const y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Line chart of the estimated Australian output gap over time' }, box);

    // label sits above everything plotted in the last ~5 years so it never crosses the line
    function labelY(t1, v) {
      const near = rows.filter(r => r.t >= t1 - 5);
      const top = Math.max(v, ...near.map(r => (r.hi != null ? r.hi : r.gap)));
      return Math.max(y(top) - 12, m.t + 10);
    }
    // recessions
    (state.meta.recessions || []).forEach(([a, b]) => {
      if (b < tMin) return;
      const xa = x(Math.max(a, tMin)), xb = x(Math.min(b, tMax));
      el('rect', { class: 'rec', x: xa, y: m.t, width: Math.max(xb - xa, 2), height: H - m.t - m.b }, svg);
    });
    // grid + y labels
    niceTicks(lo, hi, 5).forEach(v => {
      el('line', { class: v === 0 ? 'zero' : 'gridline', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, svg);
      const t = el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg); t.textContent = v + (v === 0 ? '' : '');
    });
    if (!niceTicks(lo, hi, 5).includes(0)) el('line', { class: 'zero', x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }, svg);
    // x labels
    const span = tMax - tMin, step = span > 25 ? 5 : span > 10 ? 2 : 1;
    for (let yr = Math.ceil(tMin / step) * step; yr <= tMax; yr += step) {
      const t = el('text', { x: x(yr), y: H - 8, 'text-anchor': 'middle' }, svg); t.textContent = yr;
    }
    // estimate line
    const path = est.map((r, i) => (i ? 'L' : 'M') + x(r.t).toFixed(1) + ',' + y(r.gap).toFixed(1)).join('');
    el('path', { class: 'line', d: path }, svg);
    // nowcast: band + dashed line + dot
    if (nc.length && est.length) {
      const last = est[est.length - 1];
      const pts = [last].concat(nc);
      const top = pts.map(r => [x(r.t), y(r.hi != null ? r.hi : r.gap)]);
      const bot = pts.map(r => [x(r.t), y(r.lo != null ? r.lo : r.gap)]).reverse();
      el('path', { class: 'band', d: 'M' + top.concat(bot).map(p => p.map(n => n.toFixed(1)).join(',')).join('L') + 'Z' }, svg);
      el('path', { class: 'line nc', d: pts.map((r, i) => (i ? 'L' : 'M') + x(r.t).toFixed(1) + ',' + y(r.gap).toFixed(1)).join('') }, svg);
      nc.forEach(r => {
        const bw = Math.max(12, x(r.t + 0.25) - x(r.t));     // band drawn as a bar so it reads at any zoom
        el('rect', { class: 'band', x: x(r.t) - bw / 2, y: y(r.hi), width: bw, height: y(r.lo) - y(r.hi), rx: 2 }, svg);
        el('line', { class: 'whisker', x1: x(r.t), x2: x(r.t), y1: y(r.lo), y2: y(r.hi) }, svg);
        [r.lo, r.hi].forEach(v => el('line', { class: 'whisker', x1: x(r.t) - bw / 2, x2: x(r.t) + bw / 2, y1: y(v), y2: y(v) }, svg));
        el('circle', { class: 'dot', cx: x(r.t), cy: y(r.gap), r: 5 }, svg);
      });
      const n = nc[nc.length - 1];
      const lab = el('text', { class: 'label-strong', x: x(n.t), y: labelY(n.t, n.hi), 'text-anchor': 'end' }, svg);
      lab.textContent = 'Nowcast ' + n.q + ': ' + fmt(n.gap, 2) + '%';
    } else if (est.length) {
      const r = est[est.length - 1];
      el('circle', { class: 'dot', cx: x(r.t), cy: y(r.gap), r: 4.5 }, svg);
      const lab = el('text', { class: 'label-strong', x: x(r.t), y: labelY(r.t, r.gap), 'text-anchor': 'end' }, svg);
      lab.textContent = r.q + ': ' + fmt(r.gap, 2) + '%';
    }

    // hover layer
    const xh = el('line', { class: 'xhair', y1: m.t, y2: H - m.b, x1: 0, x2: 0, visibility: 'hidden' }, svg);
    const hv = el('circle', { class: 'dot', r: 5, cx: 0, cy: 0, visibility: 'hidden' }, svg);
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent', tabindex: 0 }, svg);
    function pick(px) {
      let best = rows[0], bd = Infinity;
      rows.forEach(r => { const d = Math.abs(x(r.t) - px); if (d < bd) { bd = d; best = r; } });
      return best;
    }
    function move(evt) {
      const rect = svg.getBoundingClientRect();
      const r = pick((evt.clientX - rect.left) * (W / rect.width));
      xh.setAttribute('visibility', 'visible'); hv.setAttribute('visibility', 'visible');
      xh.setAttribute('x1', x(r.t)); xh.setAttribute('x2', x(r.t));
      hv.setAttribute('cx', x(r.t)); hv.setAttribute('cy', y(r.gap));
      const extra = r.kind === 'nowcast' ? 'Nowcast · 68% band ' + fmt(r.lo, 2) + ' to ' + fmt(r.hi, 2) : 'Estimate';
      showTip(evt, tipNode(fmt(r.gap, 2) + '%', r.q, extra));
    }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerleave', () => { hideTip(); xh.setAttribute('visibility', 'hidden'); hv.setAttribute('visibility', 'hidden'); });
  }

  // ---------- nowcast history -------------------------------------------
  function drawHistory() {
    const h = state.hist || [];
    const card = document.getElementById('history-card');
    if (!h.length) { card.hidden = true; return; }
    const q = h[h.length - 1].q;
    const pts = h.filter(r => r.q === q);
    card.hidden = false;
    card.querySelector('h2').textContent = 'How the ' + q + ' nowcast has moved';
    const box = document.getElementById('history-chart'); box.textContent = '';
    const W = box.clientWidth, H = box.clientHeight, m = { l: 40, r: 16, t: 14, b: 28 };
    const lo0 = Math.min(0, ...pts.map(p => p.lo)), hi0 = Math.max(0, ...pts.map(p => p.hi));
    const pad = (hi0 - lo0) * 0.1 || 0.5, lo = lo0 - pad, hi = hi0 + pad;
    const n = pts.length;
    const x = i => m.l + (n === 1 ? 0.5 : i / (n - 1)) * (W - m.l - m.r - 40) + 20;
    const y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Nowcast of the output gap by model run date' }, box);
    niceTicks(lo, hi, 4).forEach(v => {
      el('line', { class: v === 0 ? 'zero' : 'gridline', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, svg);
      el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v;
    });
    if (n > 1) el('path', { class: 'line', d: pts.map((p, i) => (i ? 'L' : 'M') + x(i) + ',' + y(p.gap)).join('') }, svg);
    pts.forEach((p, i) => {
      el('rect', { class: 'band', x: x(i) - 7, y: y(p.hi), width: 14, height: y(p.lo) - y(p.hi), rx: 2 }, svg);
      el('line', { class: 'whisker', x1: x(i), x2: x(i), y1: y(p.lo), y2: y(p.hi) }, svg);
      const c = el('circle', { class: 'dot', cx: x(i), cy: y(p.gap), r: 5 }, svg);
      el('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, svg).textContent = new Date(p.run + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) + (p.nobs != null && p.ncol ? ' (' + p.nobs + ' of ' + p.ncol + ' inputs)' : '');
      const hit = el('circle', { cx: x(i), cy: y(p.gap), r: 14, fill: 'transparent' }, svg);
      hit.addEventListener('pointermove', e => showTip(e, tipNode(fmt(p.gap, 2) + '%', 'Run of ' + p.run, '68% band ' + fmt(p.lo, 2) + ' to ' + fmt(p.hi, 2) + (p.nobs != null ? ' · ' + p.nobs + ' of ' + p.ncol + ' model inputs released' : ''))));
      hit.addEventListener('pointerleave', hideTip);
    });
  }


  // ---------- information decomposition ---------------------------------
  const SECTOR_ORDER = ['Foreign', 'Labour', 'Financial', 'Other macro', 'GDP', 'Inflation'];
  const VAR_SECTOR = { 'Brent oil price': 'Foreign', 'Commodity prices': 'Foreign', 'US job-loser rate': 'Foreign', 'US GDP': 'Foreign',
    'Trimmed mean inflation': 'Inflation', 'Real GDP': 'GDP', 'Yield spread': 'Financial', 'Cash rate': 'Financial',
    'ANZ-Indeed job ads': 'Labour', 'Unemployment rate': 'Labour', 'Employment': 'Labour', 'Hours worked': 'Labour', 'Part-time employment': 'Labour',
    'Consumer confidence': 'Other macro', 'Retail sales': 'Other macro', 'Dwelling approvals': 'Other macro', 'Non-residential approvals': 'Other macro' };
  const secColor = name => 'var(--sec-' + (SECTOR_ORDER.indexOf(name) + 1) + ')';
  state.decRange = '5';

  function parseDecomp(text) {
    const rows = parseCSV(text);
    const cols = Object.keys(rows[0] || {}).filter(k => !['quarter', 't', 'kind', 'gap'].includes(k));
    return { cols, rows: rows.map(r => { const o = { q: r.quarter, t: +r.t, kind: r.kind, gap: +r.gap, v: {} }; cols.forEach(c => { o.v[c] = +r[c]; }); return o; }) };
  }

  function renderDecomp() {
    const d = state.dec;
    const card = document.getElementById('decomp-card');
    if (!d || !d.rows.length) { card.hidden = true; return; }
    card.hidden = false;
    const secs = SECTOR_ORDER.filter(s => d.cols.includes(s)).concat(d.cols.filter(c => !SECTOR_ORDER.includes(c)));
    state.decSecs = secs;
    // legend
    const lg = document.getElementById('decomp-legend'); lg.textContent = '';
    secs.forEach(sn => { const li = document.createElement('li'); const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = secColor(sn); li.appendChild(sw); li.appendChild(document.createTextNode(sn)); lg.appendChild(li); });
    const li = document.createElement('li'); const ln = document.createElement('span'); ln.className = 'ln'; li.appendChild(ln); li.appendChild(document.createTextNode('Output gap')); lg.appendChild(li);
    drawDecomp();
    // nowcast (or latest) quarter by sector
    const last = d.rows[d.rows.length - 1];
    setText('decomp-nc-title', (last.kind === 'nowcast' ? 'Nowcast ' : '') + last.q + ' by sector');
    const box = document.getElementById('decomp-nc'); box.textContent = '';
    const maxAbs = Math.max(Math.abs(last.gap), ...secs.map(sn => Math.abs(last.v[sn]))) || 1;
    const hbar = (label, v, color, cls) => {
      const row = document.createElement('div'); row.className = 'hbar' + (cls ? ' ' + cls : '');
      const l = document.createElement('span'); l.textContent = label; row.appendChild(l);
      const tr = document.createElement('div'); tr.className = 'track';
      const ax = document.createElement('span'); ax.className = 'axis0'; tr.appendChild(ax);
      const f = document.createElement('span'); f.className = 'fill'; f.style.background = color;
      const wpct = Math.abs(v) / maxAbs * 50; f.style.width = Math.max(wpct, 0.6) + '%'; f.style.left = (v >= 0 ? 50 : 50 - wpct) + '%';
      tr.appendChild(f); row.appendChild(tr);
      const val = document.createElement('span'); val.className = 'v'; val.textContent = fmt(v, 2); row.appendChild(val);
      box.appendChild(row);
    };
    secs.forEach(sn => hbar(sn, last.v[sn], secColor(sn)));
    hbar('Output gap', last.gap, 'var(--gapline)', 'total');
    // by indicator
    const tb = document.querySelector('#decomp-vars tbody'); tb.textContent = '';
    if (state.decVars) {
      const lv = state.decVars.rows[state.decVars.rows.length - 1];
      state.decVars.cols.slice().sort((a, b) => Math.abs(lv.v[b]) - Math.abs(lv.v[a])).forEach(c => {
        const tr = document.createElement('tr');
        [c, VAR_SECTOR[c] || '', fmt(lv.v[c], 3)].forEach(x => { const td = document.createElement('td'); td.textContent = x; tr.appendChild(td); });
        tb.appendChild(tr);
      });
    }
    // table
    const th = document.querySelector('#decomp-table thead'); th.textContent = '';
    const hr = document.createElement('tr'); ['Quarter', 'Output gap'].concat(secs).forEach(x => { const c = document.createElement('th'); c.textContent = x; hr.appendChild(c); }); th.appendChild(hr);
    const tbd = document.querySelector('#decomp-table tbody'); tbd.textContent = '';
    d.rows.slice().reverse().forEach(r => {
      const tr = document.createElement('tr');
      [r.q + (r.kind === 'nowcast' ? ' (nowcast)' : ''), fmt(r.gap, 2)].concat(secs.map(sn => fmt(r.v[sn], 2))).forEach(x => { const td = document.createElement('td'); td.textContent = x; tr.appendChild(td); });
      tbd.appendChild(tr);
    });
  }

  function drawDecomp() {
    const d = state.dec; if (!d) return;
    const secs = state.decSecs;
    const box = document.getElementById('decomp-chart'); box.textContent = '';
    const W = box.clientWidth, H = box.clientHeight, m = { l: 40, r: 16, t: 12, b: 28 };
    const all = d.rows, tMax = all[all.length - 1].t;
    let tMin = all[0].t;
    if (state.decRange === '2005') tMin = 2005;
    if (state.decRange === '5') tMin = tMax - 5;
    const rows = all.filter(r => r.t >= tMin - 1e-9);
    const stack = rows.map(r => {
      let up = 0, dn = 0;
      const segs = secs.map(sn => { const v = r.v[sn]; let y0, y1; if (v >= 0) { y0 = up; up += v; y1 = up; } else { y0 = dn; dn += v; y1 = dn; } return { sn, v, y0, y1 }; });
      return { r, segs, up, dn };
    });
    let lo = Math.min(0, ...stack.map(s => Math.min(s.dn, s.r.gap))), hi = Math.max(0, ...stack.map(s => Math.max(s.up, s.r.gap)));
    const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const n = rows.length, slot = (W - m.l - m.r) / n;
    const bw = Math.max(1, Math.min(slot * 0.72, 28));
    const xc = i => m.l + slot * (i + 0.5);
    const y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Stacked bar chart of sector contributions to the output gap by quarter' }, box);
    rows.forEach((r, i) => { if (r.kind === 'nowcast') el('rect', { class: 'nc-shade', x: xc(i) - slot / 2, y: m.t, width: slot, height: H - m.t - m.b, opacity: 0.6 }, svg); });
    niceTicks(lo, hi, 5).forEach(v => {
      el('line', { class: v === 0 ? 'zero' : 'gridline', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, svg);
      el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v;
    });
    // x labels: years (or every quarter label when few)
    const every = n <= 24 ? 4 : n <= 80 ? 8 : 20;
    rows.forEach((r, i) => { if (r.q.endsWith('Q1') && (Math.round(r.t) % (every / 4) === 0)) el('text', { x: xc(i), y: H - 8, 'text-anchor': 'middle' }, svg).textContent = Math.round(r.t); });
    stack.forEach((s, i) => s.segs.forEach(g => {
      if (Math.abs(y(g.y1) - y(g.y0)) < 0.3) return;
      el('rect', { class: 'seg-bar', x: xc(i) - bw / 2, y: Math.min(y(g.y0), y(g.y1)), width: bw, height: Math.abs(y(g.y1) - y(g.y0)), fill: secColor(g.sn), opacity: s.r.kind === 'nowcast' ? 0.75 : 1 }, svg);
    }));
    el('path', { class: 'gapline', d: rows.map((r, i) => (i ? 'L' : 'M') + xc(i).toFixed(1) + ',' + y(r.gap).toFixed(1)).join('') }, svg);
    rows.forEach((r, i) => { if (n <= 40 || i === n - 1) el('circle', { class: 'gapdot', cx: xc(i), cy: y(r.gap), r: n <= 40 ? 3.5 : 4 }, svg); });
    const lastI = n - 1;
    if (rows[lastI].kind === 'nowcast') el('text', { class: 'label-strong', x: xc(lastI) - slot / 2 - 4, y: m.t + 12, 'text-anchor': 'end' }, svg).textContent = 'Nowcast';
    // hover per quarter
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
    hit.addEventListener('pointermove', evt => {
      const rect = svg.getBoundingClientRect();
      const i = Math.max(0, Math.min(n - 1, Math.floor(((evt.clientX - rect.left) * (W / rect.width) - m.l) / slot)));
      const r = rows[i];
      const wrap = document.createElement('div');
      const st = document.createElement('strong'); st.textContent = fmt(r.gap, 2) + '%'; wrap.appendChild(st);
      const sub = document.createElement('div'); sub.className = 'muted'; sub.textContent = r.q + (r.kind === 'nowcast' ? ' nowcast' : '') + ' · output gap'; wrap.appendChild(sub);
      secs.slice().sort((a, b) => Math.abs(r.v[b]) - Math.abs(r.v[a])).forEach(sn => {
        const row = document.createElement('div'); const k = document.createElement('span'); k.className = 'k'; k.style.background = secColor(sn); k.style.height = '8px'; k.style.width = '8px'; k.style.borderRadius = '2px';
        row.appendChild(k); row.appendChild(document.createTextNode(fmt(r.v[sn], 2) + '  ' + sn)); wrap.appendChild(row);
      });
      showTip(evt, wrap);
    });
    hit.addEventListener('pointerleave', hideTip);
  }
  document.querySelectorAll('#decomp-range button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#decomp-range button').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    state.decRange = b.dataset.range; drawDecomp();
  }));

  // ---------- controls ---------------------------------------------------
  document.querySelectorAll('.seg:not(#decomp-range) button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.seg:not(#decomp-range) button').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    state.range = b.dataset.range; drawGap();
  }));
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { drawGap(); drawHistory(); drawDecomp(); }, 120); });

  load().catch(err => {
    const b = document.getElementById('preview-banner');
    b.textContent = 'Could not load data: ' + err.message; b.hidden = false;
  });
})();
