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
export type Kind = 'errors' | 'streak' | 'final';
export declare const LIMITS: {
    perWeek: number;
    ignoredSlowdown: number;
    slowGapDays: number;
    silentAfterDays: number;
    quietFrom: number;
    quietTo: number;
};
export declare function localParts(now: Date, tz: string): {
    day: string;
    minutes: number;
};
export declare function addDays(day: string, n: number): string;
export declare function daysBetween(a: string, b: string): number;
/**
 * Decides which notification (if any) a device gets now. Pure: returns the new meta too.
 * Rules: one per day at most, none if played today or during quiet hours, 5 per week max,
 * slow down after 3 ignored, one last message after 7 days without opening, then silence.
 */
export declare function decide(d: Device, now: Date): {
    payload: Payload;
    meta: DeviceMeta;
    kind: Kind;
} | null;
export declare function parseSub(x: any): PushSub | null;
export declare function parseState(x: any): DeviceState | null;
export declare const freshMeta: () => DeviceMeta;
export declare function deviceId(endpoint: string): Promise<string>;
export declare const configured: () => boolean;
export declare function redis<T = any>(...cmd: (string | number)[]): Promise<T>;
export declare const KEY: (id: string) => string;
export declare const SET = "ljc:devs";
