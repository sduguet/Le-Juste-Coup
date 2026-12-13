import { afterEach, describe, expect, it, vi } from 'vitest';

function setup(supported = true) {
  const sentinels: { released: boolean; release: () => Promise<void> }[] = [];
  const request = vi.fn(async () => {
    const s = { released: false, release: async () => { s.released = true; } };
    sentinels.push(s);
    return s;
  });
  const listeners: Record<string, () => void> = {};
  const doc = {
    visibilityState: 'visible',
    addEventListener: (t: string, fn: () => void) => { listeners[t] = fn; },
  };
  vi.stubGlobal('navigator', supported ? { wakeLock: { request } } : {});
  vi.stubGlobal('document', doc);
  return { request, sentinels, doc, listeners };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('wakelock', () => {
  it('holds the lock while a board is shown and releases after the last one', async () => {
    const { request, sentinels } = setup();
    const { holdScreenAwake } = await import('../src/lib/wakelock');
    const a = holdScreenAwake();
    const b = holdScreenAwake();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    a();
    expect(sentinels[0].released).toBe(false);
    b();
    await flush();
    expect(sentinels[0].released).toBe(true);
  });

  it('re-acquires when the page becomes visible again', async () => {
    const { request, sentinels, doc, listeners } = setup();
    const { holdScreenAwake } = await import('../src/lib/wakelock');
    const rel = holdScreenAwake();
    await flush();
    sentinels[0].released = true; // browser dropped it when hidden
    doc.visibilityState = 'visible';
    listeners.visibilitychange();
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
    rel();
  });

  it('is a no-op when unsupported', async () => {
    setup(false);
    const { holdScreenAwake } = await import('../src/lib/wakelock');
    expect(() => holdScreenAwake()()).not.toThrow();
  });
});
