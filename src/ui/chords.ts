import { ChordListener } from '../audio/chord-listener';
import { acquireMic, type MicTap, releaseMic, tapMic } from '../audio/mic';
import { isSounding, pluck } from '../audio/synth';
import {
  type Chord,
  COMMON_CHORDS,
  chordKey,
  chordLongName,
  chordSymbol,
  chordTones,
  display,
  type Frets,
  hasCuratedShapes,
  internalSymbol,
  intervalNames,
  MAX_CHORD_STRINGS,
  midiToFreq,
  parseChord,
  pcLabel,
  toneNames,
  voicings,
} from '../core';
import type { Store } from '../state/store';
import { diagramSvg } from './diagram';
import { $, esc, icon, setHtml } from './dom';
import { instrumentOf, midisOf, spellingOf, tuningOf } from './selectors';

const EAR_OWNER = 'ear';
const EAR_FFT = 16384;

export function createChords(store: Store) {
  let vIdx = 0;
  let earTap: MicTap | null = null;
  let listener: ChordListener | null = null;
  let current: Chord | null = null;
  let listenPending = false;
  let listenEpoch = 0;
  const state = () => store.get();
  const input = $<HTMLInputElement>('q');

  /** Interne Namen (englisch) in die Anzeige-Schreibweise übersetzen, damit die Eingabe zur Schreibweise passt. */
  const asTyped = (internal: string) => {
    const c = parseChord(internal);
    return c ? chordSymbol(c, state().german) : internal;
  };

  function strum(frets: Frets, tun: number[]) {
    let k = 0;
    frets.forEach((f, i) => {
      if (f >= 0) pluck(midiToFreq((tun[i] as number) + f, state().a4), k++ * 0.045, 2.6, 0.14);
    });
  }

  function renderChips(shown: Chord | null) {
    const s = state();
    const list = COMMON_CHORDS[s.inst] ?? [];
    const cur = shown ? chordKey(shown) : '';
    setHtml(
      $('chips'),
      list
        .map((c) => {
          const p = parseChord(c) as Chord;
          return `<button type="button" class="chip" data-c="${esc(c)}" aria-pressed="${chordKey(p) === cur}">${esc(chordSymbol(p, s.german))}</button>`;
        })
        .join(''),
    );
  }

  function render(text: string, keepIdx = false) {
    const s = state();
    const inst = instrumentOf(s);
    const out = $('chordOut');
    const showChips = inst.chords;
    $('chips').style.display = $('chipsLabel').style.display = showChips ? '' : 'none';
    if (!keepIdx) vIdx = 0;
    if (!inst.chords) {
      out.innerHTML = `<p class="empty">Für ${esc(inst.name)} gibt es hier keine Griffbilder. Zum Stimmen bist du richtig.</p>`;
      return;
    }
    if (!text.trim()) {
      current = null;
      out.innerHTML = '';
      renderChips(null);
      return;
    }
    const chord = parseChord(text, { german: s.german });
    current = chord;
    if (!chord) {
      out.innerHTML = `<p class="empty">„${esc(text)}“ kenne ich nicht. Versuch z. B. Dm, F#7, Bbmaj7, Gsus4, Cdim7.</p>`;
      renderChips(null);
      return;
    }
    const tuning = tuningOf(s);
    const tun = midisOf(tuning);
    if (tun.length > MAX_CHORD_STRINGS) {
      out.innerHTML = `<p class="empty">Griffbilder gibt es bis ${MAX_CHORD_STRINGS} Saiten. Diese Stimmung hat ${tun.length}.</p>`;
      renderChips(chord);
      return;
    }
    const vs = voicings(tun, chord);
    if (!vs.length) {
      out.innerHTML = '<p class="empty">Für diese Stimmung finde ich keinen spielbaren Griff.</p>';
      renderChips(chord);
      return;
    }
    vIdx = Math.min(vIdx, vs.length - 1);
    const spelling = spellingOf(s, tuning);
    const names = new Map(
      toneNames(chord).map((n, i) => [(chord.rootPc + (chord.type.iv[i] as number)) % 12, n]),
    );
    const tones = chordTones(chord)
      .map((pc) => display(names.get(pc) ?? '', s.german))
      .join(' · ');
    const curated = hasCuratedShapes(tun);
    const frets = vs[vIdx] as Frets;
    setHtml(
      out,
      `<div class="result"><div class="diagram dg">${diagramSvg(frets, tun, chord, { lefty: s.lefty, spelling })}</div>
    <div class="info"><h2>${esc(chordSymbol(chord, s.german))}</h2><p style="font-weight:600">${esc(chordLongName(chord, s.german))}</p>
    <p class="muted">${esc(intervalNames(chord.type).join(' · '))}</p><p class="tones">${esc(tones)}</p>
    <button type="button" class="obtn" id="playChord">${icon('play', 'style="width:14px;height:14px"')}Anhören</button>
    <div class="pager"><button type="button" id="vPrev" aria-label="Vorheriger Griff" ${vIdx === 0 ? 'disabled' : ''}>${icon('left')}</button><span>Griff ${vIdx + 1}/${vs.length}</span><button type="button" id="vNext" aria-label="Nächster Griff" ${vIdx >= vs.length - 1 ? 'disabled' : ''}>${icon('right')}</button></div>
    ${curated ? '' : `<p class="muted" style="font-size:13px">Berechnet für ${esc(tuning.name)}</p>`}</div></div>`,
    );
    $('playChord').onclick = () => strum(frets, tun);
    $('vPrev').onclick = () => {
      vIdx--;
      render(text, true);
    };
    $('vNext').onclick = () => {
      vIdx++;
      render(text, true);
    };
    if (s.chord[s.inst] !== internalSymbol(chord))
      store.set({ chord: { ...s.chord, [s.inst]: internalSymbol(chord) } });
    renderChips(chord);
  }

  function buildBars() {
    const s = state();
    $('bars').innerHTML = Array.from({ length: 12 }, () => '<i></i>').join('');
    $('barLabels').innerHTML = Array.from(
      { length: 12 },
      (_, i) => `<span>${esc(pcLabel(i, spellingOf(s)))}</span>`,
    ).join('');
  }

  async function startListen() {
    if (listener || listenPending) return;
    listenPending = true;
    const mine = ++listenEpoch;
    const res = await acquireMic(EAR_OWNER);
    listenPending = false;
    if (mine !== listenEpoch) {
      // Zwischenzeitlich beendet (Tab- oder App-Wechsel): Mikrofon wieder freigeben
      if (res.ok) releaseMic(EAR_OWNER);
      return;
    }
    if (!res.ok) {
      $('detName').textContent = 'Kein Mikrofonzugriff, bitte im Browser erlauben.';
      $('listen').hidden = false;
      return;
    }
    earTap = tapMic({ fftSize: EAR_FFT, smoothing: 0.55 });
    if (!earTap) {
      releaseMic(EAR_OWNER);
      return;
    }
    earTap.analyser.minDecibels = -110;
    earTap.analyser.maxDecibels = -10;
    listener = new ChordListener(
      earTap.analyser,
      () => state().a4,
      () => state().flats,
    );
    buildBars();
    $('listen').hidden = false;
    $('earBtn').setAttribute('aria-pressed', 'true');
    $('detName').textContent = 'Spiel einen Akkord …';
    $('detConf').textContent = '';
  }

  function stopListen() {
    listenEpoch++;
    earTap?.dispose();
    earTap = null;
    listener = null;
    releaseMic(EAR_OWNER);
    $('listen').hidden = true;
    $('earBtn').setAttribute('aria-pressed', 'false');
  }

  $('chips').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.chip');
    if (!b) return;
    input.value = asTyped(b.dataset.c ?? '');
    render(input.value);
  });
  input.addEventListener('input', () => render(input.value));
  $('clearQ').addEventListener('click', () => {
    input.value = '';
    render('');
    input.focus();
  });
  $('earBtn').addEventListener('click', () => (listener ? stopListen() : void startListen()));

  return {
    restore() {
      const s = state();
      input.value = asTyped(s.chord[s.inst] ?? '');
      render(input.value);
    },
    refresh() {
      // Den Akkord in die neue Schreibweise übersetzen, sonst würde "B" plötzlich etwas anderes bedeuten
      if (current) input.value = chordSymbol(current, state().german);
      render(input.value, true);
      if (listener) buildBars();
    },
    stopListen,
    tick(t: number) {
      if (!listener || isSounding(t)) return;
      const frame = listener.poll(t);
      if (!frame) return;
      const bars = $('bars').children;
      const tones = new Set(frame.tones);
      frame.bars.forEach((v, i) => {
        const el = bars[i] as HTMLElement | undefined;
        if (!el) return;
        el.style.height = `${Math.max(6, v * 100)}%`;
        el.className = i === frame.rootPc ? 'root' : tones.has(i) ? 'on' : '';
      });
      if (frame.detected) {
        const s = state();
        const typed = chordSymbol(frame.detected.chord, s.german);
        $('detName').textContent = `Erkannt: ${typed}`;
        $('detConf').textContent = `${Math.round(Math.min(1, frame.detected.score) * 100)} % sicher`;
        input.value = typed;
        render(typed);
        navigator.vibrate?.(15);
      }
    },
  };
}
