export const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export const LETTER_PC = [0, 2, 4, 5, 7, 9, 11] as const;

export interface ParseOptions {
  /** Deutsche Schreibweise: "B" meint B-flat, "H" meint B. Intern wird immer englisch gespeichert. */
  german?: boolean;
}

export interface Spelling {
  flats: boolean;
  german: boolean;
}

/** Trennt eine Notenliste an Leerzeichen und Kommas. */
const tokens = (str: string) =>
  String(str)
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);

const NOTE_RE = /^([A-Ga-gHh])([#♯b♭]?)(-?\d)$/;
const LETTER_RE = /^([A-Ga-gHh])([#♯b♭]?)$/;

export interface ParsedLetter {
  letter: number;
  acc: number;
}

/** Zerlegt Buchstabe und Vorzeichen. In deutscher Schreibweise ist "B" ohne Vorzeichen ein B-flat. */
export function parseLetter(l: string, accStr: string, german = false): ParsedLetter {
  const up = l.toUpperCase();
  let acc = accStr === '#' || accStr === '♯' ? 1 : accStr ? -1 : 0;
  let letterName = up;
  if (up === 'H') letterName = 'B';
  else if (up === 'B' && german && !accStr) acc = -1;
  return { letter: LETTERS.indexOf(letterName as (typeof LETTERS)[number]), acc };
}

/** Tonklasse 0 bis 11, auch für negative Werte. */
export const wrapPc = (n: number) => ((n % 12) + 12) % 12;
/** Oktave in wissenschaftlicher Notation: MIDI 60 ist C4. */
export const octaveOf = (midi: number) => Math.floor(midi / 12) - 1;
export const letterPc = (p: ParsedLetter) => wrapPc((LETTER_PC[p.letter] ?? 0) + p.acc);

export function parseNote(s: string, opts: ParseOptions = {}): number | null {
  const m = NOTE_RE.exec(String(s).trim());
  if (!m) return null;
  const p = parseLetter(m[1] as string, m[2] as string, opts.german);
  const base = (LETTER_PC[p.letter] ?? 0) + p.acc;
  return (Number.parseInt(m[3] as string, 10) + 1) * 12 + base;
}

export function parseTuning(str: string, opts: ParseOptions = {}): number[] | null {
  const parts = tokens(str);
  if (parts.length < 1 || parts.length > 12) return null;
  const midis = parts.map((p) => parseNote(p, opts));
  const ok = midis.every((m): m is number => m !== null && m >= 12 && m <= 108);
  return ok ? (midis as number[]) : null;
}

/** Ohne Oktavangabe ("D A D G A D"): Oktaven anhand einer Vorlage raten. */
export function guessOctaves(str: string, template: number[], opts: ParseOptions = {}): number[] | null {
  const parts = tokens(str);
  if (parts.length === 0) return null;
  if (parts.every((p) => /\d$/.test(p))) return parseTuning(str, opts);
  const out: number[] = [];
  for (let i = 0; i < parts.length; i++) {
    const m = LETTER_RE.exec(parts[i] as string);
    if (!m) return null;
    const pc = letterPc(parseLetter(m[1] as string, m[2] as string, opts.german));
    const ref = template[Math.min(i, template.length - 1)] ?? 60;
    let best: number | null = null;
    for (let o = 0; o <= 8; o++) {
      const cand = (o + 1) * 12 + pc;
      if (best === null || Math.abs(cand - ref) < Math.abs(best - ref)) best = cand;
    }
    out.push(best as number);
  }
  return out;
}

/** Interner (englischer) Name einer Tonklasse. */
export const pcName = (pc: number, flats = false): string => (flats ? FLAT : SHARP)[wrapPc(pc)] as string;
export const noteName = (midi: number, flats = false) => pcName(midi, flats) + octaveOf(midi);
export const midiToFreq = (m: number, a4 = 440) => a4 * 2 ** ((m - 69) / 12);
export const freqToMidi = (f: number, a4 = 440) => 69 + 12 * Math.log2(f / a4);

/** Anzeigename: interner Name → ♯/♭ und optional deutsche Bezeichnung (B → H, Bb → B). */
export function display(name: string, german = false): string {
  const m = /^([A-G])([#b]?)(.*)$/.exec(name);
  if (!m) return name;
  let letter = m[1] as string;
  let acc = m[2] as string;
  if (german && letter === 'B') {
    if (acc === 'b') {
      acc = '';
    } else if (!acc) {
      letter = 'H';
    }
  }
  return letter + (acc === '#' ? '♯' : acc === 'b' ? '♭' : '') + (m[3] as string);
}

export const pcLabel = (pc: number, s: Spelling) => display(pcName(pc, s.flats), s.german);
