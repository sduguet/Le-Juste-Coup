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
    /** Last day counted in the daily flame (today when a puzzle was solved today, else yesterday). */
    streakDay: string;
    /** Last day with a solved puzzle (days turn at 2 a.m.). */
    lastPlayed: string;
    /** Old app version with every reminder kind off. */
    off?: boolean;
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
export interface PushSub {
    endpoint: string;
    keys: {
        p256dh: string;
        auth: string;
    };
}
export interface Device {
    sub: PushSub;
    state: DeviceState;
    meta: DeviceMeta;
}
export interface Payload {
    title: string;
    body: string;
    url: string;
    tag: string;
    badge: number;
}
export type Kind = 'streak' | 'daily' | 'final';
export declare const LIMITS: {
    sendFrom: number;
    sendUntil: number;
    silentAfterDays: number;
    dayStartHour: number;
};
export declare function localParts(now: Date, tz: string): {
    day: string;
    minutes: number;
};
/** Day of the app in that time zone (it turns at 2 a.m.). */
export declare function appDay(now: Date, tz: string): string;
export declare function addDays(day: string, n: number): string;
export declare function daysBetween(a: string, b: string): number;
/**
 * Decides which notification (if any) a device gets now. Pure: returns the new meta too.
 * Rules: from 18:30 to 21:30 local time, once a day, only if no puzzle was solved today (the day turns
 * at 2 a.m.). After 7 days without opening the app: one last message, then silence until it's opened.
 */
export declare function decide(d: Device, now: Date): {
    payload: Payload;
    meta: DeviceMeta;
    kind: Kind;
    /** Seconds the push service may keep it (until the day ends at 2 a.m.). */
    ttl: number;
} | null;
export declare function parseSub(x: any): PushSub | null;
export declare function parseState(x: any): DeviceState | null;
export declare const freshMeta: () => DeviceMeta;
export declare function deviceId(endpoint: string): Promise<string>;
export declare const configured: () => boolean;
export declare function redis<T = any>(...cmd: (string | number)[]): Promise<T>;
export declare const KEY: (id: string) => string;
export declare const SET = "ljc:devs";
/** Sets the VAPID identity on web-push. */
export declare function vapid(setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void): void;
