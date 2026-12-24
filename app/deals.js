/* ==========================================================
   an offer, as arithmetic

   The chains publish an offer as fields and as words, and the two do not
   always say the same thing. What their files were seen doing (December 2026):
     - "2 ב־20" is MinQty 2, DiscountedPrice 20: the price of the two together.
     - What is weighed and simply cheaper is MinQty 0.01 with the new price of
       a kilo; "2 ק״ג ב־120" is MinQty 1.9 with the price of 1.9 kilos.
     - "השני בחצי מחיר" is MinQty 1 with half a price, as if one alone cost
       half; "1+1" is a price of 0. Those are read from the words.
     - "מעל 75", "קנה ב־400" and coupons hang on something else in the cart.
   So an offer is counted only when its fields and its words agree, and what
   is left stays a sentence: told, never added in. A sum that promises a
   discount the till does not give is worse than one that misses it.

   A deal is { q, t, l, e, d, c } or { q, x, ... }:
     q  how many the offer is for (kilos when weighed; 0: any amount)
     t  what those q cost together, or
     x  how many full prices those q cost (1+1: q 2, x 1; 25% off: q 1, x 0.75)
     l  how many times it can be taken (kilos when weighed and q is 0), or 0
     e  its last day, d the chain's own words, c true when only for its club

   Pure, and shared with the build in homi-prices (tests/prices-copy.test.js).
   ========================================================== */

import { plainWords } from './prices.js';

/* Hangs on something the list does not say: another product, a sum, a slip. */
const DEPENDS = /קנה|קני|בקני|מעל\s*\d|ספח|פיצוי|הטב|ביטוח|הזול|לבחירה|מצטרפ|מתנה/;
const num = s => Number(String(s).replace(',', '.'));
const near = (a, b, by = 0.02) => Math.abs(a - b) <= Math.max(by * Math.abs(b), 0.011);

/* "מוגבל ל3", "מוג 3", "מו2", "מ9" at the end: how many a shopper may take. */
function limitSaid(d) {
  const m = d.match(/מוגבל\s*(?:ל|עד)?\s*-?\s*(\d{1,2})(?![\d.])/) || d.match(/(?:^|[\s\d])מוג?\.?\s*-?\s*(\d{1,2})(?![\d.])/) || d.match(/\d\s*מ(\d{1,2})$/);
  return m ? Number(m[1]) : 0;
}

/* The rule one product has under one promotion (parsePromoFile), or null
   when it cannot be put in numbers for sure. */
export function ruleOf(p, it, weighted) {
  const d = plainWords(p.desc);
  if (!d || DEPENDS.test(d) || p.coupon || p.minBuy > 0 || p.groups > 1 || p.hours) return null;
  const limits = [limitSaid(d), p.limit, it.maxQty].filter(n => n > 0 && n < 30);
  const l = limits.length ? Math.min(...limits) : 0;
  /* sets a limit allows: "4 ב־10, מוגבל ל־8" is twice; below q it already counts sets */
  const sets = q => (!l ? 0 : l >= q ? Math.floor(l / q) : l);

  const plus = d.match(/(?:^|[^\d.+])([1-6])\s*\+\s*([1-3])(?![\d.+])/);
  if (plus && !(it.total > 0)) return weighted ? null : { q: +plus[1] + +plus[2], x: +plus[1], l: sets(+plus[1] + +plus[2]) };
  if (/השני|השנייה|שני ב/.test(d)) {
    if (weighted) return null;
    const pct = d.match(/(\d{1,2})\s*%/);
    if (/חצי/.test(d) || (pct && +pct[1] === 50)) return { q: 2, x: 1.5, l: sets(2) };
    return null;
  }
  if (/חצי מחיר/.test(d)) return null;
  const off = d.match(/(\d{1,2})\s*%\s*הנחה|הנחה\s*(?:של\s*)?(\d{1,2})\s*%/);
  if (off) {
    const n = +(off[1] || off[2]);
    return n >= 5 && n <= 75 && near(it.rate, n, 0.06) && !(it.minQty > 1) ? { q: weighted ? 0 : 1, x: 1 - n / 100, l } : null;
  }

  const q = it.minQty, t = it.total;
  if (!(q > 0) || !(t > 0) || q > 24) return null;
  /* what the words say, where they say it: "3 ב־10", "2ב36" */
  const said = d.match(/(?:^|[^\d.%])(\d{1,2})\s*(?:יח'?|ק"?ג)?\s*ב\s*-?\s*(\d+(?:[.,]\d+)?)(?![\d%])/);
  if (weighted) {
    if (said && !near(t / (q <= 0.1 ? 1 : q), num(said[2]) / +said[1], 0.05)) return null;
    return q <= 0.1 ? { q: 0, t, l } : { q, t, l: sets(q) };
  }
  if (!Number.isInteger(q)) return null;
  if (said) return +said[1] === q && near(t, num(said[2])) ? { q, t, l: sets(q) } : null;
  const one = d.match(/(?:^|\s)ב\s*-?\s*(\d+(?:[.,]\d+)?)(?![\d%])/);
  if (one && !near(t, num(one[1]))) return null;
  return { q, t, l: sets(q) };
}

/* A deal is only believed where it is a discount on this product at this
   store: not dearer than the shelf, and not three quarters off. */
export function dealFits(deal, price) {
  if (!deal || !(price > 0)) return false;
  if (deal.x !== undefined) return deal.q >= 0 && deal.x > 0 && deal.x < Math.max(deal.q, 1);
  const each = deal.q > 0 ? deal.t / deal.q : deal.t;
  return each < price - 0.005 && each >= price * 0.25;
}

/* What n of a product cost (kilos when weighed) with the best single deal it
   has: { cost, deal } where deal is the one taken, or null. Offers do not
   stack here, and different products under one offer are not put together:
   the cost is what these alone would come to. */
export function costWith(n, price, deals, weighted) {
  let best = { cost: n * price, deal: null };
  for (const d of deals || []) {
    if (d.c || !dealFits(d, price)) continue;
    let cost;
    if (weighted) {
      if (n < d.q - 1e-9) continue;
      const cap = d.l ? (d.q > 0 ? d.l * d.q : d.l) : Infinity;
      const under = Math.min(n, cap);
      const kilo = d.x !== undefined ? d.x * price : d.q > 0 ? d.t / d.q : d.t;
      cost = under * kilo + (n - under) * price;
    } else {
      /* a price for one holds for part of one too: "700 גרם" of a kilo pack */
      const times = Math.min(d.q === 1 ? n : Math.floor(n / d.q + 1e-9), d.l || Infinity);
      if (!times) continue;
      cost = times * (d.x !== undefined ? d.x * price : d.t) + (n - times * d.q) * price;
    }
    if (cost < best.cost - 0.005) best = { cost, deal: d };
  }
  return best;
}

/* The deal worth buying more for: one the amount on the list is too small
   for ("2 ב־20" when the list says one). The nearest first, or null. */
export function dealAhead(n, price, deals, weighted) {
  const more = (deals || []).filter(d => !d.c && !weighted && d.q > n && dealFits(d, price));
  return more.sort((a, b) => a.q - b.q)[0] || null;
}

/* An offer in words. Yohananof's are only a product's name ("פסטה אסם"), so
   the numbers are said after it. */
export const dealWords = d => (/\d\s*ב\s*-?\s*\d|ב\s*-?\s*\d|\d\.\d|[+%]/.test(d.d) || !(d.t > 0) ? d.d : `${d.d}: ${d.q > 1 ? d.q + ' ב־' : ''}${d.t}`);

/* Still on: a file kept from yesterday carries offers that ended there. */
export const dealOn = (d, day) => !d.e || d.e >= day;
