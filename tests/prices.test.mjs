/* What families see: which stores are priced, kept, or left out, and at what.
   Run: node --test tests/prices.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pricesFor, storesOf } from '../scripts/prices.mjs';
import { BASKET } from '../app/basket.js';

const chain = { id: '7290058140886', key: 'ramilevy' };
const milk = BASKET.find(l => l.id === 'milk');
const DAY = 864e5;
const NOW = Date.parse('2026-12-13T05:00:00Z');
const iso = ms => new Date(ms).toISOString();

test('the cheapest of a line\'s codes wins', () => {
  const [a, b] = milk.codes;
  const file = { items: [{ code: a, price: 6.9 }, { code: b, price: 5.9 }, { code: 'other', price: 1 }] };
  assert.equal(pricesFor(file, chain).milk, 5.9);
});

test('a line with none of its codes in the file is not priced', () => {
  assert.deepEqual(pricesFor({ items: [{ code: 'other', price: 1 }] }, chain), {});
});

test('a branch not read today is kept for two days, dropped at four', () => {
  const before = { built: iso(NOW - DAY), stores: {
    '002': { n: 'two', p: { milk: 6 }, d: iso(NOW - 2 * DAY) },
    '004': { n: 'four', p: { milk: 6 }, d: iso(NOW - 4 * DAY) }
  } };
  const { stores, carried } = storesOf([], new Map(), before, NOW);
  assert.ok(stores['002']);
  assert.equal(stores['004'], undefined);
  assert.equal(carried, 1);
});

test('a branch read today is not overwritten by yesterday\'s', () => {
  const before = { built: iso(NOW - DAY), stores: { '001': { n: 'old name', p: { milk: 9 } } } };
  const { stores, carried } = storesOf([{ id: '001', p: { milk: 6 }, promo: {} }], new Map(), before, NOW);
  assert.equal(stores['001'].p.milk, 6);
  assert.equal(stores['001'].n, 'old name');   // no stores file today: yesterday's name
  assert.equal(carried, 0);
});

test('failed downloads are counted, not priced', () => {
  const { stores, failed } = storesOf([{ error: 'late' }, null], new Map(), null, NOW);
  assert.deepEqual(stores, {});
  assert.equal(failed, 1);
});

test('a price far off the chain\'s middle is left out', () => {
  const results = ['1', '2', '3', '4', '5'].map(id => ({ id, p: { milk: 6, eggs: 12 }, promo: {} }));
  results.push({ id: '6', p: { milk: 0.6, eggs: 12 }, promo: {} });
  results.push({ id: '7', p: { milk: 0.6 }, promo: {} });
  const { stores, dropped } = storesOf(results, new Map(), null, NOW);
  assert.equal(stores['6'].p.milk, undefined);
  assert.equal(stores['6'].p.eggs, 12);
  assert.equal(stores['7'], undefined);   // nothing left to price it by
  assert.equal(dropped, 2);
});

test('with few stores read, no price is judged', () => {
  const results = [{ id: '1', p: { milk: 6 }, promo: {} }, { id: '2', p: { milk: 0.6 }, promo: {} }];
  assert.equal(storesOf(results, new Map(), null, NOW).stores['2'].p.milk, 0.6);
});
