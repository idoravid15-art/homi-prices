/* What a branch asks, the offers in numbers, and which chains are done for
   today. Run: node --test tests/*.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storesOf } from '../scripts/prices.mjs';
import { collectDeals, splitDeals, branchFile, codeShards, stampTime, isDone, doneToday } from '../scripts/branches.mjs';
import { stuckChains, issueBody } from '../scripts/alert.mjs';
import { CHAINS } from '../app/basket.js';
import { unitPriceOf, offerRuns, isPlainOffer } from '../app/prices.js';
import { ruleOf, dealFits, costWith, dealAhead } from '../app/deals.js';

const NOW = Date.parse('2026-12-24T09:00:00Z');
const rows = [['1', 'א', 10], ['2', 'ב', 5], ['3', 'ג', 8], ['4', 'ד', 3], ['5', 'ה', 3], ['6', 'ו', 3], ['7', 'ז', 3], ['8', 'ח', 3], ['9', 'ט', 20]];
const promo = (desc, item, more = {}) => ({ id: 'p', desc, start: '2026-12-01T00:00:00', end: '2027-01-02T23:59:00', club: false, coupon: false, limit: 0, minBuy: 0, groups: 1, hours: false,
  items: [{ code: '1', maxQty: null, rate: 0, minQty: 1, total: null, ...item }], ...more });
const rule = (desc, item, weighted, more) => { const p = promo(desc, item, more); return ruleOf(p, p.items[0], weighted); };

test('a branch file holds only what differs, and which products it sells', () => {
  const f = branchFile({ chain: 'c', store: '7', built: 'b', rows, deals: ['k'], prices: new Map([['1', 10], ['2', 6], ['9', 2]]) });
  assert.deepEqual(f.p, { 2: 6 });        // 1 is the usual price; 9 is ten times off, a wrong row
  const bits = Buffer.from(f.has, 'base64');
  assert.deepEqual(rows.map((r, i) => (bits[i >> 3] >> (i & 7)) & 1), [1, 1, 0, 0, 0, 0, 0, 0, 1]);
});

test('barcodes are split by their last digits, store codes left out', () => {
  const s = codeShards([{ key: 'a', items: [['7290000000015', 'חלב', 6], ['7290000000022', 'גבינה', 9, 0, '', 1, 1], ['55', 'מלפפון', 5]] },
                        { key: 'b', items: [['7290000000015', 'חלב טרי 3%', 7]] }]);
  assert.deepEqual([...s.keys()], ['15']);
  assert.deepEqual(s.get('15')['7290000000015'], ['חלב טרי 3%', { a: 6, b: 7 }]);
});

test('the same offer in two branches is one row, ended ones are none', () => {
  const all = new Map(), items = new Map([['1', { price: 12 }]]);
  const p = promo('פסטה 2 ב 20', { minQty: 2, total: 20 });
  const a = collectDeals(all, [p, { ...p, end: '2026-12-01T00:00:00' }], items, '2026-12-24T09:00:00');
  const b = collectDeals(all, [p], items, '2026-12-24T09:00:00');
  assert.equal(all.size, 1);
  assert.deepEqual(a, b);
  assert.deepEqual([...all.get(a[0]).i], ['1']);
});

test('offers of few branches are written in them, the rest once for the chain', () => {
  const deal = n => ({ d: n, i: new Set(['1']) });
  const all = new Map([['many', deal('a')], ['few', deal('b')]]);
  const lists = Array.from({ length: 30 }, (_, i) => (i < 2 ? ['many', 'few'] : ['many']));
  const { shared, own } = splitDeals(all, lists);
  assert.deepEqual(shared, { many: { d: 'a', i: ['1'] } });
  assert.deepEqual(own(['many', 'few']), { few: { d: 'b', i: ['1'] } });
});

test('offers read from the fields when the words agree', () => {
  assert.deepEqual(rule('פרימור סחוט 2 ב36', { minQty: 2, total: 36 }), { q: 2, t: 36, l: 0 });
  assert.deepEqual(rule('טורקי עלית  24.90 מוגבל 3', { total: 24.9 }), { q: 1, t: 24.9, l: 3 });
  assert.deepEqual(rule('מלפפון 9.9 מוגבל ל 3', { minQty: 0.01, total: 9.9 }, true), { q: 0, t: 9.9, l: 3 });
  assert.deepEqual(rule('שניצל עוף טרי 2 ב 75', { minQty: 1.85, total: 69.38 }, true), { q: 1.85, t: 69.38, l: 0 });
  assert.deepEqual(rule('שטוחוני חלבון 2+1', { minQty: 1, total: null }), { q: 3, x: 2, l: 0 });
  assert.deepEqual(rule('וופל 1+1 מתנה', { minQty: 1, total: null }), { q: 2, x: 1, l: 0 });
  assert.deepEqual(rule('משקה גו השני ב50% הנחה', { total: 5.25, rate: 50 }), { q: 2, x: 1.5, l: 0 });
  assert.deepEqual(rule('מגוון יינות ב-25% הנחה', { total: 41.47, rate: 25.4 }), { q: 1, x: 0.75, l: 0 });
});

test('an offer that hangs on something else, or whose words disagree, is not counted', () => {
  assert.equal(rule('בייגלה 4ב10 מעל 75 מו8', { minQty: 4, total: 10 }), null);
  assert.equal(rule('פסטה 2 ב10 בקניה מעל', { minQty: 2, total: 10 }), null);
  assert.equal(rule('גבינה 9% קנה ב400 שלם 300', { minQty: 400, total: 69 }, true), null);
  assert.equal(rule('יין 2 ב 40', { minQty: 2, total: 50 }), null);
  assert.equal(rule('פיצה ב9.90', { total: 9.9 }, false, { minBuy: 100 }), null);
  assert.equal(rule('פיצה ב9.90', { total: 9.9 }, false, { coupon: true }), null);
  assert.equal(rule('פיין דוג 1 והשני ב30%', { total: 9.95, rate: 50 }), null);
  assert.equal(dealFits({ q: 1, t: 1 }, 14.9), false);
  assert.equal(dealFits({ q: 1, t: 21.9 }, 21.9), false);
});

test('what an amount costs with an offer', () => {
  const two = [{ q: 2, t: 20, l: 0 }];
  assert.equal(costWith(1, 12, two).cost, 12);
  assert.equal(costWith(2, 12, two).cost, 20);
  assert.equal(costWith(5, 12, two).cost, 52);
  assert.equal(costWith(4, 12, [{ q: 2, t: 20, l: 1 }]).cost, 44);
  assert.equal(costWith(2, 12, [{ q: 2, t: 20, l: 0, c: 1 }]).cost, 24);     // a club's
  assert.equal(costWith(3, 9, [{ q: 3, x: 2, l: 0 }]).cost, 18);
  assert.equal(costWith(2, 6, [{ q: 0, t: 5, l: 1 }], true).cost, 11);        // one kilo of the two
  assert.equal(costWith(1, 40, [{ q: 1.85, t: 70, l: 0 }], true).cost, 40);
  assert.equal(dealAhead(1, 12, two).q, 2);
  assert.equal(dealAhead(2, 12, two), null);
});

test('running offers: not coupons, not ended; a standing one counts but is no news', () => {
  const now = '2026-12-24T09:00:00';
  assert.equal(offerRuns(promo('קופון 2 ב10', {}), now), false);
  assert.equal(offerRuns(promo('1+1 מתנה', {}), now), true);
  const standing = promo('מגבונים 2 ב 12', {}, { end: '2050-12-31T00:00:00' });
  assert.equal(offerRuns(standing, now), true);
  assert.equal(isPlainOffer(standing, now), false);
  assert.equal(isPlainOffer(promo('2 ב 12', {}, { club: true }), now), false);
});

test('a unit price ten or a hundred times off is set by the quantity', () => {
  assert.equal(unitPriceOf({ price: 14.9, qty: 200, unit: '100 גרם', unitPrice: 0.07 }), 7.45);
  assert.equal(unitPriceOf({ price: 13.9, qty: 110, unit: '100 גרם', unitPrice: 12.64 }), 12.64);
  assert.equal(unitPriceOf({ price: 13.9, qty: 1, unit: 'ליטר', unitPrice: 13.9 }), 13.9);
});

test('a file\'s time is Israel\'s clock, winter and summer', () => {
  assert.equal(new Date(stampTime('20261224033000')).toISOString(), '2026-12-24T01:30:00.000Z');
  assert.equal(new Date(stampTime('202607010330')).toISOString(), '2026-07-01T00:30:00.000Z');
  assert.equal(stampTime(''), null);
});

test('a branch read from an old file says so', () => {
  const r = stamp => ({ id: '1', p: { milk: 6 }, promo: {}, stamp });
  assert.equal(storesOf([r('20261224033000')], new Map(), null, NOW).stores['1'].d, undefined);
  assert.equal(storesOf([r('20261222033000')], new Map(), null, NOW).stores['1'].d, '2026-12-22T01:30:00.000Z');
});

test('a carried branch keeps its own day and its file\'s build', () => {
  const built = '2026-12-23T09:00:00.000Z';
  const { stores } = storesOf([], new Map(), { built, stores: { 1: { n: 'a', p: { milk: 6 } } } }, NOW);
  assert.equal(stores['1'].d, built);
  assert.equal(stores['1'].b, built);
});

test('a chain is done for the day only when nearly all of it is of today', () => {
  const today = n => Array(n).fill('20261224033000');
  assert.equal(isDone({ stamps: today(20), stores: 20, failed: 0, carried: 0 }, NOW), true);
  assert.equal(isDone({ stamps: today(15), stores: 20, failed: 5, carried: 5 }, NOW), false);
  assert.equal(isDone({ stamps: [...today(10), ...Array(10).fill('20261223033000')], stores: 20, failed: 0, carried: 0 }, NOW), false);
  assert.equal(doneToday({ done: true, at: '2026-12-24T01:00:00Z' }, NOW), true);
  assert.equal(doneToday({ done: true, at: '2026-12-23T09:00:00Z' }, NOW), false);
  assert.equal(doneToday({ at: '2026-12-24T01:00:00Z' }, NOW), false);
});

test('a chain not read for two days is told, with its day', () => {
  const chains = CHAINS.map(c => ({ key: c.key, at: '2026-12-24T01:00:00Z' }));
  assert.deepEqual(stuckChains({ chains }, NOW), []);
  chains[0].at = '2026-10-24T08:00:00Z';
  const stuck = stuckChains({ chains }, NOW);
  assert.deepEqual(stuck.map(c => c.name), [CHAINS[0].name]);
  assert.match(issueBody(stuck), /24\.10\.2026/);
});
