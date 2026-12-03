# job-agent

Job discovery for a remote software job search.

`discover.mjs` pulls live postings from public remote-job APIs and from company
boards on Greenhouse, Lever and Ashby, filters them against your search
criteria, and writes a ranked shortlist. It needs Node 18+ and has no
dependencies. It does not log in anywhere and does not touch LinkedIn or Indeed.

## Use

```bash
cp config/search.example.json config/search.json
```

Edit `config/search.json` (salary floor, titles, stack keywords, allowed
locations), then:

```bash
node discover.mjs --days 14 --top 40
```

Output goes to `data/shortlist.md` (ranked table) and `data/jobs.json` (all
matches). `data/sources.json` lists which sources answered.

`config/companies.json` holds the company board slugs to scan; add more there.

## Personal data

`config/search.json`, `data/`, `profile/`, `resumes/` and `.env` are gitignored.
Keep your resume, profile and application answers out of version control.
