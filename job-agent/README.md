# job-agent

Finds remote software jobs, builds a resume tailored to each from a fixed fact
base, and fills the application form on the employer's own site. Built to be
driven by Claude Code on your own computer (see `CLAUDE.md` for the operating
rules).

## Set up

```bash
npm install
npx playwright install chromium
cp config/search.example.json config/search.json
mkdir -p profile
cp config/profile.example.json profile/profile.json
cp config/answers.example.json profile/answers.json
```

Then replace every value in `profile/profile.json` and `profile/answers.json`
with your own, and edit `config/search.json` (salary floor, titles, stack,
locations).

## Use

```bash
node discover.mjs --days 14 --top 40     # data/shortlist.md, data/jobs.json
node resume.mjs                          # resumes/base.pdf
node apply.mjs <greenhouse-posting-url>  # dry run: fills the form, saves plan.json + form.png
```

`apply.mjs` never presses Submit unless you add `--submit`, and refuses to
when a required question has no answer on file. Add `--example` to any script
to try it with the placeholder profile.

## What is automated

| Step | Status |
|---|---|
| Discovery: Remotive, RemoteOK, Himalayas, Jobicy, Greenhouse, Lever, Ashby boards | Works |
| Resume PDF from the fact base, with a guard against invented content | Works |
| Filling Greenhouse application forms (dry run) | Works |
| Submitting Greenhouse forms | Written, not yet run against a live form |
| Lever and Ashby forms | Not yet |
| LinkedIn, Indeed | Never automated; use them to find roles, apply on the employer's site |

## Personal data

`profile/`, `data/`, `resumes/` and `config/search.json` are gitignored. Keep
them that way: they hold your contact details, answers and applications.
