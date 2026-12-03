const TEMPI: [number, string][] = [
  [40, 'Grave'],
  [60, 'Largo'],
  [66, 'Larghetto'],
  [76, 'Adagio'],
  [108, 'Andante'],
  [120, 'Moderato'],
  [156, 'Allegro'],
  [176, 'Vivace'],
  [200, 'Presto'],
  [Number.POSITIVE_INFINITY, 'Prestissimo'],
];

export const BPM_MIN = 30;
export const BPM_MAX = 240;

export const tempoName = (bpm: number): string => (TEMPI.find(([max]) => bpm < max) as [number, string])[1];

export const clampBpm = (v: number) => Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(v)));

export const METERS = [
  { beats: 2, label: '2/4' },
  { beats: 3, label: '3/4' },
  { beats: 4, label: '4/4' },
  { beats: 6, label: '6/8' },
] as const;

/** Richtung des Pendels je Schlag. Der laufende Zähler (nicht der Taktschlag) sorgt dafür, dass der Arm bei jedem Schlag wechselt. */
export const swingDirection = (tick: number): 1 | -1 => (tick % 2 === 0 ? 1 : -1);
