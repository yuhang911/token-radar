// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board. Say a protocol "records no token", never that it has none: DefiLlama's record is
// not proof.
//
// Implied value follows only from the snapshot's own figures, and the base multiple is derived from
// the snapshot itself instead of being one flat house number:
//
//   comps        = live-token protocols (mcap_usd > 0, tvl_usd > 0, category != CEX) whose
//                  mcap/TVL ratio lies in (0, 5]: ratios above 5x are outliers, not comps
//   catMultiple  = median mcap/TVL of the comps in the protocol's own category, when that
//                  category has at least MIN_CATEGORY_COMPS comps; otherwise the fallback
//                  (the median over ALL comps). Multiples are clamped to [0.03, 0.80] and
//                  rounded to 4 decimals, so one thin category can never dominate the board.
//   base         = tvl_usd x catMultiple
//   growth       = clamp(change_7d, -60, 120) per cent (null change counts as 0)
//   growthMult   = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity     = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   chainMult    = 1 + min(max(chains - 1, 0), 4) x 0.03   (more chains, modest capped boost)
//   implied      = max(1, round(base x growthMult x maturity x chainMult))
//
// The multiples are computed from the snapshot at run time by categoryMultiples(): the table in MODEL
// below is the same derivation run on this snapshot, kept as the default for a single-protocol call.
// No protocol name is ever special-cased: the same function scores every row. Everything is
// deterministic: no randomness, no network, no current date -- age is computed from as_of only.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  /** Category multiples derived from the snapshot (median mcap/TVL per category); absent means fallback. */
  category_multiples?: Record<string, number>;
  /** Extra chains' boost per chain beyond the first. */
  chain_step?: number;
  /** How many extra chains the chain boost counts, at most. */
  chain_max_extra?: number;
  /** Live comps a category needs before it earns its own multiple instead of the fallback. */
  min_category_comps?: number;
  /** Floor and cap applied to every derived multiple. */
  multiple_floor?: number;
  multiple_cap?: number;
  /** A live mcap/TVL ratio above this is an outlier and is not a comp. */
  comp_ratio_cap?: number;
}

export const MODEL: ModelConstants = {
  // Fallback multiple: the median mcap/TVL over all 112 trimmed live comps in this snapshot (see
  // MODEL.md for the derivation). It is also what a category with too few comps gets.
  base_multiple: 0.2046,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  // Median mcap/TVL per category among the snapshot's live-token protocols (n >= 5 comps each,
  // ratios in (0, 5], CEX excluded). Recomputed from the snapshot at run time by categoryMultiples();
  // these values are that computation's result on this snapshot, kept as the default.
  category_multiples: {
    'Basis Trading': 0.4822,
    Bridge: 0.5567,
    'Canonical Bridge': 0.3667,
    Dexs: 0.3424,
    Lending: 0.1289,
    'Liquid Staking': 0.0406,
    RWA: 0.2748,
    Yield: 0.1914,
  },
  chain_step: 0.03,
  chain_max_extra: 4,
  min_category_comps: 5,
  multiple_floor: 0.03,
  multiple_cap: 0.8,
  comp_ratio_cap: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with its farm plan carried in the data itself. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  base_multiple: number;
  chain_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The model with every optional constant filled in from its default. */
function resolved(model: ModelConstants): Required<ModelConstants> {
  return {
    ...MODEL,
    ...model,
    category_multiples: model.category_multiples ?? MODEL.category_multiples ?? {},
  };
}

/** The median of a sorted-or-unsorted list, or null when it is empty. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The category multiples the snapshot's own live-token protocols imply. */
export interface CategoryMultiples {
  /** The fallback: the median mcap/TVL over every trimmed live comp. */
  fallback: number;
  /** One multiple per category with enough comps; every other category takes the fallback. */
  byCategory: Record<string, number>;
  /** How many live comps each listed category had. */
  counts: Record<string, number>;
}

/**
 * Derive the multiples from the snapshot: for every live-token protocol (it records a market cap,
 * its TVL is positive, its category is not CEX) take mcap/TVL, drop ratios at or below 0 and above
 * the comp cap as outliers, then take the median per category when the category has at least
 * min_category_comps comps. The fallback is the median over all comps. Every multiple is clamped
 * to [multiple_floor, multiple_cap] and rounded to 4 decimals.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): CategoryMultiples {
  const m = resolved(model);
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    if (p.category === null || p.category === 'CEX') continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!(ratio > 0) || ratio > m.comp_ratio_cap) continue;
    all.push(ratio);
    const list = byCategory.get(p.category) ?? [];
    list.push(ratio);
    byCategory.set(p.category, list);
  }
  const clamp = (v: number): number => round4(Math.min(m.multiple_cap, Math.max(m.multiple_floor, v)));
  const global = median(all);
  const fallback = global === null ? m.base_multiple : clamp(global);
  const out: Record<string, number> = {};
  const counts: Record<string, number> = {};
  for (const [cat, ratios] of [...byCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (ratios.length < m.min_category_comps) continue;
    const med = median(ratios);
    if (med === null) continue;
    out[cat] = clamp(med);
    counts[cat] = ratios.length;
  }
  return { fallback, byCategory: out, counts };
}

/** The model with its multiples replaced by the ones this snapshot implies. */
export function effectiveModel(snapshot: Snapshot, model: ModelConstants = MODEL): ModelConstants {
  const derived = categoryMultiples(snapshot, model);
  return { ...model, base_multiple: derived.fallback, category_multiples: derived.byCategory };
}

/** The base multiple one protocol gets: its category's derived multiple, else the fallback. */
export function categoryMultipleFor(p: SnapshotProtocol, model: ModelConstants = MODEL): number {
  const m = resolved(model);
  const raw = p.category !== null ? m.category_multiples[p.category] : undefined;
  const value = raw === undefined ? m.base_multiple : raw;
  return Math.min(m.multiple_cap, Math.max(m.multiple_floor, value));
}

/** The chain-diversity factor: +chain_step per chain beyond the first, capped at chain_max_extra. */
export function chainMultiplier(p: SnapshotProtocol, model: ModelConstants = MODEL): number {
  const m = resolved(model);
  const extra = Math.min(Math.max(p.chains.length - 1, 0), m.chain_max_extra);
  return round4(1 + extra * m.chain_step);
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): { implied: number; growthPct: number; growthMult: number; maturityMult: number; chainMult: number; baseMultiple: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const baseMultiple = categoryMultipleFor(protocol, model);
  const chainMult = chainMultiplier(protocol, model);
  const base = protocol.tvl_usd * baseMultiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * chainMult));
  return { implied, growthPct, growthMult, maturityMult, chainMult, baseMultiple, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const effective = effectiveModel(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { implied, growthPct, growthMult, maturityMult, chainMult, baseMultiple, age } = impliedValue(p, snapshot.as_of, effective);
    return { p, implied, growthPct, growthMult, maturityMult, chainMult, baseMultiple, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.baseMultiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      chain_multiplier: round4(s.chainMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const borrow = Math.max(10, Math.round(capital / 5));
  if (c.includes('lend') || c.includes('collateral') || c.includes('uncollateralized')) return `Supply $${capital} of USDC to ${name} on ${chain}, borrow $${borrow} against it, and repay the borrow within a week.`;
  if (c.includes('cdp')) return `Lock $${capital} of collateral in ${name} on ${chain} and mint $${borrow} of its stable asset against it.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one position on a market that settles within a week.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Deposit $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('basis')) return `Deposit $${capital} of USDC into ${name}'s delta-neutral basis vault on ${chain} and hold the position.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('yield') || c.includes('farm') || c.includes('leveraged')) return `Deposit $${capital} of USDC into ${name}'s main yield vault on ${chain} and let the rewards compound.`;
  if (c.includes('payment') || c.includes('card')) return `Load $${capital} through ${name} and spend a small amount through its payment flow.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s index token on ${chain} and hold it.`;
  if (c.includes('launchpad')) return `Commit $${capital} to one ${name} launch on ${chain} and hold the allocation.`;
  if (c.includes('privacy')) return `Deposit $${capital} through ${name}'s private pool on ${chain} and withdraw to a fresh address.`;
  if (c.includes('governance')) return `Deposit $${capital} into ${name} on ${chain} and vote once on an active proposal.`;
  if (c.includes('locker')) return `Lock $${capital} of the supported token in ${name} on ${chain} for the shortest term it offers.`;
  if (c.includes('chain')) return `Move $${capital} of USDC onto ${chain} through ${name} and use it in one app on that chain.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's repeat action, with its own cadence: how often the wallet must come back. */
function weeklyFor(p: SnapshotProtocol, capital: number, chain: string): FarmStep {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('collateral') || c.includes('uncollateralized') || c.includes('cdp')) {
    return { text: `Once a week, repay a small part of the borrow on ${name} and re-supply the same amount, so the position shows fresh activity.`, cost: 'about $2 of gas a week', time: '10 minutes a week' };
  }
  if (c.includes('dex')) {
    return { text: `Twice a week, swap a small amount in ${name}'s main pool on ${chain} and add the proceeds back as liquidity.`, cost: 'about $3 of gas a week', time: '10 minutes, twice a week' };
  }
  if (c.includes('bridge')) {
    return { text: `Once a week, bridge a small amount through ${name} in the opposite direction, so the route is used more than once.`, cost: 'about $2 of gas a week', time: '10 minutes a week' };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return { text: `Once a week, check the staking rewards on ${name} and restake what has accrued.`, cost: 'about $1 of gas a week', time: '5 minutes a week' };
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return { text: `Twice a week, open and close one small hedged position on ${name} and keep the margin posted.`, cost: 'about $4 of gas a week', time: '15 minutes, twice a week' };
  }
  if (c.includes('prediction')) {
    return { text: `Once a week, settle one market position on ${name} and open a new one on a market that closes soon.`, cost: 'about $2 of gas a week', time: '10 minutes a week' };
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) {
    return { text: `Once a month, top up the ${name} vault with $10 and switch to a new strategy only if the vault publishes one.`, cost: '$10 of capital a month, plus about $2 of gas', time: '10 minutes a month' };
  }
  if (c.includes('stable')) {
    return { text: `Once a week, mint or repay a small amount of the stable asset through ${name} to keep the position active.`, cost: 'about $2 of gas a week', time: '10 minutes a week' };
  }
  if (c.includes('rwa')) {
    return { text: `Once a month, add $10 to the ${name} position on ${chain} and keep holding the yield-bearing asset.`, cost: '$10 of capital a month, plus about $2 of gas', time: '10 minutes a month' };
  }
  if (c.includes('insurance')) {
    return { text: `Once a month, check the cover on ${name} and renew or extend it before it lapses.`, cost: 'about $2 of gas a month', time: '5 minutes a month' };
  }
  if (c.includes('yield') || c.includes('farm') || c.includes('leveraged') || c.includes('basis')) {
    return { text: `Once a week, claim the rewards from ${name} and deposit them back into the same vault.`, cost: 'about $2 of gas a week', time: '10 minutes a week' };
  }
  if (c.includes('payment') || c.includes('card')) {
    return { text: `Once a week, spend a small amount through ${name} so the account shows regular use.`, cost: 'the amount you spend', time: '5 minutes a week' };
  }
  if (c.includes('index')) {
    return { text: `Once a month, add $10 to the ${name} index position on ${chain}.`, cost: '$10 of capital a month, plus about $2 of gas', time: '10 minutes a month' };
  }
  return { text: `Once a week, make one small deposit, swap or vote on ${name} so the wallet stays active.`, cost: 'about $2 of gas a week', time: '10 minutes a week' };
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * Step 5 is the safety step: only links the protocol publishes on its own official channels count,
 * and nobody should ever pay to claim.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const weekly = weeklyFor(p, capital, chain);
  const multiChain: FarmStep =
    p.chains.length > 1
      ? {
          text: `Repeat the main action once on ${p.chains[1]} so the farm covers two chains, then hold both positions for at least ${hold} days.`,
          cost: `no extra capital, split the $${capital} across the two chains`,
          time: `15 minutes once, then ${hold} days`,
        }
      : {
          text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
          cost: `the $${capital} stays in the position`,
          time: `${hold} days`,
        };
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    weekly,
    multiChain,
    {
      text: `Verify every link on ${p.name}'s official website, X account or Discord first: only use links they publish, never links from DMs, search ads or replies, and never pay a fee to claim an airdrop.`,
      cost: 'nothing to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates, the amounts and every transaction hash in a farm log, and set a reminder for day ${hold} to review the points page and unwind the position.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, farm plan included so the page reads it, not re-derives it. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    base_multiple: row.model.base_multiple,
    chain_multiplier: row.model.chain_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const effective = effectiveModel(snapshot, model);
  const board = buildBoard(snapshot, effective);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: effective,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
