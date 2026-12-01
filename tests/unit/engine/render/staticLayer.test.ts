import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Rect } from '@/data/types'
import { computeVesselRect } from '@/engine/render/renderFrame'
import { drawStaticLayer, staticLayerKey } from '@/engine/render/staticLayer'
import { configureSpriteCache } from '@/engine/sprites/spriteCache'
import { createWorld, type EngineWorld } from '@/engine/world'
import { createDefaultState, type StudioState } from '@/store/studio'
import { makeRecordingContext } from '../../helpers/recordingContext'

const photo = vi.hoisted(() => ({ current: null as { src: string } | null, revision: 0 }))
vi.mock('@/lib/backdropPhoto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/backdropPhoto')>()),
  getCustomBackdrop: () => photo.current,
  getCustomBackdropRevision: () => photo.revision,
}))

interface Inputs {
  world: EngineWorld
  state: StudioState
  R: Rect
  size: { w: number; h: number }
}

function scene(): Inputs {
  const world = createWorld()
  world.substrateGrains = [{ rx: 0.4, ry: 0.5, shade: 0.9, r: 3, angle: 0.2 }]
  world.surfaceGrains = [{ x: 0.5, yOffset: 0, rx: 3, ry: 2, rot: 0, color: '#d4a359' }]
  world.mossCarpet = [{ x: 0.4, spread: 20 }]
  world.moldPatches = [{ x: 0.6, size: 10 }]
  world.mossTufts = [{ x: 0.7, r: 0.5, w: 0.05, seed: 0.1 }]
  return {
    world,
    state: createDefaultState(),
    R: { ...computeVesselRect(800, 600) },
    size: { w: 800, h: 600 },
  }
}

const keyOf = (k: Inputs) => staticLayerKey(k.world, k.state, k.R, k.size)

/** Every input the static layer is drawn from, each with a change that must give a new key. */
const FIELDS: [string, (k: Inputs) => void][] = [
  ['vessel', (k) => void (k.state.vessel = 'globe')],
  ['hasLid', (k) => void (k.state.hasLid = !k.state.hasLid)],
  ['hasGrowLamp', (k) => void (k.state.hasGrowLamp = !k.state.hasGrowLamp)],
  ['lighting', (k) => void (k.state.lighting = 'night')],
  ['lampColor', (k) => void (k.state.lampColor = 'warm')],
  ['backdrop', (k) => void (k.state.backdrop = 'karst')],
  ['substrates', (k) => void (k.state.substrates = { ...k.state.substrates, soil: 99 })],
  ['waterSplit', (k) => void (k.state.waterSplit = 0)],
  ['depthOn', (k) => void (k.world.view.depthOn = !k.world.view.depthOn)],
  ['fastDraw', (k) => void (k.world.view.fastDraw = !k.world.view.fastDraw)],
  ['cam.u', (k) => void (k.world.view.cam.u = 0.4)],
  ['cam.v', (k) => void (k.world.view.cam.v = 0.4)],
  ['cam.z', (k) => void (k.world.view.cam.z = 2)],
  ['R.x', (k) => void (k.R.x += 1)],
  ['R.y', (k) => void (k.R.y += 1)],
  ['R.w', (k) => void (k.R.w += 1)],
  ['R.h', (k) => void (k.R.h += 1)],
  ['size.w', (k) => void (k.size.w += 1)],
  ['size.h', (k) => void (k.size.h += 1)],
  ['condensation', (k) => void (k.world.env.condensation = 0.5)],
  ['terrainContour length', (k) => void k.world.terrainContour.push(0)],
  ['substrateGrains length', (k) => void k.world.substrateGrains.push({ rx: 0.1 })],
  ['mineralSpots', (k) => void (k.world.mineralSpots = 0.5)],
  ['custom backdrop', () => void ((photo.current = { src: 'data:a' }), photo.revision++)],
  // Read by the cached painters but missing from the brief's minimum list
  ['terrainContour values', (k) => void (k.world.terrainContour[3] = 2.5)],
  ['substrateGrains regenerated', (k) => void (k.world.substrateGrains = [{ rx: 0.9 }])],
  ['surfaceGrains', (k) => void k.world.surfaceGrains.push({ x: 0.3 })],
  ['surfaceGrains shift+push', (k) => void k.world.surfaceGrains.splice(0, 1, { x: 0.2 })],
  ['mossCarpet', (k) => void k.world.mossCarpet.push({ x: 0.5, spread: 12 })],
  ['moldPatches', (k) => void k.world.moldPatches.pop()],
  ['mossTufts growth', (k) => void (k.world.mossTufts[0]!.r += 0.2)],
]

/** Offscreen canvases from the sprite factory, each with its own recording context. */
function offscreenCanvases() {
  const made: { canvas: { width: number; height: number }; calls: string[] }[] = []
  configureSpriteCache(() => {
    const rec = makeRecordingContext()
    const canvas = { width: 0, height: 0, getContext: () => rec.ctx }
    made.push({ canvas, calls: rec.calls })
    return canvas as unknown as HTMLCanvasElement
  })
  return made
}

/** A main context that reports its backing store and its current (DPR x camera) transform. */
function mainContext() {
  const rec = makeRecordingContext()
  Object.assign(rec.ctx, {
    canvas: { width: 800, height: 600 },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  })
  return rec
}

const count = (calls: string[], name: string) => calls.filter((c) => c === name).length

beforeEach(() => {
  photo.current = null
  photo.revision = 0
})
afterEach(() => configureSpriteCache())

describe('staticLayerKey', () => {
  it('staticLayerKey changes when each key field changes', () => {
    for (const [name, change] of FIELDS) {
      photo.current = null
      const k = scene()
      const before = keyOf(k)
      expect(keyOf(scene()), name).toBe(before)
      change(k)
      expect(keyOf(k), name).not.toBe(before)
    }
  })

  it('staticLayerKey ignores the parallax and the backdrop haze, which only the live backdrop reads', () => {
    const k = scene()
    const before = keyOf(k)
    k.world.view.par = { x: 1, y: -0.5 }
    k.state.backdropHaze = 70
    expect(keyOf(k)).toBe(before)
  })
})

describe('drawStaticLayer', () => {
  it('drawStaticLayer paints once and blits twice', () => {
    const made = offscreenCanvases()
    const main = mainContext()
    const { world, state, R, size } = scene()
    drawStaticLayer(main.ctx, world, state, R, 100, size)
    const painted = made.map((m) => count(m.calls, 'fill'))
    drawStaticLayer(main.ctx, world, state, R, 200, size)

    expect(made).toHaveLength(1)
    expect(made[0]!.canvas).toMatchObject({ width: 800, height: 600 })
    expect(painted[0]).toBeGreaterThan(0)
    expect(count(made[0]!.calls, 'fill')).toBe(painted[0])
    expect(count(main.calls, 'drawImage')).toBe(2)
    expect(count(main.calls, 'fill')).toBe(0)
    expect(world.staticLayer?.canvas).toBe(made[0]!.canvas)
  })

  it('drawStaticLayer repaints when the camera zooms', () => {
    const made = offscreenCanvases()
    const main = mainContext()
    const { world, state, R, size } = scene()
    drawStaticLayer(main.ctx, world, state, R, 0, size)
    const once = count(made[0]!.calls, 'fill')
    world.view.cam.z = 2
    drawStaticLayer(main.ctx, world, state, R, 0, size)

    expect(made).toHaveLength(1)
    expect(count(made[0]!.calls, 'fill')).toBe(2 * once)
    expect(count(main.calls, 'drawImage')).toBe(2)
  })

  it('blits the cache every frame while the relax-mode parallax drifts', () => {
    const made = offscreenCanvases()
    const main = mainContext()
    const { world, state, R, size } = scene()
    world.view.depthOn = true
    state.relaxMode = true
    let once = 0
    for (let t = 0; t < 6; t++) {
      world.view.par = { x: Math.sin(t), y: Math.cos(t) }
      drawStaticLayer(main.ctx, world, state, R, t * 16, size)
      if (t === 0) once = count(made[0]!.calls, 'fill')
    }

    expect(once).toBeGreaterThan(0)
    expect(count(made[0]!.calls, 'fill')).toBe(once)
    expect(count(main.calls, 'drawImage')).toBe(6)
    expect(count(main.calls, 'fill')).toBe(0)
  })

  it('paints live while the camera keeps moving, then caches once it settles', () => {
    const made = offscreenCanvases()
    const main = mainContext()
    const { world, state, R, size } = scene()
    const frame = (z: number) => {
      world.view.cam.z = z
      drawStaticLayer(main.ctx, world, state, R, 0, size)
      return {
        cached: count(made[0]!.calls, 'fill'),
        live: count(main.calls, 'fill'),
        blits: count(main.calls, 'drawImage'),
      }
    }
    const first = frame(1)
    const second = frame(1.1)
    const third = frame(1.2)
    const fourth = frame(1.3)
    const settled = frame(1.3)
    const steady = frame(1.3)

    // The first change repaints the cache; a second change in a row means motion, so the frame paints live
    expect(second).toMatchObject({ cached: 2 * first.cached, live: 0, blits: 2 })
    expect(third).toMatchObject({ cached: second.cached, blits: 2 })
    expect(third.live).toBeGreaterThan(0)
    expect(fourth).toMatchObject({ cached: second.cached, live: 2 * third.live, blits: 2 })
    // Settled: one repaint, then the cache is blitted every frame
    expect(settled).toMatchObject({ cached: 3 * first.cached, live: fourth.live, blits: 3 })
    expect(steady).toMatchObject({ cached: settled.cached, live: fourth.live, blits: 4 })
  })

  it('paints straight onto the frame when no offscreen context can be had', () => {
    configureSpriteCache(
      () => ({ width: 0, height: 0, getContext: () => null }) as unknown as HTMLCanvasElement,
    )
    const main = makeRecordingContext()
    const { world, state, R, size } = scene()
    drawStaticLayer(main.ctx, world, state, R, 0, size)

    expect(count(main.calls, 'fill')).toBeGreaterThan(0)
    expect(count(main.calls, 'drawImage')).toBe(0)
    expect(world.staticLayer).toBeNull()
  })
})
