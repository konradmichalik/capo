export interface Tick {
  name: string;
  run(t: number): void;
}

const MAX_FAILURES = 5;

/**
 * Frame-Schleife mit Fehlergrenze: Ein Fehler in einem Teil darf die anderen nicht anhalten.
 * Ein Teil, der fünfmal in Folge wirft, wird abgeschaltet statt jeden Frame zu scheitern.
 */
export function startLoop(ticks: Tick[]) {
  const failures = new Map<string, number>();
  const frame = (t: number) => {
    requestAnimationFrame(frame);
    for (const tick of ticks) {
      const n = failures.get(tick.name) ?? 0;
      if (n >= MAX_FAILURES) continue;
      try {
        tick.run(t);
        if (n) failures.set(tick.name, 0);
      } catch (e) {
        failures.set(tick.name, n + 1);
        console.error(`[capo] ${tick.name}:`, e);
      }
    }
  };
  requestAnimationFrame(frame);
}
