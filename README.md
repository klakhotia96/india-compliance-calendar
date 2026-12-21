# India Compliance Calendar 🇮🇳

<!-- Replace klakhotia96 after publishing to GitHub -->
[![CI](https://github.com/klakhotia96/india-compliance-calendar/actions/workflows/ci.yml/badge.svg)](https://github.com/klakhotia96/india-compliance-calendar/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](package.json)

An open dataset, static web app and zero-dependency CLI that generate
**recurring Indian tax/compliance due dates** — GSTR-1, GSTR-3B (monthly and
QRMP quarterly), composition CMP-08/GSTR-4, GST TDS/TCS, TDS payment and
quarterly statements, advance-tax instalments and ESI contributions — and
export them as an **`.ics` calendar** with reminders for Google Calendar,
Outlook or Apple Calendar.

Built for founders, freelancers, accountants and CA students who are tired of
re-typing the same due dates into a calendar every April.

> ⚠️ **Dates are standard unless marked as extended.** The government frequently
> extends specific periods by notification, and applicability varies by
> turnover, state and scheme. **Always verify on the official portal before
> filing or paying.** This is a reminder tool, not tax advice.

## Features

- 📅 **Web app** (vanilla HTML/CSS/JS, no build step): pick a financial year,
  toggle categories, search, preview every date, download `.ics` with a
  reminder alarm (same morning / 1 / 3 / 7 days before).
- 💻 **CLI** (Node ≥ 18, zero dependencies): print upcoming dates, filter by
  category/rule/date window, output JSON, or write an `.ics` file.
- 🗂️ **Open dataset**: every rule lives in [`data/rules.json`](data/rules.json)
  with a plain-language description, its exceptions, and a link to the
  **official source** it was verified against. Reuse it in your own tools.
- 🧪 **Tested date logic**: FY boundaries (April–March), leap years, the
  March-TDS 30-April exception, QRMP state categories (22nd vs 24th), and
  RFC 5545 `.ics` generation are covered by `node --test`.

## Rules included

| Category | Rules |
|---|---|
| GST (monthly filers) | GSTR-1 (11th), GSTR-3B (20th) |
| GST (QRMP quarterly) | GSTR-1 quarterly (13th), IFF optional (13th, months 1–2), PMT-06 challan (25th, months 1–2), GSTR-3B quarterly (22nd / 24th by state) |
| GST (composition) | CMP-08 quarterly (18th), GSTR-4 annual (30 April) |
| GST (other) | GSTR-7 TDS (10th), GSTR-8 TCS (10th), GSTR-5 non-resident (13th), GSTR-5A OIDAR (20th) |
| TDS / TCS | Payment (7th; March → 30 April), quarterly statement 24Q/26Q/27Q/27EQ (31 Jul / 31 Oct / 31 Jan / 31 May) |
| Advance tax | 15% by 15 Jun, 45% by 15 Sep, 75% by 15 Dec, 100% by 15 Mar |
| Payroll | ESI contribution (15th of following month) |

Dates in parentheses are the standard statutory dates for the following
month/quarter; see `data/rules.json` for exact wording and exceptions.

## Quick start

### Web app

Serve the folder with any static server (or deploy to GitHub Pages):

```bash
git clone https://github.com/klakhotia96/india-compliance-calendar.git
cd india-compliance-calendar
python3 -m http.server 8000   # then open http://localhost:8000
```

### CLI

```bash
node bin/cli.js --upcoming 60                      # next 60 days, all categories
node bin/cli.js --fy 2026 --category gst,tds       # a full financial year
node bin/cli.js --fy 2026 --category gst --ics gst-fy2026.ics --remind 3
node bin/cli.js --list-rules                       # every rule + its source
node bin/cli.js --help
```

### As a library / dataset

```js
const cal = require('./lib/calendar.js');
const data = require('./data/rules.json');
const events = cal.generateEvents(data, { fy: 2026, categories: ['gst'] });
const ics = cal.toICS(events, { remindDaysBefore: 3 });
```

### One-off extensions

The optional top-level `overrides` array in `data/rules.json` is empty by
default. For a verified extension, copy the exact `ruleId`, `period` and
`date` (as `originalDate`) from the CLI's `--json` output. Add a later
`extendedDate` (both dates use `YYYY-MM-DD`) and a `source` with the
notification's `name` and official HTTPS `url` on a `.gov.in` or `.nic.in` site.
Use one entry per occurrence. The CLI, web app and calendar export show
the new date with the original date and notification. The recurring rule
and calendar UID stay unchanged.

### Tests

```bash
npm test   # node --test, no dependencies to install
```

## Data sources

Every rule was verified against an official source (last verified
**21 December 2026**; see `lastVerified` in `data/rules.json`):

- **GST Portal** — upcoming due dates for GSTR-1, GSTR-3B, IFF, CMP-08,
  GSTR-5/5A/7/8: <https://www.gst.gov.in/>
- **CBIC Tax Information** — CGST Rule 59 (GSTR-1/IFF) and Rule 61 (GSTR-3B
  monthly 20th; quarterly 22nd/24th by state; PMT-06 by the 25th):
  <https://taxinformation.cbic.gov.in/>
- **GST Portal advisory** — GSTR-4 annual return due 30 April:
  <https://www.gst.gov.in/newsandupdates/read/269>
- **Income Tax Department** — TDS deposit by the 7th, March exception
  30 April (Tax Payments FAQ): <https://www.incometax.gov.in/iec/foportal/node/11708>
- **Income Tax Department** — advance-tax instalment table (15/45/75/100%):
  <https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/ITR1-FAQ>
- **Income Tax Department** — quarterly TDS statement due dates:
  <https://www.incometax.gov.in/iec/foportal/newformpage/forms/form140-um>
- **ESIC** — contribution payment within 15 days of month end:
  <https://dmd.esic.gov.in/contribution>

Found a rule that's wrong or missing? Please open an issue or PR with a link
to the official notification — see [CONTRIBUTING.md](CONTRIBUTING.md).

## Roadmap

- [x] One-off extension overrides (notification-based date changes per period)
- [ ] More rules: GSTR-9/9C annual return, ITR due dates, tax audit, ROC/MCA
      annual filings (AOC-4, MGT-7), PF ECR, professional tax (state-wise)
- [ ] State selector that auto-picks the QRMP 22nd/24th category
- [ ] Hindi UI + shareable pre-filtered links
- [ ] Publish the dataset as an npm package and a hosted JSON endpoint

## Contributing

Contributions are very welcome — especially new rules with official sources,
corrections, and translations. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Keshav Lakhotia. The dataset is free to reuse; attribution
appreciated.
