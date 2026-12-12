import { describe, expect, it } from 'vitest';
import { addDays, capMissed, daysBetween, onFail, onSuccess } from '../src/lib/srs';

describe('srs', () => {
  it('adds days across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
  it('walks the J+1, J+3, J+7, J+16 ladder then masters', () => {
    let day = '2026-01-01';
    let c = onFail(day);
    expect(c.due).toBe('2026-01-02');
    const gaps: number[] = [];
    for (let i = 0; i < 3; i++) {
      day = c.due;
      const n = onSuccess(c, day)!;
      gaps.push(daysBetween(day, n.due));
      c = n;
    }
    expect(gaps).toEqual([3, 7, 16]);
    expect(onSuccess(c, c.due)).toBeNull();
  });
  it('ignores early practice and resets on failure', () => {
    const c = { step: 2, due: '2026-01-10' };
    expect(onSuccess(c, '2026-01-05')).toEqual(c);
    expect(onFail('2026-01-05')).toEqual({ step: 0, due: '2026-01-06' });
  });
  it('masters a card saved at the old J+35 step on its next success', () => {
    expect(onSuccess({ step: 4, due: '2026-01-10' }, '2026-01-10')).toBeNull();
  });
  it('caps the list without dropping old unmastered errors', () => {
    const ids = Array.from({ length: 61 }, (_, i) => ({ id: `p${i}` })); // p0 = just missed, p60 = oldest
    const cards: Record<string, { step: number; due: string }> = {};
    for (const { id } of ids) cards[id] = { step: 0, due: '2026-01-02' };
    cards.p30 = { step: 3, due: '2026-01-20' }; // closest to mastery
    expect(capMissed(ids, cards, 'p0').map((m) => m.id)).not.toContain('p30');
    cards.p30 = { step: 0, due: '2026-01-02' };
    cards.p5 = { step: 0, due: '2026-01-03' }; // least urgent
    const out = capMissed(ids, cards, 'p0').map((m) => m.id);
    expect(out).toHaveLength(60);
    expect(out).not.toContain('p5');
    expect(out).toContain('p60');
    expect(out[0]).toBe('p0');
    // the just-missed puzzle is kept even when it is the least urgent
    cards.p0 = { step: 0, due: '2026-02-01' };
    expect(capMissed(ids, cards, 'p0').map((m) => m.id)).toContain('p0');
  });
});
