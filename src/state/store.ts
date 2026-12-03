import { INSTRUMENTS, METERS, parseTuning, type Tuning } from '../core';
import { clampBpm } from '../core/tempo';

export interface State {
  bpm: number;
  meter: number;
  inst: string;
  tuning: Record<string, string>;
  custom: Record<string, Tuning[]>;
  a4: number;
  flats: boolean;
  german: boolean;
  lefty: boolean;
  chromatic: boolean;
  /** Zuletzt gesuchter Akkord je Instrument, intern (englisch) gespeichert. */
  chord: Record<string, string>;
}

export const DEFAULTS: Readonly<State> = Object.freeze({
  bpm: 96,
  meter: 4,
  inst: 'guitar',
  tuning: {},
  custom: {},
  a4: 440,
  flats: false,
  german: true,
  lefty: false,
  chromatic: false,
  chord: { guitar: 'Am', ukulele: 'Dm' },
});

export const STORAGE_KEY = 'capo.v2';
const LEGACY_KEY = 'capo.v1';
const MAX_CUSTOM = 50;
const CUSTOM_ID = /^c[0-9a-z]{1,16}$/;
const A4_MIN = 415;
const A4_MAX = 466;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const stringMap = (v: unknown, maxLen = 32): Record<string, string> =>
  isRecord(v)
    ? Object.fromEntries(
        Object.entries(v).filter(
          (e): e is [string, string] => typeof e[1] === 'string' && e[1].length <= maxLen,
        ),
      )
    : {};

function sanitizeCustom(v: unknown): Record<string, Tuning[]> {
  if (!isRecord(v)) return {};
  const out: Record<string, Tuning[]> = {};
  for (const [instId, list] of Object.entries(v)) {
    if (!INSTRUMENTS.some((i) => i.id === instId) || !Array.isArray(list)) continue;
    const valid = list.slice(0, MAX_CUSTOM).flatMap((t): Tuning[] => {
      if (
        !isRecord(t) ||
        typeof t.id !== 'string' ||
        !CUSTOM_ID.test(t.id) ||
        typeof t.name !== 'string' ||
        typeof t.notes !== 'string'
      )
        return [];
      if (!parseTuning(t.notes)) return [];
      return [{ id: t.id, name: t.name.slice(0, 24), notes: t.notes, custom: true }];
    });
    if (valid.length) out[instId] = valid;
  }
  return out;
}

/** Baut aus beliebigen (auch beschädigten) gespeicherten Daten einen gültigen Zustand. Pro Feld Rückfall auf den Standard. */
export function sanitize(raw: unknown): State {
  const r = isRecord(raw) ? raw : {};
  const instId = INSTRUMENTS.some((i) => i.id === r.inst) ? (r.inst as string) : DEFAULTS.inst;
  const meter = METERS.some((m) => m.beats === r.meter) ? (r.meter as number) : DEFAULTS.meter;
  const a4 =
    typeof r.a4 === 'number' && Number.isFinite(r.a4)
      ? Math.max(A4_MIN, Math.min(A4_MAX, Math.round(r.a4)))
      : DEFAULTS.a4;
  const custom = sanitizeCustom(r.custom);
  const tuning = Object.fromEntries(
    Object.entries(stringMap(r.tuning)).filter(([id, tid]) => {
      const inst = INSTRUMENTS.find((i) => i.id === id);
      return !!inst && [...inst.tunings, ...(custom[id] ?? [])].some((t) => t.id === tid);
    }),
  );
  return {
    bpm: typeof r.bpm === 'number' && Number.isFinite(r.bpm) ? clampBpm(r.bpm) : DEFAULTS.bpm,
    meter,
    inst: instId,
    tuning,
    custom,
    a4,
    flats: bool(r.flats, DEFAULTS.flats),
    german: bool(r.german, DEFAULTS.german),
    lefty: bool(r.lefty, DEFAULTS.lefty),
    chromatic: bool(r.chromatic, DEFAULTS.chromatic),
    chord: {
      ...DEFAULTS.chord,
      ...Object.fromEntries(
        Object.entries(stringMap(r.chord, 16)).filter(([id]) => INSTRUMENTS.some((i) => i.id === id)),
      ),
    },
  };
}

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function readJson(storage: StorageLike | null, key: string): unknown {
  try {
    const s = storage?.getItem(key);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

export interface Store {
  get(): State;
  set(patch: Partial<State>): void;
  subscribe(fn: (s: State, prev: State) => void): () => void;
}

/** Unveränderlicher Zustand. v1-Daten werden einmalig übernommen. */
export function createStore(storage: StorageLike | null): Store {
  const current = readJson(storage, STORAGE_KEY);
  // v1 kannte nur "B" für das natürliche B. Wer von v1 kommt, behält diese Schreibweise, bis er auf H umstellt.
  const legacy = current === null ? readJson(storage, LEGACY_KEY) : null;
  let state = sanitize(current ?? (legacy && isRecord(legacy) ? { ...legacy, german: false } : null));
  const subs = new Set<(s: State, prev: State) => void>();
  return {
    get: () => state,
    set(patch) {
      const prev = state;
      state = sanitize({ ...state, ...patch });
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        /* Speicher voll oder gesperrt: App läuft ohne Persistenz weiter */
      }
      for (const fn of subs) fn(state, prev);
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
