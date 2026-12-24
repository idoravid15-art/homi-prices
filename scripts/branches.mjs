/* What one branch asks, and the offers it runs, small enough for a phone.

   A chain's file (catalog-<chain>.json) has one price per product, the middle
   of its branches. That middle is not what the branch down the road asks: in
   December 2026 a third of Shufersal's branch prices were more than a tenth
   away from it. A file per branch with every price would be sixty megabytes a
   day, so a branch's file holds only where it differs:

     stores/<chain>/<id>.json  { v, chain, store, built, p, has, m }
       p    { code: price } where the branch is not at the chain's usual price
       has  one bit per product of the catalog of the same `built`, in its
            order: whether the branch sells it at all (base64)
       m    the keys of the offers running there
       d    { key: offer }, those of them that only few branches run
     deals-<chain>.json        { v, chain, built, deals }, the ones many run
       deals { key: { d, e, q, t|x, l, c, i: [codes] } }  (app/deals.js)
     codes/<two digits>.json   { v, built, codes }
       codes { barcode: [name, { chain key: usual price }] }, for a scan

   Pure: scripts/prices.mjs reads and writes the files. */
import { createHash } from 'node:crypto';
import { offerRuns, isBarcode, plainWords } from '../app/prices.js';
import { ruleOf, dealFits } from '../app/deals.js';

/* The offers of one store's promotions file that can be put in numbers, into
   the chain's map; returns the keys. The same offer in a hundred branches is
   one row, so its key is made of what it says. */
export function collectDeals(all, promos, items, now) {
  const keys = new Set();
  for (const p of promos) {
    if (!offerRuns(p, now)) continue;
    const c = p.club || /מועדון/.test(p.desc);
    for (const it of p.items) {
      const at = items.get(it.code);
      if (!at) continue;
      const r = ruleOf(p, it, at.weighted);
      if (!r || !dealFits(r, at.price)) continue;
      const e = p.end.slice(0, 10), d = plainWords(p.desc).slice(0, 60);
      const key = createHash('sha1').update(JSON.stringify([d, e, r.q, r.t ?? null, r.x ?? null, r.l, c])).digest('base64url').slice(0, 7);
      let deal = all.get(key);
      if (!deal) {
        all.set(key, deal = { d: (' ' + d).slice(1), e, q: r.q, ...(r.x !== undefined ? { x: Math.round(r.x * 1000) / 1000 } : { t: r.t }), ...(r.l ? { l: r.l } : {}), ...(c ? { c: 1 } : {}), i: new Set() });
      }
      deal.i.add((' ' + it.code).slice(1));
      keys.add(key);
    }
  }
  return [...keys];
}

/* Shufersal's branches ran 14,140 different offers in one morning, and every
   phone would have downloaded them all for the eight hundred of its branch.
   So the chain's file has the offers that a tenth of the branches run, and
   the others are written in the branches that do. `lists` is each branch's
   keys; returns { shared, own(keys) }. */
export const SHARED = 0.1;
const plainDeal = d => ({ ...d, i: [...d.i] });
export function splitDeals(all, lists) {
  const runs = new Map();
  for (const keys of lists) for (const k of keys) runs.set(k, (runs.get(k) || 0) + 1);
  const many = k => runs.get(k) >= Math.max(2, lists.length * SHARED);
  return {
    shared: Object.fromEntries([...all].filter(([k]) => many(k)).map(([k, d]) => [k, plainDeal(d)])),
    own: keys => Object.fromEntries(keys.filter(k => !many(k) && all.has(k)).map(k => [k, plainDeal(all.get(k))]))
  };
}

/* Which of the catalog's products a branch sells, a bit each. */
export function bitsOf(rows, sells) {
  const bits = Buffer.alloc(Math.ceil(rows.length / 8));
  rows.forEach((r, i) => { if (sells(r[0])) bits[i >> 3] |= 1 << (i & 7); });
  return bits.toString('base64');
}

/* One branch's file. `prices` is Map of code to price; `rows` the chain's
   catalog items. A price three times off the usual is a wrong row in the
   chain's file, as in storesOf (prices.mjs), and is left at the usual. */
export function branchFile({ chain, store, built, prices, rows, deals, own = {}, far = 3, judged = true }) {
  const p = {};
  for (const [code, , usual] of rows) {
    const at = prices.get(code);
    if (at === undefined || Math.abs(at - usual) < 0.005) continue;
    if (judged && (at > usual * far || at < usual / far)) continue;
    p[code] = at;
  }
  return { v: 1, chain, store, built, p, has: bitsOf(rows, c => prices.has(c)), m: deals, d: own };
}

/* Every barcode the chains sell, by its last two digits. `catalogs` is
   [{ key, items }]. The longest name says the most: each chain cuts its own. */
export function codeShards(catalogs) {
  const shards = new Map();
  for (const { key, items } of catalogs) {
    for (const [code, name, price, , , , weighed] of items) {
      if (!isBarcode(code) || weighed) continue;
      const s = String(code).slice(-2);
      if (!shards.has(s)) shards.set(s, {});
      const row = (shards.get(s)[code] ||= ['', {}]);
      if (String(name).length > row[0].length) row[0] = name;
      row[1][key] = price;
    }
  }
  return shards;
}

/* Everything published for one chain, by name. */
export const chainFiles = key => [`${key}.json`, `catalog-${key}.json`, `deals-${key}.json`, `stores/${key}`];

/* A file's own time ("20261224033000", Israel's clock) as a moment. */
export function stampTime(stamp) {
  const m = String(stamp || '').match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!m) return null;
  const asUtc = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  if (!Number.isFinite(asUtc)) return null;
  const wall = new Date(asUtc).toLocaleString('sv', { timeZone: 'Asia/Jerusalem' }).replace(' ', 'T') + 'Z';
  return asUtc - (Date.parse(wall) - asUtc);
}
export const dayInIsrael = ms => new Date(ms).toLocaleDateString('sv', { timeZone: 'Asia/Jerusalem' });

/* A chain is done for today once nearly every branch was read from a file of
   today: the next run of the day leaves it alone, and reads only the others. */
export const DONE_SHARE = 0.95;
export function isDone({ stamps, stores, failed, carried }, nowMs) {
  const today = dayInIsrael(nowMs).replace(/-/g, '');
  const fresh = stamps.filter(s => String(s).startsWith(today)).length;
  const few = stores * (1 - DONE_SHARE);
  return stores > 0 && carried <= few && failed <= few && fresh >= stores * DONE_SHARE;
}
export const doneToday = (entry, nowMs) => !!(entry && entry.done && entry.at && dayInIsrael(Date.parse(entry.at)) === dayInIsrael(nowMs));
