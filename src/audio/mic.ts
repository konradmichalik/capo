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

/** Hat der Browser die Freigabe schon erteilt, ohne zu fragen? Ohne Permissions API gilt: nein. */
export async function micAllowed(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' });
    return status.state === 'granted';
  } catch {
    return false;
  }
}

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
    // Nicht abwarten: Ohne Nutzergeste bleibt resume() hängen, app.ts setzt es beim ersten Tipp fort
    ac.resume().catch(() => undefined);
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
  /** Begrenzt das Signal vor dem Analyser auf low bis high Hz. Ohne `band` beim Anlegen wirkungslos. */
  setBand(low: number, high: number): void;
  dispose(): void;
}

export interface TapOptions {
  /** Analyser-Größe. Wer sie später selbst setzt, lässt sie weg. */
  fftSize?: number;
  smoothing?: number;
  /** Hoch- und Tiefpass vor dem Analyser: Rumpeln und Rauschen außerhalb des Tonumfangs senken sonst die Clarity. */
  band?: boolean;
}

/** Hängt einen Analyser ans laufende Mikrofon, optional über einen Bandpass. Null, wenn es nicht läuft. */
export function tapMic({ fftSize = 2048, smoothing = 0, band = false }: TapOptions = {}): MicTap | null {
  if (!source) return null;
  const ac = audioContext();
  const analyser = ac.createAnalyser();
  analyser.fftSize = fftSize;
  analyser.smoothingTimeConstant = smoothing;
  const src = source;
  let hp: BiquadFilterNode | null = null;
  let lp: BiquadFilterNode | null = null;
  if (band) {
    hp = new BiquadFilterNode(ac, { type: 'highpass', Q: Math.SQRT1_2 });
    lp = new BiquadFilterNode(ac, { type: 'lowpass', Q: Math.SQRT1_2 });
    src.connect(hp).connect(lp).connect(analyser);
  } else {
    src.connect(analyser);
  }
  const head = hp ?? analyser;
  return {
    analyser,
    setBand(low, high) {
      if (!hp || !lp) return;
      const nyquist = ac.sampleRate / 2;
      hp.frequency.value = low;
      lp.frequency.value = Math.min(high, nyquist * 0.9);
    },
    dispose() {
      try {
        src.disconnect(head);
      } catch {
        /* Quelle bereits abgebaut */
      }
      hp?.disconnect();
      lp?.disconnect();
    },
  };
}
