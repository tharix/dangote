import { readFile } from 'node:fs/promises';
import { lookup } from 'node:dns/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(join(root, 'supabase-config.js'), 'utf8');

const problems = [];
const notes = [];

if (/service_role\s*[:=]/.test(source)) {
  problems.push('supabase-config.js assigns a service_role value; browser code must only ever carry the public anon key.');
}

const sandbox = { window: {} };
try {
  vm.runInNewContext(source, sandbox, { timeout: 1000 });
} catch (error) {
  problems.push(`supabase-config.js could not be evaluated: ${error.message}`);
}
const config = sandbox.window.DANGOTE_SUPABASE_CONFIG || {};
const url = typeof config.url === 'string' ? config.url.trim() : '';
const anonKey = typeof config.anonKey === 'string' ? config.anonKey.trim() : '';

let mode = 'configured';
if (!url && !anonKey) {
  mode = 'offline';
  notes.push('Cloud is disabled (blank URL and anon key); the app runs in the tested offline-only mode. Restore a Supabase project, apply supabase/schema.sql on a test project first, then set its public URL and anon key here.');
} else if (!url || !anonKey) {
  problems.push('supabase-config.js must set both url and anonKey, or leave both blank for offline mode.');
}

let parsedUrl = null;
if (url) {
  try {
    parsedUrl = new URL(url);
  } catch {
    problems.push(`supabase-config.js url is not a valid URL: ${url}`);
  }
}
if (parsedUrl) {
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(parsedUrl.hostname);
  if (parsedUrl.protocol !== 'https:' && !(loopback && parsedUrl.protocol === 'http:')) {
    problems.push('supabase-config.js url must use https (http is allowed only for a loopback development URL).');
  }
  try {
    await lookup(parsedUrl.hostname);
  } catch (error) {
    if (error.code === 'ENOTFOUND') {
      problems.push(`Supabase host ${parsedUrl.hostname} does not resolve (NXDOMAIN); restore or recreate the project before enabling cloud features.`);
    } else {
      notes.push(`DNS lookup for ${parsedUrl.hostname} could not be completed (${error.code || error.message}); reachability not verified.`);
    }
  }
}

if (anonKey) {
  if (anonKey.startsWith('sb_publishable_')) {
    notes.push('Anon key uses the publishable-key format.');
  } else if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(anonKey)) {
    try {
      const payload = JSON.parse(Buffer.from(anonKey.split('.')[1], 'base64url').toString('utf8'));
      if (payload.role && payload.role !== 'anon') {
        problems.push(`Anon key JWT role is "${payload.role}", not "anon"; a privileged key must never ship in browser code.`);
      }
    } catch {
      problems.push('Anon key looks like a JWT but its payload could not be decoded.');
    }
  } else {
    problems.push('Anon key is neither a Supabase JWT nor a publishable (sb_publishable_) key.');
  }
}

const report = { mode, problems, notes, ok: problems.length === 0 };
console.log(JSON.stringify(report, null, 2));
if (!report.ok) {
  console.error('Cloud config problems:\n' + problems.map(problem => `- ${problem}`).join('\n'));
  process.exit(1);
}
