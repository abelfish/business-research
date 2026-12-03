// Shared helpers for the job-agent scripts.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = dirname(fileURLToPath(import.meta.url));
export const at = (...parts) => join(ROOT, ...parts);
export const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
export const writeJson = async (file, data) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2) + '\n');
};

export const flag = (name) => process.argv.includes(`--${name}`);
export const opt = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : dflt;
};

// Private files live in profile/ (gitignored). The examples in config/ are
// placeholders so the scripts can be tried before the real files exist.
export async function loadPrivate(name) {
  const real = at('profile', `${name}.json`);
  const example = at('config', `${name}.example.json`);
  const file = existsSync(real) && !flag('example') ? real : example;
  return { file, isExample: file === example, data: await readJson(file) };
}

export async function launchBrowser({ headed = false } = {}) {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    ({ chromium } = createRequire(import.meta.url)('playwright'));
  }
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
  return chromium.launch({ headless: !headed, proxy });
}

// Turn a posting URL into { ats, slug, id, key, formUrl }.
export function parseJobUrl(url, board) {
  const u = new URL(url);
  const parts = u.pathname.split('/').filter(Boolean);
  if (/greenhouse\.io$/.test(u.hostname) || u.searchParams.get('gh_jid')) {
    const id = u.searchParams.get('gh_jid') || u.searchParams.get('token') || parts[parts.indexOf('jobs') + 1];
    const slug = board || u.searchParams.get('for') || (/greenhouse\.io$/.test(u.hostname) ? parts[0] : null);
    if (!slug || !/^\d+$/.test(id || '')) throw new Error('Greenhouse posting: pass --board <slug> for links on a company site');
    return {
      ats: 'greenhouse', slug, id, key: `greenhouse-${slug}-${id}`,
      formUrl: `https://job-boards.greenhouse.io/embed/job_app?for=${slug}&token=${id}`,
    };
  }
  if (u.hostname === 'jobs.lever.co') {
    const [slug, id] = parts;
    return { ats: 'lever', slug, id, key: `lever-${slug}-${id.slice(0, 8)}`, formUrl: `https://jobs.lever.co/${slug}/${id}/apply` };
  }
  if (u.hostname === 'jobs.ashbyhq.com') {
    const [slug, id] = parts;
    return { ats: 'ashby', slug, id, key: `ashby-${slug}-${id.slice(0, 8)}`, formUrl: `https://jobs.ashbyhq.com/${slug}/${id}/application` };
  }
  throw new Error(`Unsupported application site: ${u.hostname}`);
}

// Append or update one row in data/tracker.json.
export async function track(row) {
  const file = at('data', 'tracker.json');
  const rows = existsSync(file) ? await readJson(file) : [];
  const i = rows.findIndex((r) => r.key === row.key);
  const merged = { ...(i > -1 ? rows[i] : {}), ...row, updated: new Date().toISOString() };
  if (i > -1) rows[i] = merged; else rows.push(merged);
  await writeJson(file, rows);
  return merged;
}
