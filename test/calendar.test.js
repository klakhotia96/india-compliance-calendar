'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cal = require('../lib/calendar.js');

const data = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'data', 'rules.json'), 'utf8'));
const rule = (id) => data.rules.find((r) => r.id === id);
const dates = (id, fy) => cal.generateRuleEvents(rule(id), fy).map((e) => e.date);

test('dataset is well-formed: unique ids, known categories, official sources', () => {
  const ids = data.rules.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'rule ids must be unique');
  const cats = new Set(data.categories.map((c) => c.id));
  for (const r of data.rules) {
    assert.ok(cats.has(r.category), `${r.id}: unknown category ${r.category}`);
    assert.match(r.source.url, /^https:\/\/[^/]*\.(gov\.in|nic\.in)\//,
      `${r.id}: source must be an official Indian government site`);
    assert.ok(r.description.length > 20, `${r.id}: needs a real description`);
  }
});

test('GSTR-1 monthly: 11th of following month, FY boundary Apr 2026–Mar 2027', () => {
  const events = cal.generateRuleEvents(rule('gstr1-monthly'), 2026);
  assert.equal(events.length, 12);
  assert.equal(events[0].date, '2026-05-11'); // for April 2026
  assert.equal(events[0].period, 'April 2026');
  assert.equal(events[11].date, '2027-04-11'); // for March 2027
  assert.equal(events[11].period, 'March 2027');
});

test('GSTR-3B monthly: 20th of following month', () => {
  assert.deepEqual(dates('gstr3b-monthly', 2026).slice(0, 3),
    ['2026-05-20', '2026-06-20', '2026-07-20']);
});

test('TDS payment: 7th generally, March deduction due 30 April, February due 7 March', () => {
  const events = cal.generateRuleEvents(rule('tds-payment'), 2026);
  const byPeriod = Object.fromEntries(events.map((e) => [e.period, e]));
  assert.equal(byPeriod['April 2026'].date, '2026-05-07');
  assert.equal(byPeriod['February 2027'].date, '2027-03-07');
  assert.equal(byPeriod['March 2027'].date, '2027-04-30');
  assert.match(byPeriod['March 2027'].note, /30 April/);
});

test('advance tax instalments: 15 Jun / 15 Sep / 15 Dec / 15 Mar with cumulative %', () => {
  const events = cal.generateRuleEvents(rule('advance-tax'), 2026);
  assert.deepEqual(events.map((e) => e.date),
    ['2026-06-15', '2026-09-15', '2026-12-15', '2027-03-15']);
  assert.match(events[0].period, /15%/);
  assert.match(events[3].period, /100%/);
});

test('QRMP: quarterly GSTR-1 on 13th, GSTR-3B 22nd vs 24th by state category', () => {
  assert.deepEqual(dates('gstr1-quarterly', 2026),
    ['2026-07-13', '2026-10-13', '2027-01-13', '2027-04-13']);
  assert.deepEqual(dates('gstr3b-quarterly-cat1', 2026),
    ['2026-07-22', '2026-10-22', '2027-01-22', '2027-04-22']);
  assert.deepEqual(dates('gstr3b-quarterly-cat2', 2026),
    ['2026-07-24', '2026-10-24', '2027-01-24', '2027-04-24']);
});

test('QRMP IFF and PMT-06: only first two months of each quarter', () => {
  const iff = cal.generateRuleEvents(rule('iff-qrmp'), 2026);
  assert.equal(iff.length, 8);
  assert.deepEqual(iff.map((e) => e.date).slice(0, 4),
    ['2026-05-13', '2026-06-13', '2026-08-13', '2026-09-13']);
  assert.deepEqual(dates('pmt06-qrmp', 2026).slice(0, 2),
    ['2026-05-25', '2026-06-25']);
});

test('composition: CMP-08 quarterly 18th, GSTR-4 annual 30 April after FY', () => {
  assert.deepEqual(dates('cmp08', 2026),
    ['2026-07-18', '2026-10-18', '2027-01-18', '2027-04-18']);
  assert.deepEqual(dates('gstr4-annual', 2026), ['2027-04-30']);
});

test('TDS quarterly statement: 31 Jul / 31 Oct / 31 Jan / 31 May', () => {
  assert.deepEqual(dates('tds-return-quarterly', 2026),
    ['2026-07-31', '2026-10-31', '2027-01-31', '2027-05-31']);
});

test('leap year: day clamping and February handling', () => {
  assert.equal(cal.daysInMonth(2028, 2), 29); // 2028 is a leap year
  assert.equal(cal.daysInMonth(2027, 2), 28);
  assert.equal(cal.clampDay(2027, 2, 31), 28);
  assert.equal(cal.clampDay(2028, 2, 31), 29);
  // A synthetic rule due on the 31st of the following month must clamp in Feb.
  const synthetic = {
    id: 'synthetic', title: 'Synthetic', category: 'gst', description: 'x'.repeat(30),
    schedule: { type: 'monthly-next', day: 31 },
    source: { name: 'test', url: 'https://example.gov.in/' },
  };
  const jan2027 = cal.generateRuleEvents(synthetic, 2026)
    .find((e) => e.period === 'January 2027');
  assert.equal(jan2027.date, '2027-02-28');
  const jan2028 = cal.generateRuleEvents(synthetic, 2027)
    .find((e) => e.period === 'January 2028');
  assert.equal(jan2028.date, '2028-02-29');
});

test('currentFYStartYear respects the 1 April boundary', () => {
  assert.equal(cal.currentFYStartYear(new Date(2026, 11, 21)), 2026); // 21 Dec 2026
  assert.equal(cal.currentFYStartYear(new Date(2027, 2, 31)), 2026); // 31 Mar 2027
  assert.equal(cal.currentFYStartYear(new Date(2027, 3, 1)), 2027); // 1 Apr 2027
});

test('generateEvents filters by category and date window, sorted', () => {
  const gst = cal.generateEvents(data, { fy: 2026, categories: ['gst'] });
  assert.ok(gst.every((e) => e.category === 'gst'));
  assert.equal(gst.length, 24); // GSTR-1 + GSTR-3B monthly
  const window = cal.generateEvents(data, {
    fy: 2026, categories: ['gst'], from: '2026-12-01', to: '2026-12-31',
  });
  assert.deepEqual(window.map((e) => e.date), ['2026-12-11', '2026-12-20']);
  const all = cal.generateEvents(data, { fy: 2026 });
  const sorted = [...all].sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(all.map((e) => e.date), sorted.map((e) => e.date));
});

const sampleRule = {
  id: 'sample', title: 'Sample', category: 'demo',
  schedule: { type: 'monthly-next', day: 17,
    exceptions: [{ periodMonth: 11, day: 18, note: 'Recurring exception' }] },
  source: { name: 'Example rule', url: 'https://example.gov.in/rule' },
};
const extension = {
  ruleId: 'sample', period: 'November 2095',
  originalDate: '2095-12-18', extendedDate: '2096-02-29',
  source: { name: 'Example notice', url: 'https://example.gov.in/notice' },
};

test('one-off extension keeps the original period, source, note and calendar UID', () => {
  const dataset = { rules: [sampleRule], overrides: [extension] };
  const events = cal.generateEvents(dataset, { fy: 2095, from: '2095-12-01', to: '2096-02-29' });
  assert.deepEqual(events.map((e) => e.date), ['2096-01-17', '2096-02-17', '2096-02-29']);
  const moved = events[2];
  assert.equal(moved.originalDate, extension.originalDate);
  assert.equal(moved.period, extension.period);
  assert.deepEqual(moved.source, sampleRule.source);
  assert.deepEqual(moved.notification, extension.source);
  assert.match(moved.note, /Recurring exception/);
  assert.match(moved.note, /Extended from 2095-12-18/);
  const ics = cal.toICS([moved]).replace(/\r\n /g, '');
  assert.match(ics, /UID:sample-2095-12-18@india-compliance-calendar/);
  assert.match(ics, /DTSTART;VALUE=DATE:20960229/);
  assert.match(ics, /DTEND;VALUE=DATE:20960301/);
  assert.ok(ics.includes(extension.source.url));
  assert.deepEqual(cal.generateEvents(dataset, {
    fy: 2095, from: '2096-02-29', to: '2096-02-29',
  }), [moved]);
});

test('an extension must match the rule, period and original date together', () => {
  const rules = [sampleRule];
  const original = cal.generateRuleEvents(sampleRule, 2095);
  for (const change of [{ ruleId: 'other' }, { period: 'October 2095' }, { originalDate: '2095-12-17' }]) {
    const overrides = [{ ...extension, ...change }];
    assert.deepEqual(cal.generateEvents({ rules, overrides }, { fy: 2095 }), original);
  }
  assert.deepEqual(cal.generateEvents({ rules }, { fy: 2095 }), original);
});

test('invalid, non-extending or duplicate notifications are rejected', () => {
  const generate = (...overrides) => cal.generateEvents({ rules: [sampleRule], overrides }, { fy: 2095 });
  for (const change of [
    { originalDate: '2095-11-31' }, { extendedDate: '2096-02-30' },
    { extendedDate: '2096-2-29' }, { extendedDate: extension.originalDate },
    { extendedDate: '2095-12-01' }, { source: null },
    { source: { name: 'Example', url: 'https://example.org/notice' } },
  ]) {
    assert.throws(() => generate({ ...extension, ...change }), /override/i);
  }
  assert.throws(() => generate(extension, extension), /duplicate override/i);
});

test('unknown schedule type throws instead of silently dropping a rule', () => {
  assert.throws(() => cal.generateRuleEvents(
    { id: 'bad', title: 'Bad', category: 'gst', schedule: { type: 'weekly' } }, 2026),
  /Unknown schedule type/);
});

test('ICS output: all-day events, escaping, folding, alarms', () => {
  const events = cal.generateEvents(data, { fy: 2026, ruleIds: ['gstr1-monthly'] })
    .slice(0, 1);
  const ics = cal.toICS(events, {
    remindDaysBefore: 3,
    now: new Date(Date.UTC(2026, 11, 21, 6, 30, 0)),
  });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20260511'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20260512')); // exclusive next day
  assert.ok(ics.includes('UID:gstr1-monthly-2026-05-11@india-compliance-calendar'));
  assert.ok(ics.includes('TRIGGER:-PT63H')); // 9 AM, 3 days before midnight start
  assert.ok(ics.includes('verify on the official portal'));
  for (const line of ics.split('\r\n')) {
    assert.ok(line.length <= 75, `ICS line too long (${line.length}): ${line}`);
  }
  const noAlarm = cal.toICS(events, { now: new Date() });
  assert.ok(!noAlarm.includes('VALARM'));
  const sameDay = cal.toICS(events, { remindDaysBefore: 0, now: new Date() });
  assert.ok(sameDay.includes('TRIGGER:PT9H'));
});

test('ICS escaping handles commas, semicolons and newlines', () => {
  assert.equal(cal.escapeICSText('a,b;c\nd\\e'), 'a\\,b\\;c\\nd\\\\e');
});

test('formatDate includes the correct weekday', () => {
  // 21 December 2026 is a Monday.
  assert.equal(cal.formatDate('2026-12-21'), '21 Dec 2026 (Mon)');
  assert.equal(cal.nextDayISO('2026-12-31'), '2027-01-01');
  assert.equal(cal.nextDayISO('2028-02-28'), '2028-02-29');
});
