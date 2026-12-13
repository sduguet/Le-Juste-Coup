/**
 * Finds the obvious tactics a player missed in one of their games.
 * 1. quick look at every position, 2. keep the moves that threw a clear win away,
 * 3. check deeper that the win was real, short and unique, 4. build a puzzle in the Lichess format
 * (fen before the opponent's move, then the opponent's move and the solution).
 */
import { Chess } from 'chess.js';
import type { Puzzle } from './puzzle-engine';
import { detectMotif } from './motif';
import { MATE, type Engine, type EngineLine } from './uci';

export interface GameCtx {
  /** Chess.com game id. */
  gid: string;
  url: string;
  color: 'w' | 'b';
  opp: string;
  oppRating?: number;
  timeClass?: string;
  /** End of game, unix seconds. */
  date?: number;
  /** UCI and SAN of the move actually played. */
  played: string;
  playedSan: string;
  /** Full move number of the missed move. */
  moveNo: number;
}
export interface GamePuzzle extends Puzzle { ctx: GameCtx }

export const score = (l: EngineLine | undefined) => (l ? l.cp : 0);
const isMate = (cp: number) => Math.abs(cp) >= MATE - 5000;
const mateIn = (cp: number) => Math.round((MATE - Math.abs(cp)) / 100);

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Material balance (pawns) from `color`'s point of view. */
export function material(fen: string, color: 'w' | 'b') {
  let s = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = VALUE[ch.toLowerCase()];
    if (v == null) continue;
    const white = ch === ch.toUpperCase();
    s += (white === (color === 'w') ? 1 : -1) * v;
  }
  return s;
}

/** Thresholds: a clear win (≥ 2 pawns or a mate in ≤ 4) thrown away by the move played. */
export const T = {
  fromPly: 8,
  quick: { depth: 11, movetime: 300 },
  deep: { depth: 16, movetime: 1500, multipv: 2 },
  step: { depth: 14, movetime: 900, multipv: 2 },
  win: 200,
  drop: 200,
  bigWin: 400,
  crushing: 500,
  /** Key move kept alone without material won: only for a lost mate or a huge edge. */
  bigEdge: 800,
  maxMate: 4,
  minGain: 2,
  maxUserMoves: 3,
  perGame: 4,
} as const;

/** Is this move, by these scores (side to move), a missed shot worth a look? */
export function isCandidate(before: number, after: number) {
  if (isMate(before) && before > 0 && mateIn(before) <= T.maxMate) return !(isMate(after) && after > 0) && (mateIn(before) <= 2 || after < 700);
  if (before >= T.win && after <= T.win - 50 && before - after >= T.drop) return true;
  return before >= T.bigWin && before - after >= T.bigWin && after < 300;
}

/** Best line clearly better than the second one? */
export function isUnique(l: EngineLine[]) {
  const [a, b] = l;
  if (!a) return false;
  if (!b) return true; // only legal move
  const s1 = score(a), s2 = score(b);
  if (isMate(s1) && s1 > 0) return mateIn(s1) === 1 || !(isMate(s2) && s2 > 0);
  return s1 - s2 >= 200 && s2 < s1 / 2 + 50;
}

function play(fen: string, uci: string) {
  const c = new Chess(fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return { fen: c.fen(), san: m.san, over: c.isGameOver() };
}

/** Positions over: checkmate for the side to move = −MATE, other ends = 0. */
function terminal(fen: string): number | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return -MATE;
  if (c.isGameOver()) return 0;
  return null;
}

/**
 * Builds the solution from the position after the opponent's move: up to 3 player moves,
 * each one unique, stopping once mate is given or the material gain is banked.
 */
export async function solution(eng: Engine, fen: string, first: EngineLine[]): Promise<{ moves: string[]; mate: number; gain: number } | null> {
  const color = fen.split(' ')[1] as 'w' | 'b';
  const m0 = material(fen, color);
  const s0 = score(first[0]);
  const mate = isMate(s0) && s0 > 0 && mateIn(s0) <= T.maxMate ? mateIn(s0) : 0;
  const wasMate = isMate(s0) && s0 > 0;
  const moves: string[] = [];
  let pos = fen, lines = first, gain = 0;
  /** Stops early: fine when the win is already banked, or after a unique key move toward a mate or a huge edge. */
  const cut = () => {
    const m = moves.length % 2 ? moves : moves.slice(0, -1);
    return m.length && (gain >= T.minGain || wasMate || score(lines[0]) >= T.bigEdge) ? { moves: m, mate: 0, gain } : null;
  };
  for (let i = 0; i < (mate || T.maxUserMoves); i++) {
    if (i > 0) {
      const prev = lines;
      lines = await eng.analyze(pos, T.step);
      if (!isUnique(lines) || (!mate && score(lines[0]) < T.win)) { lines = prev; return cut(); }
    }
    const best = lines[0];
    const a = play(pos, best.move);
    moves.push(best.move);
    if (a.over) return mate ? { moves, mate: moves.length, gain } : null;
    const reply = best.pv[1];
    if (!reply) return mate ? null : cut();
    const b = play(a.fen, reply);
    gain = material(b.fen, color) - m0;
    if (!mate && gain >= T.minGain) {
      // banked once the opponent can't win it back with a recapture right away
      const r = best.pv[2] && best.pv[3] ? material(play(play(b.fen, best.pv[2]).fen, best.pv[3]).fen, color) - m0 : gain;
      if (r >= T.minGain || i === T.maxUserMoves - 1) return { moves, mate, gain: Math.min(gain, r) };
    }
    moves.push(reply);
    pos = b.fen;
  }
  return mate ? null : cut();
}

export interface ScanGame { gid: string; url: string; pgn: string; color: 'w' | 'b'; opp: string; oppRating?: number; timeClass?: string; date?: number }
export interface ScanOpts {
  rating: number;
  /** Called for every find, as soon as it's built. */
  onPuzzle?: (p: GamePuzzle) => void | Promise<void>;
  /** Progress inside the game (0..1). */
  onProgress?: (x: number) => void;
  cancelled?: () => boolean;
}

/** Scans one game. Returns the puzzles found (also streamed through `onPuzzle`). */
export async function scanGame(eng: Engine, g: ScanGame, o: ScanOpts): Promise<GamePuzzle[]> {
  const c = new Chess();
  c.loadPgn(g.pgn);
  const hist = c.history({ verbose: true });
  const fens = [hist[0]?.before ?? c.fen(), ...hist.map((m) => m.after)];
  const n = hist.length;
  const user = (k: number) => fens[k].split(' ')[1] === g.color;
  const found: GamePuzzle[] = [];
  if (n < T.fromPly + 2) return found;

  // 1. quick scores (side to move) of every position we need
  const s: (number | undefined)[] = [];
  const best: (string | undefined)[] = [];
  const need = new Set<number>();
  for (let k = T.fromPly; k < n; k++) if (user(k)) { need.add(k); need.add(k + 1); }
  const order = [...need].sort((a, b) => a - b);
  let done = 0;
  for (const k of order) {
    if (o.cancelled?.()) return found;
    const t = terminal(fens[k]);
    if (t != null) s[k] = t;
    else { const l = await eng.analyze(fens[k], T.quick); s[k] = score(l[0]); best[k] = l[0]?.move; }
    o.onProgress?.(++done / order.length * 0.8);
  }

  // 2–4. candidates, newest-first is not needed: the game order reads better
  const seen = new Set<string>();
  const cands = order.filter((k) => user(k) && s[k] != null && s[k + 1] != null);
  for (let i = 0; i < cands.length; i++) {
    const k = cands[i];
    o.onProgress?.(0.8 + (i / cands.length) * 0.2);
    if (o.cancelled?.() || found.length >= T.perGame) break;
    const played = hist[k].lan;
    const before = s[k]!, after = -s[k + 1]!;
    if (!isCandidate(before, after) || best[k] === played) continue;
    if (new Chess(fens[k]).moves().length < 2) continue;
    const deep = await eng.analyze(fens[k], T.deep);
    const s1 = score(deep[0]);
    if (!deep[0] || deep[0].move === played) continue;
    if (!(s1 >= T.win || (isMate(s1) && s1 > 0 && mateIn(s1) <= T.maxMate))) continue;
    if (!isUnique(deep)) continue;
    // the move played must really spoil it, by the deep look too
    const pl = deep.find((l) => l.move === played);
    if (pl && score(pl) >= s1 - T.drop) continue;
    const sol = await solution(eng, fens[k], deep);
    if (!sol || !sol.moves.length) continue;
    const sig = sol.moves.join(' ');
    if (seen.has(sig) || seen.has(sol.moves[0] + '@' + (k - 2))) continue;
    seen.add(sig); seen.add(sol.moves[0] + '@' + k);
    const mate = sol.mate;
    const p: GamePuzzle = {
      id: `cc-${g.gid}-${k}`,
      fen: fens[k - 1],
      moves: [hist[k - 1].lan, ...sol.moves],
      rating: Math.round(o.rating),
      themes: mate ? ['mate', `mateIn${Math.min(mate, 5)}`, mate === 1 ? 'oneMove' : 'short'] : [s1 >= T.crushing ? 'crushing' : 'advantage', sol.moves.length === 1 ? 'oneMove' : 'short'],
      game: g.url,
      ctx: {
        gid: g.gid, url: g.url, color: g.color, opp: g.opp, oppRating: g.oppRating, timeClass: g.timeClass, date: g.date,
        played, playedSan: hist[k].san, moveNo: Math.floor(k / 2) + 1,
      },
    };
    if (!mate) {
      // name the motif when it's visible: fork, promotion, or a piece simply left hanging
      const m = detectMotif(p);
      const hanging = sol.moves.length === 1 && !!new Chess(fens[k]).move({ from: sol.moves[0].slice(0, 2), to: sol.moves[0].slice(2, 4), promotion: sol.moves[0][4] }).captured;
      const tag = m && m !== 'material' ? m : hanging ? 'hangingPiece' : null;
      if (tag) p.themes.unshift(tag);
    }
    found.push(p);
    await o.onPuzzle?.(p);
  }
  o.onProgress?.(1);
  return found;
}
