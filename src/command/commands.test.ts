/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {describe, expect, it} from 'vitest';
import type {Scene} from '../backdrop/scenes/types';
import type {WidgetEntry} from '../settings/schema';
import {
  commandFor,
  firstWidget,
  matchCommands,
  matchScenes,
  parseCommand,
  readLine,
} from './commands';

describe('parseCommand', () => {
  it.each([
    ['', {word: '', rest: '', closed: false}],
    ['t', {word: 't', rest: '', closed: false}],
    ['t ', {word: 't', rest: '', closed: true}],
    ['t buy milk', {word: 't', rest: 'buy milk', closed: true}],
    ['  TASK   Buy  milk  ', {word: 'task', rest: 'Buy  milk', closed: true}],
    ['timer 12:30', {word: 'timer', rest: '12:30', closed: true}],
    ['note a/b', {word: 'note', rest: 'a/b', closed: true}],
  ])('reads %j', (text, line) => {
    expect(parseCommand(text)).toEqual(line);
  });

  it('takes a slash in front, as chat apps do', () => {
    expect(parseCommand('/')).toEqual({word: '', rest: '', closed: false});
    expect(parseCommand('/t buy milk')).toEqual({
      word: 't',
      rest: 'buy milk',
      closed: true,
    });
  });
});

describe('commands', () => {
  it('names a command by its word or a shorter one, exactly', () => {
    expect(commandFor('task')).toBe('task');
    expect(commandFor('t')).toBe('task');
    expect(commandFor('n')).toBe('note');
    expect(commandFor('w')).toBe('wallpaper');
    expect(commandFor('ti')).toBeNull();
    expect(commandFor('')).toBeNull();
  });

  it('offers every command for an empty line, fewer as the word grows', () => {
    expect(matchCommands('')).toEqual(['task', 'note', 'timer', 'wallpaper']);
    expect(matchCommands('t')).toEqual(['task', 'timer']);
    expect(matchCommands('ti')).toEqual(['timer']);
    expect(matchCommands('wa')).toEqual(['wallpaper']);
    expect(matchCommands('x')).toEqual([]);
  });
});

describe('readLine', () => {
  it('offers the commands a word could become', () => {
    expect(readLine('')).toEqual({
      kind: 'words',
      commands: ['task', 'note', 'timer', 'wallpaper'],
    });
    expect(readLine('ti')).toEqual({kind: 'words', commands: ['timer']});
  });

  it('knows a whole command and what follows it', () => {
    expect(readLine('t buy milk')).toEqual({
      kind: 'command',
      id: 'task',
      rest: 'buy milk',
    });
    expect(readLine('timer ')).toEqual({
      kind: 'command',
      id: 'timer',
      rest: '',
    });
  });

  it('takes anything else as text to look up', () => {
    expect(readLine('cats')).toEqual({kind: 'text', text: 'cats'});
    expect(readLine('r/cats')).toEqual({kind: 'text', text: 'r/cats'});
    // "time" could become "timer", but its word is finished.
    expect(readLine(' time zones ')).toEqual({
      kind: 'text',
      text: 'time zones',
    });
    expect(readLine('ta sk')).toEqual({kind: 'text', text: 'ta sk'});
  });
});

describe('matchScenes', () => {
  const scene = (name: string) => ({name}) as Scene;
  const scenes = ['Tarn', 'Dune', 'Night Sky', 'Satin', 'Sheets'].map(scene);

  it('puts names that start with the text first', () => {
    expect(matchScenes('s', scenes).map(s => s.name)).toEqual([
      'Satin',
      'Sheets',
      'Night Sky',
    ]);
    expect(matchScenes('DU', scenes).map(s => s.name)).toEqual(['Dune']);
  });

  it('offers all of them for no text, none for no match', () => {
    expect(matchScenes('', scenes)).toHaveLength(5);
    expect(matchScenes('zz', scenes)).toEqual([]);
  });
});

describe('firstWidget', () => {
  const widgets: WidgetEntry[] = [
    {id: 'notes-a', kind: 'notes', size: 'm'},
    {id: 'tasks-a', kind: 'tasks', size: 'm'},
    {id: 'tasks-b', kind: 'tasks', size: 'l'},
  ];

  it('is the first of its kind in the page order', () => {
    expect(firstWidget(widgets, 'tasks')?.id).toBe('tasks-a');
    expect(firstWidget(widgets, 'focus')).toBeUndefined();
  });
});
