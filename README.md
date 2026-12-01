# Token Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/yuhang911/token-radar/rank.svg)](https://make.fun/c/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/yuhang911/token-radar/reward.svg)](https://make.fun/c/token-radar-01)

An entry for [make.fun's **Build the best token launch radar** competition](https://make.fun/c/token-radar-01): a program that reads a sealed snapshot of the DeFi protocol universe and writes a web dashboard ranking the protocols that record no token yet by what their launch would be worth — each with a concrete farm plan.

## What it does

`main.ts` (Node 22, standard library only) reads `input/snapshot.json` — 758 protocols at or above $5M TVL as of 2026-11-14, 40 of them on the watchlist — scores every pre-token protocol with the `radar-2` model in `lib/model.ts`, and writes:

- `board.json` — 200 ranked rows: all 40 watchlist protocols plus the 160 highest-TVL pre-token protocols below the $50M floor
- `data.js` — the same board in the dashboard's compact form, farm plans included
- `dashboard/` — a static page (no network, no framework) with the board, a detail view for every protocol, filters and sorting, and the 24 largest live-token protocols set aside at their market values
- `screenshots/` — the board, a detail view, and a filtered view
- `dossier.json` — the judge's dossier, built by the vendored `vendor/makefun-board.ts`

## The model (radar-2)

For a protocol that records no token (`mcap_usd`, `gecko_id` and `symbol` all null):

```
implied = round( TVL × category_multiple × growth_multiplier × maturity_multiplier × chain_multiplier )
```

- **Category multiple** — the median mcap/TVL of live-token protocols in the protocol's own category (≥ 5 comps), derived from the snapshot itself at run time; categories with too few comps take the fallback, the median over all 112 trimmed comps (0.2046). Multiples are clamped to 0.03–0.80. A Dexs protocol scores at 0.3424× TVL and a Liquid Staking protocol at 0.0406×, because that is what the snapshot's own live markets say those categories are worth — instead of one flat number for both.
- **Growth multiplier** — 1 + (7-day TVL change, clamped to −60%…+120%) / 100 × 0.5.
- **Maturity multiplier** — 0.6 + min(age in days, 1095) / 1095 × 0.4; unknown age counts as 365 days.
- **Chain multiplier** — 1 + 0.03 per chain beyond the first, counting at most 4 extra chains.

Top of the board: Steakhouse Financial ($498.3M implied), Gauntlet ($296.8M), Veda ($285.3M). Implied values run $262,780 – $498,301,180, all 200 distinct. Every row carries a 6-step farm plan derived from its own category, chains, TVL and age, each step with a cost and a time. See `lib/model.ts` for the full derivation.

Implied value is this entry's own model claim, not a price, a valuation, or a promise of a token or an airdrop. "Records no token" means the snapshot entry lists no market cap, no CoinGecko id and no symbol — it is not proof that no token exists.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

The build is deterministic: two runs into different directories write byte-identical outputs. Node 22.18 or later; nothing is installed.

## Layout

```
main.ts                  entrypoint: snapshot in, board + dashboard + dossier out
lib/model.ts             the radar-2 model (scoring, farm plans, data.js writer)
vendor/makefun-board.ts  make.fun's dossier library, byte for byte from the kit
dashboard/               index.html, app.css, app.js (static, no network)
screenshots/              1-board.png, 2-detail.png, 3-filtered.png (1440×900)
LICENSE                  MIT
```

## License

MIT — see [LICENSE](LICENSE).
