import { CHORD_TYPES, type Chord, makeChord } from './chords';
import { pcName } from './notes';

export interface ChromaResult {
  c: Float32Array;
  bassPc: number;
  peak: number;
}

/** Chroma-Vektor aus dem Spektrum. spec: dB-Werte (AnalyserNode.getFloatFrequencyData), binHz = sr / fftSize. */
export function chroma(spec: Float32Array, binHz: number, a4 = 440, fMin = 70, fMax = 1800): ChromaResult {
  const c = new Float32Array(12);
  const k0 = Math.max(2, Math.floor(fMin / binHz));
  const k1 = Math.min(spec.length - 2, Math.ceil(fMax / binHz));
  let peak = Number.NEGATIVE_INFINITY;
  for (let k = k0; k <= k1; k++) if ((spec[k] as number) > peak) peak = spec[k] as number;
  const floor = peak - 45;
  const peaks: { f: number; m: number }[] = [];
  for (let k = k0; k <= k1; k++) {
    const v = spec[k] as number;
    const a = spec[k - 1] as number;
    const cc = spec[k + 1] as number;
    if (v < floor || v < a || v < cc) continue;
    const d = a - 2 * v + cc;
    const f = (d ? k + (0.5 * (a - cc)) / d : k) * binHz;
    if (!Number.isFinite(f)) continue;
    peaks.push({ f, m: 10 ** ((v - peak) / 20) });
  }
  // Obertöne dämpfen: Spitze bei h·f einer stärkeren tieferen Spitze zählt kaum
  for (const p of peaks) {
    for (const q of peaks) {
      if (q.f >= p.f || q.m < p.m * 0.4) continue;
      const h = p.f / q.f;
      const hr = Math.round(h);
      if (hr >= 2 && hr <= 6 && Math.abs(h - hr) / hr < 0.012) {
        p.m *= 0.3;
        break;
      }
    }
  }
  let bassPc = -1;
  for (const { f, m } of peaks) {
    const p = 69 + 12 * Math.log2(f / a4);
    const r = Math.round(p);
    const w = Math.max(0, 1 - Math.abs(p - r) * 2.2);
    const pc = ((r % 12) + 12) % 12;
    c[pc] = (c[pc] as number) + (m * w) / Math.sqrt(f / fMin);
    if (bassPc < 0 && f < 330 && m > 0.2) bassPc = pc;
  }
  let max = 0;
  for (const x of c) max = Math.max(max, x);
  if (max > 0) for (let i = 0; i < 12; i++) c[i] = (c[i] as number) / max;
  return { c, bassPc, peak };
}

const DETECT_TYPES = (
  [
    ['', 1],
    ['m', 1],
    ['7', 0.97],
    ['m7', 0.97],
    ['maj7', 0.96],
    ['sus4', 0.93],
    ['sus2', 0.92],
    ['dim', 0.9],
    ['5', 0.86],
  ] as const
).map(([id, bias]) => ({ type: CHORD_TYPES.find((t) => t.id === id) as (typeof CHORD_TYPES)[number], bias }));

export interface ChordMatch {
  chord: Chord;
  score: number;
}

/** Vorlagenabgleich. Der Grundton wird mit der übergebenen Schreibweise (♯ oder ♭) benannt. */
export function matchChord(c: Float32Array, bassPc = -1, flats = false): ChordMatch | null {
  let best: { rootPc: number; type: (typeof CHORD_TYPES)[number]; score: number } | null = null;
  const norm = Math.sqrt(c.reduce((s, x) => s + x * x, 0)) || 1;
  for (const { type, bias } of DETECT_TYPES) {
    for (let r = 0; r < 12; r++) {
      const t = new Float32Array(12);
      type.iv.forEach((iv, k) => {
        t[(r + iv) % 12] = k === 0 ? 1.1 : iv === 7 ? 0.8 : 1;
      });
      let dot = 0;
      let tn = 0;
      for (let i = 0; i < 12; i++) {
        dot += (c[i] as number) * (t[i] as number);
        tn += (t[i] as number) ** 2;
      }
      let s = (dot / (norm * Math.sqrt(tn))) * bias;
      if (r === bassPc) s += 0.04;
      if (!best || s > best.score) best = { rootPc: r, type, score: s };
    }
  }
  if (!best) return null;
  return {
    chord: makeChord(pcName(best.rootPc, flats), best.type),
    score: best.score,
  };
}
