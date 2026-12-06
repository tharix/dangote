import { build } from 'esbuild';
import { readFile, writeFile, mkdir, cp, copyFile } from 'node:fs/promises';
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

await Promise.all([
  build({ ...common, entryPoints: [join(root, 'script.js')], outfile: join(outdir, 'script.min.js') }),
  build({ ...common, entryPoints: [join(root, 'core.js')], outfile: join(outdir, 'core.min.js') }),
  build({ ...common, entryPoints: [join(root, 'styles.css')], outfile: join(outdir, 'styles.min.css') })
]);

await Promise.all([
  copyFile(join(root, 'supabase-config.js'), join(outdir, 'supabase-config.js')),
  copyFile(join(root, '.nojekyll'), join(outdir, '.nojekyll')),
  cp(join(root, 'assets'), join(outdir, 'assets'), { recursive: true })
]);

const html = await readFile(join(root, 'index.html'), 'utf8');
const rewritten = html
  .replace('styles.css?v=', 'styles.min.css?v=')
  .replace('core.js?v=', 'core.min.js?v=')
  .replace('script.js?v=', 'script.min.js?v=');

await writeFile(join(outdir, 'index.html'), rewritten);
console.log('Built dist/ (minified js/css + deploy-ready index.html)');