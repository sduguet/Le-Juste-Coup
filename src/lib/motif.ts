import { Chess, type Square } from 'chess.js';
import type { Puzzle } from './puzzle-engine';

/**
 * Fallback motif detection. About 18% of Lichess puzzles only carry generic tags
 * ("advantage", "middlegame", "short"…) because Lichess's automatic tagger misses the motif.
 * We replay the solution and look for the most visible motifs ourselves.
 */
const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export function detectMotif(p: Puzzle): string | null {
  let c: Chess;
  try { c = new Chess(p.fen); } catch { return null; }
  const mv = (u: string) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  try { mv(p.moves[0]); } catch { return null; }
  const me = c.turn();
  const them = me === 'w' ? 'b' : 'w';
  let fork = false, promo = false, gain = 0;
  let pending: { from: string; targets: string[] } | null = null;
  for (let i = 1; i < p.moves.length; i++) {
    let m;
    try { m = mv(p.moves[i]); } catch { return null; }
    if (m.captured) gain += (i % 2 ? 1 : -1) * (m.captured === 'k' ? 0 : VAL[m.captured]);
    if (i % 2 === 0) continue; // opponent reply
    if (m.promotion) promo = true;
    // A fork is confirmed when the forking piece then captures one of its targets.
    if (pending && m.from === pending.from && pending.targets.includes(m.to) && m.captured) fork = true;
    pending = null;
    if (c.isCheckmate()) break;
    // Candidate: the moved piece attacks two or more pieces (king included) worth more than itself or undefended.
    const mover = m.promotion ?? m.piece;
    if (mover === 'k') continue;
    const targets: string[] = [];
    for (const row of c.board()) for (const sq of row) {
      if (!sq || sq.color !== them || sq.type === 'p') continue;
      if (!c.attackers(sq.square as Square, me).includes(m.to)) continue;
      const defended = c.attackers(sq.square as Square, them).length > 0;
      if (sq.type === 'k' || VAL[sq.type] > VAL[mover] || !defended) targets.push(sq.square);
    }
    if (targets.length >= 2) {
      if (i === p.moves.length - 1) fork = true; // the puzzle ends on the fork itself
      else pending = { from: m.to, targets };
    }
  }
  if (fork) return 'fork';
  if (promo) return 'promotion';
  if (gain >= 2) return 'material'; // no named motif, but the line wins material
  return null;
}
