# Job agent: operating guide

This folder finds software jobs, tailors a resume to each, and fills the
application form on the employer's own site. You (Claude Code, running on the
owner's computer) do the judgement work; the scripts do the mechanical work.

## Rules that never bend

1. **Fact base only.** Every resume line, form answer and message must trace to
   `profile/profile.json`, `profile/answers.json`, or something the owner said
   in this conversation. If a job asks for something the fact base lacks, the
   answer is "not on file", never a guess. `resume.mjs` enforces this for
   resumes; you enforce it for free-text answers.
2. **LinkedIn is for discovery only.** Never log in to LinkedIn, never click
   Easy Apply, never automate anything on linkedin.com. When a role is found
   there, apply on the employer's own careers page.
3. **Never guess eligibility, legal or self-identification answers** (work
   authorization, sponsorship, clearance, relatives, non-compete, salary,
   demographics). Unanswered ones stay unanswered until the owner answers.
4. **Submitting.** `profile/answers.json` has `submit.mode`:
   - `review` (default): run `apply.mjs` without `--submit`, show the owner the
     plan and screenshot, and add `--submit` only after the owner approves
     that specific application in this conversation.
   - `auto`: you may add `--submit` when the dry run ends with status `ready`.
5. **Personal files stay local.** `profile/`, `data/`, `resumes/` and
   `config/search.json` are gitignored. Never commit, paste or upload them.
6. One application per posting. Check `data/tracker.json` first.

## Daily run

1. `node discover.mjs --days 7` then read `data/shortlist.md`.
2. Drop postings already in `data/tracker.json`.
3. For each remaining posting, top score first, read its full `desc` in
   `data/jobs.json` and score the fit from 0 to 100:
   - 50: must-have requirements covered by the fact base
   - 20: stack overlap with the last two roles
   - 10: domain overlap (payments, fintech, e-commerce)
   - 10: level matches (years asked vs years on file)
   - 10: pay and location meet `profile.preferences`
   Skip below 70. Skip anything that requires what the fact base cannot show
   (a clearance, a citizenship requirement, a language not on file). Record
   the score and a one-line reason in the tracker either way.
4. A posting from an aggregator (Himalayas, Remotive, RemoteOK, Jobicy) is a
   lead, not a place to apply. Find the same role on the employer's careers
   page. If that page is a Greenhouse form, continue. Anything else: record it
   in the tracker as `manual` with the link.
5. Write `data/applications/<key>/tailor.json` (key comes from the first
   `apply.mjs` dry run): choose and order bullet ids, order skills, and write
   a summary that leads with what this job asks for. Then
   `node resume.mjs --job <key>`. Keep it to two pages.
6. `node apply.mjs <posting-url>` (dry run). Read `plan.json` and look at
   `form.png`.
   - Free-text questions the fact base can answer: write them to
     `data/applications/<key>/answers.json` as `{ "<label regex>": "<answer>" }`
     and run the dry run again.
   - Questions only the owner can answer: ask once, then save the answer as a
     rule in `profile/answers.json` so it is never asked again.
7. Submit according to `submit.mode`. After a submit, check
   `after-submit.png`. Status `needs-email-code` means the site emailed a
   verification code: tell the owner.
8. End with a short table: company, role, fit, status, what is needed.

## Files

| File | What it is |
|---|---|
| `discover.mjs` | Pulls postings from job APIs and company boards, filters, ranks |
| `resume.mjs` | Builds a resume PDF from the fact base, optionally tailored |
| `apply.mjs` | Fills a Greenhouse application form; dry run unless `--submit` |
| `profile/profile.json` | The fact base (private) |
| `profile/answers.json` | Reusable form answers and submit mode (private) |
| `data/tracker.json` | One row per posting touched |
| `data/applications/<key>/` | `tailor.json`, `answers.json`, `resume.pdf`, `plan.json`, screenshots |

## Known limits

- Only Greenhouse forms are automated. Lever and Ashby links are recognised
  and reported; apply to those by hand for now.
- `--submit` has not been exercised against a live form yet. Watch the first
  few submissions with `--headed`.
- Sites can show a CAPTCHA or email a verification code. Neither is bypassed.
