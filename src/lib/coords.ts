/**
 * Coordinates training (conclave « Coordonnées »): pure helpers, no DOM, no store.
 * Squares are named like "e4"; a side is the orientation the board is seen from.
 */
import { cleanLevels } from './notation-levels';
export type Side = 'w' | 'b';
export type SideSetting = Side | 'alt';
/** find: a name is shown, touch the square · name: a square lights up, give its name · line / color: warm-ups */
export type CoordMode = 'find' | 'name' | 'line' | 'color';
/** Coordinates around the board: on the edges, faded, or none. */
export type Aid = 'edges' | 'faded' | 'none';

export const FILES = 'abcdefgh';
export const SQUARES: string[] = [];
for (let r = 1; r <= 8; r++) for (const f of FILES) SQUARES.push(f + r);

/** a1 is dark. */
export const isLight = (sq: string) => (sq.charCodeAt(0) - 97 + +sq[1]) % 2 === 0;
/** The square seen at the same place from the other side (what a player who reads the board upside down touches). */
export const mirror = (sq: string) => FILES[7 - (sq.charCodeAt(0) - 97)] + (9 - +sq[1]);

/** Deterministic PRNG (mulberry32), for the daily challenge: same squares for everyone on a given day. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const daySeed = (day: string) => [...day].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** What is remembered for one square seen from one side. */
export interface SquareStat {
  /** Attempts and successes. */
  n: number;
  ok: number;
  /** Reaction time of successes, exponential average (ms). */
  ms: number;
  /** Last success faster than 1.5 s (ms since epoch), 0 if never. */
  fastAt: number;
}
export const FAST_MS = 1500;
const DAY = 864e5;

/** Updates a square after an answer. */
export function updateSquare(s: SquareStat | undefined, ok: boolean, ms: number, now: number): SquareStat {
  const cur = s ?? { n: 0, ok: 0, ms: 0, fastAt: 0 };
  const t = Math.min(ms, 10000);
  return {
    n: cur.n + 1,
    ok: cur.ok + (ok ? 1 : 0),
    ms: ok ? (cur.ms ? Math.round(cur.ms * 0.7 + t * 0.3) : t) : cur.ms,
    fastAt: ok && t <= FAST_MS ? now : cur.fastAt,
  };
}

/**
 * Weight of a square in the draw: slow squares, missed squares and squares not answered fast for a while come
 * back more often (interleaved practice instead of a fixed review). Unseen squares get a small bonus.
 */
export function weightOf(s: SquareStat | undefined, median: number, now: number): number {
  if (!s || !s.n) return 1.5;
  const slow = s.ms && median ? Math.min(3, Math.max(0.5, s.ms / median)) : 1;
  const miss = (s.n - s.ok) / s.n;
  const stale = s.fastAt ? Math.min(1, (now - s.fastAt) / (7 * DAY)) : 1;
  return slow + miss * 3 + stale;
}

export const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
};

/** Typical reaction time of the player on this side (median of the squares' averages). */
export function sideMedian(stats: Record<string, SquareStat>, side: Side) {
  return median(SQUARES.map((q) => stats[side + q]?.ms ?? 0).filter(Boolean));
}

/**
 * Draws the next square: weighted by `weightOf`, never one of the last 3, restricted to `pool` if given.
 */
export function drawSquare(opts: {
  rand: () => number;
  side: Side;
  stats: Record<string, SquareStat>;
  recent: string[];
  pool?: string[];
  now: number;
  weighted: boolean;
}): string {
  const base = opts.pool?.length ? opts.pool : SQUARES;
  const k = Math.min(3, base.length - 1);
  const avoid = new Set(k > 0 ? opts.recent.slice(-k) : []);
  const cands = base.filter((q) => !avoid.has(q));
  const med = sideMedian(opts.stats, opts.side);
  const w = cands.map((q) => (opts.weighted ? weightOf(opts.stats[opts.side + q], med, opts.now) : 1));
  let x = opts.rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cands.length; i++) { x -= w[i]; if (x < 0) return cands[i]; }
  return cands[cands.length - 1];
}

/** The weakest squares of a side: missed at least once in five, or clearly slower than usual. */
export function weakSquares(stats: Record<string, SquareStat>, side: Side, n = 12): string[] {
  const med = sideMedian(stats, side) || FAST_MS;
  return SQUARES.map((q) => ({ q, s: stats[side + q] }))
    .filter((x): x is { q: string; s: SquareStat } => !!x.s?.n)
    .map(({ q, s }) => ({ q, miss: (s.n - s.ok) / s.n, slow: s.ms / med }))
    .filter((x) => x.miss >= 0.2 || x.slow >= 1.3)
    .sort((a, b) => b.miss * 3 + b.slow - (a.miss * 3 + a.slow))
    .slice(0, n)
    .map((x) => x.q);
}

/** Slowest squares with their time, for the progress page. */
export function slowestSquares(stats: Record<string, SquareStat>, side: Side, n = 5): { q: string; ms: number }[] {
  return SQUARES.map((q) => ({ q, ms: stats[side + q]?.ms ?? 0 }))
    .filter((x) => x.ms > 0)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, n);
}

/** One wrong answer: the square asked and the square touched (or named). */
export interface Miss { want: string; got: string }

/**
 * A recurring confusion in a run, said in words: two files, two ranks, or the board read from the wrong side.
 * Needs the same confusion at least twice.
 */
export function confusion(misses: Miss[]): string | null {
  const count = new Map<string, number>();
  const bump = (k: string) => count.set(k, (count.get(k) ?? 0) + 1);
  for (const { want, got } of misses) {
    if (got === mirror(want)) bump('mirror');
    else if (want[1] === got[1] && want[0] !== got[0]) bump('f:' + [want[0], got[0]].sort().join(''));
    else if (want[0] === got[0] && want[1] !== got[1]) bump('r:' + [want[1], got[1]].sort().join(''));
  }
  const [k, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  if (n < 2) return null;
  if (k === 'mirror') return 'Tu lis souvent le plateau à l’envers : repère d’abord la case a1, toujours sombre et à gauche des Blancs.';
  const [a, b] = k.slice(2);
  return k[0] === 'f' ? `Tu confonds souvent ${a} et ${b}.` : `Tu confonds souvent les rangées ${a} et ${b}.`;
}

/** Four names to choose from: the answer and three plausible neighbours (same file or rank, the mirror). */
export function nameChoices(sq: string, rand: () => number): string[] {
  const f = sq.charCodeAt(0) - 97, r = +sq[1];
  const near = new Set<string>();
  const add = (ff: number, rr: number) => { if (ff >= 0 && ff < 8 && rr >= 1 && rr <= 8) near.add(FILES[ff] + rr); };
  add(f, 9 - r); add(7 - f, r); add(7 - f, 9 - r);
  for (const d of [-2, -1, 1, 2]) { add(f + d, r); add(f, r + d); }
  near.delete(sq);
  const pool = [...near];
  const out = [sq];
  while (out.length < 4 && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** A line to touch in the « Colonne ou rangée » warm-up. */
export interface LineTarget { kind: 'file' | 'rank'; v: string }
export const lineHas = (t: LineTarget, sq: string) => (t.kind === 'file' ? sq[0] === t.v : sq[1] === t.v);
export const lineSquares = (t: LineTarget) => SQUARES.filter((q) => lineHas(t, q));
export const lineLabel = (t: LineTarget) => (t.kind === 'file' ? `Colonne ${t.v}` : `Rangée ${t.v}`);

/** Record key of a set of settings: each combination has its own record. */
export interface RunConfig {
  mode: CoordMode;
  side: SideSetting;
  aid: Aid;
  /** One mistake ends the run. */
  sudden: boolean;
  /** No clock: the run ends after `NO_TIMER_TARGET` squares; the record is the time. */
  noTimer: boolean;
  /** « Nomme la case »: 4 choices or the two-row pad. */
  answer: 'choices' | 'pad';
}
export const RUN_MS = 60_000, WARMUP_MS = 30_000, PENALTY_MS = 3000, NO_TIMER_TARGET = 30;
export const isWarmup = (m: CoordMode) => m === 'line' || m === 'color';
export const runLength = (m: CoordMode) => (isWarmup(m) ? WARMUP_MS : RUN_MS);

export function recordKey(c: RunConfig): string {
  if (c.mode === 'color') return `color${c.noTimer ? '|nt' : ''}`;
  const parts: string[] = [c.mode, c.side];
  // « Nomme la case » never shows coordinates: its records don't depend on that setting
  if (c.mode === 'find') parts.push(c.aid);
  if (c.mode === 'name') parts.push(c.answer);
  if (c.sudden) parts.push('ms');
  if (c.noTimer) parts.push('nt');
  return parts.join('|');
}
/** The daily challenge: the same squares for everyone, fixed settings, one ranked try. */
export const DAILY: RunConfig = { mode: 'find', side: 'w', aid: 'faded', sudden: false, noTimer: false, answer: 'choices' };
export const dailyKey = (day: string) => `daily|${day}`;

export const SIDE_LABEL: Record<SideSetting, string> = { w: 'Blancs', b: 'Noirs', alt: 'Alterné' };
export const AID_LABEL: Record<Aid, string> = { edges: 'Sur les bords', faded: 'Estompées', none: 'Aucune' };
export const MODE_LABEL: Record<CoordMode, string> = { find: 'Trouve la case', name: 'Nomme la case', line: 'Colonne ou rangée', color: 'Clair ou sombre ?' };

/** Best « Chasse aux cases » score (timed runs), optionally for some settings only (e.g. a side). */
export function huntBest(best: Record<string, number>, pred: (key: string) => boolean = () => true): number {
  return Math.max(0, ...Object.entries(best).filter(([k]) => k.startsWith('find|') && !k.endsWith('|nt') && pred(k)).map(([, v]) => v));
}

/** Short description of a record's settings, so a record is never read out of its context. */
export function configLabel(c: RunConfig): string {
  if (c.mode === 'color') return c.noTimer ? 'Sans chrono' : '30 s';
  const bits = [SIDE_LABEL[c.side]];
  if (c.mode === 'find') bits.push(c.aid === 'edges' ? 'coordonnées visibles' : c.aid === 'faded' ? 'coordonnées estompées' : 'sans coordonnées');
  if (c.mode === 'name') bits.push(c.answer === 'pad' ? 'pavé' : '4 choix');
  if (c.sudden) bits.push('mort subite');
  if (c.noTimer) bits.push('sans chrono');
  return bits.join(' · ');
}

/** Time in seconds with a comma (French), e.g. 1,4 s. */
export const secs = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
export const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
};

/** Settings of the coordinates modes, remembered on this device. */
export interface CoordPrefs extends RunConfig {
  /** Left-handed: the top bar and the side panel are mirrored. */
  lefty: boolean;
  /** « Lis le coup »: levels ticked (moves are drawn from all of them), notation language, board coordinates hidden. */
  levels: import('./notation-levels').Level[];
  /** Single level of the older versions: only read to fill `levels`. */
  level?: import('./notation-levels').Level;
  lang: 'fr' | 'en';
  readNoCoords: boolean;
}
const PREFS_KEY = 'ljc:coords';
export const DEFAULT_PREFS: CoordPrefs = { mode: 'find', side: 'w', aid: 'edges', sudden: false, noTimer: false, answer: 'choices', lefty: false, levels: ['pawns'], lang: 'fr', readNoCoords: false };
export function loadPrefs(): CoordPrefs {
  let saved: Partial<CoordPrefs> = {};
  try { saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') ?? {}; } catch { /* */ }
  const p: CoordPrefs = { ...DEFAULT_PREFS, ...saved };
  // older saves had a single `level`: it becomes the only ticked level
  p.levels = cleanLevels(Array.isArray(saved.levels) ? saved.levels : saved.level ? [saved.level] : DEFAULT_PREFS.levels, saved.level ?? 'pawns');
  delete p.level;
  return p;
}
export function savePrefs(p: Partial<CoordPrefs>) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...loadPrefs(), ...p })); } catch { /* private mode */ }
}
