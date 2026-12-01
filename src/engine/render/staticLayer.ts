import type { Rect } from '@/data/types'
import type { WorldEntity } from '@/data/world'
import { getCustomBackdrop, getCustomBackdropRevision } from '@/lib/backdropPhoto'
import type { StudioState } from '@/store/studio'
import { createScratchCanvas } from '../sprites/spriteCache'
import type { EngineWorld } from '../world'
import { drawMiniatureBackdrop } from './backdrop'
import { planeShiftFor } from './depth'
import { vesselMetrics } from './metrics'
import { drawSubstrates } from './substrates'
import { drawLampCone } from './vessel'

/** The cached lamp cone and soil, the key they were painted from, and the last frame's key. */
export interface StaticLayerCache {
  key: string
  canvas: HTMLCanvasElement
  /** The key of the frame before; two changes in a row mean the camera is still moving. */
  seen: string
  changed: boolean
}

/** Length plus the first and last entries: lists that only grow, shrink or get replaced. */
function ends(list: readonly WorldEntity[]): string {
  const last = list[list.length - 1]
  return `${list.length}:${JSON.stringify(list[0] ?? null)}:${JSON.stringify(last ?? null)}`
}

/**
 * Everything the cached lamp cone and soil are painted from. Condensation, mineral spots and the
 * backdrop are drawn live each frame; their fields are in the key only so the cache follows their
 * changes. The cache is only repainted when one of these changes.
 */
export function staticLayerKey(
  world: EngineWorld,
  state: StudioState,
  R: Rect,
  size: { w: number; h: number },
): string {
  const { view } = world
  const custom = getCustomBackdrop()
  return [
    state.vessel,
    state.hasLid,
    state.hasGrowLamp,
    state.lighting,
    state.lampColor,
    state.backdrop,
    JSON.stringify(state.substrates),
    state.waterSplit,
    view.depthOn,
    view.fastDraw,
    view.cam.u,
    view.cam.v,
    view.cam.z,
    R.x,
    R.y,
    R.w,
    R.h,
    size.w,
    size.h,
    Math.round(world.env.condensation * 20),
    world.terrainContour.length,
    world.substrateGrains.length,
    Math.round(world.mineralSpots * 20),
    // A revision, not the data URL: two photos can share a src length and a src can be very long
    custom ? `photo#${getCustomBackdropRevision()}` : '',
    // Also read by the cached painters. The parallax and the backdrop haze are not (the backdrop is drawn live).
    world.terrainContour.join(','),
    ends(world.substrateGrains),
    ends(world.surfaceGrains),
    ends(world.mossCarpet),
    ends(world.moldPatches),
    JSON.stringify(world.mossTufts),
  ].join('|')
}

/**
 * Back glass landscape, drawn live: with depth on it follows the parallax every frame. It is the
 * furthest plane: it shifts most, and is drawn a touch larger so no edge shows. backdrop.ts caches the
 * picture itself, so this is one drawImage plus the haze.
 */
function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  world: EngineWorld,
  state: StudioState,
  R: Rect,
): void {
  if (world.view.depthOn) {
    const { cx, cy, r } = vesselMetrics(R)
    const bs = planeShiftFor(world.view, 2, r)
    ctx.save()
    ctx.translate(cx + bs.x * 1.4, cy + bs.y * 1.4)
    ctx.scale(1.05, 1.05)
    ctx.translate(-cx, -cy)
    drawMiniatureBackdrop(ctx, state, R, getCustomBackdrop())
    ctx.restore()
  } else drawMiniatureBackdrop(ctx, state, R, getCustomBackdrop())
}

/** The lamp's light cone, then the soil. Both are source-over only, so they can be cached on their own. */
function paintCachedScene(
  ctx: CanvasRenderingContext2D,
  world: EngineWorld,
  state: StudioState,
  R: Rect,
): void {
  drawLampCone(ctx, world, state, R, 0)
  drawSubstrates(ctx, world, state, R, 0, 'soil')
}

interface DeviceSpace {
  w: number
  h: number
  m: [number, number, number, number, number, number]
  key: string
}

/** The frame's backing store and current transform, or null when the context cannot report them. */
function deviceSpace(ctx: CanvasRenderingContext2D): DeviceSpace | null {
  const out = ctx.canvas as HTMLCanvasElement | undefined
  if (!out || typeof out.width !== 'number' || typeof ctx.getTransform !== 'function') return null
  if (out.width < 1 || out.height < 1) return null
  const t = ctx.getTransform()
  const m: DeviceSpace['m'] = [t.a, t.b, t.c, t.d, t.e, t.f]
  const smooth = `${ctx.imageSmoothingEnabled}${ctx.imageSmoothingQuality}`
  return {
    w: out.width,
    h: out.height,
    m,
    key: `${out.width}x${out.height}|${m.join(',')}|${smooth}`,
  }
}

/** Paints the scene into `canvas` in the frame's device space, so a 1:1 blit lands pixel for pixel. */
function repaint(
  g: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  d: DeviceSpace,
  ctx: CanvasRenderingContext2D,
  scene: { world: EngineWorld; state: StudioState; R: Rect },
): void {
  if (canvas.width !== d.w || canvas.height !== d.h) {
    canvas.width = d.w
    canvas.height = d.h
  } else {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, d.w, d.h)
  }
  g.save()
  g.setTransform(...d.m)
  g.imageSmoothingEnabled = ctx.imageSmoothingEnabled
  g.imageSmoothingQuality = ctx.imageSmoothingQuality
  paintCachedScene(g, scene.world, scene.state, scene.R)
  g.restore()
}

/**
 * Draws the static layer inside the vessel clip: the backdrop live, then the lamp cone and soil from
 * `world.staticLayer`, repainted only when its key changes. Source-over is associative, so this matches
 * painting all three in order, up to the antialiased vessel edge (the frame's clip trims the blit).
 * When the key changes on two frames in a row (the camera is easing or panning) it paints live instead,
 * so motion costs no more than drawing without a cache; the first settled frame repaints the cache.
 * Without an offscreen 2D context it paints straight onto `ctx`. Nothing here reads `timestamp`.
 */
export function drawStaticLayer(
  ctx: CanvasRenderingContext2D,
  world: EngineWorld,
  state: StudioState,
  R: Rect,
  _timestamp: number,
  size: { w: number; h: number },
): void {
  drawBackdrop(ctx, world, state, R)
  const prev = world.staticLayer
  const canvas = prev?.canvas ?? createScratchCanvas(1, 1)
  const g = canvas.getContext('2d')
  const d = g ? deviceSpace(ctx) : null
  if (!g || !d) {
    paintCachedScene(ctx, world, state, R)
    return
  }
  const key = `${staticLayerKey(world, state, R, size)}|${d.key}`
  const changed = prev !== null && key !== prev.seen
  let cached = prev?.key ?? ''
  if (cached !== key) {
    if (changed && prev?.changed) {
      paintCachedScene(ctx, world, state, R)
      world.staticLayer = { key: cached, canvas, seen: key, changed }
      return
    }
    repaint(g, canvas, d, ctx, { world, state, R })
    cached = key
  }
  world.staticLayer = { key: cached, canvas, seen: key, changed }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(canvas, 0, 0)
  ctx.restore()
}
