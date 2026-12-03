import { audioContext } from './context';
import { click } from './synth';

export interface BeatEvent {
  time: number;
  /** Position im Takt. */
  beat: number;
  /** Laufender Zähler seit dem Start, für die Pendelrichtung. */
  tick: number;
}

const LOOKAHEAD = 0.12;
const INTERVAL_MS = 25;

/** Planer mit Vorlauf: Klicks werden knapp im Voraus auf der Audio-Uhr eingeplant. */
export function createMetronome(getBpm: () => number, getBeats: () => number) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let next = 0;
  let beat = 0;
  let tick = 0;
  let queue: BeatEvent[] = [];
  let starting = false;
  let stopRequested = false;

  const accent = (b: number): 0 | 1 | 2 => (b === 0 ? 2 : getBeats() === 6 && b === 3 ? 1 : 0);

  function schedule() {
    const ac = audioContext();
    while (next < ac.currentTime + LOOKAHEAD) {
      click(next, accent(beat));
      queue.push({ time: next, beat, tick });
      next += 60 / getBpm();
      beat = (beat + 1) % getBeats();
      tick++;
    }
  }

  return {
    get running() {
      return timer !== null;
    },
    async start() {
      if (timer || starting) return;
      starting = true;
      stopRequested = false;
      try {
        const ac = audioContext();
        await ac.resume();
        if (stopRequested) return;
        beat = 0;
        tick = 0;
        queue = [];
        next = ac.currentTime + 0.08;
        timer = setInterval(schedule, INTERVAL_MS);
        schedule();
      } finally {
        starting = false;
      }
    },
    get busy() {
      return starting;
    },
    stop() {
      if (starting) stopRequested = true;
      if (timer) clearInterval(timer);
      timer = null;
      queue = [];
    },
    resetBeat() {
      beat = 0;
    },
    due(): BeatEvent[] {
      if (!queue.length) return [];
      const now = audioContext().currentTime;
      const out = queue.filter((e) => e.time <= now);
      if (out.length) queue = queue.filter((e) => e.time > now);
      return out;
    },
  };
}

export type Metronome = ReturnType<typeof createMetronome>;
