type AudioContextCtor = typeof AudioContext;

let ctx: AudioContext | null = null;

/** Ein gemeinsamer AudioContext für Mikrofon, Synth und Metronom. */
export function audioContext(): AudioContext {
  if (!ctx) {
    const Ctor: AudioContextCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: AudioContextCtor }).webkitAudioContext;
    ctx = new Ctor();
  }
  return ctx;
}

export const existingContext = () => ctx;
