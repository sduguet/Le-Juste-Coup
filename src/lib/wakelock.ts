// Keeps the screen awake while at least one chessboard is shown (mobile).
// Uses the Screen Wake Lock API; silently does nothing where unsupported.

interface Sentinel { released: boolean; release(): Promise<void> }
interface WakeLockNav { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } }

let holders = 0;
let sentinel: Sentinel | null = null;
let pending = false;
let listening = false;

function nav(): WakeLockNav | null {
  return typeof navigator !== 'undefined' ? (navigator as unknown as WakeLockNav) : null;
}

async function acquire(): Promise<void> {
  const wl = nav()?.wakeLock;
  if (!wl || pending || holders === 0) return;
  if (sentinel && !sentinel.released) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  pending = true;
  try {
    const s = await wl.request('screen');
    if (holders === 0) void s.release().catch(() => {});
    else sentinel = s;
  } catch {
    // denied (battery saver, not visible…): ignore
  } finally {
    pending = false;
  }
}

function onVisibility() {
  // the browser drops the lock when the page is hidden: take it back on return
  if (document.visibilityState === 'visible') void acquire();
}

/** Call when a board mounts; returns the matching release function. */
export function holdScreenAwake(): () => void {
  if (!nav()?.wakeLock) return () => {};
  holders++;
  if (!listening && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
    listening = true;
  }
  void acquire();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holders = Math.max(0, holders - 1);
    if (holders === 0 && sentinel) {
      const s = sentinel;
      sentinel = null;
      void s.release().catch(() => {});
    }
  };
}
