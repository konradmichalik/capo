import { audioContext } from './context';

let soundingUntil = 0;

/** True, solange die App selbst Töne ausgibt. Das Mikrofon würde sie sonst als gespielt erkennen. */
export const isSounding = (now = performance.now()) => now < soundingUntil;

export function pluck(freq: number, when = 0, dur = 2.2, vol = 0.22) {
  const ac = audioContext();
  void ac.resume();
  const t = ac.currentTime + when;
  soundingUntil = Math.max(soundingUntil, performance.now() + (when + dur) * 1000);
  const g = ac.createGain();
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(6000, freq * 8), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 2), t + dur * 0.6);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const partials: [number, OscillatorType, number][] = [
    [1, 'triangle', 1],
    [2, 'sine', 0.35],
    [3, 'sine', 0.12],
  ];
  for (const [h, type, a] of partials) {
    const o = ac.createOscillator();
    const og = ac.createGain();
    o.type = type;
    o.frequency.value = freq * h;
    og.gain.value = a;
    o.connect(og).connect(lp);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  lp.connect(g).connect(ac.destination);
}

/** Metronom-Klick zum Zeitpunkt t. level 2 = Betonung, 1 = Nebenbetonung, 0 = normal. */
export function click(t: number, level: 0 | 1 | 2) {
  const ac = audioContext();
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'sine';
  o.frequency.value = level === 2 ? 1760 : level === 1 ? 1320 : 990;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level ? 0.55 : 0.35, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + 0.06);
}
