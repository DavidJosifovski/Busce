import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

/** Fills the service worker with the list of built files, so the app opens offline. */
function precache(): Plugin {
  return {
    name: 'precache',
    apply: 'build',
    closeBundle() {
      const files = (readdirSync('dist', { recursive: true, withFileTypes: true }))
        .filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^.*?dist\//, ''));
      const hash = createHash('sha1');
      for (const f of files) hash.update(readFileSync(`dist/${f}`));
      const sw = readFileSync('dist/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('[/*__FILES__*/]', JSON.stringify(['./', ...files]));
      writeFileSync('dist/sw.js', sw);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [precache()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
});
