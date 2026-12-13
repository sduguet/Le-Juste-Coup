import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { PuzzleEngine, replayPuzzle, type Puzzle } from '../src/lib/puzzle-engine';

const mk = (fen: string, moves: string[]): Puzzle => ({ id: 't', fen, moves, rating: 1500, themes: [] });

describe('PuzzleEngine', () => {
  it('orients the board to the side moving after the setup move', () => {
    expect(new PuzzleEngine(mk('8/P7/8/8/8/8/6k1/4K3 b - - 0 1', ['g2g3', 'a7a8q'])).playerColor).toBe('w');
    expect(new PuzzleEngine(mk('8/P7/8/8/8/8/6k1/4K3 w - - 0 1', ['e1d1', 'g2g1'])).playerColor).toBe('b');
  });

  it('accepts king-takes-own-rook castling input', () => {
    const e = new PuzzleEngine(mk('r3k2r/pppq1ppp/2n1bn2/3pp3/3PP3/2N1BN2/PPPQ1PPP/R3K2R b KQkq - 0 1', ['a7a6', 'e1g1', 'a6a5', 'd4e5']));
    e.playOpponent();
    expect(e.evaluate('e1h1')).toBe('correct');
    expect(e.evaluate('e1g1')).toBe('correct');
    expect(e.evaluate('e1c1')).toBe('wrong');
  });

  it('compares the promotion piece (under-promotion is wrong unless it mates)', () => {
    const e = new PuzzleEngine(mk('8/P7/8/8/8/8/6k1/4K3 b - - 0 1', ['g2g3', 'a7a8q']));
    e.playOpponent();
    expect(e.evaluate('a7a8n')).toBe('wrong');
    expect(e.evaluate('a7a8q')).toBe('solved');
  });

  it('accepts an alternative mate at any point', () => {
    const e = new PuzzleEngine(mk('6k1/1p3ppp/8/8/8/8/5PPP/R3Q1K1 b - - 0 1', ['b7b6', 'a1a8']));
    e.playOpponent();
    expect(e.evaluate('e1e8')).toBe('solved');
    expect(e.evaluate('a1a8')).toBe('solved');
    expect(e.evaluate('a1a7')).toBe('wrong');
  });

  it('rejects illegal moves without throwing', () => {
    const e = new PuzzleEngine(mk('6k1/1p3ppp/8/8/8/8/5PPP/R3Q1K1 b - - 0 1', ['b7b6', 'a1a8']));
    e.playOpponent();
    expect(e.evaluate('a1h8')).toBe('illegal');
    expect(e.evaluate('zz')).toBe('illegal');
  });

  it('undo after a wrong move restores the player turn', () => {
    const e = new PuzzleEngine(mk('6k1/1p3ppp/8/8/8/8/5PPP/R3Q1K1 b - - 0 1', ['b7b6', 'a1a8']));
    e.playOpponent();
    const fen = e.fen;
    expect(e.play('a1a7').verdict).toBe('wrong');
    e.undo();
    expect(e.fen).toBe(fen);
    expect(e.isPlayerTurn).toBe(true);
  });
});

describe('real Lichess puzzles', () => {
  it('replays every exported puzzle (sample of all files)', () => {
    const dir = 'public/puzzles/v2';
    let n = 0;
    for (const sub of ["s", "t", "o"]) {
      for (const f of readdirSync(`${dir}/${sub}`)) {
        const file = JSON.parse(readFileSync(`${dir}/${sub}/${f}`, 'utf8')) as { t: string[]; p: [string, string, string, number, number[]][] };
        for (const [id, fen, moves, rating, th] of file.p.filter((_, i) => i % 7 === 0)) {
          const ok = replayPuzzle({ id, fen, moves: moves.split(' '), rating, themes: th.map((i) => file.t[i]) });
          if (!ok) throw new Error(`replay failed: ${id}`);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(10000);
  }, 120000);
});
