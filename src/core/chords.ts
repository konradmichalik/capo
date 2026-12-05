import {
  display,
  LETTER_PC,
  LETTERS,
  letterPc,
  type ParseOptions,
  parseLetter,
  pcName,
  wrapPc,
} from './notes';

export interface ChordType {
  id: string;
  name: string;
  iv: number[];
  alias: string[];
}

export interface Chord {
  rootPc: number;
  /** Index in LETTERS und Vorzeichen des Grundtons, damit Tonnamen korrekt geschrieben werden (Bb statt A#). */
  letter: number;
  acc: number;
  type: ChordType;
}

export const CHORD_TYPES: ChordType[] = [
  { id: '', name: 'Dur', iv: [0, 4, 7], alias: ['', 'maj', 'dur'] },
  { id: 'm', name: 'Moll', iv: [0, 3, 7], alias: ['m', 'min', '-', 'moll', 'mi'] },
  { id: '7', name: 'Dominantseptakkord', iv: [0, 4, 7, 10], alias: ['7', 'dom7'] },
  { id: 'maj7', name: 'großer Septakkord', iv: [0, 4, 7, 11], alias: ['maj7', 'M7', 'j7', 'Δ', 'Δ7', 'ma7'] },
  { id: 'm7', name: 'Moll-Septakkord', iv: [0, 3, 7, 10], alias: ['m7', 'min7', '-7', 'mi7'] },
  { id: '6', name: 'Sextakkord', iv: [0, 4, 7, 9], alias: ['6'] },
  { id: 'm6', name: 'Moll-Sextakkord', iv: [0, 3, 7, 9], alias: ['m6', 'min6'] },
  { id: 'sus2', name: 'sus2', iv: [0, 2, 7], alias: ['sus2'] },
  { id: 'sus4', name: 'sus4', iv: [0, 5, 7], alias: ['sus4', 'sus'] },
  { id: '7sus4', name: '7sus4', iv: [0, 5, 7, 10], alias: ['7sus4', '7sus'] },
  { id: 'add9', name: 'add9', iv: [0, 4, 7, 14], alias: ['add9', 'add2'] },
  { id: '9', name: 'Nonenakkord', iv: [0, 4, 7, 10, 14], alias: ['9'] },
  { id: 'dim', name: 'vermindert', iv: [0, 3, 6], alias: ['dim', '°', 'o'] },
  { id: 'dim7', name: 'vermindert 7', iv: [0, 3, 6, 9], alias: ['dim7', '°7', 'o7'] },
  { id: 'm7b5', name: 'halbvermindert', iv: [0, 3, 6, 10], alias: ['m7b5', 'ø', 'ø7', 'm7-5'] },
  { id: 'aug', name: 'übermäßig', iv: [0, 4, 8], alias: ['aug', '+'] },
  { id: '5', name: 'Powerchord', iv: [0, 7], alias: ['5'] },
];

const IV_NAMES: Record<number, string> = {
  0: 'Grundton',
  2: 'None',
  3: 'kl. Terz',
  4: 'gr. Terz',
  5: 'Quarte',
  6: 'verm. Quinte',
  7: 'Quinte',
  8: 'überm. Quinte',
  9: 'Sexte',
  10: 'kl. Septime',
  11: 'gr. Septime',
  14: 'None',
};

export function intervalNames(type: ChordType): string[] {
  const names = type.iv.map((x) => (type.id === 'dim7' && x === 9 ? 'verm. Septime' : (IV_NAMES[x] ?? '')));
  return names.filter((n, i, a) => n && a.indexOf(n) === i);
}

/** Stufe (0-basiert, Index in LETTERS-Schritten ab Grundton) je Intervall in Halbtönen. */
const DEGREE: Record<number, number> = {
  0: 0,
  2: 1,
  3: 2,
  4: 2,
  5: 3,
  6: 4,
  7: 4,
  8: 4,
  9: 5,
  10: 6,
  11: 6,
  14: 1,
};

export function makeChord(rootName: string, type: ChordType): Chord {
  const m = /^([A-G])([#b]?)$/.exec(rootName) as RegExpExecArray;
  const p = parseLetter(m[1] as string, m[2] as string);
  return { rootPc: letterPc(p), letter: p.letter, acc: p.acc, type };
}

export function parseChord(input: string, opts: ParseOptions = {}): Chord | null {
  const s = String(input).trim().replace(/\s+/g, '');
  const m = /^([A-Ga-gHh])([#♯b♭]?)(.*)$/.exec(s);
  if (!m) return null;
  const q = (m[3] as string).replace('♭', 'b').replace('♯', '#');
  const type =
    CHORD_TYPES.find((t) => t.alias.includes(q)) ??
    // "M" allein bleibt absichtlich unerkannt: groß oder Moll wäre geraten
    (q === 'M'
      ? undefined
      : CHORD_TYPES.find((t) => t.alias.some((a) => a.toLowerCase() === q.toLowerCase())));
  if (!type) return null;
  const p = parseLetter(m[1] as string, m[2] as string, opts.german);
  return { rootPc: letterPc(p), letter: p.letter, acc: p.acc, type };
}

export const rootName = (c: Chord): string =>
  (LETTERS[c.letter] as string) + (c.acc === 1 ? '#' : c.acc === -1 ? 'b' : '');

export const chordTones = (c: Chord): number[] => c.type.iv.map((i) => (c.rootPc + i) % 12);

/** Korrekt geschriebene Tonnamen (Eb statt D#, C# statt Db bei Faug). Zweifache Vorzeichen weichen auf Kreuz-Namen aus. */
export function toneNames(c: Chord): string[] {
  return c.type.iv.map((iv) => {
    const pc = wrapPc(c.rootPc + iv);
    const letter = (c.letter + (DEGREE[iv] ?? 0)) % 7;
    const acc = ((pc - (LETTER_PC[letter] as number) + 18) % 12) - 6;
    if (Math.abs(acc) > 1) return pcName(pc, c.acc < 0);
    return (LETTERS[letter] as string) + (acc === 1 ? '#' : acc === -1 ? 'b' : '');
  });
}

/** Tonklasse → korrekt geschriebener Tonname des Akkords, z. B. 10 → "Bb" in Gm. */
export const toneNameByPc = (c: Chord): Map<number, string> =>
  new Map(toneNames(c).map((name, i) => [wrapPc(c.rootPc + (c.type.iv[i] as number)), name]));

const suffix = (c: Chord) => c.type.id.replace('b5', '♭5');

export const chordSymbol = (c: Chord, german = false): string => display(rootName(c), german) + suffix(c);

export function chordLongName(c: Chord, german = false): string {
  const r = display(rootName(c), german);
  if (c.type.id === '') return `${r}-Dur`;
  if (c.type.id === 'm') return `${r}-Moll`;
  return `${r} ${c.type.name}`;
}

/** Eindeutiger interner Schlüssel für Vergleiche und Caches. */
export const chordKey = (c: Chord) => `${c.rootPc}${c.type.id}`;

/** Interner, sprachunabhängiger Name zum Speichern ("Bb7", nie "H7"). */
export const internalSymbol = (c: Chord) => rootName(c) + c.type.id;
