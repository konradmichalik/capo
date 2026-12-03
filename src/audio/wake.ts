const owners = new Set<string>();
let lock: WakeLockSentinel | null = null;
let requesting = false;

async function acquire() {
  if (lock || requesting || owners.size === 0 || document.hidden) return;
  requesting = true;
  try {
    const l = await navigator.wakeLock?.request('screen');
    if (!l) return;
    // Zwischenzeitlich kann der letzte Besitzer gegangen sein: dann sofort wieder freigeben
    if (owners.size === 0 || document.hidden) {
      await l.release();
      return;
    }
    lock = l;
    l.addEventListener('release', () => {
      if (lock === l) lock = null;
    });
  } catch {
    lock = null;
  } finally {
    requesting = false;
  }
}

export function wantWake(owner: string) {
  owners.add(owner);
  void acquire();
}

export function dropWake(owner: string) {
  owners.delete(owner);
  if (owners.size === 0) {
    void lock?.release().catch(() => {});
    lock = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void acquire();
});
