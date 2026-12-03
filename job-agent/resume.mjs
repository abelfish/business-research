#!/usr/bin/env node
// Builds a resume PDF (and a plain-text copy) from profile/profile.json.
//
//   node resume.mjs                      -> resumes/base.pdf
//   node resume.mjs --job <key>          -> data/applications/<key>/resume.pdf,
//                                           shaped by data/applications/<key>/tailor.json
//
// tailor.json may reorder and select, never invent:
//   { "headline": "...", "summary": "...",
//     "bullets": { "<experience id>": ["<bullet id>", ...] },
//     "skills":  { "<group>": ["<skill>", ...] }, "skillGroups": ["<group>", ...] }
// The build fails if a bullet id or skill is not in the fact base, or if the
// summary mentions a number or technology the fact base does not contain.

import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { at, readJson, loadPrivate, launchBrowser, opt } from './lib.mjs';

const { data: P, isExample } = await loadPrivate('profile');
const job = opt('job');
const outDir = job && !isExample ? at('data', 'applications', job) : at('resumes');
const tailorFile = job ? at('data', 'applications', job, 'tailor.json') : null;
const T = tailorFile && existsSync(tailorFile) ? await readJson(tailorFile) : {};

// ---------- guard: nothing outside the fact base ----------
const facts = JSON.stringify({ ...P, unknown: undefined, _about: undefined }).toLowerCase();
const TECH = ['python', 'golang', 'rust', 'ruby', 'rails', 'php', 'laravel', 'django', 'flask', 'c\\+\\+', 'swift', 'objective-c',
  'kotlin', 'java', 'scala', 'c#', '\\.net', 'typescript', 'javascript', 'node\\.js', 'react', 'angular', 'vue', 'svelte', 'next\\.js',
  'spring', 'micronaut', 'quarkus', 'ktor', 'graphql', 'grpc', 'kafka', 'rabbitmq', 'sqs', 'kinesis', 'pub/sub', 'flink', 'spark', 'airflow',
  'aws', 'gcp', 'google cloud', 'azure', 'kubernetes', 'docker', 'terraform', 'helm', 'ansible', 'jenkins', 'github actions',
  'postgresql', 'postgres', 'mysql', 'oracle', 'sql server', 'mongodb', 'dynamodb', 'cassandra', 'redis', 'elasticsearch', 'snowflake', 'bigquery',
  'datadog', 'prometheus', 'grafana', 'opentelemetry', 'splunk', 'auth0', 'okta', 'oauth', 'pci', 'soc 2', 'hipaa', 'llm', 'machine learning'];
const numbers = (text) => (text.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, ''));
const factNumbers = new Set(numbers(facts));
const problems = [];
function checkText(label, text) {
  if (!text) return;
  for (const n of numbers(text)) {
    if (!factNumbers.has(n)) problems.push(`${label}: the number "${n}" is not in the fact base`);
  }
  for (const t of TECH) {
    const hit = text.match(new RegExp(`(?<![a-z])${t}(?![a-z])`, 'i'));
    if (hit && !new RegExp(`(?<![a-z])${t}(?![a-z])`, 'i').test(facts)) problems.push(`${label}: "${hit[0]}" is not in the fact base`);
  }
}
checkText('summary', T.summary);
checkText('headline', T.headline);

const allSkills = new Set(Object.values(P.skills).flat());
const skillGroups = (T.skillGroups || Object.keys(P.skills)).filter((g) => {
  if (!P.skills[g]) problems.push(`skill group "${g}" is not in the fact base`);
  return P.skills[g];
});
const skills = skillGroups.map((g) => {
  const list = T.skills?.[g] || P.skills[g];
  for (const s of list) if (!allSkills.has(s)) problems.push(`skill "${s}" is not in the fact base`);
  return [g, list.filter((s) => allSkills.has(s))];
});

const experience = P.experience.map((e) => {
  const ids = T.bullets?.[e.id];
  if (!ids) return e;
  const byId = Object.fromEntries(e.bullets.map((b) => [b.id, b]));
  for (const id of ids) if (!byId[id]) problems.push(`bullet "${id}" is not in the fact base`);
  return { ...e, bullets: ids.map((id) => byId[id]).filter(Boolean) };
});

if (problems.length) {
  console.error('Refusing to build the resume:\n- ' + problems.join('\n- '));
  process.exit(1);
}

// ---------- render ----------
const I = P.identity;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const link = (url) => `<a href="${esc(url)}">${esc(url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>`;
const headline = T.headline || I.headline;
const summary = T.summary || P.summary;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(I.firstName)} ${esc(I.lastName)} - Resume</title>
<style>
  @page { size: Letter; margin: 0.55in 0.6in; }
  * { box-sizing: border-box; }
  body { font-family: Calibri, Carlito, "Helvetica Neue", Arial, sans-serif; font-size: 10.4pt; line-height: 1.32; color: #111; margin: 0; }
  h1 { font-size: 20pt; margin: 0; letter-spacing: 0.5px; }
  .headline { font-size: 11.5pt; font-weight: 600; margin: 1px 0 3px; }
  .contact { font-size: 9.6pt; color: #222; }
  a { color: #111; text-decoration: none; }
  h2 { font-size: 10.6pt; text-transform: uppercase; letter-spacing: 0.8px; border-bottom: 1px solid #444; margin: 11px 0 5px; padding-bottom: 1px; }
  p { margin: 0 0 4px; }
  .role { display: flex; justify-content: space-between; gap: 12px; font-weight: 700; margin-top: 7px; }
  .role span:last-child { font-weight: 400; white-space: nowrap; }
  .sub { display: flex; justify-content: space-between; font-style: italic; color: #222; }
  .stack { font-size: 9.6pt; color: #333; margin: 1px 0 2px; }
  ul { margin: 2px 0 0; padding-left: 16px; }
  li { margin-bottom: 2px; }
  .skills p { margin-bottom: 2px; }
</style></head><body>
<h1>${esc(I.firstName)} ${esc(I.lastName)}</h1>
<div class="headline">${esc(headline)}</div>
<div class="contact">${[I.location, I.phone, `<a href="mailto:${esc(I.email)}">${esc(I.email)}</a>`].map((x) => (x.startsWith('<') ? x : esc(x))).join(' &nbsp;|&nbsp; ')}</div>
<div class="contact">${[I.linkedin, I.github, I.portfolio].filter(Boolean).map(link).join(' &nbsp;|&nbsp; ')}</div>
<h2>Summary</h2><p>${esc(summary)}</p>
<h2>Skills</h2><div class="skills">${skills.map(([g, l]) => `<p><b>${esc(g)}:</b> ${esc(l.join(', '))}</p>`).join('')}</div>
<h2>Experience</h2>
${experience.map((e) => `<div class="role"><span>${esc(e.title)}, ${esc(e.company)}</span><span>${esc(e.dates)}</span></div>
<div class="sub"><span>${esc(e.location)}</span></div>
${e.stack?.length > 1 ? `<div class="stack">Stack: ${esc(e.stack.join(', '))}</div>` : ''}
<ul>${e.bullets.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul>`).join('\n')}
<h2>Education</h2>
${P.education.map((d) => `<div class="role"><span>${esc(d.degree)}, ${esc(d.school)}</span><span>${esc(d.dates)}</span></div>
<div class="sub"><span>${esc(d.location)}${d.gpa ? ` &nbsp;|&nbsp; GPA ${esc(d.gpa)}` : ''}</span></div>`).join('\n')}
</body></html>`;

const text = [
  `${I.firstName} ${I.lastName}`, headline, [I.location, I.phone, I.email].join(' | '),
  [I.linkedin, I.github, I.portfolio].filter(Boolean).join(' | '), '',
  'SUMMARY', summary, '', 'SKILLS', ...skills.map(([g, l]) => `${g}: ${l.join(', ')}`), '', 'EXPERIENCE',
  ...experience.flatMap((e) => [`${e.title}, ${e.company} (${e.dates}) - ${e.location}`, ...e.bullets.map((b) => `- ${b.text}`), '']),
  'EDUCATION', ...P.education.map((d) => `${d.degree}, ${d.school} (${d.dates})${d.gpa ? `, GPA ${d.gpa}` : ''}`),
].join('\n');

await mkdir(outDir, { recursive: true });
const name = isExample ? 'example' : job ? 'resume' : 'base';
const pdfPath = `${outDir}/${name}.pdf`;
const browser = await launchBrowser();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({ path: pdfPath, format: 'Letter', printBackground: true });
const pages = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight / (11 * 96 - 2 * 0.55 * 96)));
await browser.close();
await writeFile(`${outDir}/${name}.txt`, text + '\n');
console.log(`${isExample ? '[example profile] ' : ''}Wrote ${pdfPath} (about ${pages} page${pages > 1 ? 's' : ''}) and ${name}.txt`);
