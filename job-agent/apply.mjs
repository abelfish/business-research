#!/usr/bin/env node
// Fills a job application form from the fact base and the answer bank.
//
//   node apply.mjs <posting-url> [--board <slug>] [--headed] [--submit]
//
// Default is a dry run: the form is filled, a full-page screenshot and a
// plan.json are saved under data/applications/<key>/, and nothing is sent.
// --submit presses the Submit button, and only when every required question
// has an answer that came from profile/ or from the application's answers.json.
//
// Supported today: Greenhouse application forms. Lever and Ashby links are
// recognised and reported as not yet supported.

import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { at, readJson, writeJson, loadPrivate, launchBrowser, parseJobUrl, track, flag, opt } from './lib.mjs';

const url = process.argv.slice(2).find((a) => /^https?:/.test(a));
if (!url) {
  console.error('Usage: node apply.mjs <posting-url> [--board <slug>] [--headed] [--submit]');
  process.exit(2);
}
const job = parseJobUrl(url, opt('board'));
if (job.ats !== 'greenhouse') {
  console.error(`${job.ats} forms are not supported yet (only Greenhouse). Apply to this one by hand: ${job.formUrl}`);
  process.exit(3);
}

const { data: P, isExample } = await loadPrivate('profile');
const { data: A } = await loadPrivate('answers');
const I = P.identity;
const dir = at('data', 'applications', job.key);
await mkdir(dir, { recursive: true });
const overridesFile = at('data', 'applications', job.key, 'answers.json');
const overrides = existsSync(overridesFile) ? await readJson(overridesFile) : {};
// The example profile only ever travels with the example resume.
const resumeFile = (isExample
  ? [at('resumes', 'example.pdf')]
  : [at('data', 'applications', job.key, 'resume.pdf'), at('resumes', 'base.pdf')]).find(existsSync);
const coverFile = [at('data', 'applications', job.key, 'cover-letter.pdf')].find(existsSync);
if (!resumeFile) {
  console.error(`No resume PDF found. Run: node resume.mjs${isExample ? ' --example' : ''}`);
  process.exit(2);
}

// ---------- deciding an answer ----------
const ref = (v) => (typeof v === 'string' && v.startsWith('@') ? v.slice(1).split('.').reduce((o, k) => o?.[k], P) : v);
const escapeRx = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BUILTIN = { first_name: I.firstName, last_name: I.lastName, email: I.email, phone: I.phoneDigits || I.phone };
const isChoice = (f) => f.kind === 'select' || f.kind === 'checkbox';

function decide(f) {
  if (f.kind === 'file') {
    if (f.id === 'resume') return { value: resumeFile, source: 'resume file' };
    if (f.id === 'cover_letter' && coverFile) return { value: coverFile, source: 'cover letter file' };
    return { blank: 'no file for this field' };
  }
  for (const [pattern, answer] of Object.entries(overrides)) {
    if (new RegExp(pattern, 'i').test(f.label)) {
      return isChoice(f)
        ? { patterns: [].concat(answer).map((a) => `^${escapeRx(a)}$`).concat([].concat(answer).map(escapeRx)), source: 'application answers.json' }
        : { value: [].concat(answer).join(', '), source: 'application answers.json' };
    }
  }
  if (f.id in BUILTIN) return { value: BUILTIN[f.id], source: 'profile' };
  const rule = A.rules.find((r) => new RegExp(r.match, 'i').test(f.label));
  if (!rule) return f.required ? { unresolved: 'No answer on file for this question' } : { blank: 'optional, no rule' };
  const src = `rule ${rule.id}${rule.source ? ` (${rule.source})` : ''}`;
  if (rule.answer === null) return f.required ? { unresolved: rule.need, rule: rule.id } : { blank: `optional, waiting on: ${rule.need}` };
  if (isChoice(f)) {
    const patterns = Array.isArray(rule.answer) ? rule.answer : [`^${escapeRx(ref(rule.answer))}$`, escapeRx(ref(rule.answer))];
    return { patterns, type: rule.search || rule.text || (Array.isArray(rule.answer) ? undefined : ref(rule.answer)), source: src };
  }
  const value = Array.isArray(rule.answer) ? rule.text : ref(rule.answer);
  if (value === '' || value === undefined) return f.required ? { unresolved: `Rule ${rule.id} has no text answer` } : { blank: src };
  return { value, source: src };
}

// ---------- reading the form ----------
function readForm() {
  const form = document.querySelector('form');
  const clean = (s) => (s || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  const out = [];
  const groups = new Set();
  for (const el of form.querySelectorAll('input, textarea')) {
    if (!el.id || ['hidden', 'search', 'submit'].includes(el.type)) continue;
    if (el.closest('.iti__dropdown-content')) continue;
    if (el.type === 'checkbox' || el.type === 'radio') {
      const set = el.closest('fieldset');
      if (!set || groups.has(set)) continue;
      groups.add(set);
      const legend = set.querySelector('legend');
      out.push({
        kind: 'checkbox', id: el.id, label: clean(legend?.innerText), required: /\*/.test(legend?.innerText || '') || set.getAttribute('aria-required') === 'true',
        options: [...set.querySelectorAll('input')].map((i) => ({ id: i.id, label: clean(form.querySelector(`label[for="${CSS.escape(i.id)}"]`)?.innerText) })),
      });
      continue;
    }
    const label = form.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    const raw = label?.innerText || el.getAttribute('aria-label') || '';
    out.push({
      kind: el.type === 'file' ? 'file' : el.getAttribute('role') === 'combobox' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : 'text',
      id: el.id, label: el.type === 'file' ? el.id.replace(/_/g, ' ') : clean(raw) || el.id,
      required: el.id === 'resume' || el.getAttribute('aria-required') === 'true' || el.required || /\*/.test(raw),
    });
  }
  return out;
}

// ---------- run ----------
const browser = await launchBrowser({ headed: flag('headed') });
const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
page.setDefaultTimeout(15000);
const plan = [];
let status = 'dry-run';
let meta = {};
try {
  const res = await page.goto(job.formUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!res || res.status() >= 400) throw new Error(`Form page returned HTTP ${res?.status()}`);
  await page.waitForSelector('form #first_name', { timeout: 30000 }).catch(() => {
    throw new Error('No application form on this page (the posting may be closed)');
  });
  const m = (await page.title()).match(/^Job Application for (.*) at (.*)$/);
  meta = { title: m?.[1], company: m?.[2] };

  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {}); // let the form finish wiring itself up
  const fields = await page.evaluate(readForm);
  const by = (id) => page.locator(`[id="${id}"]`);

  // Files go first: attaching a resume makes the form re-render and can wipe
  // text that was typed before it.
  fields.sort((a, b) => (b.kind === 'file') - (a.kind === 'file'));
  for (const f of fields) {
    const d = decide(f);
    const row = { id: f.id, label: f.label, kind: f.kind, required: f.required, source: d.source };
    plan.push(row);
    if (d.unresolved) { Object.assign(row, { status: 'unresolved', need: d.unresolved }); if (f.kind !== 'select') continue; }
    if (d.blank) { Object.assign(row, { status: 'blank', note: d.blank }); continue; }

    if (f.kind === 'text' || f.kind === 'textarea') {
      await by(f.id).fill(String(d.value));
      Object.assign(row, { status: 'filled', value: d.value });
    } else if (f.kind === 'file') {
      const fileName = d.value.split(/[\\/]/).pop();
      const attached = page.getByText(fileName, { exact: true }).first();
      for (let attempt = 0; attempt < 3 && !(await attached.isVisible()); attempt++) {
        await by(f.id).setInputFiles(d.value);
        await attached.waitFor({ timeout: 15000 }).catch(() => {});
      }
      await page.waitForTimeout(2500);
      Object.assign(row, { fileName, value: d.value.replace(/^.*[\\/]job-agent[\\/]/, '') },
        (await attached.isVisible()) ? { status: 'filled' } : { status: 'unresolved', need: 'The file did not attach' });
    } else if (f.kind === 'checkbox') {
      row.options = f.options.map((o) => o.label);
      const hit = (d.patterns || []).map((p) => f.options.find((o) => new RegExp(p, 'i').test(o.label))).find(Boolean);
      if (hit) { await by(hit.id).check({ force: true }); Object.assign(row, { status: 'filled', value: hit.label }); }
      else Object.assign(row, { status: f.required ? 'unresolved' : 'blank', need: 'None of the options matches the answer on file' });
    } else if (f.kind === 'select') {
      // Open the dropdown and read its options, even for unresolved questions,
      // so the plan shows the owner exactly what can be chosen.
      await by(f.id).click();
      const menu = page.locator('.select__menu .select__option');
      await menu.first().waitFor({ timeout: 4000 }).catch(() => {});
      let typed = false;
      if (!(await menu.count()) && d.type) {
        // Search-as-you-type dropdowns (school, location) list nothing until text is entered.
        await by(f.id).pressSequentially(d.type, { delay: 20 });
        await menu.first().waitFor({ timeout: 6000 }).catch(() => {});
        typed = true;
      }
      const options = (await menu.allInnerTexts()).map((t) => t.trim());
      row.options = options.length > 25 ? [...options.slice(0, 25), `... ${options.length - 25} more`] : options;
      let idx = -1;
      for (const p of d.patterns || []) {
        idx = options.findIndex((o) => new RegExp(p, 'i').test(o));
        if (idx > -1) break;
      }
      if (idx > -1) {
        await menu.nth(idx).click();
        Object.assign(row, { status: 'filled', value: options[idx] });
      } else {
        await page.keyboard.press('Escape');
        if (typed) await by(f.id).fill('');
        if (!d.unresolved) Object.assign(row, { status: f.required ? 'unresolved' : 'blank', need: 'None of the options matches the answer on file' });
      }
    }
  }

  // Read every answer back from the page. Anything that did not stick is
  // typed once more, and if it still differs the field counts as unresolved.
  await page.waitForTimeout(800);
  for (const row of plan.filter((r) => r.status === 'filled')) {
    if (row.kind === 'text' || row.kind === 'textarea') {
      const same = async () => (await by(row.id).inputValue()).replace(/\D/g, '') === String(row.value).replace(/\D/g, '')
        || (await by(row.id).inputValue()) === String(row.value);
      if (!(await same())) await by(row.id).fill(String(row.value));
      if (!(await same())) Object.assign(row, { status: 'unresolved', need: 'The form did not keep this value' });
    } else if (row.kind === 'file') {
      if (!(await page.getByText(row.fileName, { exact: true }).first().isVisible())) Object.assign(row, { status: 'unresolved', need: 'The file is no longer attached' });
    } else if (row.kind === 'select') {
      const shown = await by(row.id).evaluate((el) => el.closest('.select__control')?.querySelector('.select__single-value, .select__multi-value')?.textContent || '');
      if (!shown.trim() || !(String(row.value).includes(shown.trim()) || shown.includes(String(row.value).trim()))) Object.assign(row, { status: 'unresolved', need: `The form shows "${shown.trim()}" instead of the chosen option` });
    }
  }
  const blocking = plan.filter((r) => r.status === 'unresolved' && r.required);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/form.png`, fullPage: true });
  status = blocking.length ? 'needs-answers' : 'ready';

  if (flag('submit')) {
    if (isExample) throw new Error('Refusing to submit with the example profile');
    if (blocking.length) throw new Error(`Refusing to submit: ${blocking.length} required question(s) have no answer`);
    await page.getByRole('button', { name: /submit application/i }).click();
    const seen = (rx) => page.getByText(rx).first().waitFor({ timeout: 45000 });
    status = await Promise.any([
      page.waitForURL(/confirmation/, { timeout: 45000 }).then(() => 'submitted'),
      seen(/thank you for applying|application (has been |was )?(received|submitted)/i).then(() => 'submitted'),
      seen(/security code|verification code/i).then(() => 'needs-email-code'),
      page.locator('[aria-invalid="true"], .helper-text--error').first().waitFor({ timeout: 45000 }).then(() => 'form-errors'),
    ]).catch(() => 'unconfirmed');
    await page.screenshot({ path: `${dir}/after-submit.png`, fullPage: true });
  }
} catch (e) {
  status = 'failed';
  meta.error = e.message;
  await page.screenshot({ path: `${dir}/error.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}

const unresolved = plan.filter((r) => r.status === 'unresolved' && r.required).map((r) => ({ question: r.label, need: r.need, options: r.options }));
await writeJson(`${dir}/plan.json`, { key: job.key, url, formUrl: job.formUrl, ...meta, status, exampleProfile: isExample, fields: plan });
await track({ key: job.key, ats: job.ats, company: meta.company || job.slug, title: meta.title, url, status, unresolved: unresolved.map((u) => u.question) });

console.log(`${meta.company || job.slug}: ${meta.title || job.id}`);
console.log(`Status: ${status}${meta.error ? ` (${meta.error})` : ''}${isExample ? ' [example profile]' : ''}`);
const count = (s) => plan.filter((r) => r.status === s).length;
console.log(`Fields: ${plan.length} total, ${count('filled')} filled, ${count('blank')} left blank, ${unresolved.length} required without an answer`);
for (const u of unresolved) console.log(`  NEEDS ANSWER: ${u.question}${u.options ? `  [${u.options.slice(0, 8).join(' / ')}]` : ''}`);
console.log(`Saved: data/applications/${job.key}/plan.json${status === 'failed' ? ', error.png' : ', form.png'}`);
process.exit(status === 'failed' ? 1 : 0);
