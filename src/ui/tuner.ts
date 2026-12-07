import { existingContext } from '../audio/context';
import { acquireMic, type MicResult, type MicTap, releaseMic, tapMic } from '../audio/mic';
import { PitchTracker } from '../audio/pitch-tracker';
import { isSounding, pluck } from '../audio/synth';
import { dropWake, wantWake } from '../audio/wake';
import { midiToFreq, octaveOf, pcLabel, type Spelling } from '../core';
import type { Store } from '../state/store';
import { $, esc, icon, prefersReducedMotion } from './dom';
import { midisOf, notesLabel, spellingOf, tuningOf } from './selectors';

const IN_TUNE_CENTS = 4;
const HOLD_MS = 450;
const FAR_CENTS = 60;
const OWNER = 'tuner';

/** Stimmgerät: Mikrofon, Tonhöhenerkennung, Anzeige. Läuft nur, solange der Tab sichtbar ist. */
export type ActivateResult = MicResult | { ok: false; reason: 'cancelled' };

export function createTuner(store: Store) {
  const view = $('v-tuner');
  let tap: MicTap | null = null;
  let tracker: PitchTracker | null = null;
  let active = false;
  let tuned = new Set<number>();
  let locked: number | null = null;
  let target: number | null = null;
  let hasSignal = false;
  let okSince = 0;
  let wantCents = 0;
  let shownCents = 0;
  let vel = 0;
  let lastT = 0;
  let builtKeys = '';
  let pending: Promise<ActivateResult> | null = null;
  let epoch = 0;
  let lastSpoken = '';
  let lastSpokenAt = 0;
  let asleep = false;
  const reduced = prefersReducedMotion();
  const isAsleep = () => existingContext()?.state === 'suspended';
  const isHeld = () => view.classList.contains('held');

  const state = () => store.get();
  // Pro Frame gebraucht, ändern sich aber nur mit den Einstellungen: reset() und refresh() leiten sie neu ab
  let strings: number[] = [];
  let spelling: Spelling = { flats: false, german: false };
  const label = (pc: number) => pcLabel(pc, spelling);

  function sync() {
    const s = state();
    const t = tuningOf(s);
    strings = midisOf(t);
    spelling = spellingOf(s, t);
  }
  sync();

  function nextUntuned(): number | null {
    const n = strings.length;
    for (let i = 0; i < n; i++) if (!tuned.has(i)) return i;
    return null;
  }

  /** Die Tasten bleiben bestehen und werden nur aktualisiert, sonst verliert der Tastaturfokus sein Ziel. */
  function renderKeys() {
    const m = strings;
    const next = nextUntuned();
    const chromatic = state().chromatic;
    const names = m.map((midi) => label(midi % 12));
    const signature = names.join('|');
    const keys = $('keys');
    if (signature !== builtKeys) {
      builtKeys = signature;
      keys.innerHTML = names
        .map(
          (n, i) =>
            `<button type="button" data-i="${i}" aria-pressed="false">${esc(n)}<span class="chk">${icon('check')}</span><span class="lock">${icon('lock')}</span></button>`,
        )
        .join('');
    }
    m.forEach((midi, i) => {
      const btn = keys.children[i] as HTMLElement | undefined;
      if (!btn) return;
      btn.className = [
        'key',
        tuned.has(i) && 'done',
        locked === i && 'locked',
        target === i && hasSignal && 'hit',
        next === i && !chromatic && 'next',
      ]
        .filter(Boolean)
        .join(' ');
      btn.setAttribute('aria-pressed', String(locked === i));
      btn.setAttribute(
        'aria-label',
        `Saite ${names[i]}${octaveOf(midi)}${tuned.has(i) ? ', gestimmt' : ''}${locked === i ? ', fixiert' : ''}`,
      );
    });
    keys.style.flexDirection = state().lefty ? 'row-reverse' : 'row';
  }

  function renderMode() {
    const s = state();
    view.classList.toggle('chromatic', s.chromatic);
    const done = tuned.size;
    const total = strings.length;
    const text = s.chromatic
      ? 'Chromatisch'
      : locked !== null
        ? 'Saite fixiert'
        : done
          ? `${done} von ${total} gestimmt`
          : 'Auto-Erkennung';
    $('modeTxt').textContent = text;
    $('modeBtn').setAttribute('aria-label', `Modus: ${text}. Tippen zum Wechseln`);
  }

  function renderHeader() {
    const s = state();
    const t = tuningOf(s);
    $('tuningName').textContent = t.name;
    $('tuningNotes').textContent = notesLabel(s, t);
    $('tuningBtn').setAttribute('aria-label', `Stimmung wählen, aktuell ${t.name} ${notesLabel(s, t)}`);
  }

  function celebrate() {
    if (reduced) return;
    const b = $('burst');
    b.classList.remove('go');
    void b.getBoundingClientRect();
    b.classList.add('go');
  }

  function message(c: number, far: boolean, ref: number): string {
    if (Math.abs(c) <= IN_TUNE_CENTS) {
      const n = nextUntuned();
      if (state().chromatic) return 'Sauber getroffen';
      if (n === null) return 'Alle Saiten gestimmt, viel Spaß!';
      return `Weiter mit der ${label((strings[n] as number) % 12)}-Saite`;
    }
    if (far) return `Weit daneben, Ziel ist ${label(ref % 12)}${octaveOf(ref)}`;
    const dir = c > 0 ? 'hoch' : 'tief';
    const act = c > 0 ? 'lockern' : 'spannen';
    return Math.abs(c) > 20 ? `Zu ${dir}, Saite ${act}` : `Etwas zu ${dir}, leicht ${act}`;
  }

  /** Ton verklungen: letzte Messung stehen lassen, damit man in Ruhe ablesen kann, ob es zu hoch oder zu tief war. */
  function hold() {
    view.classList.add('held');
    view.classList.remove('ok');
    $('badge').classList.remove('on');
    setText('msg', `Letzte Messung: ${$('msg').textContent}`);
    okSince = 0;
    hasSignal = false;
    renderKeys();
  }

  function showIdle() {
    asleep = isAsleep();
    view.classList.add('idle');
    view.classList.remove('ok', 'held');
    $('badge').classList.remove('on');
    okSince = 0;
    wantCents = 0;
    target = locked;
    hasSignal = false;
    const n = nextUntuned();
    const chromatic = state().chromatic;
    const hint = !active
      ? 'Mikrofon ist aus'
      : asleep
        ? 'Tippe einmal auf den Bildschirm, dann zupfen'
        : chromatic || n === null
          ? 'Zupf eine Saite'
          : `Zupf die ${label((strings[n] as number) % 12)}-Saite`;
    setText('msg', hint);
    // #msg ist keine Live-Region: der Hinweis zum Antippen muss Screenreader über #sr erreichen
    if (asleep) setText('sr', hint);
    setText('noteL', '–');
    setText('noteO', '');
    setText('cents', '');
    setText('hz', '');
    renderKeys();
    renderMode();
  }

  /** Schreibt nur bei Änderung, sonst löst jeder Frame eine Neuausgabe aus. */
  function setText(id: string, text: string) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text;
  }

  /** Sprechtext für Screenreader: grobe Rückmeldung, höchstens alle 1,5 s und nur bei Änderung. */
  function announce(text: string, now: number) {
    if (text === lastSpoken || now - lastSpokenAt < 1500) return;
    lastSpoken = text;
    lastSpokenAt = now;
    $('sr').textContent = text;
  }

  function show(midi: number, freq: number, now: number) {
    const m = strings;
    const s = state();
    let ref: number;
    let idx: number | null = null;
    if (s.chromatic) {
      ref = Math.round(midi);
    } else if (locked !== null) {
      idx = locked;
      ref = m[idx] as number;
    } else {
      idx = m.reduce((b, st, i) => (Math.abs(st - midi) < Math.abs((m[b] as number) - midi) ? i : b), 0);
      ref = m[idx] as number;
    }
    const cents = (midi - ref) * 100;
    const far = Math.abs(cents) > FAR_CENTS;
    const shownNote = far ? Math.round(midi) : ref;
    if (!hasSignal || target !== idx) {
      hasSignal = true;
      target = idx;
      // Neue Zielsaite: die Bestätigung der vorigen darf nicht weiterlaufen, sonst wird die nächste nie gewertet
      okSince = 0;
      view.classList.remove('ok');
      $('badge').classList.remove('on');
      renderKeys();
    }
    view.classList.remove('idle', 'held');
    setText('noteL', label(shownNote % 12));
    setText('noteO', String(octaveOf(shownNote)));
    const c = Math.round(cents);
    setText('cents', Math.abs(c) <= 1 ? '±0 ct' : `${c > 0 ? '+' : '−'}${Math.abs(c)} ct`);
    setText('hz', `${freq.toFixed(1).replace('.', ',')} Hz`);
    wantCents = Math.max(-50, Math.min(50, cents));
    if (Math.abs(cents) <= IN_TUNE_CENTS) {
      if (!okSince) okSince = now;
      if (now - okSince > HOLD_MS && !view.classList.contains('ok')) {
        view.classList.add('ok');
        $('badge').classList.add('on');
        celebrate();
        if (idx !== null && !tuned.has(idx)) {
          tuned = new Set([...tuned, idx]);
          navigator.vibrate?.(35);
          if (locked !== null) locked = nextUntuned();
          renderKeys();
          renderMode();
        }
      }
    } else {
      okSince = 0;
      view.classList.remove('ok');
      $('badge').classList.remove('on');
    }
    const msg = message(cents, far, ref);
    setText('msg', msg);
    announce(`${label(shownNote % 12)}${octaveOf(shownNote)}: ${msg}`, now);
  }

  function resetTuning() {
    tuned = new Set();
    locked = null;
    target = null;
    hasSignal = false;
    sync();
    tracker?.reconfigure(strings, state().a4);
    renderHeader();
    showIdle();
  }

  function retune() {
    tracker?.reconfigure(strings, state().a4);
  }

  function stopAudio() {
    tap?.dispose();
    tap = null;
    tracker = null;
    releaseMic(OWNER);
    dropWake(OWNER);
  }

  $('keys').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.key');
    if (!b) return;
    const i = Number(b.dataset.i);
    locked = locked === i ? null : i;
    target = locked;
    if (locked !== null && state().chromatic) store.set({ chromatic: false });
    renderKeys();
    renderMode();
  });
  $('refBtn').addEventListener('click', () => {
    const i = locked ?? target ?? nextUntuned() ?? 0;
    pluck(midiToFreq(strings[i] as number, state().a4));
  });
  $('modeBtn').addEventListener('click', () => {
    locked = null;
    store.set({ chromatic: !state().chromatic });
    renderMode();
    renderKeys();
  });

  /**
   * Startet das Mikrofon, aus einer Nutzergeste heraus, wenn es das erste Mal ist.
   * Wird währenddessen deaktiviert, endet der Aufruf mit 'cancelled' und das Mikrofon ist wieder frei.
   */
  function activate(): Promise<ActivateResult> {
    if (active) return Promise.resolve({ ok: true });
    // Ein früherer, inzwischen abgebrochener Start darf einen neuen Wunsch nicht verschlucken
    if (pending) return pending.then((r) => (!r.ok && r.reason === 'cancelled' ? activate() : r));
    pending = (async (): Promise<ActivateResult> => {
      const mine = epoch;
      const res = await acquireMic(OWNER);
      if (mine !== epoch) {
        if (res.ok) releaseMic(OWNER);
        return { ok: false, reason: 'cancelled' };
      }
      if (!res.ok) return res;
      tap = tapMic({ band: true });
      if (!tap) {
        releaseMic(OWNER);
        return { ok: false, reason: 'failed' };
      }
      tracker = new PitchTracker(tap, strings, state().a4);
      active = true;
      view.classList.add('listening');
      wantWake(OWNER);
      showIdle();
      return { ok: true };
    })().finally(() => {
      pending = null;
    });
    return pending;
  }

  return {
    activate,
    deactivate() {
      epoch++;
      releaseMic(OWNER);
      if (!active) return;
      active = false;
      view.classList.remove('listening');
      stopAudio();
      showIdle();
    },
    /** Pro Frame, nur solange der Tab sichtbar ist. */
    tick(t: number) {
      if (active && tracker) {
        if (isSounding(t)) {
          tracker.reset();
          if (hasSignal) showIdle();
        } else {
          const r = tracker.poll(t);
          if (r.kind === 'pitch') show(r.midi, r.freq, t);
          else if (r.kind === 'idle' && hasSignal) hold();
          // Der Browser hat den Ton erst nach der ersten Berührung freigegeben: Hinweis aktualisieren
          if (!hasSignal && !isHeld() && asleep !== isAsleep()) showIdle();
        }
      }
      const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
      lastT = t;
      if (reduced) {
        if (shownCents === wantCents) return;
        shownCents = wantCents;
      } else {
        const settled = Math.abs(wantCents - shownCents) < 0.01 && Math.abs(vel) < 0.01;
        if (settled) return;
        vel += (90 * (wantCents - shownCents) - 15 * vel) * dt;
        shownCents += vel * dt;
      }
      $('needle').setAttribute('transform', `translate(${(shownCents * 3.4).toFixed(2)} 0)`);
    },
    /** Stimmung oder Instrument wurde geändert. */
    reset: resetTuning,
    /** Kammerton wurde geändert: Messung neu einrichten, ohne den Fortschritt zu verwerfen. */
    retune,
    /** Nur Beschriftungen und Spiegelung neu zeichnen. */
    refresh() {
      sync();
      // Eine stehengebliebene Messung passt nicht mehr zur geänderten Schreibweise, Stimmung oder zum Modus
      if (isHeld()) showIdle();
      renderHeader();
      renderKeys();
      renderMode();
    },
  };
}
