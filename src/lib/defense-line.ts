import { Chess } from 'chess.js';

/**
 * What a line wins, shared by the build script (scripts/build-defense.ts) and the app (refutation of a move
 * that is not in the file, computed by the engine in the browser).
 *   "M3" mate in 3 moves of the winning side, "Q" the queen, "R" a rook, "B" a bishop or knight,
 *   "P" pawns, "L" a lost position without immediate material.
 */
export type LineCode = string;

// no import of puzzle-engine: the build script runs this file in Node, where imports need their extension
const move = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function material(c: Chess, color: 'w' | 'b') {
  let n = 0;
  for (const row of c.board()) for (const sq of row) if (sq) n += (sq.color === color ? 1 : -1) * VALUE[sq.type];
  return n;
}

/**
 * Plays `line` from `fen` (first move by the side that wins), keeps it short (≤ 5 plies, ending on a move of
 * the winning side, mates in full up to 9 plies), and names what it wins. Null if the line doesn't replay.
 */
export function verdict(fen: string, line: string[], mate?: number): { line: string[]; code: LineCode } | null {
  const c = new Chess(fen);
  const winner = c.turn();
  const m0 = material(c, winner);
  const played: string[] = [];
  let best = 0, bestAt = 0;
  for (const uci of line.slice(0, 9)) {
    try { c.move(move(uci)); } catch { return null; }
    played.push(uci);
    if (played.length % 2 === 1) {
      const gain = material(c, winner) - m0;
      // the first point where the winner's gain is at its height (after their own move, so recaptures are counted)
      if (gain > best) { best = gain; bestAt = played.length; }
    }
  }
  if (mate && mate > 0) return { line: played.slice(0, Math.min(played.length, 2 * mate - 1)), code: `M${mate}` };
  // recapture: measure the gain after the loser's answer when the line continues
  const settle = (n: number) => {
    const x = new Chess(fen);
    for (const u of played.slice(0, n)) x.move(move(u));
    return material(x, winner) - m0;
  };
  const net = bestAt && bestAt < played.length ? Math.min(best, settle(bestAt + 1)) : best;
  const keep = Math.max(1, Math.min(5, bestAt || 3));
  const code = net >= 8 ? 'Q' : net >= 5 ? 'R' : net >= 3 ? 'B' : net >= 1 ? 'P' : 'L';
  return { line: played.slice(0, keep % 2 ? keep : keep + 1), code };
}

/** French verdict of a code: « mat en 2 », « la dame tombe »… */
export function codeText(code: LineCode): string {
  if (code[0] === 'M') {
    const n = +code.slice(1);
    return n <= 1 ? 'mat immédiat' : `mat en ${n} coups`;
  }
  return ({ Q: 'la dame tombe', R: 'une tour tombe', B: 'une pièce tombe', P: 'un pion tombe et la position s’effondre' } as Record<string, string>)[code]
    ?? 'la position s’effondre';
}

export const isMate = (code: LineCode) => code[0] === 'M';
