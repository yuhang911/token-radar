# Token Radar — verification

Entry: make.fun bounty **token-radar-01** ("Build the best token launch radar").
Model: `radar-2` (`lib/model.ts`). Snapshot: sealed `input/snapshot.json`
(758 protocols, as_of 2026-11-14, floor $50,000,000, watchlist 40).
Built and verified locally on 2026-11-30. Nothing was pushed, submitted,
or logged into; no keypair or wallet was created.

## Build

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

- `token radar: 758 protocols, 40 on the watchlist, 200 rows scored (160 early, 24 live set aside)`
- `out/` contains `board.json`, `data.js`, `dashboard/` (3 files),
  `screenshots/` (3 images), `dossier.json`.
- `out/board.json` (320,829 bytes) and `out/data.js` (305,563 bytes) are
  byte-identical to the independently validated work-data outputs.
- **Determinism:** the build was run twice into `out/` and `out2/`;
  `diff -r out out2` is clean — outputs are byte-identical.

## Dashboard ↔ model reconciliation (radar-2)

The dashboard's detail-view recompute was written against the starter
model and was **wrong** for radar-2: it used the flat fallback multiple
and omitted the chain factor, mismatching **146 of 200 rows**
(e.g. rank #1 recomputed $444,911,768 vs the board's $498,301,180).
Patched `dashboard/app.js` minimally:

- `impliedOf()` now uses the row's own `base_multiple` (its category
  multiple, falling back to `MODEL.base_multiple`) and its
  `chain_multiplier` (falling back to recomputing it from the chain count).
- The detail breakdown shows `Base = TVL × <row multiple> (category
  multiple[, the fallback])` and adds a **Chain multiplier** row with the
  board's value beside it.
- The formula lines now read `… × category_multiple × … × (1 + min(chains − 1, 4) × 0.03)`.
- `dashboard/index.html` methodology/model-strip text updated to match
  (category multiple + chain factor).

Re-checked after the patch: the recompute matches the board's
`implied_value_usd` on **200 / 200 rows** (verified by extracting
`impliedOf` from the patched `app.js` and running it over `data.js`).
`node --check dashboard/app.js` passes. No `http` substring anywhere in
the dashboard source (no `http://`, `https://`, `fetch(`, `XMLHttpRequest`,
`@import`, `require(`). Dashboard source total: **41,591 bytes**
(index.html 8,591 + app.css 11,847 + app.js 21,153) — under the 60 KB cap,
so the dossier's text shows the source whole (41,860 bytes of the 65,536 cap).

## Gate rows (7/7 pass)

Verified with `node verify-gates.mjs out <snapshot> .` against the built
`out/` (script kept in the repo root; it re-implements each gate row from
RULES.txt / reference/gate.json and rebuilds the dossier with the vendored
`buildDossier` for a byte comparison):

| Row | Result | Evidence |
|---|---|---|
| dashboard_files | PASS | 3 files, 41,591 bytes, index.html + .css + .js, ≤400 files / ≤4 MiB, no http(s):// in attributes/imports/CSS |
| board_file | PASS | 200 rows, 320,829 bytes, every slug a snapshot protocol, non-empty names, positive whole ranks and implied values, 200 distinct implied values |
| sorted_by_value | PASS | ranks exactly 1..200 each once, implied non-increasing by rank |
| coverage | PASS | 40/40 watchlist slugs present |
| farm_steps | PASS | 6 steps/row, 130–277 chars each (gate: 3–12 steps, 20–600 chars), 0 violations |
| screenshots | PASS | 3 images: 1-board.png 155,165 B, 2-detail.png 278,230 B, 3-filtered.png 144,274 B; all PNG 1440×900, ≤512 KiB, long side ≤1440, short side ≥800 |
| dossier_matches | PASS | `dossier.json` byte-equals `buildDossier(out, …)` output; 813,720 bytes (cap 1.5 MiB) |

## Screenshots

Captured at 1440×900 from the **built** dashboard (`out/dashboard/`) with
Playwright + Chromium headless shell 159.0.8154.6 (installed via npm into
`~/workspace/token-radar/shots/`; the machine's own browser binary,
`/opt/meta-chromium/chrome`, is a Muse Browser build that refuses headless
startup — "Hatch WebGL domain policy is required" — and no other
chromium/firefox was on PATH). Capture script: `~/workspace/token-radar/shots/capture.mjs`.

- `1-board.png` — default board, scrolled so the filter bar and ranks 1–10
  are in frame; "200 of 200 rows"; rank #1 Steakhouse Financial $498.3M
  with a full-width implied-value bar.
- `2-detail.png` — `#p=steakhouse-financial`, drawer scrolled 30px: name,
  full breakdown (TVL $2.75B, base $563.5M, growth 0.9890, maturity 0.7984,
  chain 1.1200, implied $498.3M, "the same number the board carries"),
  facts grid, "Farm plan — 6 steps" heading.
- `3-filtered.png` — `#category=Lending`: dropdown shows Lending,
  "13 of 200 rows", first row Curvance $12.8M (highest-implied Lending).

After capturing, `main.ts` was re-run so `out/screenshots/` and
`dossier.json` include the new images, and the gates were re-verified
(7/7 pass, see above).

## Kit CLI checks (read-only)

- `node cli/makefun.mjs check --kit . --repo <repo> --worktree`:
  **4 passed** (`competition_open`, `snapshot`, `license_osi`,
  `entrypoint`), **1 failed** (`transcripts_present` — no bundle uploaded
  yet, expected), 15 skipped, 5 checked at submission (`repo_public`,
  `repo_owner`, `repo_created_after_open`, `commit_in_repo`,
  `duplicate_snapshot` — all need the GitHub repo + push + bundle).
- `grade-local --help` exists (`makefun grade-local --kit <dir> --bot <path>
  [--driver docker|process] [--commit <sha>]`); it grades a bot, not a
  repo — not run (no bot path applies here).
- `bundle --dry-run --repo <repo>`: **5 Muse app sessions discovered**
  (nothing written):
  - `1d3291cd-…` (parent orchestrator, 16 turns, 62 lines kept)
  - `6a3a3b75-…` (this assembly/verification subagent, 39 turns, 144 lines)
  - `9879f4a1-…` (dashboard work session, 19 turns — wrote
    `work-dashboard/` files this build read)
  - `cf9c1f40-…` (3 turns, 9 lines kept — parent of a subagent)
  - `ecae2e0b-…` (model work session, 15 turns — wrote `work-data/` files
    this build read)
  - Instruction files found: `~/AGENTS.md` and
    `~/workspace/system/system_prompt.md` (system prompt: uploaded).
  - **Gaps bundle reports:** MCP servers not declared (`--mcp none` or a
    list needed); agent facts missing provider + effort; **0 usage rows
    attached** — the Muse app's usage rows must be pulled from `muse.db`
    with `--muse-usage` (the top-level agent attaches its own rows and each
    subagent's once their runs complete); repo was dirty at dry-run time
    (fixed by the commit below).
  - Conclusion: transcripts **are** bundleable on this machine; no
    re-run in a recorded harness is needed. The bundle itself must be made
    by the top-level agent after all subagents finish.
- `init --help`: `init` is **only for source-bundle entries** (no GitHub
  account). It writes `.makefun/freshness.json` as the root commit, needs
  a keypair/wallet, and contacts drand relays. **Not required for a
  GitHub-repo entry** — the GitHub path instead needs `.makefun/owner.json`
  (`{"wallet": "<address>"}`) at the submitted commit unless the repo's
  GitHub owner is the linked login. `init` was **not** run.

## Repo

Local git repo, one initial commit on `main` (nothing pushed):

```
main.ts                  entrypoint (starter, unchanged)
lib/model.ts             radar-2 model (replaces starter model)
vendor/makefun-board.ts  kit vendored library, byte-for-byte
                         (sha256 9ca51b6e… matches kit.json)
dashboard/               index.html, app.css, app.js (radar-2 patched)
screenshots/              1-board.png, 2-detail.png, 3-filtered.png
LICENSE                  MIT (sha256 c31b3812… matches kit.json)
README.md                make.fun badges + competition link
.gitignore               out/, out2/, node_modules/
verify-gates.mjs         7-gate verification script (dev tool)
VERIFICATION.md          this file
```

`out/` and `out2/` are build outputs (gitignored), reproducible with the
command at the top of this file.

## What remains for the user (before the Dec 14, 2026, 18:00 CST deadline)

1. **README badge owner:** replace `YOUR_GITHUB_USERNAME` in the three
   badge URLs in `README.md` with the real GitHub username (marked at the
   top of the README). Do this before submitting — the `repo_readme`
   check refuses template placeholders in badge URLs.
2. **Create the public GitHub repo** (after Nov 14 — already satisfied by
   creating it now) named `token-radar`, push this commit.
3. **Repo About:** set website `https://make.fun/c/token-radar-01` and
   topic `makefun` before submitting.
4. **Claim file:** if the GitHub owner is not the GitHub login linked to
   the make.fun account, commit `.makefun/owner.json` with
   `{"wallet": "<base58 address>"}` (a wallet on the account).
5. **make.fun account + Solana wallet:** sign in (`login`/`register` with
   a keypair `wallet.json`); the wallet signs the entry and receives any
   prize. No keypair was created here.
6. **Transcripts:** from the top-level agent, once all subagents are done:
   pull usage rows from `muse.db` (`--muse-usage`), then
   `node cli/makefun.mjs bundle --repo <repo> --system-prompt <file>
   --effort <level> --out transcripts.tar.gz --mcp none`
   (or list the MCP servers used), plus `--redact` for any personal
   details. Then re-run `check` with `--transcripts transcripts.tar.gz`.
7. **Submit:**
   `node cli/makefun.mjs submit --competition token-radar-01 --repo-url
   https://github.com/<owner>/token-radar --commit <sha>
   --title "<name>" --bundle transcripts.tar.gz --keypair wallet.json`
   (do **not** run `init` — that is for source-bundle entries only).
8. Optional: `grade-local` is server-side grading only; there is no local
   grade — the server grades after submission.
