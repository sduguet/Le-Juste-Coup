import { describe, expect, it } from 'vitest';
import {
  confusion, drawSquare, isLight, mirror, nameChoices, recordKey, rng, SQUARES, updateSquare, weakSquares, DAILY,
  type SquareStat,
} from '../src/lib/coords';

describe('coordinates', () => {
  it('knows the board', () => {
    expect(SQUARES).toHaveLength(64);
    expect(isLight('a1')).toBe(false);
    expect(isLight('h1')).toBe(true);
    expect(isLight('d4')).toBe(false);
    expect(mirror('a1')).toBe('h8');
    expect(mirror('e4')).toBe('d5');
  });

  it('draws the same squares for everyone on the daily challenge', () => {
    const run = () => {
      const r = rng(20261215);
      const out: string[] = [];
      for (let i = 0; i < 20; i++) out.push(drawSquare({ rand: r, side: 'w', stats: {}, recent: out, now: 0, weighted: false }));
      return out;
    };
    expect(run()).toEqual(run());
  });

  it('never repeats one of the last three squares, even in a small pool', () => {
    const r = rng(1);
    const out: string[] = [];
    for (let i = 0; i < 200; i++) {
      const q = drawSquare({ rand: r, side: 'w', stats: {}, recent: out, now: 0, weighted: true });
      expect(out.slice(-3)).not.toContain(q);
      out.push(q);
    }
    // a single square (a « focus » run on one slow square) is drawn again and again
    expect([1, 2, 3].map(() => drawSquare({ rand: r, side: 'w', stats: {}, recent: ['e4', 'e4'], pool: ['e4'], now: 0, weighted: true }))).toEqual(['e4', 'e4', 'e4']);
    const pool = ['a1', 'b2'];
    const small: string[] = [];
    for (let i = 0; i < 20; i++) small.push(drawSquare({ rand: r, side: 'w', stats: {}, recent: small, pool, now: 0, weighted: true }));
    expect(new Set(small)).toEqual(new Set(pool));
    for (let i = 1; i < small.length; i++) expect(small[i]).not.toBe(small[i - 1]);
  });

  it('brings slow and missed squares back more often', () => {
    const stats: Record<string, SquareStat> = {};
    for (const q of SQUARES) stats['w' + q] = { n: 10, ok: 10, ms: 900, fastAt: Date.now() };
    stats.wc6 = { n: 10, ok: 4, ms: 3000, fastAt: 0 };
    const r = rng(7);
    let hits = 0;
    const recent: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const q = drawSquare({ rand: r, side: 'w', stats, recent, now: Date.now(), weighted: true });
      if (q === 'c6') hits++;
      recent.push(q);
    }
    expect(hits / 2000).toBeGreaterThan(3 / 64);
    expect(weakSquares(stats, 'w')).toEqual(['c6']);
  });

  it('keeps reaction times of right answers only', () => {
    let s = updateSquare(undefined, true, 1000, 1);
    expect(s).toEqual({ n: 1, ok: 1, ms: 1000, fastAt: 1 });
    s = updateSquare(s, false, 200, 2);
    expect(s).toMatchObject({ n: 2, ok: 1, ms: 1000, fastAt: 1 });
    s = updateSquare(s, true, 2000, 3);
    expect(s.ms).toBe(1300);
  });

  it('names a recurring confusion only when it comes twice', () => {
    expect(confusion([{ want: 'c4', got: 'f4' }])).toBeNull();
    expect(confusion([{ want: 'c4', got: 'f4' }, { want: 'f7', got: 'c7' }])).toBe('Tu confonds souvent c et f.');
    expect(confusion([{ want: 'e3', got: 'e6' }, { want: 'a6', got: 'a3' }])).toMatch(/rangées 3 et 6/);
    expect(confusion([{ want: 'a1', got: 'h8' }, { want: 'e4', got: 'd5' }])).toMatch(/à l’envers/);
  });

  it('offers four different names, the answer among them', () => {
    const r = rng(3);
    for (const q of SQUARES) {
      const c = nameChoices(q, r);
      expect(c).toHaveLength(4);
      expect(new Set(c).size).toBe(4);
      expect(c).toContain(q);
    }
  });

  it('keeps a record per set of settings', () => {
    const base = { ...DAILY, aid: 'edges' as const };
    expect(recordKey(base)).toBe('find|w|edges');
    expect(recordKey({ ...base, side: 'b' })).not.toBe(recordKey(base));
    expect(recordKey({ ...base, sudden: true })).toBe('find|w|edges|ms');
    expect(recordKey({ ...base, noTimer: true })).toBe('find|w|edges|nt');
    expect(recordKey({ ...base, mode: 'name', answer: 'pad' })).toBe('name|w|pad'); // no coordinates in that mode: the setting doesn't split its records
    expect(recordKey({ ...base, mode: 'name', aid: 'none', answer: 'pad' })).toBe('name|w|pad');
    expect(recordKey({ ...base, mode: 'color' })).toBe('color');
  });
});
