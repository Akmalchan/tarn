/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {LitElement, css, html, nothing, type PropertyValues} from 'lit';
import {isComposing} from '../app/shortcuts';
import {LocaleController, t, type MessageKey} from '../i18n';
import {GLYPHS} from '../ui/glyphs';
import {searchWeb} from '../search/web';
import {surface} from '../ui/ink';
import {format, parseDuration} from '../widgets/focus-time';
import {KINDS} from '../widgets/kinds';
import {
  COMMAND_WIDGET,
  addNote,
  addTask,
  firstWidget,
  matchScenes,
  pageWidgets,
  readLine,
  showScene,
  startTimer,
  type CommandId,
  type CommandProblem,
} from './commands';

// The command line: a small prompt in the bottom-left corner that nothing
// on the page gives away (owner, 2026-11-25: not in the search box,
// "hidden, in some corner"). The / key opens it, as a slash starts a
// command in chat apps, and so does the ` key, as a game's console, and a
// mark that shows only once the pointer reaches the corner. What it can
// do: commands.ts. Docs: docs/commands.md.

interface Row {
  readonly label: string;
  readonly detail: string;
  /** What choosing it does, and what the line says after. */
  readonly run?: () => Promise<CommandProblem | null>;
  readonly done?: string;
  /** A command still being typed: choosing it completes the word. */
  readonly fill?: string;
  /** It can't run yet (nothing to add, no such widget): a hint. */
  readonly off?: boolean;
}

/** What each command does, in the user's language. */
const COMMAND_NOTE: Record<CommandId, MessageKey> = {
  task: 'command.task',
  note: 'command.note',
  timer: 'command.timer',
  wallpaper: 'command.wallpaper',
};

/** How long the line says what a command did. */
const NOTICE_MS = 2500;

/** The most wallpapers offered at once. */
const MAX_SCENES = 7;

/**
 * The rows for a line. While its word is being typed, the commands it
 * could be (choosing one completes it); once it is whole, what Enter will
 * do with the rest. A line that isn't a command searches the web, so
 * nothing typed here is a dead end.
 */
async function rowsFor(text: string): Promise<Row[]> {
  const line = readLine(text);
  const hint = (command: CommandId, off = false): Row => ({
    label: command,
    detail: t(COMMAND_NOTE[command]),
    fill: off ? undefined : `${command} `,
    off,
  });
  if (line.kind === 'words') return line.commands.map(id => hint(id));
  if (line.kind === 'text') {
    if (!line.text) return [];
    return [
      {
        label: line.text,
        detail: t('search.searchWeb'),
        run: () => searchWeb(line.text).then(() => null),
      },
    ];
  }
  const {id, rest} = line;
  if (id === 'wallpaper') {
    const scenes = matchScenes(rest).slice(0, MAX_SCENES);
    if (!scenes.length) return [hint(id, true)];
    return scenes.map(scene => ({
      label: scene.name,
      detail: t('command.wallpaper'),
      run: () => showScene(scene),
      done: scene.name,
    }));
  }
  // The others write to the first widget of their kind on the page.
  const kind = COMMAND_WIDGET[id]!;
  const widget = firstWidget(await pageWidgets(), kind);
  const name = widget?.name || t(KINDS[kind].nameKey);
  if (!widget) {
    return [{label: id, detail: t('command.noWidget', {name}), off: true}];
  }
  if (id === 'timer') {
    const ms = parseDuration(rest);
    if (ms === null) {
      return [{label: 'timer 25', detail: t('command.timerHint'), off: true}];
    }
    return [
      {
        label: format(ms),
        detail: t('command.timer'),
        run: () => startTimer(widget, ms),
        done: t('command.started'),
      },
    ];
  }
  if (!rest) return [hint(id, true)];
  return [
    {
      label: rest,
      detail: t('command.addTo', {name}),
      run: () =>
        id === 'task' ? addTask(widget, rest) : addNote(widget, rest),
      done: t('command.added', {name}),
    },
  ];
}

export class TarnCommand extends LitElement {
  static override properties = {
    open: {type: Boolean, reflect: true},
    line: {state: true},
    rows: {state: true},
    selected: {state: true},
    notice: {state: true},
  };

  static override styles = css`
    /* The host is an invisible zone around the corner, the settings
       gear's twin on the other side: the mark shows only once the pointer
       is in it. */
    :host {
      --mono: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
      position: fixed;
      bottom: 0;
      left: 0;
      padding: 28px 32px 14px 14px;
      font-family: var(--font-sans);
    }

    .mark {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      padding: 0;
      color: rgb(255 255 255 / 0.95);
      background: rgb(255 255 255 / 0.16);
      border: 0;
      border-radius: 50%;
      cursor: pointer;
      opacity: 0;
      transition:
        opacity 250ms ease,
        background-color 250ms ease;
    }

    :host(:hover) .mark,
    .mark:focus-visible {
      opacity: 1;
      backdrop-filter: blur(16px) saturate(1.5);
      -webkit-backdrop-filter: blur(16px) saturate(1.5);
    }

    .mark:hover {
      background: rgb(255 255 255 / 0.22);
    }

    .mark:focus-visible {
      outline: 2px solid var(--focus-ring);
      outline-offset: 2px;
    }

    /* Open, the prompt takes the corner. */
    :host([open]) .mark {
      visibility: hidden;
    }

    .mark svg {
      width: 18px;
      height: 18px;
      fill: currentColor;
      /* Keeps the mark readable on light backgrounds too. */
      filter: drop-shadow(0 0 1px rgb(0 0 0 / 0.18));
    }

    /* A solid surface, in Tarn's appearance like the other sheets. It
       grows upward, so what is typed stays where it is, and never past
       the window: a narrow one gets a narrower prompt, a short one a list
       that scrolls. */
    .prompt {
      ${surface}
      position: absolute;
      bottom: 14px;
      left: 14px;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      width: min(440px, 100vw - 28px);
      max-height: calc(100vh - 28px);
      overflow: hidden;
      color: var(--ink);
      background: var(--surface);
      border: 1px solid var(--tile-line);
      border-radius: 16px;
      box-shadow: var(--surface-shadow);
      animation: rise 160ms ease-out both;
    }

    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .prompt {
        animation: none;
      }
    }

    /* Row 0 is what Enter does, so it sits next to the typing. */
    ul {
      display: flex;
      flex-direction: column-reverse;
      min-height: 0;
      margin: 0;
      padding: 8px;
      overflow-y: auto;
      overscroll-behavior: contain;
      list-style: none;
      scrollbar-width: thin;
      border-bottom: 1px solid var(--tile-line);
    }

    li {
      display: flex;
      flex: none;
      gap: 16px;
      align-items: baseline;
      padding: 10px 12px;
      border-radius: 8px;
      cursor: pointer;
    }

    li[aria-selected='true'] {
      background: var(--chip);
    }

    /* A hint, not a choice. */
    li[aria-disabled='true'] {
      cursor: default;
      opacity: 0.55;
    }

    /* The word takes what its note leaves; either shortens with an
       ellipsis before the row grows (long tasks, long translations). */
    .word {
      flex: 1 1 0;
      min-width: 5ch;
      overflow: hidden;
      font: 500 15px/1.35 var(--mono);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .what {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      font-size: 13px;
      color: var(--ink-dim);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .entry {
      display: flex;
      flex: none;
      gap: 10px;
      align-items: center;
      height: 52px;
      padding: 0 20px;
    }

    .sign {
      font: 600 17px/1 var(--mono);
      color: var(--ink-faint);
    }

    input {
      flex: 1;
      min-width: 0;
      padding: 0;
      font: 15px/1.35 var(--mono);
      color: var(--ink);
      background: none;
      border: 0;
      outline: 0;
    }

    input::placeholder {
      color: var(--ink-faint);
    }
  `;

  declare open: boolean;
  declare line: string;
  declare rows: readonly Row[];
  declare selected: number;
  /** What a command just did, said in the line for a moment. */
  declare notice: string;

  private noticeTimer = 0;
  private lookup = 0;
  /** Where focus was before the line opened, to give it back. */
  private cameFrom: HTMLElement | null = null;

  constructor() {
    super();
    new LocaleController(this);
    this.open = false;
    this.line = '';
    this.rows = [];
    this.selected = 0;
    this.notice = '';
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.noticeTimer);
  }

  /** Opens the line, or closes it when it is already open. */
  toggle(): void {
    if (this.open) this.close();
    else void this.show();
  }

  private async show(): Promise<void> {
    // The field that had the cursor, however deep in the page it is.
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    this.cameFrom =
      active instanceof HTMLElement && active !== document.body ? active : null;
    this.open = true;
    void this.suggest();
    await this.updateComplete;
    this.renderRoot.querySelector('input')?.focus();
  }

  private close(giveBack = true): void {
    if (!this.open) return;
    this.open = false;
    this.line = '';
    this.rows = [];
    this.notice = '';
    this.lookup += 1;
    clearTimeout(this.noticeTimer);
    if (giveBack && this.cameFrom?.isConnected) this.cameFrom.focus();
    this.cameFrom = null;
  }

  override render() {
    return html`
      <button
        class="mark"
        aria-label=${t('command.title')}
        title=${t('command.title')}
        aria-expanded=${this.open}
        @click=${this.toggle}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS.prompt}</svg>
      </button>
      ${this.open ? this.renderPrompt() : nothing}
    `;
  }

  private renderPrompt() {
    const listed = this.rows.length > 0;
    return html`<div class="prompt" @focusout=${this.onLeave}>
      ${
        listed
          ? html`<ul id="rows" role="listbox" aria-label=${t('command.title')}>
              ${this.rows.map(
                (row, index) =>
                  html`<li
                    id="row-${index}"
                    role="option"
                    aria-selected=${index === this.selected}
                    aria-disabled=${row.off ? 'true' : nothing}
                    @pointerdown=${(event: PointerEvent) => {
                      // The typing keeps focus.
                      event.preventDefault();
                      this.choose(index);
                    }}
                    @pointermove=${() => (this.selected = index)}
                  >
                    <span class="word">${row.label}</span>
                    <span class="what">${row.detail}</span>
                  </li>`,
              )}
            </ul>`
          : nothing
      }
      <label class="entry">
        <span class="sign" aria-hidden="true">›</span>
        <input
          role="combobox"
          aria-label=${t('command.title')}
          aria-expanded=${listed}
          aria-controls="rows"
          aria-activedescendant=${listed ? `row-${this.selected}` : nothing}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder=${this.notice || t('command.hint')}
          .value=${this.line}
          @input=${this.onInput}
          @keydown=${this.onKey}
        />
      </label>
    </div>`;
  }

  override updated(changed: PropertyValues): void {
    // In a short window the list scrolls: the highlighted row stays seen.
    if (!changed.has('selected') && !changed.has('rows')) return;
    this.renderRoot
      .querySelector('li[aria-selected="true"]')
      ?.scrollIntoView({block: 'nearest'});
  }

  private onInput = (event: Event) => {
    this.line = (event.target as HTMLInputElement).value;
    this.notice = '';
    void this.suggest();
  };

  /** Makes the rows for the line as it is now. */
  private async suggest(): Promise<void> {
    const id = ++this.lookup;
    const rows = await rowsFor(this.line);
    // A newer line, or a close, came first.
    if (id !== this.lookup) return;
    this.rows = rows;
    this.selected = 0;
  }

  private onKey = (event: KeyboardEvent) => {
    if (isComposing(event)) return;
    const last = this.rows.length - 1;
    switch (event.key) {
      case 'Escape':
        this.close();
        break;
      // The rows climb from the typing, so Up is the next one.
      case 'ArrowUp':
        this.selected = Math.min(this.selected + 1, Math.max(last, 0));
        break;
      case 'ArrowDown':
        this.selected = Math.max(this.selected - 1, 0);
        break;
      case 'Enter':
        this.choose(this.selected);
        break;
      case 'Tab':
        // Completes the word, as a terminal does; otherwise Tab leaves.
        if (!this.rows[this.selected]?.fill) return;
        this.choose(this.selected);
        break;
      default:
        // The key that opened it closes it, while nothing is typed.
        if (event.code !== 'Backquote' || this.line) return;
        this.close();
    }
    event.preventDefault();
  };

  private choose(index: number): void {
    const row = this.rows[index];
    if (!row || row.off) return;
    if (row.fill) {
      this.line = row.fill;
      void this.suggest();
    } else if (row.run) void this.run(row);
  }

  /** Runs a row, empties the line and says what it did. */
  private async run(row: Row): Promise<void> {
    const id = ++this.lookup;
    const problem = await row.run!();
    if (id !== this.lookup) return;
    this.line = '';
    this.rows = [];
    this.notice = problem ? t('command.full') : (row.done ?? '');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.notice = '';
      if (this.open && !this.line) void this.suggest();
    }, NOTICE_MS);
  }

  /** Focus went elsewhere on the page: the line closes. */
  private onLeave = (event: FocusEvent) => {
    const next = event.relatedTarget;
    if (next instanceof Node && this.renderRoot.contains(next)) return;
    // Another window took focus: it is still here on the way back.
    if (!document.hasFocus()) return;
    this.close(false);
  };
}

customElements.define('tarn-command', TarnCommand);

declare global {
  interface HTMLElementTagNameMap {
    'tarn-command': TarnCommand;
  }
}
