/*
 * Kaupimo detektoriaus skaičiavimai.
 * Veikia ir naršyklėje (window.NVCalc), ir Node.js (require / import).
 * Visi duomenys ateina iš data/<TICKER>.json, kurį kasdien atnaujina GitHub Action.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NVCalc = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const clip = (v) => Math.max(-1, Math.min(1, v));
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const round = (v, dp) => (v == null || !isFinite(v) ? null : +v.toFixed(dp));
  const clvOf = (x) => {
    const rg = x.high - x.low;
    return rg > 0 ? ((x.close - x.low) - (x.high - x.close)) / rg : 0;
  };

  /** Dienos rodikliai: pokytis, CLV, apyvarta prieš 20 d. vidurkį, OBV, A/D, CMF(20), VWAP(20). */
  function indicators(daily) {
    const r = daily
      .map((d) => ({ date: d.date, open: +d.open, high: +d.high, low: +d.low, close: +d.close, volume: +d.volume }))
      .filter((d) => d.date && isFinite(d.close) && isFinite(d.volume))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    let obv = 0, ad = 0;
    return r.map((d, i) => {
      const p = r[i - 1];
      const clv = clvOf(d);
      ad += clv * d.volume;
      if (p) { if (d.close > p.close) obv += d.volume; else if (d.close < p.close) obv -= d.volume; }
      const prev20 = r.slice(Math.max(0, i - 20), i);
      const avgVol = prev20.length === 20 ? mean(prev20.map((x) => x.volume)) : null;
      let cmf = null, vwap = null;
      if (i >= 19) {
        let sm = 0, sv = 0, spv = 0;
        for (const x of r.slice(i - 19, i + 1)) { sm += clvOf(x) * x.volume; sv += x.volume; spv += ((x.high + x.low + x.close) / 3) * x.volume; }
        cmf = sm / sv; vwap = spv / sv;
      }
      return {
        date: d.date, close: d.close, volume: d.volume,
        change_pct: p ? (d.close / p.close - 1) * 100 : null,
        clv, vol_ratio: avgVol ? d.volume / avgVol : null, obv, ad, cmf20: cmf, vwap20: vwap
      };
    });
  }

  /** Kaupimo balas (0–100) kiekvienai dienai iš 20 d. lango. */
  function scoreHistory(ind) {
    const out = [];
    for (let n = 40; n < ind.length; n++) {
      const last = ind[n], base = ind[n - 20], w = ind.slice(n - 19, n + 1);
      const sumVol = sum(w.map((x) => x.volume));
      const upShare = (sum(w.filter((x) => x.change_pct > 0).map((x) => x.volume)) / sumVol) * 100;
      const obvChg = ((last.obv - base.obv) / sumVol) * 100;
      const adChg = ((last.ad - base.ad) / sumVol) * 100;
      const vsVwap = (last.close / last.vwap20 - 1) * 100;
      const spikes = w.filter((x) => x.vol_ratio != null && x.vol_ratio >= 1.5);
      const acc = spikes.filter((x) => x.clv >= 0.2).length;
      const dist = spikes.filter((x) => x.clv <= -0.2).length;
      const parts = [clip(last.cmf20 * 5), clip(obvChg / 50), clip(adChg / 30), clip((upShare - 50) / 20), clip(vsVwap / 5), clip((acc - dist) / 3)];
      out.push({
        date: last.date, score: Math.round(50 + 50 * mean(parts)), close: last.close,
        cmf20: round(last.cmf20, 3), up_share: round(upShare, 1), obv_chg: round(obvChg, 1), ad_chg: round(adChg, 1),
        vs_vwap: round(vsVwap, 2), vwap20: round(last.vwap20, 2), spikes: spikes.length, spikes_acc: acc, spikes_dist: dist
      });
    }
    return out;
  }

  /** Naujausias balas ir balas prieš 20 sesijų. */
  function latestScore(hist) {
    if (!hist.length) return null;
    return { ...hist[hist.length - 1], score_prev: hist.length > 20 ? hist[hist.length - 21].score : null };
  }

  /** Neįprastos apyvartos dienos (≥1,5× vidurkio) per paskutines N sesijų. */
  function unusualDays(ind, sessions = 60) {
    return ind.slice(-sessions).filter((x) => x.vol_ratio != null && x.vol_ratio >= 1.5).reverse().map((x) => ({
      date: x.date, close: round(x.close, 2), change_pct: round(x.change_pct, 2), vol_ratio: round(x.vol_ratio, 2), clv: round(x.clv, 2),
      type: x.clv >= 0.2 ? 'Kaupimas' : x.clv <= -0.2 ? 'Pardavimas' : 'Neaišku'
    }));
  }

  /** Institucijų grynasis pokytis. */
  function institutionNet(inst) {
    if (!inst || !inst.shares) return null;
    const net = inst.inc_shares - inst.dec_shares;
    return { net_shares: net, net_pct: round((net / inst.shares) * 100, 2) };
  }

  const marketTx = (tx) => (tx || []).filter((x) => x.acquisition_or_disposal === 'S' || x.acquisition_or_disposal === 'P');
  const cutoff = (t, days) => {
    const maxD = t.reduce((m, x) => (x.transaction_date > m ? x.transaction_date : m), '');
    return new Date(Date.parse(maxD) - days * 864e5).toISOString().slice(0, 10);
  };

  /** Insaiderių rinkos sandoriai pagal asmenį per N dienų iki naujausio sandorio. */
  function insiderPeople(tx, days = 180) {
    const t = marketTx(tx);
    if (!t.length) return [];
    const cut = cutoff(t, days);
    const by = new Map();
    t.filter((x) => x.transaction_date >= cut).forEach((x) => {
      const p = by.get(x.executive) || { executive: x.executive, title: x.executive_title, sold_shares: 0, sold_value: 0, bought_shares: 0, bought_value: 0, last_date: '' };
      const sh = +x.shares, px = +x.share_price;
      if (x.acquisition_or_disposal === 'S') { p.sold_shares += sh; p.sold_value += sh * px; } else { p.bought_shares += sh; p.bought_value += sh * px; }
      if (x.transaction_date > p.last_date) p.last_date = x.transaction_date;
      by.set(x.executive, p);
    });
    return [...by.values()]
      .map((p) => ({ ...p, sold_value: Math.round(p.sold_value), bought_value: Math.round(p.bought_value) }))
      .sort((a, b) => (b.sold_value + b.bought_value) - (a.sold_value + a.bought_value));
  }

  /** Insaiderių sandorių suma per N dienų. */
  function insiderTotals(tx, days = 90) {
    const t = marketTx(tx);
    if (!t.length) return { sold_value: 0, bought_value: 0, sellers: 0, buyers: 0 };
    const cut = cutoff(t, days);
    const w = t.filter((x) => x.transaction_date >= cut);
    const s = w.filter((x) => x.acquisition_or_disposal === 'S'), b = w.filter((x) => x.acquisition_or_disposal === 'P');
    return {
      sold_value: Math.round(sum(s.map((x) => x.shares * x.share_price))),
      bought_value: Math.round(sum(b.map((x) => x.shares * x.share_price))),
      sellers: new Set(s.map((x) => x.executive)).size,
      buyers: new Set(b.map((x) => x.executive)).size
    };
  }

  const grade = (v) => (v >= 0.25 ? 'Teigiamas' : v <= -0.25 ? 'Neigiamas' : 'Neutralus');
  const sg = (v, dp) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(dp).replace('.', ',');

  /** Signalų suvestinė: kiekvienas veiksnys −1…+1, kaip TipRanks Smart Score principas (lygūs svoriai). */
  function signals({ score, ind, inst, instNet, insTot }) {
    const out = [];
    if (score) {
      const v = clip((score.score - 50) / 50);
      out.push({ key: 'flow', factor: 'Pinigų srautas (20 d.)', grade: grade(v), value: round(v, 2), basis: 'Kaupimo balas ' + score.score + ' iš 100' });
    }
    if (ind && ind.length > 50) {
      const n = ind.length, last = ind[n - 1].close, back = ind[Math.max(0, n - 64)].close;
      const ret = (last / back - 1) * 100;
      const sma50 = mean(ind.slice(-50).map((x) => x.close));
      const vs = (last / sma50 - 1) * 100;
      const v = clip((clip(ret / 20) + clip(vs / 10)) / 2);
      out.push({ key: 'momentum', factor: 'Kainos kryptis', grade: grade(v), value: round(v, 2), basis: 'Per ~3 mėn. ' + sg(ret, 1) + ' %, nuo 50 d. vidurkio ' + sg(vs, 1) + ' %' });
    }
    if (inst && instNet) {
      const ratio = (inst.inc_holders - inst.dec_holders) / (inst.inc_holders + inst.dec_holders);
      const v = clip((clip(instNet.net_pct / 2) + clip(ratio * 4)) / 2);
      out.push({ key: 'inst', factor: 'Institucijos (13F)', grade: grade(v), value: round(v, 2), basis: 'Didino ' + inst.inc_holders + ', mažino ' + inst.dec_holders + ' fondų; grynai ' + sg(instNet.net_pct, 2) + ' % akcijų' });
    }
    if (insTot) {
      const r = insTot;
      let v = 0;
      if (r.bought_value > 0 && r.bought_value >= r.sold_value) v = 1;
      else if (r.bought_value > 0) v = 0.25;
      else if (r.sold_value > 0) v = r.sellers >= 3 ? -0.5 : -0.3;
      out.push({ key: 'insiders', factor: 'Insaideriai (Form 4)', grade: grade(v), value: v, basis: 'Per 90 d. parduota už ' + Math.round(r.sold_value / 1e6) + ' mln. $ (' + r.sellers + ' asm.), nupirkta už ' + Math.round(r.bought_value / 1e6) + ' mln. $' });
    }
    return out;
  }

  /** Bendras balas 1–10. */
  function signalTotal(sig) {
    if (!sig.length) return null;
    const m = mean(sig.map((s) => s.value));
    return {
      score: Math.round(1 + (9 * (m + 1)) / 2),
      pos: sig.filter((s) => s.grade === 'Teigiamas').length,
      neu: sig.filter((s) => s.grade === 'Neutralus').length,
      neg: sig.filter((s) => s.grade === 'Neigiamas').length,
      factors: sig.length
    };
  }

  /** Viskas vienu kartu iš data/<TICKER>.json. */
  function analyze(data) {
    const ind = indicators(data.daily || []);
    const hist = scoreHistory(ind);
    const score = latestScore(hist);
    const inst = data.institutional || null;
    const instNet = institutionNet(inst);
    const insTot = data.insiders ? insiderTotals(data.insiders) : null;
    const sig = signals({ score, ind, inst, instNet, insTot });
    return {
      ind, hist, score, inst, instNet, insTot,
      people: data.insiders ? insiderPeople(data.insiders) : [],
      events: unusualDays(ind),
      signals: sig, total: signalTotal(sig)
    };
  }

  return { indicators, scoreHistory, latestScore, unusualDays, institutionNet, insiderPeople, insiderTotals, signals, signalTotal, analyze };
});
