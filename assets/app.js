(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const tip = document.getElementById('tooltip');
  let state = { rows: [], meta: {}, range: 'all', view: 'both' };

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

  // Two-sided smoothed gap, from data/smoothed_gap.csv. Used only if it was made
  // from the gap on the page, so an old file is never drawn over a new estimate.
  function addSmoothed(rows, text) {
    const byQ = new Map((text ? parseCSV(text) : []).map(r => [r.quarter, r]));
    const ok = rows.length > 0 && rows.every(r => byQ.has(r.q) && Math.abs(Number(byQ.get(r.q).gap) - r.gap) < 0.00015);
    rows.forEach(r => {
      const s = ok ? byQ.get(r.q) : null;
      r.smooth = s ? num(s.smoothed) : null;
      r.prov = !!s && s.status === 'provisional';
    });
    document.querySelectorAll('.smooth-only').forEach(e => { e.hidden = !ok; });
    state.hasSmooth = ok;
    syncView();
  }

  // lines on the main chart: 'both', 'gap' or 'smooth' (always 'gap' without a smoothed series)
  const gapView = () => (state.hasSmooth ? state.view : 'gap');
  function syncView() {
    document.querySelectorAll('[data-views]').forEach(e => { e.hidden = !e.dataset.views.split(' ').includes(gapView()); });
    document.querySelectorAll('#gap-view button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === gapView())));
  }

  async function load() {
    const bust = '?v=' + Date.now();
    const [g, h, m, sm] = await Promise.all([
      fetch('data/output_gap.csv' + bust).then(r => r.text()),
      fetch('data/nowcast_history.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => ''),
      fetch('data/meta.json' + bust).then(r => r.json()),
      fetch('data/smoothed_gap.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => '')
    ]);
    state.rows = parseCSV(g).map(r => ({ q: r.quarter, t: +r.t, gap: num(r.gap), lo: num(r.gap_lo), hi: num(r.gap_hi), kind: r.kind }));
    addSmoothed(state.rows, sm);
    state.hist = h ? parseCSV(h).map(r => ({ run: r.run_date, q: r.quarter, gap: num(r.gap), lo: num(r.gap_lo), hi: num(r.gap_hi), growth: num(r.growth), glo: num(r.growth_lo), ghi: num(r.growth_hi), nobs: num(r.n_observed), ncol: num(r.n_columns) })) : [];
    state.meta = m;
    const [dS, dV] = await Promise.all([
      fetch('data/info_decomp.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => ''),
      fetch('data/info_decomp_vars.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => '')
    ]);
    state.dec = dS ? parseDecomp(dS) : null;
    state.decVars = dV ? parseDecomp(dV) : null;
    const ind = await fetch('data/indicators.csv' + bust).then(r => (r.ok ? r.text() : '')).catch(() => '');
    state.ind = ind ? parseCSVQuoted(ind) : [];
    state.pinf = await fetch('data/partial_inflation.json' + bust).then(r => (r.ok ? r.json() : null)).catch(() => null);
    state.comm = await fetch('data/commentary.json' + bust).then(r => (r.ok ? r.json() : null)).catch(() => null);
    renderTiles(); renderTable(); drawGap(); renderCommentary(); renderDecomp(); renderDetails();
  }

  // ---------- tiles -------------------------------------------------------
  function setText(id, s) { document.getElementById(id).textContent = s; }
  function setLines(id, lines) {
    const e = document.getElementById(id); e.textContent = '';
    lines.forEach(t => { const s = document.createElement('span'); s.className = 'line'; s.textContent = t; e.appendChild(s); });
  }
  // indicators with no data yet for quarter q ('2026Q4'), from data/indicators.csv;
  // freq ('Monthly' / 'Quarterly') limits the list to one frequency
  function notYetOut(q, freq) {
    const [qy, qn] = q.split('Q').map(Number);
    const first = qy * 12 + (qn - 1) * 3;                  // first month of the quarter
    const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
    const out = [];
    (state.ind || []).forEach(r => {
      const p = r.latest_period || '';
      let missing;
      if (r.frequency === 'Quarterly') { const [y, n] = p.split('Q').map(Number); missing = y * 4 + n < qy * 4 + qn; }
      else { const [m, y] = p.split(' '); missing = Number(y) * 12 + MON[m] < first; }
      if (missing && (!freq || r.frequency === freq)) out.push(r.indicator);
    });
    return out;
  }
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
      setText('t1-sub', 'Latest estimate with GDP, ' + lastEst.q + ': ' + fmt(lastEst.gap, 2) + '%');
    } else if (lastEst) {
      setText('t1-label', 'Output gap, ' + lastEst.q);
      setText('t1-value', fmt(lastEst.gap, 2) + '%');
      setText('t1-sub', lastEst.gap >= 0 ? 'Output above trend' : 'Output below trend');
    }
    const h = (hist || []).slice(-1)[0];
    const rel = meta.released;
    if (rel && rel.by_month) {
      const yr = rel.quarter.split('Q')[0];
      setText('t4-label', 'Data in for the ' + rel.quarter + ' nowcast');
      const v = document.getElementById('t4-value'); v.textContent = ''; v.hidden = true;
      const sub = document.getElementById('t4-sub'); sub.textContent = '';
      const tbl = document.createElement('table'); tbl.className = 'rel-table';
      const row = (a, b) => {
        const tr = document.createElement('tr');
        [a, b].forEach((t, i) => { const td = document.createElement(i ? 'td' : 'th'); if (!i) td.scope = 'row'; td.textContent = t; tr.appendChild(td); });
        tbl.appendChild(tr);
      };
      const cap = document.createElement('span'); cap.className = 'line';
      cap.textContent = 'Indicators out, by the period the data refer to:';
      sub.appendChild(cap);
      rel.months.forEach((m, i) => row(m + ' ' + yr, rel.by_month[i] + ' of ' + rel.n_indicators + ' monthly'));
      const pi = state.pinf;
      const piOn = pi && pi.value != null && pi.quarter === rel.quarter;
      row(rel.quarter, rel.quarterly + ' of ' + rel.n_quarterly + ' quarterly' + (piOn ? '*' : ''));
      sub.appendChild(tbl);
      const mMissing = notYetOut(rel.quarter, 'Monthly');
      if (mMissing.length) {
        const n = document.createElement('span'); n.className = 'line';
        n.textContent = 'No ' + rel.quarter + ' data yet: ' + mMissing.join(', ') + '.';
        sub.appendChild(n);
      }
      if (piOn) {
        const f = document.createElement('span'); f.className = 'line footnote';
        f.textContent = '* Inflation is provisional: ' + pi.value.toFixed(2) + '% q/q from the monthly CPI (' +
          pi.months.join(', ') + ' so far), until the quarterly CPI is out.';
        sub.appendChild(f);
      }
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
      [r.q, fmt(r.gap, 2)].concat(state.hasSmooth ? [fmt(r.smooth, 2) + (r.prov ? ' (provisional)' : '')] : [], r.kind === 'nowcast' ? 'Nowcast' : 'Estimate').forEach(v => {
        const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }

  // Write-up of the latest update. Shown only when it was written for the nowcast
  // on the page, so a model run without a new write-up never shows the old text.
  function renderCommentary() {
    const c = state.comm;
    const n = state.rows.filter(r => r.kind === 'nowcast').slice(-1)[0];
    const ok = c && n && Array.isArray(c.paragraphs) && c.paragraphs.length &&
      c.updated === state.meta.updated && c.quarter === n.q && Math.abs(c.gap - n.gap) < 0.00005;
    document.getElementById('commentary-card').hidden = !ok;
    if (!ok) return;
    setText('commentary-date', new Date(c.updated + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }));
    const box = document.getElementById('commentary-text'); box.textContent = '';
    c.paragraphs.forEach(t => { const p = document.createElement('p'); p.textContent = t; box.appendChild(p); });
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
    const showGap = gapView() !== 'smooth', showSmooth = gapView() !== 'gap';
    // the scale always comes from the unsmoothed gap, so it stays put when lines are switched
    let lo = Math.min(...rows.map(r => r.gap), 0);
    let hi = Math.max(...rows.map(r => r.gap), 0);
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const tEnd = tMax + (all.some(r => r.kind === 'nowcast') ? Math.max((tMax - tMin) * 0.01, 0.1) : 0);  // room for the nowcast whisker
    const x = t => m.l + (t - tMin) / Math.max(tEnd - tMin, 0.25) * (W - m.l - m.r);
    const y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Line chart of the ' + (showGap ? 'estimated' : 'smoothed') + ' Australian output gap over time' + (showGap && showSmooth ? ', with a smoothed version' : '') }, box);

    // label sits above everything plotted in the last ~5 years so it never crosses the line
    function labelY(t1, v) {
      const near = rows.filter(r => r.t >= t1 - 5);
      const top = Math.max(v, ...near.flatMap(r => (showGap ? [r.gap] : []).concat(showSmooth && r.smooth != null ? [r.smooth] : [])));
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
    // on a crowded chart the estimate is drawn lighter, so the smoothed line stays readable
    const crowded = showSmooth && (W - m.l - m.r) / rows.length < 7;
    if (showGap) el('path', { class: 'line' + (crowded ? ' light' : ''), d: path }, svg);
    // two-sided smoothed gap, over the estimate; dashed where still provisional
    const smooth = showSmooth ? rows.filter(r => r.smooth != null) : [];
    const smoothPath = pts => pts.map((r, i) => (i ? 'L' : 'M') + x(r.t).toFixed(1) + ',' + y(r.smooth).toFixed(1)).join('');
    const fin = smooth.filter(r => !r.prov), prov = smooth.filter(r => r.prov);
    if (fin.length) el('path', { class: 'line smooth', d: smoothPath(fin) }, svg);
    if (prov.length) el('path', { class: 'line smooth nc', d: smoothPath(fin.slice(-1).concat(prov)) }, svg);
    if (!showGap) {
      const r = smooth[smooth.length - 1];
      if (r) {
        el('circle', { class: 'dot smooth', cx: x(r.t), cy: y(r.smooth), r: 5 }, svg);
        const lab = el('text', { class: 'label-strong', x: x(r.t), y: labelY(r.t, r.smooth), 'text-anchor': 'end' }, svg);
        lab.textContent = 'Smoothed ' + r.q + ': ' + fmt(r.smooth, 2) + '%';
      }
    // nowcast: dashed line + dot
    } else if (nc.length && est.length) {
      const last = est[est.length - 1];
      const pts = [last].concat(nc);
      el('path', { class: 'line nc', d: pts.map((r, i) => (i ? 'L' : 'M') + x(r.t).toFixed(1) + ',' + y(r.gap).toFixed(1)).join('') }, svg);
      nc.forEach(r => {
        el('circle', { class: 'dot', cx: x(r.t), cy: y(r.gap), r: 5 }, svg);
      });
      const n = nc[nc.length - 1];
      const lab = el('text', { class: 'label-strong', x: x(n.t), y: labelY(n.t, n.gap), 'text-anchor': 'end' }, svg);
      lab.textContent = 'Nowcast ' + n.q + ': ' + fmt(n.gap, 2) + '%';
    } else if (est.length) {
      const r = est[est.length - 1];
      el('circle', { class: 'dot', cx: x(r.t), cy: y(r.gap), r: 4.5 }, svg);
      const lab = el('text', { class: 'label-strong', x: x(r.t), y: labelY(r.t, r.gap), 'text-anchor': 'end' }, svg);
      lab.textContent = r.q + ': ' + fmt(r.gap, 2) + '%';
    }

    // hover layer
    const xh = el('line', { class: 'xhair', y1: m.t, y2: H - m.b, x1: 0, x2: 0, visibility: 'hidden' }, svg);
    const hv = el('circle', { class: showGap ? 'dot' : 'dot smooth', r: 5, cx: 0, cy: 0, visibility: 'hidden' }, svg);
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent', tabindex: 0 }, svg);
    function pick(px) {
      let best = rows[0], bd = Infinity;
      rows.forEach(r => { const d = Math.abs(x(r.t) - px); if (d < bd) { bd = d; best = r; } });
      return best;
    }
    function move(evt) {
      const rect = svg.getBoundingClientRect();
      const r = pick((evt.clientX - rect.left) * (W / rect.width));
      const v = showGap ? r.gap : r.smooth;
      xh.setAttribute('visibility', 'visible'); hv.setAttribute('visibility', v == null ? 'hidden' : 'visible');
      xh.setAttribute('x1', x(r.t)); xh.setAttribute('x2', x(r.t));
      hv.setAttribute('cx', x(r.t)); if (v != null) hv.setAttribute('cy', y(v));
      const extra = r.kind === 'nowcast' ? 'Nowcast (GDP not yet published)' : 'Estimate';
      const node = showGap ? tipNode(fmt(r.gap, 2) + '%', r.q, extra)
        : tipNode(fmt(r.smooth, 2) + '%', r.q, 'Smoothed' + (r.prov ? ' (provisional)' : ''));
      if (!showGap) node.querySelector('.k').classList.add('smooth');
      if (showGap && showSmooth && r.smooth != null) {
        const d = document.createElement('div'), k = document.createElement('span'); k.className = 'k smooth'; d.appendChild(k);
        d.appendChild(document.createTextNode(fmt(r.smooth, 2) + '%  Smoothed' + (r.prov ? ' (provisional)' : ''))); node.appendChild(d);
      }
      showTip(evt, node);
    }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerleave', () => { hideTip(); xh.setAttribute('visibility', 'hidden'); hv.setAttribute('visibility', 'hidden'); });
  }

  // ---------- headline, indicators, historical nowcasts ------------------
  function parseCSVQuoted(text) {
    const out = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); out.push(row); }
    const head = out.shift();
    return out.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] || ''])));
  }
  function fillTable(sel, rows) {
    const tb = document.querySelector(sel + ' tbody'); tb.textContent = '';
    rows.forEach(cells => { const tr = document.createElement('tr'); cells.forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); }); tb.appendChild(tr); });
  }
  function renderDetails() {
    const { rows, meta, hist } = state;
    const est = rows.filter(r => r.kind === 'estimate'), nc = rows.filter(r => r.kind === 'nowcast');
    const lastEst = est[est.length - 1], n = nc[nc.length - 1];
    if (meta.updated) setText('hl-updated', 'Last updated: ' + new Date(meta.updated + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }));
    if (n) setText('hl-main', 'Output gap ' + n.q + ': ' + fmt(n.gap, 2) + '% (nowcast)');
    if (lastEst) setText(n ? 'hl-second' : 'hl-main', 'Output gap ' + lastEst.q + ': ' + fmt(lastEst.gap, 2) + '% (GDP published)');
    fillTable('#ind-table', (state.ind || []).map(r => [r.indicator, r.sector, r.latest_period, r.latest_value, r.previous_value, r.units, r.model_transformation, r.source]));
    document.getElementById('indicators-box').hidden = !(state.ind && state.ind.length);
    // one row per update date (the last run that day), newest first
    const byDay = new Map(); (hist || []).forEach(h => byDay.set(h.run + '|' + h.q, h));
    const hrows = [...byDay.values()].reverse();
    fillTable('#nchist-table', hrows.map(h => [new Date(h.run + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }), h.q, fmt(h.gap, 2)]));
    document.getElementById('hist-box').hidden = !hrows.length;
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
  document.querySelectorAll('#gap-view button').forEach(b => b.addEventListener('click', () => {
    state.view = b.dataset.view; syncView(); drawGap();
  }));
  document.querySelectorAll('#gap-range button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#gap-range button').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    state.range = b.dataset.range; drawGap();
  }));
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { drawGap(); drawDecomp(); }, 120); });

  load().catch(err => {
    const b = document.getElementById('preview-banner');
    b.textContent = 'Could not load data: ' + err.message; b.hidden = false;
  });
})();
