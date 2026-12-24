# homi-prices

The supermarket prices the kiny app compares, from the chains' public price files.

- **main**: what the app reads, one commit with no history, rebuilt up to three times a
  day. A run reads only the chains that were not read in full yet that day.
- **build** (default branch): the code that builds it, `.github/workflows/prices.yml`.

What is published:

| file | what |
|---|---|
| `index.json` | when each chain was last read (`at`); a phone asks for this first |
| `<chain>.json` | every branch, and what it asks for the basket (`app/basket.js`) |
| `catalog-<chain>.json` | every product, at the middle of its branches' prices |
| `stores/<chain>/<id>.json` | where one branch differs, what it sells, the offers it runs |
| `deals-<chain>.json` | the offers many of the chain's branches run, as numbers |
| `codes/<nn>.json` | every barcode ending in those two digits, for a scan |

The shapes are written in `scripts/branches.mjs`. A chain that was not read for two days
opens one issue here, which closes by itself when the chain is back (`scripts/alert.mjs`).

`app/prices.js`, `app/basket.js`, `app/deals.js` and `parser/shopping.js` are copies of
the app's own files. The app's tests fail when they differ, so a change to either goes to
both. Nothing here reads or stores anything of a family.

Tests: `node --test tests/*.test.mjs`

Carrefour answers only from Israel, so a computer at home reads it and pushes it to the `home`
branch; the build takes it from there. Setting it up: `home/README.md`.
