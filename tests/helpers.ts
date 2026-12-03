import { type Chord, parseChord } from '../src/core';

/** Parst einen Akkordnamen und bricht ab, wenn er unbekannt ist. */
export function mustParse(name: string, german = false): Chord {
  const c = parseChord(name, { german });
  if (!c) throw new Error(`Akkord nicht erkannt: ${name}`);
  return c;
}
