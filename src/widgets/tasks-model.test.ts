/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {describe, expect, it} from 'vitest';
import {
  MAX_LISTS,
  MAX_NAME,
  MAX_TASKS,
  addList,
  dropTask,
  fitTabs,
  mergeLists,
  normalizeTasks,
  openList,
  recoverTasks,
  removeList,
  renameList,
  serializeTasks,
  setTasks,
  showList,
  type Tasks,
} from './tasks-model';

const task = (id: string, text = id) => ({id, text});
const one = (...ids: string[]): Tasks =>
  normalizeTasks(ids.map(id => task(id)));
const three: Tasks = {
  open: 'w',
  lists: [
    {id: 'w', name: 'Work', tasks: [task('a'), task('b')]},
    {id: 'h', name: 'Home', tasks: [task('c')]},
    {id: 's', name: 'Shopping', tasks: []},
  ],
};

describe('normalizeTasks', () => {
  it('reads the plain array from before lists as one unnamed list', () => {
    const state = normalizeTasks([task('a', 'Milk'), task('b', 'Eggs')]);
    expect(state.lists).toHaveLength(1);
    expect(state.lists[0]!.name).toBe('');
    expect(state.open).toBe(state.lists[0]!.id);
    expect(openList(state).tasks).toEqual([
      task('a', 'Milk'),
      task('b', 'Eggs'),
    ]);
  });

  it('reads lists back as stored', () => {
    expect(normalizeTasks(JSON.parse(JSON.stringify(three)))).toEqual(three);
  });

  it.each([null, undefined, 'x', 7, {}, {lists: []}, {lists: 'no'}])(
    'turns %j into one empty list',
    raw => {
      const state = normalizeTasks(raw);
      expect(state.lists).toEqual([{id: 'main', name: '', tasks: []}]);
      expect(state.open).toBe('main');
    },
  );

  it('drops what is broken and keeps the rest', () => {
    const state = normalizeTasks({
      open: 'gone',
      lists: [
        null,
        {name: 'No id'},
        {id: 'w', name: `  Work   plan ${'x'.repeat(40)}`, tasks: 'no'},
        {id: 'w', name: 'Twice'},
        {id: 'h', name: 5, tasks: [task('a'), {id: 'b'}, task('a'), 3]},
      ],
    });
    expect(state.lists.map(list => list.id)).toEqual(['w', 'h']);
    expect(state.lists[0]!.name).toHaveLength(MAX_NAME);
    expect(state.lists[0]!.name.startsWith('Work plan x')).toBe(true);
    expect(state.lists[0]!.tasks).toEqual([]);
    expect(state.lists[1]).toEqual({id: 'h', name: '', tasks: [task('a')]});
    // An open list that isn't there: the first one shows.
    expect(state.open).toBe('w');
  });

  it('keeps to the limits', () => {
    const many = Array.from({length: MAX_TASKS + 5}, (_, n) => task(`t${n}`));
    expect(openList(normalizeTasks(many)).tasks).toHaveLength(MAX_TASKS);
    const lists = Array.from({length: MAX_LISTS + 3}, (_, n) => ({
      id: `l${n}`,
      name: `List ${n}`,
      tasks: [],
    }));
    expect(normalizeTasks({lists, open: 'l0'}).lists).toHaveLength(MAX_LISTS);
  });
});

describe('serializeTasks', () => {
  it('stores one unnamed list as the plain array an older Tarn reads', () => {
    expect(serializeTasks(one('a', 'b'))).toEqual([task('a'), task('b')]);
  });

  it('stores a named list, or several, with their names', () => {
    const named = renameList(one('a'), 'main', 'Work');
    expect(serializeTasks(named)).toEqual(named);
    expect(serializeTasks(three)).toEqual(three);
  });

  it('comes back the same', () => {
    for (const state of [one('a'), one(), three]) {
      expect(normalizeTasks(serializeTasks(state))).toEqual(state);
    }
  });
});

describe('lists', () => {
  it('adds a named list at the end and shows it', () => {
    const state = addList(three, 'n', '  Reading ');
    expect(state.lists.at(-1)).toEqual({id: 'n', name: 'Reading', tasks: []});
    expect(state.open).toBe('n');
    // The others are untouched.
    expect(state.lists.slice(0, 3)).toEqual(three.lists);
  });

  it('adds nothing without a name, with a taken id, or when full', () => {
    expect(addList(three, 'n', '   ')).toBe(three);
    expect(addList(three, 'w', 'Again')).toBe(three);
    let full = three;
    for (let n = 0; full.lists.length < MAX_LISTS; n++) {
      full = addList(full, `x${n}`, `List ${n}`);
    }
    expect(addList(full, 'more', 'More')).toBe(full);
  });

  it('renames; an empty name keeps the old one', () => {
    expect(renameList(three, 'h', 'Flat').lists[1]!.name).toBe('Flat');
    expect(renameList(three, 'h', '  ')).toBe(three);
  });

  it('shows another list, never one that is not there', () => {
    expect(showList(three, 's').open).toBe('s');
    expect(showList(three, 'nope')).toBe(three);
  });

  it('removes a list with its tasks and shows the one before', () => {
    const state = removeList(showList(three, 'h'), 'h');
    expect(state.lists.map(list => list.id)).toEqual(['w', 's']);
    expect(state.open).toBe('w');
    // Removing the first shows the new first; another keeps what was open.
    expect(removeList(three, 'w').open).toBe('h');
    expect(removeList(three, 's').open).toBe('w');
  });

  it('never removes the last list', () => {
    const last = one('a');
    expect(removeList(last, 'main')).toBe(last);
  });

  it('changes only the open list', () => {
    const state = setTasks(showList(three, 'h'), [task('z')]);
    expect(state.lists[1]!.tasks).toEqual([task('z')]);
    expect(state.lists[0]).toBe(three.lists[0]);
  });

  it('drops a task from whichever list holds it', () => {
    const state = dropTask(three, 'c');
    expect(state.lists[1]!.tasks).toEqual([]);
    expect(state.lists[0]).toBe(three.lists[0]);
    expect(state.open).toBe('w');
  });
});

describe('mergeLists', () => {
  it('takes the other tab as is when nothing changed here', () => {
    const theirs = addList(three, 'n', 'New');
    expect(mergeLists(three, three, theirs)).toEqual(theirs);
  });

  it('keeps lists and tasks added on both sides', () => {
    const ours = setTasks(addList(three, 'o', 'Ours'), [task('mine')]);
    const theirs = setTasks(three, [task('new'), task('a'), task('b')]);
    const merged = mergeLists(three, ours, theirs);
    expect(merged.lists.map(list => list.id)).toEqual(['w', 'h', 's', 'o']);
    expect(merged.lists[0]!.tasks.map(t => t.id)).toEqual(['new', 'a', 'b']);
    expect(merged.lists[3]!.tasks).toEqual([task('mine')]);
    // We switched to our new list; that stays.
    expect(merged.open).toBe('o');
  });

  it('keeps a list removed on either side removed', () => {
    const without = removeList(three, 'h');
    expect(mergeLists(three, without, three).lists.map(l => l.id)).toEqual([
      'w',
      's',
    ]);
    expect(mergeLists(three, three, without).lists.map(l => l.id)).toEqual([
      'w',
      's',
    ]);
  });

  it('lets a rename here win, and takes theirs otherwise', () => {
    const ours = renameList(three, 'h', 'Flat');
    const theirs = renameList(renameList(three, 'h', 'House'), 's', 'Buy');
    const merged = mergeLists(three, ours, theirs);
    expect(merged.lists.map(list => list.name)).toEqual([
      'Work',
      'Flat',
      'Buy',
    ]);
  });

  it('follows the other tab to its list unless this one switched', () => {
    const theirs = showList(three, 's');
    expect(mergeLists(three, three, theirs).open).toBe('s');
    expect(mergeLists(three, showList(three, 'h'), theirs).open).toBe('h');
  });

  it('shows the first list when the open one is gone', () => {
    const ours = showList(three, 'h');
    expect(mergeLists(three, ours, removeList(three, 'h')).open).toBe('w');
  });

  it('merges a plain old list with one that grew names', () => {
    const base = one('a');
    const ours = setTasks(base, [task('b'), task('a')]);
    const theirs = addList(renameList(base, 'main', 'Work'), 'h', 'Home');
    const merged = mergeLists(base, ours, theirs);
    expect(merged.lists[0]!.name).toBe('Work');
    expect(merged.lists[0]!.tasks.map(t => t.id)).toEqual(['b', 'a']);
    expect(merged.lists[1]!.name).toBe('Home');
  });
});

describe('fitTabs', () => {
  it('shows every tab when they fit', () => {
    expect(fitTabs([50, 60, 70], 1, 180)).toEqual([0, 1, 2]);
    expect(fitTabs([], 0, 100)).toEqual([]);
  });

  it('shows the first ones that fit, in order', () => {
    expect(fitTabs([50, 60, 70, 40], 0, 120)).toEqual([0, 1]);
    // It stops at the first that doesn't fit, even if a later one would.
    expect(fitTabs([50, 90, 20], 0, 80)).toEqual([0]);
  });

  it('always shows the open tab, with as many before it as fit', () => {
    expect(fitTabs([50, 60, 70, 40], 3, 120)).toEqual([0, 3]);
    expect(fitTabs([50, 60, 70, 40], 2, 120)).toEqual([0, 2]);
    expect(fitTabs([50, 60, 70, 40], 2, 60)).toEqual([2]);
  });
});

// What Tarn 1.0.1 stored for a Tasks widget, exactly.
const FROM_1_0_1 = [
  {id: 'k3j9x2ab', text: 'Send the invoice'},
  {id: 'p0q1r2s3', text: 'Call the dentist'},
];

describe('content from before lists (1.0.1)', () => {
  it('opens as it was: the same tasks, in order, in one list', () => {
    const state = normalizeTasks(FROM_1_0_1);
    expect(state.lists).toHaveLength(1);
    expect(openList(state).tasks).toEqual(FROM_1_0_1);
  });

  it('is stored back in the same shape until a list is named or added', () => {
    const state = normalizeTasks(FROM_1_0_1);
    expect(serializeTasks(state)).toEqual(FROM_1_0_1);
    const edited = setTasks(state, [{id: 'new', text: 'New'}, ...FROM_1_0_1]);
    expect(Array.isArray(serializeTasks(edited))).toBe(true);
    expect(dropTask(edited, 'new')).toEqual(state);
  });

  it('keeps its tasks when a second list is added', () => {
    const state = addList(normalizeTasks(FROM_1_0_1), 'h', 'Home');
    expect(state.lists[0]!.tasks).toEqual(FROM_1_0_1);
    expect(normalizeTasks(serializeTasks(state))).toEqual(state);
  });
});

describe('recoverTasks', () => {
  const lists = addList(normalizeTasks(FROM_1_0_1), 'h', 'Home');
  const stored = serializeTasks(
    setTasks(lists, [{id: 'home1', text: 'Water the plants'}]),
  );

  it('lets the unsaved copy win when both are one plain list', () => {
    const unsaved = [{id: 'x', text: 'Typed just now'}, ...FROM_1_0_1];
    expect(recoverTasks(FROM_1_0_1, unsaved)).toBe(unsaved);
    expect(recoverTasks(undefined, unsaved)).toBe(unsaved);
  });

  it('lets an unsaved copy with lists win', () => {
    const unsaved = serializeTasks(renameList(lists, 'h', 'Flat'));
    expect(recoverTasks(stored, unsaved)).toBe(unsaved);
  });

  it("never lets an old tab's plain list erase the lists made since", () => {
    // The old tab still shows the 1.0.1 list, with one task typed there.
    const unsaved = [{id: 'old1', text: 'Typed in the old tab'}, ...FROM_1_0_1];
    const kept = normalizeTasks(recoverTasks(stored, unsaved));
    expect(kept.lists.map(list => list.name)).toEqual(['', 'Home']);
    expect(kept.lists[0]!.tasks.map(task => task.id)).toEqual([
      'old1',
      'k3j9x2ab',
      'p0q1r2s3',
    ]);
    expect(kept.lists[1]!.tasks).toEqual([
      {id: 'home1', text: 'Water the plants'},
    ]);
    expect(kept.open).toBe('h');
  });

  it('keeps what is stored when the old tab has nothing new', () => {
    const kept = normalizeTasks(recoverTasks(stored, [FROM_1_0_1[0]]));
    expect(kept).toEqual(normalizeTasks(stored));
  });

  it('copes with a broken unsaved copy', () => {
    const kept = normalizeTasks(recoverTasks(stored, [null, 5, {id: 7}]));
    expect(kept).toEqual(normalizeTasks(stored));
  });
});
