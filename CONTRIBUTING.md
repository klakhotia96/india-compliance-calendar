# Contributing

Thanks for helping keep India's compliance dates accurate and open!

## The golden rule: cite an official source

Every due-date rule in `data/rules.json` must link to an **official source** —
the GST Portal, CBIC, the Income Tax Department, ESIC, EPFO, MCA, or a
government notification. Blog posts and news articles are great for spotting
changes, but they are not enough on their own: find the notification or portal
page behind the claim and cite that. The test suite enforces `.gov.in` /
`.nic.in` source URLs.

## Adding or fixing a rule

1. Edit `data/rules.json`. Each rule needs: `id` (kebab-case, unique),
   `title`, `category`, a plain-language `description` (mention who it applies
   to and important exceptions), a `schedule`, and a `source` (`name` + `url`).
2. Schedule types supported by `lib/calendar.js`:
   - `monthly-next` — `{ "day": 11 }`, due that day of the month after the
     tax period. Optional `exceptions: [{ "periodMonth": 3, "day": 30, "note": "…" }]`.
   - `quarterly-next` — `{ "day": 13 }`, due that day of the month after the quarter.
   - `quarterly-first-two-months` — `{ "day": 25 }`, for QRMP-style monthly
     obligations in months 1–2 of each quarter.
   - `fixed-in-fy` — `{ "dates": [{ "month": 6, "day": 15, "period": "…", "yearOffset": 0 }] }`
     (`yearOffset: 1` for dates in Jan–May that belong to the FY, e.g. 15 March).
   - `annual-after-fy` — `{ "month": 4, "day": 30 }`.
   If your rule needs a new pattern (e.g. "30 days from month end"), add it to
   `lib/calendar.js` with tests rather than hard-coding dates.
3. Add or update tests in `test/calendar.test.js` — at minimum assert the
   generated dates for one financial year.
4. Run `npm test` (Node ≥ 18, zero dependencies to install).
5. Update `lastVerified` in `data/rules.json` and note the change in your PR
   description, linking the notification/portal page you verified against.

## Reporting a wrong date

Open an issue with: the form/rule, the period, the date you believe is
correct, and a link to the official notification or portal page. If a date was
extended for one specific period only, say so — one-off extensions are tracked
separately from the recurring statutory rule (see the roadmap in the README).

## Code style

- Zero dependencies, no build step. The web UI is vanilla HTML/CSS/JS.
- Dates are ISO `YYYY-MM-DD` strings everywhere; never let time zones shift a
  due date.
- Keep the CLI and web UI behaviour in sync by putting logic in
  `lib/calendar.js`, which both use.
