import type { Frets } from '../core';
import { type Chord, display, fingering, pcLabel, type Spelling, toneNames } from '../core';
import { esc } from './dom';

export interface DiagramOptions {
  lefty: boolean;
  spelling: Spelling;
}

/** Griffbild als SVG-Text. Reine Funktion, damit sie ohne Browser getestet werden kann. */
export function diagramSvg(
  frets: Frets,
  tun: number[],
  chord: Chord,
  { lefty, spelling }: DiagramOptions,
): string {
  const n = tun.length;
  const sp = n >= 6 ? 32 : 46;
  const fh = 40;
  const x0 = 26;
  const y0 = 34;
  const order = frets.map((_, i) => i);
  if (lefty) order.reverse();
  const fretted = frets.filter((f) => f > 0);
  const maxF = fretted.length ? Math.max(...fretted) : 0;
  const minF = fretted.length ? Math.min(...fretted) : 0;
  const base = maxF <= 4 ? 1 : minF;
  const rows = Math.max(4, maxF - base + 1);
  const W = x0 * 2 + sp * (n - 1);
  const H = y0 + fh * rows + 56;
  const X = (k: number) => x0 + sp * k;
  const Y = (f: number) => y0 + fh * (f - base) + fh / 2;
  const fg = fingering(frets);
  const names = new Map(
    toneNames(chord).map((name, i) => [(chord.rootPc + (chord.type.iv[i] as number)) % 12, name]),
  );
  const toneLabel = (pc: number) => display(names.get(pc) ?? '', spelling.german);
  const desc = frets.map((f) => (f < 0 ? 'x' : f)).join(' ');
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Griffbild, Bünde von tief nach hoch: ${esc(desc)}">`;
  s +=
    base === 1
      ? `<path d="M${X(0)} ${y0}H${X(n - 1)}" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/>`
      : `<text x="${X(0) - 12}" y="${Y(base) + 5}" text-anchor="end" font-size="13" fill="var(--ink2)">${base}</text><path d="M${X(0)} ${y0}H${X(n - 1)}" stroke="var(--line)" stroke-width="1.2"/>`;
  for (let r = 1; r <= rows; r++)
    s += `<path d="M${X(0)} ${y0 + fh * r}H${X(n - 1)}" stroke="var(--line)" stroke-width="1.2"/>`;
  for (let k = 0; k < n; k++) {
    const w = n >= 6 ? 1.1 + (lefty ? k : n - 1 - k) * 0.12 : 1.3;
    s += `<path d="M${X(k)} ${y0}V${y0 + fh * rows}" stroke="var(--ink)" stroke-width="${w}"/>`;
  }
  let delay = 0;
  const barre = fg.barre;
  if (barre) {
    const a = order.indexOf(barre.from);
    const b = order.indexOf(barre.to);
    const l = Math.min(a, b);
    const r = Math.max(a, b);
    s += `<g class="fd" style="animation-delay:0s"><rect x="${X(l) - 15}" y="${Y(barre.fret) - 15}" width="${X(r) - X(l) + 30}" height="30" rx="15" fill="var(--ink)"/><text x="${(X(l) + X(r)) / 2}" y="${Y(barre.fret) + 5}" text-anchor="middle" font-size="14" font-weight="600" fill="var(--on-ink)">1</text></g>`;
    delay = 0.12;
  }
  order.forEach((si, k) => {
    const f = frets[si] as number;
    const midi = tun[si] as number;
    if (f < 0) {
      s += `<path d="M${X(k) - 6} 10l12 12M${X(k) + 6} 10l-12 12" stroke="var(--ink2)" stroke-width="1.8" stroke-linecap="round"/>`;
    } else if (f === 0) {
      s += `<circle cx="${X(k)}" cy="16" r="7" fill="none" stroke="${midi % 12 === chord.rootPc ? 'var(--signal)' : 'var(--ink)'}" stroke-width="1.8"/>`;
    } else if (!(barre && f === barre.fret && si >= barre.from && si <= barre.to)) {
      const root = (midi + f) % 12 === chord.rootPc;
      s += `<g class="fd" style="animation-delay:${delay.toFixed(2)}s"><circle cx="${X(k)}" cy="${Y(f)}" r="15" fill="${root ? 'var(--signal)' : 'var(--ink)'}"/><text x="${X(k)}" y="${Y(f) + 5}" text-anchor="middle" font-size="14" font-weight="600" fill="${root ? 'var(--on-signal)' : 'var(--on-ink)'}">${fg.fingers[si] || ''}</text></g>`;
      delay += 0.12;
    }
    const yb = y0 + fh * rows;
    s += `<text x="${X(k)}" y="${yb + 22}" text-anchor="middle" font-size="13" fill="var(--ink2)">${esc(pcLabel(midi % 12, spelling))}</text>`;
    if (f >= 0) {
      const pc = (midi + f) % 12;
      s += `<text x="${X(k)}" y="${yb + 46}" text-anchor="middle" font-size="15" font-weight="600" fill="${pc === chord.rootPc ? 'var(--signal-text)' : 'var(--ink)'}">${esc(toneLabel(pc))}</text>`;
    }
  });
  return `${s}</svg>`;
}
