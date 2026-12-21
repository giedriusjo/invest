import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const C = require('../calc.js');
const data = JSON.parse(readFileSync(new URL('./fixtures/NVDA-2026-12-01.json', import.meta.url)));

test('rodikliai surikiuoti ir be NaN', () => {
  const ind = C.indicators(data.daily);
  assert.equal(ind.length, data.daily.length);
  for (let i = 1; i < ind.length; i++) assert.ok(ind[i - 1].date < ind[i].date);
  const last = ind.at(-1);
  for (const k of ['close', 'volume', 'clv', 'vol_ratio', 'cmf20', 'vwap20']) assert.ok(Number.isFinite(last[k]), k);
  assert.ok(last.clv >= -1 && last.clv <= 1);
});

test('kaupimo balas sutampa su Claude dashboardo reikšme (2026-12-01 → 16)', () => {
  const a = C.analyze(data);
  assert.equal(a.score.date, '2026-12-01');
  assert.equal(a.score.score, 16);
  assert.equal(a.score.cmf20, -0.079);
  assert.equal(a.score.up_share, 28.5);
  assert.equal(a.score.obv_chg, -43);
  assert.equal(a.score.vs_vwap, -2.71);
  assert.equal(a.score.spikes, 11);
});

test('balas visada 0–100', () => {
  for (const h of C.analyze(data).hist) assert.ok(h.score >= 0 && h.score <= 100);
});

test('signalų suvestinė: 4 veiksniai ir balas 1–10', () => {
  const a = C.analyze(data);
  assert.equal(a.signals.length, 4);
  assert.deepEqual(a.signals.map((s) => s.grade), ['Neigiamas', 'Neigiamas', 'Teigiamas', 'Neigiamas']);
  assert.equal(a.total.score, 4);
  assert.equal(a.total.pos + a.total.neu + a.total.neg, 4);
});

test('institucijos ir insaideriai', () => {
  const a = C.analyze(data);
  assert.equal(a.instNet.net_shares, 240421523);
  assert.equal(a.instNet.net_pct, 1.25);
  assert.equal(a.insTot.bought_value, 0);
  assert.equal(a.insTot.sellers, 3);
  assert.equal(a.people[0].executive, 'STEVENS, MARK A');
});

test('veikia ir be institucijų/insaiderių duomenų', () => {
  const a = C.analyze({ daily: data.daily, institutional: null, insiders: null });
  assert.equal(a.signals.length, 2);
  assert.ok(a.total.score >= 1 && a.total.score <= 10);
});

test('per mažai duomenų – nelūžta', () => {
  const a = C.analyze({ daily: data.daily.slice(-10) });
  assert.equal(a.score, null);
  assert.equal(a.total, null);
});
