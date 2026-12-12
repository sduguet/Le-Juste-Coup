/**
 * /api/push — GET: public VAPID key · POST: subscribe / refresh summary · DELETE: unsubscribe.
 * POST with "test": true also sends a test notification right away to that device (at most once a minute).
 */
import { sendNotification, setVapidDetails } from 'web-push';
import { configured, vapid, deviceId, freshMeta, KEY, appDay, parseState, parseSub, redis, SET } from './_core.js';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
async function body(req) {
    const t = await req.text();
    if (t.length > 8000)
        return null;
    try {
        return JSON.parse(t);
    }
    catch {
        return null;
    }
}
export async function GET() {
    return json({ publicKey: configured() ? process.env.VAPID_PUBLIC_KEY : null });
}
export async function POST(req) {
    if (!configured())
        return json({ error: 'not configured' }, 503);
    const b = await body(req);
    const sub = parseSub(b?.subscription);
    const state = parseState(b?.state);
    if (!sub || !state)
        return json({ error: 'bad request' }, 400);
    const id = await deviceId(sub.endpoint);
    const prev = await redis('GET', KEY(id));
    const old = prev ? JSON.parse(prev) : null;
    // syncing means the app was opened: reset fatigue counters
    const meta = { ...(old?.meta ?? freshMeta()), lastOpen: appDay(new Date(), state.tz), ignored: 0, final: false };
    const dev = { sub, state, meta };
    await redis('SET', KEY(id), JSON.stringify(dev), 'EX', 60 * 60 * 24 * 120);
    await redis('SADD', SET, id);
    if (b.test === true) {
        if (!(await redis('SET', `ljc:test:${id}`, '1', 'NX', 'EX', 60)))
            return json({ ok: true, test: 'wait' });
        vapid(setVapidDetails);
        try {
            const payload = { title: 'Le Juste Coup', body: 'Notification de test reçue : tes rappels fonctionnent 🔥', url: '/settings', tag: 'test', badge: -1 };
            await sendNotification(sub, JSON.stringify(payload), { TTL: 600, urgency: 'high', topic: 'test' });
            return json({ ok: true, test: 'sent' });
        }
        catch (e) {
            return json({ ok: true, test: 'failed', status: e?.statusCode ?? 0 });
        }
    }
    return json({ ok: true });
}
export async function DELETE(req) {
    if (!configured())
        return json({ ok: true });
    const b = await body(req);
    if (typeof b?.endpoint !== 'string')
        return json({ error: 'bad request' }, 400);
    const id = await deviceId(b.endpoint);
    await redis('DEL', KEY(id));
    await redis('SREM', SET, id);
    return json({ ok: true });
}
