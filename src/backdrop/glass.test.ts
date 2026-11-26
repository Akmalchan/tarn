/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {describe, expect, it} from 'vitest';
import {GLASS_FRAGMENT, GLASS_TILE_VERTEX, blurLevels} from './glass';

describe('blurLevels', () => {
  it('halves the blur radius once, then one level per doubling', () => {
    // 26 CSS px at 2 canvas px each: level log2(52) - 1.
    expect(blurLevels(2).soft).toBeCloseTo(4.7, 2);
    expect(blurLevels(1).soft).toBeCloseTo(3.7, 2);
    expect(blurLevels(4).soft - blurLevels(2).soft).toBeCloseTo(1);
  });

  it('never goes below the frame itself', () => {
    expect(blurLevels(0.01)).toEqual({soft: 0, wide: 2});
  });

  it.each([0.35, 0.5, 0.75, 1, 1.5, 2, 3])(
    'reads the softer copy from one whole level at scale %s',
    scale => {
      const {soft, wide} = blurLevels(scale);
      expect(Number.isInteger(wide)).toBe(true);
      // Within half a level of 1.5 softer, and never under the soft copy's
      // own levels: mipmaps built up to `wide` cover every read.
      expect(Math.abs(wide - (soft + 1.5))).toBeLessThanOrEqual(0.5);
      expect(wide).toBeGreaterThanOrEqual(Math.ceil(soft));
    },
  );
});

describe('glass shaders', () => {
  it('pass the tile without flat interpolation (slow on Metal)', () => {
    expect(GLASS_TILE_VERTEX).toContain('out vec4 vTile;');
    expect(GLASS_FRAGMENT).toContain('in vec4 vTile;');
    expect(GLASS_TILE_VERTEX + GLASS_FRAGMENT).not.toMatch(/flat\s+(in|out)/);
  });
});
