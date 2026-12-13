import { describe, expect, it } from 'vitest';
import { addDays, capMissed, daysBetween, INTERVALS, MAX_MISSED, newCard, schedule, twinDue } from '../src/lib/srs';

describe('srs (conclave idea 6)', () => {
  it('adds days across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
  it('walks the 1, 3, 7, 16, 35, 90 ladder then masters', () => {
    let day = '2026-01-01';
    let c = schedule(undefined, 'fail', day)!;
    expect(c).toEqual(newCard(day));
    expect(c.due).toBe('2026-01-02');
    const gaps: number[] = [];
    for (let i = 0; i < 5; i++) {
      day = c.due;
      const n = schedule(c, 'ok', day)!;
      gaps.push(daysBetween(day, n.due));
      c = n;
    }
    expect(gaps).toEqual([3, 7, 16, 35, 90]);
    expect(INTERVALS).toEqual([1, 3, 7, 16, 35, 90]);
    expect(schedule(c, 'ok', c.due)).toBeNull();
  });
  it('a failure drops two rungs and comes back tomorrow', () => {
    const c = { step: 3, due: '2026-01-10', lapses: 1 };
    const f = schedule(c, 'fail', '2026-01-10')!;
    expect(f.step).toBe(1);
    expect(f.due).toBe('2026-01-11');
    expect(f.lapses).toBe(2);
    expect(schedule({ step: 1, due: '2026-01-10' }, 'fail', '2026-01-10')!.step).toBe(0);
  });
  it('a slow success repeats the rung', () => {
    const c = { step: 2, due: '2026-01-10' };
    const s = schedule(c, 'slow', '2026-01-10')!;
    expect(s.step).toBe(2);
    expect(daysBetween('2026-01-10', s.due)).toBe(7);
  });
  it('ignores early practice (success before the due date)', () => {
    const c = { step: 2, due: '2026-01-10' };
    expect(schedule(c, 'ok', '2026-01-05')).toEqual(c);
    expect(schedule(c, 'slow', '2026-01-05')).toEqual(c);
  });
  it('a correct first try on an unknown puzzle creates no card', () => {
    expect(schedule(undefined, 'ok', '2026-01-05')).toBeNull();
  });
  it('twins come at the J+7 and J+16 reviews', () => {
    expect([0, 1, 2, 3, 4, 5].map((step) => twinDue({ step, due: '' }))).toEqual([false, false, true, true, false, false]);
  });
  it('caps the list at about 200 without dropping old unmastered errors', () => {
    const n = MAX_MISSED + 1;
    const ids = Array.from({ length: n }, (_, i) => ({ id: `p${i}` })); // p0 = just missed
    const cards: Record<string, { step: number; due: string }> = {};
    for (const { id } of ids) cards[id] = { step: 0, due: '2026-01-02' };
    cards.p30 = { step: 4, due: '2026-02-20' }; // closest to mastery
    expect(capMissed(ids, cards, 'p0').map((m) => m.id)).not.toContain('p30');
    cards.p30 = { step: 0, due: '2026-01-02' };
    cards.p5 = { step: 0, due: '2026-01-03' }; // least urgent
    const out = capMissed(ids, cards, 'p0').map((m) => m.id);
    expect(out).toHaveLength(MAX_MISSED);
    expect(out).not.toContain('p5');
    expect(out).toContain(`p${n - 1}`);
    expect(out[0]).toBe('p0');
    cards.p0 = { step: 0, due: '2026-02-01' };
    expect(capMissed(ids, cards, 'p0').map((m) => m.id)).toContain('p0');
  });
});
