import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const jsFiles = (await readdir(join(root, 'js'))).filter(f => f.endsWith('.js')).sort();
const jsText = (await Promise.all(jsFiles.map(f => readFile(join(root, 'js', f), 'utf8')))).join('\n');
const schema = await readFile(join(root, 'supabase', 'schema.sql'), 'utf8');

const jsTables = new Set([
  ...[...jsText.matchAll(/\/rest\/v1\/(?!rpc\/)([a-z_]+)/g)].map(m => m[1]),
  ...[...jsText.matchAll(/getApiCollectionPath\('([a-z_]+)'/g)].map(m => m[1])
]);
const jsRpcs = new Set([...jsText.matchAll(/\/rest\/v1\/rpc\/([a-z_]+)/g)].map(m => m[1]));

const schemaTables = new Set([...schema.matchAll(/create table if not exists public\.(\w+)/gi)].map(m => m[1]));
const rlsTables = new Set([...schema.matchAll(/alter table public\.(\w+) enable row level security/gi)].map(m => m[1]));
const schemaFunctions = new Set([...schema.matchAll(/function public\.(\w+)\s*\(/gi)].map(m => m[1]));

const expectedTables = ['projects', 'profiles', 'cohorts', 'cohort_members', 'cohort_invites'];
const expectedRpcs = ['create_academy_cohort', 'join_academy_cohort'];

const problems = [];
for (const table of expectedTables) {
  if (!schemaTables.has(table)) problems.push(`schema.sql does not define public.${table}`);
  if (!rlsTables.has(table)) problems.push(`RLS is not enabled on public.${table}`);
}
for (const table of jsTables) {
  if (!schemaTables.has(table)) problems.push(`app code uses table "${table}" that schema.sql does not define`);
  if (!rlsTables.has(table)) problems.push(`app code uses table "${table}" without RLS enabled`);
}
for (const rpc of expectedRpcs) {
  if (!schemaFunctions.has(rpc)) problems.push(`schema.sql does not define public.${rpc}()`);
}
for (const rpc of jsRpcs) {
  if (!schemaFunctions.has(rpc)) problems.push(`app code calls rpc "${rpc}" that schema.sql does not define`);
}

const browserFiles = [...jsFiles.map(f => join('js', f)), 'core.js', 'index.html', 'supabase-config.js'];
for (const file of browserFiles) {
  const text = await readFile(join(root, file), 'utf8');
  if (text.includes('service_role')) problems.push(`${file} must never contain a service-role key reference`);
}

const report = {
  jsTables: [...jsTables].sort(),
  jsRpcs: [...jsRpcs].sort(),
  schemaTables: [...schemaTables].sort(),
  rlsTables: [...rlsTables].sort(),
  problems,
  ok: problems.length === 0
};
console.log(JSON.stringify(report, null, 2));
if (!report.ok) process.exit(1);
