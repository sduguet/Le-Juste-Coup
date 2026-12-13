import type { Puzzle } from './puzzle-engine';
import { isRecentlySeen, seenAt } from './seen';
import { getCategory, mainTheme } from './categories';

const BASE = '/puzzles/v2';
type Raw = [string, string, string, number, number[], string?, number[]?];
interface RawFile { t: string[]; p: Raw[] }

export interface Manifest {
  version: number;
  bands: number[];
  chunks: Record<string, number>;
  categories: Record<string, number>;
  /** Opening families with their own puzzle file (o/{family}.json), with counts. */
  openings?: Record<string, number>;
}

let manifestP: Promise<Manifest> | null = null;
export function loadManifest(): Promise<Manifest> {
  if (!manifestP) {
    manifestP = fetch(`${BASE}/manifest.json`).then((r) => {
      if (!r.ok) throw new Error('manifest');
      return r.json();
    });
    manifestP.catch(() => { manifestP = null; });
  }
  return manifestP;
}

const files = new Map<string, Promise<Puzzle[]>>();
function loadFile(path: string): Promise<Puzzle[]> {
  let p = files.get(path);
  if (!p) {
    p = fetch(`${BASE}/${path}`)
      .then((r) => {
        if (!r.ok) throw new Error(path);
        return r.json() as Promise<RawFile>;
      })
      .then(({ t, p: rows }) => rows.map(([id, fen, moves, rating, th, game, op]) => {
        const p: Puzzle = { id, fen, moves: moves.split(' '), rating, themes: th.map((i) => t[i]) };
        if (game) p.game = game;
        if (op?.length) p.openings = op.map((i) => t[i]);
        return p;
      }));
    files.set(path, p);
    p.catch(() => files.delete(path));
  }
  return p;
}

export const BAND_MIN = 400, BAND_MAX = 2800;
export const bandOf = (r: number) => Math.min(BAND_MAX, Math.max(BAND_MIN, Math.floor(r / 100) * 100));

/* ---------- Streak pools: each band is split in small random chunks, loaded on demand ---------- */
const bandState = new Map<number, { order: number[]; loaded: Puzzle[]; next: number }>();

async function bandPool(band: number, wantFresh: number): Promise<Puzzle[]> {
  const b = bandOf(band);
  let st = bandState.get(b);
  if (!st) {
    const m = await loadManifest();
    const n = m.chunks[b] ?? 1;
    const order = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5);
    // the boot script may already have preloaded one chunk of this band
    const pre = (window as any).__ljcPreChunk;
    if (pre && pre.band === b && order.includes(pre.k)) { order.splice(order.indexOf(pre.k), 1); order.unshift(pre.k); }
    st = { order, loaded: [], next: 0 };
    bandState.set(b, st);
  }
  const freshCount = () => st!.loaded.filter((p) => !isRecentlySeen(p.id)).length;
  let failures = 0;
  let lastErr: unknown;
  // try chunks in order; a chunk that fails (e.g. offline and not cached) is moved to the end
  while (st.next < st.order.length && (st.loaded.length === 0 || freshCount() < wantFresh) && failures < st.order.length - st.next) {
    const k = st.order[st.next];
    try {
      const chunk = await loadFile(`s/${b}-${k}.json`);
      if (st.order[st.next] === k) { st.loaded = st.loaded.concat(chunk); st.next++; }
    } catch (e) {
      lastErr = e;
      failures++;
      if (st.order[st.next] === k) { st.order.splice(st.next, 1); st.order.push(k); }
    }
  }
  if (!st.loaded.length) throw lastErr ?? new Error('band unavailable');
  return st.loaded;
}

export const loadTheme = (cat: string) => loadFile(`t/${cat}.json`);
export const loadOpeningPuzzles = (family: string) => loadFile(`o/${encodeURIComponent(family)}.json`);
export const prefetchBand = (rating: number) => { void bandPool(rating, 6).catch(() => {}); };

/** Tries each predicate on unseen puzzles first, then falls back to the least recently seen. */
export function pickFromPool(pool: Puzzle[], preds: ((p: Puzzle) => boolean)[], exclude: Set<string>): Puzzle | null {
  for (const ok of preds) {
    const fresh = pool.filter((p) => !exclude.has(p.id) && !isRecentlySeen(p.id) && ok(p));
    if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
  }
  for (const ok of preds) {
    const rest = pool.filter((p) => !exclude.has(p.id) && ok(p));
    if (!rest.length) continue;
    rest.sort((a, b) => seenAt(a.id) - seenAt(b.id));
    return rest[Math.floor(Math.random() * Math.min(10, rest.length))];
  }
  return null;
}

/** Streak: a puzzle in the target's band, avoiding the previous main theme. Falls back to nearby bands (offline). */
export async function pickStreakPuzzle(target: number, lastMain: string | null, exclude: Set<string>): Promise<Puzzle> {
  let lastErr: unknown;
  for (const off of [0, -100, 100, -200, 200, -300, 300]) {
    const t = target + off;
    if (t < BAND_MIN - 100 || t > BAND_MAX + 99) continue;
    try {
      const pool = await bandPool(t, 4);
      const p = pickFromPool(pool, [
        (x) => mainTheme(x.themes) !== lastMain && Math.abs(x.rating - target) <= 60,
        (x) => mainTheme(x.themes) !== lastMain,
        () => true,
      ], exclude);
      if (p) return p;
    } catch (e) { lastErr = e; }
  }
  throw lastErr ?? new Error('empty band');
}

/** Theme training: puzzle around a rating (±200 by default, widening if needed). */
export async function pickThemePuzzle(cat: string, rating: number, exclude: Set<string>, widths = [200, 350, 600, 5000]): Promise<Puzzle> {
  if (!getCategory(cat)) throw new Error('unknown category');
  const pool = await loadTheme(cat);
  const p = pickFromPool(pool, widths.map((w) => (x: Puzzle) => Math.abs(x.rating - rating) <= w), exclude);
  if (!p) throw new Error('empty theme');
  return p;
}

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
