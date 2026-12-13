/**
 * Reliable strengths and weaknesses (conclave idea 9).
 * Per motif: performance = observed result − expected result (from the rating gap), with a 30-day
 * half-life so old games fade, hinted attempts left out. "Mastered" comes from the last 20 attempts
 * played at the player's level (±200), not from a raw count of solved puzzles.
 */
import { getCategory } from './categories';

export interface TagPerf {
  /** decayed weight (≈ number of recent attempts) */ w: number;
  /** decayed sum of (observed − expected) */ d: number;
  /** attempts ever counted */ n: number;
  /** last update (s since epoch) */ at: number;
  /** last attempts at the player's level: [time (s), result] */ r: [number, number][];
}

export const HALF_LIFE_DAYS = 30;
export const MASTERY_WINDOW = 20;
export const MASTERY_RATE = 0.7;
export const LEVEL_BAND = 200;
/** Below this decayed weight, a motif is still "being evaluated". */
export const MIN_WEIGHT = 8;
/** A motif needs this many attempts before it is judged (shown as a 0/20 progress bar). */
export const EVAL_ATTEMPTS = 20;

/** Expected score of a player against a puzzle (Elo logistic). */
export const expectedScore = (player: number, puzzle: number) => 1 / (1 + 10 ** ((puzzle - player) / 400));

export function decay(p: TagPerf, nowS: number): TagPerf {
  const f = 0.5 ** (Math.max(0, nowS - p.at) / (HALF_LIFE_DAYS * 86400));
  return { ...p, w: p.w * f, d: p.d * f, at: nowS };
}

export function updatePerf(p: TagPerf | undefined, o: number, e: number, nowS: number, atLevel: boolean): TagPerf {
  const base = decay(p ?? { w: 0, d: 0, n: 0, at: nowS, r: [] }, nowS);
  const r = atLevel ? [...base.r, [nowS, o] as [number, number]].slice(-MASTERY_WINDOW) : base.r;
  return { w: base.w + 1, d: base.d + (o - e), n: base.n + 1, at: nowS, r };
}

/** Score of a motif: mean (observed − expected), between −1 and 1, as of now. */
export function perfScore(p: TagPerf | undefined): number | null {
  if (!p) return null;
  const q = decay(p, Date.now() / 1000);
  return q.w > 0 ? q.d / q.w : null;
}

export const reliable = (p: TagPerf | undefined) => !!p && p.n >= EVAL_ATTEMPTS && decay(p, Date.now() / 1000).w >= MIN_WEIGHT;

/** Last attempts at level for a category (its tags merged by time). */
export function levelResults(perf: Record<string, TagPerf>, catId: string): [number, number][] {
  const c = getCategory(catId);
  const tags = c ? c.tags : [catId];
  // one attempt carries several tags of the same category: count it once (same timestamp)
  const byTs = new Map<number, number>();
  for (const t of tags) for (const [ts, o] of perf[t]?.r ?? []) byTs.set(ts, o);
  return [...byTs].sort((a, b) => a[0] - b[0]).slice(-MASTERY_WINDOW);
}

export function mastery(perf: Record<string, TagPerf>, catId: string): { n: number; rate: number | null; mastered: boolean } {
  const r = levelResults(perf, catId);
  const rate = r.length ? r.reduce((s, x) => s + x[1], 0) / r.length : null;
  return { n: r.length, rate, mastered: r.length >= MASTERY_WINDOW && (rate ?? 0) >= MASTERY_RATE };
}

/** Motifs sorted from weakest to strongest (only reliable ones). */
export function weakest(perf: Record<string, TagPerf>, tags: string[]): string[] {
  return tags
    .filter((t) => reliable(perf[t]))
    .map((t) => [t, perfScore(perf[t]) ?? 0] as const)
    .sort((a, b) => a[1] - b[1])
    .map(([t]) => t);
}

/** Readable performance: "+12 %" means 12 points above what the rating predicts. */
export const perfLabel = (s: number) => `${s >= 0 ? '+' : '−'}${Math.round(Math.abs(s) * 100)} %`;
