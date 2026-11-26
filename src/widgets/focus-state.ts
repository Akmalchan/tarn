/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {DEFAULT_MS, MAX_MS, MIN_MS, parseDay} from './focus-time';

// What the Timer stores, read from anything stored (pure). Every shape a
// past Tarn wrote must keep reading: the tests list them.

/** A day being counted to, or from. */
export interface FocusDay {
  /** "2026-12-17". */
  readonly date: string;
  /** What it is, in the user's words; may be empty. */
  readonly name: string;
  /** When it was set (epoch ms): where the ring starts. */
  readonly since: number;
}

/**
 * Timer state. While running, only the end time is stored, so every open
 * tab shows the same countdown and nothing needs to tick in the background.
 */
export interface FocusState {
  /** The timer's length, set by clicking the time and typing. */
  readonly duration: number;
  /** When the running timer ends (epoch ms), or null when paused. */
  readonly endsAt: number | null;
  /** Time left while paused. */
  readonly remaining: number;
  /** Set: the tile counts days instead; the timer waits behind it. */
  readonly day: FocusDay | null;
}

/** The longest name a day can have. */
export const MAX_DAY_NAME = 40;

/** A timer ready to start, at `duration`. */
export const idle = (
  duration = DEFAULT_MS,
  day: FocusDay | null = null,
): FocusState => ({duration, endsAt: null, remaining: duration, day});

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min && value <= max;

function normalizeDay(raw: unknown): FocusDay | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const {date, name, since} = raw as Record<string, unknown>;
  const day = parseDay(date);
  if (!day) return null;
  return {
    date: day,
    name: typeof name === 'string' ? name.trim().slice(0, MAX_DAY_NAME) : '',
    since: typeof since === 'number' && Number.isFinite(since) ? since : 0,
  };
}

/**
 * Anything stored becomes a valid state. Content from before day counts
 * (1.0.1 and earlier: no `day`) is a timer, running or paused as it was.
 */
export function normalizeFocus(raw: unknown): FocusState {
  if (typeof raw !== 'object' || raw === null) return idle();
  const {duration, endsAt, remaining, day} = raw as Record<string, unknown>;
  // Lengths from before the 9-hour limit come back as 9 hours.
  const length = inRange(duration, MIN_MS, Infinity)
    ? Math.min(duration, MAX_MS)
    : DEFAULT_MS;
  return {
    duration: length,
    endsAt:
      typeof endsAt === 'number' && Number.isFinite(endsAt) ? endsAt : null,
    remaining: inRange(remaining, 0, length) ? remaining : length,
    day: normalizeDay(day),
  };
}

/**
 * A save that never reached storage, against what is stored (data.ts,
 * `loadWidgetData`). The unsaved copy is the newer one and wins, with one
 * exception: a tab left open from before day counts (an older Tarn still
 * running in it) writes no `day` at all, and must not erase a day set
 * since. Its timer is kept, behind the day.
 */
export function recoverFocus(stored: unknown, unsaved: unknown): unknown {
  if (typeof unsaved !== 'object' || unsaved === null || 'day' in unsaved) {
    return unsaved;
  }
  const {day} = normalizeFocus(stored);
  return day ? {...unsaved, day} : unsaved;
}
