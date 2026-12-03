import { display, guessOctaves, INSTRUMENTS, noteName, parseTuning, pcName, type Tuning } from '../core';
import type { Store } from '../state/store';
import { $, esc, icon, setHtml } from './dom';
import { instrumentOf, notesLabel, tuningOf, tuningsOf } from './selectors';

export interface SettingsHooks {
  /** Stimmung oder Instrument wurde gewechselt: Tuner und Akkorde zurücksetzen. */
  onTuningChange(): void;
}

export function createSettings(store: Store, hooks: SettingsHooks) {
  const sheet = $<HTMLDialogElement>('sheet');
  const state = () => store.get();

  function renderInst() {
    const s = state();
    const html = INSTRUMENTS.map(
      (i) =>
        `<button type="button" data-inst="${i.id}" aria-pressed="${i.id === s.inst}">${esc(i.name)}</button>`,
    ).join('');
    setHtml($('instSeg'), html);
    setHtml($('instSeg2'), html);
    setHtml(
      $('picks'),
      INSTRUMENTS.map(
        (i) =>
          `<button type="button" class="pick" data-inst="${i.id}" aria-pressed="${i.id === s.inst}"><b>${esc(i.name)}</b><span>${esc(notesLabel(s, tuningOf(s, i)))}</span></button>`,
      ).join(''),
    );
  }

  function renderTunings() {
    const s = state();
    const cur = tuningOf(s);
    setHtml(
      $('tuneList'),
      tuningsOf(s)
        .map((x) => {
          const checked = x.id === cur.id;
          const del = x.custom
            ? `<button type="button" class="del" data-del="${esc(x.id)}" aria-label="${esc(x.name)} löschen">${icon('trash', 'style="width:18px;height:18px"')}</button>`
            : '';
          return `<div style="display:flex;align-items:center"><button type="button" class="opt" role="radio" tabindex="${checked ? 0 : -1}" data-t="${esc(x.id)}" aria-checked="${checked}"><span class="radio"></span><span class="n">${esc(x.name)}</span><span class="t">${esc(notesLabel(s, x))}</span></button>${del}</div>`;
        })
        .join(''),
    );
  }

  function renderValues() {
    const s = state();
    $('a4v').textContent = `${s.a4} Hz`;
    $('acc0').setAttribute('aria-pressed', String(!s.flats));
    $('acc1').setAttribute('aria-pressed', String(s.flats));
    $('ger1').setAttribute('aria-pressed', String(s.german));
    $('ger0').setAttribute('aria-pressed', String(!s.german));
    $('lefty').setAttribute('aria-checked', String(s.lefty));
    $<HTMLInputElement>('custom').placeholder = s.german ? 'z. B. D A D G H D' : 'z. B. D A D G B D';
  }

  function selectTuning(id: string) {
    const s = state();
    store.set({ tuning: { ...s.tuning, [s.inst]: id } });
    hooks.onTuningChange();
  }

  function setInst(id: string) {
    if (state().inst === id) return;
    store.set({ inst: id });
    hooks.onTuningChange();
  }

  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-inst]');
    if (b?.dataset.inst) setInst(b.dataset.inst);
  });

  $('tuneList').addEventListener('click', (e) => {
    const target = e.target as Element;
    const d = target.closest<HTMLElement>('[data-del]');
    if (d) {
      const s = state();
      const inst = instrumentOf(s);
      const id = d.dataset.del;
      const tuning = { ...s.tuning };
      if (tuning[inst.id] === id) delete tuning[inst.id];
      store.set({
        custom: { ...s.custom, [inst.id]: (s.custom[inst.id] ?? []).filter((t) => t.id !== id) },
        tuning,
      });
      hooks.onTuningChange();
      return;
    }
    const b = target.closest<HTMLElement>('[data-t]');
    if (b?.dataset.t) selectTuning(b.dataset.t);
  });

  // Radiogruppe: Pfeiltasten wechseln die Auswahl, nur die gewählte Option ist ein Tab-Stopp
  $('tuneList').addEventListener('keydown', (e) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'];
    if (!keys.includes(e.key)) return;
    if ((document.activeElement as HTMLElement | null)?.getAttribute('role') !== 'radio') return;
    e.preventDefault();
    const opts = [...$('tuneList').querySelectorAll<HTMLElement>('[role=radio]')];
    const i = opts.indexOf(document.activeElement as HTMLElement);
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
    const next = opts[(i + step + opts.length) % opts.length];
    if (next?.dataset.t) {
      selectTuning(next.dataset.t);
      $('tuneList')
        .querySelector<HTMLElement>(`[data-t="${CSS.escape(next.dataset.t)}"]`)
        ?.focus();
    }
  });

  $('addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const s = state();
    const inst = instrumentOf(s);
    const input = $<HTMLInputElement>('custom');
    const first = inst.tunings[0] as Tuning;
    const ms = guessOctaves(input.value.trim(), parseTuning(first.notes) as number[], { german: s.german });
    if (!ms || ms.some((m) => m < 12 || m > 108)) {
      $('addErr').textContent =
        'Bitte Noten mit Leerzeichen trennen, z. B. D A D G A D oder D2 A2 D3 G3 A3 D4.';
      return;
    }
    const id = `c${Date.now().toString(36)}`;
    const name = ms.map((m) => display(pcName(m % 12, s.flats), s.german)).join('');
    const entry: Tuning = { id, name, notes: ms.map((m) => noteName(m, s.flats)).join(' '), custom: true };
    store.set({
      custom: { ...s.custom, [inst.id]: [...(s.custom[inst.id] ?? []), entry] },
      tuning: { ...s.tuning, [inst.id]: id },
    });
    input.value = '';
    $('addErr').textContent = '';
    hooks.onTuningChange();
  });

  $('openSettings').addEventListener('click', () => sheet.showModal());
  $('tuningBtn').addEventListener('click', () => sheet.showModal());
  $('closeSheet').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) sheet.close();
  });
  // Nach unten wischen schließt das Sheet
  let sy: number | null = null;
  sheet.addEventListener(
    'touchstart',
    (e) => {
      sy =
        ($('sheet').querySelector('.sheet') as HTMLElement).scrollTop <= 0
          ? (e.touches[0]?.clientY ?? null)
          : null;
    },
    { passive: true },
  );
  sheet.addEventListener('touchend', (e) => {
    if (sy !== null && (e.changedTouches[0]?.clientY ?? 0) - sy > 90) sheet.close();
    sy = null;
  });

  const setA4 = (v: number) => store.set({ a4: v });
  $('a4m').addEventListener('click', () => setA4(state().a4 - 1));
  $('a4p').addEventListener('click', () => setA4(state().a4 + 1));
  $('acc0').addEventListener('click', () => store.set({ flats: false }));
  $('acc1').addEventListener('click', () => store.set({ flats: true }));
  $('ger1').addEventListener('click', () => store.set({ german: true }));
  $('ger0').addEventListener('click', () => store.set({ german: false }));
  $('lefty').addEventListener('click', () => store.set({ lefty: !state().lefty }));

  return {
    render() {
      renderInst();
      renderTunings();
      renderValues();
    },
  };
}
