import { describe, expect, it } from 'vitest';
import { myPlies, recallQuestions, recallStart, START_FEN, type KnownLine } from '../src/lib/lines';
import { rng } from '../src/lib/coords';

const line = (id: string, color: 'w' | 'b', n: number): KnownLine => ({
  drill: { kind: 'openings', id, group: 'g', title: 'T', sub: id, fen: START_FEN, color, moves: Array.from({ length: n }, (_, i) => `m${i}`), upTo: n, from: 0, ideas: [] },
  upTo: n,
});

describe('recall (daily session)', () => {
  it('drops the player in the middle of the line, on one of their moves, with moves left to find', () => {
    const r = rng(3);
    for (const l of [line('a', 'w', 9), line('b', 'b', 12), line('c', 'w', 13)]) {
      const mine = myPlies(l.drill, l.upTo);
      for (let i = 0; i < 50; i++) {
        const s = recallStart(l, r, '2026-01-01');
        expect(mine).toContain(s);
        expect(s).toBeGreaterThanOrEqual(Math.max(2, Math.floor(l.upTo / 3)));
        expect(mine.filter((p) => p >= s).length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('asks one position per line, 15 lines at most, each line once', () => {
    const lines = Array.from({ length: 20 }, (_, i) => line(`l${i}`, i % 2 ? 'b' : 'w', 10));
    const qs = recallQuestions(lines, 15, rng(5), '2026-01-01');
    expect(qs).toHaveLength(15);
    expect(new Set(qs.map((q) => q.line.drill.id)).size).toBe(15);
    expect(recallQuestions(lines.slice(0, 3), 15, rng(5), '2026-01-01')).toHaveLength(3);
  });
});
