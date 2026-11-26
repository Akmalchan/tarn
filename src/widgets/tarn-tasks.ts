/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {LitElement, css, html, nothing, svg} from 'lit';
import {repeat} from 'lit/directives/repeat.js';
import {
  debounce,
  loadWidgetData,
  peekWidgetData,
  saveWidgetData,
  watchWidgetData,
} from './data';
import {menuKey, menuStyles, opening, placeMenu} from './menu';
import {widgetStyles} from './styles';
import {
  MAX_LENGTH,
  MAX_LISTS,
  MAX_NAME,
  MAX_TASKS,
  addList,
  cleanName,
  dropTask,
  fitTabs,
  mergeLists,
  newId,
  normalizeTasks,
  openList,
  recoverTasks,
  removeList,
  renameList,
  serializeTasks,
  setTasks,
  showList,
  type Task,
  type TaskList,
  type Tasks,
} from './tasks-model';
import {LocaleController, t} from '../i18n';
import {isComposing} from '../app/shortcuts';
import {GLYPHS} from '../ui/glyphs';

/** A checked task stays this long (click again to undo), then leaves. */
const DONE_MS = 1400;
/** Room for "+3" beside the tabs, when some lists don't fit (CSS pixels). */
const COUNT_WIDTH = 28;
/** `naming` while the name being typed is a new list's. */
const NEW = '+new';

const PLUS = svg`<path d="M10 4.5v11M4.5 10h11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`;

const CHECK = svg`<path d="M5 10.4l3.1 3.1L15 6.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

/**
 * Short to-do lists. Type in the top row to add (newest first); the round
 * button on the right checks a task off, and it leaves a moment later.
 * The ⋯ beside the title adds, renames and deletes lists; with more than
 * one, their names are tabs. Saved as you type, kept in sync across open
 * tabs.
 */
export class TarnTasks extends LitElement {
  static override properties = {
    widgetId: {attribute: false},
    heading: {attribute: false},
    state: {state: true},
    done: {state: true},
    fading: {state: true},
    adding: {state: true},
    naming: {state: true},
    menuOpen: {state: true},
    sure: {state: true},
  };

  static override styles = [
    widgetStyles,
    menuStyles,
    css`
      ul {
        flex: 1;
        min-height: 0;
        margin: 0;
        padding: 0;
        list-style: none;
        overflow-y: auto;
        scrollbar-width: none;
        /* Tasks that run past the tile fade out instead of being cut. */
        mask-image: linear-gradient(
          to bottom,
          #000 calc(100% - 14px),
          transparent
        );
      }

      li {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 28px;
        transition: opacity 300ms ease;
      }

      input {
        flex: 1;
        min-width: 0;
        padding: 0;
        margin: 0;
        font: inherit;
        font-size: 15px;
        line-height: 1.4;
        color: var(--ink);
        text-shadow: inherit;
        background: transparent;
        border: 0;
        outline: none;
        text-overflow: ellipsis;
        transition: color 200ms ease;
      }

      input::placeholder {
        color: var(--ink-faint);
      }

      /* Typing is plain text editing: the caret is enough, no ring. */
      input:focus-visible {
        outline: none;
      }

      .check {
        display: grid;
        flex: none;
        place-items: center;
        width: 20px;
        height: 20px;
        padding: 0;
        color: transparent;
        background: transparent;
        border: 1.5px solid var(--ink-faint);
        border-radius: 50%;
        cursor: pointer;
        transition:
          color 150ms ease,
          background-color 150ms ease,
          border-color 150ms ease,
          transform 150ms ease;
      }

      .check svg {
        width: 14px;
        height: 14px;
      }

      .check:hover {
        color: var(--ink-dim);
        border-color: var(--ink-dim);
      }

      .check:active {
        transform: scale(0.9);
      }

      li.done .check {
        color: var(--ink);
        background: var(--chip-strong);
        border-color: transparent;
      }

      li.done input {
        color: var(--ink-dim);
        text-decoration: line-through;
      }

      li.leaving {
        opacity: 0;
      }

      /* A paper folder (owner, 2026-11-24): the lists' names are tabs
         along the top, and the open one is joined to the sheet that holds
         its tasks. */
      :host {
        --sheet: var(--tile-fill-solid, rgb(255 255 255 / 0.1));
        gap: 0;
        padding: 10px;
      }

      .head {
        display: flex;
        align-items: flex-end;
      }

      /* Only whole tabs show. Those that don't fit wait in the ⋯ menu,
         which lists every list (fit(), fitTabs). The space above keeps a
         focus ring from being cut off. */
      .lists {
        position: relative;
        display: flex;
        flex: 1;
        align-items: flex-end;
        min-width: 0;
        margin-top: -4px;
        padding-top: 4px;
        overflow: hidden;
      }

      /* Out of the row but still measured, to know when it fits again. */
      .tab.off {
        position: absolute;
        visibility: hidden;
        pointer-events: none;
      }

      /* How many lists are waiting in the menu: "+3". */
      .count {
        flex: none;
        width: ${COUNT_WIDTH}px;
        padding: 0 4px 9px 2px;
        font-size: 11px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        text-align: end;
        color: var(--ink-faint);
        user-select: none;
      }

      .count:empty {
        display: none;
      }

      .tab {
        position: relative;
        display: flex;
        flex: none;
        /* Room for the curve beside the open one. */
        max-width: calc(100% - 10px);
        margin: 0;
        padding: 7px 10px 8px;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.2;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        white-space: nowrap;
        color: var(--ink-faint);
        text-shadow: inherit;
        background: transparent;
        border: 0;
        border-radius: 11px 11px 0 0;
        user-select: none;
        transition: color 150ms ease;
      }

      button.tab {
        cursor: pointer;
      }

      button.tab:hover {
        color: var(--ink-dim);
      }

      .tab.open {
        color: var(--ink);
        background: var(--sheet);
        cursor: default;
      }

      /* A lone list: the widget's title, as quiet as any other. */
      h3.tab.open {
        color: var(--ink-dim);
      }

      /* The curve where the open tab meets the sheet. Drawn as a shadow,
         so the see-through fill never doubles up. */
      .tab.open::after {
        content: '';
        position: absolute;
        right: -10px;
        bottom: 0;
        width: 10px;
        height: 10px;
        border-bottom-left-radius: 10px;
        box-shadow: -5px 5px 0 5px var(--sheet);
        clip-path: inset(0);
      }

      /* A name longer than the row is cut with an ellipsis. */
      .tab span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* The ring would be cut by the row's edges: draw it inside. */
      .tab:focus-visible {
        outline-offset: -3px;
      }

      /* A list's name being typed, where its tab is. */
      input.name {
        flex: none;
        field-sizing: content;
        min-width: 9ch;
        max-width: 100%;
        margin: 0 2px 4px;
        padding: 4px 8px;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.2;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        background: var(--chip);
        border-radius: 7px;
      }

      input.name::placeholder {
        text-transform: none;
        font-weight: 500;
        letter-spacing: 0;
      }

      /* Lists (⋯) and a new task (+), together at the end of the row. */
      .tools {
        display: flex;
        flex: none;
        gap: 2px;
        margin: 0 2px 5px 0;
      }

      .plus {
        display: grid;
        flex: none;
        place-items: center;
        width: 22px;
        height: 22px;
        padding: 0;
        color: var(--ink-dim);
        background: transparent;
        border: 0;
        border-radius: 50%;
        cursor: pointer;
        transition:
          color 150ms ease,
          background-color 150ms ease;
      }

      .plus:hover {
        color: var(--ink);
        background: var(--chip-hover);
      }

      .plus svg {
        width: 14px;
        height: 14px;
      }

      /* The sheet: square where the first tab joins it. */
      .sheet {
        display: flex;
        flex: 1;
        flex-direction: column;
        min-height: 0;
        padding: 6px 10px 4px 12px;
        background: var(--sheet);
        border-radius: 14px;
      }

      .sheet.first {
        border-top-left-radius: 0;
      }

      @media (prefers-reduced-motion: reduce) {
        li,
        .check,
        .tab,
        .plus {
          transition: none;
        }
      }
    `,
  ];

  declare widgetId: string;
  /** The widget's name: the user's, or the default. */
  declare heading: string;
  declare state: Tasks;
  /** Checked tasks waiting to leave, by id. */
  declare done: ReadonlySet<string>;
  /** Checked tasks fading out right now. */
  declare fading: ReadonlySet<string>;
  /** The add row is open (it also shows whenever the list is empty). */
  declare adding: boolean;
  /** The list whose name is being typed (NEW for one not made yet). */
  declare naming: string | null;
  declare menuOpen: boolean;
  /** "Delete list" was pressed once on a list that still has tasks. */
  declare sure: boolean;
  private leaving = new Map<string, number>();
  /** The lists as last loaded or saved here: what edits started from. */
  private base: Tasks = normalizeTasks(null);
  private unwatch: () => void = () => {};
  /** What the tabs were last measured for (`updated`). */
  private fitted = '';
  /** The tile changed size: other tabs fit now. */
  private resized = new ResizeObserver(() => this.fit());
  private save = debounce((state: Tasks) => {
    this.base = state;
    void saveWidgetData(this.widgetId, serializeTasks(state));
  }, 400);

  constructor() {
    super();
    // Re-renders in a newly chosen language.
    new LocaleController(this);
    this.widgetId = '';
    this.heading = t('widget.tasks');
    this.state = this.base;
    this.done = new Set();
    this.fading = new Set();
    this.adding = false;
    this.naming = null;
    this.menuOpen = false;
    this.sure = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.state = this.base = peekWidgetData(this.widgetId, normalizeTasks);
    void loadWidgetData(this.widgetId, normalizeTasks, recoverTasks).then(
      this.adopt,
    );
    this.unwatch = watchWidgetData(this.widgetId, normalizeTasks, this.adopt);
    window.addEventListener('pagehide', this.save.flush);
  }

  protected override firstUpdated(): void {
    this.resized.observe(this);
    // Names are measured in the page's font, which can arrive later.
    void document.fonts?.ready.then(this.fit);
  }

  /**
   * After a draw that changed the tabs: their names, which is open, or a
   * name being typed. Typing a task draws too, and measures nothing.
   */
  protected override updated(): void {
    const {lists, open} = this.state;
    const names = lists.map(list => list.name).join('\n');
    const tabs = `${this.heading}\n${this.naming}\n${open}\n${names}`;
    if (tabs === this.fitted) return;
    this.fitted = tabs;
    this.fit();
  }

  /**
   * Shows the tabs that fit and counts the rest. Straight on the
   * elements, so measuring never draws the widget a second time.
   */
  private fit = () => {
    const row = this.renderRoot.querySelector<HTMLElement>('.lists');
    const count = this.renderRoot.querySelector<HTMLElement>('.count');
    if (!row || !count) return;
    const tabs = [...row.querySelectorAll<HTMLElement>('.tab')];
    const widths = tabs.map(tab => tab.offsetWidth);
    const open = Math.max(
      tabs.findIndex(tab => tab.classList.contains('open')),
      0,
    );
    // The row and the count share this; the open tab's curve reaches a
    // little past it. The count takes its room only when it's needed.
    const room = row.clientWidth + count.offsetWidth - 10;
    let fits = fitTabs(widths, open, room);
    if (fits.length < tabs.length) {
      fits = fitTabs(widths, open, room - COUNT_WIDTH);
    }
    const shown = new Set(fits);
    tabs.forEach((tab, index) =>
      tab.classList.toggle('off', !shown.has(index)),
    );
    const waiting = tabs.length - shown.size;
    count.textContent = waiting ? `+${waiting}` : '';
  };

  /**
   * Another tab's lists (or what's stored). With no edit here since the
   * last save they simply show, focus or not; an edit not yet saved is
   * merged with them, so neither side's tasks are lost.
   */
  private adopt = (stored: Tasks) => {
    const next = mergeLists(this.base, this.state, stored);
    this.base = stored;
    if (JSON.stringify(next) !== JSON.stringify(stored)) this.save(next);
    this.state = next;
  };

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const timer of this.leaving.values()) clearTimeout(timer);
    this.leaving.clear();
    this.save.flush();
    this.unwatch();
    window.removeEventListener('pagehide', this.save.flush);
    window.removeEventListener('scroll', this.closeMenu, true);
    window.removeEventListener('resize', this.closeMenu);
    this.resized.disconnect();
  }

  private get tasks(): readonly Task[] {
    return openList(this.state).tasks;
  }

  /** A list's name on screen: unnamed, it is the widget's own. */
  private label(list: TaskList): string {
    return list.name || this.heading;
  }

  override render() {
    const list = openList(this.state);
    const {lists} = this.state;
    const many = lists.length > 1;
    const full = this.tasks.length >= MAX_TASKS;
    const showAdd = !full && (this.adding || !this.tasks.length);
    const naming = lists.find(item => item.id === this.naming);
    return html`
      <div class="head">
        <div class="lists" role=${many ? 'tablist' : nothing}>
          ${
            // A name being typed has the row to itself.
            this.naming !== null
              ? this.nameField(naming ? this.label(naming) : '')
              : lists.map(item =>
                  many
                    ? html`<button
                        class="tab ${item.id === list.id ? 'open' : ''}"
                        role="tab"
                        aria-selected=${item.id === list.id}
                        @click=${() => this.show(item.id)}
                      >
                        <span>${this.label(item)}</span>
                      </button>`
                    : html`<h3 class="tab open">
                        <span>${this.label(item)}</span>
                      </h3>`,
                )
          }
        </div>
        <span class="count" aria-hidden="true"></span>
        <div class="tools">
          <button
            class="more"
            popovertarget="lists"
            aria-label=${t('tasks.lists')}
            title=${t('tasks.lists')}
            aria-haspopup="menu"
            aria-expanded=${this.menuOpen}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS.more}</svg>
          </button>
          ${
            full
              ? nothing
              : html`<button
                  class="plus"
                  aria-label=${t('tasks.add')}
                  title=${t('tasks.add')}
                  @click=${this.startAdding}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">${PLUS}</svg>
                </button>`
          }
        </div>
      </div>
      <div
        class="sheet ${lists[0]!.id === list.id && this.naming === null ? 'first' : ''}"
      >
        <ul aria-label=${this.label(list)}>
          ${
            !showAdd
              ? ''
              : html`<li class="add">
                  <input
                    class="new"
                    aria-label=${t('tasks.new')}
                    placeholder=${t('tasks.add')}
                    maxlength=${MAX_LENGTH}
                    spellcheck="false"
                    @keydown=${this.onNewKey}
                    @blur=${this.onNewBlur}
                  />
                </li>`
          }
          ${repeat(
            this.tasks,
            task => task.id,
            task => {
              const done = this.done.has(task.id);
              const fading = this.fading.has(task.id);
              return html`
                <li
                  class="${done ? 'done' : ''} ${fading ? 'leaving' : ''}"
                  data-id=${task.id}
                >
                  <input
                    aria-label=${t('tasks.task')}
                    maxlength=${MAX_LENGTH}
                    spellcheck="false"
                    .value=${task.text}
                    @input=${(e: Event) => this.edit(task.id, e)}
                    @keydown=${(e: KeyboardEvent) => this.onTaskKey(task.id, e)}
                    @blur=${this.save.flush}
                  />
                  <button
                    class="check"
                    aria-label=${done ? t('tasks.notDone') : t('tasks.done')}
                    aria-pressed=${done}
                    @click=${() => this.toggle(task.id)}
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">${CHECK}</svg>
                  </button>
                </li>
              `;
            },
          )}
        </ul>
      </div>
      <div
        id="lists"
        class="menu"
        popover="auto"
        role="menu"
        aria-label=${t('tasks.lists')}
        @beforetoggle=${this.onMenuToggle}
        @keydown=${menuKey}
      >
        ${
          // Every list, so one that doesn't fit in the row is a click away.
          many
            ? html`${lists.map(
                  item =>
                    html`<button
                      role="menuitemradio"
                      aria-checked=${item.id === list.id}
                      @click=${() => this.pick(item.id)}
                    >
                      <span>${this.label(item)}</span>
                      ${
                        item.id === list.id
                          ? html`<svg viewBox="0 0 24 24" aria-hidden="true">
                              ${GLYPHS.check}
                            </svg>`
                          : nothing
                      }
                    </button>`,
                )}
                <hr />`
            : nothing
        }
        ${
          lists.length < MAX_LISTS
            ? html`<button role="menuitem" @click=${this.startNewList}>
                ${t('tasks.newList')}
              </button>`
            : nothing
        }
        <button role="menuitem" @click=${this.startRename}>
          ${t('tasks.renameList')}
        </button>
        ${
          many
            ? html`<hr />
                <button
                  role="menuitem"
                  class="danger"
                  @click=${this.deleteList}
                >
                  ${this.sure ? t('tasks.deleteSure') : t('tasks.deleteList')}
                </button>`
            : nothing
        }
      </div>
    `;
  }

  /** A list's name as a field, where its tab is. */
  private nameField(value: string) {
    return html`<input
      class="name"
      aria-label=${t('tasks.listName')}
      placeholder=${t('tasks.listName')}
      maxlength=${MAX_NAME}
      size="8"
      spellcheck="false"
      .value=${value}
      @keydown=${this.onNameKey}
      @blur=${this.onNameBlur}
    />`;
  }

  private commitState(state: Tasks): void {
    this.state = state;
    this.save(state);
  }

  private commit(tasks: readonly Task[]): void {
    this.commitState(setTasks(this.state, tasks));
  }

  // ---- Lists ---------------------------------------------------------------

  private get menu(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.menu');
  }

  private closeMenu = () => {
    const menu = this.menu;
    if (menu?.matches(':popover-open')) menu.hidePopover();
  };

  /** Opening: under the ⋯; it closes when the page scrolls. */
  private onMenuToggle = (event: Event) => {
    const open = opening(event);
    this.menuOpen = open;
    this.sure = false;
    window.removeEventListener('scroll', this.closeMenu, true);
    window.removeEventListener('resize', this.closeMenu);
    if (!open) return;
    window.addEventListener('scroll', this.closeMenu, true);
    window.addEventListener('resize', this.closeMenu);
    const more = this.renderRoot.querySelector('.more');
    if (more) placeMenu(event.currentTarget as HTMLElement, more);
  };

  private show(id: string): void {
    if (id === this.state.open) return;
    this.adding = false;
    this.commitState(showList(this.state, id));
  }

  /** From the menu. */
  private pick(id: string): void {
    this.closeMenu();
    this.show(id);
  }

  private startNewList = () => this.startNaming(NEW);

  private startRename = () => this.startNaming(this.state.open);

  private async startNaming(id: string): Promise<void> {
    this.closeMenu();
    this.naming = id;
    await this.updateComplete;
    const input = this.renderRoot.querySelector<HTMLInputElement>('input.name');
    input?.focus();
    input?.select();
  }

  /** Enter keeps the name; Escape leaves things as they were. */
  private onNameKey = (event: KeyboardEvent) => {
    if (isComposing(event)) return;
    const input = event.target as HTMLInputElement;
    if (event.key === 'Escape') input.value = '';
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      input.blur();
    }
  };

  /** Leaving the field keeps what was typed; empty changes nothing. */
  private onNameBlur = (event: Event) => {
    const name = cleanName((event.target as HTMLInputElement).value);
    const id = this.naming;
    this.naming = null;
    if (!name || id === null) return;
    if (id === NEW) {
      const made = newId();
      this.adding = false;
      this.commitState(addList(this.state, made, name));
      this.save.flush();
      // An empty list shows its add row: ready for the first task.
      if (this.state.open === made) void this.focusRow(null);
      return;
    }
    const list = this.state.lists.find(item => item.id === id);
    // The name it already shows (the widget's own, if unnamed) is no change.
    if (!list || name === this.label(list)) return;
    this.commitState(renameList(this.state, id, name));
    this.save.flush();
  };

  /**
   * Deletes the open list. One that still has tasks asks once more, in
   * place: the item's words change and the menu stays open.
   */
  private deleteList = () => {
    if (this.tasks.length && !this.sure) {
      this.sure = true;
      return;
    }
    this.closeMenu();
    this.adding = false;
    this.commitState(removeList(this.state, this.state.open));
    this.save.flush();
  };

  // ---- Tasks ---------------------------------------------------------------

  private edit(id: string, event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.commit(this.tasks.map(t => (t.id === id ? {...t, text} : t)));
  }

  /** Enter jumps to the new-task row; Backspace on an empty task removes it. */
  private onTaskKey(id: string, event: KeyboardEvent): void {
    if (isComposing(event)) return;
    const input = event.target as HTMLInputElement;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.focusRow(null);
    } else if (event.key === 'Backspace' && input.value === '') {
      event.preventDefault();
      const index = this.tasks.findIndex(t => t.id === id);
      this.removeTask(id);
      this.save.flush();
      this.focusRow(this.tasks[index - 1]?.id ?? null);
    }
  }

  /** Opens the add row at the top of the list and puts the cursor in it. */
  private startAdding = () => {
    this.adding = true;
    void this.focusRow(null);
  };

  /** Enter adds and stays for the next one; Escape closes the row. */
  private onNewKey = (event: KeyboardEvent) => {
    if (isComposing(event)) return;
    const input = event.target as HTMLInputElement;
    if (event.key === 'Escape') {
      input.value = '';
      input.blur();
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    this.addFrom(input);
  };

  /** Leaving the row adds what was typed; an empty row closes. */
  private onNewBlur = (event: Event) => {
    const input = event.target as HTMLInputElement;
    this.addFrom(input);
    this.save.flush();
    this.adding = false;
  };

  private addFrom(input: HTMLInputElement): void {
    const text = input.value.trim();
    if (!text || this.tasks.length >= MAX_TASKS) return;
    input.value = '';
    // Newest first, right under the row that adds them, so it stays in view.
    this.commit([{id: newId(), text}, ...this.tasks]);
  }

  private async focusRow(id: string | null): Promise<void> {
    if (id === null) this.adding = true;
    await this.updateComplete;
    const selector = id ? `li[data-id="${id}"] input` : 'input.new';
    const input = this.renderRoot.querySelector<HTMLInputElement>(selector);
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }

  /** Checks a task off, or back on while it's still here. */
  private toggle(id: string): void {
    const done = new Set(this.done);
    const timer = this.leaving.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.leaving.delete(id);
      done.delete(id);
      this.done = done;
      return;
    }
    done.add(id);
    this.done = done;
    this.leaving.set(
      id,
      window.setTimeout(() => void this.leave(id), DONE_MS),
    );
  }

  /** Fades the row out, then drops the task. */
  private async leave(id: string): Promise<void> {
    this.fading = new Set(this.fading).add(id);
    await new Promise(r => setTimeout(r, 300));
    this.leaving.delete(id);
    const fading = new Set(this.fading);
    fading.delete(id);
    this.fading = fading;
    this.removeTask(id);
    this.save.flush();
  }

  /** Wherever it is: its list may no longer be the one on show. */
  private removeTask(id: string): void {
    const done = new Set(this.done);
    done.delete(id);
    this.done = done;
    this.commitState(dropTask(this.state, id));
  }
}

customElements.define('tarn-tasks', TarnTasks);

declare global {
  interface HTMLElementTagNameMap {
    'tarn-tasks': TarnTasks;
  }
}
