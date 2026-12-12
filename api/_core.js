// Plain JavaScript on purpose: Vercel type-checks TypeScript functions with the project TypeScript (7), which fails on this setup. Types for tests and editors: _core.d.ts.
/**
 * Shared server code for review reminders: storage (Upstash Redis REST), the decision
 * "should this device get a notification today, and which one", and payload texts.
 * Files starting with "_" are not exposed as Vercel functions.
 */
// The reminder goes out from 18:30 (local time of the device) on days without a solved puzzle.
// vercel.json has one daily cron per hour (Hobby fires each one somewhere within its hour), so every
// time zone gets a run between 18:30 and 21:30; the first one at or after 18:30 sends, the others see
// "already sent today". In practice the reminder arrives between 18:30 and about 19:30.
export const LIMITS = { sendFrom: 18 * 60 + 30, sendUntil: 21 * 60 + 30, silentAfterDays: 7, dayStartHour: 2 };
// ---------- dates in a given time zone ----------
export function localParts(now, tz) {
    let f;
    try {
        f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    catch {
        f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
/** Day of the app in that time zone: it turns at 2 a.m., like on the device. */
export function appDay(now, tz) {
    return localParts(new Date(now.getTime() - LIMITS.dayStartHour * 3600e3), tz).day;
}
export function addDays(day, n) {
    const [y, m, d] = day.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return t.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
    const [ya, ma, da] = a.split('-').map(Number);
    const [yb, mb, db] = b.split('-').map(Number);
    return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 864e5);
}
// ---------- texts (rotated) ----------
const plural = (n, one, many) => (n > 1 ? many : one);
const TEXTS = {
    streak: [
        (n) => `Ta flamme de ${n} jour${plural(n, '', 's')} s’éteint cette nuit à 2 h. Un seul puzzle suffit pour la garder 🔥`,
        (n) => `${n} jour${plural(n, '', 's')} d’affilée… Tu n’as pas encore fait ton puzzle du jour !`,
        (n) => `Ta série de ${n} jour${plural(n, '', 's')} est en jeu ce soir : un puzzle et c’est sauvé.`,
        (n) => `Psst… ta flamme (${n} j) attend son puzzle du jour.`,
    ],
    daily: [
        () => 'Tu n’as pas encore fait ton puzzle du jour. Un seul suffit pour allumer ta flamme 🔥',
        () => 'Ton puzzle du jour t’attend : deux minutes, et ta flamme s’allume.',
        () => 'Pas encore de puzzle aujourd’hui ? C’est le moment d’allumer ta flamme.',
    ],
    final: [
        () => 'Tes puzzles t’attendent au chaud. On ne t’écrira plus avant ton retour.',
    ],
};
const URL_OF = { streak: '/streak', daily: '/', final: '/' };
/**
 * Decides which notification (if any) a device gets now. Pure: returns the new meta too.
 * Rules: from 18:30 to 21:30 local time, once a day, only if no puzzle was solved today (the day turns
 * at 2 a.m.). After 7 days without opening the app: one last message, then silence until it's opened.
 */
export function decide(d, now) {
    const { state, meta } = d;
    const { minutes } = localParts(now, state.tz);
    const today = appDay(now, state.tz);
    if (state.off)
        return null;
    if (minutes < LIMITS.sendFrom || minutes >= LIMITS.sendUntil)
        return null;
    if (meta.sent.includes(today))
        return null;
    if (state.lastPlayed === today || state.streakDay === today)
        return null;
    const dueCount = state.due.filter((x) => x <= today).length;
    let kind;
    let n = 0;
    const away = meta.lastOpen ? daysBetween(meta.lastOpen, today) : 0;
    if (away >= LIMITS.silentAfterDays) {
        if (meta.final)
            return null;
        kind = 'final';
    }
    else if (state.streak > 0 && state.streakDay === addDays(today, -1)) {
        kind = 'streak';
        n = state.streak;
    }
    else
        kind = 'daily';
    const texts = TEXTS[kind];
    const idx = ((meta.text[kind] ?? -1) + 1) % texts.length;
    const lastSent = meta.sent[meta.sent.length - 1];
    // the previous reminder counts as ignored when the app wasn't opened since
    const ignoredPrev = !!lastSent && !(meta.lastOpen && meta.lastOpen >= lastSent);
    const next = {
        ...meta,
        sent: [...meta.sent, today].slice(-14),
        ignored: ignoredPrev ? meta.ignored + 1 : 0,
        final: meta.final || kind === 'final',
        text: { ...meta.text, [kind]: idx },
    };
    let body = texts[idx](n);
    if (kind !== 'final' && dueCount > 0)
        body += ` (+ ${dueCount} vieux démon${plural(dueCount, '', 's')} à affronter)`;
    // useless after the day ends (2 a.m.): don't deliver it late
    const ttl = Math.max(600, (24 * 60 + LIMITS.dayStartHour * 60 - minutes) * 60);
    return {
        kind,
        meta: next,
        ttl,
        payload: { title: 'Le Juste Coup', body, url: URL_OF[kind], tag: 'daily-reminder', badge: dueCount },
    };
}
// ---------- input validation ----------
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /^android\.googleapis\.com$/];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function parseSub(x) {
    if (!x || typeof x.endpoint !== 'string' || x.endpoint.length > 1000)
        return null;
    let u;
    try {
        u = new URL(x.endpoint);
    }
    catch {
        return null;
    }
    if (u.protocol !== 'https:' || !PUSH_HOSTS.some((r) => r.test(u.hostname)))
        return null;
    const k = x.keys;
    if (!k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100)
        return null;
    return { endpoint: x.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
}
export function parseState(x) {
    if (!x || typeof x !== 'object')
        return null;
    let tz = typeof x.tz === 'string' && x.tz.length < 64 ? x.tz : 'Europe/Paris';
    try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
    }
    catch {
        tz = 'Europe/Paris';
    }
    const day = (v) => (typeof v === 'string' && DAY.test(v) ? v : '');
    return {
        tz,
        due: Array.isArray(x.due) ? x.due.filter((v) => typeof v === 'string' && DAY.test(v)).slice(0, 60) : [],
        streak: Number.isFinite(x.streak) ? Math.max(0, Math.min(10000, Math.floor(x.streak))) : 0,
        streakDay: day(x.streakDay),
        lastPlayed: day(x.lastPlayed),
        // devices still on the old version, with both reminder kinds switched off
        off: x.errors === false && x.streakOn === false,
    };
}
export const freshMeta = () => ({ lastOpen: '', sent: [], ignored: 0, final: false, text: {} });
export async function deviceId(endpoint) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
    return [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}
// ---------- storage: Upstash Redis over REST (Vercel Marketplace sets KV_REST_API_* or UPSTASH_REDIS_REST_*) ----------
const RURL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const RTOK = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
/** Sets the VAPID identity on web-push (passed in so this file doesn't import web-push). */
export function vapid(setVapidDetails) {
    const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://le-juste-coup.vercel.app';
    setVapidDetails(process.env.VAPID_SUBJECT || site, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
}
export const configured = () => !!(RURL() && RTOK() && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export async function redis(...cmd) {
    const r = await fetch(RURL(), { method: 'POST', headers: { authorization: `Bearer ${RTOK()}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error)
        throw new Error(`redis ${cmd[0]}: ${j.error ?? r.status}`);
    return j.result;
}
export const KEY = (id) => `ljc:dev:${id}`;
export const SET = 'ljc:devs';
