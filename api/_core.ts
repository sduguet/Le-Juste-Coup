/**
 * Shared server code for review reminders: storage (Upstash Redis REST), the decision
 * "should this device get a notification today, and which one", and payload texts.
 * Files starting with "_" are not exposed as Vercel functions.
 */

export interface DeviceState {
  tz: string;
  /** Due day (YYYY-MM-DD, device local) of each missed puzzle. */
  due: string[];
  streak: number;
  /** Last day counted in the streak (today when the daily goal is met, else yesterday). */
  streakDay: string;
  lastPlayed: string;
  errors: boolean;
  streakOn: boolean;
}
export interface DeviceMeta {
  /** Last day the app synced (= was opened), in the device's time zone. */
  lastOpen: string;
  /** Days a notification was sent (most recent last, last 14 kept). */
  sent: string[];
  /** Consecutive notifications not followed by an opening. */
  ignored: number;
  /** "Last message" already sent after a week without opening. */
  final: boolean;
  /** Last text used per kind, to rotate wording. */
  text: Record<string, number>;
}
export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string } }
export interface Device { sub: PushSub; state: DeviceState; meta: DeviceMeta }
export interface Payload { title: string; body: string; url: string; tag: string; badge: number }
export type Kind = 'errors' | 'streak' | 'final';

export const LIMITS = { perWeek: 5, ignoredSlowdown: 3, slowGapDays: 3, silentAfterDays: 7, quietFrom: 21 * 60 + 30, quietTo: 8 * 60 };

// ---------- dates in a given time zone ----------
export function localParts(now: Date, tz: string) {
  let f: Intl.DateTimeFormat;
  try { f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  catch { f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export function addDays(day: string, n: number) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 864e5);
}

// ---------- texts (rotated) ----------
const TEXTS: Record<Kind, ((n: number) => string)[]> = {
  errors: [
    (n) => `${n} position${n > 1 ? 's' : ''} que tu avais ratée${n > 1 ? 's' : ''} ${n > 1 ? 'sont prêtes' : 'est prête'} à être revue${n > 1 ? 's' : ''} (${Math.max(1, Math.round(n * 0.6))} min).`,
    (n) => `C’est le bon moment pour revoir ${n > 1 ? `tes ${n} erreurs` : 'ton erreur'} : juste avant de l’oublier.`,
    (n) => `${n > 1 ? `${n} positions t’attendent` : 'Une position t’attend'}. Rejoue-${n > 1 ? 'les' : 'la'} pour ${n > 1 ? 'les' : 'la'} graver pour de bon.`,
    (n) => `Petite révision du jour : ${n} puzzle${n > 1 ? 's' : ''} raté${n > 1 ? 's' : ''} à retenter.`,
    (n) => `Tes erreurs d’avant sont de retour (${n}). Cette fois, tu sais quoi jouer ?`,
  ],
  streak: [
    (n) => `Ta flamme de ${n} jour${n > 1 ? 's' : ''} t’attend : quelques puzzles suffisent.`,
    (n) => `${n} jour${n > 1 ? 's' : ''} d’affilée… ce serait dommage de s’arrêter là.`,
    (n) => `Ta série de ${n} jour${n > 1 ? 's' : ''} est en jeu ce soir.`,
    (n) => `Un petit tour d’échiquier pour garder ta flamme (${n} j) ?`,
  ],
  final: [
    () => 'Tes positions t’attendent au chaud. On ne t’écrira plus avant ton retour.',
  ],
};
const URL_OF: Record<Kind, string> = { errors: '/review', streak: '/streak', final: '/' };

/**
 * Decides which notification (if any) a device gets now. Pure: returns the new meta too.
 * Rules: one per day at most, none if played today or during quiet hours, 5 per week max,
 * slow down after 3 ignored, one last message after 7 days without opening, then silence.
 */
export function decide(d: Device, now: Date): { payload: Payload; meta: DeviceMeta; kind: Kind } | null {
  const { state, meta } = d;
  const { day: today, minutes } = localParts(now, state.tz);
  if (minutes >= LIMITS.quietFrom || minutes < LIMITS.quietTo) return null;
  if (meta.sent.includes(today)) return null;
  if (state.lastPlayed === today) return null;
  const lastSent = meta.sent[meta.sent.length - 1];
  const dueCount = state.due.filter((x) => x <= today).length;

  let kind: Kind | null = null;
  let n = 0;
  const away = meta.lastOpen ? daysBetween(meta.lastOpen, today) : 0;
  if (away >= LIMITS.silentAfterDays) {
    if (meta.final || (!dueCount && !state.streak)) return null;
    kind = 'final';
  } else {
    if (meta.sent.filter((x) => daysBetween(x, today) < 7).length >= LIMITS.perWeek) return null;
    if (meta.ignored >= LIMITS.ignoredSlowdown && lastSent && daysBetween(lastSent, today) < LIMITS.slowGapDays) return null;
    if (state.errors && dueCount > 0) { kind = 'errors'; n = dueCount; }
    else if (state.streakOn && state.streak > 0 && state.streakDay === addDays(today, -1)) { kind = 'streak'; n = state.streak; }
  }
  if (!kind) return null;

  const texts = TEXTS[kind];
  const idx = ((meta.text[kind] ?? -1) + 1) % texts.length;
  // the previous reminder counts as ignored when the app wasn't opened since
  const ignoredPrev = !!lastSent && !(meta.lastOpen && meta.lastOpen >= lastSent);
  const next: DeviceMeta = {
    ...meta,
    sent: [...meta.sent, today].slice(-14),
    ignored: ignoredPrev ? meta.ignored + 1 : 0,
    final: meta.final || kind === 'final',
    text: { ...meta.text, [kind]: idx },
  };
  return {
    kind,
    meta: next,
    payload: { title: 'Le Juste Coup', body: texts[idx](n), url: URL_OF[kind], tag: 'daily-reminder', badge: dueCount },
  };
}

// ---------- input validation ----------
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /^android\.googleapis\.com$/];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseSub(x: any): PushSub | null {
  if (!x || typeof x.endpoint !== 'string' || x.endpoint.length > 1000) return null;
  let u: URL;
  try { u = new URL(x.endpoint); } catch { return null; }
  if (u.protocol !== 'https:' || !PUSH_HOSTS.some((r) => r.test(u.hostname))) return null;
  const k = x.keys;
  if (!k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100) return null;
  return { endpoint: x.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
}

export function parseState(x: any): DeviceState | null {
  if (!x || typeof x !== 'object') return null;
  let tz = typeof x.tz === 'string' && x.tz.length < 64 ? x.tz : 'Europe/Paris';
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = 'Europe/Paris'; }
  const day = (v: any) => (typeof v === 'string' && DAY.test(v) ? v : '');
  return {
    tz,
    due: Array.isArray(x.due) ? x.due.filter((v: any) => typeof v === 'string' && DAY.test(v)).slice(0, 60) : [],
    streak: Number.isFinite(x.streak) ? Math.max(0, Math.min(10000, Math.floor(x.streak))) : 0,
    streakDay: day(x.streakDay),
    lastPlayed: day(x.lastPlayed),
    errors: x.errors !== false,
    streakOn: x.streakOn !== false,
  };
}

export const freshMeta = (): DeviceMeta => ({ lastOpen: '', sent: [], ignored: 0, final: false, text: {} });

export async function deviceId(endpoint: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- storage: Upstash Redis over REST (Vercel Marketplace sets KV_REST_API_* or UPSTASH_REDIS_REST_*) ----------
const RURL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const RTOK = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

export const configured = () => !!(RURL() && RTOK() && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

export async function redis<T = any>(...cmd: (string | number)[]): Promise<T> {
  const r = await fetch(RURL(), { method: 'POST', headers: { authorization: `Bearer ${RTOK()}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`redis ${cmd[0]}: ${j.error ?? r.status}`);
  return j.result as T;
}

export const KEY = (id: string) => `ljc:dev:${id}`;
export const SET = 'ljc:devs';
