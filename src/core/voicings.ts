import { type Chord, chordKey, chordTones } from './chords';
import { pcName } from './notes';
import { SHAPES } from './shapes';

/** Bünde je Saite, -1 = nicht gespielt, 0 = leer. */
export type Frets = number[];

export interface Fingering {
  fingers: number[];
  barre: { fret: number; from: number; to: number } | null;
  needed: number;
}

/** Mehr Saiten lassen die Suche explodieren (Faktor ~4 je Saite). */
export const MAX_CHORD_STRINGS = 8;

export const parseShape = (s: string): Frets =>
  s.split('').map((ch) => (ch === 'x' ? -1 : Number.parseInt(ch, 10)));

export const shapeKey = (tuning: number[]) => tuning.map((m) => m % 12).join(',');
export const hasCuratedShapes = (tuning: number[]) => shapeKey(tuning) in SHAPES;

export function analyse(frets: Frets, tuning: number[], chord: Chord) {
  const tones = new Set(chordTones(chord));
  const sounding = frets.map((f, i) => (f < 0 ? null : (tuning[i] as number) + f));
  const ok = sounding.every((n) => n === null || tones.has(n % 12));
  return { ok, sounding };
}

/** Barré, wenn mehrere benachbarte Saiten im tiefsten Bund liegen und es sonst eng wird. */
export function fingering(frets: Frets): Fingering {
  const fretted = frets.map((f, i) => ({ f, i })).filter((x) => x.f > 0);
  if (!fretted.length) return { fingers: frets.map(() => 0), barre: null, needed: 0 };
  const min = Math.min(...fretted.map((x) => x.f));
  const atMin = fretted.filter((x) => x.f === min);
  let barre: Fingering['barre'] = null;
  if (atMin.length >= 2) {
    const a = (atMin[0] as { i: number }).i;
    const b = (atMin[atMin.length - 1] as { i: number }).i;
    const contiguous = frets.slice(a, b + 1).every((f) => f >= min);
    if (contiguous && fretted.length > atMin.length) barre = { fret: min, from: a, to: b };
  }
  const inBarre = (x: { f: number; i: number }) =>
    !!barre && x.f === min && x.i >= barre.from && x.i <= barre.to;
  const fingers = frets.map(() => 0);
  let next = 1;
  if (barre) {
    for (let i = barre.from; i <= barre.to; i++) if (frets[i] === min) fingers[i] = 1;
    next = 2;
  }
  const rest = fretted.filter((x) => !inBarre(x)).sort((p, q) => p.f - q.f || p.i - q.i);
  for (const x of rest) fingers[x.i] = Math.min(4, next++);
  return { fingers, barre, needed: (barre ? 1 : 0) + rest.length };
}

const MAX_FRET = 12;
/** Fensterbreite in Bünden. Die tatsächliche Spanne zwischen tiefstem und höchstem Bund ist SPAN - 1. */
const SPAN = 4;
const LIMIT = 6;
/** Höchster Bund eines Griffs: das letzte Fenster beginnt bei MAX_FRET und reicht SPAN - 1 Bünde darüber hinaus. */
const TOP_FRET = MAX_FRET + SPAN - 1;

/** Findet spielbare Griffe für jede Stimmung und jeden Akkordtyp, beste zuerst. */
export function generate(tuning: number[], chord: Chord): Frets[] {
  const n = tuning.length;
  if (n > MAX_CHORD_STRINGS) return [];
  const all = chordTones(chord);
  const fifth = (chord.rootPc + 7) % 12;
  const required = new Set(all);
  if (required.size > n && all.includes(fifth)) required.delete(fifth);
  let requiredMask = 0;
  for (const t of required) requiredMask |= 1 << t;
  const minPlayed = Math.min(n, n >= 6 ? 4 : 3);
  const results = new Map<string, number>();
  const lowest = Math.min(...tuning);

  /** Bewertet einen Griff, dessen tiefster gegriffener Bund lowFret ist (0 = nur Leersaiten). */
  function score(frets: Frets, lowFret: number, highFret: number) {
    // Billige Ausschlüsse zuerst, ohne Zwischenarrays
    let played = 0;
    let mask = 0;
    let bassMidi = Number.POSITIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      const f = frets[i] as number;
      if (f < 0) continue;
      const m = (tuning[i] as number) + f;
      played++;
      mask |= 1 << (m % 12);
      if (m < bassMidi) bassMidi = m;
    }
    if (played < minPlayed || (mask & requiredMask) !== requiredMask) return;
    const fg = fingering(frets);
    if (fg.needed > 4) return;
    const spanUsed = lowFret ? highFret - lowFret : 0;
    let s = 0;
    const bass = bassMidi % 12;
    // Quinte im Bass ist ein gängiger Umkehrungsgriff (Open-Tunings), deshalb milder bestraft als jeder andere Ton
    if (bass !== chord.rootPc) s += (n >= 6 ? 8 : 2.5) * (bass === fifth ? 0.45 : 1);
    const first = frets.findIndex((f) => f >= 0);
    const last = n - 1 - [...frets].reverse().findIndex((f) => f >= 0);
    const muteCost = n <= 4 ? 7 : 2.2;
    for (let i = 0; i < n; i++) {
      if ((frets[i] as number) < 0)
        s += i > first && i < last ? 12 : (tuning[i] as number) - lowest > 8 && i > first ? 6 : muteCost;
    }
    s += fg.needed * 0.6 + spanUsed * 0.8;
    s += lowFret * 0.45;
    s += frets.filter((f) => f === 0).length * (lowFret > 3 ? 1.5 : -0.3);
    if (fg.barre) s += 0.8;
    results.set(frets.join(','), s);
  }

  // Jeder Griff wird genau einmal gebaut: im Fenster, dessen erster Bund sein tiefster gegriffener Bund ist.
  // Griffe nur aus Leersaiten und gedämpften Saiten gehören zum ersten Fenster.
  const cur = new Array<number>(n);
  for (let base = 1; base <= TOP_FRET; base++) {
    const top = Math.min(base + SPAN - 1, TOP_FRET);
    const opts = tuning.map((open) => {
      const o = [-1];
      if (all.includes(open % 12)) o.push(0);
      for (let f = base; f <= top; f++) if (all.includes((open + f) % 12)) o.push(f);
      return o;
    });
    const rec = (i: number, low: number, high: number) => {
      if (i === n) {
        if (low === base || (low === 0 && base === 1)) score(cur, low, high);
        return;
      }
      for (const f of opts[i] as number[]) {
        cur[i] = f;
        rec(i + 1, f > 0 && (low === 0 || f < low) ? f : low, Math.max(f, high));
      }
    };
    rec(0, 0, 0);
  }
  return [...results.entries()]
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, LIMIT)
    .map(([k]) => k.split(',').map(Number));
}

const cache = new Map<string, Frets[]>();

/** Kuratierter Griff zuerst, danach berechnete. Ergebnisse werden je Stimmung und Akkord gemerkt. */
export function voicings(tuning: number[], chord: Chord): Frets[] {
  const key = `${tuning.join(',')}|${chordKey(chord)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const out: Frets[] = [];
  const lib = SHAPES[shapeKey(tuning)];
  const sym = pcName(chord.rootPc, false) + chord.type.id;
  const curated = lib?.[sym];
  if (curated) {
    const f = parseShape(curated);
    if (f.length === tuning.length && analyse(f, tuning, chord).ok) out.push(f);
  }
  for (const g of generate(tuning, chord)) {
    if (out.length >= 4) break;
    if (!out.some((o) => o.join() === g.join())) out.push(g);
  }
  if (cache.size > 500) cache.clear();
  cache.set(key, out);
  return out;
}
