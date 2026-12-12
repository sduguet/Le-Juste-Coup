import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateVAPIDKeys } from 'web-push';

// in-memory Redis behind the Upstash REST protocol
const db = new Map<string, any>();
function fakeRedis(cmd: any[]) {
  const [c, k, ...a] = cmd;
  switch (c) {
    case 'GET': return db.get(k) ?? null;
    case 'SET': if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); return 'OK';
    case 'DEL': return db.delete(k) ? 1 : 0;
    case 'SADD': { const s = db.get(k) ?? new Set(); s.add(a[0]); db.set(k, s); return 1; }
    case 'SREM': { db.get(k)?.delete(a[0]); return 1; }
    case 'SMEMBERS': return [...(db.get(k) ?? [])];
    case 'MGET': return [k, ...a].map((x) => db.get(x) ?? null);
  }
  throw new Error('cmd ' + c);
}
const realFetch = globalThis.fetch;

beforeEach(() => {
  db.clear();
  const keys = generateVAPIDKeys();
  Object.assign(process.env, { KV_REST_API_URL: 'https://redis.test', KV_REST_API_TOKEN: 't', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, CRON_SECRET: 's3cret' });
  vi.stubGlobal('fetch', async (url: any, init: any) => {
    if (String(url) === 'https://redis.test') return new Response(JSON.stringify({ result: fakeRedis(JSON.parse(init.body)) }));
    return realFetch(url, init);
  });
});

describe('api', () => {
  it('subscribes, then the daily job decides and cleans up dead endpoints', async () => {
    // @ts-ignore plain JS function, no types
    const push = await import('../api/push');
    // @ts-ignore plain JS function, no types
    const send = await import('../api/send');
    expect((await (await push.GET()).json()).publicKey).toBe(process.env.VAPID_PUBLIC_KEY);

    const bad = await push.POST(new Request('http://x/api/push', { method: 'POST', body: JSON.stringify({ subscription: { endpoint: 'https://evil.com/x', keys: { p256dh: 'a', auth: 'b' } }, state: {} }) }));
    expect(bad.status).toBe(400);

    // a real-looking subscription to a fake FCM endpoint (the push service will refuse it)
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/fake-' + Date.now(), keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
    const ok = await push.POST(new Request('http://x/api/push', { method: 'POST', body: JSON.stringify({ subscription: sub, state: { tz: 'Europe/Paris', due: ['2020-01-01'], streak: 0, streakDay: '', lastPlayed: '2020-01-01', errors: true, streakOn: true } }) }));
    expect(ok.status).toBe(200);
    expect([...db.get('ljc:devs')]).toHaveLength(1);

    // test notification: really sent through web-push (FCM refuses the fake endpoint, so it reports "failed")
    const t = await push.POST(new Request('http://x/api/push', { method: 'POST', body: JSON.stringify({ subscription: sub, state: { tz: 'Europe/Paris' }, test: true }) }));
    const tj = await t.json();
    expect(tj.ok).toBe(true);
    expect(['sent', 'failed']).toContain(tj.test);
    // at most one test a minute
    const t2 = await (await push.POST(new Request('http://x/api/push', { method: 'POST', body: JSON.stringify({ subscription: sub, state: { tz: 'Europe/Paris' }, test: true }) }))).json();
    expect(t2.test).toBe('wait');
    // the test must not count as a daily reminder
    expect(JSON.parse(db.get([...db.get('ljc:devs')][0] ? 'ljc:dev:' + [...db.get('ljc:devs')][0] : '')).meta.sent).toEqual([]);

    expect((await send.GET(new Request('http://x/api/send'))).status).toBe(401);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T17:45:00Z') });
    const r = await send.GET(new Request('http://x/api/send', { headers: { authorization: 'Bearer s3cret' } }));
    const out = await r.json();
    console.log('send result', out);
    expect(out.devices).toBe(1);
    vi.useRealTimers();
    // it tried to push (not skipped): FCM refuses the fake endpoint
    expect(out.skipped).toBe(0);
    expect(out.sent + out.removed + out.failed).toBe(1);

    const del = await push.DELETE(new Request('http://x/api/push', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }));
    expect(del.status).toBe(200);
    expect([...(db.get('ljc:devs') ?? [])]).toHaveLength(0);
  }, 20000);
});
