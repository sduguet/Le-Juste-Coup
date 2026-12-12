/**
 * /api/send — called by Vercel Cron at :30 every hour of the day (24 daily crons, see vercel.json; Hobby fires each one within its hour). Sends at most one
 * reminder per device, following the rules in decide(). Protected by CRON_SECRET.
 */
import { sendNotification, setVapidDetails } from 'web-push';
import { configured, decide, KEY, redis, SET } from './_core.js';
export const maxDuration = 60;
export async function GET(req) {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`)
        return new Response('unauthorized', { status: 401 });
    if (!configured())
        return Response.json({ error: 'not configured' }, { status: 503 });
    const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://le-juste-coup.vercel.app';
    setVapidDetails(process.env.VAPID_SUBJECT || site, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    const ids = await redis('SMEMBERS', SET);
    const now = new Date();
    const out = { devices: ids.length, sent: 0, skipped: 0, removed: 0, failed: 0 };
    for (let i = 0; i < ids.length; i += 50) {
        const batch = ids.slice(i, i + 50);
        const raws = await redis('MGET', ...batch.map(KEY));
        await Promise.all(batch.map(async (id, j) => {
            const raw = raws[j];
            if (!raw) {
                await redis('SREM', SET, id);
                out.removed++;
                return;
            }
            const dev = JSON.parse(raw);
            const d = decide(dev, now);
            if (!d) {
                out.skipped++;
                return;
            }
            try {
                await sendNotification(dev.sub, JSON.stringify(d.payload), { TTL: d.ttl, urgency: 'normal', topic: 'daily-reminder' });
                await redis('SET', KEY(id), JSON.stringify({ ...dev, meta: d.meta }), 'KEEPTTL');
                out.sent++;
            }
            catch (e) {
                if (e?.statusCode === 404 || e?.statusCode === 410) {
                    await redis('DEL', KEY(id));
                    await redis('SREM', SET, id);
                    out.removed++;
                }
                else
                    out.failed++;
            }
        }));
    }
    return Response.json(out);
}
