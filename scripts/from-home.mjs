/* ==========================================================
   the chains read from a computer at home

   Carrefour's site answers only from Israel, and GitHub's machines are not
   there. A computer at home (home/update.sh) reads it once a day with this
   same build and pushes the result to the `home` branch. Here it is laid over
   the clone of what is published, before the build: the build then finds the
   chain read in full today and carries it along, as it does with any chain an
   earlier run of the day has read.

     node scripts/from-home.mjs was home

   Only the chains named here are taken, only their own files, and only when
   they are newer than what is published. A home branch that is missing, or is
   not whole, changes nothing.
   ========================================================== */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CHAINS } from '../app/basket.js';
import { chainFiles } from './branches.mjs';

export const HOME_CHAINS = ['carrefour'];

const json = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

/* Why a chain is not taken, or null when it may be. */
export function whyNot({ chain, entry, before, files, nowMs }) {
  const at = Date.parse(entry?.at || '');
  if (!Number.isFinite(at)) return 'not there';
  if (at > nowMs + 36e5) return 'dated in the future';
  if (files.prices?.chain !== chain.id || files.prices.built !== entry.at || !Object.keys(files.prices.stores || {}).length) return 'its prices are not whole';
  if (files.catalog?.chain !== chain.id || files.catalog.built !== entry.at || !files.catalog.items?.length) return 'its catalog is not whole';
  const had = Date.parse(before?.at || before?.kept || '');
  if (Number.isFinite(had) && had >= at) return 'not newer than what is published';
  return null;
}

export function takeHome(was, home, nowMs = Date.now()) {
  const theirs = json(join(home, 'index.json')), index = json(join(was, 'index.json')), said = [];
  if (!index) return ['nothing is published yet'];
  for (const chain of CHAINS.filter(c => HOME_CHAINS.includes(c.key))) {
    const entry = theirs?.chains?.find(c => c.key === chain.key), before = index.chains.find(c => c.key === chain.key);
    const files = { prices: json(join(home, `${chain.key}.json`)), catalog: json(join(home, `catalog-${chain.key}.json`)) };
    const no = whyNot({ chain, entry, before, files, nowMs });
    if (no) { said.push(`${chain.key} from home: ${no}`); continue; }
    for (const name of chainFiles(chain.key)) {
      rmSync(join(was, name), { recursive: true, force: true });
      if (existsSync(join(home, name))) cpSync(join(home, name), join(was, name), { recursive: true });
    }
    const now = { id: chain.id, key: chain.key, stores: Object.keys(files.prices.stores).length, at: entry.at, ...(entry.done ? { done: true } : {}) };
    index.chains = before ? index.chains.map(c => c === before ? now : c) : [...index.chains, now];
    said.push(`${chain.key} from home: ${now.stores} branches, read ${now.at}`);
  }
  writeFileSync(join(was, 'index.json'), JSON.stringify(index));
  return said;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const line of takeHome(process.argv[2], process.argv[3])) console.log(line);
}
