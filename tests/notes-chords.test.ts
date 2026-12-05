import { describe, expect, it } from 'vitest';
import {
  CHORD_TYPES,
  chordLongName,
  chordSymbol,
  display,
  guessOctaves,
  internalSymbol,
  intervalNames,
  noteName,
  octaveOf,
  parseChord,
  parseNote,
  parseTuning,
  toneNameByPc,
  toneNames,
  wrapPc,
} from '../src/core';

const chord = (s: string, german = false) => {
  const c = parseChord(s, { german });
  if (!c) throw new Error(`nicht erkannt: ${s}`);
  return c;
};

describe('Notennamen', () => {
  it('Tonklasse und Oktave', () => {
    expect(wrapPc(-1)).toBe(11);
    expect(wrapPc(26)).toBe(2);
    expect(octaveOf(60)).toBe(4);
    expect(octaveOf(23)).toBe(0);
    expect(noteName(40)).toBe('E2');
  });

  it('liest Standardnoten und H', () => {
    expect(parseNote('A4')).toBe(69);
    expect(parseNote('H2')).toBe(parseNote('B2'));
    expect(parseNote('Bb2')).toBe(46);
  });

  it('deutsche Schreibweise: B ist B-flat, H ist B', () => {
    expect(parseNote('B2', { german: true })).toBe(46);
    expect(parseNote('H2', { german: true })).toBe(47);
  });

  it('lehnt Unsinn und zu viele Saiten ab', () => {
    expect(parseTuning('foo')).toBeNull();
    expect(parseTuning('')).toBeNull();
    expect(parseTuning('E2 '.repeat(13))).toBeNull();
  });

  it('rät Oktaven nach Vorlage', () => {
    const template = parseTuning('E2 A2 D3 G3 B3 E4') as number[];
    expect(guessOctaves('D A D G A D', template)).toEqual(parseTuning('D2 A2 D3 G3 A3 D4'));
    expect(guessOctaves('', template)).toBeNull();
  });

  it('zeigt B/H je nach Schreibweise', () => {
    expect(display('B', false)).toBe('B');
    expect(display('B', true)).toBe('H');
    expect(display('Bb', true)).toBe('B');
    expect(display('Bb', false)).toBe('B♭');
    expect(display('F#', true)).toBe('F♯');
  });
});

describe('Akkord-Parser', () => {
  it.each([
    ['dm', 'Dm'],
    ['F#7', 'F#7'],
    ['Bbmaj7', 'Bbmaj7'],
    ['gsus', 'Gsus4'],
    ['Cmin', 'Cm'],
    ['Cø', 'Cm7b5'],
  ])('%s → %s', (input, expected) => {
    expect(internalSymbol(chord(input))).toBe(expected);
  });

  it('"CM" ist mehrdeutig und wird nicht geraten (Regression: war Moll)', () => {
    expect(parseChord('CM')).toBeNull();
    expect(internalSymbol(chord('CM7'))).toBe('Cmaj7');
  });

  it('deutsch: H7 ist B7, B7 ist Bb7', () => {
    expect(internalSymbol(chord('H7', true))).toBe('B7');
    expect(internalSymbol(chord('B7', true))).toBe('Bb7');
    expect(internalSymbol(chord('Bb', true))).toBe('Bb');
  });

  it('Anzeige und Langname verwenden dieselbe Schreibweise (Regression: B7 / "H Dominant…")', () => {
    const c = chord('H7', true);
    expect(chordSymbol(c, true)).toBe('H7');
    expect(chordLongName(c, true)).toBe('H Dominantseptakkord');
    expect(chordSymbol(c, false)).toBe('B7');
  });

  it('liest die eigene Ausgabe wieder ein: m7♭5 und Kreuz-Schreibweise (Regression)', () => {
    const c = chord('Am7b5');
    expect(internalSymbol(chord(chordSymbol(c)))).toBe('Am7b5');
    expect(chordSymbol(c)).toBe('Am7♭5');
    expect(internalSymbol(chord('F♯m'))).toBe('F#m');
    expect(internalSymbol(chord('B♭'))).toBe('Bb');
  });

  it('kennt Slash-Akkorde nicht', () => {
    expect(parseChord('C/G')).toBeNull();
  });
});

describe('Tonschreibweise', () => {
  it.each([
    ['Gm', ['G', 'Bb', 'D']],
    ['C7', ['C', 'E', 'G', 'Bb']],
    ['Cm', ['C', 'Eb', 'G']],
    ['Cdim7', ['C', 'Eb', 'Gb', 'A']],
    ['Am7b5', ['A', 'C', 'Eb', 'G']],
    ['Faug', ['F', 'A', 'C#']],
    ['F#7', ['F#', 'A#', 'C#', 'E']],
    ['Ebm', ['Eb', 'Gb', 'Bb']],
    ['D9', ['D', 'F#', 'A', 'C', 'E']],
  ])('%s', (sym, tones) => {
    expect(toneNames(chord(sym))).toEqual(tones);
  });

  it('ordnet Tonnamen ihrer Tonklasse zu, auch über die Oktave hinaus (None)', () => {
    expect(toneNameByPc(chord('Gm')).get(10)).toBe('Bb');
    expect(toneNameByPc(chord('D9')).get(4)).toBe('E');
    expect(toneNameByPc(chord('Faug')).get(1)).toBe('C#');
  });

  it('benennt Dim7 mit verminderter Septime', () => {
    const dim7 = CHORD_TYPES.find((t) => t.id === 'dim7') as (typeof CHORD_TYPES)[number];
    expect(intervalNames(dim7)).toContain('verm. Septime');
    expect(intervalNames(dim7)).not.toContain('Sexte');
  });
});
