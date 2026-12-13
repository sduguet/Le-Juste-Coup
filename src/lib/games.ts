/**
 * "Mes parties" mode: the player's last Chess.com games, analysed in the background,
 * become a bank of puzzles (the obvious tactics they missed). The first find is playable
 * right away while the rest of the batch keeps going. Each new batch takes the next 10
 * games not analysed yet (so the 11th to 20th once the 10 latest are done).
 */
import { signal } from '@preact/signals';
import { get, set } from 'idb-keyval';
import type { Puzzle } from './puzzle-engine';
import { settings, stats } from './store';
import { scanGame, type GameCtx, type GamePuzzle, type ScanGame } from './gamescan';
import { startEngine } from './engine';
import type { Engine } from './uci';

export const BATCH = 10;
/** Months of archives looked through, newest first, to find games not analysed yet. */
const MAX_MONTHS = 24;

export interface GameMeta {
  id: string;
  url: string;
  color: 'w' | 'b';
  opp: string;
  oppRating?: number;
  myRating?: number;
  timeClass?: string;
  date?: number;
  result: 'win' | 'loss' | 'draw';
  /** Puzzles found in it (set once analysed). */
  found?: number;
}
interface Queued { meta: GameMeta; pgn: string }

export interface Bank {
  user: string;
  /** Games analysed, newest batch last. */
  games: GameMeta[];
  /** Batch in progress (survives a reload: picked up where it stopped). */
  queue: Queued[];
  puzzles: Puzzle[];
  ctx: Record<string, GameCtx>;
  /** Result per puzzle played: 1 first try, 0.5 with the routine, 0 missed. */
  done: Record<string, 0 | 0.5 | 1>;
}

export interface ScanState {
  running: boolean;
  phase: 'idle' | 'fetch' | 'engine' | 'analyse' | 'done' | 'error';
  /** Game being analysed (1-based) out of the batch. */
  index: number;
  total: number;
  /** Progress inside the current game, 0..1. */
  sub: number;
  current?: GameMeta;
  /** Puzzles found in this batch. */
  found: number;
  error?: string;
  /** No game left to analyse on Chess.com. */
  exhausted?: boolean;
}

const key = (u: string) => `games:v1:${u.toLowerCase()}`;
const empty = (user: string): Bank => ({ user, games: [], queue: [], puzzles: [], ctx: {}, done: {} });

export const bank = signal<Bank | null>(null);
export const scan = signal<ScanState>({ running: false, phase: 'idle', index: 0, total: 0, sub: 0, found: 0 });

const currentUser = () => settings.value.chesscom?.trim() ?? '';

/** Loads the bank of the saved Chess.com player (cached in memory). */
export async function loadBank(): Promise<Bank | null> {
  const u = currentUser();
  if (!u) { bank.value = null; return null; }
  if (bank.value && bank.value.user.toLowerCase() === u.toLowerCase()) return bank.value;
  let b: Bank | undefined;
  try { b = await get<Bank>(key(u)); } catch { /* private mode: memory only */ }
  // the username may have changed while reading
  if (currentUser().toLowerCase() !== u.toLowerCase()) return loadBank();
  bank.value = b && Array.isArray(b.puzzles) ? { ...empty(u), ...b } : empty(u);
  return bank.value;
}

function save(b: Bank) {
  bank.value = b;
  void set(key(b.user), b).catch(() => {});
}

/** Puzzles not played yet. */
export const remaining = (b: Bank | null) => (b ? b.puzzles.filter((p) => b.done[p.id] == null) : []);

export function markDone(id: string, o: 0 | 0.5 | 1) {
  const b = bank.value;
  if (!b || !b.puzzles.some((p) => p.id === id) || b.done[id] != null) return;
  save({ ...b, done: { ...b.done, [id]: o } });
}

export const ctxOf = (id: string): GameCtx | undefined => bank.value?.ctx[id];

// ---------- Chess.com ----------

async function getJson(proxy: string, direct: string): Promise<any> {
  try {
    const r = await fetch(proxy, { headers: { accept: 'application/json' } });
    if (r.headers.get('content-type')?.includes('json')) {
      if (r.status === 404) return null;
      if (r.ok) return r.json();
    }
  } catch { /* fall through */ }
  const r = await fetch(direct);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`chess.com ${r.status}`);
  return r.json();
}

const RESULT: Record<string, GameMeta['result']> = {
  win: 'win', agreed: 'draw', repetition: 'draw', stalemate: 'draw', insufficient: 'draw', '50move': 'draw', timevsinsufficient: 'draw',
};

export function toMeta(g: any, user: string): Queued | null {
  if (!g || g.rules !== 'chess' || typeof g.pgn !== 'string' || !g.pgn.includes('1.')) return null;
  if (g.initial_setup && !/rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w KQkq/.test(g.initial_setup)) return null;
  const me = user.toLowerCase();
  const white = String(g.white?.username ?? '').toLowerCase() === me;
  const black = String(g.black?.username ?? '').toLowerCase() === me;
  if (!white && !black) return null;
  const mine = white ? g.white : g.black, theirs = white ? g.black : g.white;
  const id = String(g.uuid ?? g.url?.split('/').pop() ?? '');
  if (!id) return null;
  return {
    meta: {
      id, url: String(g.url ?? ''), color: white ? 'w' : 'b', opp: String(theirs?.username ?? '?'),
      oppRating: theirs?.rating, myRating: mine?.rating, timeClass: g.time_class, date: g.end_time,
      result: RESULT[mine?.result] ?? 'loss',
    },
    pgn: g.pgn,
  };
}

/** The `n` most recent standard games not in `skip`, newest first. */
export async function nextGames(user: string, skip: Set<string>, n = BATCH): Promise<Queued[]> {
  const u = encodeURIComponent(user.toLowerCase());
  const arch = await getJson(`/api/chesscom?u=${u}&archives=1`, `https://api.chess.com/pub/player/${u}/games/archives`);
  if (!arch) throw new Error('not_found');
  const months: string[] = (arch.archives ?? []).map((x: string) => x.split('/games/')[1]).filter((m: string) => /^\d{4}\/\d{2}$/.test(m ?? '')).reverse();
  const out: Queued[] = [];
  for (const m of months.slice(0, MAX_MONTHS)) {
    const data = await getJson(`/api/chesscom?u=${u}&month=${m}`, `https://api.chess.com/pub/player/${u}/games/${m}`);
    const games = [...(data?.games ?? [])].sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));
    for (const g of games) {
      const q = toMeta(g, user);
      if (!q || skip.has(q.meta.id)) continue;
      out.push(q);
      if (out.length >= n) return out;
    }
  }
  return out;
}

// ---------- background analysis ----------

let engine: Engine | null = null;
let stopFlag = false;

const set$ = (p: Partial<ScanState>) => { scan.value = { ...scan.value, ...p }; };

function frenchError(e: unknown) {
  const m = e instanceof Error ? e.message : '';
  if (m === 'not_found') return `Aucun joueur « ${currentUser()} » sur Chess.com.`;
  if (m === 'unsupported') return 'Ton navigateur ne peut pas faire tourner le moteur d’analyse.';
  if (m === 'timeout' || m === 'engine') return 'Le moteur d’analyse n’a pas pu démarrer. Réessaie une fois connecté.';
  return navigator.onLine === false ? 'Hors ligne : réessaie une fois connecté.' : 'Chess.com ne répond pas, réessaie dans un instant.';
}

/**
 * Analyses the batch in progress, or starts the next one (10 games not analysed yet).
 * Runs once at a time; keeps going while the player solves the first finds.
 */
export async function startScan(): Promise<void> {
  if (scan.value.running) return;
  const b0 = await loadBank();
  if (!b0) return;
  const user = b0.user;
  stopFlag = false;
  set$({ running: true, phase: 'fetch', index: 0, total: b0.queue.length || BATCH, sub: 0, found: 0, error: undefined, exhausted: false, current: undefined });
  const alive = () => !stopFlag && bank.value?.user === user;
  try {
    let b = b0;
    if (!b.queue.length) {
      const skip = new Set(b.games.map((g) => g.id));
      const q = await nextGames(user, skip);
      if (!alive()) return;
      if (!q.length) { set$({ running: false, phase: 'done', total: 0, exhausted: true }); return; }
      b = { ...bank.value!, queue: q };
      save(b);
    }
    const total = b.queue.length;
    set$({ phase: 'engine', total });
    engine ??= await startEngine();
    let found = 0;
    for (let i = 0; i < total && alive(); i++) {
      const job = bank.value!.queue[0];
      if (!job) break;
      set$({ phase: 'analyse', index: i + 1, sub: 0, current: job.meta });
      const g: ScanGame = { gid: job.meta.id, url: job.meta.url, pgn: job.pgn, color: job.meta.color, opp: job.meta.opp, oppRating: job.meta.oppRating, timeClass: job.meta.timeClass, date: job.meta.date };
      let n = 0;
      try {
        await scanGame(engine, g, {
          rating: stats.value.glicko.rating,
          cancelled: () => !alive(),
          onProgress: (x) => set$({ sub: x }),
          onPuzzle: (p: GamePuzzle) => {
            const cur = bank.value;
            if (!cur || cur.user !== user || cur.puzzles.some((x) => x.id === p.id)) return;
            const { ctx, ...puzzle } = p;
            n++; found++;
            save({ ...cur, puzzles: [...cur.puzzles, puzzle], ctx: { ...cur.ctx, [p.id]: ctx } });
            set$({ found });
          },
        });
      } catch { /* an unreadable game is skipped */ }
      if (!alive()) return;
      const cur = bank.value!;
      save({ ...cur, games: [...cur.games, { ...job.meta, found: n }], queue: cur.queue.slice(1) });
    }
    set$({ running: false, phase: 'done', sub: 1, current: undefined });
  } catch (e) {
    if (alive()) set$({ running: false, phase: 'error', error: frenchError(e) });
  } finally {
    if (scan.value.running && !alive()) set$({ running: false, phase: 'idle' });
    engine?.quit(); engine = null;
  }
}

/** Stops the analysis (username changed or removed). The batch resumes later. */
export function stopScan() {
  stopFlag = true;
}

/** Forget this player's bank (fresh start). */
export async function resetBank() {
  stopScan();
  const u = currentUser();
  if (!u) return;
  save(empty(u));
  scan.value = { running: false, phase: 'idle', index: 0, total: 0, sub: 0, found: 0 };
}
