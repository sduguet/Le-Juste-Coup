import { describe, expect, it, vi } from 'vitest';
import { codeText, verdict } from '../src/lib/defense-line';

describe('defence lines', () => {
  it('names what a line wins', () => {
    // a queen left hanging: Rxd5 wins it
    const fen = '3r2k1/8/8/3Q4/8/8/8/6K1 b - - 0 1';
    expect(verdict(fen, ['d8d5'])).toEqual({ line: ['d8d5'], code: 'Q' });
    // a mate in 1
    const m = verdict('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'], 1);
    expect(m).toEqual({ line: ['a1a8'], code: 'M1' });
    // a line that doesn't replay
    expect(verdict(fen, ['a1a2'])).toBeNull();
  });

  it('counts the recapture', () => {
    // Rxd5 takes a knight defended by a pawn: nothing won
    const fen = '6k1/8/2p5/3n4/8/8/8/3R2K1 w - - 0 1';
    expect(verdict(fen, ['d1d5', 'c6d5'])?.code).toBe('L');
    // the same knight undefended: a piece
    expect(verdict('6k1/8/8/3n4/8/8/8/3R2K1 w - - 0 1', ['d1d5', 'g8f8'])).toEqual({ line: ['d1d5'], code: 'B' });
  });

  it('says it in French', () => {
    expect(codeText('M1')).toBe('mat immédiat');
    expect(codeText('M3')).toBe('mat en 3 coups');
    expect(codeText('Q')).toBe('la dame tombe');
    expect(codeText('B')).toBe('une pièce tombe');
    expect(codeText('P')).toMatch(/^un pion tombe/);
    expect(codeText('L')).toBe('la position s’effondre');
  });
});

describe('defence file', () => {
  it('decodes threats and refutations', async () => {
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      json: async () => ({ t: ['equality', 'defensiveMove'], p: [['abc', '8/8/8/8/8/8/8/K1k5 w - - 0 1', 'a1a2 c1c2', 1500, [0, 1], 'd1d8 g8h7|M2', ['g2g3|f3f1|R', 'h2h3|d1d8|M1']]] }),
    }));
    const { loadDefense, solveFen } = await import('../src/lib/defense');
    const [p] = await loadDefense();
    expect(p.themes).toEqual(['equality', 'defensiveMove']);
    expect(p.threat).toEqual({ line: ['d1d8', 'g8h7'], code: 'M2' });
    expect(p.refs).toEqual({ g2g3: { line: ['f3f1'], code: 'R' }, h2h3: { line: ['d1d8'], code: 'M1' } });
    expect(solveFen(p)).toBe('8/8/8/8/8/8/K7/2k5 b - - 1 1');
    vi.unstubAllGlobals();
  });
});

describe('refutation text', () => {
  it('numbers the moves from the position', async () => {
    const { numbered } = await import('../src/screens/DefenseGame');
    expect(numbered('8/8/8/8/8/8/8/K1k5 w - - 0 18', ['Db3', 'De6', 'Dc3'])).toBe('18.Db3 De6 19.Dc3');
    expect(numbered('8/8/8/8/8/8/8/K1k5 b - - 0 21', ['Rf8', 'Dh6+'])).toBe('21…Rf8 22.Dh6+');
  });
});
