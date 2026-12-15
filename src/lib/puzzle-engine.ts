import { Chess, type Move, type Square } from 'chess.js';

/** A puzzle as served to the client. `moves[0]` is the opponent's setup move. */
export interface Puzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  /** Lichess game the puzzle comes from ("gameId/black#48"), when known. */
  game?: string;
  /** Lichess opening tags (family first), when known. */
  openings?: string[];
}

export type MoveVerdict = 'correct' | 'solved' | 'wrong' | 'illegal';

const CASTLE_FIX: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };

export function uciToObj(uci: string) {
  return { from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, promotion: uci.length > 4 ? uci[4] : undefined };
}

/** « King onto own rook » castling (as a board drag gives it) turned into the standard UCI (e1h1 → e1g1). */
export function normalizeUci(c: Chess, uci: string): string {
  const fix = CASTLE_FIX[uci.slice(0, 4)];
  const p = c.get(uci.slice(0, 2) as Square);
  if (!fix || p?.type !== 'k') return uci;
  const target = c.get(uci.slice(2, 4) as Square);
  return target?.type === 'r' && target.color === p.color ? fix : uci;
}

export function moveToUci(m: Pick<Move, 'from' | 'to' | 'promotion'>) {
  return m.from + m.to + (m.promotion ?? '');
}

/**
 * Pure puzzle state machine, aligned with lichess `moveTest.ts`:
 * - the first move is the opponent's and is played by the app;
 * - every player move must match the solution, except any move that mates, which always wins;
 * - promotion piece is part of the comparison;
 * - "king takes own rook" castling is normalized.
 */
export class PuzzleEngine {
  readonly chess: Chess;
  readonly puzzle: Puzzle;
  /** index in `puzzle.moves` of the next expected move */
  ply = 0;
  solved = false;

  constructor(puzzle: Puzzle) {
    this.puzzle = puzzle;
    this.chess = new Chess(puzzle.fen);
    this.playerColor = this.chess.turn() === 'w' ? 'b' : 'w';
  }

  /** Colour the user plays: the side to move after the opponent's setup move. */
  readonly playerColor: 'w' | 'b';

  get fen() { return this.chess.fen(); }
  get isPlayerTurn() { return !this.solved && this.ply % 2 === 1 && this.ply < this.puzzle.moves.length; }
  get expected(): string | undefined { return this.puzzle.moves[this.ply]; }
  get progress() { return { done: Math.floor(this.ply / 2), total: Math.floor(this.puzzle.moves.length / 2) }; }

  /** Plays the next opponent move (setup or reply). */
  playOpponent(): Move | null {
    if (this.solved || this.ply % 2 !== 0) return null;
    const uci = this.puzzle.moves[this.ply];
    if (!uci) return null;
    const mv = this.chess.move(uciToObj(uci));
    this.ply++;
    return mv;
  }

  normalize(uci: string): string {
    return normalizeUci(this.chess, uci);
  }

  /** Is `uci` a legal move for the side to move? */
  isLegal(uci: string): boolean {
    try {
      const c = new Chess(this.chess.fen());
      c.move(uciToObj(this.normalize(uci)));
      return true;
    } catch {
      return false;
    }
  }

  /** Evaluates a user move without changing the state. */
  evaluate(uciRaw: string): MoveVerdict {
    if (!this.isPlayerTurn) return 'illegal';
    const uci = this.normalize(uciRaw);
    const probe = new Chess(this.chess.fen());
    try {
      probe.move(uciToObj(uci));
    } catch {
      return 'illegal';
    }
    if (probe.isCheckmate()) return 'solved';
    if (uci === this.expected) return this.ply + 1 >= this.puzzle.moves.length ? 'solved' : 'correct';
    return 'wrong';
  }

  /** Applies a user move (must be legal). Returns the verdict and the chess.js move. */
  play(uciRaw: string): { verdict: MoveVerdict; move: Move | null } {
    const verdict = this.evaluate(uciRaw);
    if (verdict === 'illegal') return { verdict, move: null };
    const move = this.chess.move(uciToObj(this.normalize(uciRaw)));
    this.ply++;
    if (verdict === 'solved') this.solved = true;
    return { verdict, move };
  }

  /** Undo the last move (used to retry after a mistake). */
  undo(): Move | null {
    const m = this.chess.undo();
    if (m) this.ply--;
    this.solved = false;
    return m;
  }

  /** Plays the expected move (solution / hint playback). */
  playExpected(): Move | null {
    const uci = this.expected;
    if (!uci || this.solved) return null;
    const move = this.chess.move(uciToObj(uci));
    this.ply++;
    if (this.ply >= this.puzzle.moves.length) this.solved = true;
    return move;
  }
}

/** Checks the full solution replays legally and ends in "solved" (build-time QA). */
export function replayPuzzle(p: Puzzle): boolean {
  try {
    const e = new PuzzleEngine(p);
    if (p.moves.length < 2 || p.moves.length % 2 !== 0) return false;
    if (!e.playOpponent()) return false;
    while (!e.solved) {
      if (!e.isPlayerTurn) return false;
      const r = e.play(e.expected!);
      if (r.verdict === 'wrong' || r.verdict === 'illegal') return false;
      if (r.verdict === 'solved') break;
      if (!e.playOpponent()) return false;
    }
    return e.solved;
  } catch {
    return false;
  }
}
