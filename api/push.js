/** /api/push — GET: public VAPID key · POST: subscribe / refresh summary · DELETE: unsubscribe. */
import { configured, deviceId, freshMeta, KEY, localParts, parseState, parseSub, redis, SET } from './_core.js';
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
    const meta = { ...(old?.meta ?? freshMeta()), lastOpen: localParts(new Date(), state.tz).day, ignored: 0, final: false };
    const dev = { sub, state, meta };
    await redis('SET', KEY(id), JSON.stringify(dev), 'EX', 60 * 60 * 24 * 120);
    await redis('SADD', SET, id);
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
