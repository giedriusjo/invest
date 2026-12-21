#!/usr/bin/env node
/*
 * Atsisiunčia duomenis iš Alpha Vantage ir įrašo į data/<TICKER>.json.
 * Paleidžia GitHub Action kasdien. Rankiniu būdu:
 *   ALPHAVANTAGE_API_KEY=raktas node scripts/fetch-data.mjs
 *
 * Jei kuri nors užklausa nepavyksta (pvz., baigėsi dienos limitas),
 * paliekami ankstesni tos dalies duomenys – niekas neprarandama.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://www.alphavantage.co/query';
const KEEP_DAYS = 400;          // kiek prekybos dienų laikyti istorijoje
const KEEP_INSIDER_DAYS = 400;  // kiek kalendorinių dienų laikyti insaiderių sandorių

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => (v == null || v === '' ? null : +String(v).replace('%', ''));

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

/** Alpha Vantage klaidas grąžina kaip JSON su 200 statusu – čia jas atpažįstame. */
function avError(obj) {
  if (!obj || typeof obj !== 'object') return null;
  return obj['Error Message'] || obj.Information || obj.Note || (obj.error && (obj.error.message || obj.error)) || null;
}

async function call(fetchImpl, params, key) {
  const url = API + '?' + new URLSearchParams({ ...params, apikey: key });
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (params.datatype === 'csv' && text.trim().startsWith('timestamp')) return text;
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('Netikėtas atsakymas: ' + text.slice(0, 160)); }
  const err = avError(obj);
  if (err) throw new Error(String(err));
  return obj;
}

export function parseDailyCsv(text) {
  return text.trim().split(/\r?\n/).slice(1).filter(Boolean).map((l) => {
    const c = l.split(',');
    return { date: c[0], open: +c[1], high: +c[2], low: +c[3], close: +c[4], volume: +c[5] };
  }).filter((d) => d.date && isFinite(d.close));
}

export function mergeDaily(oldRows, newRows) {
  const by = new Map((oldRows || []).map((d) => [d.date, d]));
  for (const d of newRows) by.set(d.date, d);
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-KEEP_DAYS);
}

export function parseInstitutional(obj) {
  // Kai kurie klientai grąžina sutrumpintą peržiūrą – suvestinė tada būna sample_data lauke.
  if (obj && obj.preview && typeof obj.sample_data === 'string') obj = JSON.parse(obj.sample_data);
  if (!obj || obj.total_institutional_holders == null) throw new Error('Atsakyme nėra institucijų suvestinės');
  const top = (obj.holdings || [])
    .map((h) => ({ holder: h.holder_name, shares: num(h.shares_held), change: num(h.shares_changed), change_pct: num(h.shares_changed_percentage), reported: h.last_reported }))
    .sort((a, b) => (b.shares || 0) - (a.shares || 0))
    .slice(0, 10);
  return {
    holders: num(obj.total_institutional_holders), shares: num(obj.total_institutional_shares),
    inc_holders: num(obj.holders_with_increased_holdings), inc_shares: num(obj.shares_with_increased_holdings),
    dec_holders: num(obj.holders_with_decreased_holdings), dec_shares: num(obj.shares_with_decreased_holdings),
    unch_holders: num(obj.holders_with_unchanged_holdings), own_pct: num(obj.total_institutional_ownership_percentage),
    top
  };
}

export function parseInsiders(obj, today = new Date()) {
  if (!obj || !Array.isArray(obj.data)) throw new Error('Atsakyme nėra insaiderių sandorių');
  const cut = new Date(today.getTime() - KEEP_INSIDER_DAYS * 864e5).toISOString().slice(0, 10);
  return obj.data
    .filter((x) => x.transaction_date >= cut)
    .map((x) => ({
      transaction_date: x.transaction_date, executive: x.executive, executive_title: x.executive_title,
      acquisition_or_disposal: x.acquisition_or_disposal, shares: num(x.shares), share_price: num(x.share_price)
    }));
}

export async function updateTicker(symbol, { fetchImpl = fetch, key, delayMs = 15000, dataDir = path.join(ROOT, 'data'), log = console.log } = {}) {
  const file = path.join(dataDir, `${symbol}.json`);
  const prev = await readJson(file, {});
  const out = { symbol, updated: prev.updated || null, daily: prev.daily || [], institutional: prev.institutional || null, insiders: prev.insiders || null, sources: prev.sources || {}, errors: [] };
  const now = new Date().toISOString();
  const steps = [
    ['daily', { function: 'TIME_SERIES_DAILY', symbol, outputsize: 'compact', datatype: 'csv' }, (r) => { out.daily = mergeDaily(out.daily, parseDailyCsv(r)); }],
    ['institutional', { function: 'INSTITUTIONAL_HOLDINGS', symbol }, (r) => { out.institutional = parseInstitutional(r); }],
    ['insiders', { function: 'INSIDER_TRANSACTIONS', symbol }, (r) => { out.insiders = parseInsiders(r); }]
  ];
  let ok = 0;
  for (let i = 0; i < steps.length; i++) {
    const [name, params, apply] = steps[i];
    if (i > 0) await sleep(delayMs);
    try {
      apply(await call(fetchImpl, params, key));
      out.sources[name] = now;
      ok++;
      log(`  ✓ ${symbol} ${name}`);
    } catch (e) {
      out.errors.push({ part: name, message: String(e.message || e).slice(0, 300), at: now });
      log(`  ✗ ${symbol} ${name}: ${e.message}`);
    }
  }
  if (ok > 0) out.updated = now;
  await mkdir(dataDir, { recursive: true });
  await writeFile(file, JSON.stringify(out));
  return { symbol, ok, failed: steps.length - ok };
}

export async function main({ fetchImpl = fetch, env = process.env, delayMs } = {}) {
  const key = env.ALPHAVANTAGE_API_KEY;
  if (!key) { console.error('Nėra ALPHAVANTAGE_API_KEY. Įdėkite jį į GitHub Secrets (žr. README).'); return 2; }
  const cfg = await readJson(path.join(ROOT, 'config.json'), { tickers: ['NVDA'] });
  const tickers = (env.TICKERS ? env.TICKERS.split(',') : cfg.tickers).map((t) => t.trim().toUpperCase()).filter(Boolean);
  const wait = delayMs ?? (cfg.delaySeconds ?? 15) * 1000;
  const results = [];
  for (const [i, t] of tickers.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, wait));
    console.log(`${t}:`);
    results.push(await updateTicker(t, { fetchImpl, key, delayMs: wait }));
  }
  await writeFile(path.join(ROOT, 'data', 'index.json'), JSON.stringify({ tickers, updated: new Date().toISOString() }));
  const totalOk = results.reduce((s, r) => s + r.ok, 0);
  console.log(`Baigta: ${totalOk} sėkmingos užklausos iš ${results.length * 3}.`);
  return totalOk > 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code));
}
