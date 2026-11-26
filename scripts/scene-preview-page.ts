/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

// Bundled and run in Chrome by scene-previews.mjs: draws one frame of a
// scene with the real shaders and returns it as a WebP (a settings
// thumbnail, or the full-screen still).

import {createNoiseTexture} from '../src/backdrop/noise-texture';
import {SCENES, sceneById} from '../src/backdrop/scenes';
import {hexToRgb} from '../src/ui/color';
import {
  VERTEX_SHADER,
  fragmentSource,
  meshFragmentSource,
  meshVertexSource,
} from '../src/backdrop/scenes/glsl';

/** Renders at 2x and scales down, so thin lines stay smooth. */
const SUPERSAMPLE = 2;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'compile failed');
  }
  return shader;
}

/** Scenes' own pictures, by path, handed over by scene-previews.mjs. */
const art = new Map<string, ImageBitmap>();

function render(id: string, clock: number, width: number, height: number) {
  const scene = sceneById(id);
  const canvas = document.createElement('canvas');
  canvas.width = width * SUPERSAMPLE;
  canvas.height = height * SUPERSAMPLE;
  const gl = canvas.getContext('webgl2', {
    preserveDrawingBuffer: true,
    // A mesh needs depth; its edges get the browser's multisampling.
    depth: Boolean(scene.mesh),
    antialias: Boolean(scene.mesh),
  })!;
  const program = gl.createProgram();
  gl.attachShader(
    program,
    compile(
      gl,
      gl.VERTEX_SHADER,
      scene.mesh ? meshVertexSource(scene.mesh.vertex) : VERTEX_SHADER,
    ),
  );
  gl.attachShader(
    program,
    compile(
      gl,
      gl.FRAGMENT_SHADER,
      scene.mesh
        ? meshFragmentSource(scene.fragment)
        : fragmentSource(scene.fragment),
    ),
  );
  gl.linkProgram(program);
  gl.useProgram(program);
  createNoiseTexture(gl);
  gl.uniform1i(gl.getUniformLocation(program, 'uNoise'), 0);
  gl.uniform2f(
    gl.getUniformLocation(program, 'uResolution'),
    canvas.width,
    canvas.height,
  );
  gl.uniform1f(gl.getUniformLocation(program, 'uTime'), clock * scene.speed);
  const colors = scene.colors.flatMap(hex => {
    const n = Number.parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255);
  });
  gl.uniform3fv(gl.getUniformLocation(program, 'uColors'), colors);
  if (scene.art) {
    // As the renderer uploads it: on the photo's unit, with mipmaps.
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      art.get(scene.art)!,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(gl.getUniformLocation(program, 'uArt'), 2);
  }
  gl.viewport(0, 0, canvas.width, canvas.height);
  if (scene.mesh) {
    gl.clearColor(...hexToRgb(scene.base), 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // Light adds up, cut-outs cover; a solid mesh needs depth (as in the
    // renderer).
    if (scene.mesh.glow || scene.mesh.layers) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, scene.mesh.glow ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.enable(gl.DEPTH_TEST);
    }
    gl.drawArrays(gl.TRIANGLES, 0, scene.mesh.vertices);
  } else {
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, width, height);
  return out;
}

Object.assign(globalThis, {
  /** The pictures the scenes need, as paths from the extension's root. */
  sceneArt: () => [...new Set(SCENES.flatMap(scene => scene.art ?? []))],
  /** Takes one of them, as a data URL. */
  provideArt: async (path: string, data: string) => {
    art.set(path, await createImageBitmap(await (await fetch(data)).blob()));
  },
  previewScene: (
    id: string,
    clock: number,
    width: number,
    height: number,
    quality: number,
  ) => render(id, clock, width, height).toDataURL('image/webp', quality),
});
