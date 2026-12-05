import { type AnalysisPlan, analysisPlan, decimateInto, freqToMidi, mpm } from '../core';
import type { MicTap } from './mic';

export type PitchReading =
  | { kind: 'pitch'; midi: number; freq: number }
  | { kind: 'idle' }
  | { kind: 'none' };

/** Nur ein Boden gegen digitale Stille (−60 dBFS). Ob ein Ton vorliegt, entscheidet die Clarity. */
const MIN_RMS = 0.001;
/** Schwelle, um einen neuen Ton zu erfassen. */
const MIN_CLARITY = 0.86;
/** Niedrigere Schwelle, solange ein Ton verfolgt wird, damit eine ausklingende Saite nicht abreißt. */
const HOLD_CLARITY = 0.8;
/** Tiefpass bei einem Vielfachen der höchsten erwarteten Frequenz: genug Obertöne, aber kein Rauschen darüber. */
const LOWPASS_FACTOR = 4;
const SILENT_POLLS_UNTIL_IDLE = 12;
const MIN_INTERVAL_MS = 35;

const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] as number;

/** Liest Tonhöhen vom Analyser, glättet über die letzten Messungen und meldet Stille. */
export class PitchTracker {
  private plan: AnalysisPlan;
  private raw: Float32Array<ArrayBuffer>;
  private buf: Float32Array<ArrayBuffer>;
  private hist: number[] = [];
  private silent = 0;
  private last = 0;
  private signal = false;

  private readonly analyser: AnalyserNode;

  constructor(
    private readonly tap: MicTap,
    tuning: number[],
    private a4: number,
  ) {
    this.analyser = tap.analyser;
    this.plan = analysisPlan(tuning, this.analyser.context.sampleRate, a4);
    this.raw = new Float32Array(0);
    this.buf = new Float32Array(0);
    this.apply();
  }

  reconfigure(tuning: number[], a4: number) {
    this.a4 = a4;
    this.plan = analysisPlan(tuning, this.analyser.context.sampleRate, a4);
    this.apply();
  }

  private apply() {
    this.analyser.fftSize = this.plan.fftSize;
    this.tap.setBand(this.plan.minF, this.plan.maxF * LOWPASS_FACTOR);
    this.raw = new Float32Array(this.plan.fftSize);
    this.buf = new Float32Array(this.plan.n);
    this.reset();
  }

  reset() {
    this.hist = [];
    this.silent = 0;
    this.signal = false;
  }

  /** Aufruf pro Frame. Liefert 'none', solange nichts Neues vorliegt. */
  poll(now: number): PitchReading {
    if (now - this.last < MIN_INTERVAL_MS) return { kind: 'none' };
    this.last = now;
    this.analyser.getFloatTimeDomainData(this.raw);
    decimateInto(this.raw, this.buf, this.plan.decimate);
    const r = mpm(this.buf, this.plan.esr, this.plan.minF, this.plan.maxF, MIN_RMS);
    if (r.clarity < (this.signal ? HOLD_CLARITY : MIN_CLARITY) || !r.freq) {
      if (++this.silent > SILENT_POLLS_UNTIL_IDLE && this.signal) {
        this.reset();
        return { kind: 'idle' };
      }
      return { kind: 'none' };
    }
    this.silent = 0;
    const v = freqToMidi(r.freq, this.a4);
    if (this.hist.length && Math.abs(v - median(this.hist)) > 0.7) this.hist = [];
    this.hist.push(v);
    if (this.hist.length > 5) this.hist.shift();
    if (this.hist.length < 2) return { kind: 'none' };
    this.signal = true;
    return { kind: 'pitch', midi: median(this.hist), freq: r.freq };
  }
}
