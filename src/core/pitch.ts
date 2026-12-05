import { midiToFreq } from './notes';

export interface PitchResult {
  freq: number;
  clarity: number;
  rms: number;
}

let scratch = new Float32Array(0);

/**
 * Tonhöhenerkennung nach McLeod (MPM) auf einem Zeitsignal.
 * Liegt der Pegel unter minRms, endet die Analyse vor der teuren Autokorrelation.
 */
export function mpm(buf: Float32Array, sr: number, minF: number, maxF: number, minRms = 0): PitchResult {
  const n = buf.length;
  const maxLag = Math.min(n - 2, Math.ceil(sr / minF));
  const minLag = Math.max(2, Math.floor(sr / maxF));
  let rms = 0;
  for (let i = 0; i < n; i++) rms += (buf[i] as number) ** 2;
  rms = Math.sqrt(rms / n);
  if (rms < minRms) return { freq: 0, clarity: 0, rms };
  if (scratch.length < maxLag + 2) scratch = new Float32Array(maxLag + 2);
  const nsdf = scratch;
  let m = 2 * rms * rms * n;
  for (let tau = 0; tau <= maxLag + 1; tau++) {
    let acf = 0;
    for (let i = 0, L = n - tau; i < L; i++) acf += (buf[i] as number) * (buf[i + tau] as number);
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
    m -= (buf[tau] as number) ** 2 + (buf[n - 1 - tau] as number) ** 2;
  }
  const at = (i: number) => nsdf[i] as number;
  const peaks: number[] = [];
  let pos = 0;
  while (pos < maxLag && at(pos) > 0) pos++;
  while (pos < maxLag && at(pos) <= 0) pos++;
  while (pos <= maxLag) {
    let best = -1;
    let bi = -1;
    while (pos <= maxLag && at(pos) > 0) {
      if (at(pos) > best) {
        best = at(pos);
        bi = pos;
      }
      pos++;
    }
    if (bi > 0) peaks.push(bi);
    while (pos <= maxLag && at(pos) <= 0) pos++;
  }
  let top = 0;
  for (const p of peaks) if (p >= minLag && at(p) > top) top = at(p);
  const k = peaks.find((p) => p >= minLag && at(p) >= 0.88 * top);
  if (k === undefined) return { freq: 0, clarity: 0, rms };
  const a = at(k - 1);
  const b = at(k);
  const c = at(k + 1);
  const d = a - 2 * b + c;
  const shift = d !== 0 ? (0.5 * (a - c)) / d : 0;
  const clarity = d !== 0 ? b - 0.25 * (a - c) * shift : b;
  return { freq: sr / (k + shift), clarity: Math.min(1, clarity), rms };
}

export interface AnalysisPlan {
  minF: number;
  maxF: number;
  decimate: number;
  n: number;
  fftSize: number;
  esr: number;
}

/** Analyse-Parameter automatisch aus dem Tonumfang der Stimmung ableiten. */
export function analysisPlan(tuning: number[], sr: number, a4 = 440): AnalysisPlan {
  const lo = midiToFreq(Math.min(...tuning), a4);
  const hi = midiToFreq(Math.max(...tuning), a4);
  const minF = lo * 0.7;
  const maxF = hi * 1.6;
  const decimate = Math.max(1, Math.floor(sr / (maxF * 40)));
  const esr = sr / decimate;
  let n = 512;
  while (n < 2.5 * (esr / minF)) n *= 2;
  let fft = 32;
  while (fft < n * decimate) fft *= 2;
  return { minF, maxF, decimate, n, fftSize: Math.min(32768, fft), esr };
}

export function decimateInto(src: Float32Array, dst: Float32Array, d: number): Float32Array {
  if (d === 1) {
    dst.set(src.subarray(src.length - dst.length));
    return dst;
  }
  const off = src.length - dst.length * d;
  for (let i = 0; i < dst.length; i++) {
    let s = 0;
    for (let j = 0; j < d; j++) s += src[off + i * d + j] as number;
    dst[i] = s / d;
  }
  return dst;
}
