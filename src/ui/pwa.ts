import { $ } from './dom';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

let installEvt: InstallPromptEvent | null = null;

const standalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function renderInstall() {
  $('installRow').hidden = standalone();
  $('installBtn').hidden = !installEvt;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  $('installHint').textContent = installEvt
    ? ''
    : ios
      ? 'Safari: Teilen → Zum Home-Bildschirm'
      : 'Im Browsermenü: App installieren';
}

export function initInstall() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvt = e as InstallPromptEvent;
    renderInstall();
  });
  addEventListener('appinstalled', () => {
    installEvt = null;
    renderInstall();
  });
  $('installBtn').addEventListener('click', async () => {
    if (!installEvt) return;
    await installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    renderInstall();
  });
  renderInstall();
}

/** Service Worker nur im Build. Eine neue Version wartet, bis die Person "Aktualisieren" tippt. */
export function initServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol))
    return;
  const toast = $('toast');
  let updateRequested = false;
  const offer = (worker: ServiceWorker) => {
    toast.hidden = false;
    $('toastReload').onclick = () => {
      updateRequested = true;
      worker.postMessage('SKIP_WAITING');
    };
  };
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then(
    (reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        });
      });
    },
    () => {},
  );
  // Nur auf Wunsch neu laden. Beim ersten Besuch übernimmt der Worker die Seite ebenfalls (clients.claim),
  // das darf weder Mikrofon-Dialog noch Eingaben unterbrechen.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) location.reload();
  });
}
