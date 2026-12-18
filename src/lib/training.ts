/**
 * Where the Trainer's puzzles come from: one theme (normal or "Apprendre"), the demons (with their twins),
 * an opening family, or the daily session that chains warm-up, my lines, a new line, opening puzzles and weakness mix.
 */
import type { Puzzle } from './puzzle-engine';
import { CATEGORIES, categoryOfMotif, getCategory, mainTheme, MOTIF_PRIORITY } from './categories';
import { loadOpeningPuzzles, loadTheme, pickFromPool, pickStreakPuzzle, pickThemePuzzle } from './puzzles';
import { dayKey, dueReviews, stats, type PlayMode } from './store';
import { isDue, twinDue } from './srs';
import { isRecentlySeen } from './seen';
import { playedBefore, type JournalMode } from './journal';
import { reliable, weakest } from './perf';
import { knownLines, loadOpeningIndex, openingsQueue } from './lines';
import { loadBank, remaining } from './games';
import { BLOCKS, hasRepertoire, loadSession, saveSession, sessionPlan, type SessionState, type SessionStep } from './session';

export type TrainerSource =
  | { kind: 'theme'; cat: string; learn?: boolean }
  | { kind: 'review' }
  | { kind: 'opening'; family: string; color?: 'w' | 'b' }
  | { kind: 'session' }
  | { kind: 'games' };

export type Role = 'new' | 'demon' | 'twin' | 'relearn' | 'warmup';
import type { SessionBlock } from './session';
export type { SessionBlock };

export interface Item {
  puzzle: Puzzle;
  role: Role;
  /** Demon card reviewed by this attempt (the demon itself or its twin). */
  reviewOf?: string;
  /** The rating moves on this attempt (rated mode, puzzle never played before). */
  rated: boolean;
  /** Motif hidden until the end (like in a game). */
  hide: boolean;
  mode: PlayMode;
  jmode: JournalMode;
  category?: string;
  block?: SessionBlock;
  /** Times this puzzle already came back in the session after a failure. */
  tries?: number;
}

/** An interstitial step of the session (recall of my lines and the new line happen on their own screens). */
export interface Interstitial { interstitial: SessionStep }
export type Next = Item | Interstitial | null;

export { categoryOfMotif };

/** Learn mode (conclave idea 7): well below the level, so the motif can settle in. */
export const LEARN_OFFSET = 300;

const rated = (p: Puzzle) => !playedBefore(p.id);

const isNetworkError = (e: unknown) => (typeof navigator !== 'undefined' && navigator.onLine === false) || e instanceof TypeError || /manifest|\.json|unavailable|fetch|network|^\d{3}$/i.test(String((e as Error)?.message ?? ''));

/** Twin of a demon: unseen puzzle of the same main motif, within ±100, from the theme file. */
export async function pickTwin(demon: Puzzle, exclude: Set<string>): Promise<Puzzle | null> {
  const motif = mainTheme(demon.themes);
  const cat = categoryOfMotif(motif);
  if (!cat) return null;
  try {
    const pool = await loadTheme(cat);
    const ok = (x: Puzzle) => x.id !== demon.id && !exclude.has(x.id) && !isRecentlySeen(x.id) && !playedBefore(x.id) && mainTheme(x.themes) === motif;
    const near = pool.filter((x) => ok(x) && Math.abs(x.rating - demon.rating) <= 100);
    const list = near.length ? near : pool.filter((x) => ok(x) && Math.abs(x.rating - demon.rating) <= 200);
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  } catch {
    return null;
  }
}

/** Next due demon (or its twin at the J+7 / J+16 reviews). `ahead`: practice waiting demons without moving their schedule. */
export async function nextDemon(exclude: Set<string>, ahead: boolean): Promise<Item | null> {
  const s = stats.value;
  const list = ahead
    ? [...s.missed].sort((a, b) => (s.cards[a.id]?.due ?? '').localeCompare(s.cards[b.id]?.due ?? ''))
    : dueReviews.value;
  const d = list.find((m) => !exclude.has(m.id));
  if (!d) return null;
  exclude.add(d.id);
  const card = s.cards[d.id];
  if (!ahead && twinDue(card)) {
    const twin = await pickTwin(d, exclude);
    if (twin) return { puzzle: twin, role: 'twin', reviewOf: d.id, rated: rated(twin), hide: true, mode: 'review', jmode: 'x' };
  }
  return { puzzle: d, role: 'demon', reviewOf: ahead && !isDue(card, dayKey()) ? undefined : d.id, rated: false, hide: true, mode: 'review', jmode: 'r' };
}

export async function nextTheme(cat: string, learn: boolean, exclude: Set<string>): Promise<Item> {
  const c = getCategory(cat);
  const r = stats.value.glicko.rating;
  const p = await pickThemePuzzle(cat, learn ? Math.max(400, r - LEARN_OFFSET) : r, exclude, learn ? [150, 250, 400, 5000] : undefined);
  return {
    puzzle: p, role: 'new', rated: !learn && rated(p), hide: !!c?.hidden, category: cat,
    mode: learn ? 'learn' : 'theme', jmode: learn ? 'l' : cat === 'calc' ? 'c' : 't',
  };
}

/** Puzzles of an opening; with a color, only those where I play that side (my repertoire's side). */
export async function nextOpening(family: string, exclude: Set<string>, color?: 'w' | 'b'): Promise<Item> {
  const all = await loadOpeningPuzzles(family);
  // the player moves second: the side to move in the puzzle's FEN is the opponent
  const pool = color ? all.filter((x) => (x.fen.split(' ')[1] === 'w' ? 'b' : 'w') === color) : all;
  const r = stats.value.glicko.rating;
  const p = pickFromPool(pool, [200, 350, 600, 5000].map((w) => (x: Puzzle) => Math.abs(x.rating - r) <= w), exclude);
  if (!p) throw new Error('empty opening');
  return { puzzle: p, role: 'new', rated: rated(p), hide: true, mode: 'opening', jmode: 'o' };
}

/**
 * Session: a puzzle from one of the repertoire's openings, on the side I play there.
 * The openings take turns (k-th puzzle of the block); one without puzzles left gives way to the next.
 */
export async function nextRepertoirePuzzle(exclude: Set<string>, k: number): Promise<Item | null> {
  const chosen = stats.value.rep?.chosen ?? [];
  if (!chosen.length) return null;
  const index = await loadOpeningIndex();
  const reps = chosen.map((id) => index.find((o) => o.id === id)).filter((o): o is NonNullable<typeof o> => !!o);
  for (let i = 0; i < reps.length; i++) {
    const o = reps[(k + i) % reps.length];
    try {
      return await nextOpening(o.family, exclude, o.color);
    } catch (e) {
      if (isNetworkError(e) && !/empty opening/.test(String((e as Error)?.message))) throw e;
    }
  }
  return null;
}

/** Next puzzle from the player's own games (not played yet), or null while none is waiting. */
export async function nextGamePuzzle(exclude: Set<string>): Promise<Item | null> {
  const b = await loadBank();
  const p = remaining(b).find((x) => !exclude.has(x.id));
  if (!p) return null;
  return { puzzle: p, role: 'new', rated: false, hide: true, mode: 'games', jmode: 'g' };
}

/** Is the puzzle a single move to find (the opponent's move, then mine)? */
const oneMove = (p: Puzzle) => p.moves.length <= 2 || p.themes.includes('oneMove');

/**
 * Warm-up (conclave idea 18): easy puzzles (about 400 below the rating) to get going.
 * Two in three are mates in 1, the others a short tactic (a piece to take, a fork) in one or two moves.
 */
export async function nextWarmup(exclude: Set<string>, k = 0): Promise<Item> {
  const r = Math.max(400, stats.value.glicko.rating - 400);
  const near = (w: number) => (x: Puzzle) => Math.abs(x.rating - r) <= w;
  const item = (p: Puzzle, cat?: string): Item => ({ puzzle: p, role: 'warmup', rated: false, hide: true, mode: 'warmup', jmode: 'w', category: cat });
  const cat = k % 3 === 2 ? (k % 2 ? 'fork' : 'hangingPiece') : 'mateIn1';
  try {
    const pool = await loadTheme(cat);
    // easy first: at most the target, then a little above, short lines only
    const easy = (w: number) => (x: Puzzle) => x.rating <= r + w / 2 && near(w)(x);
    const short = (x: Puzzle) => cat === 'mateIn1' || x.moves.length <= 4;
    const p = pickFromPool(pool, [150, 300, 600].flatMap((w) => [(x: Puzzle) => short(x) && oneMove(x) && easy(w)(x), (x: Puzzle) => short(x) && easy(w)(x)]).concat([(x) => short(x) && x.rating <= r + 400]), exclude);
    if (p) return item(p, cat);
  } catch (e) {
    if (isNetworkError(e)) throw e;
  }
  // theme file unusable: short puzzles of the streak bands
  for (let i = 0; i < 6; i++) {
    const p = await pickStreakPuzzle(r, null, exclude);
    exclude.add(p.id);
    if (p.moves.length <= 4 || oneMove(p) || p.themes.includes('short')) return item(p);
  }
  return item(await pickStreakPuzzle(r, null, exclude));
}

const MOTIF_CATS = CATEGORIES.filter((c) => !c.hidden && c.family !== 'endgames');

/** Weakest motifs (3 to 5), from reliable per-motif performance; falls back to the lowest success rates. */
export function weakMotifs(): string[] {
  const s = stats.value;
  const tags = MOTIF_PRIORITY.filter((t) => categoryOfMotif(t));
  let w = weakest(s.themePerf ?? {}, tags).slice(0, 5);
  if (w.length < 3) {
    const extra = Object.entries(s.themeStats)
      .filter(([t, v]) => tags.includes(t) && !w.includes(t) && v.n >= 5 && !reliable(s.themePerf?.[t]))
      .sort((a, b) => a[1].ws / a[1].wt - b[1].ws / b[1].wt)
      .map(([t]) => t);
    w = [...w, ...extra].slice(0, 5);
  }
  return w;
}

/**
 * Weakness mix (conclave ideas 16 and 17): ~60 % from the 3–5 weakest motifs, ~40 % other motifs,
 * one in five from "Défense", at ±100 of the rating, motif hidden.
 */
export async function nextMix(exclude: Set<string>, k: number): Promise<Item> {
  const weak = weakMotifs();
  const r = stats.value.glicko.rating;
  let cat: string;
  if (k % 5 === 4) cat = 'defense';
  else if (weak.length >= 1 && Math.random() < 0.6) cat = categoryOfMotif(weak[Math.floor(Math.random() * weak.length)]) ?? 'fork';
  else {
    const others = MOTIF_CATS.filter((c) => !weak.some((t) => c.tags.includes(t)));
    cat = others[Math.floor(Math.random() * others.length)].id;
  }
  const p = await pickThemePuzzle(cat, r, exclude, [100, 200, 350, 5000]);
  return { puzzle: p, role: 'new', rated: rated(p), hide: true, mode: 'session', jmode: 'm', category: cat };
}

/* ---------------- The daily session (conclave idea 1) ---------------- */

export { BLOCKS, loadSession, saveSession, sessionPlan, type SessionState };

/** Recall step: there is at least one learned line to be dropped into. */
async function recallAvailable(): Promise<boolean> {
  if (!hasRepertoire()) return false;
  try { return (await knownLines()).length > 0; } catch (e) { if (isNetworkError(e)) throw e; return false; }
}
/** New-line step: a line (or an extension) is waiting and today's limit of new lines is not reached. */
async function learnAvailable(): Promise<boolean> {
  if (!hasRepertoire()) return false;
  try { return (await openingsQueue({ maxReview: 0, maxNew: 1 })).length > 0; } catch (e) { if (isNetworkError(e)) throw e; return false; }
}

/** Next step of the session (mutates and saves the state). */
export async function nextInSession(st: SessionState, exclude: Set<string>): Promise<Next> {
  const back = st.requeue.find((r) => r.at <= st.seq);
  if (back) {
    st.requeue = st.requeue.filter((r) => r !== back);
    saveSession(st);
    return { puzzle: back.puzzle, role: 'relearn', rated: false, hide: false, mode: 'session', jmode: 'm', block: back.block, tries: back.tries };
  }
  const rep = hasRepertoire();
  // without a repertoire its blocks are passed over without being closed: picked later today, they still come
  let i = st.block, passed = false;
  while (i < BLOCKS.length) {
    const b = BLOCKS[i];
    if (b.repertoire && !rep) { i++; passed = true; continue; }
    const done = st.done[b.id] ?? 0;
    let item: Next = null;
    if (done < b.target) {
      try {
        if (b.id === 'warmup') item = await nextWarmup(exclude, done);
        else if (b.id === 'recall') item = !st.steps.recall && (await recallAvailable()) ? { interstitial: 'recall' } : null;
        else if (b.id === 'learn') item = !st.steps.learn && (await learnAvailable()) ? { interstitial: 'learn' } : null;
        else if (b.id === 'openPuzzles') item = await nextRepertoirePuzzle(exclude, done);
        else item = await nextMix(exclude, done);
      } catch (e) {
        // offline or a file that cannot load: report it instead of silently skipping the block
        if (isNetworkError(e)) throw e;
        item = null;
      }
    }
    if (item) {
      if ('puzzle' in item) item.block = b.id;
      return item;
    }
    // a step with nothing to do today counts as done (the home screen ticks it)
    if (b.step) st.steps = { ...st.steps, [b.id]: true };
    i++;
    if (!passed) st.block = i;
    saveSession(st);
  }
  // blocks done: finish the puzzles failed at the very end
  const rest = st.requeue[0];
  if (rest) {
    st.requeue = st.requeue.slice(1);
    saveSession(st);
    return { puzzle: rest.puzzle, role: 'relearn', rated: false, hide: false, mode: 'session', jmode: 'm', block: rest.block, tries: rest.tries };
  }
  return null;
}

/** After an attempt in the session: count it, requeue a failure 5–8 puzzles later (twice at most). */
export function sessionResult(st: SessionState, item: Item, solved: boolean) {
  st.seq++;
  st.total++;
  if (solved) st.solved++;
  if (item.role !== 'relearn' && item.block) st.done[item.block] = (st.done[item.block] ?? 0) + 1;
  if (!solved) {
    const prev = item.tries ?? 0;
    if (prev < 2) st.requeue.push({ puzzle: item.puzzle, at: st.seq + 5 + Math.floor(Math.random() * 4), tries: prev + 1, block: item.block ?? 'mix' });
  }
  saveSession(st);
}

