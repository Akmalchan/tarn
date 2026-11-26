/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {describe, expect, it} from 'vitest';
import {idle, normalizeFocus, recoverFocus} from './focus-state';
import {DEFAULT_MS, MAX_MS} from './focus-time';

const MIN = 60_000;

describe('every past shape of a Timer', () => {
  it('reads a 1.0.1 timer that was never started', () => {
    const stored = {duration: 25 * MIN, endsAt: null, remaining: 25 * MIN};
    expect(normalizeFocus(stored)).toEqual({...stored, day: null});
  });

  it('reads a 1.0.1 timer left running: it runs on to the same end', () => {
    const stored = {
      duration: 45 * MIN,
      endsAt: 1_795_000_000_000,
      remaining: 45 * MIN,
    };
    expect(normalizeFocus(stored)).toEqual({...stored, day: null});
  });

  it('reads a 1.0.1 timer left paused, with its time left', () => {
    const stored = {duration: 25 * MIN, endsAt: null, remaining: 7 * MIN};
    expect(normalizeFocus(stored)).toEqual({...stored, day: null});
  });

  it('caps a length from before the 9-hour limit', () => {
    const state = normalizeFocus({duration: 20 * 60 * MIN, endsAt: null});
    expect(state.duration).toBe(MAX_MS);
    expect(state.remaining).toBe(MAX_MS);
  });

  it.each([undefined, null, 'x', 7, [], {}, {duration: 'long'}])(
    'turns %j into a fresh timer',
    raw => {
      expect(normalizeFocus(raw)).toEqual(idle(DEFAULT_MS));
    },
  );
});

describe('a day count', () => {
  const day = {
    date: '2026-12-17',
    name: 'Tokyo trip',
    since: 1_795_000_000_000,
  };

  it('reads back as stored', () => {
    const stored = {...idle(30 * MIN), day};
    expect(normalizeFocus(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  });

  it('drops a day that is not a real date, keeping the timer', () => {
    const state = normalizeFocus({
      ...idle(30 * MIN),
      day: {date: '2026-02-31'},
    });
    expect(state).toEqual(idle(30 * MIN));
  });

  it('tidies a name and a start it cannot use', () => {
    const state = normalizeFocus({
      ...idle(),
      day: {date: '2026-12-17', name: `  ${'x'.repeat(60)}`, since: 'soon'},
    });
    expect(state.day).toEqual({
      date: '2026-12-17',
      name: 'x'.repeat(40),
      since: 0,
    });
  });
});

describe('recoverFocus', () => {
  const day = {
    date: '2026-12-17',
    name: 'Tokyo trip',
    since: 1_795_000_000_000,
  };
  const stored = {...idle(25 * MIN), day};
  // What a tab still running 1.0.1 writes: no `day` at all.
  const fromOldTab = {
    duration: 25 * MIN,
    endsAt: 1_795_000_900_000,
    remaining: 25 * MIN,
  };

  it('lets the unsaved copy win when it knows about days', () => {
    const back = idle(25 * MIN);
    expect(recoverFocus(stored, back)).toBe(back);
  });

  it("never lets an old tab's timer erase a day set since", () => {
    expect(recoverFocus(stored, fromOldTab)).toEqual({...fromOldTab, day});
  });

  it('lets the old tab win when no day is stored', () => {
    expect(recoverFocus(idle(), fromOldTab)).toBe(fromOldTab);
    expect(recoverFocus(undefined, fromOldTab)).toBe(fromOldTab);
  });

  it('passes anything else through', () => {
    expect(recoverFocus(stored, null)).toBeNull();
    expect(recoverFocus(stored, 'x')).toBe('x');
  });
});
