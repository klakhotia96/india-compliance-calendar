'use strict';
/**
 * India Compliance Calendar — core date-generation logic.
 * Zero dependencies. Works in Node (CommonJS) and the browser (global
 * `IndiaComplianceCalendar`). All dates are plain calendar dates in
 * Asia/Kolkata terms; internally represented as ISO `YYYY-MM-DD` strings
 * so time zones and DST can never shift a due date.
 */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));

/** Financial-year months in order: April (4) … March (3). */
const FY_MONTHS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];

function pad(n) { return String(n).padStart(2, '0'); }

function toISODate(year, month, day) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Calendar year in which an FY month falls. FY 2026 = Apr 2026–Mar 2027. */
function yearForFYMonth(fyStartYear, month) {
  return month >= 4 ? fyStartYear : fyStartYear + 1;
}

/** Add `offset` months to (year, month); returns [year, month]. */
function addMonths(year, month, offset) {
  const total = (year * 12 + (month - 1)) + offset;
  return [Math.floor(total / 12), (total % 12) + 1];
}

function daysInMonth(year, month) {
  // Day 0 of next month = last day of this month. UTC avoids TZ drift.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Clamp a day-of-month to the month's real length (leap-year safe). */
function clampDay(year, month, day) {
  return Math.min(day, daysInMonth(year, month));
}

function fyLabel(fyStartYear) {
  return `FY ${fyStartYear}–${String((fyStartYear + 1) % 100).padStart(2, '0')}`;
}

function periodMonthLabel(fyStartYear, month) {
  return `${MONTH_NAMES[month - 1]} ${yearForFYMonth(fyStartYear, month)}`;
}

const QUARTERS = [
  { label: 'Q1 (Apr–Jun)', months: [4, 5, 6] },
  { label: 'Q2 (Jul–Sep)', months: [7, 8, 9] },
  { label: 'Q3 (Oct–Dec)', months: [10, 11, 12] },
  { label: 'Q4 (Jan–Mar)', months: [1, 2, 3] },
];

function makeEvent(rule, fyStartYear, dateISO, period, note) {
  return {
    id: `${rule.id}-${dateISO}`,
    ruleId: rule.id,
    title: rule.title,
    category: rule.category,
    date: dateISO,
    period,
    fy: fyLabel(fyStartYear),
    description: rule.description || '',
    note: note || '',
    source: rule.source || null,
  };
}

/**
 * Generate all events for one rule in one financial year.
 * @param {object} rule  A rule object from data/rules.json
 * @param {number} fyStartYear  e.g. 2026 for FY 2026–27
 * @returns {Array<object>} events sorted by date
 */
function generateRuleEvents(rule, fyStartYear) {
  const s = rule.schedule;
  const events = [];

  if (s.type === 'monthly-next') {
    for (const month of FY_MONTHS) {
      const periodYear = yearForFYMonth(fyStartYear, month);
      const exception = (s.exceptions || []).find((e) => e.periodMonth === month);
      const day = exception ? exception.day : s.day;
      const [dueYear, dueMonth] = addMonths(periodYear, month, 1);
      const date = toISODate(dueYear, dueMonth, clampDay(dueYear, dueMonth, day));
      events.push(makeEvent(rule, fyStartYear, date,
        periodMonthLabel(fyStartYear, month), exception ? exception.note : ''));
    }
  } else if (s.type === 'quarterly-next') {
    for (const q of QUARTERS) {
      const lastMonth = q.months[2];
      const periodYear = yearForFYMonth(fyStartYear, lastMonth);
      const [dueYear, dueMonth] = addMonths(periodYear, lastMonth, 1);
      const date = toISODate(dueYear, dueMonth, clampDay(dueYear, dueMonth, s.day));
      events.push(makeEvent(rule, fyStartYear, date, `${q.label} ${fyLabel(fyStartYear)}`));
    }
  } else if (s.type === 'quarterly-first-two-months') {
    for (const q of QUARTERS) {
      for (const month of q.months.slice(0, 2)) {
        const periodYear = yearForFYMonth(fyStartYear, month);
        const [dueYear, dueMonth] = addMonths(periodYear, month, 1);
        const date = toISODate(dueYear, dueMonth, clampDay(dueYear, dueMonth, s.day));
        events.push(makeEvent(rule, fyStartYear, date,
          `${periodMonthLabel(fyStartYear, month)} (${q.label})`));
      }
    }
  } else if (s.type === 'fixed-in-fy') {
    for (const d of s.dates) {
      const year = fyStartYear + (d.yearOffset || 0);
      const date = toISODate(year, d.month, clampDay(year, d.month, d.day));
      events.push(makeEvent(rule, fyStartYear, date, d.period));
    }
  } else if (s.type === 'annual-after-fy') {
    const year = fyStartYear + 1;
    const date = toISODate(year, s.month, clampDay(year, s.month, s.day));
    events.push(makeEvent(rule, fyStartYear, date, fyLabel(fyStartYear)));
  } else {
    throw new Error(`Unknown schedule type "${s.type}" in rule "${rule.id}"`);
  }

  return events.sort((a, b) => a.date.localeCompare(b.date));
}

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** Match only the original occurrence, after recurring exceptions but before date filters. */
function applyOverrides(events, overrides = []) {
  if (!Array.isArray(overrides)) throw new Error('Expected an array of overrides');
  if (!overrides.length) return;
  const byOccurrence = new Map();
  const key = (id, period, date) => JSON.stringify([id, period, date]);
  for (const override of overrides) {
    const { ruleId, period, originalDate, extendedDate, source } = override || {};
    if (![ruleId, period, source?.name, source?.url].every((s) => typeof s === 'string' && s.trim())
        || !isCalendarDate(originalDate) || !isCalendarDate(extendedDate)
        || extendedDate <= originalDate || !/^https:\/\/[a-z0-9.-]+\.(gov|nic)\.in\/\S*$/i.test(source.url)) {
      throw new Error(`Invalid override for ${ruleId} (${period})`);
    }
    const id = key(ruleId, period, originalDate);
    if (byOccurrence.has(id)) throw new Error(`Duplicate override for ${ruleId} (${period})`);
    byOccurrence.set(id, override);
  }
  for (const event of events) {
    const override = byOccurrence.get(key(event.ruleId, event.period, event.date));
    if (!override) continue;
    // Keep event.id based on the original date so calendar clients retain the same UID.
    event.originalDate = event.date;
    event.date = override.extendedDate;
    event.notification = override.source;
    event.note = [event.note, `Extended from ${event.originalDate}`].filter(Boolean).join(' — ');
  }
}

/**
 * Generate events for many rules / a whole dataset.
 * @param {object} data  Parsed data/rules.json
 * @param {object} [options]
 * @param {number} [options.fy]  Financial-year start year (default: current FY)
 * @param {string[]} [options.categories]  Only these category ids
 * @param {string[]} [options.ruleIds]  Only these rule ids
 * @param {string} [options.from]  ISO date, inclusive lower bound
 * @param {string} [options.to]  ISO date, inclusive upper bound
 */
function generateEvents(data, options = {}) {
  const fy = options.fy != null ? options.fy : currentFYStartYear();
  let rules = data.rules;
  if (options.categories && options.categories.length) {
    rules = rules.filter((r) => options.categories.includes(r.category));
  }
  if (options.ruleIds && options.ruleIds.length) {
    rules = rules.filter((r) => options.ruleIds.includes(r.id));
  }
  let events = rules.flatMap((r) => generateRuleEvents(r, fy));
  applyOverrides(events, data.overrides);
  if (options.from) events = events.filter((e) => e.date >= options.from);
  if (options.to) events = events.filter((e) => e.date <= options.to);
  return events.sort((a, b) =>
    a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** FY start year for a given date (default today, local time). */
function currentFYStartYear(now = new Date()) {
  return now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
}

/* ---------------- iCalendar (.ics) generation ---------------- */

function escapeICSText(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Fold long lines at 75 octets per RFC 5545 (simple ASCII-safe fold). */
function foldLine(line) {
  if (line.length <= 75) return line;
  const parts = [];
  let rest = line;
  parts.push(rest.slice(0, 75));
  rest = rest.slice(75);
  while (rest.length > 74) {
    parts.push(' ' + rest.slice(0, 74));
    rest = rest.slice(74);
  }
  if (rest.length) parts.push(' ' + rest);
  return parts.join('\r\n');
}

function nextDayISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function compactDate(iso) { return iso.replace(/-/g, ''); }

/**
 * Build an .ics calendar (all-day events) from generated events.
 * @param {Array<object>} events
 * @param {object} [options]
 * @param {number} [options.remindDaysBefore]  Add a VALARM this many days
 *        before 9:00 AM on the due date (0 = morning of the due date).
 *        Omit / null for no alarm.
 * @param {string} [options.calendarName]
 * @param {Date} [options.now]  DTSTAMP source (injectable for tests)
 */
function toICS(events, options = {}) {
  const now = options.now || new Date();
  const dtstamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//india-compliance-calendar//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeICSText(options.calendarName || 'India Compliance Calendar')}`,
  ];
  for (const e of events) {
    const descriptionParts = [
      `Period: ${e.period} (${e.fy})`,
      e.description,
      e.note,
      e.source ? `Source: ${e.source.name} — ${e.source.url}` : '',
      e.notification ? `Notification: ${e.notification.name} — ${e.notification.url}` : '',
      e.notification ? 'Extended date — verify on the official portal before filing/paying.'
        : 'Standard statutory date. Due dates can be extended by government notification — verify on the official portal before filing/paying.',
    ].filter(Boolean);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@india-compliance-calendar`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compactDate(e.date)}`,
      `DTEND;VALUE=DATE:${compactDate(nextDayISO(e.date))}`,
      `SUMMARY:${escapeICSText(`${e.title} — ${e.period}`)}`,
      `DESCRIPTION:${escapeICSText(descriptionParts.join('\n'))}`,
    );
    if (e.source && e.source.url) lines.push(`URL:${e.source.url}`);
    if (options.remindDaysBefore != null) {
      const days = Number(options.remindDaysBefore);
      // All-day events start at midnight, so 09:00 `days` before the due
      // date is (days*24 - 9) hours before DTSTART; days=0 means 09:00
      // on the due date itself (9 hours after DTSTART).
      const trigger = days === 0 ? 'PT9H' : `-PT${days * 24 - 9}H`;
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeICSText(`Reminder: ${e.title} (${e.period}) due ${e.date}`)}`,
        `TRIGGER:${trigger}`,
        'END:VALARM',
      );
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Human-friendly date, e.g. "11 Jan 2027 (Mon)". Weekday computed in UTC. */
function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][
    new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${d} ${MONTH_SHORT[m - 1]} ${y} (${weekday})`;
}

const api = {
  MONTH_NAMES, MONTH_SHORT, FY_MONTHS, QUARTERS,
  toISODate, addMonths, daysInMonth, clampDay, fyLabel,
  generateRuleEvents, generateEvents, currentFYStartYear,
  toICS, escapeICSText, formatDate, nextDayISO,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.IndiaComplianceCalendar = api;
}
