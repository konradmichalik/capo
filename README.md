# capo

A tuner, chord finder and metronome for guitar, ukulele and bass that runs in the browser and installs as an app. It exists because most tuner apps want an account, a subscription or an internet connection, and none of them show how to play the chord you just tuned up for. capo works offline, keeps its settings on the device and never sends audio anywhere.

## ✨ Features

- **Tuner**: detects the plucked string by itself, shows the deviation in cents, tracks which strings are done. Auto, locked-string and chromatic mode, adjustable A4 (415 to 466 Hz), reference tone.
- **Tunings**: standard, half step down, drop D, DADGAD, open G and D for guitar; four ukulele tunings; bass with 4 or 5 strings. Custom tunings up to 12 strings.
- **Chords**: type `dm`, `F#7` or `Bbmaj7` and get fingerings for the current tuning, with fingering numbers and barre. Curated shapes for standard tuning, computed shapes for everything else.
- **Chord listening**: play a chord and the app names it.
- **Metronome**: 30 to 240 BPM, 2/4, 3/4, 4/4 and 6/8, tap tempo.
- **Notation**: German (`H`, `B`) or English (`B`, `Bb`), sharps or flats, left-handed diagrams.

## 🔥 Installation

### Requirements

- Node.js 22.12 or newer
- A browser with Web Audio and `getUserMedia` (current Chrome, Safari, Firefox). The microphone needs HTTPS or `localhost`.

```bash
git clone <repository-url> capo
cd capo
npm install
```

## 🚀 Quick start

```bash
npm run dev
```

Open the printed `localhost` address and tap **Mikrofon freigeben**. Pluck the low E string: the app shows the note and how far off it is.

## 📖 How it works

- **Pitch**: the microphone signal goes through the McLeod Pitch Method on a window sized for the lowest string of the chosen tuning. The result is median-smoothed over the last five readings.
- **Chords**: the spectrum is folded into a 12-bin chroma vector, overtones are damped, and the vector is matched against chord templates. A chord is only reported after four consistent readings.
- **Fingerings**: a generator searches fret combinations within a four-fret window and ranks them. Eight strings is the limit, because the search grows by about a factor of four per string.
- **Microphone**: it runs only while the tuner or chord listening is on screen. Leaving the tab, hiding the app or losing the device releases it.

## 🏗️ Architecture

```
src/
  core/    Pure logic without DOM: notes, chords, fingerings, pitch, chroma, tempo
  audio/   Browser audio: shared context, microphone, wake lock, synth, metronome engine
  state/   Validated, immutable settings in localStorage
  ui/      Views and wiring: tuner, chords, metronome, settings, app shell
  styles/  CSS per view; all motion lives in motion.css
tests/     Vitest: core logic, store, diagram
```

New instruments and tunings are data in `src/core/instruments.ts`.

## 🔒 Security

No audio, setting or usage data leaves the device. The app makes no requests to third parties, and the font is bundled. Settings are validated when read, so a damaged `localStorage` entry falls back to defaults.

`public/_headers` lists the response headers a static host should send (Content Security Policy, Permissions Policy, cache rules). The file format is the one Netlify and Cloudflare Pages read. Other hosts need the same values in their own configuration. GitHub Pages cannot set custom response headers, so these protections do not apply there.

## 🧑‍💻 Contributing

```bash
npm run check   # lint, type check and tests
npm run build   # production build into dist/, including the service worker
npm run preview # serve dist/ locally
```

Core logic is written test first. A bug fix starts with a failing test, for example a regression case in `tests/voicings.test.ts`. There are no browser tests yet. The audio paths were verified by hand with a simulated microphone.

## ⭐ License

[MIT](LICENSE). The bundled font and icons keep their own licenses, see [`public/third-party-notices.txt`](public/third-party-notices.txt).
