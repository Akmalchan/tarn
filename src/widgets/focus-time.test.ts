/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {describe, expect, it} from 'vitest';
import {
  MAX_MS,
  cleanDuration,
  dayCount,
  dayLeft,
  dayStart,
  daysUntil,
  format,
  nextHourMs,
  nextTickMs,
  parseDay,
  parseDuration,
  today,
} from './focus-time';

describe('parseDuration', () => {
  it.each([
    ['45', 45 * 60_000],
    ['0009', 9 * 60_000],
    ['12:30', 12 * 60_000 + 30_000],
    ['1:30:00', 90 * 60_000],
    ['01:05:09', 3_600_000 + 5 * 60_000 + 9000],
    ['90', 90 * 60_000],
    ['0:3', 10_000],
    ['25:', 25 * 60_000],
  ])('reads %j', (text, ms) => {
    expect(parseDuration(text)).toBe(ms);
  });

  it.each(['600', '99999', '9:00:01', '12:00:00', '00000999'])(
    'caps %j at 9 hours',
    text => {
      expect(parseDuration(text)).toBe(MAX_MS);
    },
  );

  it.each(['', '0', '0:00', 'abc', '1:2:3:4', '1::2', ':30', '-5'])(
    'refuses %j',
    text => {
      expect(parseDuration(text)).toBeNull();
    },
  );
});

describe('cleanDuration', () => {
  it.each([
    ['abc0009', '0009'],
    ['1.30.00', '1:30:00'],
    ['1, 30', '1:30'],
    ['12:3x4:56:78', '12:34:56'],
    ['1::30', '1:30'],
    ['25 min', '25:'],
    ['123456789', '12345678'],
  ])('turns %j into %j', (typed, clean) => {
    expect(cleanDuration(typed)).toBe(clean);
  });
});

describe('format', () => {
  it('shows minutes, and hours past an hour', () => {
    expect(format(25 * 60_000)).toBe('25:00');
    expect(format(MAX_MS)).toBe('9:00:00');
    expect(format(61_500)).toBe('1:02');
  });
});

describe('nextTickMs', () => {
  it('ticks when the time shown changes, not on the wall clock', () => {
    // 61.5 s left shows 1:02; it becomes 1:01 in 500 ms.
    expect(format(61_500)).toBe('1:02');
    expect(format(61_500 - nextTickMs(61_500))).toBe('1:01');
    expect(nextTickMs(61_500)).toBe(505);
    // Exactly on a second: a whole second to the next change.
    expect(nextTickMs(60_000)).toBe(1005);
    // The end: the tick lands just after zero.
    expect(400 - nextTickMs(400)).toBeLessThan(0);
  });
});

// Times on this computer's clock, whatever its time zone.
const at = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

describe('parseDay', () => {
  it('keeps a real date', () => {
    expect(parseDay('2026-12-17')).toBe('2026-12-17');
    expect(parseDay('2028-02-29')).toBe('2028-02-29');
  });

  it.each([
    '2026-02-31',
    '2027-02-29',
    '2026-13-01',
    '2026-00-10',
    '26-12-17',
    '2026-12-17T10:00',
    '1899-12-31',
    '',
    null,
    20261217,
  ])('refuses %j', value => {
    expect(parseDay(value)).toBeNull();
  });
});

describe('days', () => {
  it('names today as stored', () => {
    expect(today(at(2026, 11, 4, 23, 59))).toBe('2026-11-04');
    expect(today(at(2026, 1, 1, 0, 0))).toBe('2026-01-01');
  });

  it('counts calendar days, not 24-hour steps', () => {
    expect(daysUntil('2026-12-17', at(2026, 11, 24, 21))).toBe(23);
    // One minute before midnight is still a whole day away.
    expect(daysUntil('2026-11-25', at(2026, 11, 24, 23, 59))).toBe(1);
    expect(daysUntil('2026-11-24', at(2026, 11, 24, 0, 1))).toBe(0);
    expect(daysUntil('2026-07-05', at(2026, 11, 24))).toBe(-142);
    // Across a year, and across the clocks changing in spring and autumn.
    expect(daysUntil('2027-01-01', at(2026, 12, 31))).toBe(1);
    expect(daysUntil('2026-04-01', at(2026, 3, 1))).toBe(31);
    expect(daysUntil('2026-11-15', at(2026, 10, 15))).toBe(31);
  });

  it('starts a day at midnight here', () => {
    expect(dayStart('2026-12-17')).toBe(at(2026, 12, 17, 0));
  });
});

describe('dayCount', () => {
  const now = at(2026, 11, 24, 21);

  it('counts days to a day ahead', () => {
    expect(dayCount('2026-12-17', now)).toEqual({kind: 'until', value: 23});
    expect(dayCount('2026-11-26', now)).toEqual({kind: 'until', value: 2});
  });

  it('counts hours the day before', () => {
    expect(dayCount('2026-11-25', now)).toEqual({kind: 'hours', value: 3});
    expect(dayCount('2026-11-25', at(2026, 11, 24, 23, 30))).toEqual({
      kind: 'hours',
      value: 1,
    });
    expect(dayCount('2026-11-25', at(2026, 11, 24, 0, 0))).toEqual({
      kind: 'hours',
      value: 24,
    });
  });

  it('says today on the day', () => {
    expect(dayCount('2026-11-24', now)).toEqual({kind: 'today'});
  });

  it('counts up from a day behind', () => {
    expect(dayCount('2026-11-23', now)).toEqual({kind: 'since', value: 1});
    expect(dayCount('2026-07-05', now)).toEqual({kind: 'since', value: 142});
  });
});

describe('dayLeft', () => {
  const start = dayStart('2026-12-17');

  it('drains from when the day was set to its start', () => {
    const since = start - 10 * 86_400_000;
    expect(dayLeft('2026-12-17', since, since)).toBe(1);
    expect(dayLeft('2026-12-17', since, start - 86_400_000)).toBeCloseTo(0.1);
    expect(dayLeft('2026-12-17', since, start)).toBe(0);
    expect(dayLeft('2026-12-17', since, start + 5)).toBe(0);
  });

  it('copes with a broken start', () => {
    expect(dayLeft('2026-12-17', start + 1000, start - 1000)).toBe(1);
    expect(dayLeft('2026-12-17', 0, start - 1000)).toBeGreaterThan(0);
  });
});

describe('nextHourMs', () => {
  it('lands just after the next whole hour', () => {
    const hour = 3_600_000;
    expect(nextHourMs(5 * hour)).toBe(hour + 50);
    expect(nextHourMs(5 * hour + 1)).toBe(hour + 49);
    expect(nextHourMs(6 * hour - 1)).toBe(51);
  });
});
