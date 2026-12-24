/* Says when a chain stopped arriving, in one issue of this repository.

   A chain that fails for a morning is kept from the day before and nobody
   needs to know. One that has not been read for DAYS is leaving the families
   who picked it without prices, and that went unseen for two months once
   (Carrefour, October 2026). One open issue lists every such chain; it is
   rewritten as they change and closed when all are back. No comments, so a
   chain that stays stuck does not write a mail every day.

     GH_TOKEN=... GITHUB_REPOSITORY=owner/name node scripts/alert.mjs out/index.json */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CHAINS } from '../app/basket.js';

export const DAYS = 2;
const TITLE = 'רשתות שהמחירים שלהן לא מתעדכנים';

/* The chains not read for DAYS: [{ name, at }]; at is null for one that is
   not published at all. An index from before `at` says nothing about it. */
export function stuckChains(index, nowMs) {
  const byKey = new Map(index.chains.map(c => [c.key, c]));
  return CHAINS.filter(c => {
    const e = byKey.get(c.key);
    return !e || (e.at && nowMs - Date.parse(e.at) > DAYS * 864e5);
  }).map(c => ({ key: c.key, name: c.name, at: byKey.get(c.key)?.at || null }));
}

export function issueBody(stuck) {
  return ['המחירים של הרשתות האלה לא נקראו כבר יותר מיומיים:', '',
    ...stuck.map(c => `- ${c.name}: ${c.at ? `נקראו לאחרונה ב־${c.at.slice(0, 10).split('-').reverse().join('.')}` : 'אין מחירים בכלל'}`),
    '', 'האפליקציה לא מציגה מחירים ישנים של רשת, ולכן היא חסרה בהשוואה. הסיבה כתובה בלוג של הריצה האחרונה (Actions).',
    ...(stuck.some(c => c.key === 'carrefour') ? ['קרפור נקראת רק מהמחשב בבית. אם היא כאן, כדאי לבדוק שהוא דלוק ומחובר (home/README.md).'] : []),
    'ההודעה מתעדכנת לבד, ונסגרת כשכל הרשתות חוזרות.'].join('\n');
}

async function main(file) {
  const api = `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/issues`;
  const call = async (url, method = 'GET', body) => {
    const r = await fetch(url, { method, body: body && JSON.stringify(body), headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'basket-prices' } });
    if (!r.ok) throw new Error(`${method} issues: ${r.status}`);
    return r.json();
  };
  const stuck = stuckChains(JSON.parse(readFileSync(file, 'utf8')), Date.now());
  const open = (await call(`${api}?state=open&per_page=100`)).find(i => i.title === TITLE && !i.pull_request);
  console.log(stuck.length ? `stuck: ${stuck.map(c => c.name).join(', ')}` : 'no chain is stuck');
  if (!stuck.length) { if (open) await call(`${api}/${open.number}`, 'PATCH', { state: 'closed' }); return; }
  const body = issueBody(stuck);
  if (!open) await call(api, 'POST', { title: TITLE, body });
  else if (open.body !== body) await call(`${api}/${open.number}`, 'PATCH', { body });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch(e => { console.error(String(e.message || e)); process.exit(1); });
}
