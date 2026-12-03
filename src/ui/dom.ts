export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt im Markup`);
  return el as T;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string | number) => String(s).replace(/[&<>"']/g, (c) => ESC[c] as string);

export const icon = (id: string, extra = '') =>
  `<svg class="i" aria-hidden="true" ${extra}><use href="#i-${id}"/></svg>`;

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Ersetzt den Inhalt und gibt dem gleichen Element wieder den Fokus, sonst fällt der Tastaturfokus auf die Seite zurück. */
export function setHtml(container: HTMLElement, html: string) {
  const a = document.activeElement;
  let selector: string | null = null;
  if (a instanceof HTMLElement && a !== container && container.contains(a)) {
    const key = Object.keys(a.dataset)[0];
    if (a.id) selector = `#${CSS.escape(a.id)}`;
    else if (key) selector = `[data-${key}=${JSON.stringify(a.dataset[key])}]`;
  }
  container.innerHTML = html;
  if (selector) container.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
}
