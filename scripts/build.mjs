import { build } from 'esbuild';
import { readFile, writeFile, mkdir, cp, copyFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outdir = join(root, 'dist');

await mkdir(outdir, { recursive: true });

const common = {
  bundle: false,
  minify: true,
  legalComments: 'none',
  target: ['es2020'],
  logLevel: 'info'
};

// Concatenate the ordered js/ parts (shared global scope) and minify as one file.
const jsDir = join(root, 'js');
const partFiles = (await readdir(jsDir)).filter(f => f.endsWith('.js')).sort();
const combined = (await Promise.all(partFiles.map(f => readFile(join(jsDir, f), 'utf8')))).join('\n');

await Promise.all([
  build({ ...common, stdin: { contents: combined, loader: 'js', resolveDir: jsDir }, outfile: join(outdir, 'script.min.js') }),
  build({ ...common, entryPoints: [join(root, 'core.js')], outfile: join(outdir, 'core.min.js') }),
  build({ ...common, entryPoints: [join(root, 'styles.css')], outfile: join(outdir, 'styles.min.css') })
]);

await Promise.all([
  copyFile(join(root, 'supabase-config.js'), join(outdir, 'supabase-config.js')),
  copyFile(join(root, '.nojekyll'), join(outdir, '.nojekyll')),
  copyFile(join(root, 'manifest.json'), join(outdir, 'manifest.json')),
  copyFile(join(root, 'sw.js'), join(outdir, 'sw.js')),
  cp(join(root, 'assets'), join(outdir, 'assets'), { recursive: true })
]);

const html = await readFile(join(root, 'index.html'), 'utf8');
const rewritten = html
  .replace(/^[ \t]*<script src="js\/[^"]+" defer><\/script>[ \t]*\r?\n/gm, '')
  .replace('  <script src="core.js?v=', '  <script src="core.min.js?v=')
  .replace('styles.css?v=', 'styles.min.css?v=')
  .replace('</head>', '  <script src="script.min.js?v=20261206-split1" defer></script>\n</head>');

await writeFile(join(outdir, 'index.html'), rewritten);
console.log(`Built dist/ from ${partFiles.length} js parts (minified + deploy-ready index.html)`);