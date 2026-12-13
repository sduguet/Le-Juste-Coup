import { describe, expect, it } from 'vitest';
import { addDays, dayKeyOf } from '../src/lib/srs';
import { flameOf } from '../src/lib/store';
import { BADGES, BOARD_UNLOCK, earnedBadges } from '../src/lib/badges';
import { defaultStats } from '../src/lib/store';

describe('day boundary', () => {
  it('turns at 2 a.m. local time', () => {
    expect(dayKeyOf(new Date(2026, 2, 11, 1, 59))).toBe('2026-03-10');
    expect(dayKeyOf(new Date(2026, 2, 11, 2, 0))).toBe('2026-03-11');
    expect(dayKeyOf(new Date(2026, 0, 1, 0, 30))).toBe('2025-12-31');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26'); // DST change
  });
});

describe('flame', () => {
  it('counts consecutive days with a solved puzzle, today pending until 2 a.m.', () => {
    const d = { '2026-03-08': 1, '2026-03-09': 4 };
    expect(flameOf(d, '2026-03-10')).toBe(2); // not yet played today: still alive
    expect(flameOf({ ...d, '2026-03-10': 1 }, '2026-03-10')).toBe(3);
    expect(flameOf(d, '2026-03-11')).toBe(0); // a day missed
    expect(flameOf({}, '2026-03-10')).toBe(0);
  });
});

describe('badges', () => {
  it('gives flame, volume and rating badges from stats', () => {
    const s = { ...defaultStats(), flameBest: 7, totalSolved: 120, glicko: { rating: 1650, rd: 80, vol: 0.06 } };
    const got = earnedBadges(s as any);
    expect(got).toEqual(expect.arrayContaining(['flame3', 'flame7', 'hundred', 'r1400', 'r1600']));
    expect(got).not.toContain('flame14');
    expect(got).not.toContain('r1800');
  });
  it('ignores a provisional rating', () => {
    const s = { ...defaultStats(), glicko: { rating: 2100, rd: 300, vol: 0.06 } };
    expect(earnedBadges(s as any)).not.toContain('r1400');
  });
  it('time of day and context badges', () => {
    const s = defaultStats();
    expect(earnedBadges(s, { ok: true, hour: 6 })).toContain('earlyBird');
    // no more night-owl badge (conclave idea 13: never reward playing at 1 a.m.)
    expect(earnedBadges(s, { ok: true, hour: 1 })).not.toContain('nightOwl');
    expect(earnedBadges(s, { ok: true, mode: 'review' })).toContain('reviewed');
    expect(earnedBadges(s, { settings: { chesscom: 'hikaru' } })).toContain('linked');
  });
  it('every reward board points at an existing badge', () => {
    for (const id of Object.values(BOARD_UNLOCK)) expect(BADGES[id!]).toBeTruthy();
    expect(Object.keys(BOARD_UNLOCK).sort()).toEqual(['gold', 'inferno', 'neon']);
  });
});

import { liveFlame, pending, dayEnd } from '../src/lib/friends';
import { mergeStats } from '../src/lib/merge';
import { longestFlame, solvedDaysFromOldSave } from '../src/lib/store';

describe('migration and merge of the flame', () => {
  it('longest run of days', () => {
    expect(longestFlame({ '2026-02-27': 1, '2026-02-28': 1, '2026-03-01': 1, '2026-03-05': 2 })).toBe(3);
    expect(longestFlame({})).toBe(0);
  });
  it('old save: exact days from the history, days played before it', () => {
    const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).getTime();
    const st = {
      days: { '2026-03-01': 3, '2026-03-02': 2, '2026-03-05': 4 },
      history: [
        { id: 'a', rating: 1, ok: false, mode: 'theme' as const, at: at(2026, 3, 5, 12), themes: [] },
        { id: 'b', rating: 1, ok: true, mode: 'theme' as const, at: at(2026, 3, 4, 1), themes: [] }, // 1 a.m. = the 3rd
      ],
    };
    expect(solvedDaysFromOldSave(st)).toEqual({ '2026-03-01': 1, '2026-03-02': 1, '2026-03-03': 1 });
  });
  it('merge joins the days of two devices into a longer flame', () => {
    const a = { ...defaultStats(), solvedDays: { '2026-03-01': 1, '2026-03-03': 1 }, flameBest: 1 };
    const b = { ...defaultStats(), solvedDays: { '2026-03-02': 2 }, flameBest: 1 };
    const m = mergeStats(a, b);
    expect(m.solvedDays).toEqual({ '2026-03-01': 1, '2026-03-02': 2, '2026-03-03': 1 });
    expect(m.flameBest).toBe(3);
    expect(mergeStats(m, m)).toEqual(m);
  });
});

describe('friends flame (owner time)', () => {
  const lit = (iso: string) => ({ flame: 5, flame_day: '2026-03-09', lit_until: iso });
  const end = Date.parse('2026-03-10T01:00:00Z'); // 2 a.m. Paris after the 9th
  it('lit, pending, out', () => {
    const r = lit(new Date(end).toISOString());
    expect(liveFlame(r, end - 3600e3)).toBe(5);
    expect(pending(r, end - 3600e3)).toBe(false);
    expect(pending(r, end + 3600e3)).toBe(true);
    expect(liveFlame(r, end + 23 * 3600e3)).toBe(5);
    expect(liveFlame(r, end + 25 * 3600e3)).toBe(0);
  });
  it('day end is 2 a.m. the next day', () => {
    const d = dayEnd('2026-03-09');
    expect([d.getDate(), d.getHours()]).toEqual([10, 2]);
  });
});
