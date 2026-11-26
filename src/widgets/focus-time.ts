/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

// The focus timer's times: how they're shown and what typing one accepts.

export const DEFAULT_MS = 25 * 60_000;
export const MIN_MS = 10_000;
export const MAX_MS = 9 * 60 * 60_000;
/** Longest text the time field takes: "9:00:00", or "540:00". */
const MAX_LENGTH = 8;

/** "25:00", or "1:30:00" past an hour. */
export function format(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * How long until the time shown next changes, with `left` ms to go: it
 * rounds up, so at the next whole second left (and a few ms after, so the
 * tick never lands just before it).
 */
export function nextTickMs(left: number): number {
  return (left % 1000 || 1000) + 5;
}

/**
 * What the user typed as a length: "45" is minutes, "12:30" minutes and
 * seconds, "1:30:00" hours too; leading zeros are fine ("0009" is 9
 * minutes). Longer than 9 hours becomes 9 hours, shorter than 10 seconds
 * becomes 10 seconds. Null if it isn't a time, or is zero.
 */
export function parseDuration(text: string): number | null {
  // A colon left at the end ("25:") is just unfinished typing.
  const parts = text.trim().replace(/:+$/, '').split(':');
  if (parts.length > 3 || parts.some(p => !/^\d{1,8}$/.test(p))) return null;
  const [a, b, c] = parts.map(Number) as [number, number?, number?];
  const ms =
    parts.length === 1
      ? a * 60_000
      : parts.length === 2
        ? a * 60_000 + b! * 1000
        : a * 3_600_000 + b! * 60_000 + c! * 1000;
  if (ms <= 0) return null;
  return Math.min(Math.max(ms, MIN_MS), MAX_MS);
}

/**
 * Keeps only what a length can contain while typing: digits and colons
 * (a dot, comma or space counts as a colon), at most three parts.
 */
export function cleanDuration(text: string): string {
  const parts = text
    .replace(/[.,\s]/g, ':')
    .replace(/[^\d:]/g, '')
    .replace(/:{2,}/g, ':')
    .split(':');
  return parts.slice(0, 3).join(':').slice(0, MAX_LENGTH);
}

/** Quick lengths offered on a wide tile, in minutes. */
export const PRESETS = [15, 25, 45] as const;

// ---- Days ------------------------------------------------------------------
// The timer can count days to (or since) a date instead of minutes. A day
// is stored as "2026-12-17" and read in the computer's own time zone.

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** The parts of a stored day, or null if it isn't a real date. */
function dayParts(day: unknown): [number, number, number] | null {
  if (typeof day !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [y, m, d] = match.slice(1).map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  // "2026-02-31" rolls over into March: not a real date.
  const real = date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return real && y >= 1900 && y <= 2999 ? [y, m, d] : null;
}

/** The day as stored if it is a real date ("2026-12-17"), else null. */
export function parseDay(day: unknown): string | null {
  return dayParts(day) ? (day as string) : null;
}

/** Midnight at the start of `day`, on this computer's clock. */
export function dayStart(day: string): number {
  const [y, m, d] = dayParts(day) ?? [1970, 1, 1];
  return new Date(y, m - 1, d).getTime();
}

/** Today (at `now`) as a stored day. */
export function today(now: number): string {
  const date = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Whole calendar days from today to `day`: 1 is tomorrow, -1 yesterday.
 * Counted on the calendar, not in 24-hour steps, so a daylight saving
 * change never makes a day go missing.
 */
export function daysUntil(day: string, now: number): number {
  const [y, m, d] = dayParts(day) ?? [1970, 1, 1];
  const date = new Date(now);
  const from = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - from) / DAY_MS);
}

/** What the tile shows for a day. */
export type DayCount =
  | {readonly kind: 'today'}
  /** The day before: hours until it starts. */
  | {readonly kind: 'hours'; readonly value: number}
  | {readonly kind: 'until'; readonly value: number}
  | {readonly kind: 'since'; readonly value: number};

export function dayCount(day: string, now: number): DayCount {
  const days = daysUntil(day, now);
  if (days === 0) return {kind: 'today'};
  if (days < 0) return {kind: 'since', value: -days};
  if (days > 1) return {kind: 'until', value: days};
  const hours = Math.ceil((dayStart(day) - now) / HOUR_MS);
  return {kind: 'hours', value: Math.min(Math.max(hours, 1), 24)};
}

/**
 * How much of the wait is left, 1 to 0: from `since` (when the day was
 * set) to the start of the day. 0 once the day is here or past.
 */
export function dayLeft(day: string, since: number, now: number): number {
  const start = dayStart(day);
  if (now >= start) return 0;
  if (since >= start || now <= since) return 1;
  return (start - now) / (start - since);
}

/** Until the next whole hour (a few ms after), when a day count can change. */
export function nextHourMs(now: number): number {
  return HOUR_MS - (now % HOUR_MS) + 50;
}
