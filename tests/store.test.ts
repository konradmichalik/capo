import { describe, expect, it } from 'vitest';
import { createStore, DEFAULTS, STORAGE_KEY, sanitize } from '../src/state/store';

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('sanitize', () => {
  it('liefert bei Müll die Standardwerte', () => {
    expect(sanitize(null)).toEqual(DEFAULTS);
    expect(sanitize('abc')).toEqual(DEFAULTS);
    expect(sanitize([1, 2])).toEqual(DEFAULTS);
  });

  it('prüft jedes Feld einzeln', () => {
    const s = sanitize({ bpm: 9999, meter: 5, inst: 'banjo', a4: 'x', flats: 'ja', lefty: true });
    expect(s.bpm).toBe(240);
    expect(s.meter).toBe(4);
    expect(s.inst).toBe('guitar');
    expect(s.a4).toBe(440);
    expect(s.flats).toBe(false);
    expect(s.lefty).toBe(true);
  });

  it('verwirft eigene Stimmungen mit nicht lesbaren Noten (Regression: midis() = null)', () => {
    const s = sanitize({
      custom: {
        guitar: [
          { id: 'c1', name: 'ok', notes: 'D2 A2' },
          { id: 'c2', name: 'kaputt', notes: 'foo bar' },
        ],
      },
      tuning: { guitar: 'c2' },
    });
    expect(s.custom.guitar?.map((t) => t.id)).toEqual(['c1']);
    expect(s.tuning.guitar).toBeUndefined();
  });

  it('begrenzt eigene Stimmungen nach Anzahl und Id-Form (manipulierter Speicher)', () => {
    const many = Array.from({ length: 500 }, (_, i) => ({ id: `c${i}`, name: 'x', notes: 'C4' }));
    expect(sanitize({ custom: { guitar: many } }).custom.guitar).toHaveLength(50);
    expect(
      sanitize({ custom: { guitar: [{ id: '<img>', name: 'x', notes: 'C4' }] } }).custom.guitar,
    ).toBeUndefined();
  });

  it('ignoriert unbekannte Schlüssel in der Akkord-Merkliste, auch __proto__', () => {
    const s = sanitize(JSON.parse('{"chord":{"__proto__":"x","banjo":"C","guitar":"Em"}}'));
    expect(Object.keys(s.chord).sort()).toEqual(['guitar', 'ukulele']);
    expect(s.chord.guitar).toBe('Em');
  });

  it('verwirft eine Stimmungswahl, die es nicht mehr gibt', () => {
    expect(sanitize({ tuning: { guitar: 'drop-d', ukulele: 'gibt-es-nicht' } }).tuning).toEqual({
      guitar: 'drop-d',
    });
  });

  it('verändert die Standardwerte nie (Regression: geteiltes DEFAULTS-Objekt)', () => {
    const before = JSON.stringify(DEFAULTS);
    const s = sanitize({});
    s.chord.guitar = 'X';
    s.tuning.guitar = 'x';
    expect(JSON.stringify(DEFAULTS)).toBe(before);
  });
});

describe('createStore', () => {
  it('übernimmt v1-Daten und schreibt künftig v2', () => {
    const st = memory({ 'capo.v1': JSON.stringify({ bpm: 120, flats: true }) });
    const store = createStore(st);
    expect(store.get().bpm).toBe(120);
    expect(store.get().german).toBe(false);
    store.set({ bpm: 100 });
    expect(JSON.parse(st.m.get(STORAGE_KEY) as string).bpm).toBe(100);
  });

  it('benachrichtigt und bleibt unveränderlich', () => {
    const store = createStore(memory());
    const seen: number[] = [];
    store.subscribe((s) => seen.push(s.bpm));
    const first = store.get();
    store.set({ bpm: 80 });
    expect(first.bpm).toBe(96);
    expect(seen).toEqual([80]);
  });

  it('läuft ohne Speicher und mit kaputtem JSON weiter', () => {
    expect(createStore(null).get()).toEqual(DEFAULTS);
    expect(createStore(memory({ 'capo.v2': '{kaputt' })).get()).toEqual(DEFAULTS);
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(() => createStore(full).set({ bpm: 70 })).not.toThrow();
  });
});
