import { audioContext } from './context';

export type MicFailure = 'unsupported' | 'denied' | 'failed';
export type MicResult = { ok: true } | { ok: false; reason: MicFailure };

const users = new Set<string>();
let stream: MediaStream | null = null;
let source: MediaStreamAudioSourceNode | null = null;
let starting: Promise<MicResult> | null = null;
const lostListeners = new Set<() => void>();

/** Meldet, wenn das Mikrofon von außen wegfällt (Gerät abgezogen, Berechtigung entzogen, Anruf). */
export const onMicLost = (fn: () => void) => {
  lostListeners.add(fn);
  return () => lostListeners.delete(fn);
};

function teardown() {
  source?.disconnect();
  source = null;
  for (const t of stream?.getTracks() ?? []) t.stop();
  stream = null;
}

async function open(): Promise<MicResult> {
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: 'unsupported' };
  try {
    const ac = audioContext();
    await ac.resume();
    // Ohne Entzerrung und Rauschfilter, sonst verfälscht der Browser den Ton
    const s = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    if (users.size === 0) {
      for (const t of s.getTracks()) t.stop();
      return { ok: true };
    }
    stream = s;
    source = ac.createMediaStreamSource(s);
    for (const t of s.getTracks()) {
      t.addEventListener('ended', () => {
        teardown();
        for (const fn of lostListeners) fn();
      });
    }
    return { ok: true };
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    return {
      ok: false,
      reason: name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'failed',
    };
  }
}

export async function acquireMic(user: string): Promise<MicResult> {
  users.add(user);
  if (stream) return { ok: true };
  starting ??= open().finally(() => {
    starting = null;
  });
  const res = await starting;
  if (!res.ok) users.delete(user);
  return res;
}

export function releaseMic(user: string) {
  users.delete(user);
  if (users.size === 0 && stream) {
    teardown();
  }
}

export interface MicTap {
  analyser: AnalyserNode;
  dispose(): void;
}

/** Hängt einen Analyser ans laufende Mikrofon. Null, wenn es nicht läuft. */
export function tapMic(fftSize: number, smoothing = 0): MicTap | null {
  if (!source) return null;
  const analyser = audioContext().createAnalyser();
  analyser.fftSize = fftSize;
  analyser.smoothingTimeConstant = smoothing;
  const src = source;
  src.connect(analyser);
  return {
    analyser,
    dispose() {
      try {
        src.disconnect(analyser);
      } catch {
        /* Quelle bereits abgebaut */
      }
    },
  };
}
