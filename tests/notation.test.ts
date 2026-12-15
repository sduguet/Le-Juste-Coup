import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { fits, nextTask, playedSan, toFrench } from '../src/lib/notation';
import { rng } from '../src/lib/coords';
import { LEVEL_NAMES, type Level } from '../src/lib/notation-levels';

describe('notation', () => {
  it('translates pieces to French', () => {
    expect(toFrench('Nf3')).toBe('Cf3');
    expect(toFrench('Bxe5+')).toBe('Fxe5+');
    expect(toFrench('Qh7#')).toBe('Dh7#');
    expect(toFrench('Kxf2')).toBe('Rxf2');
    expect(toFrench('Rad1')).toBe('Tad1');
    expect(toFrench('e8=Q+')).toBe('e8=D+');
    expect(toFrench('exd5')).toBe('exd5');
    expect(toFrench('O-O-O')).toBe('O-O-O');
  });

  it('serves a legal move of the asked level', () => {
    const r = rng(42);
    for (const level of Object.keys(LEVEL_NAMES) as Level[]) {
      for (let i = 0; i < 15; i++) {
        const t = nextTask(level, r);
        expect(t, level).not.toBeNull();
        const c = new Chess(t!.fen);
        const m = c.move(t!.move.san);
        expect(fits(m, level), `${level} ${t!.move.san}`).toBe(true);
      }
    }
  }, 30000);

  it('reads the move played, castling by king onto rook included', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(playedSan(fen, 'e1g1')).toBe('O-O');
    expect(playedSan(fen, 'e1h1')).toBe('O-O');
    expect(playedSan(fen, 'e1a1')).toBe('O-O-O');
    expect(playedSan(fen, 'a1a8')).toBe('Rxa8+');
    expect(playedSan(fen, 'a1a9')).toBeNull();
  });
});
