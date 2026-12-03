export interface Tuning {
  id: string;
  name: string;
  /** Interne (englische) Notation mit Oktave, tiefste Saite zuerst. */
  notes: string;
  custom?: boolean;
}

export interface Instrument {
  id: string;
  name: string;
  chords: boolean;
  tunings: Tuning[];
}

// Neue Instrumente oder Stimmungen sind reine Daten.
export const INSTRUMENTS: Instrument[] = [
  {
    id: 'guitar',
    name: 'Gitarre',
    chords: true,
    tunings: [
      { id: 'standard', name: 'Standard', notes: 'E2 A2 D3 G3 B3 E4' },
      { id: 'half-down', name: 'Halbton tiefer', notes: 'Eb2 Ab2 Db3 Gb3 Bb3 Eb4' },
      { id: 'drop-d', name: 'Drop D', notes: 'D2 A2 D3 G3 B3 E4' },
      { id: 'dadgad', name: 'DADGAD', notes: 'D2 A2 D3 G3 A3 D4' },
      { id: 'open-g', name: 'Open G', notes: 'D2 G2 D3 G3 B3 D4' },
      { id: 'open-d', name: 'Open D', notes: 'D2 A2 D3 F#3 A3 D4' },
    ],
  },
  {
    id: 'ukulele',
    name: 'Ukulele',
    chords: true,
    tunings: [
      { id: 'standard', name: 'Standard (High-G)', notes: 'G4 C4 E4 A4' },
      { id: 'low-g', name: 'Low-G', notes: 'G3 C4 E4 A4' },
      { id: 'd-tuning', name: 'D-Stimmung', notes: 'A4 D4 F#4 B4' },
      { id: 'baritone', name: 'Bariton', notes: 'D3 G3 B3 E4' },
    ],
  },
  {
    id: 'bass',
    name: 'Bass',
    chords: false,
    tunings: [
      { id: 'standard', name: 'Standard', notes: 'E1 A1 D2 G2' },
      { id: 'drop-d', name: 'Drop D', notes: 'D1 A1 D2 G2' },
      { id: 'five', name: '5-Saiter', notes: 'B0 E1 A1 D2 G2' },
    ],
  },
];

/** Häufige Akkorde je Instrument für die Schnellauswahl. */
export const COMMON_CHORDS: Record<string, string[]> = {
  guitar: ['C', 'D', 'Dm', 'E', 'Em', 'F', 'G', 'G7', 'A', 'Am', 'A7', 'B7'],
  ukulele: ['C', 'D', 'Dm', 'E', 'Em', 'F', 'G', 'G7', 'A', 'Am', 'A7', 'Bb'],
};
