/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {mergeTasks} from './merge';

// What the Tasks widget stores, and every change to it (pure). One list is
// stored as a plain array of tasks, the shape from before lists, so a
// Tarn from then still reads it; more lists, or a named one, are stored
// as {lists, open}.

export interface Task {
  readonly id: string;
  readonly text: string;
}

export interface TaskList {
  readonly id: string;
  /** The user's name for it; empty shows the widget's own name. */
  readonly name: string;
  readonly tasks: readonly Task[];
}

export interface Tasks {
  /** Never empty. */
  readonly lists: readonly TaskList[];
  /** The id of the list on show. */
  readonly open: string;
}

export const MAX_TASKS = 50;
export const MAX_LENGTH = 200;
export const MAX_LISTS = 8;
export const MAX_NAME = 24;
/** The list a plain array of tasks belongs to. */
const MAIN = 'main';

export const newId = () => Math.random().toString(36).slice(2, 10);

function normalizeItems(raw: unknown): Task[] {
  if (!Array.isArray(raw)) return [];
  const tasks: Task[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const {id: storedId, text} = item as Record<string, unknown>;
    if (typeof storedId !== 'string' || typeof text !== 'string') continue;
    // Cut first: two long ids that start alike must not end up the same.
    const id = storedId.slice(0, 20);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    tasks.push({id, text: text.slice(0, MAX_LENGTH)});
    if (tasks.length === MAX_TASKS) break;
  }
  return tasks;
}

export const cleanName = (name: string) =>
  name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

/** Anything stored becomes valid lists: at least one, one of them open. */
export function normalizeTasks(raw: unknown): Tasks {
  const lists: TaskList[] = [];
  let open: unknown;
  if (Array.isArray(raw)) {
    lists.push({id: MAIN, name: '', tasks: normalizeItems(raw)});
  } else if (typeof raw === 'object' && raw !== null) {
    const stored = raw as Record<string, unknown>;
    open = stored.open;
    const seen = new Set<string>();
    for (const item of Array.isArray(stored.lists) ? stored.lists : []) {
      if (typeof item !== 'object' || item === null) continue;
      const {id: storedId, name, tasks} = item as Record<string, unknown>;
      if (typeof storedId !== 'string') continue;
      const id = storedId.slice(0, 20);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      lists.push({
        id,
        name: typeof name === 'string' ? cleanName(name) : '',
        tasks: normalizeItems(tasks),
      });
      if (lists.length === MAX_LISTS) break;
    }
  }
  if (!lists.length) lists.push({id: MAIN, name: '', tasks: []});
  return {
    lists,
    open: lists.some(list => list.id === open)
      ? (open as string)
      : lists[0]!.id,
  };
}

/** The value to store: a plain array while there is one unnamed list. */
export function serializeTasks(state: Tasks): unknown {
  const [first, ...rest] = state.lists;
  return !rest.length && first!.name === '' ? first!.tasks : state;
}

export const openList = (state: Tasks): TaskList =>
  state.lists.find(list => list.id === state.open) ?? state.lists[0]!;

/** The open list's tasks replaced. */
export function setTasks(state: Tasks, tasks: readonly Task[]): Tasks {
  const {id} = openList(state);
  return {
    ...state,
    lists: state.lists.map(list => (list.id === id ? {...list, tasks} : list)),
  };
}

/** The task gone, whichever list it is in. */
export function dropTask(state: Tasks, taskId: string): Tasks {
  return {
    ...state,
    lists: state.lists.map(list =>
      list.tasks.some(task => task.id === taskId)
        ? {...list, tasks: list.tasks.filter(task => task.id !== taskId)}
        : list,
    ),
  };
}

export function showList(state: Tasks, id: string): Tasks {
  return state.lists.some(list => list.id === id)
    ? {...state, open: id}
    : state;
}

/** A new empty list at the end, on show. Unchanged when full or unnamed. */
export function addList(state: Tasks, id: string, name: string): Tasks {
  const clean = cleanName(name);
  if (!clean || state.lists.length >= MAX_LISTS) return state;
  if (state.lists.some(list => list.id === id)) return state;
  return {lists: [...state.lists, {id, name: clean, tasks: []}], open: id};
}

/** An empty name keeps the old one. */
export function renameList(state: Tasks, id: string, name: string): Tasks {
  const clean = cleanName(name);
  if (!clean) return state;
  return {
    ...state,
    lists: state.lists.map(list =>
      list.id === id ? {...list, name: clean} : list,
    ),
  };
}

/** The list and its tasks gone; the one before it shows. Never the last. */
export function removeList(state: Tasks, id: string): Tasks {
  const index = state.lists.findIndex(list => list.id === id);
  if (index < 0 || state.lists.length === 1) return state;
  const lists = state.lists.filter(list => list.id !== id);
  return {
    lists,
    open: state.open === id ? lists[Math.max(index - 1, 0)]!.id : state.open,
  };
}

/**
 * Two edits of the same lists, both made from `base`: lists and tasks
 * added on either side stay, a list removed on one side stays removed,
 * each list's tasks merge (`mergeTasks`), and a rename or a switch made
 * here wins.
 */
export function mergeLists(base: Tasks, ours: Tasks, theirs: Tasks): Tasks {
  const was = new Map(base.lists.map(list => [list.id, list]));
  const mine = new Map(ours.lists.map(list => [list.id, list]));
  const lists: TaskList[] = [];
  for (const list of theirs.lists) {
    const old = was.get(list.id);
    const own = mine.get(list.id);
    if (!old) lists.push(own ?? list);
    else if (own) {
      lists.push({
        id: list.id,
        name: own.name !== old.name ? own.name : list.name,
        tasks: mergeTasks(old.tasks, own.tasks, list.tasks),
      });
    }
  }
  const theirIds = new Set(theirs.lists.map(list => list.id));
  for (const list of ours.lists) {
    if (!theirIds.has(list.id) && !was.has(list.id)) lists.push(list);
  }
  const kept = lists.slice(0, MAX_LISTS);
  if (!kept.length) kept.push({id: MAIN, name: '', tasks: []});
  const wanted = ours.open !== base.open ? ours.open : theirs.open;
  return {
    lists: kept,
    open: kept.some(list => list.id === wanted) ? wanted : kept[0]!.id,
  };
}

/**
 * A save that never reached storage, against what is stored (data.ts,
 * `loadWidgetData`). The unsaved copy is the newer one and wins, with one
 * exception: a tab left open from before lists (an older Tarn still
 * running in it) knows only the one plain list, and its copy must not
 * erase lists made since. Its tasks that aren't in any list yet join the
 * first one, at the top; nothing stored is dropped (a task checked off in
 * that old tab comes back, which is the safe side).
 */
export function recoverTasks(stored: unknown, unsaved: unknown): unknown {
  if (!Array.isArray(unsaved) || stored === undefined) return unsaved;
  const state = normalizeTasks(stored);
  // One plain list is stored too: nothing the old shape can't hold.
  if (Array.isArray(serializeTasks(state))) return unsaved;
  const known = new Set(
    state.lists.flatMap(list => list.tasks.map(task => task.id)),
  );
  const fresh = normalizeItems(unsaved).filter(task => !known.has(task.id));
  const [first, ...rest] = state.lists;
  const tasks = [...fresh, ...first!.tasks].slice(0, MAX_TASKS);
  return serializeTasks({...state, lists: [{...first!, tasks}, ...rest]});
}

/**
 * Which tabs show when the row can't hold them all: from the first, as
 * many as fit, and always the open one. `widths` are the tabs' widths in
 * order, `room` the row's. Returns their indexes, in order.
 */
export function fitTabs(
  widths: readonly number[],
  open: number,
  room: number,
): number[] {
  const all = widths.map((_, index) => index);
  if (widths.reduce((sum, width) => sum + width, 0) <= room) return all;
  let left = room - (widths[open] ?? 0);
  const shown = new Set([open]);
  for (const index of all) {
    if (index === open) continue;
    if (widths[index]! > left) break;
    left -= widths[index]!;
    shown.add(index);
  }
  return all.filter(index => shown.has(index));
}
