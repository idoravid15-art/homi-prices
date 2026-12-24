/* What a computer at home read, laid over what is published. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { takeHome } from '../scripts/from-home.mjs';
import { CHAINS } from '../app/basket.js';

const NOW = Date.parse('2026-12-24T09:00:00Z'), AT = '2026-12-24T05:00:00.000Z';
const C = CHAINS.find(c => c.key === 'carrefour'), R = CHAINS.find(c => c.key === 'ramilevy');
const put = (dir, name, v) => { mkdirSync(join(dir, name, '..'), { recursive: true }); writeFileSync(join(dir, name), JSON.stringify(v)); };
const read = (dir, name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
function reading(dir, chain, at, store, more = {}) {
  put(dir, `${chain.key}.json`, { chain: chain.id, built: at, stores: { [store]: { p: { milk: 6 } } } });
  put(dir, `catalog-${chain.key}.json`, { chain: chain.id, built: at, items: [['1', 'א', 1]] });
  put(dir, `stores/${chain.key}/${store}.json`, { built: at });
  put(dir, 'index.json', { built: at, chains: [{ id: chain.id, key: chain.key, stores: 1, at, done: true }], ...more });
}
function dirs(t) {
  const root = mkdtempSync(join(tmpdir(), 'home-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const was = join(root, 'was'), home = join(root, 'home');
  reading(was, C, '2026-10-24T08:00:00.000Z', 'old');
  put(was, 'index.json', { built: 'x', chains: [{ id: R.id, key: R.key, stores: 9, at: AT }, { id: C.id, key: C.key, stores: 1, at: '2026-10-24T08:00:00.000Z', kept: 'x' }] });
  return { was, home };
}

test('a newer reading takes the chain\'s place whole, and no other chain moves', t => {
  const { was, home } = dirs(t);
  reading(home, C, AT, 'new');
  takeHome(was, home, NOW);
  assert.deepEqual(read(was, 'index.json').chains, [{ id: R.id, key: R.key, stores: 9, at: AT }, { id: C.id, key: C.key, stores: 1, at: AT, done: true }]);
  assert.deepEqual([existsSync(join(was, 'stores/carrefour/new.json')), existsSync(join(was, 'stores/carrefour/old.json'))], [true, false]);
});

test('only the chains that are read at home are taken', t => {
  const { was, home } = dirs(t), before = readFileSync(join(was, 'index.json'), 'utf8');
  reading(home, R, '2026-12-24T08:00:00.000Z', 'new');
  takeHome(was, home, NOW);
  assert.equal(readFileSync(join(was, 'index.json'), 'utf8'), before);
  assert.equal(existsSync(join(was, 'ramilevy.json')), false);
});

test('a reading that is old, half there, from tomorrow or missing changes nothing', t => {
  const { was, home } = dirs(t), before = readFileSync(join(was, 'index.json'), 'utf8');
  const same = () => { takeHome(was, home, NOW); assert.equal(readFileSync(join(was, 'index.json'), 'utf8'), before); };
  same();
  reading(home, C, '2026-10-23T08:00:00.000Z', 'new'); same();
  reading(home, C, '2026-12-25T08:00:00.000Z', 'new'); same();
  reading(home, C, AT, 'new'); put(home, 'catalog-carrefour.json', { chain: C.id, built: 'other', items: [[1]] }); same();
  writeFileSync(join(home, 'carrefour.json'), '{"chain":'); same();
});
