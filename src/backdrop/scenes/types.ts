/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

/** A hex color string, e.g. `#0b1220`. */
export type Hex = `#${string}`;

/**
 * A background scene: one fragment shader (or a mesh and its fragment
 * shader) plus the data it is drawn with.
 *
 * Scenes are data. The renderer owns the loop, sizing, pausing and context
 * handling; a scene only describes what a pixel looks like at a given time.
 */
export interface Scene {
  readonly id: string;
  readonly name: string;
  /** GLSL ES 3.00 fragment body, appended after the shared prelude. */
  readonly fragment: string;
  /** Exactly four colors, exposed to the shader as `uColors[0..3]`. */
  readonly colors: readonly [Hex, Hex, Hex, Hex];
  /** Page color shown before the first frame and behind fades. */
  readonly base: Hex;
  /** Time multiplier. */
  readonly speed: number;
  /**
   * Render resolution relative to CSS pixels. Soft scenes look identical
   * at a fraction of the cost; detailed ones need more.
   */
  readonly resolution: number;
  /**
   * A photo of the user's (`photo:<id>`, from IndexedDB) instead of an
   * animation: drawn once at its own size and left still.
   */
  readonly photo?: {readonly width: number; readonly height: number};
  /**
   * A picture shipped with Tarn that the shader reads as `uArt` (a path
   * from the extension's root, e.g. `/art/dusk.png`): what a shader draws
   * badly, drawn beforehand. The scene still moves; it waits for the
   * picture before its first frame, as a photo does.
   */
  readonly art?: string;
  /** Overrides the tone worked out from `base` (a photo knows its own). */
  readonly tone?: 'light' | 'dark';
  /**
   * A 3D mesh instead of one full-screen triangle: its vertex shader body
   * (with `main()`, placing vertex `gl_VertexID`) and how many vertices to
   * draw as triangles. Drawn over `base`, depth-tested and multisampled;
   * `fragment` then has its own `main()` (docs/wallpapers.md, "Mesh
   * scenes"). With `glow`, the triangles are light instead: each is added
   * onto what is already there, with no depth and no multisampling (points
   * of light, which are soft-edged by their own shader). With `layers`,
   * the triangles are cut-outs laid one on another in the order they
   * come: each covers what is under it by its own (premultiplied) alpha,
   * again with no depth and no multisampling.
   */
  readonly mesh?: {
    readonly vertex: string;
    readonly vertices: number;
    readonly glow?: boolean;
    readonly layers?: boolean;
  };
}
