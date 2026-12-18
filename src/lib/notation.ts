/**
 * « Lis le coup » (conclave): a move is written in algebraic notation, the player plays it on a real position.
 * Positions come from short random games (castling, ambiguities) and small promotion setups.
 */
import { Chess, type Move, type Square } from 'chess.js';

import type { Level } from './notation-levels';
import { normalizeUci } from './puzzle-engine';
export type { Level };
export type Lang = 'fr' | 'en';

const FR: Record<string, string> = { N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' };
/** chess.js SAN (English) in French: Nf3 → Cf3, e8=Q → e8=D. */
export const toFrench = (san: string) => san.replace(/^[NBRQK]/, (p) => FR[p]).replace(/=([NBRQ])/, (_, p) => '=' + FR[p]);
export const sanIn = (san: string, lang: Lang) => (lang === 'fr' ? toFrench(san) : san);

const isAmbiguous = (m: Move) => m.piece !== 'p' && /^[NBRQ][a-h1-8]x?[a-h][1-8]/.test(m.san);
const isCastle = (m: Move) => m.san.startsWith('O-O');

/** Does a move teach what the level is about? */
export function fits(m: Move, level: Level): boolean {
  const check = /[+#]/.test(m.san);
  switch (level) {
    case 'pawns': return m.piece === 'p' && !m.captured && !m.promotion && !check;
    case 'pieces': return m.piece !== 'p' && !m.captured && !check && !isCastle(m) && !isAmbiguous(m);
    case 'captures': return (!!m.captured || check) && !m.promotion && !isCastle(m) && !isAmbiguous(m);
    case 'special': return isCastle(m) || !!m.promotion;
    case 'ambiguous': return isAmbiguous(m);
  }
}

/** A position after a short random game (captures preferred a little, to open lines). */
function randomGame(rand: () => number): Chess {
  const c = new Chess();
  const plies = 6 + Math.floor(rand() * 34);
  for (let i = 0; i < plies && !c.isGameOver(); i++) {
    const ms = c.moves({ verbose: true });
    const caps = ms.filter((m) => m.captured);
    const pool = caps.length && rand() < 0.35 ? caps : ms;
    c.move(pool[Math.floor(rand() * pool.length)]);
  }
  return c;
}

/** A small endgame where the side to move can promote (kings, a pawn on the 7th, a few pieces). */
function promotionSetup(rand: () => number): Chess | null {
  const turn: 'w' | 'b' = rand() < 0.5 ? 'w' : 'b';
  const c = new Chess();
  c.clear();
  const free = () => {
    for (let k = 0; k < 50; k++) {
      const sq = ('abcdefgh'[Math.floor(rand() * 8)] + (1 + Math.floor(rand() * 8))) as Square;
      if (!c.get(sq)) return sq;
    }
    return null;
  };
  const seventh = turn === 'w' ? '7' : '2';
  const pawnSq = ('abcdefgh'[Math.floor(rand() * 8)] + seventh) as Square;
  c.put({ type: 'p', color: turn }, pawnSq);
  for (const [type, color] of [['k', 'w'], ['k', 'b'], ['r', turn === 'w' ? 'b' : 'w'], ['n', turn], ['p', turn === 'w' ? 'b' : 'w']] as const) {
    const sq = free();
    if (!sq || ((type === 'p') && /[18]/.test(sq[1]))) return null;
    c.put({ type, color }, sq);
  }
  const fen = c.fen().replace(/ [wb] /, ` ${turn} `).replace(/ \S+ \S+ \d+ \d+$/, ' - - 0 40');
  try {
    // the side that just moved can't be left in check (that also rules out kings side by side)
    const other = fen.split(' ');
    other[1] = turn === 'w' ? 'b' : 'w';
    if (new Chess(other.join(' ')).inCheck()) return null;
    const x = new Chess(fen);
    return x.isGameOver() ? null : x;
  } catch { return null; }
}

export interface ReadTask {
  fen: string;
  /** chess.js move (English SAN, from, to, promotion). */
  move: Move;
}

/**
 * A position and a move of one of the levels, or null after many tries (very unlikely).
 * Several levels ticked: each move is drawn from one of them at random, so they all come up mixed.
 */
export function nextTask(levels: Level | readonly Level[], rand: () => number, avoid?: string): ReadTask | null {
  const list = typeof levels === 'string' ? [levels] : levels.length ? levels : (['pawns'] as const);
  const level = list[Math.floor(rand() * list.length)];
  for (let i = 0; i < 80; i++) {
    const c = level === 'special' && rand() < 0.5 ? promotionSetup(rand) : randomGame(rand);
    if (!c || c.isGameOver()) continue;
    const ms = c.moves({ verbose: true }).filter((m) => fits(m, level) && m.san !== avoid);
    if (!ms.length) continue;
    // castling when available; a promotion is mostly to a queen (under-promotions keep their notation lesson)
    const castles = ms.filter(isCastle);
    const queens = ms.filter((m) => m.promotion === 'q');
    const pool = castles.length && rand() < 0.6 ? castles : queens.length && rand() < 0.7 ? queens : ms;
    const pick = pool[Math.floor(rand() * pool.length)];
    return { fen: c.fen(), move: pick };
  }
  return null;
}

/** The move the player made, by its SAN (null if illegal). Accepts the « king onto rook » castling input. */
export function playedSan(fen: string, uci: string): string | null {
  const c = new Chess(fen);
  const u = normalizeUci(c, uci);
  try {
    return c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san;
  } catch { return null; }
}
