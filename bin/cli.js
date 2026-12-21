#!/usr/bin/env node
'use strict';
/**
 * India Compliance Calendar CLI — zero dependencies.
 * Usage: node bin/cli.js [--fy 2026] [--category gst,tds] [--upcoming 90]
 *        node bin/cli.js --ics compliance.ics --remind 3
 * Run with --help for full options.
 */
const fs = require('node:fs');
const path = require('node:path');
const cal = require('../lib/calendar.js');

const data = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'data', 'rules.json'), 'utf8'));

const HELP = `India Compliance Calendar — recurring Indian tax/compliance due dates

Usage:
  india-compliance-calendar [options]

Options:
  --fy <year>          Financial year start year, e.g. 2026 for FY 2026-27
                       (default: current financial year)
  --category <list>    Comma-separated categories to include
                       (default: all). Available:
${data.categories.map((c) => `                         ${c.id} — ${c.label}`).join('\n')}
  --rule <list>        Comma-separated rule ids to include (see --list-rules)
  --from <YYYY-MM-DD>  Only events on/after this date
  --to <YYYY-MM-DD>    Only events on/before this date
  --upcoming <days>    Only events in the next N days from today
  --ics <file>         Write an .ics calendar file instead of printing
  --remind <days>      With --ics: add a reminder alarm N days before
                       9:00 AM on each due date (0 = morning of due date)
  --list-rules         List all rules with sources and exit
  --json               Print events as JSON
  -h, --help           Show this help

Examples:
  node bin/cli.js --upcoming 60
  node bin/cli.js --fy 2026 --category gst,tds
  node bin/cli.js --fy 2026 --category gst --ics gst-fy2026.ics --remind 3

Note: dates are standard unless marked as extended. Due dates are frequently
extended by government notification — always verify on the official
portal (GST / Income Tax / ESIC) before filing or paying.`;

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[++i];
    };
    switch (arg) {
      case '-h': case '--help': opts.help = true; break;
      case '--fy': opts.fy = Number(next()); break;
      case '--category': opts.categories = next().split(',').map((s) => s.trim()); break;
      case '--rule': opts.ruleIds = next().split(',').map((s) => s.trim()); break;
      case '--from': opts.from = next(); break;
      case '--to': opts.to = next(); break;
      case '--upcoming': opts.upcoming = Number(next()); break;
      case '--ics': opts.ics = next(); break;
      case '--remind': opts.remind = Number(next()); break;
      case '--list-rules': opts.listRules = true; break;
      case '--json': opts.json = true; break;
      default: throw new Error(`Unknown option: ${arg} (try --help)`);
    }
  }
  return opts;
}

function validate(opts) {
  if (opts.fy != null && (!Number.isInteger(opts.fy) || opts.fy < 2000 || opts.fy > 2100)) {
    throw new Error('--fy must be a year like 2026');
  }
  const catIds = data.categories.map((c) => c.id);
  for (const c of opts.categories || []) {
    if (!catIds.includes(c)) throw new Error(`Unknown category "${c}". Available: ${catIds.join(', ')}`);
  }
  const ruleIds = data.rules.map((r) => r.id);
  for (const r of opts.ruleIds || []) {
    if (!ruleIds.includes(r)) throw new Error(`Unknown rule "${r}" (see --list-rules)`);
  }
  for (const key of ['from', 'to']) {
    if (opts[key] && !/^\d{4}-\d{2}-\d{2}$/.test(opts[key])) {
      throw new Error(`--${key} must be YYYY-MM-DD`);
    }
  }
  if (opts.upcoming != null && (!Number.isFinite(opts.upcoming) || opts.upcoming < 0)) {
    throw new Error('--upcoming must be a non-negative number of days');
  }
  if (opts.remind != null && (!Number.isInteger(opts.remind) || opts.remind < 0 || opts.remind > 60)) {
    throw new Error('--remind must be an integer between 0 and 60');
  }
}

function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) { console.log(HELP); return 0; }
  validate(opts);

  if (opts.listRules) {
    for (const r of data.rules) {
      console.log(`${r.id}\t[${r.category}]\t${r.title}`);
      console.log(`\tSource: ${r.source.name} — ${r.source.url}`);
    }
    return 0;
  }

  const fy = opts.fy != null ? opts.fy : cal.currentFYStartYear();
  let { from, to } = opts;
  if (opts.upcoming != null) {
    const today = new Date();
    const iso = (d) => cal.toISODate(d.getFullYear(), d.getMonth() + 1, d.getDate());
    from = iso(today);
    to = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + opts.upcoming));
  }

  // When a date window is requested without an explicit FY, include the
  // neighbouring FYs too so windows crossing 1 April are complete.
  const fys = opts.fy != null ? [fy] : [fy - 1, fy, fy + 1];
  let events = fys.flatMap((y) => cal.generateEvents(data, {
    fy: y, categories: opts.categories, ruleIds: opts.ruleIds, from, to,
  }));
  const seen = new Set();
  events = events.filter((e) => (seen.has(e.id) ? false : seen.add(e.id)));
  events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

  if (opts.ics) {
    const ics = cal.toICS(events, {
      remindDaysBefore: opts.remind != null ? opts.remind : null,
      calendarName: `India Compliance Calendar ${cal.fyLabel(fy)}`,
    });
    fs.writeFileSync(opts.ics, ics);
    console.log(`Wrote ${events.length} events to ${opts.ics}`);
    return 0;
  }
  if (opts.json) {
    console.log(JSON.stringify(events, null, 2));
    return 0;
  }
  if (!events.length) {
    console.log('No due dates match those filters.');
    return 0;
  }
  let lastMonth = '';
  for (const e of events) {
    const monthKey = e.date.slice(0, 7);
    if (monthKey !== lastMonth) {
      const [y, m] = monthKey.split('-').map(Number);
      console.log(`\n${cal.MONTH_NAMES[m - 1]} ${y}`);
      lastMonth = monthKey;
    }
    console.log(`  ${cal.formatDate(e.date)}  ${e.title} — ${e.period}${e.note ? ` (${e.note})` : ''}`);
    if (e.notification) console.log(`    Notification: ${e.notification.name} — ${e.notification.url}`);
  }
  const notice = events.some((e) => e.notification) ? 'Includes notified extensions' : 'Standard statutory dates';
  console.log(`\n${events.length} due dates. ${notice} — verify extensions on the official portal.`);
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  }
}

module.exports = { main, parseArgs };
