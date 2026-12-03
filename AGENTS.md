# capo

Vite + TypeScript PWA: guitar, ukulele and bass tuner, chord finder, metronome. No backend. German UI, English code and docs.

## Commands

- `npm run check`: Biome, `tsc --noEmit` and Vitest. Run it before every commit.
- `npm run build`: type check, production build, generates `dist/sw.js` from `src/sw.template.js`.
- `npm run dev` / `npm run preview`: dev server / serve `dist/`. The service worker only registers in the production build.
- Use `rtk proxy npx vitest run` if a command wrapper hides the test output.

## Structure

- `src/core`: pure logic, no DOM, fully unit tested. Keep it that way.
- `src/audio`: the only code that touches microphone, wake lock and AudioContext. One owner per resource (`acquireMic`/`releaseMic`, `wantWake`/`dropWake`).
- `src/state/store.ts`: every read of `localStorage` goes through `sanitize`. Add a field there and in `DEFAULTS` together.
- `src/ui`: views. Render with `setHtml`, never plain `innerHTML` on a container that can hold focus. Escape every interpolated string with `esc`.

## Conventions

- Notes are stored in English notation (`Bb`). German display (`B`, `H`) is a view concern: `display()`, `chordSymbol(chord, german)`, `parseChord(text, { german })`. Never parse stored strings with `german: true`.
- Motion (`transition`, `animation`) belongs in `src/styles/motion.css` inside `prefers-reduced-motion: no-preference`.
- Every `<button>` has an explicit `type`. Interactive elements are keyboard operable and at least 44 px where possible.
- Async mic starts can be cancelled: check the epoch or pending flag after every `await acquireMic`.
- Cache and storage keys are versioned. Changing the stored shape means a new `capo.vN` key and a migration in `createStore`.

## Known gaps

- No browser end-to-end tests. Audio paths were checked manually with a fake `getUserMedia` stream.
- Touch targets in the segmented controls are 34 to 40 px, forced-colors mode has no dedicated styles, chromatic mode dims the string keys with opacity.
