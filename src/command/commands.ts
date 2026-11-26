/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {SCENES} from '../backdrop/scenes';
import type {Scene} from '../backdrop/scenes/types';
import type {WidgetEntry, WidgetKind} from '../settings/schema';
import {loadSettings, saveSettings} from '../settings/store';
import {loadWidgetData, saveWidgetData} from '../widgets/data';
import {normalizeFocus, recoverFocus} from '../widgets/focus-state';
import {
  MAX_TASKS,
  newId,
  normalizeTasks,
  openList,
  recoverTasks,
  serializeTasks,
  setTasks,
} from '../widgets/tasks-model';

// What the command line does (tarn-command.ts): `task buy milk` adds a
// task, `note …` adds a line to Notes, `timer 10` starts the Timer,
// `wallpaper dune` changes the wallpaper. Nothing leaves the computer; a
// line that isn't a command is a web search, as in the search box.
// The words are the same in every language, like a terminal's; what each
// does is described in the user's language (command.*).

export type CommandId = 'task' | 'note' | 'timer' | 'wallpaper';

/** Each command's words: its name first, then shorter ones. */
export const COMMANDS: ReadonlyArray<{
  readonly id: CommandId;
  readonly words: readonly string[];
}> = [
  {id: 'task', words: ['task', 't', 'todo']},
  {id: 'note', words: ['note', 'n']},
  {id: 'timer', words: ['timer', 'tm']},
  {id: 'wallpaper', words: ['wallpaper', 'w', 'wall']},
];

/** The widget a command writes to, if any. */
export const COMMAND_WIDGET: Readonly<Partial<Record<CommandId, WidgetKind>>> =
  {task: 'tasks', note: 'notes', timer: 'focus'};

export interface CommandLine {
  /** The first word, lower case; empty when nothing is typed yet. */
  readonly word: string;
  /** What follows it, trimmed; empty when nothing does. */
  readonly rest: string;
  /** A space was typed after the word: it is finished. */
  readonly closed: boolean;
}

/**
 * `t buy milk` as its word and the rest. A slash in front is fine
 * (`/t buy milk`): habit from chat apps.
 */
export function parseCommand(text: string): CommandLine {
  const match = /^\/?(\S*)(\s+(.*))?$/s.exec(text.trimStart())!;
  return {
    word: match[1]!.toLowerCase(),
    rest: (match[3] ?? '').trim(),
    closed: match[2] !== undefined,
  };
}

/** The command a finished word names, exactly. */
export function commandFor(word: string): CommandId | null {
  return COMMANDS.find(command => command.words.includes(word))?.id ?? null;
}

/** The commands to offer while the word is still being typed. */
export function matchCommands(word: string): CommandId[] {
  return COMMANDS.filter(command =>
    command.words.some(name => name.startsWith(word)),
  ).map(command => command.id);
}

/** What a line is, so far. */
export type Line =
  /** Its word is still being typed: the commands it could be. */
  | {readonly kind: 'words'; readonly commands: readonly CommandId[]}
  /** A whole command and what follows it. */
  | {readonly kind: 'command'; readonly id: CommandId; readonly rest: string}
  /** Not a command: something to look up, or nothing at all. */
  | {readonly kind: 'text'; readonly text: string};

/**
 * Reads a line. A word that could still become a command offers those; a
 * finished word that isn't one makes the whole line plain text, as does
 * anything no command starts with.
 */
export function readLine(text: string): Line {
  const line = parseCommand(text);
  const id = line.closed ? commandFor(line.word) : null;
  if (id) return {kind: 'command', id, rest: line.rest};
  const commands = line.closed ? [] : matchCommands(line.word);
  return commands.length
    ? {kind: 'words', commands}
    : {kind: 'text', text: text.trim()};
}

/** Wallpapers whose name starts with `text`, then those that contain it. */
export function matchScenes(
  text: string,
  scenes: readonly Scene[] = SCENES,
): Scene[] {
  const want = text.toLowerCase();
  const starts = scenes.filter(scene =>
    scene.name.toLowerCase().startsWith(want),
  );
  const holds = scenes.filter(
    scene => !starts.includes(scene) && scene.name.toLowerCase().includes(want),
  );
  return [...starts, ...holds];
}

/** The first widget of a kind on the page: the one a command writes to. */
export function firstWidget(
  widgets: readonly WidgetEntry[],
  kind: WidgetKind,
): WidgetEntry | undefined {
  return widgets.find(widget => widget.kind === kind);
}

/** The page's widgets, as stored. */
export async function pageWidgets(): Promise<readonly WidgetEntry[]> {
  return (await loadSettings()).widgets;
}

/** Why a command did nothing. */
export type CommandProblem = 'full';

/** Adds a task at the top of the open list. */
export async function addTask(
  widget: WidgetEntry,
  text: string,
): Promise<CommandProblem | null> {
  const state = await loadWidgetData(widget.id, normalizeTasks, recoverTasks);
  const tasks = openList(state).tasks;
  if (tasks.length >= MAX_TASKS) return 'full';
  const next = setTasks(state, [
    {id: newId(), text: text.slice(0, 200)},
    ...tasks,
  ]);
  await saveWidgetData(widget.id, serializeTasks(next));
  return null;
}

const NOTE_LENGTH = 20_000;

/** Adds a line at the end of the note. */
export async function addNote(
  widget: WidgetEntry,
  text: string,
): Promise<CommandProblem | null> {
  const note = await loadWidgetData(widget.id, raw =>
    typeof raw === 'string' ? raw : '',
  );
  const next = note.trimEnd() ? `${note.trimEnd()}\n${text}` : text;
  if (next.length > NOTE_LENGTH) return 'full';
  await saveWidgetData(widget.id, next);
  return null;
}

/** Starts the Timer at `ms`. A day being counted gives way to it. */
export async function startTimer(
  widget: WidgetEntry,
  ms: number,
): Promise<null> {
  await loadWidgetData(widget.id, normalizeFocus, recoverFocus);
  await saveWidgetData(widget.id, {
    duration: ms,
    endsAt: Date.now() + ms,
    remaining: ms,
    day: null,
  });
  return null;
}

/** Shows another wallpaper. */
export async function showScene(scene: Scene): Promise<null> {
  await saveSettings({scene: scene.id});
  return null;
}
