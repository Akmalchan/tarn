/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {browser} from 'wxt/browser';

/**
 * Searches the web for `text` in this tab with the browser's default
 * engine, the one the address bar uses (docs/search.md, "Enter"). The two
 * browsers name the call differently.
 */
export async function searchWeb(text: string): Promise<void> {
  const api = typeof browser !== 'undefined' ? browser?.search : undefined;
  try {
    if (import.meta.env.FIREFOX) {
      await (
        api as unknown as {
          search(options: {query: string; disposition?: string}): Promise<void>;
        }
      ).search({query: text, disposition: 'CURRENT_TAB'});
    } else {
      await (
        api as unknown as {
          query(options: {text: string; disposition?: string}): Promise<void>;
        }
      ).query({text, disposition: 'CURRENT_TAB'});
    }
  } catch (error) {
    console.warn('[tarn] search failed:', error);
  }
}
