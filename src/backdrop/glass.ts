/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

// Frosted glass behind widgets, drawn by the background itself.
//
// CSS backdrop-filter re-blurs the moving scene every frame (measured: the
// compositor goes from ~2% to ~8% busy). Tarn owns the scene, so it draws
// the frost instead: the frame is rendered into a texture, the GPU builds
// its mipmaps (each level a cheaper, softer copy), and the canvas gets the
// sharp frame with the soft copy drawn over each widget's rounded
// rectangle. With no widgets the renderer skips all of this and draws
// straight to the screen.

/** Most tiles the shader handles; the layout never shows more than this. */
export const MAX_TILES = 24;

/** How soft the frost is, in CSS pixels. */
const BLUR_CSS_PX = 26;

/** How many mip levels softer the glass goes over a busy scene. */
const WIDE_LEVELS = 1.5;

/**
 * The mip levels the glass reads at `scale` canvas pixels per CSS pixel:
 * the soft copy's (between two levels) and the softer copy's (a whole
 * level, half the texture reads). No level past `wide` is ever read, so
 * the renderer builds mipmaps only that far.
 */
export function blurLevels(scale: number): {soft: number; wide: number} {
  const soft = Math.max(Math.log2(BLUR_CSS_PX * scale) - 1, 0);
  return {soft, wide: Math.round(soft + WIDE_LEVELS)};
}

/** One triangle over the whole canvas. */
export const GLASS_VERTEX = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** The sharp frame, pixel for pixel. */
export const GLASS_COPY_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uFrame;

out vec4 outColor;

void main() {
  outColor = vec4(texelFetch(uFrame, ivec2(gl_FragCoord.xy), 0).rgb, 1.0);
}
`;

/** Two triangles per tile: draw 6 vertices for each one. */
export const GLASS_TILE_VERTEX = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uResolution;   // canvas pixels
uniform float uScale;       // canvas pixels per CSS pixel
uniform vec4 uTiles[${MAX_TILES}]; // x, y, width, height in CSS pixels

// Every vertex of a tile carries the same value, so plain interpolation
// passes it through. Not "flat": on Metal the browser reorders vertices to
// emulate it, which doubled the frame's GPU time when measured.
out vec4 vTile;

const vec2 CORNERS[6] = vec2[6](
  vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(1.0, 1.0),
  vec2(0.0, 0.0), vec2(1.0, 1.0), vec2(0.0, 1.0));

void main() {
  vec4 tile = uTiles[gl_VertexID / 6];
  vec2 corner = CORNERS[gl_VertexID % 6];
  // One canvas pixel past the tile, for its anti-aliased edge.
  vec2 pixel = (tile.xy + corner * tile.zw) * uScale + (corner * 2.0 - 1.0);
  vTile = tile;
  gl_Position = vec4(
    pixel.x / uResolution.x * 2.0 - 1.0,
    1.0 - pixel.y / uResolution.y * 2.0,
    0.0, 1.0);
}
`;

/**
 * The frost inside one tile, and how much of it (alpha): the renderer
 * blends it over the sharp frame.
 */
export const GLASS_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uFrame;
uniform vec2 uResolution;   // canvas pixels
uniform float uScale;       // canvas pixels per CSS pixel
uniform float uRadius;      // corner radius, CSS pixels
uniform float uStrength;    // 0..1, follows the widgets' fade
uniform float uFrost;       // how much white is mixed in
uniform vec2 uLevels;       // blurLevels(): soft, wide

in vec4 vTile;
out vec4 outColor;

float roundedBox(vec2 p, vec4 box, float radius) {
  vec2 center = box.xy + 0.5 * box.zw;
  vec2 q = abs(p - center) - 0.5 * box.zw + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

// Nine taps spread as wide as mip level lod's texels, read from mip
// level "level": a tent filter that hides the level's blockiness.
vec3 blur(vec2 uv, float lod, float level) {
  vec2 texel = exp2(lod) / uResolution;
  vec3 sum = vec3(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float w = (2.0 - abs(float(x))) * (2.0 - abs(float(y)));
      sum += w * textureLod(uFrame, uv + vec2(x, y) * texel * 1.5, level).rgb;
    }
  }
  return sum / 16.0;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 css = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uScale;

  // Anti-aliased edge, one canvas pixel wide.
  float d = roundedBox(css, vTile, uRadius);
  float inside = uStrength * (1.0 - smoothstep(-0.5, 0.5, d * uScale));
  if (inside <= 0.0) {
    outColor = vec4(0.0);
    return;
  }

  // A soft copy, from a coarse mip level.
  vec3 soft = blur(uv, uLevels.x, uLevels.x);
  // Busy scenes (thin bright lines on dark, like Chrome's reflections)
  // still showed through that as streaks. Where the two copies differ, the
  // glass goes to a copy ${WIDE_LEVELS} levels softer; calm scenes, where
  // they agree, look as before.
  vec3 wide = blur(uv, uLevels.x + ${WIDE_LEVELS.toFixed(1)}, uLevels.y);
  soft = mix(soft, wide, smoothstep(0.03, 0.15, length(soft - wide)));
  outColor = vec4(mix(soft, vec3(1.0), uFrost), inside);
}
`;
