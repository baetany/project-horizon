// Build: bundles src/main.js into dist/game.js and copies static files.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
const watch = process.argv.includes('--watch');
mkdirSync('dist', { recursive: true });
const copy = () => {
  cpSync('index.html', 'dist/index.html'); cpSync('style.css', 'dist/style.css');
  cpSync('assets', 'dist/assets', { recursive: true });
  // local builds serve the models next to the page; the hosted build ships hosting/people-urls.json here instead
  writeFileSync('dist/assets/people/urls.json', '{}\n');
};
const opts = {
  entryPoints: ['src/main.js'], bundle: true, format: 'esm', target: 'es2020', outfile: 'dist/game.js',
  minify: !watch, sourcemap: false, legalComments: 'eof', logLevel: 'info',
  plugins: [{ name: 'copy', setup(b) { b.onEnd(() => copy()); } }],
};
if (watch) { const ctx = await esbuild.context(opts); await ctx.watch(); console.log('watching...'); }
else { await esbuild.build(opts); copy(); }
