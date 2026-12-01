# Faster and Smaller Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut Botanica's per-frame CPU cost, startup payload and unit-test wall time by as much as possible, and remove every line that does nothing, without changing what a player sees, any storage key or any saved JSON shape.

**Architecture:** Three independent tracks. (1) Render: split `renderFrame` into a cached static layer (redrawn only when its inputs change) and a live layer, and replace per-frame linear searches with a per-frame uid map. (2) Load: code-split overlays and drop unused dependencies. (3) Tooling: share one jsdom per worker. Dead code is removed first because it shrinks everything the other tracks touch.

**Tech Stack:** React 19, TypeScript 5.9, Vite 6, Vitest 5, Jotai 3, Canvas 2D, Playwright.

**Spec:** The "Baseline and honest targets" section below is the spec. There is no separate design doc.

## Baseline and honest targets

Measured on 2026-12-01 at commit `908006c`, branch `feat/local-save-mode`:

| Metric | Before | After | Target after this plan |
|---|---|---|---|
| `src/` size | 255 files, 20,164 non-blank lines (1,149 are comments) | 254 files, 20,147 non-blank lines | about 17,000 non-blank lines |
| Production JS | 725.8 kB (239 kB gzip), one chunk | entry 360.6 kB (122 kB gzip) + vendor 347.4 kB + five lazy overlay chunks (0.5 to 11.5 kB); overlays are always mounted so all chunks load at boot: about 731 kB total (about 233 kB gzip), the gain is vendor caching and parallel fetch, not fewer bytes | under 450 kB initial chunk, overlays lazy |
| Production CSS | 120.6 kB | 103.8 kB (remaining bytes are utility CSS from live usage; target not reached) | under 90 kB |
| `pnpm test` | 24.8 s, 914 tests, jsdom created 76 times (39% of time) | 9.5 s on an idle machine, 15 to 25 s under heavy load, 925 tests | under 12 s |
| Frame cost on the Falls Lake preset | 60 fps (vsync-capped), slowest frame 17 ms (headless Chromium, dev server; Task 1) | Normal speed: 60 fps, slowest 17 ms (vsync-bound, unchanged). Under 6x CPU throttle (Task 4): fps 23 to 25 became 31 to 32, slowest 67 to 83 ms became 50 to 67 ms | static layer under 10% of frame, specimens no longer O(n²) |

Two things the request asks for are not reachable under the project rules, and this plan says so instead of pretending:

- **"Delete half the codebase."** Export analysis finds 63 unused exported symbols and zero unused files. Comments are 6% of lines. The November maintainability refactor already removed shims. Without deleting features, the ceiling is roughly 15% (about 3,000 lines). Getting to 50% means deleting features, and every catalog id is a saved value that old gardens reference. The "Feature cuts" appendix lists what 50% would cost. Choosing any of it is the owner's decision and is not in this plan's tasks.
- **"10 times faster."** The frame loop is already capped at 60 fps by `requestAnimationFrame`. "Faster" here means less CPU per frame (more headroom on phones, cooler laptops), a smaller first load, and a faster test loop. Each track has its own number above. Where a 10x is plausible it is the static layer (hundreds of ellipses per frame become one `drawImage`).

## Global Constraints

- Run `pnpm verify` before any task is called done. Fix every failure.
- Never add an entry to `eslint.legacy.js`.
- Never edit test assertions. Only import paths, mock paths and file locations may change in tests.
- Files under 300 lines, functions under 80 lines (blank lines and comments do not count).
- No re-exports at old locations when code moves.
- Do not change behavior, storage keys (`botanica_studio_v1` and the keys in `docs/FEATURE_MAP.md`), or saved JSON shapes.
- Imports point down the layer table in `docs/ARCHITECTURE.md`.
- Every catalog id stays. Every sprite stays.
- Commit after each task with a Conventional Commits message.

## Review Focus

1. A garden saved before this change loads identically afterwards. Pinned by the existing `tests/unit/store/*` migration tests, which must not change, plus Task 6's e2e screenshot comparison.
2. The static layer must repaint when the vessel, lid, lighting, substrates, water split, backdrop, condensation band, depth toggle or canvas size changes. Task 4 tests each key field.
3. The static layer must repaint when the camera moves (zoom and pan live in `world.view.cam`). Task 4 pins `cam` in the key.
4. A mounted child whose parent was deleted this frame must detach, not crash, with the new uid map. Task 3 tests it.
5. Lazy-loaded overlays must not flash on first open on a slow connection. Task 7 wraps each in `Suspense` with `fallback={null}` and the e2e smoke test opens each overlay.

---

### Task 1: Record the frame baseline

**Files:**
- Create: `tests/e2e/perf.spec.ts`
- Modify: `playwright.config.ts` (only if the perf spec needs a longer timeout)

**Interfaces:**
- Produces: a Playwright test that loads the Falls Lake preset, turns on the perf HUD (`perfHudAtom`), samples `perfTextAtom` text for 5 s and writes `{ fps, slowestMs }` to `test-results/perf-baseline.json`.

- [ ] **Step 1: Write the test.** It navigates to `/`, applies the Falls Lake preset via the More menu (see `src/components/nav/moreMenuActions.ts`), enables the perf HUD from the same menu, waits 5 s, reads the HUD text that matches `/(\d+) fps · slowest (\d+) ms/`, and writes the JSON. The only assertion is `expect(fps).toBeGreaterThan(0)`.
- [ ] **Step 2: Run it.** `pnpm e2e tests/e2e/perf.spec.ts`. Expected: PASS and the JSON file exists. Paste its numbers into the Baseline table above.
- [ ] **Step 3: Commit.** `test(e2e): record frame-time baseline`

### Task 2: Remove dead exports, unused primitives and unused dependencies

**Files:**
- Delete: `src/components/ui/alert-dialog.tsx`, `src/components/ui/input-otp.tsx`
- Modify: `package.json` (remove `input-otp`, `shadcn`; keep `class-variance-authority`, `cn`, `radix-ui`, `lucide-react`, `sonner`)
- Modify: `src/index.css` (remove the `tw-animate-css` import only if Step 4 shows no class from it is used; otherwise keep it)
- Modify: the 63 files/symbols listed by the script in Step 1

**Interfaces:**
- Consumes: nothing.
- Produces: nothing new. Deletions only.

- [ ] **Step 1: Generate the list.** Run this and save its output in the commit message body:
  ```sh
  for f in $(find src -name '*.ts' -o -name '*.tsx'); do
    for name in $(grep -oE "^export (async )?(const|function|class|type|interface|enum) [A-Za-z0-9_]+" "$f" | awk '{print $NF}'); do
      n=$(grep -rlw "$name" src tests --include='*.ts' --include='*.tsx' | grep -v "^$f$" | wc -l | tr -d ' ')
      [ "$n" = "0" ] && echo "$f $name"
    done
  done
  ```
- [ ] **Step 2: For each listed symbol**, either drop the `export` keyword (if the file uses it) or delete the declaration (if nothing uses it). Constants that document a rule but are unused (for example `GRAVITY` in `pouring.ts` if the number is inlined elsewhere) are deleted, not kept as documentation.
- [ ] **Step 3: Delete the two unused UI primitives** and remove `input-otp` and `shadcn` from `package.json`. Run `pnpm install`.
- [ ] **Step 4: Check `tw-animate-css`.** `grep -rhoE "animate-[a-z-]+" src | sort -u` and compare against the classes that package defines. Remove the import and the dependency only if the intersection is empty.
- [ ] **Step 5: Verify.** `pnpm verify` and `pnpm build`. Expected: all green; the JS chunk is smaller than 725.8 kB. Record the new size.
- [ ] **Step 6: Commit.** `chore: remove dead exports, unused ui primitives and dependencies`

### Task 3: Replace per-frame linear item lookups with a uid map

**Files:**
- Create: `src/engine/itemIndex.ts`
- Modify: `src/engine/simulation/tick.ts:52-63` (`syncChildren`), `src/engine/render/specimens.ts:50-70` (`drawItemShadow`), and the other `world.items.find(` call sites in `src/engine/` (21 sites; list them with `grep -rn "items.find(" src/engine`)
- Test: `tests/unit/engine/itemIndex.test.ts`

**Interfaces:**
- Produces: `export function itemIndex(items: readonly PlacedItem[]): ReadonlyMap<string, PlacedItem>` in `src/engine/itemIndex.ts`. Pure. Built once per call.
- Produces: `syncChildren(world: EngineWorld, kx = 1): void` keeps its signature; internally builds the map once.
- Produces: `drawSpecimens` builds the map once per frame and passes it down to `drawItemShadow`.

- [ ] **Step 1: Write the failing tests** in `tests/unit/engine/itemIndex.test.ts`:
  - `itemIndex maps every uid to its item` (3 items, all found).
  - `syncChildren detaches a child whose parent is gone` (child with `parentUid: 'missing'` ends with `parentUid === null`).
  - `syncChildren follows the parent through the map` (child ends at `parent.x + offsetX / kx`).
- [ ] **Step 2: Run them.** `pnpm vitest run tests/unit/engine/itemIndex.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `itemIndex`** and rewrite each `.find` site to use one map built at the top of the function that owns the loop. Hot paths only (`tick`, `drawSpecimens`, `drawMarks`); one-off UI lookups may keep `.find`.
- [ ] **Step 4: Run.** The new test file and `tests/unit/engine/simulation`, `tests/unit/engine/render.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `perf(engine): index items by uid once per frame`

### Task 4: Cache the static render layer

**Files:**
- Create: `src/engine/render/staticLayer.ts`
- Modify: `src/engine/render/renderFrame.ts:40-100`
- Modify: `src/engine/world.ts` (add `staticLayer: StaticLayerCache | null` to `EngineWorld`, initialised to `null`)
- Test: `tests/unit/engine/render/staticLayer.test.ts`

**Interfaces:**
- Produces, in `staticLayer.ts`:
  - `export interface StaticLayerCache { key: string; canvas: HTMLCanvasElement }`
  - `export function staticLayerKey(world: EngineWorld, state: StudioState, R: Rect, size: { w: number; h: number }): string`. The key joins, in this order: `state.vessel`, `state.hasLid`, `state.hasGrowLamp`, `state.lighting`, `state.lampColor`, `state.backdrop`, `JSON.stringify(state.substrates)`, `state.waterSplit`, `world.view.depthOn`, `world.view.fastDraw`, `world.view.cam.x`, `world.view.cam.y`, `world.view.cam.z`, `R.x`, `R.y`, `R.w`, `R.h`, `size.w`, `size.h`, `Math.round(world.env.condensation * 20)`, `world.terrainContour.length`, `world.substrateGrains.length`, `world.mineralSpots.length`, and the custom backdrop's identity from `getCustomBackdrop()` (its `src` or `''`).
  - `export function drawStaticLayer(ctx, world, state, R, timestamp, size): void`. On a key hit it `drawImage`s the cached canvas at `(0, 0)`. On a miss it paints the cached canvas with the backdrop, lamp cone, substrates `'soil'` phase, condensation and mineral spots, through the same camera and vessel clip `renderFrame` uses today, then blits it.
- `renderFrame` keeps its signature and call order. Only the five calls above move into the static layer. Sky, base board, lamp, specimens, marks, water, pouring, mist, lamp tint, particles, rim, front frame, glass depth and lid stay live.

The `timestamp` parameter is accepted so the `RenderFn` type still fits, but nothing in the static layer may read it. If a painter inside (for example `drawLampCone`) animates on `timestamp`, leave it live and note it in the commit message.

- [ ] **Step 1: Write the failing tests** with the recording context helper in `tests/unit/helpers/recordingContext.ts`:
  - `staticLayerKey changes when each key field changes` (loop over the fields above; each produces a different key).
  - `drawStaticLayer paints once and blits twice` (two calls with equal key: one `drawSubstrates`-level fill, two `drawImage` calls).
  - `drawStaticLayer repaints when the camera zooms` (change `cam.z`, expect a second paint).
- [ ] **Step 2: Run.** `pnpm vitest run tests/unit/engine/render/staticLayer.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `staticLayer.ts` and wire it into `renderFrame`.
- [ ] **Step 4: Run** the full engine suite. `pnpm vitest run tests/unit/engine`. Expected: PASS. `tests/unit/engine/render.test.ts` counts draw calls in places; if it fails, the key is missing a field, not the test.
- [ ] **Step 5: Re-run Task 1's perf spec.** Expected: `slowest` lower than baseline. Record the numbers in the Baseline table.
- [ ] **Step 6: Commit.** `perf(render): cache the static layer between frames`

### Task 5: Share jsdom across unit test files

**Files:**
- Modify: `vitest.config.ts`

**Interfaces:** none.

- [ ] **Step 1: Set `pool: 'vmThreads'`** in the `test` block. This keeps per-file isolation and creates one jsdom per worker.
- [ ] **Step 2: Run.** `time pnpm test`. Expected: 914 passed, wall time under 12 s. If any test fails under `vmThreads` because of module-level state in `src/engine/sprites/spriteCache.ts` or `src/engine/render/backdrop.ts`, add their reset functions (`configureSpriteCache()`, `resetBackdropCache()`) to `tests/setup.ts`'s `beforeEach`. Assertions do not change.
- [ ] **Step 3: Commit.** `test: share jsdom per worker`

### Task 6: Pixel-compare a saved garden before and after

**Files:**
- Create: `tests/e2e/render-parity.spec.ts`
- Create: `tests/e2e/fixtures/falls-lake-v<STUDIO_VERSION>.json` (a save exported from the current build)

**Interfaces:** none.

- [ ] **Step 1: On `main`**, run the app, build Falls Lake, pause (`timeSpeed` 0), set lighting to `day`, and copy `localStorage.botanica_studio_v1` into the fixture file.
- [ ] **Step 2: Write the spec.** It seeds `localStorage` with the fixture before navigation, pauses, waits for two animation frames, and calls `expect(canvas).toHaveScreenshot('falls-lake-day.png', { maxDiffPixelRatio: 0.002 })`.
- [ ] **Step 3: Generate the golden on `main`** with `pnpm e2e tests/e2e/render-parity.spec.ts --update-snapshots`, commit the PNG, then switch back to this branch and run without the flag. Expected: PASS. A failure here is a real behavior change in Task 3 or Task 4; fix the code, never the threshold.
- [ ] **Step 4: Commit.** `test(e2e): pin render parity for a saved garden`

### Task 7: Code-split overlays

**Files:**
- Modify: `src/components/layout/StudioLayout.tsx` and wherever `GrowthBoard`, `AwayCard`, `TourCaption`, `SaveDock`, `PerfHud` are imported statically (find with `grep -rn "components/growth\|AwayCard\|TourCaption\|SaveDock\|PerfHud" src/components/layout src/components/stage`)
- Modify: `vite.config.ts` (add `build.rollupOptions.output.manualChunks` so `react`, `react-dom`, `radix-ui` and `jotai` land in one `vendor` chunk)

**Interfaces:**
- Produces: each overlay is `React.lazy(() => import(...))` wrapped in `<Suspense fallback={null}>`. Overlay open/close atoms in `src/store/overlay.ts` do not change.

- [ ] **Step 1: Convert the five overlays** to lazy imports at their mount points.
- [ ] **Step 2: Run** `pnpm vitest run tests/unit/components` and `tests/unit/App.test.tsx`. Component tests that render an overlay synchronously will now need `await screen.findBy...` instead of `getBy...`. That is a query change, not an assertion change, and is allowed. If a test asserts on the first render synchronously, keep the static import for that overlay and say so in the commit.
- [ ] **Step 3: Build and measure.** `pnpm build`. Expected: initial chunk under 450 kB, plus one chunk per overlay. Record sizes.
- [ ] **Step 4: Run** `pnpm e2e tests/e2e/smoke.spec.ts tests/e2e/livingTime.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `perf(load): lazy-load overlays and split vendor chunk`

### Task 8: Shrink CSS

**Files:**
- Modify: `src/index.css` (472 lines)

**Interfaces:** none.

- [ ] **Step 1: Find unused selectors.** For each class selector in `index.css`, `grep -rqw` its name in `src`. List the misses.
- [ ] **Step 2: Delete the misses.** Keep every `@theme` token and every Tailwind directive.
- [ ] **Step 3: Build.** Expected: CSS under 90 kB, `pnpm e2e tests/e2e/phone.spec.ts tests/e2e/studio.spec.ts` PASS.
- [ ] **Step 4: Commit.** `chore(css): drop unused selectors`

### Task 9: Final verification and docs

**Files:**
- Modify: `docs/ARCHITECTURE.md` (one paragraph under "How the two talk" describing the static layer and its key), `docs/FEATURE_MAP.md` (add `staticLayer.ts` and `itemIndex.ts` to the Performance and Placing rows)

- [ ] **Step 1: Run** `pnpm verify && pnpm build && pnpm e2e`. Expected: all green.
- [ ] **Step 2: Fill the Baseline table** with the final numbers and paste it into the pull request description.
- [ ] **Step 3: Commit.** `docs: describe the static render layer and item index`

---

## Appendix: Feature cuts (what reaching 50% would cost)

Not tasks. Each row deletes player-visible behavior and needs the owner's explicit yes. Line counts are non-blank TypeScript in `src/` only; each also carries tests and e2e specs.

| Cut | Lines | What breaks |
|---|---|---|
| Decor figurines (`src/engine/sprites/decor/`, `src/data/catalog/decor.ts`, glow) | about 1,100 | Every saved garden holding a decor id renders the fallback blob. Violates the "never remove an id" rule. |
| Extra fauna families (`src/engine/sprites/faunaExtra/`) | about 900 | Same as above for those species. |
| Painted backdrops (`src/engine/render/backdropPainters/`) | about 600 | `backdrop` saved field has no painter; would need a migration. |
| Phone layout (`src/components/layout/phone/`, phone hooks and tests) | about 800 | App unusable on phones. |
| Welcome tour (`useTour.ts`, `TourCaption.tsx`, overlay atoms) | about 150 | First-run guidance gone. |
| Prototype save import (`src/store/importPrototypeSave.ts`) | 129 | Players with a pre-v1 save lose it. Safe only if no such players remain. |
| Perf HUD and adaptive resolution (`perf.ts`, `PerfHud.tsx`) | about 200 | Task 1's measurement tool gone; slow devices lose the automatic detail drop. |
| Away card and catch-up (`catchup.ts`, `AwayCard*.tsx`, `engineCatchUp.ts`) | about 900 | Gardens no longer advance while the tab is closed. |

Even all eight together reach about 4,800 lines, or 24%. Half is not reachable without rewriting the sprite system itself, which is a different project.
