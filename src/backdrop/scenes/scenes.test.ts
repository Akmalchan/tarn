/**
 * Copyright 2026 The Tarn Authors
 * SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0
 */

import {describe, expect, it} from 'vitest';
import {
  DEFAULT_SCENE_ID,
  SCENES,
  SCENE_IDS,
  photoScene,
  sceneById,
  scenePicture,
} from '.';

/** The shipped thumbnails and still pictures, as data URLs. */
const images = import.meta.glob<string>(
  ['../../../public/scenes/*.webp', '../../../public/stills/*.webp'],
  {query: '?inline', import: 'default', eager: true},
);
/** A shipped image's size in bytes, 0 if missing. */
/** The size in bytes of each scene's own picture (`Scene.art`). */
const art = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../../public/art/*.png', {
      query: '?inline',
      import: 'default',
      eager: true,
    }),
  ).map(([path, url]) => [path, (url.split(',')[1]?.length ?? 0) * 0.75]),
);
const size = (path: string) =>
  ((images[`../../../public${path}`] ?? '').split(',')[1]?.length ?? 0) * 0.75;

describe('scenes', () => {
  it('have unique ids', () => {
    const ids = SCENES.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('match the id list the settings check against (ids.ts)', () => {
    expect(SCENES.map(s => s.id)).toEqual(SCENE_IDS);
    expect(SCENES[0]!.id).toBe(DEFAULT_SCENE_ID);
  });

  it.each(SCENES)('$id is well formed', scene => {
    expect(scene.colors).toHaveLength(4);
    for (const color of [...scene.colors, scene.base]) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(scene.resolution).toBeGreaterThan(0);
    // Up to 1x, or the screen's density (capped) for hairline scenes.
    expect(scene.resolution).toBeLessThanOrEqual(2);
    expect(scene.speed).toBeGreaterThan(0);
    if (scene.mesh) {
      // A mesh brings both shaders, each with its own main().
      expect(scene.mesh.vertex).toContain('void main()');
      expect(scene.fragment).toContain('void main()');
      expect(scene.mesh.vertices % 3).toBe(0);
    } else {
      expect(scene.fragment).toContain('vec3 scene(vec2 uv, float t)');
    }
  });

  it.each(SCENES)('$id has a thumbnail and a still picture', scene => {
    expect(size(`/scenes/${scene.id}.webp`)).toBeGreaterThan(0);
    const picture = scenePicture(scene);
    expect(picture).toBe(`/stills/${scene.id}.webp`);
    expect(size(picture!)).toBeGreaterThan(0);
    expect(size(picture!)).toBeLessThan(350 * 1024);
  });

  it('keeps the still pictures under about 1.45 MB together', () => {
    // 1 MB for sixteen scenes until 2026-11-10; 1.25 MB for twenty-three
    // until 2026-11-25; raised for twenty-six.
    const total = SCENES.reduce((sum, s) => sum + size(scenePicture(s)!), 0);
    expect(total).toBeLessThan(1.45 * 1024 * 1024);
  });

  it("ships a scene's own picture, and keeps it small", () => {
    const withArt = SCENES.filter(scene => scene.art);
    expect(withArt.map(scene => scene.id)).toEqual(['dusk']);
    for (const scene of withArt) {
      expect(scene.fragment).toContain('uniform sampler2D uArt;');
      expect(art[`../../../public${scene.art}`]).toBeGreaterThan(0);
      expect(art[`../../../public${scene.art}`]).toBeLessThan(512 * 1024);
    }
  });

  it('draws a mesh one way only: solid, light or cut-outs', () => {
    for (const {mesh} of SCENES) {
      expect(Boolean(mesh?.glow) && Boolean(mesh?.layers)).toBe(false);
    }
  });

  it('has no still picture for a photo', () => {
    const photo = photoScene('photo:x', {
      base: '#123456',
      tone: 'dark',
      w: 10,
      h: 10,
    });
    expect(scenePicture(photo)).toBeNull();
  });

  it('falls back to the default for unknown ids', () => {
    expect(sceneById('nope').id).toBe(DEFAULT_SCENE_ID);
  });
});
