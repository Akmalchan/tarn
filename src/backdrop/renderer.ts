/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {toBase64} from '../app/codec';
import {averageHex, hexToRgb} from '../ui/color';
import {
  GLASS_COPY_FRAGMENT,
  GLASS_FRAGMENT,
  GLASS_TILE_VERTEX,
  GLASS_VERTEX,
  MAX_TILES,
  blurLevels,
} from './glass';
import {createNoiseTexture} from './noise-texture';
import {QualityGovernor, initialQualityLevel} from './quality';
import {
  MESH_SAMPLES,
  VERTEX_SHADER,
  fragmentSource,
  meshFragmentSource,
  meshVertexSource,
} from './scenes/glsl';
import {DISPLAY_EDGE, getWallpaperImage} from '../wallpapers/store';
import {DEFAULT_SCENE_ID, sceneById, sceneTone} from './scenes';
import type {Scene} from './scenes/types';

export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas;

/**
 * A small still of a frame, ready to store: raw RGB pixels as base64 (encoded
 * here, off the main thread), its moment and mean color.
 */
export interface GhostFrame {
  readonly width: number;
  readonly height: number;
  readonly data: string;
  readonly clock: number;
  readonly color: string;
}

/** One step of the GPU shrink for ghost frames. */
interface ShrinkStep {
  readonly width: number;
  readonly height: number;
  readonly texture: WebGLTexture;
  readonly framebuffer: WebGLFramebuffer;
}

/** Lets the page follow the renderer without polling it. */
export interface RendererEvents {
  /** The first frame at the real size has been drawn. */
  onFirstFrame?: () => void;
  /** A frame of this scene is on screen (a photo may take a moment). */
  onSceneShown?: (id: string) => void;
  /**
   * Nothing will draw: WebGL2 is unavailable (disabled or blocked GPU), or
   * the scene's or the glass pass's shader failed to compile on this GPU.
   */
  onUnavailable?: () => void;
  /**
   * Even the lowest quality level kept missing frames (see
   * `QualityGovernor.cantKeepUp`): the loop stopped, and this scene stays
   * still until it is given again (`setScene`).
   */
  onCantKeepUp?: (id: string) => void;
  /** The GPU context was lost; it may come back (`onContextRestored`). */
  onContextLost?: () => void;
  onContextRestored?: () => void;
  /**
   * The animation clock: sent when it starts or stops, and every second
   * while running. `at` is the wall time (ms) the clock value was read;
   * `quality` is the governor's level (0 = full quality).
   */
  onClock?: (
    clock: number,
    at: number,
    running: boolean,
    quality: number,
    rate: number,
  ) => void;
}

/** Fallback pacing where requestAnimationFrame is unavailable. */
const FALLBACK_INTERVAL_MS = 1000 / 30;

/**
 * A new tab starts its clock from the wall clock (wrapped to this period),
 * so opening tabs continues the motion instead of restarting it.
 */
const TIME_PERIOD_S = 7200;

/**
 * Longer side of the ghost frame: a small still that covers the single
 * frame between a reload's old and new page. Wide enough to keep fine
 * detail (Wave's light lines); stored raw in per-tab sessionStorage (192 KB
 * of pixels at 320x200, 256 K characters as base64).
 */
const GHOST_SIDE = 320;

/**
 * Animation time beyond which a hidden tab quietly wraps its clock: float32
 * shader time loses precision as it grows, and nobody sees a hidden tab.
 */
const CLOCK_WRAP_AFTER_S = TIME_PERIOD_S * 12;

/** Longest step the clock may take between frames, so stalls never jump. */
const MAX_STEP_MS = 100;
/** Between frames, wake this long before the next is due (timer slack). */
const WAKE_EARLY_MS = 12;

/**
 * How lively the scene is: `active` while someone is using the page, `calm`
 * when nobody has for a while (1 min). It never stops.
 */
export type Pace = 'active' | 'calm';
const PACES: readonly Pace[] = ['active', 'calm'];

/** Animation speed at each pace, relative to the scene's own speed. */
const PACE_RATE: Readonly<Record<Pace, number>> = {active: 1, calm: 0.4};
/**
 * How quickly the speed eases toward a new pace (time constants, s):
 * settling down is slow (about 10 s from active to calm, nothing you can
 * catch happening); waking up is quick.
 */
const EASE_DOWN_S = 3;
const EASE_UP_S = 0.5;

interface CompiledScene {
  program: WebGLProgram;
  uResolution: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uColors: WebGLUniformLocation | null;
  uPhotoSize: WebGLUniformLocation | null;
  colors: Float32Array;
  /** The page color a mesh is drawn over, 0..1. */
  base: readonly [number, number, number];
}

/** A photo scene's image, uploaded once at the size the screen needs. */
interface PhotoTexture {
  id: string;
  texture: WebGLTexture;
  width: number;
  height: number;
}

interface GlassProgram {
  /** Copies the sharp frame to the canvas. */
  copy: WebGLProgram;
  /** Draws the frost over each tile. */
  program: WebGLProgram;
  uResolution: WebGLUniformLocation | null;
  uScale: WebGLUniformLocation | null;
  uTiles: WebGLUniformLocation | null;
  uRadius: WebGLUniformLocation | null;
  uStrength: WebGLUniformLocation | null;
  uFrost: WebGLUniformLocation | null;
  uLevels: WebGLUniformLocation | null;
}

/** The offscreen frame the glass pass reads, with its mipmaps. */
interface FrameTarget {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
  /** How many mip levels the texture has. */
  levels: number;
  /** The coarsest level generateMipmap builds now; -1 before the first. */
  top: number;
}

/**
 * Where a mesh scene draws: multisampled color and depth, resolved into the
 * glass frame or the canvas after each frame.
 */
interface MeshTarget {
  framebuffer: WebGLFramebuffer;
  color: WebGLRenderbuffer;
  depth: WebGLRenderbuffer;
  width: number;
  height: number;
}

/** Texture unit for the glass pass; unit 0 holds the noise texture. */
const FRAME_UNIT = 1;
/** Texture unit for a photo scene's image. */
const PHOTO_UNIT = 2;
/**
 * Where the ghost's shrink textures are bound while being set up: never
 * unit 0, which holds the noise texture every scene reads.
 */
const SHRINK_UNIT = 3;

const requestFrame: (cb: FrameRequestCallback) => number =
  typeof requestAnimationFrame === 'function'
    ? cb => requestAnimationFrame(cb)
    : cb => setTimeout(() => cb(performance.now()), FALLBACK_INTERVAL_MS);

const cancelFrame: (id: number) => void =
  typeof cancelAnimationFrame === 'function'
    ? id => cancelAnimationFrame(id)
    : id => clearTimeout(id);

/**
 * Draws a {@link Scene} full-screen with WebGL2. Works on a regular canvas
 * or an OffscreenCanvas inside a worker; the caller decides which.
 */
export class Renderer {
  private gl: WebGL2RenderingContext | null = null;
  private compiled = new Map<string, CompiledScene>();
  /**
   * Scenes whose shader failed to compile or link here. Never retried: a
   * failure would otherwise recompile (and log) every frame.
   */
  private failed = new Set<string>();
  private glassFailed = false;
  /** The device couldn't keep up with this scene: no loop until setScene. */
  private gaveUp = false;
  private maxTextureSize = 4096;
  private scene: Scene;
  private cssWidth = 1;
  private cssHeight = 1;
  private visible = true;
  private reducedMotion = false;
  private frameId = 0;
  /** The loop is running (waiting for a frame callback or on its timer). */
  private looping = false;
  private waitTimer: ReturnType<typeof setTimeout> | 0 = 0;
  /** When the sleep timer last asked for a frame (performance.now()). */
  private wokeAt = 0;
  private lastFrameAt = 0;
  /** Trades resolution and frame rate for smoothness on weak devices. */
  private governor = new QualityGovernor(
    initialQualityLevel({
      cores: navigator.hardwareConcurrency,
      memoryGb: (navigator as {deviceMemory?: number}).deviceMemory,
    }),
  );
  /**
   * Animation time in seconds. It only advances while frames are drawn, so
   * returning to a hidden tab resumes exactly where it stopped.
   */
  private clock: number;
  private clockAt = 0;
  private clockReportedAt = 0;
  /** No drawing until the real size is known: never show a 300x150 frame. */
  private sized = false;
  private firstFrameDrawn = false;
  /** Widget rectangles to frost, in CSS pixels: x, y, width, height. */
  private tiles = new Float32Array(MAX_TILES * 4);
  private tileCount = 0;
  private glassStrength = 0;
  private glassRadius = 24;
  private glass: GlassProgram | null = null;
  private pace: Pace = 'active';
  /** Current speed multiplier, easing toward the pace's rate. */
  private rate = 1;
  /** Tiles moved since the last frame: draw the next one without waiting. */
  private tilesMoved = false;
  private frame: FrameTarget | null = null;
  private meshFrame: MeshTarget | null = null;
  private photo: PhotoTexture | null = null;
  /** The photo being decoded, if any. */
  private photoLoading: string | null = null;
  /** The scene whose frame is on screen, for `onSceneShown`. */
  private shownSceneId: string | null = null;
  /** Ghost captures waiting for the next drawn frame (false: none came). */
  private ghostWaiters: ((drawn: boolean) => void)[] = [];

  /**
   * @param startClock Animation time to start from, e.g. where the previous
   *     page left off, so a reload continues the motion seamlessly.
   */
  constructor(
    private readonly canvas: RenderCanvas,
    scene: Scene,
    startClock?: number,
    private readonly events: RendererEvents = {},
  ) {
    this.scene = scene;
    this.clock =
      startClock ??
      ((performance.timeOrigin + performance.now()) / 1000) % TIME_PERIOD_S;
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      this.stopLoop();
      this.gl = null;
      this.compiled.clear();
      this.glass = null;
      this.shrink = null;
      this.frame = null;
      this.meshFrame = null;
      this.photo = null;
      this.photoLoading = null;
      // Report the scene again once a frame is back on screen.
      this.shownSceneId = null;
      this.events.onContextLost?.();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.initContext();
      if (this.gl) this.events.onContextRestored?.();
      this.refresh();
    });
    this.initContext();
  }

  setScene(scene: Scene): void {
    this.scene = scene;
    // Given again (another scene, or the same one picked again): try live.
    this.gaveUp = false;
    this.governor.restartWatch();
    // The page waits for this scene's first frame, even if it was already
    // on screen (switched away and back before the switch went through).
    this.shownSceneId = null;
    if (!scene.photo && !scene.art) this.freePhoto();
    if (!scene.mesh || scene.mesh.glow || scene.mesh.layers) {
      this.freeMeshFrame();
    }
    this.applySize();
    this.refresh();
  }

  resize(cssWidth: number, cssHeight: number): void {
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    this.sized = true;
    this.governor.restartWatch();
    this.applySize();
    // A window grown past what the photo was decoded for: decode it again.
    if (
      this.scene.photo &&
      this.photo &&
      this.photo.width < this.photoSize().width * 0.9
    ) {
      this.loadPhoto(this.scene.id);
    }
    this.refresh();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (!visible && this.clock > CLOCK_WRAP_AFTER_S) {
      this.clock %= TIME_PERIOD_S;
    }
    this.refresh();
  }

  /**
   * Frosts the scene behind widgets. `rects` holds x, y, width, height per
   * widget in CSS pixels; `strength` (0..1) follows the widgets' fade.
   * Redraws at once, so the frost moves with widgets as they animate.
   */
  setTiles(rects: readonly number[], strength: number, radius: number): void {
    this.tileCount = Math.min(MAX_TILES, Math.floor(rects.length / 4));
    this.tiles.fill(0);
    this.tiles.set(rects.slice(0, this.tileCount * 4));
    this.glassStrength = Math.min(1, Math.max(0, strength));
    this.glassRadius = radius;
    if (!this.visible || !this.sized || !this.drawable()) return;
    // While the scene animates, the next frame picks the tiles up (at most
    // one draw per display frame, however many updates arrive). Otherwise
    // nothing else would draw, so draw now.
    if (this.looping) {
      this.tilesMoved = true;
      // Asleep between frames: wake now so the frost keeps up.
      if (this.waitTimer) {
        clearTimeout(this.waitTimer);
        this.waitTimer = 0;
        this.frameId = requestFrame(this.tick);
      }
    } else {
      this.draw();
    }
  }

  /**
   * Stops drawing until the next {@link setScene}: the page shows the
   * scene's still picture instead (this computer couldn't keep up with it).
   */
  hold(): void {
    this.gaveUp = true;
    this.stopLoop();
  }

  /** Eases the animation toward a new pace; see {@link Pace}. */
  setPace(pace: Pace): void {
    if (pace === this.pace || !PACES.includes(pace)) return;
    this.pace = pace;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.refresh();
  }

  /**
   * Returns the current moment as raw RGB pixels, GHOST_SIDE on the longer
   * side. Raw, so the next page can paint it synchronously with no decode.
   */
  async ghost(): Promise<GhostFrame | null> {
    if (!this.sized || !this.ready() || !this.drawable()) return null;
    // Capture in the same task as a draw, before the buffer is presented:
    // while the scene animates, right after its next frame (no extra draw);
    // a stopped scene draws once now.
    if (this.looping) {
      const drawn = await new Promise<boolean>(resolve =>
        this.ghostWaiters.push(resolve),
      );
      if (!drawn) return null;
    } else {
      this.draw();
    }
    const clock = this.clock;
    const {width, height} = ghostSize(this.canvas.width, this.canvas.height);
    // Shrink on the GPU (halving blits, so each step averages 2x2 pixels)
    // and read back only the small result: reading the full frame back
    // and scaling it on the CPU was most of the worker's time.
    const rgba = await this.readSmall(width, height);
    if (!rgba) return null;
    const pixels = new Uint8Array(width * height * 3);
    // readPixels starts at the bottom row; the ghost is stored top down.
    for (let y = 0, j = 0; y < height; y++) {
      const row = (height - 1 - y) * width * 4;
      for (let x = 0; x < width; x++, j += 3) {
        const i = row + x * 4;
        pixels[j] = rgba[i]!;
        pixels[j + 1] = rgba[i + 1]!;
        pixels[j + 2] = rgba[i + 2]!;
      }
    }
    return {
      width,
      height,
      data: toBase64(pixels),
      clock,
      color: averageHex(rgba),
    };
  }

  /** Framebuffers that shrink a frame step by step, kept between ghosts. */
  private shrink: {width: number; height: number; steps: ShrinkStep[]} | null =
    null;

  /**
   * The frame just drawn, scaled to width x height, as RGBA rows from the
   * bottom. Each blit halves the size until the next would pass the
   * target, then a last blit lands on it. The pixels come back through a
   * pixel buffer once the GPU is done, so the worker never waits on it.
   */
  private async readSmall(
    width: number,
    height: number,
  ): Promise<Uint8Array | null> {
    const gl = this.gl;
    if (!gl) return null;
    const source = {width: this.canvas.width, height: this.canvas.height};
    if (
      !this.shrink ||
      this.shrink.width !== source.width ||
      this.shrink.height !== source.height
    ) {
      this.freeShrink();
      const steps: ShrinkStep[] = [];
      let w = source.width;
      let h = source.height;
      while (w / 2 >= width) {
        w = Math.max(width, Math.floor(w / 2));
        h = Math.max(height, Math.floor(h / 2));
        steps.push(this.shrinkStep(gl, w, h));
      }
      if (w !== width || h !== height) {
        steps.push(this.shrinkStep(gl, width, height));
      }
      this.shrink = {...source, steps};
    }
    let from: WebGLFramebuffer | null = null;
    let fromW = source.width;
    let fromH = source.height;
    for (const step of this.shrink.steps) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, step.framebuffer);
      gl.blitFramebuffer(
        0,
        0,
        fromW,
        fromH,
        0,
        0,
        step.width,
        step.height,
        gl.COLOR_BUFFER_BIT,
        gl.LINEAR,
      );
      from = step.framebuffer;
      fromW = step.width;
      fromH = step.height;
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    const size = width * height * 4;
    const buffer = gl.createBuffer();
    if (!buffer) return null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    try {
      // Check back between frames until the copy is done (~1-3 frames).
      for (let tries = 0; ; tries++) {
        if (!fence || this.gl !== gl) return null;
        const status = gl.clientWaitSync(fence, 0, 0);
        if (
          status === gl.ALREADY_SIGNALED ||
          status === gl.CONDITION_SATISFIED
        ) {
          break;
        }
        if (status === gl.WAIT_FAILED || tries > 100) return null;
        await new Promise(resolve => setTimeout(resolve, 8));
      }
      const rgba = new Uint8Array(size);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rgba);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      return rgba;
    } finally {
      if (this.gl === gl) {
        if (fence) gl.deleteSync(fence);
        gl.deleteBuffer(buffer);
      }
    }
  }

  private shrinkStep(
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
  ): ShrinkStep {
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + SHRINK_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return {width, height, texture, framebuffer};
  }

  private freeShrink(): void {
    const gl = this.gl;
    if (gl && this.shrink) {
      for (const step of this.shrink.steps) {
        gl.deleteFramebuffer(step.framebuffer);
        gl.deleteTexture(step.texture);
      }
    }
    this.shrink = null;
  }

  dispose(): void {
    this.stopLoop();
    this.freeShrink();
    this.freeMeshFrame();
    const gl = this.gl;
    if (gl) {
      for (const c of this.compiled.values()) gl.deleteProgram(c.program);
      if (this.glass) {
        gl.deleteProgram(this.glass.copy);
        gl.deleteProgram(this.glass.program);
      }
      if (this.frame) {
        gl.deleteFramebuffer(this.frame.framebuffer);
        gl.deleteTexture(this.frame.texture);
      }
      if (this.photo) gl.deleteTexture(this.photo.texture);
    }
    this.photo = null;
    this.photoLoading = null;
    this.compiled.clear();
    this.glass = null;
    this.frame = null;
    this.gl = null;
  }

  /** Whether anything can draw: a context, and shaders that compiled. */
  private drawable(): boolean {
    return (
      this.gl !== null &&
      !this.glassFailed &&
      !this.failed.has(this.scene.id) &&
      !this.gaveUp
    );
  }

  private initContext(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    }) as WebGL2RenderingContext | null;
    if (!gl) {
      this.events.onUnavailable?.();
      return;
    }
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    // WebGL2 needs a bound VAO to draw, even with no attributes.
    gl.bindVertexArray(gl.createVertexArray());
    // Bound once to unit 0 for the lifetime of the context.
    createNoiseTexture(gl);
  }

  private applySize(): void {
    const scale = this.scene.resolution * this.governor.level.scale;
    const width = Math.max(1, Math.round(this.cssWidth * scale));
    const height = Math.max(1, Math.round(this.cssHeight * scale));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  /** Reconciles the loop with visibility and motion preferences. */
  private refresh(): void {
    if (!this.sized) return;
    // Hidden, or nothing can draw (context lost, a shader failed): no loop.
    if (!this.visible || !this.drawable()) {
      this.stopLoop();
      return;
    }
    // A photo never moves: one frame, then nothing until something changes
    // (tiles, size). Reduced motion stills a scene the same way.
    if (this.reducedMotion || this.scene.photo) {
      this.stopLoop();
      this.draw();
      // Tell the page the (stopped) moment, so it saves one ghost, not one
      // a second.
      this.reportClock(false);
      return;
    }
    this.draw();
    // Its shader just failed: the page shows the still instead.
    if (!this.drawable()) return;
    if (!this.looping) {
      this.looping = true;
      this.governor.restartWatch();
      this.clockAt = performance.now();
      this.frameId = requestFrame(this.tick);
      this.reportClock(true);
    }
  }

  /**
   * Waits for the next frame. Between frames the loop sleeps on a timer and
   * only rejoins the display's frame callbacks just before a frame is due,
   * instead of waking at every refresh (up to 120 times a second) to skip
   * it. The frame itself is still drawn in step with the display.
   */
  private scheduleNext(delayMs: number): void {
    if (delayMs > WAKE_EARLY_MS * 2) {
      this.waitTimer = setTimeout(() => {
        this.waitTimer = 0;
        this.wokeAt = performance.now();
        if (this.looping) this.frameId = requestFrame(this.tick);
      }, delayMs - WAKE_EARLY_MS);
    } else {
      this.frameId = requestFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    this.frameId = 0;
    if (!this.looping) return;
    const target = PACE_RATE[this.pace];
    // The frame rate follows the speed, but less than in proportion: calm
    // runs at 40% speed and 20 fps, so each frame moves the picture only
    // 60% as far as at full speed, and settling down never looks choppier.
    const fps = 2 / 3 + (Math.max(this.rate, 0.4) - 0.4) * (1 / 1.8);
    const interval = this.governor.frameIntervalMs / fps;
    const due = this.lastFrameAt + interval;
    // After a longer sleep (calm, or a fast display) the first callback
    // can carry an old time: with no frames to make, the display delivers
    // its last frame time at once. A frame drawn now still shows at the
    // next display frame, the one due (the timer wakes less than a frame
    // early at 60 Hz), so draw it as that frame instead of waking again.
    const frameAt = now < this.wokeAt && now < due ? due : now;
    const sinceLastFrame = frameAt - this.lastFrameAt;
    if (this.tilesMoved && sinceLastFrame < interval - 2) {
      // Tiles are gliding: redraw now so the frost keeps up with them, but
      // leave the animation clock and the quality governor alone.
      this.tilesMoved = false;
      this.draw();
      if (!this.drawable()) {
        this.stopLoop();
        return;
      }
      this.scheduleNext(interval - sinceLastFrame);
      return;
    }
    if (sinceLastFrame < interval - 2) {
      this.scheduleNext(interval - sinceLastFrame);
      return;
    }
    this.tilesMoved = false;
    this.lastFrameAt = frameAt;
    // Only full-speed frames tell the governor how the device is coping.
    if (this.rate > 0.98 && this.governor.record(sinceLastFrame)) {
      this.applySize();
    }
    if (this.governor.cantKeepUp) {
      // Still choppy at the lowest quality: stop here, and the page shows
      // the scene's still picture instead.
      this.hold();
      this.events.onCantKeepUp?.(this.scene.id);
      return;
    }
    const step =
      Math.min(Math.max(frameAt - this.clockAt, 0), MAX_STEP_MS) / 1000;
    this.clockAt = frameAt;
    const ease = target < this.rate ? EASE_DOWN_S : EASE_UP_S;
    this.rate += (target - this.rate) * (1 - Math.exp(-step / ease));
    if (Math.abs(target - this.rate) < 0.002) this.rate = target;
    this.clock += step * this.rate;
    this.draw();
    if (!this.drawable()) {
      this.stopLoop();
      return;
    }
    if (now - this.clockReportedAt > 1000) this.reportClock(true);
    this.scheduleNext(frameAt + interval - performance.now());
  };

  private reportClock(running: boolean): void {
    this.clockReportedAt = performance.now();
    this.events.onClock?.(
      this.clock,
      performance.timeOrigin + performance.now(),
      running,
      this.governor.index,
      this.rate,
    );
  }

  private stopLoop(): void {
    if (this.looping) {
      if (this.frameId) cancelFrame(this.frameId);
      clearTimeout(this.waitTimer);
      this.reportClock(false);
    }
    this.looping = false;
    this.frameId = 0;
    this.waitTimer = 0;
    this.releaseGhostWaiters(false);
  }

  private releaseGhostWaiters(drawn: boolean): void {
    const waiters = this.ghostWaiters;
    this.ghostWaiters = [];
    for (const resolve of waiters) resolve(drawn);
  }

  private draw(): void {
    const gl = this.gl;
    if (!gl) return;
    // A photo draws once its image is ready; until then the last frame (or
    // the page's base color) stays.
    if (!this.ready()) {
      if (!this.scene.art) this.loadPhoto(this.scene.id);
      // A picture that couldn't be had is asked for once, not every frame.
      else if (!this.failed.has(this.scene.id)) {
        this.loadArt(this.scene.id, this.scene.art);
      }
      return;
    }
    const compiled = this.compile(gl, this.scene);
    if (!compiled) return;

    const {width, height} = this.canvas;
    const target =
      this.tileCount > 0 && this.glassStrength > 0
        ? this.frameTarget(gl, width, height)
        : null;
    const glass = target ? this.glassProgram(gl) : null;

    const output = glass ? target!.framebuffer : null;
    const mesh = this.scene.mesh;
    // A mesh of light (`glow`) needs no frame of its own: see below.
    const solid = mesh && !mesh.glow && !mesh.layers;
    const meshFrame = solid ? this.meshTarget(gl, width, height) : null;
    if (solid && !meshFrame) {
      // No multisampled depth target here: the page shows the still.
      this.failed.add(this.scene.id);
      this.events.onUnavailable?.();
      return;
    }

    // With widgets on screen the scene goes to a texture first; otherwise
    // straight to the canvas. A mesh draws into its own multisampled frame
    // with depth, over the scene's base color, and is resolved after.
    gl.bindFramebuffer(
      gl.FRAMEBUFFER,
      meshFrame ? meshFrame.framebuffer : output,
    );
    gl.viewport(0, 0, width, height);
    gl.useProgram(compiled.program);
    gl.uniform2f(compiled.uResolution, width, height);
    gl.uniform1f(compiled.uTime, this.clock * this.scene.speed);
    gl.uniform3fv(compiled.uColors, compiled.colors);
    if ((this.scene.photo || this.scene.art) && this.photo) {
      gl.activeTexture(gl.TEXTURE0 + PHOTO_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, this.photo.texture);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(compiled.uPhotoSize, this.photo.width, this.photo.height);
    }
    if (mesh?.glow || mesh?.layers) {
      // Points of light: each triangle is added onto the scene's base
      // color, straight into the output. No depth (light adds up in any
      // order) and no multisampling (their shader softens their edges).
      // Cut-outs (`layers`) go the same way, but each covers what is
      // under it instead of adding to it.
      gl.clearColor(...compiled.base, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, mesh.glow ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
      gl.disable(gl.BLEND);
    } else if (mesh && meshFrame) {
      gl.clearColor(...compiled.base, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, meshFrame.framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, output);
      gl.blitFramebuffer(
        0,
        0,
        width,
        height,
        0,
        0,
        width,
        height,
        gl.COLOR_BUFFER_BIT,
        gl.NEAREST,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, output);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (glass && target) this.drawGlass(gl, glass, target);
    if (!this.firstFrameDrawn) {
      this.firstFrameDrawn = true;
      this.events.onFirstFrame?.();
    }
    if (this.shownSceneId !== this.scene.id) {
      this.shownSceneId = this.scene.id;
      this.events.onSceneShown?.(this.scene.id);
    }
    // Waiting ghosts read this frame back, still in this task.
    this.releaseGhostWaiters(true);
  }

  /**
   * Whether the current scene can draw: a photo needs its image, and a
   * scene with a picture of its own (`art`) needs that.
   */
  private ready(): boolean {
    return (
      (!this.scene.photo && !this.scene.art) || this.photo?.id === this.scene.id
    );
  }

  /**
   * Fetches a scene's own picture from the extension's files, off the page
   * in the worker, and uploads it once, with mipmaps (it is drawn smaller
   * than it is on most screens). If it can't be had, the page shows the
   * scene's still.
   */
  private loadArt(id: string, path: string): void {
    if (this.photoLoading === id) return;
    this.photoLoading = id;
    void fetch(new URL(path, globalThis.location.href))
      .then(response => (response.ok ? response.blob() : null))
      .then(blob => (blob ? createImageBitmap(blob) : null))
      .catch(() => null)
      .then(bitmap => {
        if (this.photoLoading !== id) {
          bitmap?.close();
          return;
        }
        this.photoLoading = null;
        const gl = this.gl;
        if (!bitmap) {
          if (this.scene.id === id) {
            this.failed.add(id);
            this.events.onUnavailable?.();
          }
          return;
        }
        if (!gl) {
          bitmap.close();
          return;
        }
        this.uploadPhoto(gl, id, bitmap, true);
        if (this.scene.id === id) this.refresh();
      });
  }

  /** The size to decode the current photo at; see {@link photoDecodeSize}. */
  private photoSize(): {width: number; height: number} {
    const size = this.scene.photo;
    if (!size) return {width: 0, height: 0};
    return photoDecodeSize(size, this.canvas, this.maxTextureSize);
  }

  /**
   * Decodes a photo off the page (in the worker, in production) at the
   * size the screen needs, and uploads it once. A photo that's gone shows
   * the default scene instead.
   */
  private loadPhoto(id: string): void {
    const size = this.scene.photo;
    if (!size || this.photoLoading === id || !this.sized) return;
    this.photoLoading = id;
    const {width, height} = this.photoSize();
    void getWallpaperImage(id)
      .then(blob =>
        blob
          ? createImageBitmap(blob, {
              resizeWidth: width,
              resizeHeight: height,
              resizeQuality: 'high',
            })
          : null,
      )
      .catch(() => null)
      .then(bitmap => {
        if (this.photoLoading !== id) {
          bitmap?.close();
          return;
        }
        this.photoLoading = null;
        const gl = this.gl;
        if (!bitmap) {
          if (this.scene.id === id) this.setScene(sceneById(DEFAULT_SCENE_ID));
          return;
        }
        if (!gl) {
          bitmap.close();
          return;
        }
        this.uploadPhoto(gl, id, bitmap);
        if (this.scene.id === id) this.refresh();
      });
  }

  private uploadPhoto(
    gl: WebGL2RenderingContext,
    id: string,
    bitmap: ImageBitmap,
    mipmaps = false,
  ): void {
    const texture = gl.createTexture();
    if (!texture) {
      bitmap.close();
      return;
    }
    gl.activeTexture(gl.TEXTURE0 + PHOTO_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bitmap,
    );
    if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    if (this.photo) gl.deleteTexture(this.photo.texture);
    this.photo = {id, texture, width: bitmap.width, height: bitmap.height};
    bitmap.close();
  }

  /** Frees the photo's GPU memory once another scene shows. */
  private freePhoto(): void {
    if (this.photo) this.gl?.deleteTexture(this.photo.texture);
    this.photo = null;
    this.photoLoading = null;
  }

  private drawGlass(
    gl: WebGL2RenderingContext,
    glass: GlassProgram,
    target: FrameTarget,
  ): void {
    const scale = target.width / this.cssWidth;
    const levels = blurLevels(scale);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0 + FRAME_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    // Mipmaps only as far as the glass reads them.
    const top = Math.min(levels.wide, target.levels - 1);
    if (target.top !== top) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, top);
      target.top = top;
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    // The sharp frame everywhere, then the frost blended over each tile:
    // only a tile's own pixels pay for the blur, however many tiles.
    gl.useProgram(glass.copy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(glass.program);
    gl.uniform2f(glass.uResolution, target.width, target.height);
    gl.uniform1f(glass.uScale, scale);
    gl.uniform4fv(glass.uTiles, this.tiles);
    gl.uniform1f(glass.uRadius, this.glassRadius);
    gl.uniform1f(glass.uStrength, this.glassStrength);
    gl.uniform1f(glass.uFrost, sceneTone(this.scene) === 'light' ? 0.28 : 0.09);
    gl.uniform2f(glass.uLevels, levels.soft, levels.wide);
    gl.enable(gl.BLEND);
    // The canvas stays opaque: only color is blended.
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, 6 * this.tileCount);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** A mesh scene's multisampled color and depth, at the canvas size. */
  private meshTarget(
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
  ): MeshTarget | null {
    const current = this.meshFrame;
    if (current && current.width === width && current.height === height) {
      return current;
    }
    this.freeMeshFrame();
    const framebuffer = gl.createFramebuffer();
    const color = gl.createRenderbuffer();
    const depth = gl.createRenderbuffer();
    if (!framebuffer || !color || !depth) return null;
    const samples = Math.min(
      MESH_SAMPLES,
      gl.getParameter(gl.MAX_SAMPLES) as number,
    );
    gl.bindRenderbuffer(gl.RENDERBUFFER, color);
    gl.renderbufferStorageMultisample(
      gl.RENDERBUFFER,
      samples,
      gl.RGBA8,
      width,
      height,
    );
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(
      gl.RENDERBUFFER,
      samples,
      gl.DEPTH_COMPONENT24,
      width,
      height,
    );
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.RENDERBUFFER,
      color,
    );
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      depth,
    );
    const complete =
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.meshFrame = {framebuffer, color, depth, width, height};
    if (!complete) {
      this.freeMeshFrame();
      return null;
    }
    return this.meshFrame;
  }

  /** Frees a mesh's frame once another scene shows (it is the largest). */
  private freeMeshFrame(): void {
    const gl = this.gl;
    const frame = this.meshFrame;
    this.meshFrame = null;
    if (!gl || !frame) return;
    gl.deleteFramebuffer(frame.framebuffer);
    gl.deleteRenderbuffer(frame.color);
    gl.deleteRenderbuffer(frame.depth);
  }

  /** The texture the scene renders into when widgets need frosting. */
  private frameTarget(
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
  ): FrameTarget | null {
    const current = this.frame;
    if (current && current.width === width && current.height === height) {
      return current;
    }
    if (current) {
      gl.deleteFramebuffer(current.framebuffer);
      gl.deleteTexture(current.texture);
      this.frame = null;
    }
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) return null;
    const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
    gl.activeTexture(gl.TEXTURE0 + FRAME_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, width, height);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    const complete =
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(texture);
      return null;
    }
    this.frame = {framebuffer, texture, width, height, levels, top: -1};
    return this.frame;
  }

  private glassProgram(gl: WebGL2RenderingContext): GlassProgram | null {
    if (this.glass || this.glassFailed) return this.glass;
    const copy = linkProgram(gl, GLASS_VERTEX, GLASS_COPY_FRAGMENT);
    const program = copy
      ? linkProgram(gl, GLASS_TILE_VERTEX, GLASS_FRAGMENT)
      : null;
    if (!copy || !program) {
      if (copy) gl.deleteProgram(copy);
      // Widgets can't be frosted: the page shows the still and CSS glass.
      if (!gl.isContextLost()) {
        this.glassFailed = true;
        this.events.onUnavailable?.();
      }
      return null;
    }
    const u = (name: string) => gl.getUniformLocation(program, name);
    this.glass = {
      copy,
      program,
      uResolution: u('uResolution'),
      uScale: u('uScale'),
      uTiles: u('uTiles'),
      uRadius: u('uRadius'),
      uStrength: u('uStrength'),
      uFrost: u('uFrost'),
      uLevels: u('uLevels'),
    };
    for (const p of [copy, program]) {
      gl.useProgram(p);
      gl.uniform1i(gl.getUniformLocation(p, 'uFrame'), FRAME_UNIT);
    }
    return this.glass;
  }

  private compile(
    gl: WebGL2RenderingContext,
    scene: Scene,
  ): CompiledScene | null {
    const cached = this.compiled.get(scene.id);
    if (cached || this.failed.has(scene.id)) return cached ?? null;

    const program = scene.mesh
      ? linkProgram(
          gl,
          meshVertexSource(scene.mesh.vertex),
          meshFragmentSource(scene.fragment),
        )
      : linkProgram(gl, VERTEX_SHADER, fragmentSource(scene.fragment));
    if (!program) {
      // Not this scene on this GPU: the page shows its still instead. (A
      // lost context fails everything; it is retried once restored.)
      if (!gl.isContextLost()) {
        this.failed.add(scene.id);
        this.events.onUnavailable?.();
      }
      return null;
    }
    const compiled: CompiledScene = {
      program,
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uColors: gl.getUniformLocation(program, 'uColors'),
      uPhotoSize: gl.getUniformLocation(program, 'uPhotoSize'),
      colors: new Float32Array(scene.colors.flatMap(hexToRgb)),
      base: hexToRgb(scene.base),
    };
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'uNoise'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'uPhoto'), PHOTO_UNIT);
    // A scene's own picture shares the photo's unit: never both at once.
    gl.uniform1i(gl.getUniformLocation(program, 'uArt'), PHOTO_UNIT);
    this.compiled.set(scene.id, compiled);
    return compiled;
  }
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSrc: string,
): WebGLProgram | null {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) {
    // Free what was made, so a failure leaks nothing.
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('[tarn] program link failed:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: GLenum,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (
    !gl.getShaderParameter(shader, gl.COMPILE_STATUS) &&
    !gl.isContextLost()
  ) {
    console.error('[tarn] shader compile failed:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/** The ghost's size for a canvas: GHOST_SIDE on the longer side, never more. */
export function ghostSize(
  width: number,
  height: number,
): {width: number; height: number} {
  const scale = Math.min(1, GHOST_SIDE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The size to decode a photo at: enough to cover the canvas, but never more
 * than the display copy that is decoded (at most DISPLAY_EDGE on its long
 * side, so never upscaled) or the GPU's largest texture.
 * @param photo The original's size.
 */
export function photoDecodeSize(
  photo: {readonly width: number; readonly height: number},
  canvas: {readonly width: number; readonly height: number},
  maxTextureSize: number,
): {width: number; height: number} {
  const edge = Math.min(DISPLAY_EDGE, maxTextureSize);
  const cover = Math.max(
    canvas.width / photo.width,
    canvas.height / photo.height,
  );
  const scale = Math.min(1, cover, edge / Math.max(photo.width, photo.height));
  const side = (value: number) =>
    Math.max(1, Math.min(edge, Math.round(value * scale)));
  return {width: side(photo.width), height: side(photo.height)};
}
