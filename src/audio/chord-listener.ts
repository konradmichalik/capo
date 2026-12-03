import { type Chord, chordKey, chordTones, chroma, matchChord } from '../core';

export interface ListenFrame {
  /** Stärke je Tonklasse 0 bis 1. */
  bars: number[];
  rootPc: number;
  tones: number[];
  /** Neu bestätigter Akkord, sonst null. */
  detected: { chord: Chord; score: number } | null;
}

const SILENCE_DB = -68;
const MIN_SCORE = 0.82;
const CONFIRMATIONS = 4;
const MIN_INTERVAL_MS = 80;

/** Erkennt Akkorde aus dem Spektrum und bestätigt einen Treffer erst nach mehreren gleichen Messungen. */
export class ChordListener {
  private spec: Float32Array<ArrayBuffer>;
  private smooth = new Float32Array(12);
  private last = 0;
  private candidate = '';
  private count = 0;
  private shown = '';

  constructor(
    private readonly analyser: AnalyserNode,
    private readonly a4: () => number,
    private readonly flats: () => boolean,
  ) {
    this.spec = new Float32Array(analyser.frequencyBinCount);
  }

  poll(now: number): ListenFrame | null {
    if (now - this.last < MIN_INTERVAL_MS) return null;
    this.last = now;
    this.analyser.getFloatFrequencyData(this.spec);
    const { c, bassPc, peak } = chroma(
      this.spec,
      this.analyser.context.sampleRate / this.analyser.fftSize,
      this.a4(),
    );
    if (peak < SILENCE_DB) {
      this.smooth = this.smooth.map((x) => x * 0.8);
      this.count = 0;
      this.shown = '';
      return { bars: [...this.smooth], rootPc: -1, tones: [], detected: null };
    }
    this.smooth = this.smooth.map((x, i) => x * 0.55 + (c[i] as number) * 0.45);
    const m = matchChord(this.smooth, bassPc, this.flats());
    if (!m) return null;
    const frame: ListenFrame = {
      bars: [...this.smooth],
      rootPc: m.chord.rootPc,
      tones: chordTones(m.chord),
      detected: null,
    };
    if (m.score < MIN_SCORE) {
      this.count = 0;
      return frame;
    }
    const key = chordKey(m.chord);
    if (key === this.candidate) this.count++;
    else {
      this.candidate = key;
      this.count = 1;
    }
    if (this.count >= CONFIRMATIONS && key !== this.shown) {
      this.shown = key;
      frame.detected = { chord: m.chord, score: m.score };
    }
    return frame;
  }
}
