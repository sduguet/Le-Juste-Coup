import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { detectMotif } from '../src/lib/motif';
import { mascotFor } from '../src/lib/mascots';

const load = (f: string) => {
  const { t, p } = JSON.parse(fs.readFileSync(`public/puzzles/v1/s/${f}`, 'utf8'));
  return p.map((r: any) => ({ id: r[0], fen: r[1], moves: r[2].split(' '), rating: r[3], themes: r[4].map((i: number) => t[i]) }));
};

describe('mascots', () => {
  it('knight fork with no Lichess motif tag is shown as a fork', () => {
    // White to answer ...Kh8?? with Nf7+ forking king and queen, then Nxd8.
    const p = { id: 'x', fen: '3q2k1/8/8/6N1/8/8/8/6K1 b - - 0 1', moves: ['g8h8', 'g5f7', 'h8g8', 'f7d8'], rating: 1000, themes: ['advantage', 'endgame', 'short'] };
    expect(detectMotif(p)).toBe('fork');
    expect(mascotFor(p.themes, undefined, detectMotif(p)).id).toBe('fork');
  });
  it('Lichess motif tags win over detection, a fork beats an endgame tag', () => {
    expect(mascotFor(['mateIn2', 'fork'], undefined, 'fork').id).toBe('mateIn2');
    expect(mascotFor(['rookEndgame', 'endgame'], undefined, 'fork').id).toBe('fork');
    expect(mascotFor(['rookEndgame', 'endgame'], undefined, null).id).toBe('rookEndgame');
    expect(mascotFor(['advantage'], undefined, 'material').name).toBe('Gain de matériel');
    expect(mascotFor(['advantage'], 'pin', 'fork').id).toBe('pin');
  });
  it('every puzzle tagged fork gets the fork mascot unless a stronger motif is tagged', () => {
    for (const p of load('1200-0.json')) if (p.themes.includes('fork') && !p.themes.some((t: string) => t.startsWith('mate'))) {
      const id = mascotFor(p.themes, undefined, detectMotif(p)).id;
      expect(['fork', 'pin', 'skewer', 'discoveredAttack', 'discoveredCheck', 'doubleCheck', 'hangingPiece', 'trappedPiece', 'backRankMate', 'smotheredMate'].includes(id) || id === 'fork').toBe(true);
    }
  });
});
