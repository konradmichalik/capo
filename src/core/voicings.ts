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

/** Findet spielbare Griffe für jede Stimmung und jeden Akkordtyp, beste zuerst. */
export function generate(tuning: number[], chord: Chord): Frets[] {
  const n = tuning.length;
  if (n > MAX_CHORD_STRINGS) return [];
  const all = chordTones(chord);
  const fifth = (chord.rootPc + 7) % 12;
  const required = new Set(all);
  if (required.size > n && all.includes(fifth)) required.delete(fifth);
  const results = new Map<string, number>();
  const lowest = Math.min(...tuning);

  function score(frets: Frets) {
    const sound = frets.map((f, i) => (f < 0 ? null : (tuning[i] as number) + f));
    const played = sound.filter((x): x is number => x !== null);
    if (played.length < Math.min(n, n >= 6 ? 4 : 3)) return;
    const pcs = new Set(played.map((x) => x % 12));
    for (const t of required) if (!pcs.has(t)) return;
    const fr = frets.filter((f) => f > 0);
    const spanUsed = fr.length ? Math.max(...fr) - Math.min(...fr) : 0;
    if (spanUsed > SPAN - 1) return;
    const fg = fingering(frets);
    if (fg.needed > 4) return;
    let s = 0;
    const bass = Math.min(...played) % 12;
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
    const lowFret = fr.length ? Math.min(...fr) : 0;
    s += lowFret * 0.45;
    s += frets.filter((f) => f === 0).length * (lowFret > 3 ? 1.5 : -0.3);
    if (fg.barre) s += 0.8;
    const key = frets.join(',');
    const prev = results.get(key);
    if (prev === undefined || prev > s) results.set(key, s);
  }

  for (let base = 0; base <= MAX_FRET; base++) {
    const opts = tuning.map((open) => {
      const o = [-1];
      if (all.includes(open % 12)) o.push(0);
      for (let f = Math.max(1, base); f < base + SPAN; f++) if (all.includes((open + f) % 12)) o.push(f);
      return o;
    });
    const cur = new Array<number>(n);
    const rec = (i: number) => {
      if (i === n) return score(cur.slice());
      for (const f of opts[i] as number[]) {
        cur[i] = f;
        rec(i + 1);
      }
    };
    rec(0);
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
