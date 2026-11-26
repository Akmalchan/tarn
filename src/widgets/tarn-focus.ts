/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {LitElement, css, html, nothing, svg, type PropertyValues} from 'lit';
import {live} from 'lit/directives/live.js';
import {
  loadWidgetData,
  peekWidgetData,
  saveWidgetData,
  watchWidgetData,
} from './data';
import {
  MAX_DAY_NAME,
  idle,
  normalizeFocus,
  recoverFocus,
  type FocusDay,
  type FocusState,
} from './focus-state';
import {menuKey, menuStyles, placeMenu} from './menu';
import {sheetStyles, widgetStyles} from './styles';
import {LocaleController, locale, t} from '../i18n';
import {
  PRESETS,
  cleanDuration,
  dayCount,
  dayLeft,
  dayStart,
  format,
  nextHourMs,
  nextTickMs,
  parseDay,
  parseDuration,
} from './focus-time';
import {isComposing} from '../app/shortcuts';
import {GLYPHS} from '../ui/glyphs';

/** The ring's radius and length, in its 108-unit box. */
const RADIUS = 51;
const ROUND = 2 * Math.PI * RADIUS;

/**
 * The timer draws every second, and building an Intl formatter is the
 * costly part of formatting: each is built once per language and reused.
 */
const formatters = new Map<string, unknown>();

function format1<T>(kind: string, build: (lang: string) => T): T {
  const lang = locale();
  const key = `${lang} ${kind}`;
  let formatter = formatters.get(key) as T | undefined;
  if (formatter === undefined) {
    formatter = build(lang);
    formatters.set(key, formatter);
  }
  return formatter;
}

/** "23 days", "5 hours", "15 minutes": the number with its unit. */
const units = (unit: 'day' | 'hour' | 'minute') =>
  format1(
    unit,
    lang =>
      new Intl.NumberFormat(lang, {style: 'unit', unit, unitDisplay: 'long'}),
  );

const glyph = (name: keyof typeof GLYPHS) =>
  html`<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[name]}</svg>`;

/** "today" as a title: "Today". */
const capital = (text: string) =>
  text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1);

/**
 * A timer in a ring that drains: 25 minutes unless you click the time and
 * type another, or pick a quick length on a wide tile. The calendar turns
 * it into a count of days to (or since) a date. It ticks once a second,
 * only while running and visible.
 */
export class TarnFocus extends LitElement {
  static override properties = {
    widgetId: {attribute: false},
    heading: {attribute: false},
    state: {state: true},
    now: {state: true},
    picking: {state: true},
    menuOpen: {state: true},
  };

  static override styles = [
    widgetStyles,
    sheetStyles,
    menuStyles,
    css`
      /* Small: the ring alone, in the middle. */
      :host {
        position: relative;
        align-items: center;
        justify-content: center;
        gap: 0;
        padding: 0;
      }

      .side {
        display: none;
      }

      .ring {
        position: relative;
        display: grid;
        flex: none;
        place-items: center;
        width: 108px;
        height: 108px;
        border-radius: 50%;
      }

      .ring.live {
        cursor: pointer;
      }

      .ring > svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        /* The arc starts at the top and drains clockwise. */
        transform: rotate(-90deg) scaleY(-1);
        overflow: visible;
      }

      .ring circle {
        fill: none;
        stroke-width: 3;
      }

      .track {
        stroke: var(--ink);
        opacity: 0.16;
      }

      .arc {
        stroke: var(--ink);
        stroke-linecap: round;
      }

      /* The time sits above the middle, the buttons under it. */
      .in {
        position: relative;
        width: 84px;
        padding-bottom: 36px;
      }

      .time {
        width: 100%;
        min-width: 0;
        padding: 0;
        font: inherit;
        /* As big as the ring allows: --chars is the text's length and a
           digit is about 0.53em wide, so "9:00:00" still fits above the
           middle, where the ring is narrower. */
        font-size: min(22px, calc(72px / (var(--chars, 5) * 0.53)));
        font-weight: 300;
        line-height: 1.1;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        text-align: center;
        color: var(--ink);
        text-shadow: inherit;
        background: transparent;
        border: 0;
        border-radius: 6px;
        outline: none;
        cursor: text;
      }

      .time[readonly] {
        cursor: inherit;
      }

      .time:focus:not([readonly]) {
        background: var(--chip);
      }

      /* Start, Pause and Reset: round buttons big enough to hit without
         aiming (owner, 2026-11-24: the first ones were small glyphs). The
         one that starts the timer is solid; the others are soft. */
      .tools {
        /* On a small tile they lie over the ring's lower half; only the
           buttons themselves take clicks there. */
        position: absolute;
        top: 50%;
        right: 0;
        left: 0;
        display: flex;
        justify-content: center;
        gap: 6px;
        pointer-events: none;
      }

      .tools button {
        pointer-events: auto;
        display: grid;
        flex: none;
        place-items: center;
        width: 30px;
        height: 30px;
        padding: 0;
        color: var(--ink);
        background: var(--chip);
        border: 0;
        border-radius: 50%;
        cursor: pointer;
        transition:
          background-color 150ms ease,
          transform 150ms ease;
      }

      .tools button:hover {
        background: var(--chip-hover);
      }

      .tools button:active {
        transform: scale(0.94);
      }

      .tools .start,
      .tools .start:hover {
        color: var(--tile-held, rgb(20 25 34));
        text-shadow: none;
        background: var(--ink);
      }

      svg {
        fill: currentColor;
      }

      .tools svg {
        width: 12px;
        height: 12px;
      }

      /* Days: the whole ring opens the sheet. */
      .count {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        width: 100%;
        height: 100%;
        padding: 0 14px;
        background: transparent;
        border: 0;
        border-radius: 50%;
        cursor: pointer;
      }

      .count .name {
        max-width: 68px;
        overflow: hidden;
        font-size: 9.5px;
        font-weight: 600;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--ink-dim);
      }

      .count .num {
        font-size: min(30px, calc(78px / (var(--chars, 2) * 0.56)));
        font-weight: 300;
        line-height: 1;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }

      .count .unit {
        font-size: 11px;
        color: var(--ink-dim);
      }

      .note {
        margin: 0;
        overflow: hidden;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--ink-dim);
      }

      .presets {
        display: flex;
        align-items: center;
        margin: -5px 0 -5px -9px;
      }

      .preset {
        padding: 5px 9px;
        font-size: 13px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--ink-dim);
        background: transparent;
        border: 0;
        border-radius: 999px;
        cursor: pointer;
        transition:
          color 150ms ease,
          background-color 150ms ease;
      }

      .preset:hover {
        color: var(--ink);
      }

      .preset[aria-pressed='true'] {
        color: var(--ink);
        background: var(--chip);
      }

      /* Wide: three columns. The ring holds only the time, bigger; the
         name with the quick lengths or the end time is in the middle; the
         buttons are at the right edge, the one that starts the timer
         always outermost (owner, 2026-11-24: under the lengths, the
         button "fit with nothing"). */
      @container (min-width: 250px) {
        :host {
          flex-direction: row;
          justify-content: flex-start;
          gap: 14px;
          padding: 14px 16px;
        }

        .ring {
          width: 104px;
          height: 104px;
        }

        .count .name {
          display: none;
        }

        .in {
          padding-bottom: 0;
        }

        .time {
          font-size: min(27px, calc(84px / (var(--chars, 5) * 0.53)));
        }

        .side {
          display: flex;
          flex: 1;
          flex-direction: column;
          justify-content: center;
          gap: 8px;
          min-width: 0;
        }

        .side h3 {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        /* Two lines at most: "Ends at" over the time, in any language. */
        .note {
          max-height: 2.7em;
          line-height: 1.35;
          white-space: normal;
          text-wrap: balance;
        }

        .presets {
          margin-left: -7px;
        }

        .preset {
          padding: 5px 7px;
        }

        .tools {
          position: static;
          flex: none;
          flex-direction: row-reverse;
        }

        .tools button {
          width: 38px;
          height: 38px;
        }

        .tools svg {
          width: 15px;
          height: 15px;
        }
      }

      /* The timer's way back from days: a quiet line of its own in the
         sheet, so long words never squeeze the buttons. */
      .back {
        align-self: flex-start;
        padding: 0;
        font-size: 13px;
        color: var(--ink-dim);
        background: transparent;
        border: 0;
        border-radius: 4px;
        cursor: pointer;
      }

      .back:hover {
        color: var(--ink);
      }

      /* The field's border shows focus; no second ring around it. */
      dialog input:focus-visible {
        outline: none;
      }

      @media (prefers-reduced-motion: reduce) {
        button {
          transition: none;
        }
      }
    `,
  ];

  declare widgetId: string;
  /** The widget's name: the user's, or the default ("Timer"). */
  declare heading: string;
  declare state: FocusState;
  declare now: number;
  /** The day's sheet is open. */
  declare picking: boolean;
  declare menuOpen: boolean;
  private timer = 0;
  private unwatch: () => void = () => {};

  constructor() {
    super();
    // Re-renders in a newly chosen language.
    new LocaleController(this);
    this.widgetId = '';
    this.heading = t('widget.focus');
    this.state = idle();
    this.now = Date.now();
    this.picking = false;
    this.menuOpen = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.apply(peekWidgetData(this.widgetId, normalizeFocus));
    void loadWidgetData(this.widgetId, normalizeFocus, recoverFocus).then(s =>
      this.apply(s),
    );
    this.unwatch = watchWidgetData(this.widgetId, normalizeFocus, s =>
      this.apply(s),
    );
    document.addEventListener('visibilitychange', this.schedule);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unwatch();
    document.removeEventListener('visibilitychange', this.schedule);
    window.removeEventListener('scroll', this.closeMenu, true);
    window.removeEventListener('resize', this.closeMenu);
    clearTimeout(this.timer);
  }

  protected override updated(changed: PropertyValues): void {
    if (!changed.has('picking') || !this.picking) return;
    const dialog = this.renderRoot.querySelector('dialog');
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.querySelector('input')?.select();
    }
  }

  override render() {
    return html`
      ${this.state.day ? this.renderDay(this.state.day) : this.renderTimer()}
      ${this.renderSheet()}
    `;
  }

  /** The ring, with `left` (1 to 0) of it still drawn. */
  private ring(left: number) {
    return html`<svg viewBox="0 0 108 108" aria-hidden="true">
      <circle class="track" cx="54" cy="54" r=${RADIUS} />
      ${
        left > 0
          ? svg`<circle
              class="arc"
              cx="54"
              cy="54"
              r=${RADIUS}
              stroke-dasharray=${ROUND}
              stroke-dashoffset=${ROUND * (1 - Math.min(left, 1))}
            />`
          : nothing
      }
    </svg>`;
  }

  private renderTimer() {
    const {endsAt, duration} = this.state;
    const left = this.left();
    const running = endsAt !== null;
    const finished = running && left === 0;
    const paused = !running && left < duration;
    const fresh = !running && !paused;
    const label = running
      ? t('focus.pause')
      : paused
        ? t('focus.resume')
        : t('focus.start');
    // One set of buttons: CSS puts it in the ring on a small tile and at
    // the right edge of a wide one.
    const tools = html`<div class="tools">
      ${
        finished
          ? nothing
          : html`<button
              class=${running ? '' : 'start'}
              aria-label=${label}
              title=${label}
              @click=${this.toggle}
            >
              ${glyph(running ? 'pause' : 'play')}
            </button>`
      }
      ${
        paused || finished
          ? html`<button
              aria-label=${t('focus.reset')}
              title=${t('focus.reset')}
              @click=${this.reset}
            >
              ${glyph('reset')}
            </button>`
          : nothing
      }
    </div>`;
    return html`
      <div class="ring live" @click=${this.onRingClick}>
        ${this.ring(left / duration)}
        <div class="in">
          <input
            class="time"
            role="timer"
            aria-label=${running ? t('focus.timeLeft') : t('focus.length')}
            title=${running ? '' : t('focus.change')}
            inputmode="numeric"
            autocomplete="off"
            spellcheck="false"
            style="--chars: ${format(left).length}"
            aria-haspopup=${running ? nothing : 'menu'}
            aria-controls=${running ? nothing : 'lengths'}
            aria-expanded=${running ? nothing : this.menuOpen}
            ?readonly=${running}
            .value=${live(format(left))}
            @input=${this.onTimeInput}
            @focus=${this.onTimeFocus}
            @keydown=${this.onTimeKey}
            @change=${this.onTimeChange}
            @blur=${this.onTimeBlur}
          />
        </div>
      </div>
      <div class="side">
        <h3>${this.heading}</h3>
        ${
          fresh
            ? html`<div class="presets">
                ${PRESETS.map(
                  minutes =>
                    html`<button
                      class="preset"
                      aria-label=${this.minutes(minutes)}
                      aria-pressed=${duration === minutes * 60_000}
                      @click=${() => this.setLength(minutes)}
                    >
                      ${minutes}
                    </button>`,
                )}
              </div>`
            : html`<p class="note">
                ${
                  finished
                    ? t('focus.break')
                    : paused
                      ? t('focus.paused')
                      : t('focus.endsAt', {time: this.clock(endsAt!)})
                }
              </p>`
        }
      </div>
      ${tools}
      <div
        id="lengths"
        class="menu"
        popover="manual"
        role="menu"
        aria-label=${t('focus.more')}
        @mousedown=${this.keepFocus}
        @keydown=${this.onMenuKey}
        @focusout=${this.onMenuBlur}
      >
        ${PRESETS.map(
          minutes =>
            html`<button
              role="menuitemradio"
              aria-checked=${duration === minutes * 60_000}
              @click=${() => this.setLength(minutes)}
            >
              <span>${this.minutes(minutes)}</span>
              ${duration === minutes * 60_000 ? glyph('check') : nothing}
            </button>`,
        )}
        <hr />
        <button role="menuitem" @click=${this.openSheet}>
          ${t('focus.days.title')}
        </button>
      </div>
    `;
  }

  private renderDay(day: FocusDay) {
    const count = dayCount(day.date, this.now);
    const [number, unit] =
      count.kind === 'today'
        ? [capital(this.relative(0)), '']
        : this.unit(count.value, count.kind === 'hours' ? 'hour' : 'day');
    const when =
      count.kind === 'since'
        ? t('focus.since', {date: this.date(day.date, false)})
        : count.kind === 'hours'
          ? capital(this.relative(1))
          : this.date(day.date, true);
    const name = day.name || this.heading;
    return html`
      <div class="ring">
        ${this.ring(
          count.kind === 'since' ? 1 : dayLeft(day.date, day.since, this.now),
        )}
        <button
          class="count"
          aria-label=${`${name}: ${number} ${unit}, ${when}`}
          title=${t('focus.days.edit')}
          @click=${this.openSheet}
        >
          <span class="name">${name}</span>
          <span class="num" style="--chars: ${Math.max(number.length, 2)}"
            >${number}</span
          >
          ${unit ? html`<span class="unit">${unit}</span>` : nothing}
        </button>
      </div>
      <div class="side">
        <h3>${name}</h3>
        <p class="note">${when}</p>
      </div>
    `;
  }

  private renderSheet() {
    if (!this.picking) return nothing;
    const {day} = this.state;
    return html`
      <dialog @close=${this.closeSheet}>
        <form method="dialog" @submit=${this.onSheetSubmit}>
          <h4>${t('focus.days.title')}</h4>
          <label>
            ${t('focus.days.name')}
            <input
              name="name"
              maxlength=${MAX_DAY_NAME}
              autocomplete="off"
              .value=${day?.name ?? ''}
            />
          </label>
          <label>
            ${t('focus.days.day')}
            <input
              name="date"
              type="date"
              required
              min="1900-01-01"
              max="2999-12-31"
              .value=${day?.date ?? ''}
            />
          </label>
          ${
            day
              ? html`<button
                  type="button"
                  class="back"
                  @click=${this.backToTimer}
                >
                  ${t('focus.days.back')}
                </button>`
              : nothing
          }
          <div class="buttons">
            <button type="button" @click=${this.closeSheet}>
              ${t('common.cancel')}
            </button>
            <button class="primary">${t('common.save')}</button>
          </div>
        </form>
      </dialog>
    `;
  }

  // ---- Words ---------------------------------------------------------------

  /** "23" and "days", in the page's language. */
  private unit(value: number, unit: 'day' | 'hour'): [string, string] {
    const parts = units(unit).formatToParts(value);
    const of = (type: string) =>
      parts
        .filter(part => (part.type === 'unit') === (type === 'unit'))
        .filter(part => type === 'unit' || part.type !== 'literal')
        .map(part => part.value)
        .join('');
    return [of('number'), of('unit')];
  }

  /** "15 minutes", for a quick length's label. */
  private minutes(value: number): string {
    return units('minute').format(value);
  }

  /** "today" (0) or "tomorrow" (1). */
  private relative(days: number): string {
    return format1(
      'relative',
      lang => new Intl.RelativeTimeFormat(lang, {numeric: 'auto'}),
    ).format(days, 'day');
  }

  /**
   * "Thu, Dec 17" (or "Dec 17" without the weekday), with the year in
   * its place when it isn't this one.
   */
  private date(day: string, weekday: boolean): string {
    const at = dayStart(day);
    const sameYear =
      new Date(at).getFullYear() === new Date(this.now).getFullYear();
    return format1(
      `date${Number(weekday)}${Number(sameYear)}`,
      lang =>
        new Intl.DateTimeFormat(lang, {
          weekday: weekday && sameYear ? 'short' : undefined,
          month: 'short',
          day: 'numeric',
          year: sameYear ? undefined : 'numeric',
        }),
    ).format(at);
  }

  /** "14:35", or "2:35 PM" where clocks read that way. */
  private clock(at: number): string {
    return (
      format1(
        'clock',
        lang =>
          new Intl.DateTimeFormat(lang, {hour: 'numeric', minute: '2-digit'}),
      )
        .format(at)
        // "10:57 PM" stays together when the line wraps.
        .replace(/\s/g, '\u00a0')
    );
  }

  // ---- Timer ---------------------------------------------------------------

  private left(): number {
    const {endsAt, remaining} = this.state;
    return endsAt === null ? remaining : Math.max(0, endsAt - this.now);
  }

  private apply(state: FocusState): void {
    this.state = state;
    this.now = Date.now();
    this.schedule();
  }

  private store(state: FocusState): void {
    this.apply(state);
    void saveWidgetData(this.widgetId, state);
  }

  private toggle = () => {
    this.now = Date.now();
    const left = this.left();
    const {duration, endsAt} = this.state;
    this.store(
      endsAt === null
        ? {duration, endsAt: this.now + left, remaining: left, day: null}
        : {duration, endsAt: null, remaining: left, day: null},
    );
  };

  private reset = () => this.store(idle(this.state.duration));

  /**
   * A click anywhere on the ring starts or pauses, except on the time
   * while it can be typed in, and on the buttons, which act on their own.
   */
  private onRingClick = (event: Event) => {
    const target = event.target as HTMLElement;
    if (target.closest('button')) return;
    if (target.matches('input:not([readonly])')) return;
    const {endsAt} = this.state;
    if (endsAt !== null && this.left() === 0) return;
    this.toggle();
  };

  // ---- Days ----------------------------------------------------------------

  private get menu(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.menu');
  }

  /**
   * The quick lengths and "Count the days" show under the ring while the
   * time is being changed (owner, 2026-11-24: no ⋯ on this tile). The
   * cursor stays in the time, so typing a length still works.
   */
  private openMenu(): void {
    const menu = this.menu;
    const ring = this.renderRoot.querySelector('.ring');
    if (!menu || !ring || menu.matches(':popover-open')) return;
    menu.showPopover();
    placeMenu(menu, ring, false);
    this.menuOpen = true;
    window.addEventListener('scroll', this.closeMenu, true);
    window.addEventListener('resize', this.closeMenu);
  }

  private closeMenu = () => {
    window.removeEventListener('scroll', this.closeMenu, true);
    window.removeEventListener('resize', this.closeMenu);
    const menu = this.menu;
    if (menu?.matches(':popover-open')) menu.hidePopover();
    this.menuOpen = false;
  };

  /**
   * A press on the menu leaves the cursor in the time, so the menu isn't
   * closed (by the time losing focus) before the click lands. Browsers
   * differ on whether a pressed button takes focus; this doesn't depend
   * on it.
   */
  private keepFocus = (event: Event) => event.preventDefault();

  /** Escape in the menu goes back to the time. */
  private onMenuKey = (event: KeyboardEvent) => {
    menuKey(event);
    if (event.key !== 'Escape') return;
    this.closeMenu();
    this.renderRoot.querySelector<HTMLElement>('.time')?.blur();
  };

  /** Focus left the menu for somewhere that isn't the time: it closes. */
  private onMenuBlur = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (next && (this.menu?.contains(next) || this.isTime(next))) return;
    this.closeMenu();
  };

  private isTime(node: Node): boolean {
    return node === this.renderRoot.querySelector('.time');
  }

  /** A quick length: the timer is ready again, at that length. */
  private setLength(minutes: number): void {
    this.closeMenu();
    this.store(idle(minutes * 60_000));
  }

  private openSheet = () => {
    this.closeMenu();
    this.picking = true;
  };

  private closeSheet = () => {
    this.renderRoot.querySelector('dialog')?.close();
    this.picking = false;
  };

  /** Counts to the chosen day; the timer's length is kept for later. */
  private onSheetSubmit = (event: Event) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const date = parseDay(data.get('date'));
    if (!date) return;
    const name = String(data.get('name') ?? '')
      .trim()
      .slice(0, MAX_DAY_NAME);
    const was = this.state.day;
    // The ring starts again only when the day itself changes.
    const since = was?.date === date ? was.since : Date.now();
    this.store(idle(this.state.duration, {date, name, since}));
    this.closeSheet();
  };

  private backToTimer = () => {
    this.store(idle(this.state.duration));
    this.closeSheet();
  };

  // ---- Typing a length -------------------------------------------------------

  private onTimeFocus = (event: FocusEvent) => {
    const input = event.target as HTMLInputElement;
    if (input.readOnly) return;
    input.select();
    this.openMenu();
  };

  private onTimeKey = (event: KeyboardEvent) => {
    if (isComposing(event)) return;
    const input = event.target as HTMLInputElement;
    if (event.key === 'Enter') input.blur();
    // Down goes into the menu under the time.
    if (event.key === 'ArrowDown' && this.menuOpen) {
      event.preventDefault();
      this.menu?.querySelector('button')?.focus();
    }
    if (event.key === 'Escape') {
      this.showLeft(input);
      input.blur();
    }
  };

  /** Drops letters and other stray characters as they're typed. */
  private onTimeInput = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const clean = cleanDuration(input.value);
    if (clean !== input.value) {
      const caret = Math.min(
        clean.length,
        (input.selectionStart ?? clean.length) -
          (input.value.length - clean.length),
      );
      input.value = clean;
      input.setSelectionRange(Math.max(caret, 0), Math.max(caret, 0));
    }
    // The text shrinks to fit as it grows.
    input.style.setProperty('--chars', String(Math.max(clean.length, 5)));
  };

  /** A typed length becomes the timer's new length, ready to start. */
  private onTimeChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const duration = parseDuration(input.value);
    if (duration !== null && this.state.endsAt === null) {
      this.store(idle(duration));
    }
    this.showLeft(input);
  };

  private onTimeBlur = (event: FocusEvent) => {
    this.showLeft(event.target as HTMLInputElement);
    // Into the menu: it stays. Anywhere else: it closes.
    const next = event.relatedTarget as Node | null;
    if (!next || !this.menu?.contains(next)) this.closeMenu();
  };

  /** Back to the time left, at its own size. */
  private showLeft(input: HTMLInputElement): void {
    const text = format(this.left());
    input.value = text;
    input.style.setProperty('--chars', String(text.length));
  }

  /**
   * One tick per second while running and visible, one per hour while
   * counting days; nothing otherwise.
   */
  private schedule = () => {
    clearTimeout(this.timer);
    this.now = Date.now();
    if (document.visibilityState !== 'visible') return;
    if (this.state.day) {
      // A day count changes on the hour at most (and "today" rolls over).
      this.timer = window.setTimeout(this.schedule, nextHourMs(this.now));
      return;
    }
    if (this.state.endsAt === null) return;
    const left = this.left();
    if (left === 0) return;
    // On the countdown's own seconds (the time shown rounds up), so each
    // digit and the end come right on time, not up to a second late.
    this.timer = window.setTimeout(this.schedule, nextTickMs(left));
  };
}

customElements.define('tarn-focus', TarnFocus);

declare global {
  interface HTMLElementTagNameMap {
    'tarn-focus': TarnFocus;
  }
}
