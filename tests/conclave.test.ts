import { describe, expect, it } from 'vitest';
import { mergeRestStock } from '../src/lib/merge';
import { flameOf, restEarnPatch, restPatch } from '../src/lib/store';
import { sessionResult, type Item } from '../src/lib/training';
import type { SessionState } from '../src/lib/session';
import { mastery, perfScore, updatePerf, expectedScore } from '../src/lib/perf';
import { applyOwnMoves } from '../src/lib/blind';
import { glickoUpdate, inflateRd } from '../src/lib/glicko';
import { myPlies, nodeKey } from '../src/lib/lines';

const puzzle = { id: 'p1', fen: '', moves: [], rating: 1200, themes: ['fork'] };
const state = (): SessionState => ({ day: '2026-01-01', block: 0, done: {}, requeue: [], seq: 0, solved: 0, total: 0, openingsDone: false, finished: false });

describe('session (idea 1)', () => {
  it('a failed puzzle comes back 5 to 8 puzzles later, twice at most', () => {
    const st = state();
    const item: Item = { puzzle, role: 'new', rated: true, hide: true, mode: 'session', jmode: 'm', block: 'mix' };
    sessionResult(st, item, false);
    expect(st.requeue).toHaveLength(1);
    const back = st.requeue[0];
    expect(back.at - st.seq).toBeGreaterThanOrEqual(5);
    expect(back.at - st.seq).toBeLessThanOrEqual(8);
    st.requeue = [];
    sessionResult(st, { ...item, role: 'relearn', tries: back.tries }, false);
    expect(st.requeue).toHaveLength(1);
    const again = st.requeue[0];
    st.requeue = [];
    sessionResult(st, { ...item, role: 'relearn', tries: again.tries }, false);
    expect(st.requeue).toHaveLength(0);
    expect(st.done.mix).toBe(1); // replays don't count twice in the block
  });
});

describe('rest days (idea 13)', () => {
  it('earns one per 7 sessions, max 2', () => {
    const days = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-01-${String(i + 1).padStart(2, '0')}`, 1]));
    expect(restEarnPatch({ sessionDays: days(7), restStock: 0, restEarned: 0 })).toEqual({ restStock: 1, restEarned: 7 });
    expect(restEarnPatch({ sessionDays: days(21), restStock: 0, restEarned: 0 })).toEqual({ restStock: 2, restEarned: 21 });
  });
  it('bridges a missed day and keeps the flame', () => {
    const solvedDays = { '2026-01-01': 1, '2026-01-02': 1 };
    const p = restPatch({ solvedDays, restDays: {}, restStock: 1 }, '2026-01-04')!;
    expect(p.restStock).toBe(0);
    expect(flameOf({ ...solvedDays, '2026-01-04': 1 }, '2026-01-04', p.restDays)).toBe(3);
    expect(restPatch({ solvedDays, restDays: {}, restStock: 1 }, '2026-01-05')).toBeNull(); // 2 missed days, 1 in stock
  });
  it('cloud merge neither loses nor duplicates a rest day', () => {
    // A earned a rest day, B (newer) not yet
    expect(mergeRestStock({ restEarned: 7, restStock: 1, restDays: {} }, { restEarned: 0, restStock: 0, restDays: {} }, {})).toBe(1);
    // A spent it on day X, B still has it
    expect(mergeRestStock({ restEarned: 7, restStock: 0, restDays: { X: 1 } }, { restEarned: 7, restStock: 1, restDays: {} }, { X: 1 })).toBe(0);
  });
});

describe('honest rating (idea 8)', () => {
  it('RD grows with absence, the ±50 cap only applies once the rating is settled', () => {
    expect(inflateRd({ rating: 1500, rd: 60, vol: 0.06 }, 100).rd).toBeGreaterThan(150);
    const fresh = glickoUpdate({ rating: 1500, rd: 300, vol: 0.06 }, 2000, 80, 1);
    expect(fresh.rating - 1500).toBeGreaterThan(50);
    const settled = glickoUpdate({ rating: 1500, rd: 60, vol: 0.06 }, 2400, 80, 1);
    expect(settled.rating - 1500).toBeLessThanOrEqual(50);
  });
});

describe('strengths (idea 9)', () => {
  it('observed minus expected, and mastery counts one attempt once', () => {
    let p = undefined;
    const now = 1_800_000_000;
    for (let i = 0; i < 20; i++) p = updatePerf(p, 1, expectedScore(1500, 1500), now + i, true);
    expect(perfScore(p)).toBeCloseTo(0.5, 2);
    // the same attempt under two tags of the "defense" category
    const perf = { defensiveMove: p!, quietMove: p! };
    const m = mastery(perf, 'defense');
    expect(m.n).toBe(20);
    expect(m.mastered).toBe(true);
  });
});

describe('blind calculation (idea 19)', () => {
  it('shows only my moves on the imagined board', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const f = applyOwnMoves(fen, ['e2e4', 'g1f3']);
    expect(f.split(' ')[0]).toBe('rnbqkbnr/pppppppp/8/8/4P3/5N2/PPPP1PPP/RNBQKB1R');
  });
});

describe('lines (ideas 21, 22)', () => {
  it('my nodes for a black repertoire start at ply 1, keys are per position', () => {
    const d = { kind: 'openings' as const, id: 'l', group: 'caro', moves: ['e4', 'c6', 'd4', 'd5'], fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', color: 'b' as const };
    expect(myPlies(d, 4)).toEqual([1, 3]);
    expect(nodeKey(d, 3)).toBe('caro|e4 c6 d4');
  });
});
