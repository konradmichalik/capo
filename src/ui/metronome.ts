import { createMetronome } from '../audio/metronome';
import { dropWake, wantWake } from '../audio/wake';
import { METERS, swingDirection, tempoName } from '../core';
import type { Store } from '../state/store';
import { $, icon, prefersReducedMotion, setHtml } from './dom';

const OWNER = 'metronome';
const SWING_DEG = 26;
const HOLD_DELAY_MS = 400;
const HOLD_REPEAT_MS = 60;

export function createMetronomeView(store: Store) {
  const engine = createMetronome(
    () => store.get().bpm,
    () => store.get().meter,
  );
  const reduced = prefersReducedMotion();
  const arm = $('arm');
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let taps: number[] = [];

  const setBpm = (v: number) => store.set({ bpm: v });

  function renderTempo() {
    const { bpm } = store.get();
    $('bpm').textContent = String(bpm);
    $<HTMLInputElement>('bpmR').value = String(bpm);
    $('tname').textContent = tempoName(bpm);
  }

  function renderMeter() {
    const { meter } = store.get();
    setHtml(
      $('meterSeg'),
      METERS.map(
        (m) =>
          `<button type="button" data-m="${m.beats}" aria-pressed="${m.beats === meter}">${m.label}</button>`,
      ).join(''),
    );
    $('beats').innerHTML = Array.from(
      { length: meter },
      (_, i) => `<i class="${i === 0 || (meter === 6 && i === 3) ? 'acc' : ''}"></i>`,
    ).join('');
  }

  function renderButton() {
    const btn = $('metroBtn');
    btn.classList.toggle('on', engine.running);
    btn.innerHTML = engine.running
      ? `${icon('stop')}<span>Stopp</span>`
      : `${icon('play')}<span>Start</span>`;
  }

  function resetVisuals() {
    for (const d of $('beats').children) d.classList.remove('on');
    arm.style.transitionDuration = '.6s';
    arm.style.transform = `rotate(${-SWING_DEG}deg)`;
  }

  async function toggle() {
    if (engine.busy) return;
    if (engine.running) {
      engine.stop();
      dropWake(OWNER);
      resetVisuals();
    } else {
      await engine.start();
      if (engine.running) wantWake(OWNER);
    }
    renderButton();
  }

  /** Taste gedrückt halten wiederholt den Schritt. Ein Klick mit detail 0 kommt von der Tastatur. */
  function bindStepper(id: string, delta: number) {
    const el = $(id);
    const stop = () => {
      if (holdTimer) clearTimeout(holdTimer);
      holdTimer = null;
    };
    el.addEventListener('pointerdown', () => {
      stop();
      setBpm(store.get().bpm + delta);
      holdTimer = setTimeout(function repeat() {
        setBpm(store.get().bpm + delta);
        holdTimer = setTimeout(repeat, HOLD_REPEAT_MS);
      }, HOLD_DELAY_MS);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, stop);
    el.addEventListener('click', (e) => {
      if (e.detail === 0) setBpm(store.get().bpm + delta);
    });
  }

  bindStepper('bpmM', -1);
  bindStepper('bpmP', 1);
  $('bpmR').addEventListener('input', (e) => setBpm(Number((e.target as HTMLInputElement).value)));
  $('meterSeg').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-m]');
    if (!b) return;
    store.set({ meter: Number(b.dataset.m) });
    engine.resetBeat();
  });
  $('tapBtn').addEventListener('click', () => {
    const t = performance.now();
    if (taps.length && t - (taps[taps.length - 1] as number) > 2000) taps = [];
    taps = [...taps, t].slice(-5);
    if (taps.length >= 2)
      setBpm(60000 / (((taps[taps.length - 1] as number) - (taps[0] as number)) / (taps.length - 1)));
    if (!reduced) {
      $('tapBtn').animate([{ transform: 'scale(.92)' }, { transform: 'none' }], {
        duration: 180,
        easing: 'cubic-bezier(.3,1.4,.5,1)',
      });
    }
  });
  $('metroBtn').addEventListener('click', () => void toggle());

  renderTempo();
  renderMeter();
  renderButton();

  return {
    get running() {
      return engine.running;
    },
    refresh(prevMeter: number) {
      renderTempo();
      if (prevMeter !== store.get().meter) renderMeter();
    },
    /** Pro Frame: erklungene Schläge in Anzeige und Pendel übersetzen. */
    tick() {
      if (!engine.running) return;
      const { bpm } = store.get();
      for (const e of engine.due()) {
        const dots = $('beats').children;
        for (let i = 0; i < dots.length; i++) dots[i]?.classList.toggle('on', i === e.beat);
        arm.style.transitionDuration = `${(60 / bpm).toFixed(3)}s`;
        arm.style.transform = `rotate(${swingDirection(e.tick) * SWING_DEG}deg)`;
      }
    },
    /** App im Hintergrund: der Takt hängt an der Audio-Uhr und stoppt mit ihr. */
    stop() {
      if (!engine.running && !engine.busy) return;
      engine.stop();
      dropWake(OWNER);
      resetVisuals();
      renderButton();
    },
  };
}
