#!/usr/bin/env node
// Job discovery: pulls postings from public job APIs and company ATS boards
// (Greenhouse, Lever, Ashby), filters them against config/search.json and
// writes data/jobs.json plus a ranked data/shortlist.md.
//
// No logins, no scraping of LinkedIn or Indeed. Zero dependencies (Node 18+).
// Usage: node discover.mjs [--days 14] [--top 40]

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : dflt;
};
const MAX_AGE_DAYS = Number(arg('days', 14));
const TOP = Number(arg('top', 40));

const cfgPath = existsSync(join(ROOT, 'config/search.json'))
  ? join(ROOT, 'config/search.json')
  : join(ROOT, 'config/search.example.json');
const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
const companies = JSON.parse(await readFile(join(ROOT, 'config/companies.json'), 'utf8'));

// ---------- helpers ----------

const UA = { 'user-agent': 'job-discovery-script/1.0', accept: 'application/json' };

async function getJson(url, timeoutMs = 30000) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function pool(items, limit, fn) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

const decode = (s) =>
  String(s ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&mdash;|&ndash;/g, '-').replace(/&amp;/g, '&')
    .replace(/&#0*(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const strip = (html) =>
  decode(decode(html)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Pull a yearly USD range out of free text ("$140,000 - $185,000", "$150k-$190k").
function salaryFromText(text) {
  const nums = [];
  const re = /\$\s?(\d{1,3}(?:,\d{3})+|\d{2,3}(?:\.\d)?\s?[kK]\b)/g;
  for (const m of text.matchAll(re)) {
    const raw = m[1].toLowerCase();
    const n = raw.includes('k') ? parseFloat(raw) * 1000 : Number(raw.replace(/,/g, ''));
    if (n >= 40000 && n <= 900000) nums.push(n);
  }
  if (!nums.length) return {};
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

const ageDays = (d) => (d ? (Date.now() - new Date(d).getTime()) / 864e5 : null);

// ---------- sources ----------
// Each returns: { source, company, title, url, location, remote, posted, desc, salaryMin, salaryMax, direct }

async function remotive() {
  const d = await getJson('https://remotive.com/api/remote-jobs?category=software-dev');
  return d.jobs.map((j) => ({
    source: 'remotive', company: j.company_name, title: j.title, url: j.url,
    location: j.candidate_required_location || 'Remote', remote: true,
    posted: j.publication_date, desc: strip(j.description),
    ...(() => { const s = salaryFromText(j.salary || ''); return { salaryMin: s.min, salaryMax: s.max }; })(),
  }));
}

async function remoteok() {
  const d = await getJson('https://remoteok.com/api');
  return d.filter((j) => j.position).map((j) => ({
    source: 'remoteok', company: j.company, title: j.position, url: j.url,
    location: j.location || 'Remote', remote: true, posted: j.date,
    desc: strip(j.description) + ' ' + (j.tags || []).join(' '),
    salaryMin: j.salary_min || undefined, salaryMax: j.salary_max || undefined,
  }));
}

async function himalayas() {
  const out = [];
  for (const q of cfg.searchTerms) {
    for (let page = 1; page <= 3; page++) {
      let d;
      try {
        d = await getJson(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&page=${page}`);
      } catch { break; }
      if (!d.jobs?.length) break;
      for (const j of d.jobs) {
        const usd = !j.currency || j.currency === 'USD';
        out.push({
          source: 'himalayas', company: j.companyName, title: j.title,
          url: j.applicationLink || j.guid,
          location: (j.locationRestrictions || []).join(', ') || 'Worldwide', remote: true,
          posted: j.pubDate ? new Date(j.pubDate * (j.pubDate < 1e11 ? 1000 : 1)).toISOString() : null,
          desc: strip(j.description || j.excerpt),
          salaryMin: usd ? j.minSalary || undefined : undefined,
          salaryMax: usd ? j.maxSalary || undefined : undefined,
        });
      }
    }
  }
  return out;
}

async function jobicy() {
  const out = [];
  for (const tag of cfg.searchTerms) {
    try {
      const d = await getJson(`https://jobicy.com/api/v2/remote-jobs?count=50&tag=${encodeURIComponent(tag)}`);
      for (const j of d.jobs || []) {
        const usd = !j.salaryCurrency || j.salaryCurrency === 'USD';
        const yearly = !j.salaryPeriod || /year/i.test(j.salaryPeriod);
        out.push({
          source: 'jobicy', company: decode(j.companyName), title: decode(j.jobTitle), url: j.url,
          location: j.jobGeo || 'Remote', remote: true, posted: j.pubDate,
          desc: strip(j.jobDescription || j.jobExcerpt),
          salaryMin: usd && yearly ? Number(j.annualSalaryMin ?? j.salaryMin) || undefined : undefined,
          salaryMax: usd && yearly ? Number(j.annualSalaryMax ?? j.salaryMax) || undefined : undefined,
        });
      }
    } catch { /* tag with no results */ }
  }
  return out;
}

async function greenhouse(slug) {
  const d = await getJson(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`, 60000);
  return d.jobs.map((j) => {
    const desc = strip(j.content);
    const s = salaryFromText(desc);
    const loc = j.location?.name || '';
    return {
      source: 'greenhouse', direct: true, company: j.company_name || slug, title: j.title,
      url: j.absolute_url, location: loc, remote: /remote|anywhere|distributed/i.test(loc),
      posted: j.first_published || j.updated_at, desc, salaryMin: s.min, salaryMax: s.max,
    };
  });
}

async function lever(slug) {
  const d = await getJson(`https://api.lever.co/v0/postings/${slug}?mode=json`, 60000);
  return d.map((j) => {
    const desc = [j.descriptionPlain, ...(j.lists || []).map((l) => strip(l.content)), j.additionalPlain]
      .filter(Boolean).join(' ');
    const sr = j.salaryRange;
    const yearly = sr && /year|annual/i.test(sr.interval || '') && sr.currency === 'USD';
    const s = yearly ? { min: sr.min, max: sr.max } : salaryFromText(desc);
    const loc = [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean);
    const locStr = [...new Set(loc)].join(' / ');
    return {
      source: 'lever', direct: true, company: slug, title: j.text, url: j.hostedUrl,
      location: locStr, remote: j.workplaceType === 'remote' || /remote/i.test(locStr),
      posted: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      desc, salaryMin: s.min, salaryMax: s.max,
    };
  });
}

async function ashby(slug) {
  const d = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`, 60000);
  return (d.jobs || []).map((j) => {
    const desc = j.descriptionPlain || strip(j.descriptionHtml);
    const comp = (j.compensation?.summaryComponents || []).find(
      (c) => c.compensationType === 'Salary' && c.currencyCode === 'USD' && /year/i.test(c.interval || ''),
    );
    const s = comp ? { min: comp.minValue, max: comp.maxValue }
      : salaryFromText((j.compensation?.compensationTierSummary || '') + ' ' + desc);
    const locs = [j.location, ...(j.secondaryLocations || []).map((l) => l.location)].filter(Boolean).join(' / ');
    return {
      source: 'ashby', direct: true, company: slug, title: j.title, url: j.jobUrl,
      location: locs, remote: j.isRemote === true || /remote/i.test(locs),
      posted: j.publishedAt, desc, salaryMin: s.min ?? undefined, salaryMax: s.max ?? undefined,
    };
  });
}

// ---------- filtering and scoring ----------

const rx = (list) => new RegExp(list.join('|'), 'i');
const TITLE_INCLUDE = rx(cfg.titleInclude);
const TITLE_EXCLUDE = rx(cfg.titleExclude);
const STACK_TITLE = rx(cfg.stackInTitle);
const LOC_BLOCK = rx(cfg.locationBlock);
const LOC_OK = rx(cfg.locationAllow);
const stackHits = (text) =>
  cfg.stackKeywords.filter((k) => new RegExp(k.pattern, 'i').test(text));

function evaluate(j) {
  const title = j.title || '';
  if (!TITLE_INCLUDE.test(title) || TITLE_EXCLUDE.test(title)) return null;
  if (!j.remote) return null;

  // Region: keep only postings a US-based remote worker can take.
  const loc = (j.location || '').trim();
  const head = `${title} ${loc}`;
  const generic = /^(remote|worldwide|anywhere|global|distributed|fully remote)?$/i.test(loc.replace(/[^a-z ]/gi, '').trim());
  const usCity = /\b[A-Z][a-z]+,\s?[A-Z]{2}\b/.test(loc);
  let region;
  if (LOC_OK.test(head) || usCity) region = 'ok';
  else if (generic) region = LOC_BLOCK.test(title) ? null : LOC_OK.test(j.desc.slice(0, 2000)) ? 'ok' : 'check';
  else region = null; // an explicit location that is not the US
  if (!region) return null;

  const age = ageDays(j.posted);
  if (age !== null && age > MAX_AGE_DAYS) return null;

  if (j.salaryMax && j.salaryMax < cfg.minSalary) return null;

  const hits = stackHits(`${title} ${j.desc}`);
  const core = hits.filter((h) => h.core);
  if (!core.length) return null; // must mention the core stack somewhere

  let score = hits.reduce((n, h) => n + h.weight, 0);
  if (STACK_TITLE.test(title)) score += 4;
  if (age !== null) score += age <= 2 ? 3 : age <= 7 ? 2 : 1;
  if (j.salaryMin && j.salaryMin >= cfg.minSalary) score += 2;
  else if (j.salaryMax && j.salaryMax >= cfg.minSalary) score += 1;
  if (j.direct) score += 1;
  if (region === 'check') score -= 2;

  return {
    ...j, desc: undefined, score: Math.round(score * 10) / 10, region,
    ageDays: age === null ? null : Math.round(age * 10) / 10,
    stack: hits.map((h) => h.name),
    snippet: j.desc.slice(0, 400),
  };
}

// ---------- run ----------

const report = [];
async function run(name, fn) {
  try {
    const jobs = await fn();
    report.push({ name, fetched: jobs.length });
    return jobs;
  } catch (e) {
    report.push({ name, error: e.message });
    return [];
  }
}

const tasks = [
  ['remotive', remotive], ['remoteok', remoteok], ['himalayas', himalayas], ['jobicy', jobicy],
  ...companies.greenhouse.map((s) => [`greenhouse:${s}`, () => greenhouse(s)]),
  ...companies.lever.map((s) => [`lever:${s}`, () => lever(s)]),
  ...companies.ashby.map((s) => [`ashby:${s}`, () => ashby(s)]),
];
const all = (await pool(tasks, 8, ([n, f]) => run(n, f))).flat();

const seen = new Set();
const matches = all
  .map(evaluate)
  .filter(Boolean)
  .filter((j) => {
    const k = `${String(j.company).toLowerCase()}|${j.title.toLowerCase()}`;
    if (seen.has(k) || seen.has(j.url)) return false;
    seen.add(k); seen.add(j.url);
    return true;
  })
  .sort((a, b) => b.score - a.score);

await mkdir(join(ROOT, 'data'), { recursive: true });
await writeFile(join(ROOT, 'data/jobs.json'), JSON.stringify({ generated: new Date().toISOString(), matches }, null, 2));

const money = (j) =>
  j.salaryMin || j.salaryMax
    ? `$${Math.round((j.salaryMin || j.salaryMax) / 1000)}k-$${Math.round((j.salaryMax || j.salaryMin) / 1000)}k`
    : 'not listed';
const md = [
  `# Shortlist (${new Date().toISOString().slice(0, 10)})`, '',
  `${matches.length} matches from ${all.length} postings. Showing top ${Math.min(TOP, matches.length)}.`, '',
  '| # | Score | Company | Title | Salary | Location | Age (d) | Stack | Apply via |',
  '|---|---|---|---|---|---|---|---|---|',
  ...matches.slice(0, TOP).map((j, i) =>
    `| ${i + 1} | ${j.score} | ${j.company} | [${j.title.replace(/\|/g, '/')}](${j.url}) | ${money(j)} | ${(j.location || '').replace(/\|/g, '/').slice(0, 60)}${j.region === 'check' ? ' (check region)' : ''} | ${j.ageDays ?? '?'} | ${j.stack.join(', ')} | ${j.direct ? j.source : j.source + ' (aggregator)'} |`),
].join('\n');
await writeFile(join(ROOT, 'data/shortlist.md'), md + '\n');
await writeFile(join(ROOT, 'data/sources.json'), JSON.stringify(report, null, 2));

const ok = report.filter((r) => !r.error);
const bad = report.filter((r) => r.error);
console.log(`Sources OK: ${ok.length}, failed: ${bad.length}, postings: ${all.length}, matches: ${matches.length}`);
if (bad.length) console.log(`Failed sources are listed in data/sources.json`);
console.log(`Wrote data/jobs.json and data/shortlist.md`);
