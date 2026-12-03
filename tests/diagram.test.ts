import { describe, expect, it } from 'vitest';
import { parseShape, parseTuning } from '../src/core';
import { diagramSvg } from '../src/ui/diagram';
import { mustParse } from './helpers';

const tuning = parseTuning('E2 A2 D3 G3 B3 E4') as number[];
const am = mustParse('Am');

describe('Griffbild', () => {
  it('beschreibt die Bünde im Text, damit das Bild ohne Sehen lesbar ist', () => {
    const svg = diagramSvg(parseShape('x02210'), tuning, am, {
      lefty: false,
      spelling: { flats: false, german: true },
    });
    expect(svg).toContain('Bünde von tief nach hoch: x 0 2 2 1 0');
  });

  it('schreibt Töne in deutscher Notation (H statt B) und gespiegelt für Linkshänder', () => {
    const e = mustParse('E');
    const right = diagramSvg(parseShape('022100'), tuning, e, {
      lefty: false,
      spelling: { flats: false, german: true },
    });
    const left = diagramSvg(parseShape('022100'), tuning, e, {
      lefty: true,
      spelling: { flats: false, german: true },
    });
    expect(right).toContain('>H<');
    expect(right).not.toBe(left);
  });

  it('escaped alle Texte', () => {
    const svg = diagramSvg(parseShape('x02210'), tuning, am, {
      lefty: false,
      spelling: { flats: false, german: false },
    });
    expect(svg).not.toMatch(/<script|onerror/i);
  });
});
