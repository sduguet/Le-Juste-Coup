/**
 * Attempt journal (conclave idea 2): a compact log of every finished puzzle, kept in IndexedDB.
 * Measures automatism (time to the first move, total time), keeps the wrong move, and feeds the
 * per-theme medians ("right but slow"), the slow-success rule of the review ladder and the 30-day trends.
 */
import { get, set } from 'idb-keyval';
import { signal } from '@preact/signals';

export type JournalMode = 's' | 't' | 'r' | 'l' | 'w' | 'm' | 'o' | 'c' | 'x' | 'g';
/** s streak · t theme · r demon · l learn · w warm-up · m weakness mix · o opening puzzles · c calculation · x twin */

export interface Entry {
  /** puzzle id */ i: string;
  /** finished at (s since epoch) */ a: number;
  /** mode */ m: JournalMode;
  /** puzzle rating */ r: number;
  /** player's rating at the time */ p: number;
  /** main motif tag */ k: string;
  /** result: 1 solved first try, 0.5 solved with the routine hint, 0 failed */ o: 0 | 0.5 | 1;
  /** expected score (rating model) */ e: number;
  /** time to the first move (ms) */ f: number;
  /** total time (ms) */ t: number;
  /** first wrong move (uci) */ w?: string;
  /** hint level used (0 none, 1 routine, 2 square, 3 solution) */ h: number;
  /** rating counted (first time seen, rated mode) */ q?: 1;
}

const KEY = 'journal:v1';
const MAX = 4000;

let entries: Entry[] = [];
/** Ids of every puzzle in the journal (fast "already played" check). */
let played = new Set<string>();
const reindex = () => { played = new Set(entries.map((e) => e.i)); };
/** Bumps on every change, so computed views can re-run. */
export const journalRev = signal(0);

const ready = (typeof indexedDB === 'undefined' ? Promise.resolve(undefined) : get<Entry[]>(KEY))
  .then((v) => { if (Array.isArray(v)) entries = [...v, ...entries].slice(-MAX); reindex(); })
  .catch(() => {})
  .finally(() => { journalRev.value++; });
export const journalReady = () => ready;

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 800);
}
function flush() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  void set(KEY, entries).catch(() => {});
}
// closing the tab right after a puzzle must not lose it (it would be rated again)
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { if (saveTimer !== undefined) flush(); });
  document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer !== undefined) flush(); });
}

export function logAttempt(e: Entry) {
  entries.push(e);
  played.add(e.i);
  if (entries.length > MAX) { entries = entries.slice(-MAX); reindex(); }
  journalRev.value++;
  save();
}

export const allEntries = (): readonly Entry[] => entries;

/** True when the puzzle was already played (any mode) before now. */
export const playedBefore = (id: string) => played.has(id);

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const DAY_S = 86400;

/** Median total time (ms) of first-try successes, for one motif (or all when omitted), over the last `days`. */
export function medianTime(motif?: string, days = 120, modes?: JournalMode[]): number | null {
  const from = Date.now() / 1000 - days * DAY_S;
  return median(entries.filter((e) => e.o === 1 && e.a >= from && (!motif || e.k === motif) && (!modes || modes.includes(e.m))).map((e) => e.t));
}

/**
 * A success counts as slow (the review repeats its rung) when it took more than twice the player's usual
 * time on that motif, and at least 45 s. Without enough history: over 90 s.
 */
export function isSlow(ms: number, motif: string): boolean {
  const own = entries.filter((e) => e.o === 1 && e.k === motif).length >= 5 ? medianTime(motif) : null;
  const ref = own ?? medianTime();
  if (ref === null || entries.length < 10) return ms > 90_000;
  return ms > Math.max(45_000, ref * 2);
}

/** Performance (observed − expected) of a motif over a period, from the journal (hinted attempts excluded). */
export function perfBetween(motif: string, fromS: number, toS: number): { d: number; n: number } {
  let d = 0, n = 0;
  for (const e of entries) {
    if (e.k !== motif || e.a < fromS || e.a >= toS || e.h >= 2) continue;
    d += e.o - e.e; n++;
  }
  return { d, n };
}

/** Trend of a motif: performance over the last 30 days minus the 60 days before (null if too few attempts). */
export function trend30(motif: string): number | null {
  const now = Date.now() / 1000;
  const recent = perfBetween(motif, now - 30 * DAY_S, now + 1);
  const before = perfBetween(motif, now - 90 * DAY_S, now - 30 * DAY_S);
  if (recent.n < 5 || before.n < 5) return null;
  return recent.d / recent.n - before.d / before.n;
}

/** For tests. */
export function _resetJournal(list: Entry[] = []) { entries = list; reindex(); journalRev.value++; }
