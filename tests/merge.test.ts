import { describe, expect, it } from 'vitest';
import { mergeStats } from '../src/lib/merge';
import { defaultStats } from '../src/lib/store';
import type { Puzzle } from '../src/lib/puzzle-engine';

const pz = (id: string) => ({ id, fen: '', moves: [], rating: 1000, themes: [] }) as unknown as Puzzle;

describe('mergeStats', () => {
  it('keeps everything played on both devices', () => {
    const a = { ...defaultStats(), streakBest: 12, badges: { first: 100, streak10: 300 }, days: { '2026-12-01': 4 },
      history: [{ id: 'x', at: 10, ok: true, rating: 900, mode: 'streak' as const, themes: [] }], totalSolved: 30, totalAttempts: 40,
      ratingHistory: [{ at: 10, r: 1210 }], glicko: { rating: 1210, rd: 150, vol: 0.06 }, missed: [pz('m1')], cards: { m1: { step: 1, due: '2026-12-05' } } };
    const b = { ...defaultStats(), streakBest: 8, badges: { first: 50, goal: 200 }, days: { '2026-12-01': 7, '2026-12-02': 3 },
      history: [{ id: 'y', at: 20, ok: false, rating: 950, mode: 'theme' as const, themes: [] }], totalSolved: 10, totalAttempts: 50,
      ratingHistory: [{ at: 20, r: 1300 }], glicko: { rating: 1300, rd: 120, vol: 0.06 }, missed: [pz('m1'), pz('m2')],
      cards: { m1: { step: 0, due: '2026-12-02' }, m2: { step: 0, due: '2026-12-03' } }, installDismissedAt: 999 };
    const m = mergeStats(a, b);
    expect(m.streakBest).toBe(12);
    expect(m.badges).toEqual({ first: 50, streak10: 300, goal: 200 });
    expect(m.days).toEqual({ '2026-12-01': 7, '2026-12-02': 3 });
    expect(m.history.map((h) => h.id)).toEqual(['y', 'x']);
    expect(m.glicko.rating).toBe(1300); // most recent rating wins
    expect(m.ratingHistory).toHaveLength(2);
    expect(m.missed.map((x) => x.id)).toEqual(['m1', 'm2']);
    expect(m.cards.m1).toEqual({ step: 1, due: '2026-12-05' }); // furthest review step wins
    expect(m.totalAttempts).toBe(50);
    expect(m.installDismissedAt).toBe(0); // device-only
    expect(mergeStats(a, m)).toEqual(m); // idempotent
  });
  it('does not resurrect a position mastered on the other device', () => {
    const a = { ...defaultStats(), missed: [pz('m1')], cards: { m1: { step: 4, due: '2026-12-01' } } };
    const b = { ...defaultStats(), mastered: { m1: '2026-12-01' } };
    const m = mergeStats(a, b);
    expect(m.missed).toHaveLength(0);
    expect(m.cards).toEqual({});
  });
  it('accepts an older remote copy with missing fields', () => {
    const a = defaultStats();
    expect(mergeStats(a, { streakBest: 3 } as any).streakBest).toBe(3);
    expect(mergeStats(a, null)).toBe(a);
  });
});
