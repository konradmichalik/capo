import { INSTRUMENTS, type Instrument, parseTuning, pcLabel, type Spelling, type Tuning } from '../core';
import type { State } from '../state/store';

export const instrumentOf = (s: State): Instrument =>
  INSTRUMENTS.find((i) => i.id === s.inst) ?? (INSTRUMENTS[0] as Instrument);
export const tuningsOf = (s: State, inst = instrumentOf(s)): Tuning[] => [
  ...inst.tunings,
  ...(s.custom[inst.id] ?? []),
];
export const tuningOf = (s: State, inst = instrumentOf(s)): Tuning => {
  const list = tuningsOf(s, inst);
  return list.find((t) => t.id === s.tuning[inst.id]) ?? (list[0] as Tuning);
};
export const midisOf = (t: Tuning): number[] => parseTuning(t.notes) as number[];

/** Eine Stimmung mit ♭ in den Noten wird überall mit ♭ geschrieben, sonst gilt die Einstellung. */
export const spellingOf = (s: State, t: Tuning = tuningOf(s)): Spelling => ({
  flats: s.flats || /[A-G]b/.test(t.notes),
  german: s.german,
});

export const notesLabel = (s: State, t: Tuning) =>
  midisOf(t)
    .map((m) => pcLabel(m % 12, spellingOf(s, t)))
    .join(' ');
