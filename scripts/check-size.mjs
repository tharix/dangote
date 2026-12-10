import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

// Budgets in kilobytes. Fail CI if the built artifact grows past these.
const TOTAL_BUDGET_KB = 1000;
const FILE_BUDGETS_KB = {
  'script.min.js': 320,
  'styles.min.css': 78,
  'core.min.js': 40,
  'assets/vendor/fontawesome/fontawesome.min.css': 25,
  'assets/vendor/webfonts/fa-solid-900.woff2': 15,
  'assets/vendor/webfonts/fa-regular-400.woff2': 5,
  'assets/vendor/jspdf/jspdf.umd.min.js': 370,
  'assets/vendor/jspdf/jspdf.plugin.autotable.min.js': 45
};

const kb = bytes => bytes / 1024;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else files.push(full);
  }
  return files;
}

let totalBytes = 0;
const sizes = {};
for (const file of await walk(dist)) {
  const { size } = await stat(file);
  totalBytes += size;
  sizes[relative(dist, file).replace(/\\/g, '/')] = size;
}

const problems = [];
const totalKb = kb(totalBytes);
if (totalKb > TOTAL_BUDGET_KB) {
  problems.push(`dist total ${totalKb.toFixed(1)}KB exceeds budget ${TOTAL_BUDGET_KB}KB`);
}
for (const [name, budget] of Object.entries(FILE_BUDGETS_KB)) {
  const sizeKb = kb(sizes[name] || 0);
  if (sizeKb > budget) problems.push(`${name} ${sizeKb.toFixed(1)}KB exceeds budget ${budget}KB`);
}

const report = {
  totalKB: Number(totalKb.toFixed(1)),
  budgetKB: TOTAL_BUDGET_KB,
  files: Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, Number(kb(v).toFixed(1))])),
  ok: problems.length === 0
};

console.log(JSON.stringify(report, null, 2));
if (!report.ok) {
  console.error('Size budget exceeded:\n' + problems.join('\n'));
  process.exit(1);
}