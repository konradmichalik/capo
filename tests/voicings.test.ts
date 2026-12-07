import { describe, expect, it } from 'vitest';
import {
  analyse,
  CHORD_TYPES,
  chordTones,
  fingering,
  generate,
  INSTRUMENTS,
  makeChord,
  parseShape,
  parseTuning,
  pcName,
  SHAPES,
  voicings,
} from '../src/core';
import { mustParse } from './helpers';

const tuning = (s: string) => parseTuning(s) as number[];
const sym = (f: number[]) => f.map((x) => (x < 0 ? 'x' : x)).join('');

describe('Fingersatz', () => {
  it('Griffe ohne gedrückte Bünde haben needed 0 (Regression: undefined → NaN-Score)', () => {
    expect(fingering([0, 0, 0, 0, 0, 0]).needed).toBe(0);
    expect(fingering([-1, 0, 0, 0]).needed).toBe(0);
  });

  it('erkennt Barré', () => {
    const f = fingering(parseShape('133211'));
    expect(f.barre).toEqual({ fret: 1, from: 0, to: 5 });
    expect(f.needed).toBe(4);
  });
});

describe('Generator', () => {
  it('führt den Leersaiten-Griff in Open-Tunings unter den besten (Regression: Platz 14 durch NaN)', () => {
    const cases: [string, string, string][] = [
      ['D2 G2 D3 G3 B3 D4', 'G', '000000'],
      ['D2 A2 D3 F#3 A3 D4', 'D', '000000'],
      ['D2 A2 D3 G3 A3 D4', 'Dsus4', '000000'],
    ];
    for (const [t, ch, open] of cases) {
      const c = mustParse(ch);
      const top = generate(tuning(t), c).map(sym);
      expect(top.slice(0, 3), `${ch} in ${t}`).toContain(open);
    }
  });

  it('bevorzugt den Grundton im Bass (Open G: x00000 vor 000000)', () => {
    const c = mustParse('G');
    expect(sym(generate(tuning('D2 G2 D3 G3 B3 D4'), c)[0] as number[])).toBe('x00000');
  });

  it('ist deterministisch sortiert', () => {
    const t = tuning('E2 A2 D3 G3 B3 E4');
    const c = makeChord('A', CHORD_TYPES[1] as (typeof CHORD_TYPES)[number]);
    expect(generate(t, c)).toEqual(generate(t, c));
  });

  it('verweigert zu viele Saiten statt einzufrieren', () => {
    const t = tuning('E2 A2 D3 G3 B3 E4 A4 D5 G5 C6');
    expect(generate(t, makeChord('C', CHORD_TYPES[2] as (typeof CHORD_TYPES)[number]))).toEqual([]);
  });
});

describe('Kuratierte Griffe', () => {
  it('sind alle spielbar und enthalten nur Akkordtöne', () => {
    for (const [key, lib] of Object.entries(SHAPES)) {
      const t = tuning(key === '4,9,2,7,11,4' ? 'E2 A2 D3 G3 B3 E4' : 'G4 C4 E4 A4');
      for (const [name, shape] of Object.entries(lib)) {
        const c = mustParse(name);
        const f = parseShape(shape);
        expect(f.length, name).toBe(t.length);
        expect(analyse(f, t, c).ok, name).toBe(true);
      }
    }
  });
});

describe('Vollständigkeit', () => {
  it('jedes Instrument, jede Stimmung, jeder Typ, jede Wurzel liefert gültige Griffe', () => {
    for (const inst of INSTRUMENTS.filter((i) => i.chords)) {
      for (const t of inst.tunings) {
        const tun = tuning(t.notes);
        for (const type of CHORD_TYPES) {
          for (let r = 0; r < 12; r++) {
            const c = makeChord(pcName(r), type);
            const vs = voicings(tun, c);
            expect(vs.length, `${inst.id}/${t.id} ${pcName(r)}${type.id}`).toBeGreaterThan(0);
            for (const v of vs) {
              expect(analyse(v, tun, c).ok).toBe(true);
              expect(
                new Set(
                  analyse(v, tun, c)
                    .sounding.filter((x) => x !== null)
                    .map((x) => (x as number) % 12),
                ).size,
              ).toBeGreaterThan(1);
            }
          }
        }
      }
    }
  });

  it('der kuratierte Griff steht an erster Stelle', () => {
    const c = mustParse('Am');
    expect(sym(voicings(tuning('E2 A2 D3 G3 B3 E4'), c)[0] as number[])).toBe('x02210');
    expect(chordTones(c)).toEqual([9, 0, 4]);
  });
});

describe('Generator, Ausgabe unverändert', () => {
  // Von main vor dem Umbau übernommen. Enthält bewusst Griffe ab Bund 13 (Fenster bei MAX_FRET reicht bis Bund 15).
  const pinned: [string, string, string, string[]][] = [
    [
      'E2 A2 D3 G3 B3 E4',
      'F',
      'm',
      ['1.3.3.1.1.1', '1.3.3.1.1.4', 'x.x.3.1.1.1', 'x.x.3.1.1.4', '13.15.15.13.13.13', 'x.3.3.1.1.1'],
    ],
    [
      'E2 A2 D3 G3 B3 E4',
      'F',
      '7',
      ['1.3.1.2.1.1', '1.3.1.2.4.1', '1.0.1.2.1.x', 'x.x.3.5.4.5', 'x.8.10.8.10.8', '13.15.13.14.13.13'],
    ],
    ['G4 C4 E4 A4', 'F', 'm', ['1.0.1.3', '5.5.4.3', '1.0.1.x', '5.8.8.8', '10.8.8.8', '13.12.13.11']],
    ['E1 A1 D2 G2', 'F', 'm', ['1.3.3.1', '4.3.3.1', '4.3.3.5', '8.8.6.5', '13.11.10.13', '13.11.10.10']],
    [
      'D2 G2 D3 G3 B3 D4',
      'G',
      '',
      ['x.0.0.0.0.0', '0.0.0.0.0.0', '5.0.0.4.3.0', '5.4.0.0.3.0', 'x.0.0.4.3.0', '5.0.0.4.3.5'],
    ],
    [
      'D2 A2 D3 G3 B3 E4',
      'Bb',
      'maj7',
      ['x.1.0.2.3.1', '3.0.0.3.3.1', 'x.1.3.2.3.1', '3.0.0.3.3.5', '8.8.8.10.10.10', '3.0.0.3.3.6'],
    ],
  ];

  it.each(pinned)('%s %s%s', (notes, root, id, expected) => {
    const type = CHORD_TYPES.find((t) => t.id === id) as (typeof CHORD_TYPES)[number];
    const got = generate(tuning(notes), makeChord(root, type)).map((f) =>
      f.map((x) => (x < 0 ? 'x' : x)).join('.'),
    );
    expect(got).toEqual(expected);
  });
});
