import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, onFail, onSuccess } from '../src/lib/srs';

describe('srs', () => {
  it('adds days across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
  it('walks the J+1, J+3, J+7, J+16, J+35 ladder then masters', () => {
    let day = '2026-01-01';
    let c = onFail(day);
    expect(c.due).toBe('2026-01-02');
    const gaps: number[] = [];
    for (let i = 0; i < 4; i++) {
      day = c.due;
      const n = onSuccess(c, day)!;
      gaps.push(daysBetween(day, n.due));
      c = n;
    }
    expect(gaps).toEqual([3, 7, 16, 35]);
    expect(onSuccess(c, c.due)).toBeNull();
  });
  it('ignores early practice and resets on failure', () => {
    const c = { step: 2, due: '2026-01-10' };
    expect(onSuccess(c, '2026-01-05')).toEqual(c);
    expect(onFail('2026-01-05')).toEqual({ step: 0, due: '2026-01-06' });
  });
});
