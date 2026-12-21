/* Kaupimo detektorius – puslapio logika. Duomenys: data/<TICKER>.json, skaičiavimai: calc.js */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const state = { range: 125, a: null, data: null, symbol: null };

  /* ---------- formatavimas ---------- */
  const comma = (s) => s.replace('.', ',');
  const fmt = {
    dec: (v, dp = 2) => (v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '') + comma(Math.abs(v).toFixed(dp))),
    signed: (v, dp = 2, suf = '') => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + comma(Math.abs(v).toFixed(dp)) + suf),
    int: (v) => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('lt-LT')),
    big: (v) => {
      if (v == null || !isFinite(v)) return '—';
      const a = Math.abs(v), s = v < 0 ? '−' : '';
      if (a >= 1e9) return s + comma((a / 1e9).toFixed(a >= 1e10 ? 1 : 2)) + ' mlrd.';
      if (a >= 1e6) return s + comma((a / 1e6).toFixed(a >= 1e8 ? 0 : 1)) + ' mln.';
      if (a >= 1e3) return s + comma((a / 1e3).toFixed(0)) + ' tūkst.';
      return s + Math.round(a);
    },
    usd: (v) => (v == null || !isFinite(v) ? '—' : fmt.big(v) + ' $'),
    date: (iso) => {
      if (!iso) return '—';
      const d = new Date(iso);
      return isNaN(d) ? iso : d.toLocaleString('lt-LT', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    }
  };
  const tone = (el, v, lo, hi) => { if (!el) return; el.classList.toggle('pos', v != null && v >= hi); el.classList.toggle('neg', v != null && v <= lo); };
  const set = (id, text, toneArgs) => { const el = $(id); if (!el) return; el.textContent = text; if (toneArgs) tone(el, ...toneArgs); };

  /* ---------- SVG grafikas be bibliotekų ---------- */
  function svg(tag, attrs, parent) {
    const n = document.createElementNS(SVGNS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function niceTicks(lo, hi, count = 5) {
    const span = hi - lo || 1;
    const step0 = span / count, mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || 10 * mag;
    const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
    const out = [];
    for (let v = start; v <= end + step / 2; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function msg(el, text) { el.replaceChildren(); const d = document.createElement('div'); d.className = 'msg'; d.textContent = text; el.appendChild(d); }

  function chart(el, rows, o) {
    if (!el || !el.clientWidth) return; // suskleistas – nupiešime atidarius
    el.replaceChildren();
    if (!rows.length) { msg(el, 'Nėra duomenų.'); return; }
    const W = el.clientWidth, H = o.height || 220, m = { t: 10, r: 14, b: 24, l: 40 };
    const s = svg('svg', { width: W, height: H, role: 'img', 'aria-label': o.aria }, el);
    const keys = (o.series || []).map((x) => x.key).concat(o.bars ? [o.bars.key] : []);
    const vals = [];
    rows.forEach((r) => keys.forEach((k) => { const v = r[k]; if (v != null && isFinite(v)) vals.push(v); }));
    (o.refs || []).forEach((v) => vals.push(v));
    if (o.bars) vals.push(0);
    let lo = o.domain ? o.domain[0] : Math.min(...vals), hi = o.domain ? o.domain[1] : Math.max(...vals);
    if (lo === hi) { lo -= 1; hi += 1; }
    const ticks = o.domain ? niceTicks(lo, hi, 4).filter((t) => t >= lo && t <= hi) : niceTicks(lo, hi, 4);
    if (!o.domain) { lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]); }
    // kairė paraštė pagal plačiausią žymą
    const ga = svg('g', { class: 'axis' }, s);
    const labels = ticks.map((t) => { const tx = svg('text', { 'text-anchor': 'end', 'dominant-baseline': 'middle' }, ga); tx.textContent = o.yFmt(t); return tx; });
    m.l = Math.ceil(Math.max(...labels.map((l) => l.getComputedTextLength()))) + 12;
    const y = (v) => m.t + (H - m.t - m.b) * (1 - (v - lo) / (hi - lo));
    const n = rows.length, step = (W - m.l - m.r) / n, cx = (i) => m.l + step * (i + 0.5);
    labels.forEach((l, i) => { l.setAttribute('x', m.l - 6); l.setAttribute('y', y(ticks[i])); });
    const gg = svg('g', {}, s);
    ticks.forEach((t) => svg('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }, gg));
    (o.refs || []).forEach((v) => svg('line', { class: 'refl', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, gg));
    if (o.bars) {
      const bw = Math.max(1, step * 0.75);
      rows.forEach((r, i) => {
        const v = r[o.bars.key]; if (v == null || !isFinite(v)) return;
        const y0 = y(0), y1 = y(v);
        svg('rect', { x: cx(i) - bw / 2, width: bw, y: Math.min(y0, y1), height: Math.max(0.5, Math.abs(y1 - y0)), style: 'fill:' + o.bars.color(r) }, s);
      });
    }
    (o.series || []).forEach((ser) => {
      let d = '', pen = false;
      rows.forEach((r, i) => {
        const v = r[ser.key];
        if (v == null || !isFinite(v)) { pen = false; return; }
        d += (pen ? 'L' : 'M') + cx(i).toFixed(1) + ',' + y(v).toFixed(1);
        pen = true;
      });
      svg('path', { d, fill: 'none', style: 'stroke:' + ser.color, 'stroke-width': ser.width || 1.8, 'stroke-linejoin': 'round' }, s);
    });
    // x ašis
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - m.l - m.r) / 62))));
    const gx = svg('g', { class: 'axis' }, s);
    rows.forEach((r, i) => {
      if ((n - 1 - i) % every) return;
      const tx = svg('text', { x: cx(i), y: H - 6, 'text-anchor': i === n - 1 ? 'end' : 'middle' }, gx);
      tx.textContent = o.xFmt ? o.xFmt(r.date) : r.date.slice(5);
    });
    // patarimas (pele ir pirštu)
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; el.appendChild(tip);
    const hl = svg('line', { class: 'hover', y1: m.t, y2: H - m.b, opacity: 0 }, s);
    const hit = svg('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, s);
    const show = (clientX) => {
      const box = s.getBoundingClientRect();
      const i = Math.max(0, Math.min(n - 1, Math.floor((clientX - box.left - m.l) / step)));
      const r = rows[i], X = cx(i);
      hl.setAttribute('x1', X); hl.setAttribute('x2', X); hl.setAttribute('opacity', 1);
      tip.replaceChildren();
      const h = document.createElement('div'); h.className = 'd'; h.textContent = r.date; tip.appendChild(h);
      o.tip(r).forEach(([k, v]) => { const l = document.createElement('div'); l.append(k + ': '); const b = document.createElement('b'); b.textContent = v; l.appendChild(b); tip.appendChild(l); });
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(W - tw, X + 12 + tw > W ? X - 12 - tw : X + 12)) + 'px';
      tip.style.top = m.t + 'px';
    };
    const hide = () => { tip.hidden = true; hl.setAttribute('opacity', 0); };
    hit.addEventListener('pointermove', (e) => show(e.clientX));
    hit.addEventListener('pointerdown', (e) => show(e.clientX));
    hit.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') hide(); });
    el._hide = hide;
  }

  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const xShort = (d) => (state.range > 130 ? d.slice(2, 7).replace('-', '/') : d.slice(5).replace('-', '/'));

  /* ---------- piešimas ---------- */
  function renderCharts() {
    const a = state.a; if (!a) return;
    const C = { s0: css('--s0'), s1: css('--s1'), ok: css('--ok'), bad: css('--bad'), mut: css('--mut') };
    const ind = a.ind.slice(-state.range);
    chart($('ch-price'), a.ind.slice(-125), {
      aria: 'Uždarymo kaina ir 20 dienų vidutinė pirkėjų kaina', yFmt: (v) => v + ' $', xFmt: (d) => d.slice(5).replace('-', '/'),
      series: [{ key: 'close', color: C.s0 }, { key: 'vwap20', color: C.s1, width: 1.5 }],
      tip: (r) => [['Kaina', fmt.dec(r.close) + ' $'], ['VWAP 20 d.', fmt.dec(r.vwap20) + ' $'], ['Pokytis', fmt.signed(r.change_pct, 2, ' %')]]
    });
    if (!$('tech').open) return;
    chart($('ch-score'), a.hist.slice(-state.range), {
      aria: 'Kaupimo balas kasdien su 35 ir 65 ribomis', domain: [0, 100], refs: [35, 50, 65], yFmt: (v) => String(v), xFmt: xShort,
      series: [{ key: 'score', color: C.s0, width: 2 }],
      tip: (r) => [['Balas', String(r.score)], ['CMF', fmt.signed(r.cmf20, 3)], ['Kaina', fmt.dec(r.close) + ' $']]
    });
    chart($('ch-volume'), ind.map((r) => ({ ...r, avg: r.vol_ratio ? r.volume / r.vol_ratio : null })), {
      aria: 'Dienos apyvarta su šuoliais ir 20 dienų vidurkiu', yFmt: fmt.big, xFmt: xShort,
      bars: { key: 'volume', color: (r) => (r.vol_ratio >= 1.5 ? (r.clv >= 0.2 ? C.ok : r.clv <= -0.2 ? C.bad : C.s0) : C.mut) },
      series: [{ key: 'avg', color: C.s1, width: 1.5 }],
      tip: (r) => [['Apyvarta', fmt.big(r.volume)], ['× vidurkio', r.vol_ratio ? fmt.dec(r.vol_ratio) : '—'], ['Uždarymo vieta', fmt.signed(r.clv)], ['Pokytis', fmt.signed(r.change_pct, 2, ' %')]]
    });
    const b = ind[0] || {};
    chart($('ch-flow'), ind.map((r) => ({ ...r, obv_r: r.obv - b.obv, ad_r: r.ad - b.ad })), {
      aria: 'OBV ir A/D linija nuo laikotarpio pradžios', refs: [0], yFmt: fmt.big, xFmt: xShort,
      series: [{ key: 'obv_r', color: C.s0 }, { key: 'ad_r', color: C.s1 }],
      tip: (r) => [['OBV', fmt.big(r.obv_r)], ['A/D', fmt.big(r.ad_r)], ['Kaina', fmt.dec(r.close) + ' $']]
    });
    chart($('ch-cmf'), ind, {
      aria: 'Chaikin Money Flow 20 dienų', height: 170, refs: [0], yFmt: (v) => fmt.dec(v, 2), xFmt: xShort,
      bars: { key: 'cmf20', color: (r) => (r.cmf20 >= 0 ? C.ok : C.bad) },
      tip: (r) => [['CMF', fmt.signed(r.cmf20, 3)]]
    });
  }

  function rows(tbody, list, cols, empty) {
    tbody.replaceChildren();
    if (!list.length) {
      const tr = document.createElement('tr'), td = document.createElement('td');
      td.colSpan = cols; td.className = 'msg'; td.textContent = empty; tr.appendChild(td); tbody.appendChild(tr);
      return;
    }
    list.forEach((cells) => {
      const tr = document.createElement('tr');
      cells.forEach(([text, cls]) => { const td = document.createElement('td'); td.textContent = text; if (cls) td.className = cls; tr.appendChild(td); });
      tbody.appendChild(tr);
    });
  }

  function render() {
    const { a, data } = state;
    const sc = a.score, tot = a.total;
    document.title = data.symbol + ' – kaupimo detektorius';
    $('title').textContent = data.symbol + ' – ar stambūs žaidėjai kaupia?';

    $('updated').textContent = 'Paskutinė prekybos diena: ' + (sc ? sc.date : '—') + ' · duomenys atnaujinti ' + fmt.date(data.updated);

    // pranešimai
    const nt = $('notices'); nt.replaceChildren();
    const ageH = data.updated ? (Date.now() - Date.parse(data.updated)) / 36e5 : Infinity;
    const addNote = (text, cls = '') => { const d = document.createElement('div'); d.className = 'notice ' + cls; d.textContent = text; nt.appendChild(d); };
    if (data.seed) addNote('Rodomi pradiniai duomenys. Po pirmo GitHub Action paleidimo jie bus pakeisti naujausiais (žr. README).');
    else if (ageH > 96) addNote('Duomenys neatnaujinti jau ' + Math.floor(ageH / 24) + ' d. Patikrinkite GitHub skiltį „Actions“.', 'warn');
    (data.errors || []).forEach((e) => addNote('Paskutinio atnaujinimo metu nepavyko gauti: ' + ({ daily: 'kainų', institutional: 'institucijų', insiders: 'insaiderių' }[e.part] || e.part) + ' duomenų (' + e.message.slice(0, 120) + '). Rodomi ankstesni.', 'warn'));

    // suvestinė
    set('sg-score', tot ? String(tot.score) : '—', [tot && tot.score, 3, 8]);
    const sgt = $('sg-text'); sgt.replaceChildren();
    if (tot) {
      const b = document.createElement('b'); b.textContent = tot.score >= 8 ? 'vyrauja teigiami signalai' : tot.score <= 3 ? 'vyrauja neigiami signalai' : 'signalai mišrūs (neutralu)'; tone(b, tot.score, 3, 8);
      const p = document.createElement('b'); p.className = 'pos'; p.textContent = tot.pos;
      const ng = document.createElement('b'); ng.className = 'neg'; ng.textContent = tot.neg;
      sgt.append('Bendra išvada: ', b, '. Teigiami ', p, ', neutralūs ' + tot.neu + ', neigiami ', ng, ' iš ' + tot.factors + ' veiksnių.');
    }
    const gc = (g) => (g === 'Teigiamas' ? 'pos' : g === 'Neigiamas' ? 'neg' : '');
    const list = $('sg-rows'); list.replaceChildren();
    a.signals.forEach((x) => {
      const it = document.createElement('div'); it.className = 'sig-item';
      const h = document.createElement('div'); h.className = 'sig-h';
      const f = document.createElement('span'); f.textContent = x.factor;
      const g = document.createElement('b'); g.textContent = x.grade; g.className = gc(x.grade);
      h.append(f, g);
      const bs = document.createElement('div'); bs.className = 'sig-b'; bs.textContent = x.basis;
      it.append(h, bs); list.appendChild(it);
    });
    if (!a.signals.length) msg(list, 'Nėra duomenų.');

    // kaina
    const np = $('now-price'); np.replaceChildren();
    if (sc) {
      const b1 = document.createElement('b'); b1.textContent = fmt.dec(sc.close) + ' $';
      const b2 = document.createElement('b'); b2.textContent = fmt.signed(sc.vs_vwap, 2, ' %') + ' ' + (sc.vs_vwap > 0 ? 'virš' : sc.vs_vwap < 0 ? 'žemiau' : 'ties'); tone(b2, sc.vs_vwap, -1e-4, 1e-4);
      np.append('Dabar kaina ', b1, ' – ', b2, ' vidutinės pirkėjų kainos (' + fmt.dec(sc.vwap20) + ' $).');
    }

    // institucijos
    const inst = a.inst, net = a.instNet;
    set('i-own', inst && inst.own_pct != null ? inst.own_pct + ' %' : '—');
    set('i-holders', inst ? fmt.int(inst.holders) : '—');
    set('i-inc', inst ? fmt.int(inst.inc_holders) : '—');
    set('i-dec', inst ? fmt.int(inst.dec_holders) : '—');
    set('i-net', net ? (net.net_shares > 0 ? '+' : net.net_shares < 0 ? '−' : '') + fmt.big(Math.abs(net.net_shares)) : '—', [net && net.net_shares, -1, 1]);
    set('i-netpct', net ? fmt.signed(net.net_pct, 2, ' %') : '—');
    const ni = $('now-inst'); ni.replaceChildren();
    if (inst) {
      const b = document.createElement('b'); b.textContent = inst.inc_holders > inst.dec_holders ? 'daugiau' : inst.inc_holders < inst.dec_holders ? 'mažiau' : 'tiek pat'; tone(b, inst.inc_holders - inst.dec_holders, -1, 1);
      ni.append('Paskutinėse ataskaitose pozicijas didinusių fondų buvo ', b, ' nei mažinusių.');
    } else ni.textContent = 'Institucijų duomenų kol kas nėra.';

    // insaideriai
    const it = a.insTot;
    set('s-sold', it ? fmt.usd(it.sold_value) : '—', [it && (it.sold_value > 0 ? -1 : 0), -1, 1]);
    set('s-bought', it ? fmt.usd(it.bought_value) : '—', [it && (it.bought_value > 0 ? 1 : 0), -1, 1]);
    set('s-sellers', it ? String(it.sellers) : '—');
    set('s-buyers', it ? String(it.buyers) : '—');
    rows($('ins-rows'), a.people.slice(0, 12).map((p) => [[p.executive], [p.title, 'hide-m'], [p.sold_value ? fmt.usd(p.sold_value) : '–', 'r'], [p.bought_value ? fmt.usd(p.bought_value) : '–', 'r' + (p.bought_value ? ' pos' : '')], [p.last_date]]), 5, 'Per 180 d. rinkos sandorių nebuvo.');
    const nn = $('now-insider'); nn.replaceChildren();
    if (it) {
      const b = document.createElement('b');
      b.textContent = it.bought_value > 0 && it.sold_value > 0 ? 'ir pirko, ir pardavė' : it.bought_value > 0 ? 'tik pirko' : it.sold_value > 0 ? 'tik pardavinėjo' : 'nepirko ir nepardavė';
      tone(b, it.bought_value > 0 && !(it.sold_value > 0) ? 1 : it.sold_value > 0 && !(it.bought_value > 0) ? -1 : 0, -1, 1);
      nn.append('Per 90 d. insaideriai rinkoje ', b, '.');
    }

    // techninė analizė
    if (sc) {
      set('k-score', String(sc.score), [sc.score, 35, 65]);
      set('k-cmf', fmt.signed(sc.cmf20, 3), [sc.cmf20, -0.05, 0.05]);
      set('k-up', fmt.dec(sc.up_share, 1) + ' %', [sc.up_share, 45, 55]);
      set('k-obv', fmt.signed(sc.obv_chg, 1, ' %'), [sc.obv_chg, -10, 10]);
      set('k-vwap', fmt.signed(sc.vs_vwap, 2, ' %'), [sc.vs_vwap, -1, 1]);
      set('k-vwapv', fmt.dec(sc.vwap20));
      set('k-spikes', String(sc.spikes));
      set('k-sacc', String(sc.spikes_acc)); set('k-sdist', String(sc.spikes_dist));
      const d = sc.score_prev == null ? null : sc.score - sc.score_prev;
      $('now-score').textContent = 'Dabar balas ' + sc.score + ' (' + (sc.score >= 65 ? 'kaupimo zona' : sc.score <= 35 ? 'pardavimo zona' : 'neutrali zona') + '). Prieš 20 sesijų buvo ' + (sc.score_prev ?? '—') + ', tad padėtis ' + (d == null ? 'neaiški' : d > 5 ? 'gerėja' : d < -5 ? 'blogėja' : 'beveik nesikeičia') + '.';
      $('now-volume').textContent = 'Per 20 sesijų buvo ' + sc.spikes + ' neįprastos apyvartos dienų: ' + sc.spikes_acc + ' panašios į kaupimą, ' + sc.spikes_dist + ' – į pardavimą.';
      const up = sc.obv_chg > 0 && sc.ad_chg > 0, dn = sc.obv_chg < 0 && sc.ad_chg < 0;
      $('now-flow').textContent = 'Per 20 sesijų OBV pokytis ' + fmt.signed(sc.obv_chg, 1, ' %') + ', A/D ' + fmt.signed(sc.ad_chg, 1, ' %') + ' – ' + (up ? 'pinigai daugiausia įtekėjo' : dn ? 'pinigai daugiausia ištekėjo' : 'signalai prieštaringi') + '.';
      $('now-cmf').textContent = 'Dabar CMF ' + fmt.signed(sc.cmf20, 3) + ' – ' + (sc.cmf20 > 0.05 ? 'pinigai teka į akciją' : sc.cmf20 < -0.05 ? 'pinigai teka iš akcijos' : 'srautas maždaug lygus') + '.';
    }
    rows($('ev-rows'), a.events.map((e) => [[e.date], [fmt.dec(e.close), 'r'], [fmt.signed(e.change_pct, 2, ' %'), 'r'], [fmt.dec(e.vol_ratio) + '×', 'r'], [fmt.signed(e.clv), 'r'], [e.type, e.type === 'Kaupimas' ? 'pos' : e.type === 'Pardavimas' ? 'neg' : '']]), 6, 'Per paskutines 60 sesijų neįprastų dienų nebuvo.');

    renderCharts();
  }

  /* ---------- duomenų įkėlimas ---------- */
  async function getJson(url) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
    return res.json();
  }

  async function load(symbol) {
    state.symbol = symbol;
    try {
      const data = await getJson('data/' + encodeURIComponent(symbol) + '.json');
      state.data = data;
      state.a = NVCalc.analyze(data);
      render();
    } catch (e) {
      const d = document.createElement('div'); d.className = 'notice warn'; d.textContent = 'Nepavyko įkelti duomenų: ' + e.message;
      $('notices').replaceChildren(d);
    }
  }

  async function init() {
    let tickers = ['NVDA'];
    try { const idx = await getJson('data/index.json'); if (idx.tickers && idx.tickers.length) tickers = idx.tickers; } catch (e) { /* naudojam NVDA */ }
    const sel = $('ticker');
    tickers.forEach((t) => sel.appendChild(new Option(t, t)));
    sel.hidden = tickers.length < 2;
    const fromHash = decodeURIComponent(location.hash.slice(1)).toUpperCase();
    const first = tickers.includes(fromHash) ? fromHash : tickers[0];
    sel.value = first;
    sel.addEventListener('change', () => { location.hash = sel.value; load(sel.value); });
    await load(first);
  }

  document.querySelectorAll('.range button').forEach((b) => b.addEventListener('click', () => {
    state.range = +b.dataset.range;
    document.querySelectorAll('.range button').forEach((o) => o.classList.toggle('on', o === b));
    renderCharts();
  }));
  $('tech').addEventListener('toggle', renderCharts);
  // telefone patarimas paslepiamas palietus kitur
  document.addEventListener('pointerdown', (e) => {
    document.querySelectorAll('.chart').forEach((c) => { if (c._hide && !c.contains(e.target)) c._hide(); });
  });
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(renderCharts, 120); });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderCharts);

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  init();
})();
