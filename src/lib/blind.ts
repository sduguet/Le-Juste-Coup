/**
 * Blind calculation (conclave idea 19): the board shows the start position plus the player's own moves,
 * while the opponent's replies are only announced. Builds that "imagined" position as a FEN, without
 * legality checks (it is not a real game position).
 */
const FILES = 'abcdefgh';

type Grid = (string | null)[][]; // [rank 0 = 8th][file]

function parse(fen: string): { grid: Grid; turn: string } {
  const [placement, turn] = fen.split(' ');
  const grid: Grid = placement.split('/').map((row) => {
    const out: (string | null)[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) out.push(null);
      else out.push(ch);
    }
    return out;
  });
  return { grid, turn };
}

const at = (sq: string) => ({ f: FILES.indexOf(sq[0]), r: 8 - +sq[1] });

function serialize(grid: Grid, turn: string): string {
  const rows = grid.map((row) => {
    let s = '', n = 0;
    for (const c of row) {
      if (!c) { n++; continue; }
      if (n) { s += n; n = 0; }
      s += c;
    }
    return s + (n ? n : '');
  });
  return `${rows.join('/')} ${turn} - - 0 1`;
}

/** The base position with only these moves (uci) of the side to move applied. */
export function applyOwnMoves(baseFen: string, own: string[]): string {
  const { grid, turn } = parse(baseFen);
  for (const uci of own) {
    const a = at(uci.slice(0, 2)), b = at(uci.slice(2, 4));
    const piece = grid[a.r]?.[a.f];
    if (!piece) continue;
    const isKing = piece.toLowerCase() === 'k', isPawn = piece.toLowerCase() === 'p';
    // castling: the king moves two files (or onto its own rook)
    const target = grid[b.r][b.f];
    if (isKing && (Math.abs(b.f - a.f) === 2 || (target && target.toLowerCase() === 'r' && (target === target.toUpperCase()) === (piece === piece.toUpperCase())))) {
      const kingSide = b.f > a.f;
      const rookFrom = kingSide ? 7 : 0, rookTo = kingSide ? 5 : 3, kingTo = kingSide ? 6 : 2;
      const rook = grid[a.r][rookFrom];
      grid[a.r][a.f] = null; grid[a.r][rookFrom] = null;
      grid[a.r][kingTo] = piece; grid[a.r][rookTo] = rook;
      continue;
    }
    // en passant on the imagined board: a diagonal pawn move onto an empty square takes the pawn beside
    if (isPawn && a.f !== b.f && !target) grid[a.r][b.f] = null;
    grid[a.r][a.f] = null;
    const promo = uci[4];
    grid[b.r][b.f] = promo ? (piece === piece.toUpperCase() ? promo.toUpperCase() : promo) : piece;
  }
  return serialize(grid, turn);
}
