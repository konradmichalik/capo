import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Liegen in dist/, werden von der App aber nie angefragt. _headers fehlt auf Hosts, die es auswerten, und ließe cache.addAll() scheitern. */
const NOT_PRECACHED = new Set(['sw.js', '_headers', 'third-party-notices.txt']);

/** Schreibt dist/sw.js mit der Liste aller gebauten Dateien. Die Version ist ein Hash über deren Inhalt. */
function serviceWorker(): Plugin {
  let root = process.cwd();
  let outDir = 'dist';
  return {
    name: 'capo-service-worker',
    apply: 'build',
    configResolved(c) {
      root = c.root;
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const files = walk(outDir)
        .map((f) => relative(outDir, f))
        .filter((f) => !NOT_PRECACHED.has(f) && !f.endsWith('.map'))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const precache = files.map((f) => `./${f}`);
      const tpl = readFileSync(join(root, 'src/sw.template.js'), 'utf8');
      const out = tpl
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__PRECACHE__', JSON.stringify(precache));
      writeFileSync(join(outDir, 'sw.js'), out);
    },
  };
}

export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: false },
  plugins: [serviceWorker()],
});
