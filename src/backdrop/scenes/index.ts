/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {
  isPhotoId,
  photoMirror,
  type PhotoMirrorEntry,
} from '../../wallpapers/store';
import {toneOfHex} from '../../ui/color';
import type {Hex, Scene} from './types';
import {AUTO_SCENE, sceneFor} from './ids';
import {surfacesDark, type Appearance} from '../../ui/appearance';

export {AUTO_SCENE, DEFAULT_SCENE_ID, SCENE_IDS} from './ids';

/**
 * Domain-warped noise: slow, deep, like light moving through still water.
 * Uses exact fbm(): the triple warp amplifies the baked texture's tiny
 * differences into a visibly flatter pattern.
 */
const tarn: Scene = {
  id: 'tarn',
  name: 'Tarn',
  colors: ['#04070d', '#0d2740', '#1f6178', '#a9cfe0'],
  base: '#05080f',
  speed: 0.18,
  resolution: 0.35,
  fragment: /* glsl */ `
// Tarn: light moving through still water. Triple domain warp over the
// baked noise texture: 3 octaves for the two warp fields (smooth, slow
// currents), 4 for the surface. 16 texture fetches, no per-pixel hashing,
// so it stays cheap on GPUs with weak integer math.
float fbm3(vec2 p) {
  float s = 0.5 * noiseFast(p);
  p = OCTAVE * p;
  s += 0.25 * noiseFast(p);
  p = OCTAVE * p;
  return s + 0.125 * noiseFast(p);
}

vec3 scene(vec2 uv, float t) {
  vec2 p = uv * 1.7;
  vec2 q = vec2(fbm3(p + vec2(0.0, 0.3 * t)),
                fbm3(p + vec2(5.2, 1.3) - 0.25 * t));
  vec2 w = p + 2.8 * q;
  vec2 r = vec2(fbm3(w + vec2(1.7, 9.2) + 0.4 * t),
                fbm3(w + vec2(8.3, 2.8) - 0.3 * t));
  float f = fbmFast(p + 2.6 * r);

  float v = clamp(f * 1.7 + 0.5, 0.0, 1.0);
  vec3 col = mix(uColors[0], uColors[1], smoothstep(0.15, 0.85, v));
  col = mix(col, uColors[2], smoothstep(0.25, 0.75, length(q) * 1.8));
  // Pale light only on the crests, and never at full strength: tempered.
  col = mix(col, uColors[3],
            0.55 * smoothstep(0.66, 1.0, v) * smoothstep(-0.1, 0.55, r.y));

  col *= 0.7 + 0.4 * smoothstep(-0.7, 0.5, uv.y);
  col *= 1.0 - 0.45 * dot(uv * vec2(0.55, 1.0), uv * vec2(0.55, 1.0));
  return col;
}
`,
};

/** Folding color waves under animated film grain. */
const ember: Scene = {
  id: 'ember',
  name: 'Ember',
  colors: ['#06050a', '#3a0d5e', '#d4336f', '#ffb46b'],
  base: '#06050a',
  speed: 0.6,
  resolution: 0.75,
  fragment: /* glsl */ `
// Film grain hash: float math only (no integer ops), white and uncorrelated
// for pixel coordinates and frame numbers in the few-thousands range.
float grainHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 scene(vec2 uv, float t) {
  const float A = 0.35;
  vec2 p = mat2(cos(A), -sin(A), sin(A), cos(A)) * uv;
  vec2 flow = p + vec2(0.18 * sin(2.2 * p.y + 1.3 * t),
                       0.12 * cos(1.8 * p.x - t));
  float wave = 0.16 * sin(3.0 * flow.x + 1.2 * flow.y - 1.8 * t)
             + 0.09 * cos(-2.1 * flow.x + 3.4 * flow.y + 1.2 * t)
             + 0.12 * noiseFast(flow * 2.2 + 0.3 * t);
  float shape = smoothstep(-0.5, 0.5, -(flow.y + 0.1 + wave));

  vec3 col = mix(uColors[1], uColors[2], smoothstep(0.1, 0.6, shape));
  col = mix(col, uColors[3], smoothstep(0.55, 1.0, shape));
  col = mix(uColors[0], col, smoothstep(0.0, 0.3, shape));

  // A new grain field every rendered frame, whatever the pace: t advances
  // at least 0.012 per frame (calm, 20 fps), so t * 120 always moves on.
  // Kept below 4096 so the hash stays precise on long-lived tabs.
  float frame = mod(floor(t * 120.0), 4096.0);
  float a = grainHash(vec3(gl_FragCoord.xy, frame));
  float b = grainHash(vec3(gl_FragCoord.xy, frame + 4096.0));
  // a + b: a soft, film-like (triangular) spread instead of flat digital
  // noise; a - b is independent of it and adds a faint warm/cool dye tint.
  float amp = mix(0.04, 0.12, shape);
  col += amp * (0.707 * (a + b - 1.0) + 0.16 * (a - b) * vec3(1.0, -0.3, -1.0));
  return col;
}
`,
};

/** Soft pastel mesh gradient, pushed around by low-frequency noise. */
const bloom: Scene = {
  id: 'bloom',
  name: 'Bloom',
  colors: ['#b9a8f5', '#8cc8f2', '#f7b9d6', '#fff1d0'],
  base: '#d9d3f2',
  speed: 0.18,
  resolution: 0.2,
  fragment: /* glsl */ `
// Bloom: soft pastel mesh. Three noise octaves per field instead of four
// (6 texture fetches instead of 8); the fourth was finer than the eye
// keeps at this softness.
float fbm3(vec2 q) {
  float n = 0.5 * noiseFast(q);
  q = OCTAVE * q;
  n += 0.25 * noiseFast(q);
  return n + 0.1875 * noiseFast(OCTAVE * q);
}

vec3 scene(vec2 uv, float t) {
  vec2 p = uv * 1.2;
  float n = fbm3(p + vec2(0.35 * t, -0.2 * t));
  float m = fbm3(p * 1.6 - vec2(0.15 * t, 0.3 * t) + 4.0);

  vec3 col = mix(uColors[0], uColors[1], smoothstep(-0.8, 0.8, p.x + 1.6 * n));
  col = mix(col, uColors[2], smoothstep(-0.05, 0.3, m + 0.15 * sin(t + p.y * 2.0)));
  col = mix(col, uColors[3], smoothstep(0.08, 0.35, n));
  return col;
}
`,
};

/** Luminous ribbons drifting over a deep gradient, after the classic console wave. */
const wave: Scene = {
  id: 'wave',
  name: 'Wave',
  colors: ['#030a1f', '#123a85', '#4f8dff', '#d6e7ff'],
  base: '#06102b',
  speed: 0.35,
  resolution: 0.75,
  fragment: /* glsl */ `
// Wave: three ribbons of light at different depths, each twisting as it
// drifts over a softly lit swell in deep blue, with sparkles and a few
// out-of-focus motes. Rows a ribbon can't reach skip it.

// One ribbon: a band around a wavy center line whose width swings through
// zero, so it seems to twist in depth. A lit translucent sheet, strands
// inside, bright rims, a soft halo, light sweeping along it.
// px = blur in uv units.
float ribbon(vec2 uv, float t, float y0, float amp, float k, float w,
             float ph, float halfW, float strands, float px) {
  float x = uv.x;
  float c = y0 + amp * sin(k * x + w * t + ph)
          + amp * 0.4 * sin(2.1 * k * x - 0.6 * w * t + ph * 2.3);
  float h = halfW * sin(2.3 * x + 0.5 * w * t + ph * 3.1);
  float ah = abs(h);
  float d = uv.y - c;
  float ad = abs(d);
  float inside = smoothstep(ah + px, ah - px, ad);
  float edgeOn = 1.0 - ah / halfW;
  float sweep = 0.65 + 0.35 * sin(1.4 * x - 0.8 * w * t + ph * 1.7);
  // Across the sheet: lit toward one edge, as if curved.
  float s = clamp(d / (ah + px) * sign(h), -1.0, 1.0);
  float lit = 0.5 + 0.5 * s;
  float shade = 0.2 + 0.8 * lit * lit;
  float fill = inside * (0.26 + 0.7 * edgeOn * edgeOn) * shade;
  // Strands fan in and out as the ribbon flows; light runs along each.
  float sp = 2.0 * ah / strands;
  float u = (d + ah) / (sp + 1e-5);
  u += 0.18 * strands * sin(3.1 * x - w * t + ph) * (1.0 - s * s);
  float q = abs(fract(u + 0.5) - 0.5) * sp;
  float line = smoothstep(1.4 * px, 0.0, q) * clamp(sp / px * 0.3 - 1.0, 0.0, 1.0);
  line *= 0.55 + 0.45 * sin(5.0 * x - 1.6 * w * t + floor(u + 0.5) * 1.9);
  float de = abs(ad - ah) / px;
  float rim = 1.0 / (1.0 + de * de);
  float hz = max(ad - ah, 0.0) * 30.0;
  float halo = 0.12 / (1.0 + hz * hz);
  return (fill + line * inside * 0.6 * shade + rim * 0.75 + halo) * sweep;
}

vec3 scene(vec2 uv, float t) {
  float px = 1.0 / uResolution.y;
  // Deep blue, darker at the top.
  vec3 col = mix(uColors[0], uColors[1], smoothstep(0.6, -0.55, uv.y) * 0.75);
  // A broad swell below the ribbons, its crest catching light.
  float swell = -0.27 + 0.06 * sin(uv.x * 1.1 + t * 0.4) + 0.025 * sin(uv.x * 2.9 - t * 0.55);
  float under = uv.y - swell;
  float crest = under < 0.0 ? exp(under * 5.0) : exp(-under * under * 60.0);
  col += uColors[2] * 0.16 * crest * (0.75 + 0.25 * sin(uv.x * 1.7 - t * 0.35));

  vec3 lite = mix(uColors[2], uColors[3], 0.55);
  if (abs(uv.y + 0.04) < 0.2) {
    col += uColors[2] * 0.28 * ribbon(uv, t, -0.04, 0.05, 1.7, 0.55, 0.0, 0.045, 8.0, 2.5 * px);
  }
  if (abs(uv.y + 0.22) < 0.32) {
    col += lite * 0.7 * ribbon(uv, t, -0.22, 0.08, 1.8, 0.7, 2.1, 0.1, 14.0, px);
  }
  if (uv.y < -0.1) {
    col += mix(uColors[2], lite, 0.4) * 0.55 * ribbon(uv, t, -0.43, 0.1, 1.2, 0.5, 4.3, 0.16, 10.0, 9.0 * px);
  }

  // Sparkles drifting with the flow, gathering near the ribbons.
  vec2 p = uv * 26.0 + vec2(t * 0.6, t * 0.12);
  float h = hash01(p);
  vec2 o = vec2(fract(h * 13.7), fract(h * 71.3)) * 0.6 + 0.2;
  float dd = length(fract(p) - o);
  float tw = 0.5 + 0.5 * sin(t * (1.5 + 2.0 * fract(h * 7.1)) + h * 40.0);
  float r = 0.045 + 0.05 * fract(h * 3.3);
  float spark = step(0.78, h) * tw * smoothstep(r, 0.0, dd);
  // Out-of-focus motes, close to the eye.
  vec2 b = uv * 5.0 + vec2(t * 0.25, -t * 0.05);
  float bh = hash01(b + 57.0);
  vec2 bo = vec2(fract(bh * 13.7), fract(bh * 71.3)) * 0.5 + 0.25;
  float bd = length(fract(b) - bo);
  float bokeh = step(0.6, bh) * smoothstep(0.17, 0.09, bd) * (0.4 + 0.6 * fract(bh * 5.1));
  float band = 0.15 + 0.85 * exp(-under * under * 10.0);
  col += (uColors[3] * spark * 0.6 + uColors[2] * bokeh * 0.09) * band;

  col *= 1.0 - 0.3 * dot(uv * vec2(0.55, 1.0), uv * vec2(0.55, 1.0));
  return col;
}
`,
};

/**
 * Northern lights: curtains of light hang over a night sky, their lower
 * edges bright and sharp, fading upward, swaying slowly.
 */
const aurora: Scene = {
  id: 'aurora',
  name: 'Aurora',
  colors: ['#02050b', '#08141f', '#3ed6a6', '#8d7ce0'],
  base: '#03070d',
  speed: 0.25,
  resolution: 0.4,
  fragment: /* glsl */ `
// Sine-like waves from two parabolas (cheaper than sin on weak GPUs);
// p is in turns. wave1 is about sin(2*pi*p), wave2 adds the cosine.
float wave1(float p) {
  float q = fract(p) * 2.0 - 1.0;
  return 4.0 * q * (abs(q) - 1.0);
}

vec2 wave2(float p) {
  vec2 q = fract(vec2(p, p + 0.25)) * 2.0 - 1.0;
  return 4.0 * q * (abs(q) - 1.0);
}

// A curtain of light seen from below: a ribbon that folds back and forth.
// Where a fold turns edge-on there is more ribbon over the same stretch of
// sky, so the light is brighter and its rays, which belong to the ribbon,
// bunch together. wave bends the lower edge, lit is how bright this
// stretch is, fine > 0 adds thin streaks from a second lookup (otherwise
// cheaper streaks from a wave). Returns (glow, lower border).
vec2 curtain(vec2 uv, float t, float seed, float height, float wave,
             float lit, float fine) {
  float x = uv.x + seed;
  vec2 f = wave2(0.414 * x - 0.019 * t + 0.16 * seed + 0.48 * wave);
  float s = x - 0.19 * f.x;        // position along the ribbon
  float fold = 1.0 - 0.5 * f.y;    // how much ribbon lies over this x
  float d = uv.y - (height + 0.17 * wave + 0.045 * f.x);
  if (d < -0.16 || lit < 0.002) return vec2(0.0);
  float n = noiseFast(vec2(8.0 * s + 0.3 * t, 0.5 * d + seed - 0.12 * t));
  float rays;
  if (fine > 0.0) {
    float m = noiseFast(vec2(27.0 * s - 0.2 * t, 0.12 * d + seed + 0.05 * t));
    rays = smoothstep(-0.2, 0.45, n)
      * (1.0 - fine + fine * 1.5 * smoothstep(-0.35, 0.35, m));
  } else {
    rays = smoothstep(-0.1, 0.45, n)
      * (0.55 + 0.45 * wave1(3.1 * s + 1.6 * n - 0.02 * t));
  }
  // One exp serves both sides: a slow fade above the edge, a sharp one below.
  float e = exp(d > 0.0 ? -3.0 * d : 34.0 * d);
  float e3 = d > 0.0 ? e : 1.0;
  float e12 = e3 * e3;
  e12 *= e12;
  float k = (d > 0.0 ? 1.0 : e) * (0.08 + 0.92 * rays) * lit * fold;
  return vec2((0.55 * e12 + 0.45 * e3) * k, k * e12 * e12 * e12);
}

vec3 scene(vec2 uv, float t) {
  // Night sky, with a faint teal haze low down.
  vec3 col = mix(uColors[1] + 0.03 * uColors[2], uColors[0],
                 smoothstep(-0.7, 0.1, uv.y));

  // The band crosses the sky at a slight angle, rising to the right.
  const float C = 0.98006658, S = 0.19866933; // cos, sin of 0.2
  vec2 r = vec2(C * uv.x - S * uv.y, S * uv.x + C * uv.y);
  // The arcs run roughly parallel, both bent by one slow wave, and mostly
  // take turns being lit.
  float wave = noiseFast(vec2(1.1 * r.x + 0.05 * t, -0.03 * t));
  float lit = noiseFast(vec2(0.9 * r.x - 0.05 * t, 3.7));
  float la = clamp(0.55 + 1.4 * lit, 0.12, 1.0);
  float lb = clamp(0.6 - 1.1 * lit, 0.12, 1.0);
  vec2 a = curtain(r, t, 0.0, -0.1, wave, la, 0.5);
  vec2 b = curtain(r * vec2(0.75, 1.0), t * 0.8, 7.3, 0.06, -0.3 - 0.8 * wave, lb, 0.0);

  // Teal low, violet high; where the arc rises the violet starts higher.
  float high = smoothstep(0.0, 0.55, r.y + 0.12 - 0.15 * wave);
  float glow = a.x + 0.55 * b.x;
  // Bright folds saturate softly instead of clipping.
  col += mix(uColors[2], uColors[3], high) * glow * (1.8 / (1.0 + 0.35 * glow));
  // The lower border is a little whiter where it is brightest.
  col += (uColors[2] + 0.3) * (a.y + 0.55 * b.y) * 0.12;

  if (uv.y > -0.1 && glow < 1.0) {
    // Stars: a soft round point in a few cells, twinkling slowly.
    vec2 grid = uv * 150.0;
    uvec2 c = uvec2(ivec2(floor(grid)) + 4096);
    uint h = c.x * 0x27d4eb2du ^ c.y * 0x165667b1u;
    h ^= h >> 15u;
    h *= 0x2c1b3c6du;
    h ^= h >> 13u;
    if (h > 4279000000u) {
      vec2 o = fract(grid) - 0.5;
      float star = smoothstep(0.16, 0.0, dot(o, o))
        * min(uv.y * 2.0 + 0.2, 1.0)
        * (0.7 + 0.3 * wave1(0.14 * t + float(h & 1023u) / 1024.0));
      col += star * 0.3 * (1.0 - glow);
    }
  }

  col *= 1.0 - 0.35 * dot(uv * vec2(0.55, 1.0), uv * vec2(0.55, 1.0));
  return col;
}
`,
};

/**
 * Satin in morning light: slow folds of pale cloth, ice-blue in the
 * shadows and faintly warm where the light catches them.
 */
const silk: Scene = {
  id: 'silk',
  name: 'Silk',
  colors: ['#9ab4c8', '#dce6ee', '#fcfdfe', '#efb497'],
  base: '#e2eaf0',
  speed: 0.2,
  resolution: 0.33,
  fragment: /* glsl */ `
// Silk: a warped sine height field. The slope is analytic: the sines'
// derivatives are exact cosines, and the warp's noise comes with its own
// exact gradient (noiseD). Until 2026-10-20 the warp read the baked noise
// texture and took its slope from dFdx/dFdy: bilinear filtering kinks at
// every texel and the derivatives are constant per 2x2 pixel block, so the
// lighting showed straight vertical and horizontal lines.

// noise() with its gradient: x, and d/dp in yz.
vec3 noiseD(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = gradient(i), gb = gradient(i + ivec2(1, 0));
  vec2 gc = gradient(i + ivec2(0, 1)), gd = gradient(i + ivec2(1, 1));
  float va = dot(ga, f), vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0)), vd = dot(gd, f - vec2(1.0, 1.0));
  float k = va - vb - vc + vd;
  float value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k;
  vec2 grad = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
    + du * (u.yx * k + vec2(vb, vc) - va);
  return vec3(value, grad);
}

vec3 scene(vec2 uv, float t) {
  vec2 p = uv * 2.1;
  vec2 q = 0.6 * p;
  vec3 n1 = noiseD(q + vec2(0.0, 0.1 * t));
  vec3 n2 = noiseD(q + vec2(4.3, -0.08 * t));
  vec2 nz = vec2(n1.x, n2.x);
  vec2 w = p + 0.38 * nz;
  // d(w)/d(p) = I + 0.38 * d(nz)/d(p), with q = 0.6 p.
  vec2 nzx = 0.6 * vec2(n1.y, n2.y), nzy = 0.6 * vec2(n1.z, n2.z);
  mat2 J = mat2(1.0 + 0.38 * nzx.x, 0.38 * nzx.y,
                0.38 * nzy.x, 1.0 + 0.38 * nzy.y);

  const vec2 K1 = vec2(2.4, 1.6), K2 = vec2(-1.0, 2.2), K3 = vec2(4.4, 2.6);
  float a1 = dot(K1, w) + 0.3 * t;
  float a2 = dot(K2, w) - 0.22 * t;
  float a3 = dot(K3, w) + 0.17 * t;
  // Gradient with respect to w, then through the warp to p.
  vec2 gw = 0.7 * cos(a1) * K1 + 0.22 * cos(a2) * K2 + 0.08 * cos(a3) * K3;
  vec2 slope = vec2(dot(gw, J[0]), dot(gw, J[1]));

  vec3 n = normalize(vec3(-0.8 * slope, 1.0));
  const vec3 sun = vec3(-0.55, 0.5, 0.55) * 1.0814761;
  const vec3 halfv = vec3(-0.3331, 0.3028, 0.8930);

  float diffuse = clamp(dot(n, sun), 0.0, 1.0);
  float s = clamp(dot(n, halfv), 0.0, 1.0);
  s *= s; s *= s; s *= s;               // ^8
  float sheen = s * s * s;              // ^24

  vec3 col = mix(uColors[0], uColors[1], smoothstep(0.05, 0.72, diffuse));
  col = mix(col, uColors[2], smoothstep(0.6, 0.95, diffuse));
  col = mix(col, uColors[3], 0.42 * smoothstep(0.35, 0.9, diffuse) * smoothstep(-0.7, 0.7, uv.x - uv.y));
  col += 0.12 * sheen;
  vec2 v = uv * vec2(0.6, 1.0);
  col *= 1.0 - 0.12 * dot(v, v);
  return col;
}
`,
};
const lumen: Scene = {
  id: 'lumen',
  name: 'Lumen',
  colors: ['#030509', '#0c1622', '#ffd9a1', '#7fb8c9'],
  base: '#05080d',
  speed: 0.4,
  resolution: 0.5,
  fragment: /* glsl */ `
// Light through haze: shafts falling from an opening above into a dark
// room. They sway and breathe as if leaves moved across the opening, the
// haze rolls through them, and dust drifts and glints in the light.

vec3 scene(vec2 uv, float t) {
  vec3 col = mix(uColors[1], uColors[0], smoothstep(-0.6, 0.5, uv.y + 0.3 * uv.x));

  vec2 src = vec2(-0.38 + 0.03 * sin(0.11 * t), 0.78);
  vec2 rel = uv - src;
  float dist = length(rel);
  float ang = atan(rel.x, -rel.y);
  // Shafts: broad bands of angle that sway, widen and dim on their own.
  float shafts = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float sway = 0.08 * sin(0.21 * t + fi * 1.7) + 0.04 * sin(0.47 * t + fi * 4.1);
    float center = -0.05 + 0.24 * fi + sway;
    float width = 0.04 + 0.022 * sin(0.17 * t + fi * 2.3) + 0.012 * fi;
    float strength = 0.35 + 0.65 * smoothstep(-0.35, 0.4, noiseFast(vec2(fi * 3.7, 0.35 * t)));
    shafts += exp(-pow((ang - center) / width, 2.0)) * strength;
  }
  // Fine streaks within, like light through leaves, shimmering.
  float streak = 0.55 + 0.45 * noiseFast(vec2(ang * 40.0 + 0.4 * sin(0.3 * t), 0.5 * t));
  // Haze rolling through: thicker patches drift down and across.
  vec2 hq = uv * 2.2 + vec2(0.07 * t, 0.05 * t);
  float haze = smoothstep(-0.45, 0.5, fbmFast(hq + 0.5 * fbmFast(hq * 1.7 - 0.04 * t))) * 0.8 + 0.2;
  // Pulses of brighter air travelling down each shaft.
  float flow = 0.8 + 0.2 * noiseFast(vec2(ang * 6.0, dist * 4.0 - 0.6 * t));
  float fall = exp(-dist * 0.75);
  float light = shafts * streak * haze * flow * fall;
  vec3 beam = mix(uColors[3], uColors[2], smoothstep(0.2, 1.0, shafts));
  col += beam * light * 1.6;
  // A soft bloom near the opening, breathing with the light.
  float breathe = 0.85 + 0.15 * sin(0.33 * t);
  col += (uColors[2] * 0.5 * exp(-dist * 3.5) + vec3(1.0, 0.95, 0.85) * 0.5 * exp(-dist * 14.0)) * breathe;

  // Dust in three depths: specks that wander, turn and glint in the light.
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float sc = fk == 0.0 ? 60.0 : fk == 1.0 ? 32.0 : 16.0;
    vec2 g = uv * sc + vec2(0.18 * t * (0.6 + 0.4 * fk) * (k == 1 ? -1.0 : 1.0), -0.12 * t * (0.5 + 0.3 * fk));
    for (int y = 0; y <= 1; y++) {
      vec2 cell = floor(g) + vec2(0.0, float(y) * (fract(g.y) < 0.5 ? -1.0 : 1.0));
      float h = hash01(cell + fk * 9.0);
      if (h > 0.4) continue;
      vec2 c = cell + 0.5 + 0.4 * vec2(sin(t * (0.5 + h) + h * 20.0), cos(t * (0.45 + h) + h * 13.0));
      float d = length(g - c);
      float size = fk == 0.0 ? 0.07 : fk == 1.0 ? 0.1 : 0.16;
      float soft = fk == 2.0 ? 0.6 : 0.0;
      float speck = smoothstep(size, size * soft, d) * (0.4 + 0.6 * pow(0.5 + 0.5 * sin(t * (1.2 + h) + h * 30.0), 2.0));
      col += uColors[2] * speck * light * (fk == 0.0 ? 1.6 : fk == 1.0 ? 2.2 : 1.4);
    }
  }
  // A faint floor catching the light far below.
  col += uColors[2] * 0.06 * smoothstep(-0.2, -0.5, uv.y) * shafts * haze;
  return col;
}
`,
};

const contour: Scene = {
  id: 'contour',
  name: 'Contour',
  colors: ['#f4f1ea', '#dfe7ec', '#3d5468', '#e9b99c'],
  base: '#f1eee7',
  speed: 0.12,
  // Hairlines need more pixels than the soft scenes: the screen's
  // density, capped at 1.5 (at 2 the lines look the same and the frame
  // costs ~75 MB more graphics memory on a 2x screen).
  resolution: Math.min(globalThis.devicePixelRatio || 1, 1.5),
  fragment: /* glsl */ `
// A topographic map whose land slowly reshapes: contour lines flow, merge
// and part; every fifth line is drawn bolder, as on a real map. Drawn at
// the screen's pixel density, so the lines are true hairlines.
//
// Cost: thin lines need land that is smooth to the second derivative
// (a kink in the slope shows as a kink in every line), so the large shapes
// use exact gradient noise. Its lattice hash is float-only (no integer
// multiplies, no trig), all four corners at once. The finest octave is
// small enough on screen to come from the prelude's noise texture, read
// with a cubic B-spline (still smooth; the filter's sub-texel steps are
// far below a pixel at that scale).

// One random number in [0, 1) for each corner of the cell at i.
vec4 corners(vec2 i) {
  vec2 a = fract((i.x + vec2(0.0, 1.0)) * 0.1031);
  vec2 b = fract((i.y + vec2(0.0, 1.0)) * 0.1137);
  vec4 c = (a * 17.31 + 5.0).xyxy + b.xxyy * (a * 31.1 + 13.73).xyxy;
  return fract(c * c * 1.371);
}

// Blends the corners' ramps; gradients (gx, gy) lie in -0.5..0.5.
float blend(vec2 f, vec4 gx, vec4 gy) {
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec4 d = gx * (f.x - vec4(0.0, 1.0, 0.0, 1.0)) + gy * (f.y - vec4(0.0, 0.0, 1.0, 1.0));
  vec2 m = mix(d.xz, d.yw, u.x);
  return mix(m.x, m.y, u.y);
}

// Gradient noise, scaled to the spread of the prelude's (about +-0.7).
float landNoise(vec2 p) {
  vec2 i = floor(p);
  vec4 s = corners(i);
  return 2.35 * blend(p - i, s - 0.5, fract(s * 91.7) - 0.5);
}

// Two independent noises from one set of corner hashes, for the warp.
vec2 landNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec4 s = corners(i);
  return 2.35 * vec2(blend(f, s - 0.5, fract(s * 91.7) - 0.5),
                     blend(f, fract(s * 53.3) - 0.5, fract(s * 17.9) - 0.5));
}

// The prelude's noise texture (16 texels per cell, 512 texels, origin 16
// cells) read with a cubic B-spline from four bilinear fetches.
float textureNoiseSmooth(vec2 p) {
  vec2 x = (p + 16.0) * 16.0 - 0.5;
  vec2 i = floor(x);
  vec2 f = x - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = 1.0 - g0;
  vec2 c0 = (i - 0.5 + w1 / g0) * (1.0 / 512.0);
  vec2 c1 = (i + 1.5 + w3 / g1) * (1.0 / 512.0);
  return g0.y * (g0.x * texture(uNoise, c0).r + g1.x * texture(uNoise, vec2(c1.x, c0.y)).r)
       + g1.y * (g0.x * texture(uNoise, vec2(c0.x, c1.y)).r + g1.x * texture(uNoise, c1).r);
}

float terrain(vec2 p, float t) {
  vec2 a = p * 1.1 + vec2(0.05 * t, -0.03 * t);
  vec2 b = p * 1.4 + vec2(-0.04 * t, 0.025 * t) + 7.0;
  a += 0.4 * landNoise2(b);
  return 0.7 * landNoise(a) + 0.32 * landNoise(a * 2.1 + 1.7)
       + 0.1 * textureNoiseSmooth(a * 4.3 + 5.1);
}

vec3 scene(vec2 uv, float t) {
  float h = terrain(uv, t);
  // Paper, tinted cool in the valleys and warm on the heights.
  vec3 col = uColors[0];
  col = mix(col, uColors[1], 0.55 * smoothstep(0.0, -0.4, h));
  col = mix(col, uColors[3], 0.35 * smoothstep(0.05, 0.45, h));
  // Relief: slopes facing the light from the upper left a touch lighter,
  // the far side a touch darker, as on a well-made survey map.
  vec2 dh = vec2(dFdx(h), dFdy(h));
  float relief = clamp(dot(dh * uResolution.y, vec2(0.6, -0.8)) * 0.06, -0.06, 0.06);
  col *= 1.0 - relief;

  // Lines along whole values of f, sized in pixels (scaled with density so
  // they look the same on any screen); one derivative serves both kinds.
  float px = max(uResolution.y / 900.0, 1.0);
  float f = h * 15.0;
  float w = max(15.0 * (abs(dh.x) + abs(dh.y)), 1e-5);
  float dMinor = abs(fract(f + 0.5) - 0.5) / w;
  float dIndex = abs(fract(f * 0.2 + 0.5) - 0.5) * 5.0 / w;
  float minor = 1.0 - smoothstep(0.5 * px - 0.5, 0.5 * px + 0.5, dMinor);
  float index = 1.0 - smoothstep(1.1 * px - 0.5, 1.1 * px + 0.5, dIndex);
  float ink = max(minor * 0.42, index * 0.78);
  col = mix(col, uColors[2], ink);
  // A little paper grain.
  col *= 0.985 + 0.03 * noiseFast(uv * 260.0);
  return col;
}
`,
};

const clouds: Scene = {
  id: 'clouds',
  name: 'Clouds',
  colors: ['#08507a', '#8fc0da', '#7685b0', '#e2e6ef'],
  base: '#b9c2d6',
  speed: 0.35,
  resolution: 0.33,
  fragment: /* glsl */ `
// Clouds: skimming over a sea of soft cumulus under a clear sky.
// The deck is a stack of camera-facing slices (volumetric billboards)
// that drift toward the viewer and recycle at the back. Each slice is a
// 2D noise field minus a height ramp, so its iso-contour makes round,
// bumpy puff tops; near slices are big and blurry, far ones small and
// crisp. Light falls from above: a slice is bright where it thins out
// just above (one extra fetch), and lower and thinner parts show the
// periwinkle shade. Composited front to back with an early exit.

const float HZ = 0.19;    // horizon height on screen
const int N = 9;          // slices
const float DZ = 0.42;    // slice spacing (world units)
const float FREQ = 2.4;   // noise cells per world unit
const float WRAP = 32.0;  // noise texture period, in cells

vec3 scene(vec2 uv, float t) {
  float ry = uv.y - HZ;
  vec3 haze = mix(uColors[3], uColors[1], 0.12);

  float g = clamp(ry / 0.33, 0.0, 1.0);
  vec3 bg = ry > 0.0
    ? mix(uColors[1], uColors[0], pow(g, 0.6))
    : mix(haze, uColors[2], clamp(-ry * 1.6, 0.0, 1.0));
  float camZ = 0.25 * t / DZ;               // in slices
  if (ry > 0.0) {
    // Faint high wisps: a soft layer far above, seen in perspective.
    vec2 w = vec2(uv.x, 1.0) / (ry + 0.3);
    w.y += mod(camZ * 0.15, WRAP);
    float m = noiseFast(w * 1.4 + vec2(5.0, 0.0))
      + 0.5 * noiseFast(w * 3.1 + vec2(mod(0.03 * t, WRAP), 9.0));
    bg = mix(bg, haze, smoothstep(0.05, 0.65, m) * 0.18 * smoothstep(0.02, 0.15, ry));
    // The distant deck's bumpy edge, where no slice reaches.
    if (ry < 0.03) {
      float edge = 0.014 * (noiseFast(vec2(uv.x * 9.0 + mod(0.009 * t, WRAP), 17.0)) + 0.55);
      bg = mix(bg, mix(haze, uColors[2], 0.15), smoothstep(edge + 0.004, edge - 0.004, ry));
    }
  }
  bg = mix(bg, haze, exp(-abs(ry) * 45.0) * 0.55);

  float base = floor(camZ);
  float frac = camZ - base;
  float camX = mod(0.09 * t, WRAP);         // in noise cells
  vec2 evolve = mod(vec2(0.05, 0.07) * t, WRAP);
  float far = float(N) * DZ;

  vec3 col = vec3(0.0);
  float T = 1.0;
  for (int k = 0; k < N; k++) {
    float fk = float(k);
    float z = (fk + 1.0 - frac) * DZ;
    float wy = ry * z;                       // world height (camera at 0)
    float ramp = (-0.03 - wy) * 2.2 - max(wy, 0.0) * (2.0 + 3.0 / z);
    if (ramp < -1.1) continue;               // no cloud this high
    float idx = mod(base + fk + 1.0, 64.0);
    vec2 q = vec2(uv.x * z, wy) * FREQ + vec2(camX, 0.0) + idx * vec2(7.31, 3.77);
    float n = noiseFast(q) + 0.5 * noiseFast(q * 2.1 + vec2(0.0, evolve.x));
    if (n + ramp < -0.3) continue;           // the fine octave can't reach
    n += (0.14 + 0.14 * smoothstep(1.2, 3.0, z)) * noiseFast(q * 4.3 - vec2(evolve.y, 0.0));
    float D = n + ramp;
    if (D <= 0.0) continue;
    float fade = smoothstep(0.0, 0.5, z) * smoothstep(far, far - 1.2, z);
    float a = (1.0 - exp(-D * 4.0)) * fade;
    float up = noiseFast(q + vec2(0.0, 0.25));
    float sun = clamp((n - up) * 1.8 + 0.5, 0.0, 1.0);
    float lit = sun * (0.15 + 0.85 * smoothstep(-0.5, 0.0, wy)) * smoothstep(-0.45, 0.35, n);
    vec3 c = mix(uColors[2], uColors[3], 0.12 + 0.88 * lit);
    c = mix(c, haze, (1.0 - exp(-z * 0.35)) * 0.7);
    col += T * a * c;
    T *= 1.0 - a;
    if (T < 0.02) break;
  }
  return col + T * bg;
}
`,
};

const topology: Scene = {
  id: 'topology',
  name: 'Topology',
  colors: ['#002222', '#89964e', '#c9d48a', '#5c7a4c'],
  base: '#002222',
  speed: 0.075,
  // Screen density, so the hairlines stay smooth on a 2x display.
  resolution: Math.min(globalThis.devicePixelRatio || 1, 1.5),
  fragment: /* glsl */ `
// Topology: fine silk threads streaming along a slowly drifting flow.
// Threads are level lines of a smooth stream function, so they follow the
// flow and never cross within a layer. A monotonic warp across the flow
// bunches them into bright bundles with dark gaps between. Two layers at
// slightly different angles read as loose fibres laid over each other.
//
// Drawn at the screen's density (hairlines need real pixels), so the
// noise is cheap: gradient noise with a float-only lattice hash (no
// integer math, no trig), all four corners at once. Thin lines need
// noise that is smooth in its slope, so no texture noise here.

// One random number in [0, 1) for each corner of the cell at i. The
// offset keeps the screen away from cell 0, where this hash is weakest.
vec4 corners(vec2 i) {
  i += vec2(101.0, 43.0);
  vec2 a = fract((i.x + vec2(0.0, 1.0)) * 0.1031);
  vec2 b = fract((i.y + vec2(0.0, 1.0)) * 0.1137);
  vec4 c = (a * 17.31 + 5.0).xyxy + b.xxyy * (a * 31.1 + 13.73).xyxy;
  return fract(c * c * 1.371);
}

// Gradient noise, about +-0.7 like the prelude's.
float flowNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec4 s = corners(i);
  vec4 gx = s - 0.5;
  vec4 gy = fract(s * 91.7) - 0.5;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec4 d = gx * (f.x - vec4(0.0, 1.0, 0.0, 1.0)) + gy * (f.y - vec4(0.0, 0.0, 1.0, 1.0));
  vec2 m = mix(d.xz, d.yw, u.x);
  return 2.35 * mix(m.x, m.y, u.y);
}

// The same noise with its analytic gradient: (value, d/dx, d/dy).
vec3 flowNoiseGrad(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec4 s = corners(i);
  vec4 gx = s - 0.5;
  vec4 gy = fract(s * 91.7) - 0.5;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec4 d = gx * (f.x - vec4(0.0, 1.0, 0.0, 1.0)) + gy * (f.y - vec4(0.0, 0.0, 1.0, 1.0));
  float k = d.x - d.y - d.z + d.w;
  float v = d.x + (d.y - d.x) * u.x + (d.z - d.x) * u.y + k * u.x * u.y;
  vec2 kg = vec2(gx.x - gx.y - gx.z + gx.w, gy.x - gy.y - gy.z + gy.w);
  vec2 g = vec2(gx.x, gy.x) + u.x * vec2(gx.y - gx.x, gy.y - gy.x)
         + u.y * vec2(gx.z - gx.x, gy.z - gy.x) + u.x * u.y * kg
         + du * vec2(d.y - d.x + k * u.y, d.z - d.x + k * u.x);
  return 2.35 * vec3(v, g);
}

float stream(vec2 p, float t) {
  vec2 q = p * vec2(0.38, 0.9);
  float w = 1.3 * flowNoise(q * 0.6 + vec2(0.04 * t, 3.7));
  float n1 = flowNoise(q + vec2(-0.1 * t, 0.02 * t) + w);
  return p.y + 0.42 * n1;
}

// Threads crowd where this warp is steep and part where it is flat. The
// noise is sampled rotated against its lattice, so bundles are unevenly
// spaced, and drifts along the flow. Returns (warped s, crowding).
vec2 bunch(float s, float k, float x, float t, float o) {
  float u = s * k + o;
  vec3 n = flowNoiseGrad(vec2(0.8 * u + 0.2 * x - 0.05 * t, 0.6 * u - 0.25 * x + 0.04 * t));
  return vec2(s + (0.7 / k) * n.x, 1.0 + 0.7 * dot(n.yz, vec2(0.8, 0.6)));
}

// Brightness of thread id: its own level, shimmering slowly along it;
// crowded threads glow more.
float level(float id, float crowd, float x, float t, float seed) {
  float h = fract(id * 0.6180339 + seed);
  float h2 = fract(id * 0.7548777 + seed);
  float l = (0.25 + 0.75 * h) * crowd * crowd;
  return l * (0.65 + 0.35 * sin(x * (1.5 + 3.0 * h2) - t * (0.5 + 0.5 * h) + 6.2832 * h2));
}

// Hairlines on the integers of b.x * n. The two nearest threads are
// summed, so close threads never leave a seam between them. hw is the half
// width in canvas pixels, with a smooth 1.5 px edge; threads closer than
// about 2 px fade to their average cover, which avoids moire.
float strands(vec2 b, float n, float gs, float hw, float x, float t, float seed) {
  float f = b.x * n;
  float crowd = max(b.y, 0.05);
  float w = gs * n * crowd;  // threads per pixel across the flow
  float id = floor(f + 0.5);
  float fr = f - id;
  float l1 = level(id, crowd, x, t, seed);
  float l2 = level(id + (fr < 0.0 ? -1.0 : 1.0), crowd, x, t, seed);
  float lines = (1.0 - smoothstep(hw - 0.75, hw + 0.75, abs(fr) / w)) * l1
              + (1.0 - smoothstep(hw - 0.75, hw + 0.75, (1.0 - abs(fr)) / w)) * l2;
  return mix(lines, hw * w * (l1 + l2), smoothstep(0.45, 0.8, w));
}

vec3 scene(vec2 uv, float t) {
  float s = stream(uv, t);
  float gs = length(vec2(dFdx(s), dFdy(s)));  // smooth: varies over many pixels
  float hw = 0.55 * uResolution.y / 900.0;    // threads about 1.1 CSS px wide
  float a = strands(bunch(s, 14.0, uv.x, t, 0.0), 220.0, gs, hw, uv.x, t, 0.0);
  float b = strands(bunch(s + 0.013, 9.0, uv.x, t, 17.0), 150.0, gs, hw, uv.x, t, 0.37);
  // The far layer in a cooler, dimmer thread; where both crowd, a pale glow.
  vec3 col = mix(uColors[0], uColors[3], clamp(b, 0.0, 1.0));
  col = mix(col, uColors[1], clamp(a, 0.0, 1.0));
  col += uColors[2] * max(a + 0.6 * b - 0.9, 0.0) * 0.4;
  // A touch darker behind the clock and widgets.
  col *= 1.0 - 0.14 * exp(-dot(uv * vec2(1.4, 2.6), uv * vec2(1.4, 2.6)));
  return col;
}
`,
};

/** Canopy's lattice of points: columns across, rows into the distance. */
const CANOPY_ACROSS = 240;
const CANOPY_DEEP = 150;

const CANOPY_VERTEX = /* glsl */ `
// Canopy: a sheet of points of light on long slow swells, seen from just
// above it and close, like a macro photograph: the points in focus are
// round and sharp, the ones nearer and farther are wider, fainter discs,
// and where a swell is seen edge-on its points pile up into a glowing
// line. Most points are a dim blue that brightens on the slopes facing
// the light; a few, in slowly drifting patches, take the accent colours.
// Each point is a small square placed here from gl_VertexID (the first
// six vertices are the dark behind them all); the squares add up, so no
// depth is needed.
out vec2 vAt;      // inside the square: 1.0 at the point's own edge
out vec3 vColor;
out float vSoft;   // how much of the point is soft edge: 0 crisp, 1 all blur
out float vKind;   // 0 the dark behind, 1 a point

const int ACROSS = ${CANOPY_ACROSS};
const float GAP = 0.046;    // between points, world units
const float NEAR = 0.20;    // the first row, ahead of the camera
const float CAM_Y = 0.80;   // camera height above the sheet's middle
const float PITCH = 0.44;   // looking down, radians
const float ZOOM = 2.05;
const float FOCUS = 1.5;    // the middle of the distances in focus
const float SHARP = 0.2;    // how far from it (in 1/distance) stays sharp
const float BLUR = 0.046;   // blur per unit of 1/distance past that

uint pointHash(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16;
  return v.x ^ v.y;
}

float point01(ivec2 cell) {
  return float(pointHash(uvec2(cell + 32768)) >> 8) / 16777216.0;
}

// The sheet: long swells crossing each other, each moving its own way.
// Returns its slope along x and z, and its height.
vec3 sheet(vec2 p, float t) {
  vec4 a = vec4(0.190, 0.110, 0.060, 0.035);
  vec4 kx = vec4(1.15, -0.70, 2.60, 1.30);
  vec4 kz = vec4(0.55, 1.60, 1.10, -3.40);
  vec4 phase = p.x * kx + p.y * kz + t * vec4(0.21, -0.17, 0.26, -0.31)
    + vec4(0.0, 1.3, 4.0, 2.1);
  vec4 c = a * cos(phase);
  return vec3(dot(c, kx), dot(c, kz), dot(a, sin(phase)));
}

// Far away the rows crowd together on screen and every point is a wide
// blur, so most of them would only be painted over each other (measured:
// over a hundred layers deep at the far end). Points are thinned there
// instead: of every 2, 4, 8 or 16 along a line, one is kept, with the
// light of those it stands for, and the rest fade out as they recede, so
// none pops. 'rank' is how many times the point's index halves evenly
// (up to 'most'), 'level' how far the thinning has gone at its distance.
float thin(int index, float level, int most) {
  int rank = 0;
  for (int bit = 0; bit < most; bit++) {
    if ((index >> bit & 1) != 0) break;
    rank++;
  }
  float whole = floor(level);
  float part = level - whole;
  if (level >= float(most)) return rank == most ? exp2(float(most)) : 0.0;
  float alive = clamp(float(rank) + 1.0 - level, 0.0, 1.0);
  // Of all points, 2^-(whole+1) are fully alive here and as many again
  // are fading: scale so the light stays the same.
  return alive * exp2(whole + 1.0) / (2.0 - part);
}

void main() {
  int square = gl_VertexID / 6;
  int corner = gl_VertexID - square * 6;
  vec2 c = vec2(
    corner == 1 || corner == 2 || corner == 4 ? 1.0 : -1.0,
    corner == 2 || corner == 4 || corner == 5 ? 1.0 : -1.0);
  if (square == 0) {
    vKind = 0.0;
    vAt = c;
    vColor = vec3(0.0);
    vSoft = 0.0;
    gl_Position = vec4(c, 0.0, 1.0);
    return;
  }
  square -= 1;
  float t = uTime;
  float aspect = uResolution.x / uResolution.y;
  // The camera glides forward and sways a little. The lattice is fixed to
  // the world, so points pass under it; the rows drawn follow the camera.
  vec2 cam = vec2(0.25 * sin(t * 0.045), t * 0.035);
  ivec2 cell = ivec2(floor(cam / GAP))
    + ivec2(square % ACROSS - ACROSS / 2, square / ACROSS);
  vec2 p = vec2(cell) * GAP;
  vec3 wave = sheet(p, t);
  vec3 rel = vec3(p.x - cam.x, wave.z - CAM_Y, p.y - cam.y + NEAR);
  float cp = cos(PITCH), sp = sin(PITCH);
  vec3 v = vec3(rel.x, rel.y * cp + rel.z * sp, rel.z * cp - rel.y * sp);
  float z = max(v.z, 0.05);
  // Far points fade into the dark, and so do those passing the camera.
  float fade = smoothstep(5.6, 2.6, z) * smoothstep(0.25, 0.5, z);
  // Rows thin out first (they crowd soonest), then columns.
  float rows = clamp((z - 1.7) * 2.4, 0.0, 2.0) + clamp((z - 2.6) * 1.2, 0.0, 2.0);
  float columns = clamp((z - 2.6) * 1.1, 0.0, 2.0);
  fade *= thin(cell.y, rows, 4) * thin(cell.x, columns, 2);
  if (fade <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }

  // How lit the point is: the sheet's slope toward the light.
  float lit = clamp(0.5 + 0.9 * wave.x - 0.5 * wave.y, 0.0, 1.0);
  lit = lit * lit * (3.0 - 2.0 * lit);
  vec3 col = mix(uColors[2] * vec3(0.30, 0.50, 0.72), uColors[2], lit);
  col = mix(col, uColors[3], 0.35 * smoothstep(0.8, 1.0, lit));
  float gain = 0.42 + 0.80 * lit * lit;

  // A few points take the accent colours: a sprinkle everywhere, more in
  // patches that drift slowly across the sheet.
  float zone = 0.5 + 0.5
    * sin(p.x * 1.9 + 1.0 + 0.8 * sin(p.y * 1.3 - t * 0.05))
    * sin(p.y * 1.2 - 0.6 + t * 0.04);
  if (point01(cell) < 0.022 + 0.20 * smoothstep(0.70, 1.0, zone)) {
    float pick = point01(cell + 911);
    col = uColors[1];
    if (pick > 0.62) col = mix(uColors[1], uColors[2], 0.45) * vec3(1.15, 0.8, 1.3);
    if (pick > 0.86) col = vec3(1.0, 0.78, 0.30);
    gain = 1.05 + 0.5 * lit;
  }

  // Focus: sharp over a band of distances around FOCUS; past it a wider
  // disc with the same light spread over it. In front the blur would grow
  // fast, so it is held back and the near points stay round.
  float r0 = 0.235 * GAP * ZOOM / z;
  float off = 1.0 / z - 1.0 / FOCUS;
  float coc = BLUR * ZOOM * max(abs(off) - SHARP, 0.0) * (off > 0.0 ? 0.5 : 1.0);
  float px = 2.0 / uResolution.y;
  float r = max(r0 + coc, 0.75 * px);
  float energy = (r0 * r0) / (r * r);
  vColor = col * gain * mix(energy, 1.0, 0.02) * fade * 0.8;
  vSoft = clamp((coc + 1.5 * px) / r, 0.0, 1.0);
  vKind = 1.0;
  // The square: room for the glow around a sharp point, less for a blur.
  float reach = mix(1.5, 1.3, vSoft);
  vAt = c * reach;
  vec2 at = vec2(v.x / aspect, v.y) * ZOOM / z + vec2(0.0, 0.10);
  gl_Position = vec4(at + c * reach * r * vec2(1.0 / aspect, 1.0), 0.0, 1.0);
}
`;

const canopy: Scene = {
  id: 'canopy',
  name: 'Canopy',
  colors: ['#03040c', '#ff3ea5', '#2bb6ff', '#d8f4ff'],
  base: '#03040c',
  speed: 0.45,
  resolution: 1,
  mesh: {
    vertex: CANOPY_VERTEX,
    vertices: (CANOPY_ACROSS * CANOPY_DEEP + 1) * 6,
    glow: true,
  },
  fragment: /* glsl */ `
in vec2 vAt;
in vec3 vColor;
in float vSoft;
in float vKind;

void main() {
  if (vKind < 0.5) {
    // The dark behind the points: a little of the near colour low down,
    // two faint clouds far off, and still grain.
    vec3 c = uColors[2] * vec3(0.010, 0.022, 0.050) * smoothstep(1.2, -0.8, vAt.y);
    vec2 a = vAt - vec2(-0.45, 0.78);
    vec2 b = vAt - vec2(0.55, 0.9);
    c += uColors[1] * 0.035 * exp(-dot(a, a) * 5.0);
    c += uColors[2] * 0.045 * exp(-dot(b, b) * 3.0);
    c += 0.012 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    outColor = vec4(c, 1.0);
    return;
  }
  float d = length(vAt);
  // The point itself, its edge as soft as its blur, and a faint glow.
  float disc = 1.0 - smoothstep(1.0 - vSoft, 1.0 + 0.35 * vSoft, d);
  float glow = 0.22 * exp(-d * d * 2.6);
  outColor = vec4(vColor * (disc + glow), 1.0);
}
`,
};

const convergence: Scene = {
  id: 'convergence',
  name: 'Convergence',
  colors: ['#03070c', '#10a8c0', '#fff0d0', '#ff7a2e'],
  base: '#03070c',
  speed: 0.7,
  resolution: 0.35,
  fragment: /* glsl */ `
// Convergence: three soft streams of light cross the screen in a rotated,
// slowly flowing field. Each stream is split like light through a prism
// edge: teal leading, amber trailing, a warm white where they overlap.
vec3 scene(vec2 uv, float t) {
  // Rotate so streams climb from bottom-left to top-right (~33 deg).
  const vec2 R = vec2(0.839, 0.545);
  vec2 p = vec2(R.x * uv.x + R.y * uv.y, R.x * uv.y - R.y * uv.x);

  // Wave field: one main S-curve plus a slower swell that also depends on
  // p.y, so each stream bends a little differently and the field breathes.
  const float k = 5.6;
  float ph = k * p.x + 0.21 * t;
  float a1 = 0.085 + 0.018 * sin(0.09 * t + 1.6 * p.y);
  float ph2 = 2.3 * p.x - 1.7 * p.y - 0.12 * t;
  float w = a1 * sin(ph) + 0.035 * sin(ph2);
  float dw = a1 * k * cos(ph) + 0.08 * cos(ph2);

  // Signed distance across the nearest stream, in screen units. The
  // streams drift downward; whole steps of the drift are kept apart so v
  // stays small and exact on long-lived tabs.
  const float S = 0.52; // spacing between streams
  float drift = 0.03 / S * t;
  float steps = floor(drift);
  float v = p.y - w + (drift - steps) * S;
  float cell = floor(v / S + 0.5);
  float d = (v - cell * S) * inversesqrt(1.0 + dw * dw);
  cell += steps; // stable id per stream, for its brightness

  // Prism split: the same soft-shouldered stream, shifted up for the teal
  // copy and down for the amber copy; they overlap in the core.
  vec2 e = vec2(d - 0.022, d + 0.02) * 17.0;
  e *= e;
  vec2 lobe = exp(-e * e); // flat-topped: x = teal, y = amber
  float halo = exp(-d * d * 60.0);

  // Brightness drifts along each stream; the centre stays calmer for the
  // clock.
  float along = 0.72 + 0.28 * sin(1.2 * p.x - 0.15 * t + 2.3 * cell);
  float calm = 0.45 + 0.55 * smoothstep(0.05, 0.55, length(uv * vec2(0.75, 1.0)));
  float g = along * calm;

  vec3 col = uColors[0] + uColors[1] * halo * 0.06 * calm;
  // Where the copies overlap the light runs hot, towards warm white.
  float hot = lobe.x * lobe.y;
  col += (uColors[1] * lobe.x + uColors[3] * lobe.y + uColors[2] * hot * 0.15) * g;
  return col;
}
`,
};

const ribbons: Scene = {
  id: 'ribbons',
  name: 'Ribbons',
  colors: ['#0b1622', '#24588f', '#3aae9f', '#e9876b'],
  base: '#0b1622',
  speed: 0.25,
  resolution: 0.75,
  fragment: /* glsl */ `
// Ribbons: flat translucent vector ribbons that twist and drift across a
// deep field. Analytic curves (sums of sines with exact slopes), edges
// anti-aliased in pixels. No noise, no textures.

const int RIBBONS = 7;

vec3 scene(vec2 uv, float t) {
  float px = 1.0 / uResolution.y;
  // Field: the base, lifted toward a soft glow left of centre, darker edges.
  vec2 q = uv - vec2(-0.15, -0.05);
  float glow = exp(-2.2 * dot(q, q));
  vec3 col = uColors[0] * (0.75 + 0.45 * glow) + uColors[1] * 0.07 * glow;

  // Ribbons, back to front.
  for (int i = 0; i < RIBBONS; i++) {
    float fi = float(i);
    float k1 = 1.3 + 0.29 * fi;
    float k2 = 3.1 - 0.23 * fi;
    float a1 = 0.13 + 0.05 * sin(fi * 2.1);
    float a2 = 0.035;
    float tilt = 0.22 * sin(fi * 1.7 + 0.5);
    float c = -0.07 + 0.11 * sin(fi * 2.4 + 0.9);
    // Cheap reject: rows this ribbon can never reach.
    if (abs(uv.y - c - tilt * uv.x) > a1 + a2 + 0.03) continue;
    float p1 = fi * 1.93 + t * (0.21 + 0.035 * fi);
    float p2 = fi * 4.11 - t * (0.15 + 0.03 * mod(fi, 3.0));
    float yc = c + tilt * uv.x + a1 * sin(k1 * uv.x + p1) + a2 * sin(k2 * uv.x + p2);
    float dy = tilt + a1 * k1 * cos(k1 * uv.x + p1) + a2 * k2 * cos(k2 * uv.x + p2);
    float d = abs(uv.y - yc) * inversesqrt(1.0 + dy * dy);
    // Twist: width follows |sin|; the face shown flips at the thin point.
    float tw = sin(2.2 * uv.x + fi * 2.4 + t * (0.19 + 0.02 * fi));
    float hw = (0.002 + 0.015 * abs(tw)) * (0.85 + 0.3 * sin(fi * 3.3));
    float m = 1.0 - smoothstep(hw - 0.6 * px, hw + 0.6 * px, d);
    if (m > 0.0) {
      // Colour flows slowly along each ribbon, blue to teal.
      float flow = 0.5 + 0.5 * sin(1.6 * uv.x - 0.35 * t + fi * 1.7);
      vec3 rc = i == 2 || i == 5 ? uColors[3] * (0.72 + 0.28 * flow)
        : mix(uColors[1], uColors[2], flow * flow);
      rc *= tw > 0.0 ? 1.0 : 0.78;
      col = mix(col, rc, m * 0.55);
    }
  }
  return col;
}
`,
};

const fringe: Scene = {
  id: 'fringe',
  name: 'Fringe',
  colors: ['#0a0a0c', '#ff2a10', '#1aff60', '#1040ff'],
  base: '#0a0a0c',
  speed: 1,
  resolution: 0.4,
  fragment: /* glsl */ `
// One glowing sine band whose colour channels part towards the edges of
// the screen, as a lens does. uColors: 0 background, 1/2/3 the three
// channels (outer-top, middle, outer-bottom); 1+2+3 should sum near white.
vec3 scene(vec2 uv, float t) {
  float x = uv.x;
  float x2 = x * x;
  // The band: a travelling sine on a gentle smile, swinging wider towards
  // the edges so its crests stay below the clock in the middle.
  float a1 = (0.085 + 0.012 * sin(t * 0.21)) * (1.0 + 0.9 * x2);
  float p1 = 2.1 * x + t * 0.23 - 1.57;
  float p2 = 4.3 * x - t * 0.17 + 1.3;
  float s1 = sin(p1), s2 = sin(p2);
  float f = -0.23 + 0.2 * x2 + a1 * s1 + 0.03 * s2;
  float fp = 0.4 * x + a1 * 2.1 * cos(p1) + 0.03 * 4.3 * cos(p2)
           + 0.153 * x * s1;
  float inv = inversesqrt(1.0 + fp * fp);

  // Chromatic aberration: the outer channels slide apart across the band,
  // little in the middle of the screen and more towards its edges, never
  // so far that the middle channel shows on its own.
  float r2 = dot(uv, uv);
  float e = 0.005 + 0.034 * r2 * (0.85 + 0.15 * sin(t * 0.37));
  vec3 d = (uv.y - f) * inv + vec3(-e, 0.0, e);
  vec3 d2 = d * d;

  // Soft core plus a wide halo.
  const float W = 0.03 * 0.03;
  vec3 core = W / (W + d2);
  core *= core;
  vec3 halo = 0.03 / (0.03 + abs(d) * 3.0);
  vec3 I = 2.6 * core + 0.65 * halo;

  vec3 light = I.x * uColors[1] + I.y * uColors[2] + I.z * uColors[3];
  vec3 col = 1.0 - exp(-light);
  vec3 bg = uColors[0] * (1.0 - 0.35 * r2);
  return bg + col * (1.0 - bg);
}
`,
};

const nightSky: Scene = {
  id: 'nightsky',
  name: 'Night Sky',
  colors: ['#070318', '#0a0912', '#58887a', '#8274a8'],
  base: '#08041a',
  speed: 0.25,
  resolution: 1,
  fragment: /* glsl */ `
// Night Sky: a deep sky with a soft, slowly drifting Milky Way, stars in
// four layers that twinkle, and now and then a shooting star.

// Three random numbers in 0..1 for a cell, float math only (weak GPUs are
// slow at integer hashing). Cells stay within a few thousand, where this
// shows no visible pattern.
vec3 rnd3(vec2 c) {
  vec3 p = fract(vec3(c.xyx) * vec3(0.1179, 0.1471, 0.1033));
  p += dot(p, p.yzx + 27.13);
  return fract(vec3(p.x + p.y, p.y + p.z, p.z + p.x) * p.zxy);
}

// Sine-like wave from two parabolas, period 1 (cheaper than sin).
float wave1(float p) {
  float q = fract(p) * 2.0 - 1.0;
  return 4.0 * q * (abs(q) - 1.0);
}

// One layer of stars: a cell of scale per unit of uv holds at most one
// star, a round point well inside the cell, so only the cell under the
// pixel matters. chance may vary across the sky (the Milky Way is
// denser); stars near the threshold fade instead of popping as it drifts.
// px is uv per pixel, size the star's radius in pixels.
float stars(vec2 uv, float scale, float chance, float size, float px,
            float twinkle, float t) {
  vec2 g = uv * scale;
  vec2 cell = floor(g);
  vec3 r = rnd3(cell);
  float there = clamp((chance - r.z) * 16.0, 0.0, 1.0);
  if (there <= 0.0) return 0.0;
  float k = fract(r.z * 71.3);             // 0..1, brightness and phase
  vec2 o = g - cell - 0.2 - 0.6 * r.xy;    // star sits in the middle 60%
  float d = length(o) / (scale * px);      // distance in pixels
  float s = size * (0.6 + 0.6 * k);
  float e = max(1.0 - d * d / (3.0 * s * s), 0.0);  // round, bell-like
  float tw = 1.0 - twinkle
    + twinkle * (0.5 + 0.5 * wave1(t * (0.25 + 0.35 * fract(k * 7.31)) + k * 13.7));
  return e * e * (0.25 + 0.75 * k * k) * tw * there;
}

// A shooting star in one lane: time is cut into slots of period; some
// slots hold a meteor that lives a fraction of it. Away from the centre.
float meteor(vec2 uv, float t, float period, float lane, float px) {
  float slot = floor(t / period);
  vec3 r = rnd3(vec2(slot, lane));
  if (r.z > 0.7) return 0.0;
  float life = 0.1;                        // fraction of the slot
  float age = (fract(t / period) - 0.3 * r.z) / life;
  if (age < 0.0 || age > 1.0) return 0.0;
  // Start in the upper sky or at the sides, heading down and outward.
  vec3 q = rnd3(vec2(lane, slot) + 17.0);
  vec2 start = vec2((q.x - 0.5) * 1.6, 0.05 + 0.4 * q.y);
  if (abs(start.x) < 0.3) start.y = 0.32 + 0.12 * q.y;
  float ang = -0.6 - 1.0 * q.z;             // radians, mostly downward
  vec2 dir = vec2(cos(ang), sin(ang));
  if (start.x < 0.0) dir.x = -dir.x;
  float len = 0.06 + 0.06 * r.x;
  vec2 head = start + dir * (0.2 + 0.15 * r.y) * age;
  vec2 rel = uv - head;
  float along = -dot(rel, dir);             // behind the head is positive
  if (along < -0.01 || along > len) return 0.0;
  float across = abs(dot(rel, vec2(-dir.y, dir.x))) / px;
  float tail = 1.0 - along / len;
  float fade = smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.6, 1.0, age));
  return exp(-across * across / 0.7) * tail * tail * fade
    * smoothstep(-0.01, 0.0, along);
}

vec3 scene(vec2 uv, float t) {
  float px = 1.0 / uResolution.y;
  float tt = t * 4.0;

  // Sky: deep indigo, a touch lighter in the middle, darker at the corners.
  float v = dot(uv, uv);
  vec3 col = uColors[0] * (1.15 - 0.4 * v);

  // The Milky Way: a soft band rising to the right through the middle.
  const float C = 0.876, S = 0.482;        // cos, sin of ~28.8 degrees
  vec2 b = vec2(C * uv.x + S * uv.y, -S * uv.x + C * uv.y + 0.045);
  // A soft glow around the band, so its edges fade into the sky.
  col += uColors[1] * exp(-b.y * b.y * 12.0);
  float dens = 0.0;
  float s = 0.0;
  if (abs(b.y) < 0.62) {
    float w = 0.2 + 0.04 * noiseFast(vec2(b.x * 2.1, 3.1));
    float band = exp(-b.y * b.y / (w * w));
    // Two octaves of drifting cloud give it soft masses.
    vec2 q = vec2(b.x * 2.6 + 0.006 * tt, b.y * 4.5) + 9.0;
    float cloud = 0.62 * noiseFast(q) + 0.3 * noiseFast(OCTAVE * q + 3.7);
    dens = band * clamp(0.8 + 1.5 * cloud, 0.0, 1.4);
    // Violet in the middle of the sky, grey-teal towards the ends.
    float mid = exp(-b.x * b.x * 5.0);
    vec3 tint = mix(uColors[2], uColors[3], smoothstep(0.15, 0.85, mid + 0.25 * cloud));
    col += tint * dens * 0.34;
    // Dust: countless faint stars that only live in the band.
    if (dens > 0.02) s = stars(uv, 420.0, 0.5 * dens, 0.55, px, 0.0, tt) * 0.5 * dens;
  }

  // Stars, from faint to a few bright ones.
  s += stars(uv, 190.0, 0.18 + 0.25 * dens, 0.6, px, 0.5, tt) * 0.55;
  s += stars(uv, 75.0, 0.22, 0.75, px, 0.7, tt) * 0.9;
  s += stars(uv, 26.0, 0.16, 0.95, px, 0.6, tt) * 1.4;
  vec3 starTint = vec3(0.9, 0.93, 1.0);
  col += starTint * s;

  float m = meteor(uv, tt, 7.0, 1.0, px) + meteor(uv, tt + 3.1, 11.0, 2.0, px);
  col += vec3(0.85, 0.9, 1.0) * m;
  return col;
}
`,
};

const matrix: Scene = {
  id: 'matrix',
  name: 'Matrix',
  colors: ['#010805', '#0a4d22', '#2ee86f', '#dcffe8'],
  base: '#020a06',
  speed: 1,
  resolution: 1,
  fragment: /* glsl */ `
// Matrix: digital rain in three depth layers. Each pixel looks up one cell
// per layer: the cell's column decides its falling drops (analytic trails,
// no feedback), and the cell's glyph is drawn from strokes on a 2x3
// lattice chosen by a hash (horizontals, verticals, a few diagonals), so it
// reads as an invented script of katakana-like signs.

uint mixBits(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

float bitOn(uint m, int i) {
  return float((m >> uint(i)) & 1u);
}

// Distance in pixels from q to the segment a-b.
float segment(vec2 q, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float h = clamp(dot(q - a, ab) / dot(ab, ab), 0.0, 1.0);
  return length(q - a - ab * h);
}

// Ink of a glyph at g (0..1 inside the glyph box, y down), box size in px.
float glyph(vec2 g, vec2 size, uint h, float halfW) {
  uint h2 = mixBits(h);
  uint h3 = mixBits(h2);
  uint hv = h & (h2 | h3 | mixBits(h ^ h3)); // ~44% of strokes on
  uint hd = h2 & h3 & mixBits(h3); // 12.5% of diagonals on

  vec2 c = clamp(g, 0.0, 1.0);
  vec2 out_ = (g - c) * size; // outside the box, distance grows

  // Nearest horizontal stroke: rows at y = 0, 1/3, 2/3, 1; two halves.
  float r = floor(c.y * 3.0 + 0.5);
  int hc = int(min(floor(c.x * 2.0), 1.0));
  float dH = length(vec2(out_.x, (g.y - r / 3.0) * size.y));
  float onH = bitOn(hv, int(r) * 2 + hc);

  // Nearest vertical stroke: columns at x = 0, 1/2, 1; three spans.
  float k = floor(c.x * 2.0 + 0.5);
  int vs = int(min(floor(c.y * 3.0), 2.0));
  float dV = length(vec2((g.x - k * 0.5) * size.x, out_.y));
  float onV = bitOn(hv, 8 + int(k) * 3 + vs);

  // One diagonal per box, either way.
  int bx = hc;
  int by = vs;
  int bi = bx * 3 + by;
  vec2 box = size / vec2(2.0, 3.0);
  vec2 q = (g - vec2(float(bx) * 0.5, float(by) / 3.0)) * size;
  float flip = bitOn(h3, bi);
  vec2 a = vec2(box.x * flip, 0.0);
  vec2 b = vec2(box.x * (1.0 - flip), box.y);
  float dD = segment(q, a, b);
  float onD = bitOn(hd, 17 + bi);

  float d = min(min(mix(1e3, dH, onH), mix(1e3, dV, onV)), mix(1e3, dD, onD));
  return clamp(halfW + 0.5 - d, 0.0, 1.0);
}

// One layer of rain. n: cells per screen height. Returns its color.
vec3 rain(vec2 uv, float t, float n, float seed, float speedScale, float halfW, uint gap) {
  float cellAspect = 0.62;
  vec2 p = vec2(uv.x / cellAspect, -uv.y) * n + vec2(seed * 37.0, 0.0);
  vec2 cell = floor(p);
  vec2 f = p - cell;
  float px = uResolution.y / n; // cell height in pixels

  uint ch = hash(uvec2(ivec2(int(cell.x), int(seed * 101.0))));
  // Integer speed in eighths of a cell per second, integer track length:
  // the head position is exact at any clock value.
  uint sp = 20u + (ch & 63u); // 2.5..10.4 cells/s, before speedScale
  uint track = gap + ((ch >> 6u) & 127u); // cells between drops
  float trail = 8.0 + float((ch >> 12u) & 31u) * 0.75; // trail length
  float v = float(sp) / 8.0 * speedScale;
  float L = float(track);
  // speedScale is k/8 with k small, so this stays integer.
  uint num = sp * uint(speedScale * 8.0 + 0.5); // speed in 64ths
  uint ti = uint(max(t, 0.0));
  float head = float((ti * num + (ch >> 18u)) % (64u * track)) / 64.0
    + fract(t) * v;

  float row = cell.y + n * 0.5; // 0 at the top of the screen
  float d = mod(head - row, L); // cells behind the head
  // A second, shorter drop half a track behind in some columns.
  float d2 = mod(head - row + L * 0.5, L);
  float b1 = d < trail ? 1.0 - d / trail : 0.0;
  float b2 = ((ch >> 24u) & 1u) == 1u && d2 < trail * 0.6 ? 1.0 - d2 / (trail * 0.6) : 0.0;
  float bright = max(b1, b2);
  float headOn = max(step(d, 1.0) * step(0.0, d), step(d2, 1.0) * (b2 > 0.0 ? 1.0 : 0.0));
  if (bright <= 0.0) return vec3(0.0);

  // Glyph change: most cells hold a sign for seconds, some flicker.
  uint cid = uint(int(cell.x) * 977 + int(cell.y) * 131 + int(seed * 7.0));
  float cr = float(mixBits(cid) & 255u) / 255.0;
  float rate = 0.25 + 3.5 * cr * cr * cr;
  uint gi = uint(floor(t * rate + cr * 13.0));
  uint gh = hash(uvec2(cid, gi));

  vec2 g = (f - vec2(0.17, 0.13)) / vec2(0.66, 0.74);
  vec2 size = vec2(0.66 * cellAspect, 0.74) * px;
  float ink = glyph(g, size, gh, halfW);
  // A faint glow filling the cell, so trails read as light, not print.
  // A soft band along the column (no cell edges), so trails read as light.
  float band = 1.0 - abs(f.x - 0.5) * 2.0;
  float glow = 0.09 * band * band;
  // Trails run from bright green at the head to deep green at the tail.
  // The few cells right behind the head are still hot, toward white.
  vec3 trailCol = mix(uColors[1], uColors[2], bright) * (bright * bright)
    + uColors[3] * (0.3 * smoothstep(0.82, 1.0, bright));
  vec3 c = trailCol * (ink + glow);
  vec3 h = uColors[3] * ink * 1.1 + uColors[2] * glow * 3.0;
  return mix(c, h, headOn);
}

vec3 scene(vec2 uv, float t) {
  vec3 col = uColors[0] * (1.0 - 0.4 * dot(uv, uv));

  // Calm the middle a little, behind the clock and widgets.
  float centre = 1.0 - 0.5 * exp(-(uv.x * uv.x * 2.2 + uv.y * uv.y * 5.0));

  vec3 far = rain(uv, t, 78.0, 3.0, 0.5, 0.45, 60u);
  vec3 mid = rain(uv, t, 52.0, 1.0, 0.75, 0.6, 40u);
  vec3 near = rain(uv, t, 34.0, 2.0, 1.0, 0.8, 30u);
  col += (far * 0.45 + mid * 0.7 + near) * centre;
  return col;
}
`,
};

/** Layered violet hills at dusk, like cut paper, under still film grain. */
const dune: Scene = {
  id: 'dune',
  name: 'Dune',
  colors: ['#151323', '#5a15a5', '#6c6cd4', '#a3639f'],
  base: '#151323',
  speed: 0.2,
  // The grain is per pixel: the screen's density, capped at 1.5.
  resolution: Math.min(globalThis.devicePixelRatio || 1, 1.5),
  fragment: /* glsl */ `
// Dune: five smooth ridges back to front, each sliding sideways a little
// faster than the one behind it, under a dark sky with a pale glow at the
// top right. Palette and grain strength measured from render.com's hills
// (2026-11-06); the shapes and code are our own.
// Still film grain fixed to the screen: float math only (as in Ember's
// hash), two draws for a soft, film-like spread.
float grainHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float grain() {
  return grainHash(vec3(gl_FragCoord.xy, 17.0))
       + grainHash(vec3(gl_FragCoord.xy, 4113.0)) - 1.0;
}

// Smooth, long hills: a few slow sines per ridge, no jitter.
float hillY(float x, float d, float drift, float row) {
  float fr = mix(2.2, 1.3, d);
  float base = mix(0.06, -0.33, d) + mix(0.2, 0.08, d) * x;
  return base
       + mix(0.05, 0.08, d) * sin(x * fr + drift + row)
       + mix(0.025, 0.035, d) * sin(x * fr * 2.1 + 1.4 * drift + 2.0 * row)
       + 0.008 * sin(x * fr * 4.7 - drift + 3.0 * row);
}

vec3 scene(vec2 uv, float t) {
  vec3 deep = uColors[1];
  vec3 peri = uColors[2];
  vec3 mauve = uColors[3];
  vec3 pale = vec3(0.8, 0.72, 0.84);
  vec3 horizon = vec3(0.21, 0.25, 0.41);
  vec3 glow = vec3(0.63, 0.63, 0.67);
  float px = 1.0 / uResolution.y;

  float above = max(uv.y - hillY(uv.x, 0.0, 0.03 * t, 0.5), 0.0);
  vec3 hz = mix(horizon, vec3(0.44, 0.47, 0.54), smoothstep(-0.2, 0.7, uv.x));
  vec3 col = mix(hz, uColors[0], smoothstep(0.0, 0.45, above));
  col = mix(col, glow, exp(-above * 13.0) * smoothstep(0.3, 0.85, uv.x));

  // Back to front, like layers of cut paper: each ridge casts a soft
  // shadow on the one behind it, catches a thin line of light on its
  // edge, and deepens from a lit top into violet.
  const int LAYERS = 5;
  for (int i = 0; i < LAYERS; i++) {
    float d = float(i) / float(LAYERS - 1);
    float row = 0.5 + 6.3 * float(i);
    float drift = (0.03 + 0.06 * d) * t;
    float dist = uv.y - hillY(uv.x, d, drift, row);
    if (i > 0) col *= 1.0 - 0.4 * exp(-max(dist, 0.0) * 22.0);
    float a = smoothstep(1.2 * px, -1.2 * px, dist);
    if (a <= 0.0) continue;
    float s = max(-dist, 0.0);
    float zone = noiseFast(vec2((uv.x + drift) * 0.8, row + 11.0));
    vec3 c = mix(peri, mauve, smoothstep(-0.1, 0.3, zone));
    c = mix(c, pale, exp(-s * 9.0) * mix(0.45, 0.25, d));
    c = mix(c, deep, smoothstep(0.02, 0.3, s) * mix(0.35, 0.95, d));
    c += pale * 0.35 * exp(-s * 160.0);
    c = mix(c, hz * 1.4, 0.2 * (1.0 - d));
    col = mix(col, c, a);
  }
  col += 0.042 * grain();
  return col;
}
`,
};

/** Liquid metal flowing slowly in a dark studio. */
const chrome: Scene = {
  id: 'chrome',
  name: 'Chrome',
  colors: ['#0b0c10', '#5d6470', '#c9d0da', '#ffffff'],
  base: '#0b0c10',
  speed: 0.25,
  resolution: 0.75,
  fragment: /* glsl */ `
// Chrome: a warped height field shaded as a mirror. Normals by central
// differences of exact noise (the texture's kinks would show in every
// reflection); the picture is only what the surface reflects.
float field(vec2 p, float t) {
  vec2 q = p + 0.6 * vec2(noise(p * 0.8 + vec2(0.0, 0.1 * t)),
                          noise(p * 0.8 + vec2(5.2, -0.08 * t)));
  return noise(q * 1.1 + vec2(0.05 * t, 0.0))
       + 0.5 * noise(q * 2.1 - vec2(0.0, 0.07 * t));
}

// A dark studio around the metal, by the reflected ray's height: black
// floor, dark walls, two thin light strips and a softbox overhead. Chrome
// is only its reflections.
vec3 env(float y) {
  vec3 c = mix(uColors[0], uColors[1] * 0.5, smoothstep(-0.4, 0.3, y));
  float a = (y - 0.12) * 22.0;
  float b = (y - 0.55) * 12.0;
  c += uColors[3] * 1.1 * exp(-a * a);
  c += uColors[2] * 0.7 * exp(-b * b);
  c = mix(c, uColors[2], smoothstep(0.75, 0.98, y));
  return c;
}

vec3 scene(vec2 uv, float t) {
  vec2 p = uv * 1.5;
  float e = 0.01;
  float h = field(p, t);
  float hx = field(p + vec2(e, 0.0), t);
  float hy = field(p + vec2(0.0, e), t);
  vec3 n = normalize(vec3(-(hx - h) / e * 0.9, -(hy - h) / e * 0.9, 1.0));
  vec3 v = normalize(vec3(0.0, -0.35, 1.0));
  vec3 r = reflect(-v, n);
  vec3 col = env(r.y);
  col *= 1.0 - 0.35 * dot(uv, uv);
  return col;
}
`,
};

/** A dark planet's edge with light rising behind it. */
const orbit: Scene = {
  id: 'orbit',
  name: 'Orbit',
  colors: ['#030306', '#0d2a6b', '#3d7bff', '#dfe9ff'],
  base: '#030306',
  speed: 0.3,
  // The limb is a soft line a few pixels wide: 0.75 of CSS pixels keeps it
  // smooth (the screen's density cost three times as much for no visible
  // gain).
  resolution: 0.75,
  fragment: /* glsl */ `
// Orbit: the edge of a dark planet seen from orbit, light rising from
// behind it. Polynomial falloffs instead of exp(), the angle's sine instead
// of atan(): each of those was a third of the shader's cost (2026-11-10).

// Faint still grain: one draw of the hash Ember uses, float math only.
float grainHash(vec2 p) {
  vec3 q = fract(vec3(p, 17.0) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// About exp(-y) for y >= 0, with a slightly longer tail.
float falloff(float y) {
  return 1.0 / (1.0 + y * (1.0 + y * (0.5 + y * 0.1667)));
}

// About exp(-x * x), exactly 0 beyond |x| = 2.
float bell(float x) {
  float b = max(1.0 - 0.25 * x * x, 0.0);
  b *= b;
  return b * b;
}

vec3 scene(vec2 uv, float t) {
  vec2 q = uv - vec2(0.0, -1.62);
  float len = length(q);
  float d = len - 1.3;
  // Light comes from behind the top of the limb and sways slowly; the
  // glow is strongest where it faces us.
  float facing = bell((q.x / len - 0.18 * sin(0.25 * t)) * 1.9);
  float breathe = 0.85 + 0.15 * sin(0.6 * t);

  vec3 col = uColors[0];
  float out_ = max(d, 0.0);
  col += uColors[1] * falloff(out_ * 3.0) * facing * 0.9;
  col += uColors[2] * falloff(out_ * 14.0) * facing * 0.8 * breathe;
  col += uColors[3] * falloff(abs(d) * 220.0) * (0.25 + facing) * breathe;
  // The night side: almost black, a faint glow just inside the limb.
  float inside = smoothstep(0.0015, -0.0015, d);
  col = mix(col, uColors[0] + uColors[2] * 0.25 * falloff(-d * 30.0) * facing,
            inside * 0.97);
  col += 0.03 * (grainHash(gl_FragCoord.xy) - 0.5);
  return col;
}
`,
};

/** The silk sheet's mesh, shared by Fold and Satin. */
const SILK_ACROSS = 48;
const SILK_ALONG = 192;

const SILK_VERTEX = /* glsl */ `
// A strip folded in half (two layers joined by a round fold, so its edge
// is thick and round, never a hairline), rolled over along its length so
// one part shows its other face, swaying slowly. Orthographic, big and
// cropped by the screen. Built from gl_VertexID: ${SILK_ACROSS} x
// ${SILK_ALONG} quads, u across the unfolded width, v along the length.
out vec2 vUV;
out vec3 vNormal;

const int ACROSS = ${SILK_ACROSS};
const int ALONG = ${SILK_ALONG};
const float LAYER = 1.0;
const float RADIUS = 0.035;
const float PI = 3.14159265;

// The folded cross-section at u: (y, z) and the section's tangent.
vec4 section(float u) {
  float s = u * (2.0 * LAYER + PI * RADIUS);
  if (s < LAYER) return vec4(RADIUS, s - LAYER, 0.0, 1.0);
  if (s < LAYER + PI * RADIUS) {
    float a = (s - LAYER) / RADIUS;
    return vec4(RADIUS * cos(a), RADIUS * sin(a), -sin(a), cos(a));
  }
  return vec4(-RADIUS, LAYER + PI * RADIUS - s, 0.0, -1.0);
}

mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
}
mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}
mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}

void main() {
  int quad = gl_VertexID / 6;
  int corner = gl_VertexID - quad * 6;
  ivec2 at = ivec2(quad % ACROSS, quad / ACROSS);
  // Two triangles per quad.
  ivec2 offs[6] = ivec2[6](ivec2(0, 0), ivec2(1, 0), ivec2(1, 1),
                           ivec2(0, 0), ivec2(1, 1), ivec2(0, 1));
  vec2 uv = vec2(at + offs[corner]) / vec2(ACROSS, ALONG);
  float t = uTime;

  vec4 sec = section(uv.x);
  float x = (uv.y - 0.5) * 10.0;
  vec3 p = vec3(x, sec.x, sec.y);
  vec3 n = vec3(0.0, sec.w, -sec.z);
  // Roll about the length: one end turns over against the other, the turn
  // drifting back and forth; parts move, the whole never spins.
  float roll = 3.0 / (1.0 + exp(-1.6 * (x + 0.4 + 0.6 * sin(0.11 * t))))
             - 0.5 + 0.2 * sin(0.17 * t + 0.4 * x);
  mat3 m = rotX(roll);
  p = m * p;
  n = m * n;
  p.y += 0.35 * sin(0.4 * x + 0.13 * t) + 0.08 * sin(1.3 * x - 0.21 * t + p.z);
  mat3 turn = rotZ(0.42) * rotY(0.35 + 0.1 * sin(0.07 * t));
  p = turn * p;
  vUV = uv;
  vNormal = turn * n;
  float aspect = uResolution.x / uResolution.y;
  vec2 screen = (p.xy + vec2(-0.1, -0.05)) * vec2(0.95 / aspect, 0.95);
  gl_Position = vec4(screen, -0.2 * p.z, 1.0);
}
`;

/**
 * The silk's surface, unlit: the gradient of uColors painted along its
 * length, tinted toward the open edges, long fine streaks, and its other
 * face and the turn edge-on going pale (`pale`: a creamy white on light,
 * a silver sheen on black). Still grain fixed to the screen.
 */
function silkFragment(pale: string, edge: string): string {
  return /* glsl */ `
in vec2 vUV;
in vec3 vNormal;

vec3 along(float v) {
  float x = clamp(v, 0.0, 1.0) * 3.0;
  int k = int(min(floor(x), 2.0));
  return mix(uColors[k], uColors[k + 1], smoothstep(0.0, 1.0, x - float(k)));
}

void main() {
  float u = vUV.x;
  float v = vUV.y;
  // The open edges are at u = 0 and 1; the fold is in the middle.
  float open = 1.0 - pow(4.0 * u * (1.0 - u), 3.0);
  // The part of the length that's on screen gets the whole gradient.
  vec3 c = along((v - 0.3) / 0.45);
  c = mix(c, ${edge}, 0.7 * smoothstep(0.24, 0.0, min(u, 1.0 - u)));
  // Long fine streaks: very fine across, nearly flat along. Their
  // frequency wanders with n0, so the noise texture's repeat never lines
  // up into a visible pattern.
  float n0 = 0.5 + 0.7 * noiseFast(vec2(u * 6.0, v * 3.0));
  float streak = noiseFast(vec2(u * (260.0 + 140.0 * n0), v * (2.0 + 3.0 * n0)));
  c += streak * 0.13 * (0.3 + 0.7 * open);
  vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  float back = gl_FrontFacing ? 0.0 : 1.0;
  c = mix(c, ${pale}, 0.55 * back + 0.5 * (1.0 - smoothstep(0.0, 0.45, abs(n.z))));
  // Still grain: a float hash of the pixel (integer hashing per pixel is
  // slow on some GPUs).
  vec3 g = fract(vec3(gl_FragCoord.xy, 17.0) * vec3(0.1031, 0.1030, 0.0973));
  g += dot(g, g.yzx + 33.33);
  c += (fract((g.x + g.y) * g.z) - 0.5) * (5.0 / 255.0);
  outColor = vec4(c, 1.0);
}
`;
}

/** Stripe-style silk, folding over itself on white. */
const fold: Scene = {
  id: 'fold',
  name: 'Fold',
  colors: ['#9fb6ff', '#d65cff', '#ff4fa8', '#ff8a1f'],
  base: '#ffffff',
  speed: 1,
  resolution: 1,
  mesh: {vertex: SILK_VERTEX, vertices: SILK_ACROSS * SILK_ALONG * 6},
  fragment: silkFragment('vec3(1.0, 0.97, 0.95)', 'vec3(0.66, 0.71, 1.0)'),
};

/** The same silk in black on black, its other face a silver sheen. */
const satin: Scene = {
  id: 'satin',
  name: 'Satin',
  colors: ['#2a2a30', '#0d0d0f', '#141416', '#2e2e34'],
  base: '#000000',
  speed: 1,
  resolution: 1,
  mesh: {vertex: SILK_VERTEX, vertices: SILK_ACROSS * SILK_ALONG * 6},
  fragment: silkFragment('vec3(0.75, 0.77, 0.82)', 'vec3(0.23, 0.23, 0.25)'),
};

/** Big sheets of color sweeping up from the lower left (macOS-like). */
const sheets: Scene = {
  id: 'sheets',
  name: 'Sheets',
  colors: ['#0a0820', '#2b35d8', '#8a3fe6', '#ff6fb5'],
  base: '#0a0820',
  speed: 0.25,
  resolution: 0.75,
  fragment: /* glsl */ `
// Big translucent sheets of color sweeping up from the lower left, each a
// smooth S-curve with its own gradient, casting a soft shadow on the one
// behind it.
float sheetY(float x, float i, float t) {
  return -0.55 + 0.22 * i + 0.45 * (x + 0.8)
       - 0.18 * sin(1.3 * x + 0.9 * i + 0.3 * t)
       + 0.06 * sin(2.7 * x - 1.3 * i - 0.21 * t);
}

vec3 scene(vec2 uv, float t) {
  vec3 col = mix(uColors[0], uColors[0] * 1.8, smoothstep(0.5, -0.5, uv.y));
  for (int k = 4; k >= 0; k--) {
    float i = float(k);
    float y = sheetY(uv.x, i, t);
    float dist = uv.y - y;
    // Shadow on the sheet behind, just above this one's edge.
    col *= 1.0 - 0.45 * smoothstep(0.08, 0.0, dist) * step(0.0, dist);
    float a = smoothstep(0.0025, -0.0025, dist);
    float f = i / 4.0;
    vec3 c1 = mix(uColors[1], uColors[2], f) * 0.7;
    vec3 c2 = mix(mix(uColors[1], uColors[2], f), uColors[3], f * f);
    c2 = mix(c2, vec3(1.0, 0.72, 0.45), 0.35 * f * f);
    float g = smoothstep(-0.25, 0.0, dist);
    vec3 c = mix(c1 * 0.75, c2, g);
    // A thin lit edge.
    c += vec3(1.0) * 0.25 * smoothstep(-0.012, 0.0, dist);
    col = mix(col, c, a * 0.92);
  }
  return col;
}
`,
};

/** Glossy red slats like blinds, a light sliding along them. */
const slats: Scene = {
  id: 'slats',
  name: 'Slats',
  colors: ['#050203', '#3a0508', '#e01e2b', '#ffd2c8'],
  base: '#050203',
  speed: 0.3,
  resolution: 1,
  fragment: /* glsl */ `
// Glossy red slats, tilted, like blinds catching a light that slides
// slowly along them; each slat turns a little, so its sheen moves.
vec3 scene(vec2 uv, float t) {
  const float A = -0.38;
  vec2 p = mat2(cos(A), -sin(A), sin(A), cos(A)) * uv;
  float spacing = 0.11;
  float row = floor(p.y / spacing);
  float f = fract(p.y / spacing);
  // The slat's face: a rounded profile across its width.
  float gap = 0.06;
  float inSlat = smoothstep(0.0, 0.02, f - gap) * smoothstep(0.0, 0.02, 1.0 - f);
  float u = (f - gap) / (1.0 - gap) * 2.0 - 1.0;
  float tilt = 0.35 * sin(0.4 * t + row * 0.35);
  float nz = sqrt(max(1.0 - u * u, 0.0));
  vec3 n = normalize(vec3(0.0, 0.55 * u + tilt, nz + 0.6));
  vec3 L = normalize(vec3(0.3 * sin(0.2 * t + p.x * 0.8), 0.8, 0.6));
  float diff = max(dot(n, L), 0.0);
  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 60.0);
  // Light falls off away from a soft beam across the screen.
  float bx = (p.x - 0.35 * sin(0.12 * t)) * 1.3;
  float beam = exp(-bx * bx);
  vec3 c = mix(uColors[1] * 0.4, uColors[2], diff * diff) * (0.12 + 1.1 * beam);
  c += uColors[3] * spec * (0.2 + 0.8 * beam);
  vec3 col = mix(uColors[0], c, inSlat);
  col *= 1.0 - 0.25 * dot(uv, uv);
  return col;
}
`,
};

// Embroidery on satin: Brocade (gold on black) and Ivory (the same gold on
// cream) are one shader with two sets of colours. Owner, 2026-11-25: asked
// for a designer-canvas pattern; the motifs are Tarn's own drawings.
const BROCADE_FRAGMENT = /* glsl */ `
float grainHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

const float CELL = 0.148;

// Every motif part answers with two numbers: how far the point is from
// its edge (negative inside), and where it is along the way the needle
// travelled. The thread lies across that way, as in satin stitch, so each
// part is filled in its own direction: across a leaf, across a ray, down
// a crown's points.
vec2 nearer(vec2 a, vec2 b) {
  return a.x < b.x ? a : b;
}

// A stroke from the origin to b, widest in the middle.
vec2 leaf(vec2 p, vec2 b, float r) {
  float h = clamp(dot(p, b) / dot(b, b), 0.0, 1.0);
  return vec2(length(p - b * h) - r * (0.22 + 3.1 * h * (1.0 - h)), h * length(b) + b.x);
}

// A palm: a leaning trunk and six drooping fronds (three, mirrored).
vec2 palm(vec2 p) {
  vec2 foot = vec2(0.05, -0.3);
  vec2 pa = p - foot, ba = vec2(-0.05, 0.37);
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  vec2 d = vec2(length(pa - ba * h + vec2(0.12 * h * (1.0 - h), 0.0)) - 0.023, h * 0.37);
  vec2 m = vec2(abs(p.x), p.y - 0.07);
  d = nearer(d, leaf(m, vec2(0.088, 0.196), 0.04));
  d = nearer(d, leaf(m, vec2(0.233, 0.09), 0.04));
  return nearer(d, leaf(m, vec2(0.197, -0.086), 0.04));
}

// A disc with twelve short rays: one twelfth of it, folded. The disc is
// filled slantwise, each ray from its root to its tip.
vec2 sun(vec2 p) {
  vec2 q = abs(p);
  if (q.y > q.x) q = q.yx;
  vec2 d = vec2(length(q) - 0.115, (p.x + p.y) * 0.707);
  d = nearer(d, vec2(length(q - vec2(clamp(q.x, 0.185, 0.27), 0.0)) - 0.019, q.x));
  const vec2 DIR = vec2(0.866, 0.5);
  float along = dot(q, DIR);
  return nearer(d, vec2(length(q - DIR * clamp(along, 0.185, 0.27)) - 0.019, along));
}

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

// A cut gem seen from the side, its facets left open. The top is filled
// across; the two sides slant toward the point, mirrored.
vec2 gem(vec2 p) {
  vec2 q = vec2(abs(p.x), p.y);
  vec2 girdle = q - vec2(0.27, 0.05);
  float d = max(max(p.y - 0.15, dot(girdle, vec2(0.640, 0.768))), dot(girdle, vec2(0.743, -0.669)));
  float cut = min(abs(p.y - 0.05), segment(q, vec2(0.1, 0.05), vec2(0.0, -0.25)));
  cut = min(cut, segment(q, vec2(0.1, 0.05), vec2(0.075, 0.15)));
  float way = p.y > 0.05 ? p.x : (q.x < 0.1 * (p.y + 0.25) / 0.3 ? p.y : q.x * 0.74 - p.y * 0.67);
  return vec2(max(d, 0.011 - cut), way);
}

// A crown: a band, three points, a jewel on each. The points are filled
// across, the band along its length.
vec2 crown(vec2 p) {
  float top = -0.04 + 0.19 * abs(fract(p.x / 0.22) - 0.5) * 2.0;
  vec2 d = vec2(max(abs(p.x) - 0.22, max(-0.1 - p.y, (p.y - top) * 0.6)), p.y);
  d = nearer(d, vec2(max(abs(p.x) - 0.22, abs(p.y + 0.165) - 0.03), p.x));
  vec2 q = vec2(abs(p.x), p.y);
  float jewels = min(length(q - vec2(0.0, 0.2)), length(q - vec2(0.22, 0.2))) - 0.032;
  return nearer(d, vec2(jewels, p.x + p.y));
}

vec3 scene(vec2 uv, float t) {
  // The cloth's folds: a few long sines, so the slope is exact.
  vec2 k1 = vec2(3.4, 2.1), k2 = vec2(-2.0, 4.2), k3 = vec2(6.5, -3.4);
  float w = 0.6 * sin(dot(uv, vec2(1.1, -0.7)) + t * 0.23);
  vec2 slope = 0.5 * cos(dot(uv, k1) + t * 0.31 + w) * k1
    + 0.32 * cos(dot(uv, k2) - t * 0.22 + 1.7 - w * 0.6) * k2
    + 0.09 * cos(dot(uv, k3) + t * 0.4 + 4.1) * k3;
  // Satin throws light back in bands: where a fold tips toward the
  // light by just the right amount, all along its length.
  float tilt = dot(slope, vec2(-0.6, 0.8)) * 0.4;
  float diffuse = clamp(0.5 + 0.45 * tilt, 0.0, 1.0);
  float off = tilt - 0.32;
  float sheen = exp(-off * off * 5.0);
  float gloss = exp(-off * off * 60.0);

  // The pattern rides the folds: slopes pull it a little. Rows alternate
  // two pairs of motifs, each row half a step along from the last.
  vec2 q = mat2(0.966, -0.259, 0.259, 0.966) * ((uv + slope * 0.006) / CELL);
  float row = floor(q.y);
  float odd = mod(row, 2.0);
  q.x += 0.5 * odd;
  vec2 c = fract(q) - 0.5;
  // Every motif fits in a circle; outside it nothing is measured.
  vec2 motif = vec2(1.0, 0.0);
  if (dot(c, c) < 0.2) {
    vec2 m = c * 0.8;
    float second = mod(floor(q.x), 2.0);
    if (odd < 0.5) motif = second < 0.5 ? gem(m) : palm(m);
    else motif = second < 0.5 ? sun(m) : crown(m);
  }
  float d = motif.x;
  // Which way the edge faces, before the stitches roughen it.
  vec2 g = vec2(dFdx(d), dFdy(d));
  g /= max(length(g), 0.0001);
  float facing = dot(g, vec2(0.6, -0.8));
  // Embroidery: threads side by side, each about three pixels wide. Every
  // thread ends where the hand left it, a little short or a little long,
  // and takes the light a little differently from the next.
  float cellPx = uResolution.y * CELL;
  float count = motif.y * min(cellPx / 2.4, 62.0);
  float thread = floor(count);
  float across = fract(count);
  float cellSeed = row * 7.1 + floor(q.x) * 3.3;
  vec2 chance = fract(sin(thread * vec2(12.9898, 39.346) + cellSeed) * 43758.5453);
  // Its end rounds into the next thread's, so the edge is ragged but never
  // stepped.
  float next = fract(sin((thread + 1.0) * 12.9898 + cellSeed) * 43758.5453);
  float ragged = mix(chance.x, next, smoothstep(0.55, 1.0, across));
  // Round as a thread is: bright along its crown, dark where two meet.
  float round_ = 1.0 - pow(abs(across * 2.0 - 1.0), 2.5);
  // The cloth's shadow is cast by the smooth shape, a little down and to
  // the right of it (owner, 2026-11-25: wider and fainter ones were worse).
  float shadowAt = d - 0.02 * facing;
  d += (ragged - 0.5) * 0.011;
  float px = 1.2 / cellPx;
  float ink = 1.0 - smoothstep(-px, px, d);
  float edge = (1.0 - smoothstep(0.0, 0.02, abs(d))) * facing;

  // On pale cloth the gold is the darker thread; on dark cloth, the lighter.
  float pale = step(0.5, uColors[0].g);
  float twill = 0.5 + 0.5 * sin((gl_FragCoord.x + gl_FragCoord.y) * 1.9);
  vec3 ground = uColors[0] * mix(0.35 + 1.1 * diffuse * diffuse, 0.8 + 0.22 * diffuse, pale)
    + mix(uColors[1] * (sheen * 0.22 + gloss * 0.45), uColors[3] * gloss * 0.12, pale);
  ground *= 0.94 + 0.06 * twill;
  vec3 gold = mix(uColors[1] * 0.75, uColors[2], smoothstep(0.1, 0.8, sheen))
    * mix(0.45 + 0.75 * diffuse, 0.78 + 0.3 * diffuse, pale);
  gold += uColors[3] * (gloss * 0.9 + max(edge, 0.0) * mix(0.25, 0.08, pale) * sheen);
  gold *= 1.0 - mix(0.35, 0.2, pale) * max(-edge, 0.0);
  gold *= (0.62 + 0.38 * round_) * (0.9 + 0.2 * chance.y);
  // The stitches sink toward the motif's edge, so it stands proud of the
  // cloth, and it shades the cloth on the side away from the light.
  gold *= 0.78 + 0.22 * smoothstep(0.0, 0.03, -d);
  ground *= 1.0 - mix(0.5, 0.2, pale) * (1.0 - smoothstep(-0.012, 0.03, shadowAt));
  vec3 col = mix(ground, gold, ink);
  col += (grainHash(gl_FragCoord.xy) - 0.5) * 0.035;
  return col;
}
`;

/** Gold motifs embroidered on black satin that folds slowly. */
const brocade: Scene = {
  id: 'brocade',
  name: 'Brocade',
  colors: ['#0f0b09', '#6f5631', '#d4ad63', '#fff2d2'],
  base: '#0f0b09',
  speed: 0.5,
  resolution: Math.min(globalThis.devicePixelRatio || 1, 1.5),
  fragment: BROCADE_FRAGMENT,
};

/** Brocade's light twin: the same gold on cream satin. */
const ivory: Scene = {
  id: 'ivory',
  name: 'Ivory',
  colors: ['#f3eee4', '#a8833f', '#c79f52', '#fff8e6'],
  base: '#f3eee4',
  speed: 0.5,
  resolution: Math.min(globalThis.devicePixelRatio || 1, 1.5),
  fragment: BROCADE_FRAGMENT,
};

/**
 * A tropical dusk under palms: the sky painted live, the palms cut-outs
 * that turn in the breeze.
 */
const dusk: Scene = {
  id: 'dusk',
  name: 'Dusk',
  art: '/art/dusk.png',
  mesh: {
    vertices: 240,
    layers: true,
    vertex: /* glsl */ `
const int PIECES = 39;
// Where each piece sits on the sheet: left, top, width, height (0 to 1).
const vec4 SHEET[PIECES] = vec4[PIECES](
  vec4(0, 0.6577, 0.1738, 0.0942),
  vec4(0.4292, 0.3193, 0.1821, 0.1504),
  vec4(0.5347, 0.3262, 0.1128, 0.166),
  vec4(0.6113, 0.3193, 0.1733, 0.1484),
  vec4(0.5513, 0, 0.2373, 0.1309),
  vec4(0.5669, 0.4966, 0.1846, 0.1035),
  vec4(0.7847, 0.3193, 0.1436, 0.145),
  vec4(0.8804, 0, 0.0933, 0.1743),
  vec4(0.4551, 0, 0.0742, 0.1826),
  vec4(0, 0.5537, 0.1128, 0.1445),
  vec4(0.1128, 0.5537, 0.165, 0.0913),
  vec4(0.2954, 0, 0.0635, 0.2988),
  vec4(0.4141, 0.5537, 0.1323, 0.0679),
  vec4(0.7515, 0.4966, 0.1187, 0.1025),
  vec4(0.7886, 0, 0.0786, 0.1104),
  vec4(0.8672, 0, 0.1216, 0.1084),
  vec4(0.2778, 0.5537, 0.1362, 0.0728),
  vec4(0.5464, 0.5537, 0.1201, 0.0522),
  vec4(0.6665, 0.5537, 0.0269, 0.0405),
  vec4(0.5293, 0, 0.3511, 0.1797),
  vec4(0, 0.4966, 0.3413, 0.1611),
  vec4(0, 0.3193, 0.249, 0.2344),
  vec4(0.1221, 0, 0.1733, 0.3071),
  vec4(0, 0, 0.0918, 0.3262),
  vec4(0, 0, 0.1221, 0.3193),
  vec4(0, 0.6011, 0.0693, 0.1084),
  vec4(0.6475, 0.3262, 0.1299, 0.1631),
  vec4(0, 0.3262, 0.2471, 0.1704),
  vec4(0.2471, 0.3262, 0.2876, 0.1685),
  vec4(0.0977, 0, 0.2993, 0.1411),
  vec4(0.1641, 0, 0.291, 0.1846),
  vec4(0.6421, 0, 0.2251, 0.2432),
  vec4(0.3589, 0, 0.1807, 0.2695),
  vec4(0.5396, 0, 0.1025, 0.2651),
  vec4(0.0918, 0, 0.0723, 0.2236),
  vec4(0.397, 0, 0.1543, 0.1348),
  vec4(0.3413, 0.4966, 0.2256, 0.105),
  vec4(0.249, 0.3193, 0.1802, 0.1582),
  vec4(0, 0, 0.0977, 0.6011));
// Where it stands on its panel: left, top, width, height.
const vec4 PLACE[PIECES] = vec4[PIECES](
  vec4(-220.0, 661.0, 356.0, 193.0),
  vec4(-167.0, 496.0, 373.0, 308.0),
  vec4(-37.0, 446.0, 231.0, 340.0),
  vec4(63.0, 500.0, 355.0, 304.0),
  vec4(34.0, 581.0, 486.0, 268.0),
  vec4(124.0, 695.0, 378.0, 212.0),
  vec4(108.0, 736.0, 294.0, 297.0),
  vec4(103.0, 728.0, 191.0, 357.0),
  vec4(16.0, 729.0, 152.0, 374.0),
  vec4(-113.0, 725.0, 231.0, 296.0),
  vec4(-205.0, 730.0, 338.0, 187.0),
  vec4(32.0, 694.0, 130.0, 612.0),
  vec4(599.0, 1208.0, 271.0, 139.0),
  vec4(665.0, 1086.0, 243.0, 210.0),
  vec4(755.0, 1047.0, 161.0, 226.0),
  vec4(808.0, 1071.0, 249.0, 222.0),
  vec4(820.0, 1149.0, 279.0, 149.0),
  vec4(625.0, 1201.0, 246.0, 107.0),
  vec4(834.0, 1207.0, 55.0, 83.0),
  vec4(-252.0, -125.0, 719.0, 368.0),
  vec4(-173.0, 82.0, 699.0, 330.0),
  vec4(-152.0, 106.0, 510.0, 480.0),
  vec4(-162.0, 106.0, 355.0, 629.0),
  vec4(-183.0, 127.0, 188.0, 668.0),
  vec4(-242.0, 102.0, 250.0, 654.0),
  vec4(-212.0, 30.0, 142.0, 222.0),
  vec4(716.0, -108.0, 266.0, 334.0),
  vec4(488.0, -81.0, 506.0, 349.0),
  vec4(349.0, -19.0, 589.0, 345.0),
  vec4(290.0, 128.0, 613.0, 289.0),
  vec4(299.0, 108.0, 596.0, 378.0),
  vec4(461.0, 118.0, 461.0, 498.0),
  vec4(559.0, 125.0, 370.0, 552.0),
  vec4(718.0, 141.0, 210.0, 543.0),
  vec4(822.0, 155.0, 148.0, 458.0),
  vec4(819.0, -61.0, 316.0, 276.0),
  vec4(853.0, 63.0, 462.0, 215.0),
  vec4(896.0, 134.0, 369.0, 324.0),
  vec4(842.0, 75.0, 200.0, 1231.0));
// The point it turns about, its own moment in the breeze, how far it turns.
const vec4 TURN[PIECES] = vec4[PIECES](
  vec4(120.0, 740.0, 5.646, 0.0277),
  vec4(120.0, 740.0, 0.128, 0.0306),
  vec4(120.0, 740.0, 5.905, 0.0255),
  vec4(120.0, 740.0, 2.993, 0.0242),
  vec4(120.0, 740.0, 3.455, 0.0299),
  vec4(120.0, 740.0, 0.958, 0.0323),
  vec4(120.0, 740.0, 1.245, 0.0311),
  vec4(120.0, 740.0, 1.185, 0.0332),
  vec4(120.0, 740.0, 2.135, 0.0325),
  vec4(120.0, 740.0, 4.176, 0.0318),
  vec4(120.0, 740.0, 2.065, 0.0243),
  vec4(120.0, 740.0, 0, 0.0),
  vec4(860.0, 1240.0, 5.221, 0.0284),
  vec4(860.0, 1240.0, 1.946, 0.0277),
  vec4(860.0, 1240.0, 3.312, 0.0242),
  vec4(860.0, 1240.0, 1.744, 0.0271),
  vec4(860.0, 1240.0, 0.299, 0.0227),
  vec4(860.0, 1240.0, 0.383, 0.0347),
  vec4(860.0, 1240.0, 0, 0.0),
  vec4(-150.0, 120.0, 3.133, 0.0275),
  vec4(-150.0, 120.0, 3.478, 0.0362),
  vec4(-150.0, 120.0, 1.64, 0.0424),
  vec4(-150.0, 120.0, 2.969, 0.0388),
  vec4(-150.0, 120.0, 0.192, 0.0297),
  vec4(-150.0, 120.0, 1.509, 0.0336),
  vec4(-150.0, 120.0, 0, 0.0),
  vec4(905.0, 150.0, 2.327, 0.0347),
  vec4(905.0, 150.0, 0.732, 0.0317),
  vec4(905.0, 150.0, 1.511, 0.0347),
  vec4(905.0, 150.0, 1.651, 0.0343),
  vec4(905.0, 150.0, 3.002, 0.0396),
  vec4(905.0, 150.0, 4.282, 0.0352),
  vec4(905.0, 150.0, 4.707, 0.0386),
  vec4(905.0, 150.0, 1.683, 0.035),
  vec4(905.0, 150.0, 4.432, 0.0453),
  vec4(905.0, 150.0, 2.608, 0.0361),
  vec4(905.0, 150.0, 2.976, 0.0385),
  vec4(905.0, 150.0, 3.901, 0.0309),
  vec4(905.0, 150.0, 0, 0.0));
// Which of the sheet's three colours holds it; which edge its panel is
// pinned to (0 left, 1 right); near (1) or far (0).
const vec4 KIND[PIECES] = vec4[PIECES](
  vec4(1.0, 0.0, 0.0, 0.0),
  vec4(2.0, 0.0, 0.0, 0.0),
  vec4(1.0, 0.0, 0.0, 0.0),
  vec4(2.0, 0.0, 0.0, 0.0),
  vec4(0.0, 0.0, 0.0, 0.0),
  vec4(1.0, 0.0, 0.0, 0.0),
  vec4(2.0, 0.0, 0.0, 0.0),
  vec4(1.0, 0.0, 0.0, 0.0),
  vec4(1.0, 0.0, 0.0, 0.0),
  vec4(2.0, 0.0, 0.0, 0.0),
  vec4(2.0, 0.0, 0.0, 0.0),
  vec4(2.0, 0.0, 0.0, 0.0),
  vec4(2.0, 1.0, 0.0, 0.0),
  vec4(1.0, 1.0, 0.0, 0.0),
  vec4(0.0, 1.0, 0.0, 0.0),
  vec4(0.0, 1.0, 0.0, 0.0),
  vec4(2.0, 1.0, 0.0, 0.0),
  vec4(2.0, 1.0, 0.0, 0.0),
  vec4(2.0, 1.0, 0.0, 0.0),
  vec4(1.0, 0.0, 1.0, 0.0),
  vec4(1.0, 0.0, 1.0, 0.0),
  vec4(2.0, 0.0, 1.0, 0.0),
  vec4(2.0, 0.0, 1.0, 0.0),
  vec4(1.0, 0.0, 1.0, 0.0),
  vec4(2.0, 0.0, 1.0, 0.0),
  vec4(0.0, 0.0, 1.0, 0.0),
  vec4(1.0, 1.0, 1.0, 0.0),
  vec4(1.0, 1.0, 1.0, 0.0),
  vec4(1.0, 1.0, 1.0, 0.0),
  vec4(0.0, 1.0, 1.0, 0.0),
  vec4(1.0, 1.0, 1.0, 0.0),
  vec4(2.0, 1.0, 1.0, 0.0),
  vec4(2.0, 1.0, 1.0, 0.0),
  vec4(2.0, 1.0, 1.0, 0.0),
  vec4(1.0, 1.0, 1.0, 0.0),
  vec4(0.0, 1.0, 1.0, 0.0),
  vec4(1.0, 1.0, 1.0, 0.0),
  vec4(2.0, 1.0, 1.0, 0.0),
  vec4(0.0, 1.0, 1.0, 0.0));

out vec2 vSheet;
// Which colour of the sheet, near or far, and whether this is the sky.
flat out vec3 vKind;

void main() {
  int corner = gl_VertexID % 6;
  vec2 c = vec2(
    float(corner == 1 || corner == 4 || corner == 5),
    float(corner == 2 || corner == 3 || corner == 5));
  // The first rectangle is the whole sky.
  if (gl_VertexID < 6) {
    gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
    vSheet = vec2(0.0);
    vKind = vec3(0.0, 0.0, 1.0);
    return;
  }
  int i = gl_VertexID / 6 - 1;
  vec4 place = PLACE[i];
  vec4 turn = TURN[i];
  vec2 p = place.xy + c * place.zw;
  // The breeze: each piece in its own time, and the wind itself comes
  // and goes.
  float swing = sin(uTime * 0.8 + turn.z) + 0.4 * sin(uTime * 1.7 + turn.z * 2.3);
  float a = turn.w * swing * (0.7 + 0.3 * sin(uTime * 0.19));
  vec2 d = p - turn.xy;
  p = turn.xy + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a));
  // Its panel is pinned to one edge of the screen, so the middle stays
  // open on any screen.
  float wide = uResolution.x / uResolution.y;
  float x = KIND[i].y < 0.5 ? p.x / 1280.0 - 0.5 * wide : 0.5 * wide - (1024.0 - p.x) / 1280.0;
  gl_Position = vec4(x / (0.5 * wide), 1.0 - p.y / 640.0, 0.0, 1.0);
  vSheet = SHEET[i].xy + c * SHEET[i].zw;
  vKind = vec3(KIND[i].x, KIND[i].z, 0.0);
}
`,
  },
  colors: ['#8a7aa8', '#c787a9', '#fea98a', '#773962'],
  base: '#a9839f',
  speed: 1,
  resolution: Math.min(globalThis.devicePixelRatio || 1, 1.5),
  fragment: /* glsl */ `
float grainHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

uniform sampler2D uArt;
in vec2 vSheet;
flat in vec3 vKind;

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  float wide = uResolution.x / uResolution.y;
  float up = uv.y + 0.5;
  float t = uTime;
  vec3 texel = texture(uArt, vSheet).rgb;
  // The sky: peach at the bottom, pink, then violet, a little bluer to
  // the upper right.
  vec3 col = mix(uColors[2], uColors[1], smoothstep(0.0, 0.34, up));
  col = mix(col, uColors[0], smoothstep(0.22, 0.95, up));
  col = mix(col, uColors[0] * vec3(0.93, 1.03, 1.07), 0.45 * smoothstep(0.35, 1.0, up) * smoothstep(0.1, 0.95, uv.x / wide + 0.5));
  float grain = (grainHash(gl_FragCoord.xy) - 0.5) * 0.035;
  if (vKind.z > 0.5) {
    // Thin cloud, painted in long soft strokes: brighter low down where
    // the light still reaches it, barely there higher up.
    vec2 c = vec2(uv.x * 0.55 + t * 0.012, up * 3.4);
    float cloud = fbmFast(c + vec2(0.0, 0.25 * noiseFast(c * 0.7 + 3.0)));
    float streak = fbmFast(vec2(uv.x * 1.6 - t * 0.02, up * 11.0) + 7.0);
    float low = 1.0 - smoothstep(0.08, 0.5, up);
    col = mix(col, mix(uColors[2], vec3(1.0, 0.72, 0.6), 0.5), smoothstep(-0.05, 0.28, cloud + 0.5 * streak) * (0.08 + 0.5 * low));
    col = mix(col, mix(uColors[1], vec3(0.86, 0.6, 0.72), 0.5), smoothstep(0.0, 0.3, streak - 0.3 * cloud) * 0.3 * low * smoothstep(0.1, 0.3, up));
    col = mix(col, mix(uColors[1], uColors[0], 0.4), smoothstep(0.08, 0.4, -cloud) * 0.2 * (1.0 - low));
    outColor = vec4(col + grain + dither(), 1.0);
    return;
  }
  // A cut-out: far palms paler, hazed toward the sky behind them; near
  // ones the dark plum, a little lighter toward the ground.
  float cover = vKind.x < 0.5 ? texel.r : (vKind.x < 1.5 ? texel.g : texel.b);
  vec3 far = mix(uColors[3], col, 0.42) * vec3(0.98, 1.08, 1.22);
  vec3 near = mix(uColors[3], uColors[3] * vec3(1.05, 1.4, 1.38), smoothstep(0.75, 0.0, up) * 0.55);
  outColor = vec4((mix(far, near, vKind.y) + grain) * cover, cover);
}
`,
};

export const SCENES: readonly Scene[] = [
  tarn,
  ember,
  bloom,
  wave,
  aurora,
  silk,
  lumen,
  contour,
  clouds,
  topology,
  canopy,
  convergence,
  ribbons,
  fringe,
  nightSky,
  matrix,
  dune,
  chrome,
  orbit,
  fold,
  satin,
  sheets,
  slats,
  brocade,
  ivory,
  dusk,
];

/**
 * A still CSS gradient of a scene, built from its own colors: under the
 * thumbnail and the still picture while they load, and the last resort if
 * the picture is missing.
 */
export function sceneStill(scene: Scene): string {
  const [a, b, c, d] = scene.colors;
  return `radial-gradient(120% 90% at 80% 100%, ${d} 0%, transparent 55%),
    radial-gradient(90% 80% at 20% 90%, ${c} 0%, transparent 60%),
    linear-gradient(160deg, ${a} 0%, ${b} 100%)`;
}

/**
 * A scene's settings thumbnail: a real frame of it (`public/scenes/`, made
 * by `scripts/scene-previews.mjs`, ~2-4 KB each) over its still gradient.
 */
export function scenePreview(scene: Scene): string {
  return `url('/scenes/${scene.id}.webp') center / cover no-repeat,
    ${sceneStill(scene)}`;
}

/**
 * A built-in scene's full-screen still picture (`public/stills/`, made by
 * `scripts/scene-previews.mjs`): shown with `cover` whenever the live scene
 * can't run here. Photos have none; they keep their own still.
 */
export function scenePicture(scene: Scene): string | null {
  return scene.photo || !SCENES.some(s => s.id === scene.id)
    ? null
    : `/stills/${scene.id}.webp`;
}

/**
 * A photo, covering the screen like CSS `background-size: cover`. Photo
 * rows run top-down, so y is flipped.
 */
const PHOTO_FRAGMENT = /* glsl */ `
uniform sampler2D uPhoto;
uniform vec2 uPhotoSize;

vec3 scene(vec2 uv, float t) {
  vec2 p = gl_FragCoord.xy / uResolution;
  float screen = uResolution.x / uResolution.y;
  float image = uPhotoSize.x / uPhotoSize.y;
  vec2 fit = screen > image ? vec2(1.0, image / screen) : vec2(screen / image, 1.0);
  vec2 q = (p - 0.5) * fit + 0.5;
  return texture(uPhoto, vec2(q.x, 1.0 - q.y)).rgb;
}
`;

/**
 * The scene for one of the user's photos. Still (speed 0), drawn at the
 * screen's full pixel density so it stays sharp.
 */
export function photoScene(id: string, entry: PhotoMirrorEntry): Scene {
  const base = entry.base as Hex;
  return {
    id,
    name: 'Photo',
    fragment: PHOTO_FRAGMENT,
    colors: [base, base, base, base],
    base,
    speed: 0,
    resolution: Math.min(globalThis.devicePixelRatio || 1, 2),
    photo: {width: entry.w, height: entry.h},
    tone: entry.tone,
  };
}

/**
 * The scene for a `scene` setting. A photo this computer doesn't have
 * (synced from another, or deleted) shows the default scene instead.
 */
/**
 * The scene id a `scene` setting shows right now (`auto`: Silk on a light
 * page, Tarn on a dark one; `appearance` as in Settings > Advanced).
 */
export function shownSceneId(setting: string, appearance?: Appearance): string {
  return setting === AUTO_SCENE
    ? sceneFor(setting, surfacesDark(appearance))
    : setting;
}

export function sceneById(id: string): Scene {
  if (id === AUTO_SCENE) id = shownSceneId(id);
  if (isPhotoId(id)) {
    const entry = photoMirror()[id];
    return entry ? photoScene(id, entry) : tarn;
  }
  return SCENES.find(s => s.id === id) ?? tarn;
}

/**
 * Whether a scene is light or dark, from its base color's luminance: light
 * scenes get dark text and a stronger frost on widgets.
 */
export function sceneTone(scene: Scene): 'light' | 'dark' {
  return scene.tone ?? toneOfHex(scene.base);
}
