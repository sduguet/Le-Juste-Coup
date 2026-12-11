import { describe, expect, it } from 'vitest';
import { decide, freshMeta, parseSub, type Device } from '../api/_core';

// 2026-03-10 17:00 UTC = 18:00 in Paris
const NOW = new Date('2026-03-10T17:00:00Z');
const base = (over: Partial<Device['state']> = {}, meta: Partial<Device['meta']> = {}): Device => ({
  sub: { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'a', auth: 'b' } },
  state: { tz: 'Europe/Paris', due: [], streak: 0, streakDay: '', lastPlayed: '2026-03-09', errors: true, streakOn: true, ...over },
  meta: { ...freshMeta(), lastOpen: '2026-03-09', ...meta },
});

describe('decide', () => {
  it('sends due errors first, deep-linking to the review', () => {
    const d = decide(base({ due: ['2026-03-08', '2026-03-10', '2026-03-20'], streak: 4, streakDay: '2026-03-09' }), NOW)!;
    expect(d.kind).toBe('errors');
    expect(d.payload.url).toBe('/review');
    expect(d.payload.body).toContain('2');
    expect(d.meta.sent).toEqual(['2026-03-10']);
  });
  it('falls back to streak protection', () => {
    const d = decide(base({ streak: 12, streakDay: '2026-03-09' }), NOW)!;
    expect(d.kind).toBe('streak');
    expect(d.payload.body).toContain('12');
  });
  it('stays silent when nothing is useful', () => {
    expect(decide(base(), NOW)).toBeNull();
    expect(decide(base({ due: ['2026-03-11'] }), NOW)).toBeNull();
    expect(decide(base({ streak: 3, streakDay: '2026-03-10' }), NOW)).toBeNull();
  });
  it('respects played-today, once a day, quiet hours, weekly cap', () => {
    const due = { due: ['2026-03-01'] };
    expect(decide(base({ ...due, lastPlayed: '2026-03-10' }), NOW)).toBeNull();
    expect(decide(base(due, { sent: ['2026-03-10'] }), NOW)).toBeNull();
    expect(decide(base(due), new Date('2026-03-10T21:00:00Z'))).toBeNull(); // 22:00 Paris
    expect(decide(base(due), new Date('2026-03-10T06:30:00Z'))).toBeNull(); // 07:30 Paris
    expect(decide(base(due, { sent: ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08'], lastOpen: '2026-03-09' }), NOW)).toBeNull();
  });
  it('slows down after 3 ignored, then a last message after a week away', () => {
    const due = { due: ['2026-03-01'] };
    expect(decide(base(due, { ignored: 3, sent: ['2026-03-09'], lastOpen: '2026-03-05' }), NOW)).toBeNull();
    expect(decide(base(due, { ignored: 3, sent: ['2026-03-07'], lastOpen: '2026-03-05' }), NOW)?.kind).toBe('errors');
    const away = decide(base(due, { lastOpen: '2026-03-02' }), NOW)!;
    expect(away.kind).toBe('final');
    expect(decide(base(due, { lastOpen: '2026-03-02', final: true }), NOW)).toBeNull();
  });
  it('rotates texts and counts ignored reminders', () => {
    const d1 = decide(base({ due: ['2026-03-01'] }, { sent: ['2026-03-08'], lastOpen: '2026-03-07', text: { errors: 0 } }), NOW)!;
    expect(d1.meta.text.errors).toBe(1);
    expect(d1.meta.ignored).toBe(1);
  });
  it('only accepts real push services', () => {
    expect(parseSub({ endpoint: 'https://evil.example.com/x', keys: { p256dh: 'a', auth: 'b' } })).toBeNull();
    expect(parseSub({ endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'a', auth: 'b' } })).not.toBeNull();
  });
});
