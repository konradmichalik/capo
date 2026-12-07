import { existingContext } from '../audio/context';
import { type MicFailure, micAllowed, onMicLost } from '../audio/mic';
import { createStore } from '../state/store';
import { createChords } from './chords';
import { $ } from './dom';
import { startLoop } from './loop';
import { createMetronomeView } from './metronome';
import { initInstall, initServiceWorker } from './pwa';
import { createSettings } from './settings';
import { createTuner } from './tuner';

type Tab = 'stimmen' | 'akkorde' | 'takt';

const TAB_VIEW: Record<Tab, string> = { stimmen: 'v-tuner', akkorde: 'v-chords', takt: 'v-metro' };
const START_ERRORS: Record<MicFailure, string> = {
  unsupported:
    'Dieser Browser erlaubt hier keinen Mikrofonzugriff. Öffne die Seite über https:// oder localhost.',
  denied:
    'Der Mikrofonzugriff wurde abgelehnt. Erlaube ihn in den Website-Einstellungen deines Browsers und tippe dann noch einmal.',
  failed: 'Das Mikrofon ließ sich nicht starten. Ist ein anderes Programm gerade darauf?',
};

const tabOf = (): Tab =>
  location.hash === '#akkorde' ? 'akkorde' : location.hash === '#takt' ? 'takt' : 'stimmen';

function safeStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function startApp() {
  const store = createStore(safeStorage());
  const tuner = createTuner(store);
  const chords = createChords(store);
  const metro = createMetronomeView(store);
  let micGranted = false;

  const settings = createSettings(store, {
    onTuningChange() {
      tuner.reset();
      settings.render();
      chords.restore();
    },
  });

  const startEl = $('start');
  const startTxt = $('startTxt');
  const setStartError = (reason: MicFailure) => {
    startTxt.textContent = START_ERRORS[reason];
    startTxt.classList.add('warn');
  };

  function showStart() {
    startEl.hidden = false;
    $('app').inert = true;
    $('startBtn').focus({ preventScroll: true });
  }
  function hideStart() {
    startEl.hidden = true;
    $('app').inert = false;
  }

  async function enterTuner() {
    micGranted ||= await micAllowed();
    // Während der Abfrage kann der Tab gewechselt oder die App in den Hintergrund gegangen sein
    if (tabOf() !== 'stimmen' || document.hidden) return;
    if (!micGranted) return showStart();
    const res = await tuner.activate();
    if (!res.ok && res.reason === 'cancelled') return;
    if (tabOf() !== 'stimmen') return tuner.deactivate();
    if (res.ok) hideStart();
    else {
      setStartError(res.reason);
      showStart();
    }
  }

  function route() {
    const tab = tabOf();
    for (const t of Object.keys(TAB_VIEW) as Tab[]) {
      $(TAB_VIEW[t]).classList.toggle('on', t === tab);
      const a = $(`nav-${t}`);
      if (t === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    // Das Metronom hängt weder von Instrument noch von Stimmung ab
    for (const id of ['instSeg', 'tuningBtn']) $(id).style.visibility = tab === 'takt' ? 'hidden' : '';
    if (tab !== 'akkorde') chords.stopListen();
    if (tab === 'stimmen') void enterTuner();
    else {
      tuner.deactivate();
      hideStart();
    }
  }

  $('startBtn').addEventListener('click', async () => {
    const res = await tuner.activate();
    if (res.ok) {
      micGranted = true;
      hideStart();
    } else if (res.reason !== 'cancelled') setStartError(res.reason);
  });
  // Gerät abgezogen oder Berechtigung entzogen: Verbraucher zurücksetzen und den Startdialog mit Hinweis zeigen
  onMicLost(() => {
    tuner.deactivate();
    chords.stopListen();
    if (tabOf() === 'stimmen') {
      setStartError('failed');
      showStart();
    }
  });
  $('chordsOnly').addEventListener('click', () => {
    hideStart();
    location.hash = '#akkorde';
  });
  addEventListener('hashchange', route);
  // Startet das Mikrofon ohne Startdialog, lässt der Browser den Ton erst nach der ersten Berührung laufen
  for (const ev of ['pointerdown', 'keydown']) {
    document.addEventListener(ev, () => void existingContext()?.resume(), { capture: true });
  }

  // App im Hintergrund: Mikrofon und Takt stoppen, Audio-Uhr anhalten. Beim Zurückkehren startet der Tuner von selbst.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      tuner.deactivate();
      chords.stopListen();
      metro.stop();
      void existingContext()?.suspend();
    } else {
      void existingContext()?.resume();
      if (tabOf() === 'stimmen') route();
    }
  });

  store.subscribe((s, prev) => {
    if (s.bpm !== prev.bpm || s.meter !== prev.meter) metro.refresh(prev.meter);
    if (s.a4 !== prev.a4) tuner.retune();
    if (
      s.a4 !== prev.a4 ||
      s.flats !== prev.flats ||
      s.german !== prev.german ||
      s.lefty !== prev.lefty ||
      s.chromatic !== prev.chromatic
    ) {
      settings.render();
      tuner.refresh();
      chords.refresh();
    }
  });

  initInstall();
  initServiceWorker();
  settings.render();
  chords.restore();
  tuner.refresh();
  route();

  startLoop([
    { name: 'tuner', run: (t) => tabOf() === 'stimmen' && tuner.tick(t) },
    { name: 'akkorde', run: (t) => chords.tick(t) },
    { name: 'metronom', run: () => metro.tick() },
  ]);
}
