import { describe, expect, it } from 'vitest';
import {
  analysisPlan,
  chroma,
  clampBpm,
  decimateInto,
  INSTRUMENTS,
  internalSymbol,
  matchChord,
  midiToFreq,
  mpm,
  noteName,
  parseShape,
  parseTuning,
  SHAPES,
  swingDirection,
  tempoName,
  voicings,
} from '../src/core';
import { mustParse } from './helpers';

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    const wr = Math.cos(a);
    const wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const u = i + k;
        const v = i + k + len / 2;
        const vr = (re[v] as number) * cr - (im[v] as number) * ci;
        const vi = (re[v] as number) * ci + (im[v] as number) * cr;
        re[v] = (re[u] as number) - vr;
        im[v] = (im[u] as number) - vi;
        re[u] = (re[u] as number) + vr;
        im[u] = (im[u] as number) + vi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

const SR = 48000;
const N = 16384;

function spectrum(freqs: number[]): Float32Array {
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (const f of freqs) {
      for (let h = 1; h <= 8; h++) {
        const fh = f * h * (1 + 0.0003 * h * h);
        if (fh < SR / 2) s += 0.6 ** (h - 1) * Math.sin((2 * Math.PI * fh * i) / SR);
      }
    }
    re[i] = 0.05 * s * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  }
  fft(re, im);
  const out = new Float32Array(N / 2);
  for (let k = 0; k < N / 2; k++)
    out[k] = 20 * Math.log10(Math.hypot(re[k] as number, im[k] as number) / N + 1e-12);
  return out;
}

describe('Tonhöhe (MPM)', () => {
  const profiles = [
    [1, 0.5, 0.3, 0.2],
    [0.5, 1, 0.4, 0.2],
    [0.4, 0.6, 1, 0.3],
  ];
  it.each([44100, 48000])(
    'jede Saite jeder Stimmung auf < 3 ct genau bei %i Hz',
    (sr) => {
      for (const inst of INSTRUMENTS) {
        for (const t of inst.tunings) {
          const tun = parseTuning(t.notes) as number[];
          const plan = analysisPlan(tun, sr);
          for (const m of tun) {
            for (const harm of profiles) {
              for (const cents of [-30, 0, 25]) {
                const f = midiToFreq(m + cents / 100);
                const raw = new Float32Array(plan.fftSize);
                for (let i = 0; i < raw.length; i++) {
                  let s = 0;
                  harm.forEach((a, h) => {
                    s += a * Math.sin((2 * Math.PI * f * (h + 1) * i) / sr);
                  });
                  raw[i] = 0.2 * s;
                }
                const buf = decimateInto(raw, new Float32Array(plan.n), plan.decimate);
                const r = mpm(buf, plan.esr, plan.minF, plan.maxF);
                const err = 1200 * Math.log2(r.freq / f);
                expect(Math.abs(err), `${t.id} ${noteName(m)} ${cents}ct`).toBeLessThan(3);
                expect(r.clarity).toBeGreaterThan(0.86);
              }
            }
          }
        }
      }
    },
    60000,
  );
});

/** Reproduzierbares, annähernd normalverteiltes Rauschen. */
function noise(seed: number) {
  let x = seed;
  const u = () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 2 ** 32 - 0.5;
  };
  return () => (u() + u() + u() + u()) * Math.sqrt(3);
}

const dbfs = (db: number) => 10 ** (db / 20);

describe('Empfindlichkeit', () => {
  const sr = 48000;
  const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] as number;

  it.each(['guitar', 'ukulele', 'bass'])(
    'erkennt leise Saiten (−54 dBFS) über Grundrauschen (−70 dBFS): %s',
    (id) => {
      const inst = INSTRUMENTS.find((i) => i.id === id) as (typeof INSTRUMENTS)[number];
      const tun = parseTuning((inst.tunings[0] as { notes: string }).notes) as number[];
      const plan = analysisPlan(tun, sr);
      const rnd = noise(11);
      for (const m of tun) {
        const f = midiToFreq(m);
        const readings: number[] = [];
        for (let k = 0; k < 5; k++) {
          const raw = new Float32Array(plan.fftSize);
          let power = 0;
          for (let i = 0; i < raw.length; i++) {
            const t = (2 * Math.PI * f * (i + k * 1000)) / sr;
            raw[i] = Math.sin(t) + 0.5 * Math.sin(2 * t) + 0.3 * Math.sin(3 * t);
            power += (raw[i] as number) ** 2;
          }
          const gain = dbfs(-54) / Math.sqrt(power / raw.length);
          for (let i = 0; i < raw.length; i++) raw[i] = (raw[i] as number) * gain + rnd() * dbfs(-70);
          const r = mpm(
            decimateInto(raw, new Float32Array(plan.n), plan.decimate),
            plan.esr,
            plan.minF,
            plan.maxF,
            0.001,
          );
          if (r.clarity > 0.86) readings.push(r.freq);
        }
        expect(readings.length, noteName(m)).toBeGreaterThanOrEqual(4);
        expect(Math.abs(1200 * Math.log2(median(readings) / f)), noteName(m)).toBeLessThan(3);
      }
    },
  );

  it('meldet bei reinem Rauschen keinen Ton', () => {
    const rnd = noise(3);
    for (const inst of INSTRUMENTS) {
      for (const t of inst.tunings) {
        const plan = analysisPlan(parseTuning(t.notes) as number[], sr);
        for (const db of [-60, -50, -40]) {
          const raw = new Float32Array(plan.fftSize).map(() => rnd() * dbfs(db));
          const r = mpm(
            decimateInto(raw, new Float32Array(plan.n), plan.decimate),
            plan.esr,
            plan.minF,
            plan.maxF,
            0.001,
          );
          expect(r.clarity, `${t.id} ${db} dBFS`).toBeLessThan(0.86);
        }
      }
    }
  });

  it('bricht bei Stille vor der Analyse ab', () => {
    const buf = new Float32Array(1024).map((_, i) => 0.0005 * Math.sin(i / 5));
    const r = mpm(buf, sr, 60, 600, 0.001);
    expect(r).toEqual({ freq: 0, clarity: 0, rms: expect.closeTo(0.0005 / Math.SQRT2, 5) });
    expect(mpm(buf, sr, 60, 600).clarity).toBeGreaterThan(0.86);
  });
});

describe('Akkorderkennung', () => {
  it('erkennt mindestens 90 % der kuratierten Gitarren- und Ukulele-Griffe', () => {
    const detectable = new Set(['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', '5']);
    let ok = 0;
    let total = 0;
    for (const [key, lib] of Object.entries(SHAPES)) {
      const tun = parseTuning(key === '4,9,2,7,11,4' ? 'E2 A2 D3 G3 B3 E4' : 'G4 C4 E4 A4') as number[];
      for (const [name, shape] of Object.entries(lib)) {
        const chord = mustParse(name);
        if (!detectable.has(chord.type.id)) continue;
        const freqs = parseShape(shape).flatMap((f, i) =>
          f < 0 ? [] : [midiToFreq((tun[i] as number) + f)],
        );
        const { c, bassPc } = chroma(spectrum(freqs), SR / N);
        const m = matchChord(c, bassPc);
        total++;
        if (m && internalSymbol(m.chord) === internalSymbol(chord)) ok++;
      }
    }
    expect(ok / total).toBeGreaterThan(0.9);
  }, 60000);

  it('erkennt alle zwölf Dur- und Moll-Akkorde aus erzeugten Griffen', () => {
    const tun = parseTuning('E2 A2 D3 G3 B3 E4') as number[];
    for (const id of ['', 'm']) {
      for (let r = 0; r < 12; r++) {
        const c = mustParse(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][r] + id);
        const v = voicings(tun, c)[0] as number[];
        const freqs = v.flatMap((f, i) => (f < 0 ? [] : [midiToFreq((tun[i] as number) + f)]));
        const { c: ch, bassPc } = chroma(spectrum(freqs), SR / N);
        const m = matchChord(ch, bassPc);
        expect(m && internalSymbol(m.chord), `${internalSymbol(c)}`).toBe(internalSymbol(c));
      }
    }
  }, 60000);

  it('benennt erkannte Akkorde mit der gewählten Schreibweise', () => {
    const f = [57, 60, 64].map((m) => midiToFreq(m));
    const { c, bassPc } = chroma(spectrum(f), SR / N);
    expect(
      internalSymbol((matchChord(c, bassPc, true) as NonNullable<ReturnType<typeof matchChord>>).chord),
    ).toBe('Am');
  });

  it('liefert bei Rauschen keinen Treffer über der App-Schwelle', () => {
    const noise = new Float32Array(N / 2).map((_, i) => -90 + ((i * 7919) % 10));
    const r = chroma(noise, SR / N);
    expect(r.peak).toBeLessThan(-68);
  });
});

describe('Metronom-Helfer', () => {
  it('Pendel wechselt bei jedem Schlag die Richtung, auch bei ungeraden Takten (Regression 3/4)', () => {
    const dirs = Array.from({ length: 9 }, (_, i) => swingDirection(i));
    for (let i = 1; i < dirs.length; i++) expect(dirs[i]).not.toBe(dirs[i - 1]);
  });

  it('Tempo wird begrenzt und benannt', () => {
    expect(clampBpm(5)).toBe(30);
    expect(clampBpm(999)).toBe(240);
    expect(tempoName(96)).toBe('Andante');
    expect(tempoName(240)).toBe('Prestissimo');
  });
});
