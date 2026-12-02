# Verdict: security & incident monitoring SaaS for websites

_Researched 2 December 2026. Prices are list prices as reported on vendor pages or recent third-party roundups; check the vendor page before relying on any single figure._

## The idea

Connect to a customer's site (URL, repo, or hosting account), then tell them which recent vulnerabilities and incidents affect them and which patches to apply.

## Verdict

**No-go as a general product. Conditional go as a narrow wedge sold through a channel.**

"Scan my site and list my vulnerabilities" is now a feature, not a product. The data is free, the incumbents give the basic version away, and the low end is flooded with near-identical launches earning almost nothing. The demand is real, but it is being captured by funded platforms above and absorbed by free tiers below.

| Dimension | Rating | Why |
|-|-|-|
| Demand | Strong | Supply chain attacks roughly doubled in 2026; exploitation follows disclosure in about 3 days |
| Competition | Severe | Funded platforms above, free tiers in the middle, a swarm of indie scanners below |
| Build difficulty | Low to moderate | Free vulnerability feeds and open-source scanners do most of the work |
| Distribution difficulty | High | Trust-based purchase, new accounts are invisible, buyers do not search until after an incident |
| Pricing power | Weak below $50/month, real above $200/month | The gap between the two is where the opening is |

## Why the timing looks good

- Verizon's 2026 DBIR puts third-party involvement at 48% of breaches, up from 30% (part of that is a wider definition).
- Rapid7's Q3 2026 update: average 3 days from disclosure to exploitation, 71% within 7 days.
- 2026 incidents that hit ordinary web stacks: the axios maintainer takeover (March), the Shai-Hulud and Miasma npm/PyPI worms, React2Shell (CVE-2025-55182) still rising in detections, PHP2Shell and "Black October".
- NVD published 58,583 CVEs between April and September 2026, so the buyer's real problem is filtering, not finding.

## Competition

**Funded platforms (own the mid-market and up)**

| Vendor | Entry price | Free tier |
|-|-|-|
| Aikido | $350/month flat, 10 users, all scanners | 2 users, 10 repos |
| Snyk | $25/developer/month per product, capped at 10 developers | 5 projects |
| Intruder | $239/month for 5 targets | 5 targets, weekly scans |
| Detectify | €2,500/year plus per-asset fees | Starter at €0 |

Above them, autonomous pentesting is where the venture money went in 2026: XBOW ($250M raised), Horizon3.ai ($428M+), Armadin ($445M). Do not compete here.

**WordPress (a closed market)**

Patchstack gives vulnerability alerts free for up to 10 sites and charges $5/site/month for virtual patching; its agency plan is $69/month. Wordfence is about $149/year, Sucuri $229/year. This is exactly the "alerts on patches for your site" product, at a price a newcomer cannot undercut.

**Indie scanners for AI-built apps (the crowded floor)**

VibeEval ($25 to $49/month), Vibe App Scanner ($5 to $49), VibeSafe, CheckVibe, ScanMySaaS, SecureVibing and more. One roundup counted eight in early 2026 and twelve by November. A founder who launched one in October 2026 reported $0 revenue after 19 days and counted five similar launches on X in 48 hours.

Revenue evidence, from TrustMRR as summarised by BigIdeasDB (self-reported, second-hand): of 81 security startups, 33 report any revenue, 12 reach $1,000/month, one reaches $5,000/month, and the median paying one earns $783/month.

**Free and bundled**

- Data: OSV, NVD, CISA KEV and the GitHub Advisory Database are all free.
- Dependabot is free on GitHub.
- Supabase ships a Security Advisor; Lovable runs four scanners before every publish.

Platforms are absorbing the basic check, which removes the reason to pay a third party for it.

## Difficulty

The scanner is the easy part. The hard parts are:

1. **Distribution.** Security is bought on trust and a new brand has none. The buyer who needs you most does not know it until they are breached.
2. **Signal quality.** Raw CVE matching produces noise. Aikido's whole pitch is cutting alerts by filtering to what is reachable; matching that takes real engineering.
3. **Speed expectations.** With a 3-day exploitation window, an alerting product that is a day late has failed. That implies on-call coverage a solo founder struggles to provide.
4. **Legal exposure.** Active scanning needs proof of ownership or authorisation, and a missed vulnerability invites blame. Terms of service and a verification step are required from day one.
5. **Churn.** A clean report for three months reads as "I don't need this".

## Pricing model

Observed anchors: $5 to $49/month at the indie end, $239 to $350/month where funded vendors start. Almost nothing credible sits between $50 and $240.

Recommended structure if you proceed:

- **Free one-off scan** as lead generation only. Never charge for the scan itself; it is commoditised.
- **Charge for continuous monitoring plus a client-facing report or security page.** That is the part buyers show to someone else, which is why they keep paying.
- **Per managed site, sold to agencies:** roughly $99 to $299/month for 10 to 50 sites, white-labelled.
- **Direct self-serve** at $19 to $49/month per site as a secondary tier.

Unit maths for $10,000 MRR: about 345 sites at $29/month sold one at a time, or about 50 agencies at $199/month. The second is the only one a small team can reach.

## Where a wedge exists

Pick one of these rather than the general product.

1. **"Am I affected?" alerts for one stack, sold to agencies and dev shops (recommended).** When the next axios or React2Shell lands, tell the agency within the hour which of its client sites run the affected version and give the exact fix. Agencies outside WordPress (Next.js, Laravel, headless commerce) have no Patchstack equivalent, manage many sites, and can resell the report.
2. **Incident response sized for 10 to 60 person companies.** The "incidents" half of the idea is less crowded than the "scanner" half. BigIdeasDB ranks it first of ten security ideas because funded vendors are 81% enterprise-focused. It is more service than software, which is also why it is defensible.
3. **Compliance-driven reporting.** The EU Cyber Resilience Act has required 24-hour reporting of actively exploited vulnerabilities since 11 September 2026, with fines up to €15M or 2.5% of turnover. Mandated budgets pay better than fear. Caveat: the Act covers manufacturers of products with digital elements, so confirm a target customer is in scope before building for it.

## What would change the verdict

- **To a clear go:** five agencies agree to pay $150+/month before you write the product.
- **To a clear no:** agencies say their host or existing tooling already covers it, or will not pay more than $20/site.

## Sources

- Aikido pricing: https://www.aikido.dev/pricing and https://codeant.ai/blogs/aikido-security-pricing
- Snyk, Intruder, Detectify pricing: https://underdefense.com/blog/vulnerability-scanning-tools/ and https://konvu.com/compare/aikido-vs-snyk
- WordPress plugins: https://wpmayor.com/top-essential-wordpress-security-plugins/ and https://www.themealley.com/wordpress-vulnerability-monitoring-for-agencies/
- Indie scanners: https://justinmckelvey.com/blog/best-security-scanners-for-vibe-coded-apps and https://dev.to/solobillions/i-tested-every-vibe-coding-security-scanner-2026-heres-what-actually-works-p9k
- $0 after 19 days: https://www.indiehackers.com/post/19-days-0-revenue-launching-a-micro-saas-that-an-ai-agent-runs-day-to-day-e99092c11e
- TrustMRR figures and idea ranking: https://bigideasdb.com/cybersecurity-startup-ideas
- Threat data: https://www.cyfirma.com/research/threat-horizon-after-black-october-where-supply-chain-risk-and-ai-enabled-attacks-are-heading/ and https://www.trellix.com/advanced-research-center/threat-reports/november-2026/
- Pentest funding: https://newmarketpitch.com/blogs/news/exposure-management-top-startups-fundraising
- Cyber Resilience Act: https://digital-strategy.ec.europa.eu/en/policies/cra-reporting
