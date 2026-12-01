import type { Rect } from '@/data/types'
import type { StudioState } from '@/store/studio'
import { applyCamera } from '../view'
import type { EngineWorld } from '../world'
import { drawBaseBoard, drawSky } from './background'
import { drawCondensation, drawMineralSpots } from './condensation'
import { drawGlassDepth } from './depth'
import { drawLid, drawPaludariumFrontFrame } from './frame'
import { drawLamp, drawLampTint } from './lamp'
import { drawMist } from './mist'
import { drawParticles } from './particles'
import { drawPouring } from './pouring'
import { drawMarks } from './marks'
import { drawSpecimens } from './specimens'
import { drawStaticLayer } from './staticLayer'
import { drawSubstrates } from './substrates'
import { beginVesselClip, drawVesselRim } from './vessel'

/**
 * Vessel rect inside a canvas of CSS size `canvasW x canvasH`, centred on the canvas (prototype
 * getStageGeometry 1966-1970): radius = min(0.62W / max(1, 0.92·kx), 0.46H), or 0.48H in relax mode, so a
 * narrow canvas fits its width and a wide one its height. The rect is 2r tall and 2r·kx wide (square at kx = 1).
 */
export function computeVesselRect(
  canvasW: number,
  canvasH: number,
  relaxMode = false,
  kx = 1,
): Rect {
  const r = Math.min((canvasW * 0.62) / Math.max(1, kx * 0.92), canvasH * (relaxMode ? 0.48 : 0.46))
  const cx = canvasW * 0.5
  const cy = canvasH * 0.5
  return { x: cx - r * kx, y: cy - r, w: 2 * r * kx, h: 2 * r }
}

/**
 * Draws one frame. `view` is the CSS-pixel canvas size (for the sky and the camera); when omitted it is
 * recovered from `R`, which is exact for rects produced by `computeVesselRect`.
 * The sky is drawn flat; everything from the base board to the lid is drawn through `world.view.cam`.
 * The caller owns the DPR transform and save/restore around this call.
 */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  world: EngineWorld,
  state: StudioState,
  R: Rect,
  timestamp: number,
  view?: { w: number; h: number },
): void {
  const size = view ?? { w: (R.x + R.w / 2) * 2, h: (R.y + R.h / 2) * 2 }

  // 1. Sky backdrop (not zoomed), then the camera for everything else, starting with the base board
  drawSky(ctx, state, size)
  ctx.save()
  applyCamera(ctx, world.view.cam, size.w, size.h)
  drawBaseBoard(ctx, R)
  // 2. Overhead gooseneck halo lamp
  drawLamp(ctx, world, state, R, timestamp)

  // 3. Everything inside the glass is clipped to the vessel path
  ctx.save()
  beginVesselClip(ctx, world, state, R, timestamp)
  // 3A-4. The static layer: the lamp's light cone and the soil substrates (land strata, pool gravel bed, bank,
  // surface grains, moss & mold). The backdrop is drawn live; only the cone and substrates are cached until the key changes.
  drawStaticLayer(ctx, world, state, R, timestamp, size)
  // 5. Placed flora, waterfall hardscapes & fauna
  drawSpecimens(ctx, world, state, R, timestamp)
  // 5B. Dashed rings and pulsing pings around marked items
  drawMarks(ctx, world, state, R, timestamp)
  // 6. Translucent pool water with pump-driven ripples (nothing when there is no pool)
  drawSubstrates(ctx, world, state, R, timestamp, 'water')
  // 6B. Pour container cursor & falling material stream
  drawPouring(ctx, world, state, R, timestamp)
  // 6C. Mist spray droplets, beads on leaves & soil, spray-bottle cursor
  drawMist(ctx, world, state, R, timestamp)
  // 6D. Warm lamp colour cast over everything drawn so far
  drawLampTint(ctx, world, state, R, timestamp)
  // 7. Ambient spores, micro-droplets & night fireflies
  drawParticles(ctx, world, state, R, timestamp)
  // 7B. Condensation fog & droplets on the inside of the glass
  drawCondensation(ctx, world, state, R, timestamp)
  // 7C. White mineral spots left by hard-water misting
  drawMineralSpots(ctx, world, state, R, timestamp)
  ctx.restore()

  // 8. Glass rim, paludarium front frame, the pane's lit edge and reflection (depth on), cork lid
  drawVesselRim(ctx, world, state, R, timestamp)
  drawPaludariumFrontFrame(ctx, world, state, R, timestamp)
  drawGlassDepth(ctx, state, R, world.view.depthOn)
  drawLid(ctx, world, state, R, timestamp)
  ctx.restore()
}
