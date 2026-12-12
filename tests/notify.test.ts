import { describe, expect, it } from 'vitest';
import { appDay, decide, freshMeta, parseState, parseSub, type Device } from '../api/_core';

// 2026-03-10 17:45 UTC = 18:45 in Paris
const NOW = new Date('2026-03-10T17:45:00Z');
const base = (over: Partial<Device['state']> = {}, meta: Partial<Device['meta']> = {}): Device => ({
  sub: { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'a', auth: 'b' } },
  state: { tz: 'Europe/Paris', due: [], streak: 0, streakDay: '', lastPlayed: '2026-03-09', ...over },
  meta: { ...freshMeta(), lastOpen: '2026-03-09', ...meta },
});

describe('decide (18:30 daily reminder)', () => {
  it('warns that the flame is in danger, deep-linking to a streak', () => {
    const d = decide(base({ streak: 12, streakDay: '2026-03-09' }), NOW)!;
    expect(d.kind).toBe('streak');
    expect(d.payload.url).toBe('/streak');
    expect(d.payload.body).toContain('12');
    expect(d.meta.sent).toEqual(['2026-03-10']);
  });
  it('reminds the daily puzzle without a flame, and mentions due errors', () => {
    const d = decide(base({ lastPlayed: '2026-03-01', due: ['2026-03-08', '2026-03-10', '2026-03-20'] }), NOW)!;
    expect(d.kind).toBe('daily');
    expect(d.payload.body).toContain('puzzle du jour');
    expect(d.payload.body).toContain('2 vieux démons');
    expect(d.payload.badge).toBe(2);
  });
  it('stays silent once a puzzle is solved today', () => {
    expect(decide(base({ lastPlayed: '2026-03-10' }), NOW)).toBeNull();
    expect(decide(base({ streak: 3, streakDay: '2026-03-10' }), NOW)).toBeNull();
  });
  it('only sends between 18:30 and 21:30, once a day', () => {
    expect(decide(base(), new Date('2026-03-10T17:25:00Z'))).toBeNull(); // 18:25 Paris
    expect(decide(base(), new Date('2026-03-10T17:30:00Z'))).not.toBeNull(); // 18:30
    expect(decide(base(), new Date('2026-03-10T20:35:00Z'))).toBeNull(); // 21:35
    expect(decide(base({}, { sent: ['2026-03-10'] }), NOW)).toBeNull();
    // summer time: 16:30 UTC = 18:30 Paris
    expect(decide(base({ lastPlayed: '2026-07-09' }, { lastOpen: '2026-07-09' }), new Date('2026-07-10T16:30:00Z'))).not.toBeNull();
  });
  it('sends every day (no weekly cap) but one last message after a week away', () => {
    expect(decide(base({}, { sent: ['2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09'], lastOpen: '2026-03-09' }), NOW)?.kind).toBe('daily');
    const away = decide(base({}, { lastOpen: '2026-03-02' }), NOW)!;
    expect(away.kind).toBe('final');
    expect(decide(base({}, { lastOpen: '2026-03-02', final: true }), NOW)).toBeNull();
  });
  it('rotates texts and counts ignored reminders', () => {
    const d1 = decide(base({}, { sent: ['2026-03-08'], lastOpen: '2026-03-07', text: { daily: 0 } }), NOW)!;
    expect(d1.meta.text.daily).toBe(1);
    expect(d1.meta.ignored).toBe(1);
  });
  it('turns the day at 2 a.m.', () => {
    expect(appDay(new Date('2026-03-11T00:30:00Z'), 'Europe/Paris')).toBe('2026-03-10'); // 01:30 Paris
    expect(appDay(new Date('2026-03-11T01:05:00Z'), 'Europe/Paris')).toBe('2026-03-11'); // 02:05 Paris
  });
  it('respects old devices that switched every reminder off, and expires at 2 a.m.', () => {
    expect(decide(base({ off: true }), NOW)).toBeNull();
    expect(parseState({ errors: false, streakOn: false })?.off).toBe(true);
    expect(parseState({ errors: false })?.off).toBe(false);
    const d = decide(base(), NOW)!; // 18:45 -> 02:00 = 7h15
    expect(d.ttl).toBe((7 * 60 + 15) * 60);
  });
  it('validates input', () => {
    expect(parseSub({ endpoint: 'https://evil.example.com/x', keys: { p256dh: 'a', auth: 'b' } })).toBeNull();
    expect(parseSub({ endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'a', auth: 'b' } })).not.toBeNull();
    expect(parseState({ tz: 'Nope/Zone', streak: -3, lastPlayed: 'x' })).toMatchObject({ tz: 'Europe/Paris', streak: 0, lastPlayed: '' });
  });
});
