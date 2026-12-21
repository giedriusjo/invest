import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { updateTicker, parseDailyCsv, mergeDaily } from '../scripts/fetch-data.mjs';

const CSV = 'timestamp,open,high,low,close,volume\n2026-12-03,160,162,158,161,200000000\n2026-12-02,157,159,155,156,210000000\n';
const INST = { total_institutional_holders: '6500', total_institutional_shares: '19000000000', holders_with_increased_holdings: '3000', shares_with_increased_holdings: '500000000', holders_with_decreased_holdings: '3200', shares_with_decreased_holdings: '600000000', holders_with_unchanged_holdings: '300', total_institutional_ownership_percentage: '79%', holdings: [{ holder_name: 'A', shares_held: '10', shares_changed: '1', shares_changed_percentage: '10%', last_reported: '2026-09-30' }] };
const INS = { data: [{ transaction_date: '2026-12-01', executive: 'X', executive_title: 'CEO', acquisition_or_disposal: 'P', shares: '100.0', share_price: '150.0', ticker: 'NVDA' }] };

const fakeFetch = (answers) => async (url) => {
  const fn = new URL(url).searchParams.get('function');
  const a = answers[fn];
  const body = typeof a === 'string' ? a : JSON.stringify(a);
  return { ok: true, status: 200, text: async () => body };
};

test('CSV ir sujungimas be dublikatų', () => {
  const rows = parseDailyCsv(CSV);
  assert.equal(rows.length, 2);
  const merged = mergeDaily([{ date: '2026-12-02', close: 1 }, { date: '2026-12-01', close: 2 }], rows);
  assert.deepEqual(merged.map((d) => d.date), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.equal(merged[1].close, 156);
});

test('visos užklausos pavyksta → įrašomi nauji duomenys', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'kd-'));
  const r = await updateTicker('NVDA', { fetchImpl: fakeFetch({ TIME_SERIES_DAILY: CSV, INSTITUTIONAL_HOLDINGS: INST, INSIDER_TRANSACTIONS: INS }), key: 'k', delayMs: 0, dataDir: dir, log: () => {} });
  assert.equal(r.ok, 3);
  const d = JSON.parse(await readFile(path.join(dir, 'NVDA.json'), 'utf8'));
  assert.equal(d.daily.length, 2);
  assert.equal(d.institutional.holders, 6500);
  assert.equal(d.institutional.own_pct, 79);
  assert.equal(d.insiders[0].shares, 100);
  assert.deepEqual(d.errors, []);
});

test('limitas pasiektas → seni duomenys lieka, klaida užrašoma', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'kd-'));
  const old = { symbol: 'NVDA', updated: '2026-12-01T00:00:00Z', daily: [{ date: '2026-11-30', open: 1, high: 1, low: 1, close: 1, volume: 1 }], institutional: { holders: 1 }, insiders: [] };
  await writeFile(path.join(dir, 'NVDA.json'), JSON.stringify(old));
  const limit = { Information: 'We have detected your API key and our standard API rate limit is 25 requests per day.' };
  const r = await updateTicker('NVDA', { fetchImpl: fakeFetch({ TIME_SERIES_DAILY: limit, INSTITUTIONAL_HOLDINGS: limit, INSIDER_TRANSACTIONS: INS }), key: 'k', delayMs: 0, dataDir: dir, log: () => {} });
  assert.equal(r.ok, 1);
  const d = JSON.parse(await readFile(path.join(dir, 'NVDA.json'), 'utf8'));
  assert.equal(d.daily.length, 1, 'kainos neprarastos');
  assert.equal(d.institutional.holders, 1, 'institucijos neprarastos');
  assert.equal(d.errors.length, 2);
  assert.match(d.errors[0].message, /rate limit/);
});
