/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {css} from 'lit';
import {surface} from '../ui/ink';

// A widget's own small menu (Tasks: lists, behind its ⋯; Timer: lengths
// and days, under the time while it is being changed). It is a `popover`, so it sits over the page (the top
// layer) and a tile one cell tall never cuts it off; the browser closes it
// on Escape and on a click outside, and the widget when the page scrolls
// or the window changes size. Markup:
//
//   <button class="more" popovertarget="menu" aria-haspopup="menu">…</button>
//   <div id="menu" class="menu" popover="auto" role="menu"
//        @beforetoggle=… @keydown=${menuKey}>
//     <button role="menuitem">…</button> <hr /> …
//   </div>

/** The menu's width (CSS pixels): fixed, to keep it inside the window. */
export const MENU_WIDTH = 176;

export const menuStyles = css`
  /* The ⋯ itself: quiet until wanted. */
  .more {
    display: grid;
    flex: none;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    color: var(--ink-faint);
    background: transparent;
    border: 0;
    border-radius: 50%;
    cursor: pointer;
    transition:
      color 150ms ease,
      background-color 150ms ease;
  }

  .more svg {
    width: 13px;
    height: 13px;
    fill: currentColor;
  }

  .more:hover,
  .more[aria-expanded='true'] {
    color: var(--ink);
    background: var(--chip-hover);
  }

  /* A solid surface, like a sheet; placed under the ⋯ when it opens. */
  .menu {
    ${surface}
    position: fixed;
    inset: auto;
    width: ${MENU_WIDTH}px;
    margin: 0;
    padding: 5px;
    flex-direction: column;
    /* In a short window it scrolls rather than leave it (placeMenu). */
    overflow-y: auto;
    scrollbar-width: thin;
    color: var(--ink);
    text-shadow: none;
    font-family: var(--font-sans);
    background: var(--surface);
    border: 1px solid var(--tile-line);
    border-radius: 13px;
    box-shadow: var(--surface-shadow);
  }

  .menu:popover-open {
    display: flex;
  }

  .menu button {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    font-size: 13.5px;
    text-align: start;
    background: transparent;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
  }

  .menu button:hover,
  .menu button:focus-visible {
    background: var(--chip);
    outline: none;
  }

  /* A long name is cut with an ellipsis. */
  .menu button span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The tick beside the chosen item. */
  .menu button svg {
    flex: none;
    width: 13px;
    height: 13px;
    fill: var(--ink-dim);
  }

  .menu hr {
    flex: none;
    height: 1px;
    margin: 4px 8px;
    background: var(--tile-line);
    border: 0;
  }

  .menu .danger {
    color: light-dark(rgb(200 44 34), rgb(255 138 128));
  }

  @media (prefers-reduced-motion: reduce) {
    .more {
      transition: none;
    }
  }
`;

/** Space kept between the menu and the window's edges (CSS pixels). */
const EDGE = 8;
/** Space between the menu and what opened it. */
const GAP = 6;

/**
 * Puts an opening menu by what opened it, always inside the window: under
 * it, or above it when there is more room there; never past the left or
 * right edge; and no taller than the room it has (it scrolls then). Starts
 * the keyboard on its first item, unless the focus should stay where it is
 * (a field being typed in). Call as it opens.
 */
export function placeMenu(
  menu: HTMLElement,
  opener: Element,
  focus = true,
): void {
  const place = () => {
    const at = opener.getBoundingClientRect();
    const height = menu.offsetHeight;
    const below = window.innerHeight - at.bottom - GAP - EDGE;
    const above = at.top - GAP - EDGE;
    const up = height > below && above > below;
    const room = Math.max(up ? above : below, 0);
    const top = up ? at.top - GAP - Math.min(height, room) : at.bottom + GAP;
    const left = Math.min(at.left - GAP, window.innerWidth - MENU_WIDTH - EDGE);
    menu.style.left = `${Math.max(left, EDGE)}px`;
    menu.style.top = `${Math.max(top, EDGE)}px`;
    menu.style.maxHeight = `${room}px`;
    if (focus) menu.querySelector('button')?.focus();
  };
  // Called from `beforetoggle`, the menu has no size yet: it gets one in
  // the frame it first shows in, before anything is painted.
  if (menu.matches(':popover-open')) place();
  else requestAnimationFrame(place);
}

/** Up and Down move through the menu, like the system's. */
export function menuKey(event: KeyboardEvent): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const menu = event.currentTarget as HTMLElement;
  const items = [...menu.querySelectorAll('button')];
  const root = menu.getRootNode() as ShadowRoot | Document;
  const at = items.indexOf(root.activeElement as HTMLButtonElement);
  const step = event.key === 'ArrowDown' ? 1 : -1;
  items[(at + step + items.length) % items.length]?.focus();
}

/** Whether a `beforetoggle` event is the menu opening. */
export const opening = (event: Event) =>
  (event as ToggleEvent).newState === 'open';
