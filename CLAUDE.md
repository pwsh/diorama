# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Repo at a glance

This repo is the **Diorama** TypeScript + Vite + Lit panel. It is a graphical
design interface for Home Assistant: build a virtual copy of your home, see
live device state in spatial context, click anything to control it. First-class
LD2450 mmWave radar support; generic for any HA entity.

The companion LD2450 ESPHome firmware lives in a separate repo / paths and is
not present here. Diorama still expects LD2450 entity naming conventions when
binding (see `sensor-discovery.ts`).

---

**Project status & pick-up guide**: `docs/STATUS.md` — current state, release
runbook, working practices, open threads. The original Sims-2000 arc plan
lives in `docs/DESIGN-sims.md`. The "World Outside" arc (BLE identity/trilateration
+ identity fusion, GPS geo-calibration, weather) is planned in `docs/DESIGN-world.md`
and **shipped through B3** (all phases). Deterministic renderer test pages (the
verification harness) live in `test-pages/` (see its README).

**Future-work references**: `docs/ROADMAP.md` ranks unshipped HA integrations;
`docs/models/` holds model/animation build references for household categories
(appliances, furniture, lighting, decorations, plants, misc); `docs/research/`
holds build-ready per-item research for every outstanding roadmap/backlog item
(HA data model + Diorama design + integration checklist) plus deployment/design
guides (kiosk platforms, home theater, skinning textures) — start at
`docs/research/README.md` (index + cross-cutting primitives + build order);
`docs/demo-houses/` holds 8 reconstruction-ready floor-plan specs (studio →
large multilevel) buildable straight into the `Floor`/`Room`/`Wall`/`Furniture`
model — see `docs/demo-houses/README.md`.

**Docs site & demo floorplans**: the published documentation site
(https://pwsh.github.io/diorama/ — home + user guide (14 pages incl. the
2026-08-05 "Vehicles & aircraft" page) + model-GIF gallery (779 subjects / 14 pages incl. vehicle-models + flying-models) under
`/models/` + floor-plan library under `/floorplans/` + the **live editable demo**
under `/demo/`, see "GitHub Pages live demo") is generated into the
gitignored `docs-site/` by `npm run docs:site` (home + guide from
`scripts/docs-site/guide/*.md`), `docs:gallery` (GIF gallery),
`docs:floorplans` (per-plan screenshots — 2D + iso per floor + glass-house —
captured from the REAL built app in offline mode over CDP, driven through the
`window.__dioramaPlanner` handle), and `docs:demo` (copies `dist/` + floorplan
envelopes into `docs-site/demo/`), all sharing `scripts/docs-site/shell.mjs`;
`docs:publish` force-pushes the tree to the `gh-pages` orphan branch (github
remote only). See `docs/GALLERY.md`. The 18 importable demo floorplan configs
(2026-07-29 coverage campaign: ALL 96 furniture kinds, 26/26 light kinds and
8/8 door kinds are now placed across the library; the appliance showroom is a
20000×14000 5-zone build incl. a lighting gallery + mechanical room; NB
`lib.mjs`'s `floor(spec)` has NO spec key for thermostats/valves/plugs/
infoCards/actionButtons/projectors/pools/calendarPanels/alertBeacons/
sprinklerZones/flagpoles/rulers — attach them to the returned `f` AFTER
`floor()`, the pattern 4+ plans now use)
in `docs/floorplans/*.json` (committed; export-envelope format) are GENERATED —
edit the builder modules in `scripts/floorplans/plans/*.mjs` and re-run
`npm run floorplans:build` (validates against the real `geometry.ts`: closed
loops, room anchors, opening snap distance, kinds, stair-link pairs).
**Physical-plausibility checks (2026-07-20, `scripts/floorplans/physical.mjs`
+ validate.mjs checks 9–16, 503 total — 6 global + 15 per floor + 1 multi-floor
stair-link)**: doorway clearance (no nav-blocking piece in a
door's span × 2·`DOOR_CLEAR` 600 mm OBB — same block/exempt rules as
`_buildNav`), furniture-vs-solid-wall overlap (openings excised via the real
`wallCutsForSegment`; mountable/wall-plane/stairs exempt — **the old blanket
`elevation ≥ 300` exemption is GONE (2026-07-30): elevated pieces are excused only
when `depth ≤ WALL_MOUNT_MAX_DEPTH` 300, i.e. genuinely plate-like — a stacked
dryer at 990 mm was hiding in a wall behind it; rugs capped at `RUG_OVERLAP_TOL` =
wall thickness**), **check 13 (2026-07-30): bodied LIGHT fixtures vs walls**
(fireplaces were invisible to check 10 — one plan had a firebox opening INTO a
wall; `lib.mjs`'s settle pass now also runs the REAL `snapFireplaceToWall`/
`snapFloodlightToWall`/`snapExhaustToWall` via `settleLights()`), **nav
reachability** (a faithful `_buildNav` replica — **GUARDED by the differential
`test-pages/nav-parity-test.html` (`NAVPARITY PASS 70/70`, 8 fixtures incl. the window-vs-door twin (a window-only gap must NOT merge regions), cell-for-cell +
region-label agreement, mutation-tested): any `_buildNav` change → run that page; the guard's
first run caught the replica missing the sunken-stairs nav rails and custom-recipe def
resolution, both fixed 2026-07-29** — 150 mm grid, `PERSON_R` 170
inflation, wall capsules, 8-neighbour fill — asserting every room resolves to
ONE region per floor, tiny closets under `MIN_STANDING_CELLS` exempt), and
seat alignment (a table-captured chair must aim its −Z front at the tabletop's
NEAREST point within 35°, not overlap it). `lib.mjs`'s `floor()` also runs a
deterministic **settle pass** (`settle:false` opts out) mirroring the app's
on-drop behavior: chairs rotate to face their host edge + tuck, wall-colliding
pieces nudge out along the normal. That pass fixed ~150 wall-sunk pieces and
~50 backwards chairs — **the plans had been authored "+Y = front" while the
renderer's SitSpot normal, 2D chevron and humanoid facing are all local −Z**.
**That settle pass only ever corrected pieces carrying `def.seat`, so the SAME
"+Y = front" defect survived untouched in everything else until 2026-08-09**,
when a full library audit corrected **~400 furniture entries across all 18
plans** (beds onto canonical kinds/footprints with headboards on the wall,
~250 wall-backers turned to face the room, seats aimed at their conversation
focus, body interpenetrations resolved) — with ZERO non-furniture diffs in any
generated store. **Every one of those defects passed a green 425/425 run**,
which is why checks 14–16 exist:
- **Check 14 `bodyOverlaps`** (`BODY_OVERLAP_TOL` 250 mm) — checks 9–13 only
  ever measured a piece against WALLS or DOORS, so 305–650 mm furniture merges
  (a dishwasher inside a fridge, a coffee table inside an ottoman, a nightstand
  half-buried in a king bed) passed everything. Same-elevation
  (`STACK_ELEVATION_MM` 100) floor-standing non-mountable solid bodies only.
  Exemptions, each load-bearing: the **fitted casework run** (both kinds in
  `FITTED_RUN_KINDS` AND one a `WORKTOP_ANCHOR_KINDS` counter/island/cabinet —
  so counter×fridge lapping 512 mm lengthwise is the galley idiom while
  dishwasher×fridge is still a defect), **L/U sectionals** (the rotated bbox is
  not the body — the re-entrant corner is where the coffee table belongs), the
  `tv|tv_stand` stack, **planting** pairs (a bush at a tree's base), and
  **seat × host** (check 12 owns that at its own 200 mm tol). Threshold is
  DATA-DERIVED: every legitimate non-exempt lap in the library sits ≤ 205 mm,
  every confirmed defect ≥ 252 mm.
- **Check 15 `reversedBackers`** (`BACKER_FRONT_GATE` 450 / `BACKER_BACK_MIN`
  600) — THE systemic defect: a piece whose functional front is jammed against
  a wall with the whole room behind it. Everything downstream reads that front
  (2D chevron, humanoid facing, standing activity anchors, cabinet doors,
  screens, seat openings), so a reversed piece puts the avatar inside the wall.
  **A 150 mm front gate UNDER-REPORTS badly** (207 found vs 232 real) — 450 mm
  is the person-width band below which nobody can stand at the piece. Three
  false-positive classes are designed out: 5 samples across the face must ALL
  be blocked (a single centre ray reports a counter whose midpoint lines up
  with a partition END), the wall must be within 30° of PARALLEL (a
  perpendicular stub is a corner, not a backing wall), and `usedFromBothSides`
  exempts a 4-sided table (an `eat_at_table`/`work_at_desk` host with a
  captured seat BEHIND it). `frontArrow === false` kinds (island/ottoman/stool/
  plants) and the shapeless `block` fallback opt out. **SIGN CONVENTION — an
  agent inverted this once and only caught it by probing**: `frontVector(r) =
  (−sin r, −cos r)` ⇒ r 0 faces −Y, **r 90 faces −X (WEST), r 270 faces +X
  (EAST)**.
- **Check 16 `openingWallBurials`** — check 10 measures against
  `solidWallRuns`, where `wallCutsForSegment` has EXCISED every door and window
  (deliberately, so a window seat or a radiator under a bay reads clean). The
  side effect is a blind spot **the width of every opening**: a bookshelf shoved
  into the wall behind a window measures exactly 0 mm and check 10 says nothing.
  This re-measures the same footprints against the UNEXCISED centerlines with
  the same `wallCollidable` exemptions and tolerance, so the only pieces it can
  add are ones sitting in an opening (kitchen sinks and ranges centred ON
  exterior walls under their windows — 9 real cases). NB SAT depth saturates at
  the 100 mm wall thickness. `settleWalls` deliberately keeps using the EXCISED
  runs — an author may legitimately want a piece in a bay, so the check REPORTS
  rather than the settle pass silently moving it.
Negative control for all three: **19 / 232 / 9 findings on the pre-fix library,
0 / 0 / 0 on the fixed one.** `lib.mjs`'s `settleSeats` and `physical.mjs`'s
`seatAlignment` also pass the floor's walls as `seatBelongsToTable`'s trailing
wall guard and skip `NON_TABLE_SEAT_KINDS` — byte-identical on the corrected
library, and on the PRE-fix library it un-captures exactly the two cross-
partition toilets the audit had to hand-nudge around.
Build output is byte-deterministic WITHIN a day (build.mjs stamps `exportedAt` with today's date — a re-run on a later day rewrites that one field in all 18 JSONs; revert date-only diffs when nothing else changed).

## Layout

```
.
├── package.json               # name: diorama; vite ^8 (needs node 20.19+ or 22.12+)
├── tsconfig.json
├── vite.config.ts             # base: './'; two entries; STABLE unhashed output filenames (see gotchas)
├── index.html                 # mounts <diorama-app> (iframe/standalone entry)
├── hacs.json                  # HACS zip_release config
├── .github/workflows/         # ci.yml (typecheck+build+invariants on push/PR), release.yml (HACS zip)
├── public/                    # favicon
├── sweethome3d/               # example SH3D OBJ/MTL export for testing model import
└── src/
    ├── main.ts                # bootstrap (just imports ./ui/app.js)
    ├── panel.ts               # panel_custom entry → dist/diorama-panel.js (HA injects hass)
    ├── types.ts               # domain types: Floor, Sensor, MotionSensor, Light,
    │                          # SwitchFixture, Furniture, FurnitureKind, LightIconKind, BgImage, Store, ...
    ├── storage.ts             # localStorage cache (key: diorama:store:v1)
    ├── model-store.ts         # IndexedDB store for imported OBJ/MTL text (db: diorama-models)
    ├── avatars.ts             # avatar-pack types + registry + core pack + resolve fns
    │                          # (pure, three.js-FREE — shared by app graph AND renderer chunk)
    ├── avatar-store.ts        # IndexedDB store for user-imported avatar packs (db: diorama-avatars)
    ├── avatar-packs/          # built-in pack data (manifest.ts eager; bodies lazy chunks)
    ├── geometry.ts            # transforms, snap, point-in-polygon, fixture-prop defaults,
    │                          # FURNITURE_KINDS, SENSOR_PALETTE, hex/lighten utilities
    ├── ha-client.ts           # HA WebSocket client + getDevices/getEntityRegistry/get|setUserData
    ├── ha-panel-adapter.ts    # HaApi impl riding the hass object HA injects (panel mode)
    ├── sensor-discovery.ts    # LD2450 entity discovery per device (slug regexes)
    ├── three-renderer.ts      # Three.js 3D scene + raycast click handling + animated humanoids
    ├── planner.ts             # central state class, source of truth for store + per-sensor live state
    ├── canvas-render.ts       # 2D canvas drawing functions
    ├── canvas-hit.ts          # 2D hit tests
    ├── canvas-interact.ts     # mouse/touch handlers, zone editor, fixture click-vs-drag
    ├── time-of-day.ts         # resolveScenePreset (lighting) + resolveTimeBucket
    │                          # (morning/day/evening/night/late_night) — shared by
    │                          # lighting, activities, bubbles; prefers sun.sun elevation
    ├── styles.ts              # shared CSS (injected at document level; light-DOM components)
    └── ui/
        ├── app.ts             # <diorama-app> root
        ├── auth-screen.ts     # <diorama-auth>
        ├── topbar.ts          # <diorama-topbar>
        ├── sidebar.ts         # <diorama-sidebar>  (tools, sensors, motion sensors, furniture, fixtures, bg, data)
        ├── canvas-2d.ts       # <diorama-canvas-2d> wrapper (RAF loop + interactions)
        ├── three-view.ts      # <diorama-three-view> wrapper (mounts ThreeDRenderer + raycast routing)
        ├── num-commit.ts      # commit-on-change for numeric <input>s (data-model re-sync + pending-edit blur)
        └── modals.ts          # <diorama-floor-modal>, <diorama-zone-edit-bar>,
                               # <diorama-entity-picker>, <diorama-light-config>,
                               # <diorama-settings-drawer>
```

## Commands

```bash
npm install
npm run dev          # vite dev server, hot reload at http://localhost:5173
npm run typecheck    # tsc --noEmit (run before assuming a feature works)
npm run build        # tsc -b && vite build → ./dist (two entries, see below)
npm run preview      # vite preview of the build
npm run deploy       # build + copy dist/ to the live HA instance (HACS dir on the SMB share)
npm run deploy:watch # save → rebuild → redeploy loop against live HA (no tsc; typecheck separately)
```

No test suite exists; `npm run typecheck` + `npm run build` are the verification gates. CI (`.github/workflows/ci.yml`) runs those two on every push / PR (Node 22), then a "Verify build invariants" step (chunk split, unhashed filenames, `?v=` on every chunk import — see "Upstream review").

The deploy scripts drive the `haDeploy` plugin in `vite.config.ts` (gated on `DIORAMA_DEPLOY=1`): after each build it copies `dist/` to HA's `www/community/diorama/` — where the HACS-installed panel (`/hacsfiles/diorama/diorama-panel.js`) loads from. The target is machine-specific and intentionally not committed: set `HA_WWW_DIR` (+ optional `HA_SMB` for gio auto-mounting of the Samba share) or create the gitignored `deploy.local.json` (copy `deploy.local.example.json`). It copies file-by-file — `fs.cpSync` dies with ENOTSUP on GVFS FUSE mounts. A HACS update/reinstall overwrites that dir; redeploy after. Hard-refresh the browser after a deploy (stable filenames + aggressive caching).

## Deploy

```bash
npm run build
# Copy dist/ to HA: config/www/diorama/
```

Two integration modes (both built from the same dist/):

**HA 2026.8 panel hosting (2026-08-06, user-reported total panel-layout collapse — root-caused in a real HA 2026.8 Docker repro)**: HA frontend 2026.8 (PR #53127) styles `ha-panel-custom` itself (`display:block` + safe-area padding) but sets NO height — previously it was an unstyled `display:inline` element that established no containing block, so the panel's `height:100%` silently resolved against `ha-drawer`'s app-content. Under 2026.8 a percentage height computes to `auto` → the panel sizes to content → canvas 0-height, toolbar at top, sidebar unscrollable (mobile panel measured 197 px). Fix in `src/panel.ts` ONLY (panel-mode entry — standalone/iframe/card byte-identical, verified): the panel element SELF-SIZES — `height = viewportHeight − ownTop − hostPaddingBottom` with `ownTop` read while collapsed to 0 (content must not feed back into where we start), own per-side safe-area padding `max(0, inset − hostPad)` via native CSS `calc()` (each inset reserved exactly ONCE whichever generation of host applies it), re-measured on resize/orientation/visualViewport + a ResizeObserver on the host (rAF-coalesced, signature-gated). Works on ≤2026.7 (emulated: host applies nothing → we apply everything) and 2026.8 (host pads → we don't double-pad), converging on identical content boxes. **Panel element lifecycle (2026-09-26 review batch)**: `disconnectedCallback` DEFERS teardown one macrotask (`_teardownTimer`) — HA re-parents panels on navigation, so a detach immediately followed by a re-attach keeps the app + planner; a genuine detach removes `<diorama-app>`, `dispose()`s the planner, `close()`s the adapter and resets to a fresh `HassPanelAdapter`; the next attach (or `set hass` while connected) boots a FRESH planner from the last `hass`. **`handle_safe_area` stays OMITTED from the README's panel_custom YAML**: core 2026.8.0's YAML schema REJECTED the key (`Invalid config for 'panel_custom'` — the panel failed to load entirely); 2026.8.2 (core PR #178598) accepts `handle_safe_area: true` as an opt-OUT of the host's safe-area padding. Diorama's self-sizing already reserves each inset exactly once under either host behavior, so the key buys nothing — and omitting it works on EVERY version, whereas adding it breaks ≤2026.8.1.

**Native panel (preferred — no token, HA handles auth):**
```yaml
panel_custom:
  - name: diorama-panel
    sidebar_title: "Diorama"
    sidebar_icon: mdi:floor-plan
    url_path: diorama
    module_url: /local/diorama/diorama-panel.js
    embed_iframe: false
```

**Iframe fallback (long-lived token pasted into the auth screen):**
```yaml
panel_iframe:
  diorama:
    title: "Diorama"
    icon: mdi:floor-plan
    url: "/local/diorama/index.html"
    require_admin: false
```

---

## Architecture (load-bearing)

### Single source of truth
`Planner` (in `planner.ts`) owns:
- `store` — persisted state (floors, sensors, walls, furniture, motion sensors, lights, switches, bg images).
- `hass` — WebSocket client.
- Per-sensor live state (`discBy`, `zonesBy`, `objectsBy`, `lerpBy`, expansion sets, edit-object indices).
- Drag / edit-zone / drawing-wall transient state.
- View, tool, active-sensor / active-motion ids, pan/zoom (`viewCenter`, `zoom`).
- `pendingFurnitureKind` — runtime-only, controls which furniture kind the next drop creates.

UI Lit components are thin wrappers that read planner state and dispatch events (CustomEvents that bubble) back. Lit renders to **light DOM** (`createRenderRoot() { return this; }`) so shared CSS applies and native form behavior is preserved.

### Two event channels
- `live` — fires on every HA `state_changed` event (~10 Hz). The 2D canvas RAF reads planner state every frame, so it doesn't usually need to subscribe; the event exists for non-canvas consumers.
- `config` — fires only on structural changes / `number.*` / `switch.*` updates. Sidebar + topbar subscribe; Lit reconciles surgically and focused inputs survive.

`_isSlowEntity(id)` decides which channel. **The old blanket "`number.*`/`switch.*` always slow" rule is GONE (2026-08-01 churn fix — unrelated house entities were bumping configRev and rebuilding the whole 3D floor at idle every few seconds)**: the number./switch. branch now consults a MEMBERSHIP set — `_slowIdSet` (every bound entity id swept from the WHOLE store, all floors + store-level configs; rebuilt lazily when `_slowIdsRev !== _storeRev` or a structural refs fingerprint (floor/fixture-array identities + lengths) moved, never emits during rebuild) plus `_slowIdPrefixes` (`number.<deviceSlug>_`/`switch.<deviceSlug>_` per BOUND mmWave sensor — NOT a discBy sweep: discovery stores slugs and synthesizes zone entity ids on demand, and ESPHome trickles entities in after the discovery cache, so only a prefix rule keeps the load-bearing zoneCache sync alive). Unrelated `number.*`/`switch.*` traffic is now LIVE-only (no configRev bump, no 3D rebuild). Every other scoped rule is unchanged; non-number/switch ids in the set are inert (only that branch consults it). **Set-based since the (2026-09-26 review batch)**: `_storeRev` (bumped ONLY in `save()`, `_applyLoadedStore` and `bindSensor` — NOT on every `emitConfig`, which used to rebuild the sets on nearly every bound number./switch. event) keys the store-wide `_slowIds()`; `_ifaceIds()` holds CURRENT-FLOOR `Set`s keyed `${_storeRev}|${currentFloorId}` + an allocation-free refs fingerprint — `cfg` (every non-number/switch config-path id, replacing ~30 `.some` scans per event), plus per-detector interest sets (`door`/`cam`/`appl`/`cal`/`weather`) so `_detectDoorbells`/`_detectCameraAlerts`/`_detectApplianceEvents`/`_detectWeatherEvents` early-return on an unrelated entity (the first event after the sets rebuild runs every detector in full so new bindings seed silently). The old `.some` ladder survives as `_isSlowEntityLadder` (test parity). Test `churn-test.html` (`CHURN PASS 48/48`). Slow-path sync is skipped while a drag or zone-edit is in flight to avoid HA's stale read clobbering an in-progress edit.

### Two connection modes
`HaApi` (interface in `ha-client.ts`) is the connection surface Planner + UI use. Two implementations:
- `HassClient` — standalone WS + long-lived token (iframe mode, `index.html` entry).
- `HassPanelAdapter` (`ha-panel-adapter.ts`) — rides the authenticated `hass` object HA injects into `panel_custom` panels (`src/panel.ts` entry → `dist/diorama-panel.js`). First `set hass` grabs `hass.connection`, subscribes to `state_changed`, maintains its own states map so Planner semantics match both modes.

`Planner.connect(url, token)` wraps `connectWith(new HassClient(...))`; panel mode calls `connectWith(adapter)` directly and `App.adoptPlanner(p)` (skips the token auth screen).

**Lifecycle (2026-09-26 review batch)**: `HaApi.callService` now resolves `Promise<ServiceCallResult {success, error?}>` in ALL clients and NEVER rejects (disconnected / not_connected / offline → `success:false`). `HassClient`: the URL goes through the pure `haWebSocketUrl(base, fallbackOrigin)` (scheme-less hosts, http→ws / https→wss, path prefix kept; null = unusable → status `error`); every pending request is SETTLED `{success:false, error:{code:'disconnected'}}` on socket close / retire; confirmed subscriptions (`mqtt/subscribe`, `persistent_notification/subscribe`) are REPLAYED with fresh ids after re-auth; a late event from a retired socket is identity-guarded; after `auth_invalid` it does NOT schedule a reconnect; `close()` is terminal (no reconnect, subscriptions dropped). `HassPanelAdapter` listens to the HA connection's `ready` (re-emit connected + `refreshStates()` resync — states missed while HA's socket was down) / `disconnected` events, keeps its `state_changed` unsub, and `close()` detaches all of it. `LocalApi.close()` drops listeners. **`Planner.dispose()`** (idempotent) flushes a pending debounced HA save, clears every timer/poll/subscription it owns (fusion, calendars, weather + forecasts, flights + ISS, bind-sync retries, toilet flushes, BLE solves, zone/object write timers, presence recorder + remap, geo-calib pump, Alert Center), stops the MQTT bridge, removes its `visibilitychange` listener and calls `hass.close?.()`; every restart path checks `_disposed`. Called by `App` before a (re)launch replaces the planner (each auth-screen connect used to leak a Planner + a forever-reconnecting HassClient), by `panel.ts` teardown, and by nothing on the shared Lovelace planner (it lives for the tab).

### Lazy 3D chunk (code splitting)
`three-view.ts` imports `three-renderer.js` **type-only** at the top and does the real `await import('../three-renderer.js')` inside `firstUpdated`. That keeps three.js (~600 kB minified / ~157 kB gzip) out of the startup bundle — the 2D-only path loads ~178 kB. Don't add a static value import of `three-renderer.js` (or `three`) anywhere outside that dynamic import or the split silently collapses.

### Sims-style rendering (the whole 3D look — load-bearing)
The 3D view renders in a 2000-era-Sims style. There is NO PBR path anymore:

- **Materials**: everything goes through `ThreeDRenderer._mat(params)` — a factory
  returning `MeshToonMaterial` with one shared 4-step `DataTexture` gradient map
  (NearestFilter, cached in `_gradientMapTex`). It accepts
  `MeshStandardMaterialParameters` so legacy call sites converted mechanically;
  PBR-only knobs (`roughness`/`metalness`/`envMapIntensity`) are silently dropped.
  Colors get a saturation push in `_simsColor`. **Never construct
  `MeshStandardMaterial` directly** — new builders call `this._mat({...})`.
- **No tone mapping, no PMREM environment** (`NoToneMapping`; `scene.environment`
  unset). Preset light levels in `applyScenePreset` are tuned for this — a strong
  directional sun component is what makes the toon bands show.
- **Shadows**: `renderer.shadowMap` is **disabled**. `_shadowFlags` is a kept-for-
  interface-stability no-op. Soft radial **blob-shadow decals** replace shadow maps:
  `_blobShadow(rx, rz)` returns an alpha quad using the shared `_blobTex`
  CanvasTexture. Furniture builders add one automatically (skipped for rugs, the
  stairs family, and elevated pieces); each humanoid rig carries one (`h.blob`),
  re-grounded every frame in `updateTargets` so it stays on the walking surface
  while the body bobs / sits. Don't give blob quads a negative renderOrder — the
  opaque floor would paint over them.
- **Cartoon outlines**: `_addOutlines(root, thick, minDim)` adds inverted-hull
  shells — child meshes SHARING the host geometry, `BackSide`, one shared dark
  `_outlineMaterial` (polygonOffset on), scaled outward per-axis about the
  geometry bbox center. Applied to furniture groups, door panels, light-fixture
  bodies, and humanoids. Transparent materials, thin sheets (<8 mm), and small
  parts (<minDim) are skipped; `userData.outline` marks shells,
  `userData.outlineSkip` opts a mesh out. Thickness staggers 3 mm per shell —
  shells of ABUTTING boxes can land coplanar and z-fight (the shared
  polygonOffset can't break a shell-vs-shell tie).
- **Coincident-face gotcha**: composite builders must NOT give two sibling boxes
  exactly coplanar visible faces (e.g. sofa plinth vs armrest, bed blanket vs
  mattress foot — both fixed). PBR shading used to mask these; flat toon banding
  makes them hatch visibly.
- **Humanoids** are Sims-flavored: oversized head/hands, a spinning green
  **plumbob** octahedron above the head (`h.plumbob`, spun from the absolute
  clock in `updateTargets`).
- **Faces** (built in `_buildHumanoid`, front = local −Z): every rig gets
  readable features scaled to the oversized head — a white-sclera eye sphere +
  proud dark iris/pupil (`makeEye`), an angled dark brow (`makeBrow`), a small
  darkened-skin nose bump (`noseMat` = skin ×0.8 so it catches its own toon
  band), and a slim dark smile (mid segment + up-turned corner segments). Skin
  ears (`makeEar`) are added on the sides EXCEPT for kinds wearing side-covering
  hair/hood/helmet/animal-ears (`EAR_SKIP`); cyborg shows only its organic (−x)
  ear. Kind-specific eyes (visor / almond / shades / slit / redvisor / halfred)
  keep their look and skip the generic eyes; robot (visor) and ninja (slit) stay
  faceless/masked. Eye whites + emissive eyes carry `userData.outlineSkip`.
  **Hats/hair must clear the eye band**: any accessory dome (hacker hood,
  supermodel hair cap) is a downward bowl whose rim is horizontal, so it's
  raised + tilted back (`rotation.x`) with a trimmed `phiLength` so the front
  rim rides above the brow instead of draping to eye level.
- Shared style resources (`_gradientMapTex`, `_blobTex`, `_outlineMaterial`) are
  created once and disposed only in `destroy()` — per-instance disposal must NOT
  touch them (`_disposeSubtree` disposes materials but not maps, which is what
  makes the shared textures safe — and since the (2026-09-26 review batch) it also SKIPS shared
  materials: `_outlineMaterial`, `_frontArrowMat`, or any material tagged
  `userData.shared`).

### HACS
`hacs.json` uses `zip_release: true` + `filename: diorama-card.js`; `.github/workflows/release.yml` attaches the SAME zip twice, as `diorama.zip` (manual installs) and as `diorama-card.js` (a zip despite its name). Never rename it back: HA 2026.12's built-in Marketplace (HACS's successor, `homeassistant/components/marketplace`) unzips the asset `filename` names, then refuses the install unless a file of that name came out of it (`installed_resource_missing`, "The installed content has no diorama.zip"), and both installers point the dashboard resource at that name. Module URL under HACS is `/hacsfiles/diorama/diorama-panel.js`. The zip mode is required because the build is multi-chunk (code-split three.js) — single-file HACS plugin mode would break the dynamic import.

### 3D dirty-key rebuilds (perf — load-bearing)
`three-view.ts._tickOnce` does NOT rebuild the scene every frame. Each group has a dirty key (`_keyFloor`, `_keyDoors`, `_keySensors`, `_keyMotion`, `_keyLights`, `_keyZones`, `_keyHalos`, `_keyModel`); the corresponding `update*` renderer call only fires when its key changes. Keys combine `planner.configRev` (bumped in every `emitConfig`) + the relevant bound-entity states. Exceptions:
- Targets (`updateTargets`) run every frame — persistent humanoid rigs mutate in place.
- **Fire flicker is REGISTERED, not baked (2026-08-10, user-reported perf — this REPLACES the old "an ON fireplace forces `updateLightsSwitches` every frame" exception).** A lit hearth / fire pit / heat lamp and a `flash`-flagged logic light used to compute their flicker INSIDE the builder, so three-view randomized `_keyLights` and rebuilt the ENTIRE light group every frame — 3.1–3.8 ms against an 11–13 ms render on a 200-piece / 24-light plan, i.e. **lighting a fire cost ~22 % of the frame rate** (worse on a busy plan — the reporting user measured 44 %) — and it is what made the stale-`matrixWorld` pick hazard PERMANENT rather than a rare race (see "3D fixture click"). The channels now register at build into `_lightFlickers` (**ONE entry per FIXTURE, never per channel** — a hearth's pool, embers, flames and point light must flicker in UNISON, exactly as the single shared `flickerMul` made them; the `fire` case also carries the warm-colour scale `cs`, the old `f1`) and `_fireFlames` (flame + hot-core cones: built at BASE height and posed per frame by `_applyFireFlame` writing `scale.y` + position + roll — a cone is centred on its origin, so seating the origin at `baseY + baseH·s/2` is arithmetically identical to re-extruding it). `_advanceLightFlickers()` runs from `_animate` beside `_advanceClimateGlows` (zero per-frame allocation, measured 0.001 ms) **AND once at the tail of `updateLightsSwitches`** so a rebuild never shows a neutral-brightness pop frame. Reset lives at the TOP of `updateLightsSwitches` BEFORE `_clearGroup` (the closures hold materials about to be disposed) plus `clearTransientGroups`/`destroy`. **`Math.random` in an ADVANCE is fine** — the house rule bans it in a BUILDER that reruns under a dirty key, and this refactor is what makes that rule hold here. three-view's force is GONE; `_keyLights` gained a `_flash` term (a flash starting/stopping changes which channels exist, and nothing else in the key is guaranteed to move with it). Envelope pinned before/after — every driven channel's min/max/mean matches its closed form, means within 1.8 % over 150 draws (firepit-test §6, `FIREPIT PASS 110/110`; G17 = 40 ticks with a lit pit → 0 rebuilds, G18 = putting it out → exactly 1).
- Still legitimately force-rebuilt per frame: **alarming safety sensors + active alert beacons** — so `_syncPickMatrices` stays load-bearing and firepit-test §F stays a live pin (it calls `updateLightsSwitches` directly, and its generality case is an alarming detector).
If you add a renderer input (new prop, new entity dependency), **add it to the corresponding key** or the scene won't update.

**Key hygiene (2026-09-26 follow-up batch)**: (a) STRUCTURAL key parts (wall hash, ground/pool/presence-zone point strings, the appliance-hash qualifying filter, the avatar-interactive appliance list) are memoized via three-view's `_memo(slot, arr, build)` — valid while `configRev` + floor id + the source array's identity/length match — so an idle tick is string compares; only live-state terms run per tick. Long structural strings are folded as FNV-1a hashes (`fnvHex`/`pointsHash`), never truncated (the TV news-ticker key used to `slice(0,120)` the headlines, so later headline changes never rebuilt). (b) **Post-merge scene flags**: `_keyFloor`/`_keyGround`/`_keyPool` fold `!!sc3.glassHouse` (and `_keyFloor` also `wallCutaway`) from `_sc3()` — a card's live `scene3dOverride` changes them with NO configRev bump. (c) **Non-build inputs never go in a key**: bg-text wind reaches the renderer through the per-tick `setBgWind(rad, kmh)` setter (guarded by the last-applied values), not `_keyBgText` (a rebuild would reset scenery phase for nothing). (d) Text that moves with the CLOCK repaints in the renderer, not via a rebuild: `relativeTime` info cards ("5 min ago") ride the clock-card path in `_advanceInfoCards` (re-formatted from the build-time state snapshot, ≤1/s; a rule `label` pins the text and opts out). (e) `_keyGps` folds a 100 m distance + 10° bearing bucket for `beyond` pins (clamped to the boundary ring, their position bucket barely moves while the label changes) and each geo event's composed label. (f) `_syncModel` remembers an IDB MISS per `(floorId, rev)` — the OBJ text is per-browser, so every other device used to re-open IndexedDB at frame rate. (g) (2026-09-26 review batch) `_keyCalendar` folds the LOCAL calendar day (the "today" accent / day header must repaint at midnight with no event change), and `_keyBgText` folds each area-bound grass entry's polygon `pointsHash` + `elevationMm` and, for auto-placed grass, every ground area's elevation (a terrace edit reshapes/re-grounds the decal without a configRev-carrying key). `_keyPool`'s structure half and `_keySprinklers`' ground term are memoized hashes too (sprinklers no longer embed the whole `keyGround`).

**Particle-cloud rebuild continuity (2026-08-01 audit fix — rebuilds must be visually seamless)**: every recycling particle system that used `Math.random` at BUILD time (fountain plume, shower spray, HVAC vent puffs + appliance vents, sprinkler droplet fans) re-randomized visibly on each dirty-key rebuild. One shared mechanism in three-renderer.ts: `ParticleCloudState` + `_cloudState`/`_rndFrom` (mulberry32 seeded off `_hashStr(fixtureId)` — deterministic, mutates a passed record, no closures in recycle paths) + `_pruneCloudState`. Per-fixture state maps (`_fountainState`/`_showerState`/`_ventState`/`_applianceVentState` (LOCAL coords — a piece move keeps continuity)/`_sprinklerState` incl. the persisted rotor `st.sweep` phase) hold the live `pos`/`vel`/`life` buffers, adopted **by reference** at rebuild when the signature (count + geometry params) matches — continuity is EXACT (delta 0), advance functions byte-unchanged, and a genuine param change re-seeds deterministically. Pruned at the owning update's end, cleared in `clearTransientGroups`/`destroy`. Same idiom for water-texture drift: `_waterPhase` (ground areas/yardFill, keyed by owner id via `tex.userData.waterKey`) + `_poolWaterPhase` (separate map — different dirty key) resume the accumulated shimmer offset on the fresh clone instead of snapping to 0. NEW particle systems must follow this (never bare `Math.random` in a builder that reruns under a dirty key). `_keyPool` no longer folds `waterTempEntity` (verified not consumed by the 3D build; the temp chip is 2D + the id stays config-path for the sidebar). Pins: yardlife 59/59, thermostat 73/73, bath-water 69/69, path-pool 74/74.

### 3D scene appearance
`Store.scene3d` (`Scene3D` in types.ts): lighting `preset` (`night` default / `day` / `dusk`), `floorColor`, `floorTex` (`none|wood|tile|concrete` — procedural canvas textures, cached in `_texCache`), `wallColor`. Applied in `updateFloor(f, scene3d)` + `applyScenePreset`, AND (2026-07-29) in the 2D `drawFloor` fill+pattern — floor look is no longer 3D-only. Sidebar "3D Scene" section edits it.

- **Auto lighting modes**: `scene3d.lightMode` = `manual` (default) / `clock` / `lux`. `resolveScenePreset(sc, states)` in `src/time-of-day.ts` resolves the preset (clock mode reads HA's `sun.sun` elevation >10° day / >−4° dusk / else night, local-clock fallback; lux mode maps `scene3d.luxEntity` ≥3000 lx day / ≥300 dusk). `three-view._tickOnce` calls it each tick and folds the result into `_keyFloor`, so the scene rebuilds only when the preset flips.
- **Surroundings ground plane (2026-10-22, user-reported "a glow coming from under the property")**: the sky dome is a FULL camera-centred sphere whose gradient (and the camera-relative sun sprite) continues below the horizon, and nothing opaque existed at grade outside the floor rect (yardFill covers only the rect; the GridHelper occludes nothing). `Scene3D.groundPlane?: GroundKind | 'none'` (absent/'none' = OFF = byte-identical; Settings ▸ Display "Surroundings ground", under Ground level) builds ONE opaque `ShapeGeometry` in `updateGroundAreas` (new TRAILING optional param — a 7-arg stale caller builds nothing; `userData.groundPlane`, outlineSkip, DoubleSide for below-horizon orbits) at `y = gl − 20` with a positive polygonOffset (pushed back — never fights slab 0, yardFill 2+gl, the neighborhood 1/2/3 stack, or ground paint), so it IS surroundings and follows `groundLevelMm`. Half-size = `groundPlaneHalfSizeMm()` = `max(400 000, 3 × max recorded frustum reach)` (nbhd/flights/bgtext) so it reaches past the widened far plane. **The floor-rect HOLE is punched only when gl > 0** (grade above the slab — a below-grade active floor would be buried); at gl ≤ 0 the plane runs continuously under the pad, so the yard inside the rect but outside the wall loops reads as ground, not sky (deliberate deviation from an always-holed design — that hole would leave the exact glow this exists to stop). Water uses a `_waterTexClone('gp')` shimmer clone but stays OPAQUE (translucent ground would let the sky through); glassHouse ⇒ transparent 0.45 depthWrite on. Rides the `ground` layer (it lives in `_groundGroup`). `_keyGround` folds the kind + a 200 m bucket of the half-size. Deliberately NOT done: no change to the dome itself (still a full sphere), no fog/horizon blend, no per-floor override. **RECESSES (2026-12-29 review batch)**: this plane, `yardFill` (y 2) and every painted area (y 4) are OPAQUE sheets above anything dug below grade, so they used to bury pool water (rim −100), sunken terraces, floor voids and basement stairwells. `updateGroundAreas`'s trailing optional `dug {pools, voidAreas, stairs, voidDepthMm}` + the areas' own negative `elevationMm` feed the pure `recessHoles(outer, polys, taken)` (geometry.ts — clips to the sheet, drops overlaps because earcut needs disjoint holes, ignores a recess LARGER than the sheet so a pad inside a sunken lawn survives); a sunken tier's hole is its skirt's BASE ring. The SLAB does the same for pools (indoor spa, loop-less floor), gated on the `ground` layer (`_keyFloor` folds it, `_keyGround` folds the furniture layer for the stairwells). A new opaque ground sheet must call `cutRecesses`. Pins: path-pool R20–R28. Test `ground-plane-test.html` (`GROUNDPLANE PASS 26/26`, hand-rolled Möller–Trumbore raycasts — slab-vs-plane at the centre, plane outside the rect, the low-camera sky pin both ways).
- **Per-floor look overrides**: `Floor.look3d` (`FloorLook3D`: floorColor/floorTex/wallColor) is spread over the global scene3d in the `updateFloor` call. Edited in the "This floor only" subsection of 3D Scene.
- **Ground level — a FIXED WORLD PLANE with per-floor elevations** (user-reported: "the ground plane changes depending on which floor is selected"). `Floor.elevationMm?` (per-floor, in `repairFloor`'s field list; **absent = AUTO = index-in-`store.floors` × `STORY_H_MM` 3000** — index 0 sits ON the ground, single-floor configs byte-identical; negative = basement; the ground may bisect a floor) resolved by the pure `floorElevationMm(floors, id)` (geometry.ts — AUTO must resolve against the FULL floors array, never the enabled-filtered list, or disabling a floor re-stacks the others; pinned by ghost-align T5f). **ONE injection site** (three-view `_tickOnce`, at `scMerged`): `effGroundMm = resolveGroundLevelMm(user value) − floorElevationMm(floors, activeId)` overwrites `groundLevelMm` in the merged scene3d — every downstream consumer (grid y, `_neighborhoodGroup` y, `_groundYAt`/`_itemGroundY`/`_yardGroundY`, ground areas, bg-text) inherits it UNCHANGED; `_keyFloor`/`_keyGround`/`_keyBgText` carry the effective value, `_keyGhost` a per-floor elevation term. **`resolveGroundLevelMm` (±10 000 clamp) MOVED to geometry.ts** (three-view can't import the lazy chunk; three-renderer re-exports it) and clamps the USER value only — the EFFECTIVE value legitimately exceeds it (3rd story = −9000 before the offset); renderer-internal sites use a finite-guard `sanitizeGroundLevelMm`, never a re-clamp. `_flightsGroup.position.y` = the grade (the flight shell + clearMm floor are GROUND-relative). Sidebar Floor tools: "Elevation above ground (mm)" input, placeholder `auto: N`, blank → auto. `Scene3D.groundLevelMm` (Settings ▸ Display "Ground level (mm)") remains the whole-property grade offset ON TOP, and moves the **SURROUNDINGS** relative to the house — the backdrop `GridHelper`, the whole `_neighborhoodGroup` (a group offset — the overlay's internal landuse/water/road y=1/2/3 stack + podium `baseMm` are preserved) and the `Floor.yardFill` underlay (`2 + level`) — while the floor slab, walls, furniture, fixtures and every authored `GroundArea`/terrace/pool/path stay put. NEGATIVE = surroundings below the slab (raised-foundation / hilltop look); user value clamped ±10 000 mm by the pure `resolveGroundLevelMm` (geometry.ts). `_groundYAt` returns the level for points **outside every closed wall loop** (via `_outdoors`; a loop-less floor reads as indoors, matching the full-rect slab) so rigs, blob shadows and robot rigs settle onto the lowered yard — the eased `h.groundY` covers the doorway step — while terrain (terraces/stairs/risers) keeps its authored height. Yard-fill wall-loop **holes are punched only at level ≥ 0**: below it the grade must run continuously under the raised pad or a low camera sees the grid through them. Rides `scene3d`'s whole-object persistence (no `_loadFromHa` change) + configRev (`_keyFloor`/`_keyGround`/`_keyNeighborhood` all rebuild); `updateGroundAreas`'s trailing `groundLevelMm?` falls back to the level `updateFloor` resolved (stale-caller safe). v1 limit: no foundation-skirt geometry (a very low camera sees the slab plane's underside). Test `terrain-test.html` (`TERRAIN PASS 126/126`, sections G+H+I+J+K+M).
- **Ground level, part 2 — free-standing content follows the grade** (user-reported, grass text first). One renderer rule: `_itemGroundY(wx, wy)` (pure app-side MIRROR: `resolveItemGroundMm` in geometry.ts, pinned by stairs-fit-test — change both together) — **TERRACE-first, grade-second** (user-reported: trees in a −950 mm sunken backyard floated at grade while avatars stood on the lawn): the highest registered `terrace` `_terrain` entry containing the point wins (flat top `elevation + ht`, already grade-composed at registration — never stacked), else `groundLevelMm` when outside every closed wall loop, else slab 0 (the fallback is the extracted `_gradeY()`, the verbatim old rule; `_groundYAt`'s no-terrain fallback routes THROUGH it — nav ground truth and visual builds can't diverge). Stairs treads/landings/`riser_platform` are EXCLUDED from item grounding (recliners on risers carry a manual `elevation`; auto-grounding would double it — avatars still climb them via `_groundYAt`). Terrace `_terrain` registration moved to the TOP of `updateFloor` (right after `_wallLoops`) so the wall/opening base pass and furniture loop see it; loop-less floors still ground items on terraces (`_insideWallLoop`, not `!_outdoors`). `groundAreaSkirtBase` picks the reference tier by ENCLOSURE (smallest strictly-larger containing polygon, any elevation sign) — a raised pad drawn INSIDE a sunken tier now skirts down to that lawn instead of clamping at 0 (the "just increases the thickness" report); `_yardGroundY()` = the grade unconditionally, for content that ENCIRCLES the property (bg-text train loop, banner-plane/chopper/sky orbits — constant AGL). Applied at build time to: furniture groups (`grp.position.y += furnGY` — blob shadows / door + plant + sink pivots / decals inherit; `SitSpot.seatY`, bed mattress top, riser terrain take the same offset so an avatar sits ON an outdoor lawn chair), ground areas + terrace terrain (`gl + elevationMm + 4`, skirt base shifted equally, CENTROID used in both the visual and terrain paths), pools (whole basin off the shifted rim), ground-standing lights (`GROUND_STANDING_LIGHT_KINDS` — lives in three-renderer.ts: lamp/inground/ground_spot + firepit_round/firepit_square since 2026-08-01) + their floor pools, flagpoles, robot docks, cameras (+ FOV wedge), valves, projectors (each beam end resolves its own grade), leak floor pucks, GPS/landmark/geo-event sprites (per-pin — indoor "find my phone" pins stay slab-relative), and the grass lawn decal (`_groundYAt + 6`, covering margin-strip AND grassAreaId placements in one expression). **Never moves**: wall-plane furniture (`HOUSE_MOUNTED_FURNITURE_KINDS`) + stairs family, wall/ceiling light kinds, wall plates, ceiling detectors/beacons, room-bound zones/occupancy/heatmap, anything indoors. **Walls/doors/windows are NO LONGER blanket-exempt** (user-reported: with story-sized elevations a newly drawn yard wall floated at the slab plane): `_wallSegmentBaseY(kind, a, b, loops)` — fence family (`fence_picket|fence_privacy|fence_chainlink|hedge`) ALWAYS bases at `_itemGroundY(mid)` per segment; solid kinds (`full|half|railing`) follow the grade ONLY when free-standing — the pure `wallSegmentInLoops(a, b, loops, weld=25)` (geometry.ts) runs FIRST and wins (a loop member stays at slab 0; ordering is load-bearing because a perimeter wall's midpoint lies ON its own loop boundary, which `pointInPolygon` excludes — an outdoors-only predicate would sink the whole house a storey). Membership = exact adjacent-loop-pair match within the weld, PLUS a sampled-points superset path (17 points within weld of the union of all loop boundaries) because `closedWallLoops` splits a perimeter wall at interior tees into edges belonging to DIFFERENT loops. Doors/windows inherit the host segment's base via `_wallSegBases` (recorded for EVERY wall in updateFloor incl. invisible/layer-hidden) + `_openingBaseY(x,y)` (nearest segment ≤ 500 mm, the snapOpeningToWall reach) — the hinge/pane GROUP is offset so panels, garage slats, gate pickets, deadbolts, shades and curtains ride along; `_keyDoors` carries effGroundMm explicitly. `_groundLevel === 0` short-circuits both to 0 (byte-identical; terrain J16–J19 + fence-gate `grade_zero_identical` pin it; a loop-less floor moves nothing). Terrace-aware wall bases SHIPPED (the fence branch steps onto terraces per segment via the terrace-aware `_itemGroundY`); doorbell pulse rings still ring at slab height for graded gates; mmWave/motion/env coverage-wedge floor decals stay slab-relative (noted follow-up for pole-mounted outdoor sensors). `groundLevelMm = 0` short-circuits **only when no terraces exist** (`groundLevel === 0 && !_hasTerrace`) — at grade 0 a terrace still lifts its content (terrace height is authored, not grade; terrain K8/K8b pin both).
- **Chopper tow point**: the chopper's banner builds with `originCorner = true` — the banner Group origin IS its leading TOP corner (cloth occupies local x ∈ [−len, 0], y ∈ [−bh, 0]; after the +π/2 broadside yaw local +X is the leading direction), the tow wire ends there and the sway pivots there. The PLANE's banner stays centre-origin. (The original build called `_buildBanner` without the corner flag despite the comment describing corner-origin — the wire met the middle.)
- **`_keyBgText` carries NO configRev** (a chatty config-path entity — weather entity, number/switch, GPS fix — rebuilt the rigs every ~25–30 s and snapped the plane/train to their build angle; the v0.29.1 lesson applied to the bg-text group): key = `floorId | w×d | storm | groundLevelMm | wallHash | resolved-entry hash` — exactly what the builders consume (`bgTextsResolved()` was already computed per tick). Belt-and-braces: per-entry animation phase lives in the persistent `_bgTextPhase` (orbit angle / train arc position + wheel spin / sky drift), re-seeded by `_seedBgPhase` so even a legitimate rebuild (text edit) resumes mid-course; survives floor switches, cleared only in `destroy()`. Tests: `bgtext-multi-test.html` (`BGTEXTMULTI PASS 560/560`).
- **Rendering method**: the Sims toon path (see "Sims-style rendering" above) — `_mat()` `MeshToonMaterial` factory + shared gradient map, `NoToneMapping`, no `scene.environment`, blob-shadow decals, inverted-hull outlines. There is NO PBR / PMREM / tone-mapping path anymore; preset light levels in `applyScenePreset` are tuned so a strong directional sun makes the toon bands read.
- **Glass house & wall cutaway** (`Scene3D.glassHouse` / `Scene3D.wallCutaway`, ride the whole-object scene3d persistence): `updateGhostFloors(floors, currentId, scene3d, customObjects, layers, elevMm?)` stacks every non-active floor as a translucent shell (slab 0.30 / walls 0.10 / furniture boxes 0.18) into `_ghostGroup` (disposed in `destroy()` since the (2026-09-26 review batch)) under the `_keyGhost` dirty key — **story offsets are ELEVATION-driven**: `floorElevationMm(ghost) − floorElevationMm(active)` via the trailing `elevMm` map three-view builds from the FULL `store.floors` (absent map → the legacy `(i − curIdx)·STORY_H` stack, stale-chunk safe and identical under auto elevations); `renderOrder` stays index-based (transparent sort, not height). **Ghost content maps through the ACTIVE floor's world frame** (`asx(wx) = activeFw/2 − wx`, `asz(wy) = wy − activeFd/2`; active dims resolved from the passed floors list, `_fw/_fd` fallback) so identical world coords land at identical scene X/Z across stories — cross-floor registration matches the 2D peek underlay + world-frame geo landmarks (the pre-2026-07-20 own-center mapping misregistered floors with DIFFERENT rect dims by half the dim difference; equal dims masked it). The ghost's OWN w/d only SIZES its slab (rect 0..w×0..d positioned in the shared frame). The transit puppet already used `_w` — one frame now. Test `ghost-align-test.html` (`GHOSTALIGN PASS 22/22`). **Ghost compositing**: every ghost mesh gets `renderOrder = storyIdx − activeIdx` (below-stories draw BEFORE the active transparent pass, above after — pins the transparent sort against the off-origin slab centers; ghost materials were already `depthWrite:false`). **Loop-slab shape-y sign**: a ShapeGeometry rotated −π/2 maps shape (sx, sy) → scene (sx, 0, −sy), so the ghost loop-slab uses `sy = −asz(wy)` = `afd/2 − wy` (same negation the active loop builder documents) — feeding `asz` directly Z-MIRRORED every loop-clipped ghost slab (walls were right, slab mirrored; caught only by an off-center-loop fixture, ghost-align test 4). **Glass-house see-through** (`glass-see-test.html`, `GLASSSEE PASS 26/26`): under glassHouse the dark stairwell/void **void plane** builds `transparent 0.18, depthWrite:false` (opaque otherwise — wells must read as pits); `updateGroundAreas`/`updatePools` take a `glassHouse?` param (stale-chunk-safe default) — yardFill/terrace patches/skirts build `transparent 0.45, depthWrite:true` (the active-slab idiom), water/pool surfaces `min(existing, 0.45)`; no new dirty-key inputs (the toggle rides configRev). Ghost **furniture boxes obey the same layer gates as the active floor** — appliance-category pieces + bins ride `layers.appliances`, everything else `layers.furniture` (both flags folded into `_keyGhost`); ghost slabs + walls always draw (there is no Walls layer; walls always draw on the active floor too). Glass-house mode also drops the ACTIVE floor's wall build opacity 0.45 → 0.22 so rear walls don't cloud the see-through view. Wall cutaway defaults ON (`!== false`): solid wall pieces are tagged `userData.wallCut` + `baseOpacity` at build, collected into `_cutawayWalls`/`_cutawayGhostWalls`, and `_updateWallCutaway()` (per frame from `_animate`) fades foreground walls to 0.06 — predicate: camera on the wall's outward side AND wall roughly between camera and floor center, with an overhead guard so top views hide nothing. **Cutaway fade PERSISTS across `_keyFloor`/`_keyGhost` rebuilds (2026-07-31, user-reported "foreground walls flash opaque at irregular 1–12 s intervals" — CONFIRMED: any idle configRev bump (blanket `number.*`/`switch.*` slow-path, 50 W power buckets, `applianceJustFinished`, preset flips…) rebuilt walls at base opacity, then the dt-based lerp (`1 − exp(−dt/CUTAWAY_FADE_TAU)`, τ = `-(1/60)/ln(0.9)` ≈ 0.158 s — **frame-rate-INDEPENDENT since 2026-08-06**: the old fixed per-frame 0.1 factor made τ ≈0.08 s at 120 Hz — a contributor to the "flashing when moving the camera" report — and ~2 s at 4.5 fps, measured; the closed form is exact, needs no substepping (the ω·h gotcha belongs to the spring integrators, not this), dt clamped ≤0.1 s with a 60 fps fallback, a no-arg call still = one 60 fps frame, and BOTH directions share one k — the symmetry the single 0.1 factor always had. Measured on the reporting user's plan: mean orbit flicker 0.0228→0.0128 %, max 0.21→0.047 %; a motion-lengthened τ was measured and REJECTED — worse mean, 1.4 s settle) decayed back — a ~0.2–0.5 s pulse; stairs were the worst, reborn at 1.0 vs cutFloor 0.12)**: `_wallFade`/`_wallFadeGhost` (+ `Prev` pair) persist each eased opacity under a stable key (`w:<wallId>:<segIdx>:<meshIdx>` / `s:<furnId>:<matIdx>` / `g:<floorId>:<wallId>:<segIdx>`, on `userData.cutKey`+`cutGhost`); `_tagCutawayWall` births a carried material at `Math.min(carried, base)` (the clamp so a glass-house toggle lowering the build opacity can't birth brighter than its new base; `baseOpacity` stays the fade-target authority), `_updateWallCutaway` writes the eased value back every frame (BOTH directions continuous — ease-back-up resumes mid-climb), lifecycle = swap-and-restart per build (self-pruning, one generation) + cleared in `clearTransientGroups`/`destroy`. The foreground predicate itself never oscillates with a static camera (0 flips/150 frames, test-pinned). Test `cutaway-persist-test.html` (`CUTAWAY PASS 41/41` — T8 dt-invariance (0.5 s at 30 fps vs 120 Hz within 1e-6, negative-controlled: the per-frame ease gave a 0.20 spread) + T9 robustness (tab-resume clamp, NaN/negative dt)). NB the harness copy-order trap: `test-pages/assets/` is gitignored but populated — copy test pages FIRST, dist assets SECOND, or a stale renderer bundle silently clobbers the fresh one. **`test-pages/*.mod.js` are the SAME trap (2026-08-15)** — 33 of them are gitignored but present in the working tree, so a blanket `cp -r test-pages/* $HARNESS/` overwrites freshly built bundles with stale ones (observed as `CR.hitFlight is not a function`); the safe order is **page + fixtures → dist assets → build every `.mod.js` LAST**. **IndexedDB pages need a DIFFERENT RUNNER (2026-08-19)**: the standard `--dump-dom` + `--virtual-time-budget` recipe CANNOT run an IDB-backed page — `--dump-dom` fires at load and does not wait for a module's top-level await (capturing the page mid-run), and virtual time does not advance IndexedDB's own sequence, so `open()` never settles. Reproduced against the pre-existing `avatar-store-test.html` (same hang), so it is the HARNESS, not the page — `avatar-store-test.html` documents no run recipe, which is why this went unnoticed. Drive IDB pages over CDP instead: a PERSISTENT `--headless=new` Chrome with `--remote-debugging-port`, open the page with a **PUT** to `/json/new?<url>` (a GET is 405 on current Chrome), then poll the target's `title` in `/json/list` until it carries the PASS line. `mmwave-history-test.html`'s header carries the full recipe. Toggles: 🏠 button in the 3D bar + 3D Scene sidebar checkboxes.
- **Target pathfinding** (all renderer-internal): `_buildNav` (end of `updateFloor`) rasterizes a 150 mm nav grid — furniture footprints inflated by `PERSON_R = 170` block (rugs/stairs/BEDS/`elevation ≥ 300` don't — beds are occupiable), solid wall runs block, DOOR openings stay walkable — **WINDOWS BLOCK like solid wall since 2026-08-05 (user-reported "avatars break through windows"): `wallCutsForSegment` gained an ADDITIVE `navSolids` field (complement of DOOR cuts only; returns `solids` BY IDENTITY when a segment has no windows — window-free plans byte-identical; `solids` stays the visual truth for 2D strokes + 3D extrusion; `WallOpeningCut.kind` was already the discriminant) consumed by the rasterizer, `_nav.wallSolids`, and the physical.mjs replica in lockstep** — then flood-fills free cells into connectivity **regions** (`_nav.region`, sizes in `_nav.regionSize`). All snap/retarget searches are region-aware (`_nearestFreeCellInRegion`) so avatars never land on the far side of a wall; the base `_nearestFreeCell` is additionally **region-size-aware** — after the first ring `r0` with a free candidate it scans through `r0+4` rings and returns the candidate in the LARGEST region (tie-break nearest), so spawns / retargets / `_regionOfWorld` snaps prefer the real open room over a tiny sliver channel (e.g. the strip between a sofa's inflated footprint and the wall behind it) while never failing when only a sliver exists; a goal unreachable for >3 s (`h.stuckT`) fast-fades the rig and respawns it — **in the GOAL's region for radar/BLE rigs only (ground truth); SYNTHETIC rigs (ai/demo/roam) respawn in their OWN region since 2026-08-06** (a walker must never teleport across a boundary it couldn't cross; NB `stuckT` is structurally blind whenever a door merges indoors+outdoors into one region — same-region goals always "reach"). **A* (2026-09-26 review batch)**: `_aStar` answers null at once for a blocked goal or a start/goal in different connectivity regions (no more exhausting the cap to learn that), reuses generation-stamped scratch arrays + heap (was ~1 MB of typed-array garbage per rig per frame on a 74k-cell plot), and scales its node cap with the start region (`max(4000, regionSize)`, `max(4000, N/4)` from a blocked start); an unreachable (start, goal) pair is remembered ~1 s (`_aStarFail`, cleared on nav rebuild) so it isn't re-searched every frame, and an unreachable goal now HOLDS the carrot (spring settles) instead of the old straight-seek fallback that walked the figure THROUGH the walls between them — the `stuckT` detector owns genuinely stranded rigs. **`_losClearWorld` is an EXACT grid traversal (2026-12-29)** — half-cell sampling stepped over clipped corner cells, so the carrot walked a "clear" line into a blocked cell, was pushed out, and repeated: figures stood at wall ends / door jambs for seconds or for good (`ble-walk-test` lost 4 of 24 paces). Two companions keep every leg clear by construction: `_stringPull` starts from the walker's TRUE position (not its cell centre) and `_seek` rounds a waypoint early only when the next leg is clear. Never go back to sampling. Movement is a **carrot-chaser**: the carrot walks the A*-string-pulled polyline by arc-length (the carrot IS the pathfinding walker); `navX/navZ` chase it with a critically damped spring (`nvx/nvz`, ω = 9, substepped ω·h ≤ 0.36 — same divergence gotcha as stepLerp). **Two speeds**: `navSpeed` (nav deltas) drives gait/facing; `rawSpeed` (raw radar deltas) drives sit/activity/bubble triggers — don't cross them. Anchored rigs (`sit/act/lie > 0.3`) bypass nav; pairwise separation holds figures ~380 mm apart (skips lying rigs). 2D dots stay raw radar truth. **Real-position markers (2026-08-07, user-requested)**: `Sensor.showRealPositions?` (item-level, absent = off; mmWave editor checkbox) shows each active radar target's RAW UN-SMOOTHED report — `LerpSlot.tx/ty` (the spring's GOAL, written straight from `stateMm` per push; `cx/cy` is the EASED position the 2D dot + nav goal read) via `localToWorld` — as a 3D emissive ball (r 90 mm at y 1000, target tint, outlineSkip, no blob shadow; `_realPosMarkers` synced per frame in `updateTargets` off optional `TargetWorld.showReal/rawX/rawY`, in `_targetGroup` so the Avatars layer/kiosk/floor-switch teardown come free) + a 2D hollow ring after the smoothed dot. Deliberately SNAPS at push cadence (never eased — the honesty IS the feature) and its lifecycle is INDEPENDENT of the rig's (report gone = marker gone at once while the rig runs its despawn fade). Synthetic rigs (ai/demo/roam/ble/cam) never get one. Test `real-pos-test.html` (`REALPOS PASS 41/41`; NB its bundle is `demoav`-style lit+three aliased; demo-avatar-test's bundle must be named `demoav.mod.js` — the page imports that exact name). **Radar room confinement (2026-08-07, user-reported "sensor detects them further than the wall, avatar generated on the other side")**: `Sensor.confineToRoom?` (item-level, absent = off byte-identical; mmWave editor "Keep avatars in this room" + a dim hint when the sensor isn't inside any loop = no-op) clamps a radar target's DISPLAY into the wall loop containing the SENSOR: pure `clampPointToLoop(loop, x, y, insetMm = 60)` (geometry.ts — inside = passthrough; outside = nearest boundary point nudged inward, inward DERIVED via pointInPolygon-verified candidates (push-back → centroid-aim → centroid), never returns a point further out); three-view stamps optional `TargetWorld.confine/srcX/srcY` (sensor world pos); renderer memoizes loops in `_confineLoops` keyed by ROUNDED sensor pos (all 3 slots share; dropped at both `_wallLoops` write sites so wall edits can't stale it) and clamps the raw-truth inputs BEFORE nav; **`_confinedCell` is region-first-room-second** (a clamped point rests ON the wall band where `_regionOfWorld` can answer the FAR side — the naive path silently undid the clamp through the fallback; verify-in-loop then retry room-only); **the stuck detector reads the confined GOAL CELL's region, not the raw point's** (else a confined rig respawn-flickers every 3 s forever; a genuinely stranded rig still mismatches once, respawns, settles). 2D dot clamps via the `floorLoops()` cache; the `showRealPositions` raw ring stays UNCLAMPED (the pairing IS the design: clamped avatar + honest marker). Fusion candidates, zone/halo occupancy deliberately unclamped. Test `confine-test.html` (`CONFINE PASS 61/61` — no-door two-region fixture, 300-frame no-escape, live toggle, per-sensor independence. The long-standing 58/61 (5c/5d/5e) was a TEST timing bug, fixed 2026-12-29: its recovery loop gave ~2.4 s of clock to a detector that needs 3 s plus a fade, so it only passed where ticks were slow.)
- **Despawn modes**: `TargetWorld.edge` (computed in three-view from sensor-local coords: near range/fov boundary) picks the mode when a target vanishes — `fast` (~0.4 s scale-out, walked out of coverage with velocity) vs `slow` (10 s opacity fade, scale held; per-rig outline-material CLONES make the fade possible — the shared `_outlineMaterial` must never be mutated per rig). Re-acquire mid-fade restores.
- **Lying in bed**: settled occupant (>2 s) within the bed's lane capacity (`bedLieCapacity(w)` = `max(1, floor(w/BED_LANE_WIDTH_MM))`, 700 mm — geometry.ts, the ONE home for the divisor) → `h.lie` blend: root pitch +π/2 (face up), yaw toward the headboard, y = mattress top, x offset into the assigned lane; enters from the FOOT end (never through the headboard); plumbob hidden, bubble repinned in world space. Occupants beyond capacity stand (lane −1, no stacking). Capacity: twin 990 → 1, full 1370 → 1, **queen 1524 → 2, king 1930 → 2**. **TWO AVATARS LIE ONE PER SIDE ON WIDE BEDS (2026-08-20, user-reported "avatars should render one either side instead of just in the middle") — the lane machinery ALREADY existed and was already correct in shape; it was unreachable for TWO INDEPENDENT reasons, so fixing either alone does nothing.** (1) **The gate**: `coversWouldHide` forced `wantLie` false whenever a bed had ≥2 occupants AND `sharedCovers`, which resolved as `fu.sharedBedCovers !== false` = **default ON** — so with two occupants NEITHER avatar ever lay down; they STOOD in the footprint until the blanket lump engaged (>2 s) and hid them both, and side-by-side was reachable only by manually unchecking the box on that piece. FIX: `resolveBedSharedCovers(fu)` (geometry.ts) = explicit value WINS, else `bedSharedCoversDefault` = `capacity < 2` — blanket for twin/full (one lane: the lump is the only two-in-bed read), lanes for queen/king. **Resolved ONCE at the `_beds` record** so `coversWouldHide` and `_updateBedCovers` inherit it and cannot diverge — never add a second capacity test at either site. (2) **The spacing**: `bedLaneOffsetMm` divides by `used`, NOT `used + 1`. The old divisor put a pair at ±w/6 (queen ±254) — and that was not merely "reads as the middle": MEASURED off the built rigs, two 559.2 mm-wide bodies **INTERPENETRATED by 51.2 mm** on a queen. At ±w/4 (queen ±381, king ±482.5) the bodies gap 202.8 / 405.8 mm with 101 / 203 mm of mattress spare each side. Explicit `sharedBedCovers: true` restores the blanket + hidden rigs exactly; the sidebar checkbox renders the RESOLVED default (a queen shows unchecked). Test `bed-lanes-test.html` (`BEDLANES PASS 74/74`, `ok(name, cond, neg)` discipline — an assertion without a negative control is itself a failure; mutation-tested: divisor→`used+1` fails 16, covers-always-ON fails 47, both reverted fails 49). **NOTED, NOT DONE**: a full/double (1370) sleeps two in reality but is single-lane at 700; a ~680 divisor would flip full→2 without touching twin (990→1), but it also moves the boundary for any user-resized piece — a separate, testable change.
- **AI avatars** (`MotionSensor.avatar` + bound entity on, OR `MotionSensor.demo` for an always-on display presence with no binding — see "AI avatars & demo mode"): three-view appends synthetic targets (`key: 'ai_<id>'`, `TargetWorld.ai`); a renderer-side controller owns a virtual raw position walking A*-verified goals (WANDER → IDLE 4–15 s → ENGAGED 20–45 s when sit/activity/lie captures it). Goals are **hard-confined to the sensor's home room** — the closed wall loop containing the sensor (`_aiHomeLoop` on `_wallLoops`, cached in `updateFloor`; spawn/goal snapping via `_nearestFreeCellInLoop`) — because a simple presence sensor only vouches for its own room; sensors outside every loop roam their nav region. Radar targets from positional (mmWave) sensors are never confined — they follow the radar into adjacent rooms. Everything downstream (nav, dwell, activities, bubbles, despawn fade) treats the AI position as radar truth.
- **AI avatars & demo mode + respawn re-roll**: `MotionSensor.demo` (item-level, persisted; sidebar "Demo avatar" checkbox in the motion editor) makes three-view append the synthetic AI target **regardless of entity binding/state** — `m.demo || (m.avatar && bound entity on)`. A demo rig is pure display (rendered in kiosk/view modes too) and uses the sensor's avatar pool + home-room confinement exactly like a normal AI avatar. **mmWave sensors have the same demo mode since 2026-08-05** (`Sensor.demo?`, sidebar "Demo avatar" checkbox in the mmWave editor — its own three-view loop AFTER the radar loop, key `ais_<sensorId>` distinct from radar `<sensorId>_<i>` and motion `ai_<motionId>`; home-room-confined via the sensor's position, uses `Sensor.avatarKinds`/`plumbobColor`; a BOUND sensor shows real radar rigs AND the demo rig). **Synthetic avatars (AI/demo/roamer) are 3D-ONLY** — 2D `drawTargets` reads radar/BLE/cam sources only; the AI controller state lives inside the renderer chunk, so the plan view shows nothing for them (a repeated user-confusion source — investigated 2026-08-05, NOT a regression: `MotionSensor.demo` was verified working end-to-end, and note `avatar: true` on an UNBOUND sensor renders nothing BY DESIGN — demo is the unbound switch). Test `demo-avatar-test.html` (`DEMOAVATAR PASS 23/23`; its bundle needs the lit + THREE aliases — the header recipe has them). **Re-roll**: when a rig is created FRESH (no existing `Humanoid` for the key) and its avatar spec is a POOL (`avatars` array of ≥2, or `'random'`/unknown), `resolveAvatar(..., Math.random)` picks RANDOMLY instead of the stable djb2 hash, so a respawn looks different. `avatarFromPool()` gates this AND exempts pool rigs from the kind-mismatch rebuild (the per-frame stable pick must not fight the rolled kind); a recolor carries the rolled kind over (`forcedKind`). Explicit single kinds and identified people (`person.avatarKind`/pet) never re-roll. Mid-fade re-acquire keeps the same rig unchanged.
- **BLE trilaterated people** (World Outside arc, Feature B — `MotionSensor`-style but from Bermuda BLE distances, not radar): the solver `src/trilateration.ts` (pure, deterministic; test page `test-pages/trilateration.html`) runs weighted Gauss-Newton on ring residuals `d_i = ‖p − p_i‖` (mm), weight `w_i/(d_i+1000)²` where `w_i` is a linear staleness decay; warm-started, step-clamped ≤1500 mm/iter, ≤8 iters, Levenberg-damped so collinear proxies don't blow up. Degenerate: 2 fresh proxies → distance-ratio point on the segment; 1 → constraint-only (hold last position, confidence = the ring). `Planner` tracks the latest distance per (device × scanner) from `state_changed` for the entities in `Planner.bermuda` (LIVE path only — never slow/config; `stateMm`-normalized, dropped >30 s), re-solves on new samples (`_solveBle` — proxies via scanner-link `proxyId` → `BleProxy`; (2026-09-26 review batch): only the DEVICE the sample belongs to, trailing-edge throttled to ~1 Hz per device via `_scheduleBleSolve`/`BLE_SOLVE_MIN_MS` — Bermuda pushes one entity per scanner per device, so the old solve-everything-per-sample multiplied out; a full refresh stamps each sample with the state's own `last_updated`, not `Date.now()`), and picks the floor with the best weighted RMS (gn > segment > single). Identity: a `Store.people` entry with `bermudaDeviceId === device.deviceId`, else "unknown" (rendered only when `Store.bleShowUnknown !== false`). `Planner.blePeople` (runtime getter; feeds a per-device lerp slot `ble_<deviceKey>` so 2D dots and 3D rigs read one smoothed source; retires devices unheard-from >120 s). three-view appends synthetic targets (`key: 'ble_<deviceKey>'`, `TargetWorld.ble`) for people on the current floor; the renderer's AI controller runs them in **GOAL mode** (`AiState.mode`) — `_advanceBleGoal` A*-replans (`_bleReplan`) when the solve jumps >400 mm and carrot-walks the rig there at human speed, idling when close (dwell systems may capture it — sitting near the fix is GOOD). No random wander, NO room confinement (real device). 2D: person-colored dot + initials chip + faint confidence circle (`canvas-render.drawBlePeople`, `targets` layer). Renderer smoke test: `test-pages/ble-walk-test.html`. **Identity fusion (B3)** hides a person's BLE ghost once their identity fuses onto a live mmWave target — three-view/2D iterate `Planner.bleUnfused`, not `blePeople` (see "Identity fusion" below).
- **Idle fidgets** (all rigs, when `sit/act/lie < 0.1` + dwell): ambient look-around yaw wobble + weight-shift sway, a picker every 8–20 s rotating through eight one-shots (`IDLE_FIDGETS`: stretch / phone / yawn / scratch_head / check_watch / cross_arms / foot_tap / glance — durations in `IDLE_FIDGET_DUR`), and a wave-on-spawn one-shot. Each composes from the existing hip/knee/shoulder/elbow channels + root pitch/roll (no new joints), blended in/out with a trapezoid envelope × `idleBlend` via the sit-blend idiom (`bl(cur,tgt,w)`). Anchor activities `browse_bookshelf` / `tend_plant` ride the standard activity tier. `h.fidgetLog` (test instrumentation) is capped at 32 entries.
  - **`dance`** is a NINTH one-shot (`IDLE_FIDGET_DUR.dance` 4 s) that is deliberately NOT in the `IDLE_FIDGETS` random pool: the picker rolls it (~45 %) ONLY when the rig is standing-idle in a room whose bound TV is ON (a per-frame `danceRoom` flag from the `_tvsByRoom`/`entityOn` check that `watch_tv` uses, read off the RAW target position). Because it's a fidget gated on `idleStanding` (needs `sit < 0.1`), it can NEVER fire while seated — that's the watch_tv disambiguation (dance = standing near a playing TV; watch_tv = seated in its room). Pose = alternating L/R arm pumps + hip sway + knee-bounce + roll on a ~2.2 Hz beat. Being a fidget (not an activity, `h.activity` stays null), it does not suppress thought bubbles.
- **Auto-follow camera** (`Scene3D.autoFollow`, 🎥 button + sidebar checkbox): per-frame in `_animate`, eases the camera (τ ≈ 1.2 s, current azimuth kept, elevation → ~35°) to frame the bbox of active rigs — one cluster = tight, spread figures = wide, none = full-floor sims pose. Rigs are ignored while the Avatars layer (`_targetGroup`) is hidden (2026-09-26 review batch) (the camera used to chase invisible figures); the ease is the exact `1 − e^(−0.8·dt)`. Manual orbit pauses it 6 s (OrbitControls start/end).
- **Camera views**: renderer exposes `cameraView()` / `setCameraView(pos, target)` / `applyViewPreset('iso'|'top'|'front'|'back'|'left'|'right'|'sims')` (framed to floor extents). The three-view overlay buttons apply them; 💾 saves the current pose into `Store.views3d` (global, scene coords). **Sims cam**: `applyViewPreset('sims')` frames a dimetric pose (45° azimuth, elevation `atan(1/√2)`≈35.26°, distance `max(fw,fd)*1.35`, target `y≈600`). `setSimsCam(on)` toggles azimuth snapping: a single OrbitControls `'end'` listener (registered at init, gated on the `_simsCam` flag) sets `_snapAzimuth` to the nearest 45°, and `_animate` eases the camera about the target toward it (cleared within ~0.5°; the step is `1 − e^(−SNAP_AZ_K·dt)`, SNAP_AZ_K = −60·ln 0.8 — identical to the old fixed 0.2/frame at 60 fps, fps-independent elsewhere). Only azimuth snaps — polar/zoom stay free. The three-view "💎 Sims" button applies the preset + enables snap on first click, disables on the next (runtime-only, `_simsCamOn`; not persisted).
- **Below-horizon orbit + independent H/V FOV** (`Scene3D.belowHorizon`/`fovV`/`fovH`, all optional/opt-out, whole-object through `scene3d`; Settings ▸ Display "Camera" subsection): `setBelowHorizon(on)` sets `_controls.maxPolarAngle = on ? π−0.02 : π·0.49` (below the horizon you see the DoubleSide slab underside — intended). `setFov(fovV, fovH)` decouples horizontal from vertical WITHOUT a custom projection matrix by driving the camera's EFFECTIVE aspect: `_camera.fov = clamp(fovV,10,120)`; `_camera.aspect = fovH==null ? _lastCanvasW/_lastCanvasH (auto, today's behavior) : tan(clamp(fovH,10,150)/2) / tan(fovV/2)` (a fixed frustum — the canvas letterboxes/stretches if its shape differs; that's the feature). `resize(w,h)` stores `_lastCanvasW/H` then routes through the shared `_applyCameraFov()` so a resize never clobbers a custom H FOV. three-view calls both setters per tick guarded by last-applied values (no dirty key). applyViewPreset/setCameraView/Sims cam never touch fov/aspect. (The auto-follow `aspectAdjust = min(1, cam.aspect)` framing-fit reads the now-FOV-derived aspect — acceptable, framing just tunes to the fixed frustum.)
- **Camera pivot / free movement** (`Scene3D.pivotLocked?` **absent = true** + `Scene3D.freeMovement?` **absent = false** — two INDEPENDENT booleans; `Scene3D.cameraPivot` is DEPRECATED, still READ for back-compat, never written again; ✋ free-movement + 📌 pivot-lock 3D-bar buttons + two checkboxes in Settings ▸ Display Camera; rides scene3d whole-object + the card `scene3dOverride` merge, NOT in the card editor/validator). Resolution is the pure `resolvePivotMode(sc3)` (geometry.ts, types-only): either new field present ⇒ use them (defaults above), else legacy `cameraPivot === 'free'` ⇒ `{locked:false, free:true}`, else `{locked:true, free:false}`. `setCameraPivot(locked, free, cx, cz)` (self-guarding per tick like setFov; the CENTRE refreshes unconditionally — it moves with the floor rect / glass-house union) drives the matrix:
  - **locked + !free** (the DEFAULT): `enablePan false` (kills mouse + two-finger pan) + per-frame `_updateCameraPivot` (τ≈0.5 s) easing `target.x/z` home while translating the camera by the IDENTICAL delta (azimuth/elevation/distance preserved — the view slides home, the world doesn't rotate; snap-stop <1 mm; `target.y` never touched).
  - **locked + free**: pan ENABLED, but OrbitControls' rotate is SURRENDERED (`enableRotate = false` — it can only ever spin about its own target, which the pan just moved) and `_installPivotRotate`'s own pointer gesture rotates the {camera.position, controls.target} pair RIGIDLY about the plan centre instead. Deltas mirror OrbitControls exactly (`dAz = −2π·dx/clientHeight`, `dPol = −2π·dy/clientHeight`, rotateSpeed 1); azimuth = `makeRotationY(dAz)` about the vertical through P (increases `atan2(x,z)` by dAz = OC's `theta -= …`); polar axis = `normalize(Ŷ × û)` where û is the unit HORIZONTAL part of (camera − P), with the camera's own right-vector horizontal projection as the |û|<1e-6 fallback; the polar delta is CLAMPED by computing the post-rotation angle and REDUCING dPol into [0.05, `controls.maxPolarAngle`] (so it honours `belowHorizon`), never by snapping after. **P's HEIGHT is captured at pointerdown**, not re-read per move — a rigid rotation gives an off-pivot target a y component, so re-reading `target.y` would walk the pivot and sink/raise the view through a long drag. `_updateCameraPivot` is INERT here (easing home would undo the pan, which is the point). Gesture rules: PRIMARY unmodified button or a single touch pointer; a SECOND pointer abandons the gesture to OrbitControls' 2-finger dolly/pan; zero per-move allocation (module scratch `_pvt*`). Coexists with the tap gate (which discards anything past its movement slop) and pauses autoFollow/cinematic 6 s explicitly, because OC dispatches no `'start'` when `enableRotate` is false (it DOES still dispatch `'end'`, so the sims-cam 45° snap composes as it does for a pan today).
  - **!locked + free** = classic OrbitControls, byte-identical. **!locked + !free** = degenerate but defined (pan off, stock rotate, no enforcement).
  Pivot centre = current floor centre (scene (0,0)), or `floorsUnionCenter(enabledFloors)` (pure, geometry.ts — origin-anchored rects ⇒ `max(w)/2, max(d)/2`) mapped through the ACTIVE floor's `_w()` frame under glassHouse. **Precedence**: `_updateCameraPivot` early-returns while autoFollow OR cinematicOrbit (they own the target; pan stays disabled) — the custom rotate deliberately still WORKS during them and pauses them, exactly as stock rotate does. Presets/`cam=` poses set their own target and then ease home (accepted, mode-consistent).
  **Pointer-ray wheel zoom (`Scene3D.zoomToCursor?`, absent = false = today byte-identical; Settings ▸ Display ▸ Camera "Zoom toward the pointer"; 2026-08-19, user-reported "zoom speed slows down and becomes difficult to zoom into the property… front zooms quickly, rear zooms slowly")**: OrbitControls' dolly is multiplicative in the distance to `controls.target` — one notch moves EXACTLY `0.05 × radius` (measured constant to 5 dp over 60 notches, `1 − 0.95^1`) — and the locked pivot WELDS that target to the plan centre, so the camera can only ever converge on one point. On the reporting user's 32 × 52.2 m plot that is the whole bug: a rear-yard subject's apparent size grew 3.68 %/notch at radius 45 000, 2.35 % at 16 132 and 0.93 % at 4 475 (decaying to nothing) while a subject in FRONT of the pivot held 7.2–8.4 %/notch — the 8× asymmetry the user felt — and the camera bottomed out 19.8 m from the rear yard, magnifying it only 3.02× against 21.71× for a subject at the pivot. **OrbitControls' OWN `zoomToCursor` was implemented, measured and REJECTED** (do not re-try it): it dollies along the pointer ray but still drives the radius to `minDistance`, so a gesture's TOTAL travel is capped at `radius − minDistance` ≈ 44 m — less than this plot is deep — and it measured strictly WORSE for the rear yard (best approach 20.8 m → 28.0 m, notch-45 growth 0.93 % → 0.37 %) because it spends that fixed budget on a ray that only asymptotically aligns. The shipped mechanism is a renderer-owned `wheel` handler (`_installCursorZoom`/`_applyCursorZoom`, the `_installPivotRotate` precedent; zero per-notch allocation via module `_cz*` scratch) that measures the step against **what is under the pointer** — the ray's intersection with the floor slab plane (scene y = 0; a plan is flat and everything of interest stands on it, so a plane hit is exact, allocation-free and cannot be fooled by a wall or the sky dome; a ray that does not descend falls back to the current target = today's plain dolly). Camera AND target each move `1 − scale` of the way to that point, so the camera→target offset scales by exactly `scale` (a cursor ON the target reduces to today's dolly bit-for-bit) and the distance to the pointed-at thing shrinks a constant 5.26 %/notch **for every subject** — measured after: magnification 21.7–21.8× and rate 5.26–5.28 % at EVERY stage for all six probe subjects (front property line → rear property line), vs 2.58×–21.71× and 0.74–5.26 % before. The budget renews because the step is a fraction of a real scene distance, so the camera crosses the whole property (traced: scene z −41 906 → +15 965, ~57 m of travel) while the subject stays pinned at its cursor NDC. **Reconciliation with the lock (load-bearing — the two MUST travel together)**: the dolly moves the target and `_updateCameraPivot`'s weld would drag it — and, because that ease translates the CAMERA by the identical delta, the whole view — straight back, i.e. a rubber band. So under `zoomToCursor` the locked-pivot enforcement relaxes from a POINT weld to a **PLAN-RECT CONTAINMENT**: inside the floor's own footprint the target is left completely alone; outside it eases back to the nearest in-bounds point by the identical mechanism. The documented guarantee — *the orbit pivot can never drift OFF the plan* — is what actually holds either way, and the hit point is ALSO clamped into the rect at the source, so the target is a convex blend of two in-rect points and can never leave. Both clamps are gated on EXACTLY `locked && !free` (under free movement the user is deliberately allowed off the plan — out among the neighborhood buildings — and clamping would fight the pan). `setCameraPivot` gained a TRAILING OPTIONAL `opts {halfW, halfD, zoomToCursor}` (stale-caller/stale-chunk safe — a 4-arg call is byte-identical today, and half-extents 0 = unknown SKIPS the containment so an old call site can never silently loosen the lock); three-view passes `pivotWorld` as the half-extents, which is exact rather than a coincidence — centre and half-extent are the same number for any rect anchored at the origin, in BOTH the active-floor and `floorsUnionCenter` glass-house branches. The handler normalizes `deltaMode` (lines ×16, pages ×100) and scales a trackpad pinch (`ctrlKey` without OrbitControls' own control flag) ×10; it is stored in `_cursorZoomHandler` and REMOVED in `destroy()` (2026-09-26 review batch) (a remounted view used to leak a live window listener into the dead renderer). Registered CAPTURE-phase on `window` so it strictly precedes OrbitControls' own canvas `wheel` listener, which it swallows with `stopPropagation` — that listener is also what dispatches OC's 'start'/'end' for a wheel, so the two things those drive (the auto-follow pause + `cameraGestures()`, the boot-pose "user posed it by hand" latch, and the Sims-cam 45° azimuth snap) are reproduced explicitly. TOUCH PINCH deliberately still goes through OrbitControls unchanged. Zooming OUT is a plain reverse dolly (pulling the pivot AWAY from what you pointed at is not what anyone means by zooming out). Deliberate consequence: with the flag on, a preset / saved view / `cam=` pose that framed an off-centre point KEEPS its framing instead of sliding to the plan centre. NOT in the card editor/validator (consistent with `pivotLocked`/`freeMovement`), though it rides the card `scene3dOverride` merge like the rest of scene3d. Test `camera-test.html` §15 (`CAMERA PASS 88/88`, was 66/66 — independently re-run by the orchestrator) — incl. a harness self-check that `right = cross(forward, worldUp)`, because getting that handedness backwards mirrors the vertical axis and silently aims every simulated "click" at the opposite end of the plot, which is exactly how this was first mis-measured into a wrong conclusion.

### Neighborhood overlay (OpenFreeMap/OSM — roadmap P5)
`Store.neighborhood?: NeighborhoodConfig` (opt-in `enabled`, in `_normalizeStore`'s field list — covers load + undo; research `docs/research/neighborhood-openfreemap.md`): surrounding buildings/roads/water/landuse from OpenFreeMap vector tiles (z14; custom `{z}/{x}/{y}` template with http(s)-only scheme check), positioned by the landmark `geoFit` (feature inert when quality 'none' / disabled / `isOffline`). **Data layer** (all three-free): `src/mvt-decode.ts` (zero-import hand-rolled MVT/protobuf decoder, mqtt-ws discipline — never throws, garbage → empty; real-tile fixture corpus in `test-pages/fixtures/mvt/` incl. a dense-Brooklyn tile), `src/neighborhood.ts` (tile math, height resolution `render_height` → `levels × defaultLevelHeightM` → 1 storey with `verticalScale` folded AT EXTRACTION, road `widthMm` by class, exclusion helpers — buildings drop on footprint intersection, road segments filter by midpoint, `capBuildings(list, origin, n = MAX_BUILDINGS)` nearest-first with **radius-scaled caps** `buildingCapForRadius(r) = clamp(round(400·r/500), 400, 1600)` / `roadCapForRadius` (600→1800), `align` dx/dy/rot post-transform), `src/neighborhood-store.ts` (IDB `diorama-tiles`, 30-day TTL, `clearNeighborhoodTiles`). **Planner**: `_reconfigureNeighborhood` (fetch/decode; warm per-session decoded cache + TileJSON template cache) vs `_extractNeighborhood` (pure re-extract — align/verticalScale/exclusion changes NEVER refetch); runtime `neighborhoodData` + `neighborhoodRev`; `setNeighborhood(mut)` / `clearNeighborhoodCache()`. **Renderer** `_neighborhoodGroup` (active-floor world frame — the ghost-floor `asx/asz` mapping incl. the shape-y NEGATION; cleared on floor switch): toon-extruded building prisms (ONE shared `_mat()` per update, default concrete `0x9aa2ab`, podium `baseMm` support, self-intersecting rings pre-rejected, NO outline shells/blob shadows, all outlineSkip), road ribbons via `bufferPolyline` at **y=3**, water **y=2**, landuse (opt-in, default off) **y=1** — below user ground paint (elev+4) so the user's own yard always wins; road-ribbon cap passed as `cfg.maxRoads` (three-view sends `roadCapForRadius`; renderer default stays 600 — neighborhood.ts stays a TYPE-only import in the renderer so the pure module never enters the lazy chunk). **Camera-distance-tracking frustum for far radii** (`_applyFrustumForRange(req|null)` + per-frame `_updateDynamicFrustum`): the stock camera triple (near 10 / far 150000 / maxDistance 45000) is LOAD-BEARING (far raised in v0.24 for banner orbits; 15000:1 depth ratio protects the polygonOffset outline shells) and restores EXACTLY (strict ===) whenever the overlay is off/empty/near-only. `_applyFrustumForRange` is only a REQUIREMENT RECORDER — stores `req` (content max extent from the scene origin, computed in `updateNeighborhood`), raises `maxDistance = clamp(req·2.2, 45000, 8500000)` (2.2 ≈ 1/tan(fov/2) at the 50° default + margin — the whole extent is frameable), force-applies one update. The far plane is measured FROM THE CAMERA, so the governing invariant is **`far ≥ camDist + 1.25·req + 30000`** — the previous STATIC far violated it on zoom-out, dragging the far-clip boundary in through the tile content so the horizon crept toward the property (user-reported, fixed). `_updateDynamicFrustum` runs each frame from `_animate` (after `controls.update()`, before render; inert with no recorded requirement; zero alloc): `far = clamp(camDist + 1.25·req + 30000, 150000, 13500000)`, `near = max(10, far/15000)` (ratio pinned), projection rewritten only past 5 % hysteresis. **Per-source requirement union**: reach is recorded PER SOURCE via `_recordFrustumReq('nbhd'|'flights', mm)` (`_frustumReqNbhd`/`_frustumReqFlights`); far/near widen to their MAX; the stock triple restores (strict ===) only when BOTH are absent. The flight shell records `flightShellReachMm(_flightShellMm)` (≈342 383 at the 300 m default draw radius, ≈1.14e6 at the 1000 m max) while aircraft are drawn AND the Flights layer is visible (re-evaluated in `setLayerVisibility`; cleared in `clearTransientGroups`/`destroy`). **Asymmetry** (documented at the recorder): only the neighborhood requirement raises `controls.maxDistance` — `_applyFrustumForRange(requiredMm, orbitMm)` takes the orbit term separately (framing a km-scale overlay needs the pull-back; a transient overflight must not change zoom feel). Ceilings sized for the 3 km worst case (reach ≈3.8e6 → maxDist 8.36e6, far 13.14e6); at the far ceiling `near = 900`, still under the controls' `minDistance` 1000 — do NOT raise `CAM_FAR_CEIL` without also raising `minDistance`. `resize`/`setFov`/presets never touch near/far (verified); the stock restore always wins over a pending dynamic value; auto-follow/cinematic orbit just get tracked; the sky dome needs no change (`depthWrite:false` + renderOrder −10 — buildings overdraw it at any far plane). Radius clamped 100–3000 m in ONE place — `Planner.neighborhoodRadiusM()` (tilesForRadius ~16–36 tiles at 3 km by latitude; x walks EASTWARD modulo 2^z so a radius straddling the antimeridian no longer spans the whole world the wrong way — 49 149 tiles at 179.99°E, z14 — (2026-09-26 review batch)). Dirty key `_keyNeighborhood` (configRev | neighborhoodRev | layer flags | opacity/colors | maxRoads); `Layers2D.neighborhood` (absent = on) in setLayerVisibility + the sidebar layer defs. **2D** `drawNeighborhood` (early in drawAll, after bg before ground): muted water fill, faint building fill+outline, px-clamped road centerlines, dashed-red exclusion masks (edit mode). **Exclusions**: draw-latch `drawingExclusion` (tool `nbhd_excl`, presence-zone idiom; 3–12 verts, dblclick/Enter finish, ESC cancel; no vertex-drag v1 — delete + redraw). **Sidebar** `_section('neighborhood', …)` (the user-pinned home for overlay/alignment controls): enable, fit-dependency status, layer checkboxes, verticalScale 0.2–3 + defaultLevelHeightM 2–5 + the "most OSM buildings carry no height data" honesty hint, align nudges (dx/dy arrows + ↺/↻ 0.5°/5°, shares `diorama:moveStep`, one undo step each, Reset), opacity 0.3–1, color rows, exclusion list, Refresh tiles. **Settings ▸ Integrations** "Neighborhood (OpenFreeMap)" block (enable/source/custom URL/radius 100–3000 m + tile-volume note/Clear cache/usage note). **Attribution (compliance, non-configurable — but layer-following)**: fixed bottom-left chip in app.ts — `© OpenStreetMap · OpenFreeMap` links — whenever enabled + data present AND `layers2d.neighborhood !== false` (a hidden layer displays nothing, so its line hides too and returns with the layer; the flights line likewise follows `layers2d.flights`), all UI modes. **Property exclusion (2026-10-22, user-reported "the overlay is placing an overlay on the defined property")**: `NeighborhoodConfig.excludeProperty?` (absent = ON; Settings ▸ Integrations checkbox) — `Planner.neighborhoodPropertyRect()` = the single rect `0..max(w) × 0..max(d)` over ALL floors (origin-anchored shared frame; not just enabled — the floorElevationMm rule) passed as `BuildOpts.propertyRect` (absent ⇒ byte-identical, test-pinned by JSON equality). Buildings intersecting it DROP (it rides the user-exclusion list — this also removes the user's OWN house from OSM, the visible symptom); roads are CUT at its boundary (`filterPolylineByExclusions` — since 2026-12-29 at the exact crossing; it used to test whole segments by midpoint, so a long straight road stayed drawn across the plot or vanished for hundreds of metres); water/landuse — previously untouched by ANY exclusion — are CLIPPED by the pure `subtractRectFromPolygon(points, rect)` (the rect's complement = 4 convex strips x<x0 · x>x1 · x0≤x≤x1∧y<y0 · x0≤x≤x1∧y>y1, the possibly-concave polygon Sutherland–Hodgman-clipped against each — exact for a convex clip region; a concave subject that re-enters a strip comes back as one ring joined by zero-area boundary edges, area exact; bbox fast paths return the original BY IDENTITY when disjoint) — a lake/landuse polygon is usually bigger than the plot, so dropping it would erase the fill. User exclusion polygons still do NOT clip water/landuse (arbitrary polygons, not rects — noted follow-up). Re-extracts (pure, warm cache, no refetch) on toggle via `setNeighborhood`, on a floor resize via a footprint-key compare in `save()` (`_maybeReextractNeighborhoodForFootprint`), and on undo (the footprint joins the `nbhd` integration signature). Tests: `neighborhood-test.html` (`NEIGHBORHOOD PASS 127/127`), `neighborhood-render-test.html` (`NBHDRENDER PASS 95/95` incl. the asymmetric-footprint mirror catch + the dynamic-frustum invariant/hysteresis/restore matrix).

### Flight & satellite tracking (roadmap P4)
`Store.flights?: FlightsConfig` (opt-in `enabled`, in `_normalizeStore`'s field list; research
`docs/research/flight-tracking.md` — live-curl-verified source landscape — plus
`docs/research/flight-fields-models.md` for the field/archetype enhancement): live ADS-B aircraft +
the ISS rendered in the 3D sky. **Sources**: `opensky` (**the DEFAULT** — opensky-network.org
`/states/all`), `adsblol` (api.adsb.lol v2), `cloud` (airplanes.live), `local`, `entity`.
**THE BROWSER-DIRECT TRANSPORT IS DEAD AS A CONCEPT, not merely as a provider** (re-measured
2026-08-15 with curl AND a real headless browser from a foreign origin — the earlier note here
claimed airplanes.live was "the ONLY CORS-open keyless ADS-B API" and that OpenSky was
"ToS-forbidden — never add it"; BOTH are superseded): airplanes.live now returns **HTTP 403 to
everyone**, body `"Please contact us at contact@airplanes.live…"` — a POLICY change, not an
outage, and a browser User-Agent does not change it. **ACCESS REQUIRES BEING A FEEDER**
(2026-08-15, user-supplied — emailing is the request mechanism, not the qualification), which
has a design consequence, not just an annotation: **every user eligible for airplanes.live
already owns a local receiver**, so for all of them the `local` source is also available AND
strictly lighter (§2.11a). Keep `cloud` SELECTABLE (a granted feeder must keep working, and a
stored explicit source is never rewritten) but NEVER recommend it — the correct guidance for
anyone who qualifies is "use your own receiver directly". The default stays `opensky`, right
for the majority case: no receiver at all, therefore ineligible and with nothing local to point
at. adsb.lol answers 200 to curl with **no
`access-control-allow-origin` header at all**; OpenSky answers 200 to curl with
`access-control-allow-origin: https://opensky-network.org` only. In-browser both fail
`TypeError: Failed to fetch` at the same instant curl gets full payloads — **curl never asks for
CORS permission; a browser always does**, which is the whole distinction (a user reporting "but
this URL returns JSON" is right and is not contradicting this). There is no longer ANY keyless
CORS-open ADS-B API. OpenSky's terms cover personal, non-commercial use — which is what this is.
So `opensky`/`adsblol` are fetched **SERVER-SIDE by Home Assistant** through a user-defined
`rest_command` invoked with `return_response: true` — the `weather.get_forecasts` /
`calendar.get_events` mechanism, generalized as `HaApi.callServiceWithResponse(domain, service,
data, target?)` (both clients, inert in `LocalApi`; the two pre-existing call sites were
refactored onto it behaviour-identically). `FlightsConfig.proxyCommand` holds the service name and
**ABSENT is the "not configured" sentinel** → `flightsStatus: 'needs-proxy'`, which calls NOTHING
(no service call, no fetch) rather than hammering a missing service; `_pollFlights` carries the
same guard so an explicit poll can't downgrade it to a generic `error`. Settings renders the exact
YAML to paste, generated by the pure `flightProxyYaml` **from the SAME helper that builds the
service data the poll sends**, so the two can never disagree; the URL is TEMPLATED, not baked, so
a radius change never means editing YAML. **Absent/unknown `source` resolves to `'opensky'`**
(`resolveFlightSource`/`FLIGHTS_DEFAULT_SOURCE`) but a stored EXPLICIT source is NEVER rewritten —
a migrating `cloud` user keeps `cloud` and is told in the UI that airplanes.live 403s. **Poll
default is source-aware** (`flightDefaultPollSeconds`): 60 s for OpenSky (credits ~400/day
anonymous, ~4000 with an account, 1–4 per request — at 8 s that would be ~10 800/day), 8 s
otherwise; the 5–60 clamp is unchanged. `openSkyBoundingBox(lat, lon, radiusNm)` derives the
lat/lon BOX OpenSky needs (adsb.lol and airplanes.live take point+radius): latitude half-span =
the arc angle, longitude half-span = that ÷ `cos(lat)`, edges rounded **OUTWARD** at 5 dp, and
both degenerate cases (very high latitude, antimeridian straddle) **WIDEN to the full longitude
range rather than clipping** — over-fetching is free because the planner filters by true distance
afterwards, whereas clipping loses aircraft silently. `normalizeOpenSkyStates` maps the POSITIONAL
SI-unit state arrays onto readsb field names and delegates to `normalizeAircraftList`, so the
ground filter, the `C*`/`B3` non-aircraft drop and the never-throws discipline are inherited by
construction (m→ft, m/s→kt, m/s→ft/min; callsign is space-padded — trim it; OpenSky's numeric
emitter-category enum is the DO-260B table relabelled `2→A1 … 8→A7, 11→B3, 16–20→C1–C5`).
**CAPABILITY GAP**: `/states/all` carries no registry enrichment and no dbFlags, so
`reg`/`typeCode`/`typeDesc`/`operator` are null and `military`/`interesting`/`pia`/`ladd` false —
military skins, privacy dimming and type-driven archetypes DO NOT fire on OpenSky; callsign-derived
airline livery still does. adsb.lol reuses `normalizeAircraftList` UNCHANGED (verified against a
real 818-aircraft capture, not assumed). `normalizeFlightPayload(source, json)` is the ONE dispatch
point; `unwrapRestCommandPayload` peels `{context,response}`→`{status,content}` in any combination
and returns null on unparseable text. **Attribution follows the SOURCE** (`flightAttribution`):
"© The OpenSky Network" / "© adsb.lol" / "© airplanes.live"; `local`/`entity` credit nobody
(inventing a creditor would be worse); `demo` credits nobody either — nobody is owed credit for
invented data. The ISS is deliberately unaffected by an unconfigured
aircraft proxy (separate CORS-open feed, own cadence). Then `local` (the user's receiver
`aircraft.json` URL), `entity` (HA
rest-sensor proxy — attributes carry an aircraft array under `aircraft`/`ac`/`flights`; the bound
id is config-path in `_isSlowEntity`).
**`local` may ALSO route through the `rest_command` proxy (2026-08-15, user-requested)** — HA
fetches the LAN receiver server-side, which erases BOTH of that source's restrictions at once: no
CORS (a server-side fetch sends no `Origin` and triggers no preflight, so the tar1090 lighttpd
block in research §2.2 becomes unnecessary and the receiver is not touched at all) and no mixed
content (HA↔receiver is server-to-server, panel↔HA same-origin — an HTTPS panel can finally read a
plain-HTTP Pi). **OPTIONAL, never mandatory** — unlike opensky/adsblol, direct-fetch remains
legitimate for an HTTP panel that added the header, so `local` carries a suggested command name
(`FLIGHT_PROXY_DEFAULT_COMMAND.local = 'diorama_local_adsb'`) yet is deliberately ABSENT from
`flightSourceNeedsProxy`: an empty name means "keep fetching directly", never an error state.
`flightProxyVars` returns `{}` for local (no coordinates ⇒ no Jinja; the block is static) and
`flightProxyYaml` gained a TRAILING OPTIONAL `localUrl` (stale-caller idiom); an unset URL emits a
marked `# SET THE RECEIVER URL…` placeholder rather than a block that looks pasteable but fetches
nothing. Also better than the `entity` workaround it replaces: a rest SENSOR pushes the whole
aircraft list through HA's state machine + recorder as attributes, whereas `return_response`
bypasses the state machine entirely. `unwrapRestCommandPayload` already parsed a raw-STRING
`content`, which is load-bearing here — some receiver installs serve `aircraft.json` as
`text/plain`, not `application/json` (pinned with an HTML-body negative control).
**PREFER DIRECT WHERE BOTH WORK (research §2.11a, measured)** — the proxy is for
CORS/mixed-content, NOT performance. A receiver reports everything its antenna hears and
`_applyFlights` filters CLIENT-side, so the radius setting does not shrink the payload; at
≈520 bytes/row (real 94-aircraft capture) that is ~52 KB per poll at 100 aircraft, ~156 KB at
300. Direct is one LAN hop; the proxy sends the same bytes twice AND — the dominant cost — the
return trip rides the SAME HA WebSocket carrying `state_changed` at ~10 Hz, i.e. the live path
the avatar rigs depend on. Latency is NOT a differentiator (dead reckoning hides it); never
argue the choice on latency. Docs say the same in the guide's "Why direct is lighter".
**`demo` — deterministic synthetic traffic (2026-08-15, user-requested; the `weather` demo-source
precedent)**: zero network, zero HA, works offline, so the gh-pages showcase actually shows the
feature. `demoFlightPoints(nowMs, origin, radiusNm, cfg?)` is pure + ZERO-import in flights.ts
(caller-supplied epoch, no `Math.random` — the dirty-key rule), flies closed circuits about the
observer, and **central-differences `gs`/`track`/`vertRate` from the analytic position**
(`DEMO_DIFF_S` 1) so the reported motion is the TRUE tangent of the drawn path — measured: track
exactly ±90° from position bearing, and dead-reckoning 8 s along `track` at `gs` lands within
0.055 nm of the generator's own next fix, so the existing `_advanceFlights` carries it with NO new
animation system. Orbit radii are FRACTIONS of the configured radius, so the shell-compression
spread and the deliberately out-of-range pair stay meaningful at any radius (5–100 nm); it routes
through the ordinary `_applyFlights`, so radius/altitude/cap filtering is identical and
test-pinned live. **The 16-row fleet doubles as deterministic visual coverage** — all 8
archetypes, all 5 speed bands, 6 real airline liveries, a towed banner, an F16 military skin, a
7700 emergency (beacon + `flight:emerg:` alert), a PIA (identity suppressed) and a LADD (identity
kept), a REACH callsign word as a skin NEGATIVE control, a regional colourless-livery veto, and
**two out-of-range aircraft at indices 6 and 11** so even a small `fleet` slice exercises the
radius filter. `DemoFlightsConfig` (`fleet`/`seed`/`emergency`/`lat`/`lon`, sanitized in
`setFlights`); `demo.lat/lon` is NEARLY A NO-OP BY CONSTRUCTION — every flight position is
origin-RELATIVE, so a synthetic origin yields an identical sky; it survives only because it moves
the **ISS**, the UI says exactly that, and the inputs are HIDDEN unless the origin actually
resolved to synthetic. The emergency row is ON by default with an opt-out: `alert-center.ts` hides
the bell entirely when offline, so it raises ZERO visible alert in the gh-pages demo, and in an HA
panel the user explicitly chose synthetic traffic — but the aircraft never leaves the feed, so the
alert STANDS rather than passing, which is what the checkbox is for. `src/demo-seed.ts` enables it
(`withDemoFlightsEnvelope`, fleet capped 8 — a visitor's device, not a stress test; a no-op on an
envelope that already authored `flights`) — done IN demo-seed, NOT by regenerating
`docs/floorplans/*.json` (generated artifacts). NB none of the 18 demo floorplans carries a
calibrated landmark or `weather.lat/lon`, which is exactly why the demo origin rung exists. **Pure data layer** `src/flights.ts` (ZERO-import,
importable by BOTH the app graph and the renderer chunk — the avatars.ts precedent):
`FlightPoint` (incl. `reg`/`typeCode` uppercased/`typeDesc`/`operator`/`emergency` (`"none"`→null)/
`squawk` + `military`/`interesting`/`pia`/`ladd` from the `dbFlags` bits 1/2/4/8),
`normalizeAircraftList` (mqtt-ws discipline — `{aircraft}`/`{ac}`/bare-array +
fr24 aliases, no-position + `alt_baro === 'ground'` filtered, **`C*`/`B3` non-aircraft categories
dropped** (ground vehicles/obstructions — the ground sentinel can't catch airborne-flagged ones),
never throws), `isEmergency` (enum non-null OR squawk 7500/7600/7700), `FLIGHT_LABEL_FIELDS` +
`sanitizeLabelFields` (keys `callsign|reg|type|operator|airline|alt|speed|trend|squawk|dist`, default
`['callsign','alt']`), `aircraftModelKind` (legacy 3-way — provably `legacyModelKind(aircraftArchetype(null, cat))`),
`MAX_AIRCRAFT` 50 nearest-first, and the **display-shell compression** (deliberately NOT to scale — the neighborhood honesty precedent): `compressRadiusMm`
(**radius-anchored PIECEWISE-LINEAR mapping**: `u = clamp(d/R, 0, 1.05)`, `f(u) = 0.75·u` for
u ≤ 2/3 else `1.5·u − 0.5`, `r = shellMm·f(u)`) — the two slopes are DERIVED, not tuned, from the
user's two anchors `f(1) = 1` and `f(2/3) = 1/2` ("an aircraft at the configured radius renders
AT the rim; 10 of 15 nm renders half way out"), so the shell is a scale model of whatever radius
is typed and 10-of-15 reads identically to 20-of-30. Both predecessors are user-reported
failures: the asymptotic `rMax·d/(d+K)` never reached the rim (10 nm sat at 71 %), and the power
law `u^P` (P = ln2/ln1.5) hit the anchors but COLLAPSED the near field (2 nm of 15 ⇒ 3 % of the
shell, "rendering over the house") — see the piecewise-linear note further down. The 1.05
headroom is dead-reckoning slack past the rim (the planner filters d > radiusNm); zero/garbage
radius falls back to `FLIGHTS_DEFAULT_RADIUS_NM`. Plus
`compressAltitudeMm` (log 2 500–**66 000** mm band over 0–45 000 ft) — **but the two curves are NOT
independent**: `flightDisplayAltitudeMm(altFt, distNm, rMm)` (the ONE place display height is
composed) caps the log curve at the TRUE elevation angle, `dispY = max(clearMm, verticalScale ×
min(compressAltitudeMm(alt), r·altM/distM))`. Under the piecewise-linear mapping the cap's
algebra is simple: on the sub-midpoint branch (r ∝ d) `dispY_elev = shell·0.75·altM/(NM_M·R)` —
EXACTLY constant in d (test-asserted, spread ~2e-11 mm), rising only above the midpoint —
"farther = lower in the sky" is purely an ANGLE property (angle == true on the elevation branch,
and TRUE angle falls with distance) — the tests assert the display elevation ANGLE sweep, never
dispY monotonicity. At the
default radius the elevation branch (or the clearMm floor) always wins; the log curve governs
only at small radii (both branches stay test-witnessed via a radius-swept parity grid). A plane
genuinely overhead still reads overhead; elsewhere the display angle can only be ≤ the true one.
**`FLIGHT_SHELL.clearMm` (6500) is the hard property-clearance render floor** and the single
exception to angle-honesty: NOTHING may draw lower (a plane must never be able to hit the house).
The elevation cap made the old 2500 mm `yMinMm` floor reachable for ALL distant low traffic —
approach traffic at 1500–2000 ft skimmed the yard (user-reported, second report of the batch);
`yMinMm` survives only as the altitude-curve 0-ft anchor, never the render floor. Aircraft
≲1316 ft can never clear the floor from the elevation branch (max elev term = 16.2·altM at
rMax 120 000), so very low traffic rides the floor by design. (Before the
cap the altitude band was comparable to the radial shell, so every cruise-altitude jet read
40–60° up at ANY range — user-reported as "all directly above the property".)
**Shell SIZE (third user report of the arc)**: the original 24 000 mm shell put a 7 nm airliner
15 m from the house — absurd once the neighborhood overlay drew real-scale streets, and no longer
disguised once the elevation cap flattened distant traffic into a narrow vertical band ("bunched
up in a much smaller area"). On the base shell 7 nm @ radius 15 ⇒ 42 m (35 %), 10 nm ⇒ 60 m
midpoint, 15 nm ⇒ the 120 m rim (golden-pinned at radius 5/15/30/100). **The mapping is
PIECEWISE-LINEAR through the two user anchors** (fifth report of the arc: the earlier power law
`u^P`, P = ln2/ln1.5, satisfied the anchors but COLLAPSED the near field — 6.5 of 15 nm at 24 %
of the shell "in the backyard", 2 nm at 3 % "over the house"): `f(u) = 0.75·u` for u ≤ 2/3,
`1.5·u − 0.5` above, u clamped to `radialHeadroom` 1.05 (f = 1.075 max); anchors
`radialMidU: 2/3, radialMidF: 0.5` in FLIGHT_SHELL (`radialExponent` is GONE), slopes DERIVED
from them, f(1) = 1 and f(2/3) = 1/2 bit-exact, near field PROPORTIONAL (f′(0) = 0.75 — 6.5 of
15 nm ⇒ 32.5 %, 2 nm ⇒ 10 %, regression-pinned ±1 mm), kink at 2/3 imperceptible
(continuity asserted), radius-invariant in u. The shell
EXCEEDS the 30 000 mm sky dome — harmless: the dome is camera-centered `depthWrite:false`
`renderOrder −10` and can never occlude. `flightDisplayScale(rMm, shellMm) = 1 +
FLIGHT_SCALE_GAIN(0.8)·min(1, rMm/shellMm)` (rim 1.8× — was 2.2/3.2×; a rim aircraft must read
"fairly small", perspective does the work, `modelScale` composes for taste; shell-invariant at
equal u — see the no-similarity note below), composed
MULTIPLICATIVELY with the spawn/fade scale in `_advanceFlights` (read off the eased radius);
`flightShellReachMm(shellMm)` is the frustum requirement both sides share.
**Shell RADIUS is USER-DEFINABLE (fourth user report — "the maximum draw distance needs to be
doubled or tripled; make a user definable draw radius that aircraft will be scaled into")**:
`FlightsConfig.shellRadiusM` (metres, **default 300**, clamp **60–1000**, exactly-the-default →
undefined in `setFlights`, the modelScale idiom; Settings ▸ Flight tracking "Draw radius (m)").
120 000 mm is now the AUTHORED REFERENCE (`FLIGHT_SHELL_BASE_MM`) — every FLIGHT_SHELL mm figure
is a BASE value and every shell-geometry function takes a TRAILING optional `shellMm =
flightShellMm()` (`compressRadiusMm` / `compressAltitudeMm` / `flightDisplayAltitudeMm` /
`flightDisplayScale` / `flightDisplayPos`; absent = the 300 m default, so every stale caller
still agrees). POSITIONS are a **similarity transform** by `s = shellMm / FLIGHT_SHELL_BASE_MM`
(planX/planY/dispY all carry the factor) — but **`flightDisplayScale` deliberately does NOT**
(= `1 + gain·min(1, r/shellMm)`, shell-invariant at equal u; rim 1.8×). This has now flipped
BOTH ways, so pin the reasoning: a leading `s` on the model scale makes position AND size scale
together, which preserves every apparent angle and apparent size from the house viewpoint — the
"Draw radius (m)" knob became a perceptual NO-OP (user-reported: "setting the draw distance
larger or smaller doesn't change how far it is away"). Without it, a bigger draw radius
genuinely reads farther (perspective shrinks the model); `modelScale` is the size-taste lever.
Elevation-angle honesty is untouched EXCEPT where the floor bites. Two things deliberately do NOT scale: **`clearMm` (absolute physical clearance over
a physical house — load-bearing now that the shell is configurable)** and the altitude anchors
`altRefFt`/`altMaxFt` (real-world feet). `flightShellReachMm(shellMm)` scales the reach (≈342 383
at 300 m, ≈1.14e6 at 1 000 m — far inside CAM_FAR_CEIL 13.5e6); the `FLIGHT_SHELL_REACH_MM`
CONSTANT stays exported unchanged as the base reach (stale-chunk back-compat) and the renderer
records `_recordFrustumReq('flights', flightShellReachMm(this._flightShellMm))`. Plumbing:
three-view passes `shellMm: flightShellMm(cfg.shellRadiusM)` in the `updateFlights` opts
(config-path → configRev → `_keyFlights`, no new dirty-key input), the renderer stores ONE
`_flightShellMm` read by `_flightScenePos` + `_flightRigScale` + the frustum recorder, and
canvas-render resolves the same value for `flightDisplayPos` so the 2D dot and the 3D rig can
never sit at different distances. A live rig EASES onto a changed shell (a poll is a correction,
never a jump cut). `FlightsConfig.modelScale` (0.5–4, default 1; clamped in `setFlights` AND the renderer,
exactly-1 → undefined) folds into `_flightRigScale` as a THIRD multiplicative term — `fade ×
flightDisplayScale(r) × modelScale` — the ONE site build/rebuild/advance all read; plumbed via
the `updateFlights` opts (stale-chunk default 1); "Model size ×" in Settings ▸ Flight tracking. Deliberate trade: flights do NOT raise `controls.maxDistance` (a transient overflight must
not change the scene's zoom feel), so a down-tilted default pose may need an upward orbit to see
the traffic band. The renderer's
zero-alloc `_flightScenePos` calls the SAME helper (it MIRRORS, not calls, `flightDisplayPos` —
flights-render-test pins the two together). **`FLIGHTS_DEFAULT_RADIUS_NM` = 15** (was 30),
exported from flights.ts and consumed by the planner (query + filter), both renderers (the
compression knee K) and the Settings input, so the shell can never disagree with the aircraft
actually fetched; clamp stays 5–100, stored `radiusNm` untouched. Plus `flightBearingDistance`/
`flightDisplayPos` (plan-frame mm relative to the HOME anchor; the longitude difference is wrapped
into [−180, 180) (2026-09-26 review batch) — an aircraft 0.1° across the antimeridian is ~6 nm away, not ~13 000). **`src/aircraft-types.ts`** (pure,
zero-import; since 2026-07-31 ALSO imported by canvas-render for the shared speed-band archetype fallback — a few KB in the startup bundle, the three.js split untouched): `AircraftArchetype` (8: `ga-high`/`ga-low`/
`twin-prop`/`turboprop`/`narrowbody`/`widebody`/`bizjet`/`heli`), `TYPE_ARCHETYPE` (184 ICAO type
designators — CRJ/ERJ135-145 are BIZJET geometry (rear pods + T-tail), E-Jets narrowbody, PC-12/
King Air low-wing), `aircraftArchetype(typeCode, category)` (table first, then the category
ladder A7→heli/A5→widebody/A4|A3→narrowbody/A2→twin-prop/A1→ga-high/A6→bizjet/none→narrowbody;
never throws), `legacyModelKind`. `src/adsb-sources.ts` is the ONLY
fetch site (weather.ts isolation; wheretheiss.at velocity arrives km/h → normalized km/s).
`satAltAz(obsLat, obsLon, satLat, satLon, altKm)` in sky-astro.ts (spherical-earth ECEF→ENU, az
CW-from-north matching `raDecToAltAz`). **NOTE: planner imports `satAltAz`, which moved sky-astro
+ sky-catalog into the STARTUP chunk** (net shipped bytes unchanged — the renderer shares the
copy; chunk split verified intact). **Planner**: `_reconfigureFlights`/`_flightsInited` (weather
idiom; only `enabled` + origin gate), poll clamp 5–60 s default 8, ISS on its own 10 s timer for
all sources (`iss !== false`); runtime `flightsNow`/`flightsAt`/`flightsRev` (bumps on ISS changes
too — ONE dirty-key input)/`issNow`/`flightsStatus`
(`off|no-origin|ok|error|needs-proxy|needs-ha`; 'error' only when nothing cached —
stale-tolerant) + public `flightsOrigin()` (geo-fit origin → `weather.lat/lon` → **synthetic demo
origin when `source === 'demo'`** → null — the observer chain, do not fork a second one; the demo
rung is LAST so a real calibrated home always wins).
**OFFLINE / gh-pages demo (2026-08-15 — the old note here claimed "offline does NOT block — the
cloud source works in the gh-pages demo"; that is FALSE twice over since airplanes.live began
403ing everyone and the default became a proxied source)**: the pure `flightSourceNeedsHa` (a
deliberate STRICT SUPERSET of `flightSourceNeedsProxy`, pinned) gates status `needs-ha` when
`HaApi.offline` — opensky/adsblol (the proxy can never answer) AND **`entity`** (an HA sensor
cannot exist without HA, and reporting a fetch `error` would be a lie — nothing was ever
fetched). Checked BEFORE `needsProxy` (offline, a missing service name is not the problem, so
offering YAML is not a fix) and deliberately NOT an early return, so **the ISS keeps flying** —
it is a separate CORS-open feed and was the only flight visual that survived offline before the
`demo` source existed. `_pollFlights` carries the same guard so an explicit poll can't downgrade
it to a generic `error`. Genuinely reachable offline: **`demo`** (zero network by construction),
and **`local` with a browser-reachable `localUrl`** — the one REAL aircraft source that serves a
Home-Assistant-less panel; a `local` fixture that ALSO names a proxy command **demotes to the
direct fetch** offline rather than refusing (HA definitionally cannot fetch, and the URL is right
there). `cloud` keeps its normal path (a real request that honestly 403s); `local` with no
`localUrl` is an incomplete config → `error`, not `needs-ha`. **Routine polls are LIVE-path — they must NEVER
`emitConfig()`** (user-reported regression: a per-poll configRev bump rebuilt every
configRev-keyed 3D group each 8 s — weather particles re-seeded, the decorative bg-text
plane/train snapped back to their build angle). The renderer needs no config event —
`_tickOnce` recomputes `_keyFlights` every tick, so `flightsRev` alone drives `updateFlights`;
the 2D RAF reads `flightsNow` per frame. `emitConfig` fires ONLY on structural transitions:
`flightsStatus` change, `flightsNow`/`issNow` null-transitions (the attribution chip), and
`_computeFlightAlerts()` returning changed. The entity source needs no emit of its own — the
bound id is config-path in `_isSlowEntity`, so HA's state_changed already emitted (cadence =
the rest sensor's user-controlled scan_interval). Regression-pinned: flights-test asserts two
routine polls leave `configRev` UNCHANGED while `flightsRev` advances twice. **Renderer**: `_flightsGroup` positioned at the home
anchor's scene coords (anchor = geo `tx/ty` when fit exists, else floor centre; rig offsets =
`(−planX, dispY, +planY)`), **NOT in `clearTransientGroups`** (home-relative, persists across
floor switches like `_skyGroup`), in `destroy()`, `layers.flights` via setLayerVisibility.
Persistent `_flightRigs` keyed by ICAO hex (humanoid idiom — mutate in place): `_buildAircraftModel`
is **8-way archetype-driven** (the RENDERER resolves `aircraftArchetype(fp.typeCode, fp.category)` —
rebuild-on-change lives in one place; `_flightArchetypeMetrics` is the single source of truth for
fuselage dims + attachment points; military → olive tint), ~2× the original scale with the
identifier (callsign else reg else hex) painted on BOTH fuselage flanks via the two-FrontSide-plane
technique (`_buildFlightIdPlanes`, un-mirrored glyphs, one shared map, dedup-freed); an archetype/
military/privacy/**skin** change REBUILDS that hex's rig in place without losing motion state.
**Military skins (V3, 2026-08-04 — vehicle-library arc)**: `FlightsConfig.militarySkins?`
(absent = ON; `setFlights` exactly-true → undefined; "Military aircraft skins" checkbox) swaps
the generic body for BG_CRAFTS geometry via the PURE `militarySkinFor(fp, archetype?)`
(flights.ts, zero-import — hence archetype as a plain optional string): exact typeCode
`F16/F22/A10/B2/B52/AH64` → that craft (NO military-flag gate — the TYPE-code `B2` never
collides with the CATEGORY `B2` balloon, the table only reads typeCode), else `category==='A6'`
→ f16, else resolved-archetype heli + military dbFlag → apache (archetype absent → `A7`
fallback). The skin scales to the bucket's `fusLen` inside an INNER group — label/beacon/banner/
viz attachments keep reading `_flightArchetypeMetrics` and land identically to a generic rig
(test-pinned); skins keep their SIGNATURE paint (no olive repaint), skip fuselage livery text
(identity stays on the label plate), and set the per-rig `FlightRig.aftZ` from their own scaled
bbox (see tail-exit anchoring). The flight path calls `_buildBannerCraft(craft, col, dim=false)`
DIRECTLY (trailing param only — the banner call sites pass 2 args, byte-identical, golden-pinned)
so banner + flight share ONE geometry source. TYPE_ARCHETYPE untouched (an F16 still buckets
bizjet; only the drawn shape changes). 2D dart glyph deliberately unchanged. Piston
archetypes (ga-high/ga-low) + callsign tow the REAL banner (`_buildBanner` +
`_makeBgTextTexture('banner')`), everything else gets a camera-facing sprite label plate rendering
`sanitizeLabelFields(flights.labelFields)` (absent = callsign + **real altitude ft** — honest where
the shell is not; alt/speed/dist bucketed for repaint discipline); labels repaint only on text
change, per-rig CanvasTextures freed on rig dispose. **Status beacons** (`flights.beacons !==
false`): ONE emissive bead + additive glow sprite per flagged aircraft, priority **emergency red >
interesting yellow > military green > LADD white**, pulsed ~1.2 Hz in `_advanceFlights` off a
per-rig phase (zero-alloc); the glow wraps a renderer-lifetime shared texture —
`_disposeSpriteMaps` gained a `userData.sharedMap` opt-out so the per-rig sprite sweep never frees
it. **Privacy dimming** (`flights.privacyDim !== false`, research §4.2): PIA/LADD rigs build
translucent at 0.45 (which also skips outline shells) with a 🔒 label badge; PIA additionally
blanks identity everywhere (fuselage + label show the hex, no towed banner); LADD keeps its
identity + white beacon. Config plumbing rides an optional trailing `updateFlights` opts arg
(stale-chunk safe; labelFields/beacons/privacyDim are config-path → `configRev` already covers
them, no new dirty-key inputs). `_advanceFlights(dt)` (from
`_animate`, zero-alloc): dead reckoning in REAL space (per-rig `latPerS/lonPerS` from gs/track),
display pos eased τ≈1.5 s (poll corrections glide — FORWARD-ONLY along-track for a reckoning rig since 2026-07-31: `_applyFlightFix`'s FEED-LATENCY GUARD reads a fix landing BEHIND the reckoned position as stale, not a manoeuvre — cross-track+altitude apply verbatim, the negative along-track component is absorbed by a reckoning-speed TRIM (FLIGHT_LAG_ABSORB_S 30, floor 0.8) so the plane never slides backwards; `_advanceFlights` clamps the ease forward-only as the structural backstop; `_flightSpine` gains a 6 mm-min-segment conditioning gate + the ribbon ramp is ARC-LENGTH-parameterised with degenerate cross products carrying the previous rib — the flag-flap was a structurally zero final segment every push frame), yaw shortest-arc τ≈0.3 s — `rotation.y =
atan2(px, −py)`, the SAME convention as the bg tow-plane's tangent formula; `rotation.order='YXZ'`
(XYZ would bank a climbing turn); pitch `clamp(vertRate/6000)·0.12`; prop/rotor spin accumulates
per-rig (never the absolute clock — fresh rigs would pop phase); removal = 0.8 s scale-out then
dispose. **ISS**: `_issGroup` camera-recentered (self-contained in `_advanceFlights` — NOT the
`_skyBuilt`-gated sky block), one sprite (`_issTex` built once, disposed in destroy), position =
`satAltAz` + `_skyScenePos(alt, az, 26000, out, rotRad)` — `_skyScenePos` gained an optional
trailing `rotRad` (defaults `_skyRotRad`; flights pass geo θ explicitly so there's no stale-0 /
double-rotation), dead-reckoned between 10 s fixes from the fix-pair delta, visible only above
the horizon with a ramp-in. three-view `_keyFlights` = `configRev|flightsRev|layers.flights`
(in the floor-switch blank list; disabled/no-origin → empty list = cheap inert). **2D**
`drawFlights` (late in drawAll, `flights` layer absent = on, sidebar layer "Flights"): dart glyph
rotated to track, labelFields-driven text, olive military, pulsing priority-colored beacon ring,
privacy dim (glyph/text at 0.45/0.5 alpha); the label resolvers `flightFieldText`/
`flightLabelLines` (+ `flightIdentifier`/`flightIdentitySuppressed`/`flightPrivacyDimmed`)
were HOISTED into `flights.ts` (2026-07-29, tech-debt #7) — BOTH renderers delegate,
canvas-render re-exports them for the flights-ui combined bundle, the old mirrored copies are
gone (golden-pinned in flights-test §16b; canvas-render still must never import the three.js
chunk). **Alerts**: `AlertSource` gained
`'flight'`; `buildAlertFeed(notifications, repairs, cfg?, extra?)` — the optional 4th channel
appends already-built CLIENT-LOCAL alerts verbatim (source toggles/severity floor deliberately
don't apply). `Planner._computeFlightAlerts()` (after each aircraft poll + ISS update): low
overflight (`alerts.lowAltFt`, within 3 nm, severity warning, 10 min/hex cooldown), watch-list
(uppercase callsign-prefix or exact hex, info, 30 min/hex), ISS rise (alt crossing 10°, edge
detector `_issWasUp`, info), **emergency** (`flight:emerg:<hex>`, severity `error`, no 3-nm gate,
exempt from the 15-min prune AND the newest-wins cap eviction while active, refreshed IN PLACE so
routine polls still report "unchanged" — live-path emit discipline intact; dismissal re-arms after
10 min); prune 15 min cap 8; `dismissAlert` 'flight' branch is hass-free and
a dismissal RE-ARMS once the cooldown passes (stable per-hex ids would otherwise mute forever);
returns `changed` — call sites own the single `emitConfig`. A low overflight also pushes
`householdEvents` kind `flyover` (x/y null = house-wide) → `BUBBLE_POOL_EVENT.flyover` ✈️👀🛩️.
**Settings ▸ Integrations "Flight tracking"** block (status line w/ aircraft count + poll age,
source radios w/ the airplanes.live privacy disclosure + CORS/mixed-content hints, radius 5–100 nm default 15,
poll, min/max alt filters, "Callsign labels" + a 10-checkbox "Label fields" grid (canonical order,
gated behind "Callsign labels") + "Status beacons" + "Military aircraft skins" + "Airline liveries" +
"Fuselage text" / "Tow banner text" dropdowns + "Dim privacy-flagged aircraft" + "Track the
ISS", alerts sub-group — the watch-list normalizes in `setFlights` (trim/uppercase), and
`setFlights` sanitizes `labelFields`/`sideText`/`bannerText`/`airlineColors`, not the UI, so imports get the same shape).
**Speed visualization + vertical scale (2026-07-31, user-requested, research-backed).**
`FlightsConfig.speedViz?` (absent = ON; "Speed effects" checkbox): pure
`flightSpeedBand(gsKmh, prevBand?, archetype?)` (flights.ts — thresholds 60/200/450/700 km/h,
±15 edge-directional hysteresis; null speed → `FLIGHT_BAND_FALLBACK` by archetype, default 4,
prevBand-independent so it can't oscillate; `flightPointSpeedBand` wraps kt→km/h). Five bands,
each a KIND change: 1 = NO trail + rotor/prop blur disc + station-keeping bob/yaw-hunt; 2 =
dim disc + 4-pt comet Line; 3 = 8-pt comet + 2 flickering motion-line planes; 4 = widening
white CONTRAIL ribbon (replaces the tail); 5 = ribbon + additive afterburner strips + 2 ghost
silhouettes (+Z-lagged children — local +Z IS the display path to within turn rate) + a
one-shot vapor-cone flash on band ENTRY. Trails ride a per-rig Float32Array(20×3) ring buffer
of DISPLAY positions sampled every 0.15 s AFTER the ease (kink-free — NOT by sampling cadence alone: see the 2026-07-31 latency guard below; originally claimed by
construction — test-pinned max segment angle <30° under a forced correction). **Tail-exit
anchoring (2026-07-31 bisection fix, user-reported)**: EVERY spine sample — ring-buffer writes
AND the live head — goes through `_flightTailAnchor` = the eased display position pushed aft
by `(rig.aftZ + FLIGHT_TAIL_GAP_MM 140) × rigScale` along the SAME eased yaw+pitch the
assembly rotates with (pushed-offset, NOT live-head-only — sub-airframe per-sample travel
would leave old samples inside the model); **`aftZ`** = the rear-most DRAWN extent — sourced
from `_flightArchetypeMetrics` per archetype (the heli's tail rotor ≫ fusLen/2) but carried
**per-rig as `FlightRig.aftZ` since V3 (military skins)**: a skinned rig measures its own
scaled bbox at build (`Box3` on the detached assembly — f16-in-bizjet measures 1178 vs the
bucket's 1060, so the bucket value would sit INSIDE the model, negative-controlled); ALL four
consumers (tail anchor, band-3 motion lines, burner nozzle standoff (pod-length aware), ghost
lags) read `rig.aftZ` — the helpers no longer take an aftZ param so nobody can read the wrong
one;
negative-controlled in flights-render §26l/26m (offset forced to 0 fails exactly the 8
invariant pins); attributes
sized once, `setDrawRange` + in-place refills, zero per-frame alloc; band changes rebuild only
band bits (`_syncFlightSpeedViz`). **Effects live in the scene-level `_flightVizGroup`**
(copies `_flightsGroup`'s transform; NOT nested — `_flightsGroup` is a raycast root and its
children.length is a rig-count test surface; rides the flights layer, NOT in
clearTransientGroups, disposed in destroy()); shared `_flightBlurTex`/`_flightBurnerTex`
destroy()-only; everything `fog:false`, renderOrder −2 (below label/beacon). 2D echo in
`drawFlights` (0/1/2 dashes / gradient tail / tail + warm dot) via the SAME resolver.
`FlightsConfig.verticalScale?` (0.2–2, default 1, exactly-1 → undefined): composed ONLY in
`flightDisplayAltitudeMm`'s trailing param (`max(clearMm, raw × vs)` — the clearance floor is
ABSOLUTE and post-scale; planX/planY bit-identical across scales), threaded through
`flightDisplayPos` + `_flightScenePos` so 2D/3D can't diverge; rigs EASE onto a changed
scale; `flightShellReachMm(shellMm, vs)` uses `max(1, vs)` (at vs 2 the band reaches
~178 383·s — under-requesting drags the far clip through the traffic band, the neighborhood
far-plane lesson). Settings: "Height scale ×" under "Draw radius (m)".
**Display + inspection wave.** `FlightsConfig.banners?` (absent = ON) makes the piston tow-banner
optional (`updateFlights` opts, stale-chunk-safe; "Tow banners (small planes)" under the labels
master). **Fuselage lettering follows real livery**: `_flightFuselageText` puts the OPERATOR on
both flanks and the IDENTIFICATION on a flat **spine plane** for `FLIGHT_BIG_FUSELAGE`
(narrowbody/widebody/bizjet/turboprop/twin-prop) whenever an operator is known; no operator →
identity back on the flanks with no spine plane; GA singles + helis keep flanks-only; PIA still
shows the hex and withholds the operator on every surface. The spine plane is
`rotation.order='YXZ'; set(−π/2, −π/2, 0)` (local +X → world +Z, +Y → world +X = nose-to-tail
from above); metrics gained `topY/topZ/topH/topLen` — `topLen` is per-silhouette because the fin
root, cockpit glass and the turboprop's HIGH wing sit ON the spine, and the pure `fitTextPlane()`
shrinks BOTH dimensions so a long operator never squashes. `idKey` is `"flank|top"`. **Every
flight material carries `fog:false`** — aircraft are sky objects past the weather FogExp2
falloff; the outline shells use a PER-MODEL clone (the shared `_outlineMaterial` must keep
fogging for ground geometry, and `_disposeSubtree` would free it). **Aircraft are clickable**:
`_tagFlightAsm` tags the rig ASSEMBLY only (`kind:'flight'` + `hex`), so any part — airframe,
label sprite, banner — walks up to one aircraft; the fixture-click union is the exported
`FixtureClickKind`/`FixtureClickInfo` (+ optional `hex`) tested via `FIXTURE_CLICK_KINDS`, and
`_flightsGroup` joins the raycast roots when visible. three-view dispatches `open-flight-info
{hex}` (view refuses; dblclick ignores flights). **Touch tap gate + fat-finger pick** (user-
reported: phone taps on planes never opened the card): the manual pointerdown/up tap gate is
POINTER-ID aware (2026-09-26 review batch) (only the pointer that went down alone may complete a tap; a second concurrent pointer or a `pointercancel` voids it, so a pinch can't fire a click) and POINTER-TYPE aware — touch gets 12 px / 600 ms (canvas-2d's synthesis constants; `TAP_SLOP_PX_*`/
`TAP_MAX_MS_*`), mouse/pen keep 5 px / 500 ms — and when the precise raycast misses,
`_raycastFlightNear(x, y, maxPx)` (28 px touch / 12 px mouse) picks the nearest on-screen,
non-faded, in-front-of-camera flight rig by projected screen distance (the 3D analog of
`flightHitPx`; zero-alloc `_v3pick*` scratch). Runs AFTER `_raycastFixture` and BEFORE
`_raycastVacSeg` — a fixture under the finger always beats a distant dart; a proximity hit clears
the dblclick timer (flights have no dblclick, a second tap re-opens the card). 2D: `drawFlights` publishes `flightHitPx`
(world anchor + px radius, the `envChipHalfPx` idiom) which `drawAll` clears OUTSIDE the layer
gate so a hidden layer is untappable; `hitFlight` + `tryOpenFlightInfo` run LOW priority in both
click branches. `<diorama-flight-modal>` (modals.ts, alarm/thermostat recipe, mounted in app.ts)
is a READ-ONLY card — real altitude/speed/distance/bearing/fix-age, status chips, PIA
anonymization, "signal lost" when the aircraft leaves the feed, and (2026-08-05) the **Airline
block**: full name (+shortName), IATA, spoken ATC form ("spoken as DELTA 1234"), slogan, kind
chip, regional "operates as", two color swatches; military idents get the callsign-word line
(REACH → AMC airlift) + a dim `usMilitaryHexHeuristic` note; kind-'pia' idents get "privacy
callsign — not a real airline" and NO branding — fed by the new
`Planner.flightByHex(hex)` and repainted on the LIVE channel while open. NB flights-ui-test's
`canvas-render.mod.js` is a COMBINED bundle of canvas-render + canvas-hit + canvas-interact from
one temp entry (separate bundles would each get their own `flightHitPx` module instance) —
**and the page ALSO dynamically imports `flights.mod.js`** (omit it and the Planner section dies;
recipe fixed in the header).
**Airline identification (2026-08-05, user-supplied reference table — `docs/research/airline-reference.md`)**:
`src/airlines.ts` (pure, ZERO-import — joins the flights.ts/aircraft-types.ts/avatars.ts
shared-chunk family; ~21 kB min / 6.6 kB gzip in the startup graph, the aircraft-types
precedent): `AIRLINES` (129 operators keyed by ICAO 3-letter callsign prefix — name/shortName/
IATA/ATC telephony word/slogan/brand colors/`operatesFor`/kind incl. `'pia'` for the FFL/DCM
privacy pseudo-airlines), `MILITARY_CALLSIGN_WORDS` (+RCH/CNV aliases; ceremonial "…ONE" rows
deliberately absent — they'd false-positive on idents ending in 1; COAST GUARD skipped, tail-number
form), `airlineForCallsign` (3-letter prefix + flight-number-shaped remainder, never throws),
`militaryCallsignInfo`, `spokenCallsign` → "DELTA 1234", `usMilitaryHexHeuristic` (AE0000–AFFFFF,
labeled a heuristic), and **`resolveAirlineLivery` — the ONE precedence ladder both renderers
call**: disabled → military SKIN → military flag (olive wins) → PIA identity suppression →
kind-'pia' → colorless carrier (every regional — their livery is the partner's, and SkyWest flies
for four majors, so inheriting would fabricate; `operatesFor` shows in the card instead) all veto;
else `tint {body: colorPrimary, accent: colorSecondary}` through `_buildAircraftModel`'s existing
trailing tint param (privacyDim translucency composes on top). The 2D dart resolves the SAME
ladder incl. the skin veto (a category-A6 skin fires with no military flag — skipping the veto
would paint on the plan what the sky leaves generic; test-pinned). Config:
`FlightsConfig.airlineColors?` (absent = ON), `sideText?`
(`'auto'|'operator'|'airline'|'slogan'|'callsign'|'none'`, absent = 'auto' = the shipped
`_flightFuselageText` behavior golden-pinned byte-identical) and `bannerText?`
(`'auto'|'airline'|'slogan'|'callsign'`, GA tow banner) — all exactly-default → undefined in
`setFlights`, ride `updateFlights` opts (stale-chunk-safe, config-path, no new dirty-key inputs);
the rig rebuild signature gained the airline color pair so a toggle/feed change rebuilds that hex
in place. `flightFieldText`/`flightLabelLines` take a trailing INJECTED airline string (flights.ts
stays zero-import); the `airline` label field renders the shortName.
**User glow rules** (`Store.flights.glowRules?: FlightGlowRule[]`, cap 30, research
`docs/research/flight-glow-rules.md`): an ordered, FIRST-MATCH-WINS list (the `evalRules` idiom)
assigning a colour + animation pattern to matching aircraft. Whole surface is pure, in
**`src/flights.ts`** (still zero-import, shared by both graphs): `globMatch` (hybrid wildcard —
plain text = substring, any `*`/`?` = ANCHORED, `?` = exactly one char, case-insensitive;
a hand-rolled LINEAR two-pointer glob walk since the (2026-09-26 review batch) — NO RegExp at all: the old
compiled `^.*a.*a…b$` backtracked exponentially (~635 ms on a 30-char input) per poll × aircraft × rule;
runs of `*` collapse; user text still never reaches `new RegExp` — this must not become a
second real-regex surface), `matchesGlowCriteria` (AND across present criteria: 6 wildcard
strings / 3 numeric min-max pairs — a null live field FAILS rather than passing / 5 tri-state
flags), `resolveFlightGlow(fp, rules, beaconsOn)` (**the one home for the whole ladder**, called
by 3D AND 2D: master `beacons` gate → EMERGENCY unconditionally, before any rule → first enabled
match REPLACES the default → today's unchanged interesting/military/LADD; `pattern:'none'` →
null = a supported mute), `flightGlowFrame(pattern, tSec) → {alpha, glow, mix}` (7 patterns:
none/solid/flash/strobe/rotate/fade/alternate; `flash` IS the shipped 1.2 Hz envelope verbatim,
`glow` is a genuine SECOND curve because bead and halo were always driven differently; `rotate`
floor-clamps at 0.35 — real beacons never go fully dark), `lerpHexColor`,
`sanitizeFlightGlowRules` (run in `setFlights`; **a blank text criterion collapses to
`undefined` — never a match-everything `**`**). Renderer: matching runs at POLL cadence in
`_syncFlightBeacon` (guard widened to `pattern|colorA|colorB`), storing `glowPattern`/
`glowTwoColor` + three persistent `THREE.Color`s on the rig; `_advanceFlights` only samples the
envelope and writes opacity/colour in place (`beaconPhase` accumulates in SECONDS, unwrapped —
`alternate`/`flash` count whole cycles). Zero rules configured is byte-for-byte the shipped
behavior. `glowRules` rides `updateFlights` opts (stale-chunk default = none) + configRev — no
new dirty-key input. 2D `drawFlights` calls the same pair (`solid`+colorB = two rings) — the old
"mirrored ~6 lines" ladder duplication between canvas-render and three-renderer is RETIRED; both
call `resolveFlightGlow`, never re-derive locally. Settings ▸ Flight tracking "Glow rules"
editor (collapsed summary rows, ✎ expand, ▲▼ reorder — order materially changes behaviour).
**Attribution**: "Flight data © airplanes.live" joins the fixed bottom-left chip (stacked with the
OSM line) whenever cloud + enabled + data. Tests: `flights-test.html` (`FLIGHTS PASS 1284/1284 (§30 pure + §8z the rest_command proxy path end to end, real OpenSky + adsb.lol fixtures; §31/§36 the demo source; the offline needs-ha matrix; a generated 85-row local-receiver wide-catch fixture)` —
fixture = a REAL 94-aircraft airplanes.live LAX capture; incl. the live-path emit matrix, the
archetype golden matrix, the emergency-alert lifecycle, the shell-rescale golden/property suite,
and §6e's draw-radius clamp matrix + similarity law — the pre-existing derivation goldens run
through an `FB` wrapper that pins `shellMm` to FLIGHT_SHELL_BASE_MM and stay byte-identical), `flights-render-test.html` (`FLIGHTSRENDER PASS 591/591` — heading/pitch signs asserted
via `getWorldDirection`; archetype geometry, livery text layout, beacon priority/gating, privacy
dim, in-place rebuild, distance scale, fog exemption, flight raycast, §4d's non-default-shell
position/scale/frustum parity), `flights-ui-test.html`
(`FLIGHTSUI 465/465` — settings round-trips, flight modal matrix, 2D hit routing; alert-center
71/71 stays green).

### Geo reference & GPS device pins (World Outside, Feature G)
Landmarks (`Store.geo.landmarks`, property-wide/store-level — NOT per-floor) are placed on the plan and calibrated to real-world lat/lon (`src/geo.ts` pure math: equirectangular projection, 2D Procrustes fit scale-locked at 1 + `fittedScale` diagnostic, single-landmark `northDeg` path, median lat/lon, `parseLatLon` manual-entry parse; test page `geo-test.html`). `Planner.geoFit()` returns the fitted `GeoTransform` (+ calibrated landmark list) — MEMOIZED (2026-09-26 review batch) on a signature of `northDeg` + each calibrated landmark's id/x/y/lat/lon (and landmark object identity), so the per-frame consumers stop refitting. Landmarks calibrate via GPS sampling OR manual lat/lon entry in the sidebar (paste a `lat, lon` pair into the Latitude field to split both); **manual entry sets `sampledAt` but CLEARS `accuracy`/`sampleCount`** (no sampling run happened — absent `sampleCount` + present `lat` is the "manual" sentinel, shown as `manual · <date>`), so the fit-quality readout stays honest. **GPS device pins (G2)**: `Planner.gpsPins` (runtime getter, cheap, safe per frame) resolves each `Store.people` entry with a GPS source (prefer `person.*` via `haPersonId`, else `device_tracker.*` via `gpsTrackerId`) — reads `latitude`/`longitude`/`gps_accuracy` off the entity, projects via `latLonToPlan`, and classifies vs the CURRENT floor rect:
- `indoor` — inside `0..fw × 0..fd` (GPS indoors is tens of metres off → the pin is a "find my phone" hint, drawn dimmed with a `~±N m indoors` caution, not a placement).
- `yard` — within that rect inflated by `geo.boundaryM` (default 30 m); drawn at true position with an accuracy ring (capped at the boundary so a huge ±m circle can't blow up).
- `beyond` — outside the boundary; `clampToBoundary(fw, fd, boundaryMm, x, y)` (pure helper in geo.ts) clamps to the inflated-rect edge along the ray from the floor **centre**, keeping the true compass bearing (`planBearingDeg(thetaRad, dx, dy)` — inverse-rotates the plan vector into geo E/N; `compass8` for the label) + distance in m for the `Name · 320 m NE` label.

**Landmark CSV import** (sidebar GPS/Geo "⤓ Import CSV" beside "+ Add landmark"): pure `parseLandmarkCsv(text)` in geo.ts (zero-import kept — RFC-4180-ish quoting incl. embedded newlines/`""` escapes, CRLF, header in any order matching `label|name|title` / `lat|latitude` / `lon|lng|long|longitude`, headerless `label,lat,lon` fallback where the first row is data iff its lat/lon parse, per-row `line N:` errors with partial success, 200-row cap, never throws). `Planner.importLandmarksCsv(text)` → `{added, updated, pending, errors}` (edit-only, ONE save/undo step): label-keyed case-insensitive UPDATE follows the manual-entry sentinel exactly (`sampledAt` set, `accuracy`/`sampleCount` cleared); in-file duplicate labels collapse onto one landmark. **Fit-poisoning guard**: with a live fit (snapshotted ONCE before the loop) new rows project via `latLonToPlan` onto their correct plan spots (zero-residual — fit-neutral); with NO fit they import as **`GeoLandmark.pendingPlace`** pins in a spaced row at floor center — `geoFit()` EXCLUDES `pendingPlace` landmarks (the one-line filter) so unplaced imports can never corrupt the transform. Landmarks are NOT canvas-draggable; the only user path writing landmark x/y is the `placingLandmarkId` latch, which now clears the flag (canvas-interact) — placing a pending pin turns it into a real calibrated pair. 2D: pending pins draw amber dashed + `imported · place me`; sidebar rows caption `not placed — imported from CSV`, and the import shows a dismissible added/updated/pending/errors summary. Test `landmark-csv-test.html` (`LANDMARKCSV PASS 147/147`). NB the `record-pin-test.html` fixture's typed lat/lon separation is metrically implausible vs its plan coords (~10× scale mismatch, baseline RMS 9.2 m) — harmless there, but never reuse it for fit-residual assertions.

**Per-landmark alignment exclusion** (`GeoLandmark.excluded?`, absent = participates): a "Use in alignment" checkbox on each calibrated landmark row keeps the pin AND its coordinates but drops it from the fit — the escape hatch for one mis-sampled landmark rotating everything (user-reported: north off 25–30°). `Planner.geoFit()`'s calibrated filter is the ONE site (`!l.pendingPlace && !l.excluded`), so `importLandmarksCsv`'s snapshot fit and every consumer (compass, GPS pins, recorded pins, neighborhood, flights) inherit it; `geo` rides the whole-object passthrough in `_loadFromHa` — no field-list change needed. Distinct from `hidden` (which suppresses the 2D draw entirely): an excluded pin still draws, dashed + dimmed but in its calibrated cyan, captioned `excluded from alignment`. To FIND the culprit, the sidebar shows each participating landmark's reprojection residual (`off by N m`, `fmtDistanceM`, imperial-aware) with the worst in red + ⚠ — from `Sidebar._fitResiduals(fit)`, the single place residuals + the worst-outlier id derive (`_geoFitReadout` shares it so "worst" can't diverge); `transform.residualsMm` is index-aligned with `geoFit().landmarks` by construction. `calCount` (gating the single-landmark north-bearing input) counts only participating landmarks. Everything rides configRev via `updateLandmark`; no new dirty key. landmark-csv-test §8: excluding is fit-identical to deleting, re-including restores θ bit-for-bit, and a 3-landmark fixture whose bad pin drags θ 25°→47° recovers θ = 25.000000° when switched off.

**Suggested landmark position (alignment repair)**: `Planner.landmarkSuggestId` (runtime-only latch, never persisted; cleared in `setUiMode`/`_clearTransientSelection`/`_applyLoadedStore`/`deleteLandmark`) + `landmarkSuggestion()` → `{id, x, y, curX, curY, distMm} | null` — the latched landmark's stored lat/lon projected BACK onto the plan via `latLonToPlan(geoFit().transform, …)`, i.e. the exact endpoint the per-row "off by N m" residual measures against. **Consistency rule: always the FULL current fit, never a leave-one-out refit** — the ghost and the residual readout can never disagree. Fails soft to null (no fit / quality 'none' / unknown id / uncalibrated / pendingPlace / non-finite). `applyLandmarkSuggestion(id)` (edit-only) recomputes the projection FRESH, clears the latch, and rides `updateLandmark` → ONE undo step. Sidebar: a 🎯 "Suggested position" toggle on calibrated rows when a fit exists (latch + `emitConfig` — the `placingLandmarkId` idiom, the 2D canvas reads the latch too) opening a card with the offset (`fmtDistanceM`, imperial-aware), the mm delta, Apply, Cancel. 2D: `drawLandmarkSuggestion` at the tail of `drawGeoLandmarks` (geo layer, EDIT MODE ONLY, zero cost with no latch) — dashed cyan connector + hollow dashed ghost pin + midpoint distance chip. No 3D (2D-first, G1 precedent), no persisted fields, no dirty keys. An EXCLUDED landmark still gets a suggestion — the repair flow for one mis-sampled pin is **exclude → inspect the ghost → apply → re-include**, and because the fit is independent of it the applied position lands exactly right (asserted: θ unchanged, ~0 residual after re-include). NB applying on a PARTICIPATING landmark cannot zero its residual (scale locked at 1 — moving it onto its own reprojection re-pulls the fit); the test asserts a strict rms reduction instead. Test `landmark-csv-test.html` §9 (`LANDMARKCSV PASS 147/147`).

`stale` from the entity's `last_updated` (>15 min). Bound GPS source ids are **config-path** (`_isSlowEntity` returns true for a person's `haPersonId`/`gpsTrackerId`) so the sidebar GPS status re-renders on a new fix (GPS pushes are minutes apart — negligible churn); the 2D canvas RAF reads `gpsPins` live regardless. `Planner.gpsFixFor(pe)` reads the RAW fix (entity/lat/lon/accuracy/age/stale) **independent of geo calibration** — `gpsPins` routes through it, and the sidebar People status line uses it to report honestly ("entity not found" / "no location from <id>" / "fix ±Nm · age — calibrate a landmark to map it" / full zone line) instead of a blanket "no current fix" whenever the transform quality is `'none'`. **2D** (`canvas-render.drawGpsPins`, gated `on(L.geo)`, drawn with landmarks): person-colored teardrop + initials, accuracy ring (not for `beyond`), indoor/stale dimming, age caption. **3D**: camera-facing text sprites in `_gpsGroup` (`updateGpsPins(pins, landmarks)`, reuses `_makeTextSprite`) — GPS pins at `y≈1800` (yard true pos / boundary edge for `beyond`), landmark 📍 sprites near ground; **sprites need `_disposeSpriteMaps` before `_clearGroup`** (same gotcha as env). Dirty key `_keyGps` in three-view: `configRev` + coarse hash (positions rounded to 500 mm + zone + stale) + `layers.geo`; `_gpsGroup.visible` folds into `setLayerVisibility`. The floor rect does NOT grow — `beyond` pins clamp to the ring, `yard` pins render over the void outside the slab (design: no yard slab in v1). Pins render in kiosk/view modes too (display, not editing). Test page `gps-test.html`.

### On-screen compass & north marker
`Store.compass?: CompassConfig` (`{show?, source?: 'auto'|'manual', manualNorthDeg?, anchor?, custom?, showNorthMarker?}` — opt-in, default hidden; in `_loadFromHa`'s explicit field list; `Planner.setCompass(mut)` mirrors `setWeather`). Pure math in **`src/compass.ts`** (three-free, imports only types): `resolveNorth(cfg, geoFit)` → unit true-north vector in the plan frame — `'auto'` (default) uses the landmark fit when `quality !== 'none'`, else `manualNorthDeg`, else plan +Y; `'manual'` always uses the degrees. **Convention**: `manualNorthDeg = B` (the `geo.northDeg` convention — bearing plan +Y faces) ⇒ north = `(−sin B, cos B)`, identical to the single-landmark `R(θ)·(0,1)` path so both sources agree by construction (`planBearingDeg(θ, nx, ny) = 0`). `compassScreenAngle(nx, ny, view, camAz)`: 2D = `atan2(nx, ny)` (CW from screen-up); 3D = `α + atan2(nx,ny) + π` normalized, where `α = atan2(camX−tgtX, camZ−tgtZ)` (derived from the renderer's plan→scene mirror; front preset α=π reduces to the 2D formula). `northMarkerPos(fw, fd, nx, ny, margin=900)` = ray-from-floor-centre rect exit pushed outside the slab. **Widget** `<diorama-compass>` (`src/ui/compass.ts`, light DOM, mounted once in app.ts beside the weather chip, ALL UI modes): pseudo-3D rose on its own DPR-capped canvas (tilted dial, rotated cardinals, two-tone needle) — NO three.js (lazy-chunk rule); positioned via the shared pure `chipAnchorStyle` (default `'tr'`; chip default `'br'` — no collision); self-owned rAF redraws only when the angle moves >0.005 rad (idle frames free; `geoFit` cached per `configRev`); dim `manual`/`unset` caption; edit-mode click → `open-settings` `{tab:'display'}`. **North marker** (gated `showNorthMarker === true`, all modes; NO "N" letter — arrow only, two-tone for dusk contrast): 2D screen-fixed circled arrowhead late in `drawAll` — near-white halo stroke (`rgba(245,245,245,0.9)`) behind a saturated red `#e6291a` glyph; 3D `_compassGroup` + `updateNorthMarker(show, fw, fd, nx, ny, scale)` — TWO stacked flat MeshBasicMaterial chevron decals (documented `_mat()` exemption, outlineSkip; near-white 1.25× backing at y=10 under the red chevron at y=11, renderOrder 2/3; maps from the PASSED fw/fd, never `_w()` — the ghost-floor gotcha; no sprites, the `_disposeSpriteMaps` pairing kept harmlessly), under three-view `_keyCompass` (`configRev | show | nx/ny·1000 | markerScale`). `CompassConfig.markerScale?` (0.5–4, default 1 via pure `markerScaleOf`, envScale idiom) sizes the icon in BOTH views — 2D multiplies the screen-fixed metrics, 3D scales the decal footprints (`updateNorthMarker`'s trailing `scale = 1` param stays stale-chunk-safe); folded into `_keyCompass`. `Store.showFloorStats?` (absent = true, in `_loadFromHa`'s list) gates the bottom-right floor-stats readout in app.ts (name — sensors, walls, W × D; overlays both views); "Show floor info readout" checkbox in Settings ▸ Display. Settings ▸ Display "Compass" block (`_compassBlock`): show, source, manual degrees (dimmed under an active fit), live resolution line, anchor grid + custom x/y, north-icon checkbox + size input. Test page `compass-test.html` (`COMPASS PASS 54/54`; serve the harness over `python3 -m http.server` — Chrome CORS-blocks dynamic module imports on `file://`).

### Weather visuals W3: per-effect toggles + attribute-driven effects
- **Per-effect toggles**: `WeatherConfig.effects?: Partial<Record<WeatherEffectKey, boolean>>` — keys `precip|fog|lightning|wind|clouds|sunPosition|sunDisc|frost|puddles|precipForecast`, resolved by the pure `weatherEffectEnabled(cfg, key)` (weather.ts; defaults ON except `frost`/`precipForecast`). `effects3d` stays the master kill-switch and `layers.weatherFx` the layer gate for GROUP members; **`sunPosition` (orients the sun LIGHT) and `sunDisc` (the sky backdrop's warm sun-glow sprite) are lighting/sky behaviors, NOT group members** — each gated only on its own key + a live source. `sunDisc` zeroes the sprite's opacity TARGET so the existing τ≈2 s ease fades it out rather than popping; the renderer tests `eff.sunDisc !== false` so a stale three-view chunk still shows it; moon/stars/dome are unaffected (`skyBackdrop` remains their gate). three-view folds the resolved booleans into `WeatherFxState.effects`; a stale renderer chunk without `effects` treats all group members as on. Sidebar: indented per-effect checkboxes under "3D effects" (dimmed when master off; sunPosition/sunDisc stay live).
- **New WeatherNow fields** (all optional, null when the provider lacks them): `cloudCoverage`, `visibilityKm` (`toKm` normalizes mi/m), `uvIndex`, `windGustKmh`, `apparentC`, `humidity`, `rainSoon`. Entity source reads public converted attributes (`wind_bearing` may be a cardinal STRING — `parseWindBearing` handles both); Open-Meteo `current=` gained cloud_cover/relative_humidity_2m/apparent_temperature/wind_gusts_10m/visibility + `hourly=precipitation_probability,weather_code&forecast_hours=4` for `rainSoon`.
- **New visuals** (in `_weatherGroup` unless noted; zero per-frame allocation; shared `_cloudShadowTex`/`_puddleTex` disposed only in destroy): cloud-shadow decals drifting with wind scaled by `cloudCoverage` (<30% none) — the shared `_cloudShadowTex` is **pure-black rgb with a soft alpha ramp**, so NormalBlending reduces to an exact multiply by `(1−a)`: darkens any surface, can never lighten one. A dark-but-nonzero rgb is NOT a shadow — textures carry no colorSpace tag, so linear→sRGB output lifts e.g. rgb(20,24,32) to mid-grey ≈(76,84,92), which read as WHITE circles over dark ground (user-reported, fixed). Never tint the decal material; `_buildStormBank` shares the map, so its sprite `color` is multiplied against zero by design; fog density continuously from `visibilityToFogDensity(vis)` (condition `fog` is a floor; 2 s ease kept); **true sun position** — `sun.sun` azimuth (mapped through geo θ in three-view like wind) + elevation orient the preset sun light, eased τ≈2 s in `_animate`; gust bursts (gust > wind+15 → scheduled 1.5 s ~2× drift multiplier); frost icicles + rim at `apparentC ≤ −3` (build-time); **rain puddles** — deterministic seeded decals whose per-floor `_puddleFade` SURVIVES `_keyWeather` rebuilds, lingering ~10 min after rain stops; forecast storm-brewing (rainSoon + dry now → upwind horizon cloud bank + eased sky-tint darken). `_keyWeather` gained bucketed terms (cloud%/10, vis/2 km, gust/10, apparent/3°, sun-az/5°, elevation sign + 3° bucket, rainSoon, effects bitmask).
- **Forecast plumbing**: `HaApi.getWeatherForecasts(entityId, 'daily'|'hourly')` in BOTH clients — WS `call_service` `weather.get_forecasts` with `return_response: true`, normalized by the shared `normalizeForecasts` (null on any failure). Planner refreshes entity-source forecasts every 30 min + on reconfigure (`_refreshEntityForecasts` → `forecastCondition` from daily, `rainSoon` from hourly, re-applied over recomputes via `_applyForecastToNow`); the legacy `forecast` attribute read remains only as a pre-2024.4 fallback. **DC-C forecast cache**: `_refreshEntityForecasts` now ALSO retains the full normalized arrays in runtime `Planner.forecastDaily`/`forecastHourly` (`ForecastRecord[] | null`, not persisted; entity temps normalized to °C via the entity's `temperature_unit` so `tempText` stays imperial-correct), `emitConfig`-ing on any array refresh; the Open-Meteo poll fills the same two fields from `weather.ts`'s wider `fetchOpenMeteoForecast` (24 h hourly + 7 d daily, parsed by the pure `parseOpenMeteoForecast`); the sensors source leaves them null; both reset on a source switch. The chip's forecast strip reads them. Test pages: weather-test `WEATHER PASS 353/353`; weather-fx-test gained `?c=w3` (20/20) + `?c=alert` (7/7) + `?c=key` (53/53 — the weatherRebuildKey matrix).

### Sky backdrop, sun & moon props (phase 3)
The scene's flat `THREE.Color` background gains a living sky, all in a dedicated
**`_skyGroup`** (added to `scene.add` + `destroy()`, but **NOT** to
`clearTransientGroups` — the sky isn't floor-relative, so it's built ONCE lazily
via `_ensureSky()` and left alone across floor switches). Config: `Scene3D.skyBackdrop`
(Display ▸ "Sky backdrop" checkbox; **default ON when a weather source is configured**,
resolved in three-view's `_weatherFxState` as `sc3?.skyBackdrop ?? (w != null)` and
passed as `WeatherFxState.skyBackdrop` — a concrete boolean) gates the whole group;
`WeatherConfig.moonEntity` (Weather tab bind row, `sensor.*` from HA's core `moon`
integration) drives the moon phase.
- **Gradient dome**: an inverted `SphereGeometry(30000)` (`BackSide`) with a custom
  two-uniform (`uTop`/`uBottom`) vertex-lerp `ShaderMaterial` — a **documented `_mat()`
  exemption** alongside the weather Points/Sprite materials (a toon-shaded sky is
  nonsense). `depthWrite:false` + `renderOrder -10` so it paints behind everything (grid
  + opaque geometry draw over it; the flat `scene.background` survives as a fallback).
  Colors come from `_skyColorsFor(preset, condition, cloudCoverage)` (`SKY_PRESET` day/dusk/
  night base + `_overcastAmt` grey-out + `WEATHER_WET_SKY` darken); `_refreshSkyTargets`
  sets targets, eased per-frame (τ = 2 s, exact `1 − e^(−dt/τ)` since the (2026-09-26 review batch) — as are the fog, storm-darken, alert-pulse, auto-follow, pivot-return and Sims-snap eases; the old `min(1, dt·k)` form was frame-rate dependent) in `_advanceWeather`. The flat-background storm darken multiplies `_stormBaseBg`, which `applyScenePreset` now REFRESHES on every preset change (it used to hold the first preset's colour). `uStormDir`/`uStormAmt`
  darken the **upwind horizon band** when a storm brews (`uStormAmt = _stormDarkAmt`,
  the same rainSoon signal that drives `_buildStormBank`; `uStormDir` = upwind).
- **Sun disc**: a warm radial-glow `THREE.Sprite` positioned via `_sunTargetFromSky(az,
  elev, R=26000)` (same `sun.sun` az/elev source as the W3 sun-light `sunPosition`
  effect, larger radius). Visible only when `elevation > 0` AND preset ≠ night AND
  `skyBackdrop`; opacity ramps in over the first ~6° above the horizon, dims under
  overcast. Eased opacity + position (snaps into place while invisible to avoid a
  swoop-in). **CAMERA-RELATIVE since 2026-08-07 (user-reported, the solar-panel
  "aim" saga's root cause)**: the sprite position = `camera.position + eased
  OFFSET` (`_sunOffsetCur`; decorative moon likewise via `_moonOffsetCur`) — the
  old scene-origin anchor at R = 26000 put the disc INSIDE a large property
  (their yard is 52 m deep), so from a north-yard solar panel the disc's
  apparent direction read up to ~55° off the sun's true azimuth and the
  correctly-aimed panel "looked wrong" against it. Every other sky object
  (dome/starfield/catalog group/real-mode moon) was already camera-recentered;
  these two were the last origin-anchored ones. `_skySunTarget`/`_skyMoonTarget`
  keep their exact direction semantics (weather-fx `?c=sky` 70/70 — incl. the
  parallax pin: sprite-minus-camera direction ≡ sun az/elev from a far-yard
  viewpoint, dot > 0.999). **Look (user-reported "purposeless white ball", fixed)**: `_sunGlowTexture`
  is a small hot core + a long soft WARM tail (warm `r>g>b` at every gradient stop),
  sprite 5000 mm (mostly halo), **AdditiveBlending** — a sun ADDS light to its sky;
  NormalBlending pasted a hard-edged white ball over the dome. Tint stays warm at every
  elevation (`0xffeec4` high end) and peak opacity eases back ~28 % as the sun climbs
  (midday = glare, not a bright ball).
- **Moon disc**: a `THREE.Sprite` whose per-phase `CanvasTexture` (cached in `_moonTexCache`)
  is drawn from `moonPhaseFraction(state)` (pure, in `weather.ts`; state → signed
  illuminated fraction, magnitude 0=new..1=full, sign +waxing/−waning). Drawn as a lit
  disc + a dark unlit-semicircle + terminator half-ellipse (correct for all 8 phases,
  both limbs). Positioned **opposite the sun azimuth** (`az+180`, an honest approximation
  — HA exposes no real moon position) at a fixed pleasant elevation arc; visible only at
  the `night` preset. Unbound `moonEntity` → default full moon. **`WeatherConfig.moonStation?` (2026-08-01, user-requested "space station" checkbox — Settings ▸ Weather, "phases still apply" hint)**: true → `_paintStationDisc` paints a Death-Star-style battle station (grey hull + limb annulus toon shading, upper-right superlaser dish w/ rim + focus dot, equatorial trench band, deterministic panel lines — all clipped to the disc, no gradients, no Math.random) IN PLACE of the flat lit-disc fill, with the SAME unlit-semicircle + terminator overlay composing on top so it waxes/wanes like the moon; `_moonTexCache` keys `<phase>|station` (one map, wholesale destroy()-only lifecycle; a latent bug fixed here — `moonPhaseFraction` was fed the suffixed cache KEY, which would have defaulted unknown→full); BOTH moon paths covered by construction (one `_moonSprite`; decorative arc vs real `moonAltAz` differ only in position, test-pinned); the station flag rides `WeatherFxState.moonStation` → the skyBucket term; whole-object weather passthrough — no field-list change.
- **Starfield**: one `THREE.Points` (~140–220 dots, DPR-capped, built once on the dome),
  opacity ramped by `(1 − dayness)`. **Daylight star gate (load-bearing, user-reported
  "constellations in daytime", fixed)**: dayness is `max(preset dayness, sun-up amount)` —
  the preset ramp alone (day=1/dusk=0.4/night=0) FAILED because `resolveScenePreset`
  downgrades an overcast DAY to the `dusk` preset, pinning the ramp at 0.6 and painting a
  full constellation sky over a bright grey daytime dome. A live `sunElevationDeg` folds
  in (starless at/above the horizon, ramping through civil twilight 0°→−6°; no elevation
  data → the preset ramp stands, keeping fixtures/no-weather setups unchanged). Below
  `STAR_RAMP_MIN` (0.02) the whole starfield/catalog group flips `visible = false` (the
  exponential ease asymptotes, never reaching 0), and the FIRST dayness target SNAPS so a
  panel opened in daylight never fades a full star sky out over ~8 s. Lines + planet
  sprites ride the same ramp as the stars. **Horizon-ring
  fix**: the old build sampled `y = max(0.06, rnd·2−1)` — the whole lower hemisphere CLAMPED
  onto one latitude (alt≈3.4°) = a dense ring. Now `capSampleAltAz` (area-uniform on the
  ≥8° cap, `asin(mix(sin8°,1,rnd))`) + a per-vertex brightness fade below 15°. Its LCG is an
  exact 32-bit `Math.imul` step (2026-09-26 review batch) (the double multiply overflowed 2^53, so the kept low bits
  were rounding noise) — the decorative star LAYOUT changed once as a result.
- **Real night sky (astronomically correct — constellations + planets + moon)**: pure
  `src/sky-astro.ts` (three-free, geo.ts idiom — every fn takes an explicit epoch ms, never
  reads the clock) + data-only `src/sky-catalog.ts` (145 J2000 bright stars ≤ mag 3.71, 92
  constellation line segments, 19 figures — Orion/Dippers/Cassiopeia/Cygnus/Lyra/Aquila/
  Taurus/Gemini/Leo/Scorpius/Sagittarius/Canis Major/Auriga/Boötes/Pegasus/Andromeda/Crux/
  Centaurus). `julianDay`/`gmstRad`/`raDecToAltAz` (az CW from N) + Schlyter low-precision
  ephemerides (Sun, 5 naked-eye planets w/ Jupiter–Saturn mutual perturbations, Moon full
  perturbation set); `skySnapshot(ms, lat, lon)`. **Observer** resolved three-view-side:
  `geoFit().originLat/Lon` (calibrated) → `weather.lat/lon` → null; passed as optional
  `WeatherFxState.observer` (+`skyRotRad` = geo θ; stale-chunk-safe → decorative). With an
  observer, night swaps the decorative starfield for the catalog sky — one Points (mag
  buckets), one LineSegments (faint slate, `LineBasicMaterial` flat exemption), 5 tinted
  planet sprites, and the moon at its REAL `moonAltAz` (was `sunAz+180`; phase still from HA
  `moonPhase`). Recompute is a 60 s slow tick (`_recomputeRealSky` rewrites buffers in place — and, since the (2026-09-26 review batch), also re-derives the real moon's visibility from `_moonRealAlt` (previously set only on a weather rebuild, so on a quiet night the moon could sit visible below the horizon or never rise);
  `new Date()` read only there; `setSkyEpochOverride` test hook), catalog subgroup
  camera-recentered, same night/`skyBackdrop` gating + `(1−dayness)` fade, zero per-frame
  alloc, shared textures disposed only in `destroy()`. No new config. Test pages
  `sky-astro-test.html` (`SKYASTRO PASS 36/36` — JD/GMST goldens, Polaris alt≈lat, Mercury
  RA/Dec to 4 dp, eclipse-node geometry, solstice sun dec, cap-sampling histogram) +
  `sky-real-test.html` (`SKYREAL PASS 32/32`).
- **Shared textures** (`_sunGlowTex`, `_starTex`, `_moonTexCache`) are built once and
  disposed only in `destroy()` (like `_blobTex`/`_gradientMapTex`). Per-frame motion is
  all in `_advanceWeather` (ABOVE the `_weatherGroup.visible` early-return — the sky is
  lighting-adjacent, independent of the weatherFx layer), zero allocation.
- **`_keyWeather`** gained `effPreset:moonPhase:skyBackdrop:observer(4dp lat/lon + θ):moonStation` (`skyBucket`) so the sky
  rebuilds on a preset flip / phase change / toggle / station toggle. Test pages: `weather-fx-test.html?c=sky`
  (69/69 — sun position recomputed, moon phase pixel-sampled, dome colors differ day/night/
  overcast, easing verified, upwind storm darkening); `weather-test.html` moon-phase matrix.

### Playful background text (skywriting / banner plane / grass / TRAIN — multi-entry; the news CHOPPER is now an AIRCRAFT option, not a mode)
`Store.bgTexts?: BgTextEntry[]` (cap 6) — `{id, mode: 'sky'|'banner'|'grass'|'train'|'chopper',
text?, entityId?, format?, maxCars?}` — decorative messages written INTO the 3D world.
Store-level, in `_loadFromHa`'s explicit list. **`_migrateBgTexts` is a WHOLE-ENTRY passthrough (2026-08-01 fix, user-reported "ground writing resets to auto rotate/fit on reload")**: it used to rebuild each row from a hard-coded field whitelist, silently dropping every field added after it was written (10 confirmed: aircraft/scale/grassAreaId/faceCamera/rotationDeg + the 5 colors) — now `{...e}` shallow-copy with only `id`+`mode` validated; NEVER re-introduce a field list there (regression-pinned, 13 assertions negative-controlled). **Per-entry vehicle/banner COLORS (2026-08-01, user-requested)**: `colorMain`/`colorDetail`/`bannerBg`/`bannerText`/`bannerFrame` (optional hex; absent = byte-identical shipped colors, golden-pinned; renderer-side `bgHex` validation — garbage falls back, never NaN) on modes banner/train/chopper ONLY (`bgTextsResolved` emits them just for those; sky glow + grass surface-ink untouched, their key terms byte-identical): main = fuselage+fin / cabin / engine+car bodies; detail = wing+tail / NEWS stripes+boom+fin (fin gated so absent-detail is identical) / trim+last car; bannerBg/Text = cloth + lettering (train: flank plate panel + lettering); bannerFrame = the EXISTING trim stripes in both painters (no new stroke). Archetype tow planes: `_buildAircraftModel` gained a trailing optional `tint {body?, accent?}` — the livery expressions factored through `mkBody`/`mkAccent`, no-tint literally the old expressions (FLIGHTSRENDER pins the live fleet); shared `dark`/`glass` never tinted; heli has no accent slot. Five color rows w/ ✕ clear in Settings ▸ Display bg-text (banner/train/chopper rows only). `_keyBgText` gained the five per-entry terms (still NO configRev); `_bgTextPhase` resume across a recolor rebuild pinned to 1e-6. **Legacy `Store.bgText` (single) migrates once**
in `_normalizeStore` (`_migrateBgTexts`, idempotent; the old field is read for migration only,
never written). `Planner.bgTextsResolved()` resolves per entry (bound entity's
`formatEntityValue` state wins over static `text`, capped **PER MODE — grass 160, all other
modes 40** chars, empty/off skipped; grass entries also resolve `grassAreaId` →
`_grassAreaRect` = the CURRENT floor's GroundArea bbox inset 10 %, failing soft on a stale id);
every entry's bound id is **config-path** in `_isSlowEntity`. Renderer `updateBgTexts(entries,
storm, windRad, windKmh)` builds per-entry rigs keyed by id (legacy `updateBgText` wrapper kept
for stale-chunk/test pairing); multi-instance stagger: sky sprites offset x/y/z per index,
aircraft vary radius/altitude/phase, grass takes successive margin strips (exclusion-list
extension of `_bgGrassPlacement`). Storm hides sky/banner/CHOPPER; grass + TRAIN stay. **Ground
writing is MULTI-LINE** (user-facing label "Ground writing"; mode key stays `'grass'`) — the
shared `_fitLawnText` word-wrap/largest-font fit (40 px floor + ellipsis) feeds TWO painters:
`_makeGrassTextTexture` (TRANSPARENT since 2026-07-31 — the shared `_paintGroundText` letters-only painter; ink from `_bgGroundKindAt` = containing area kind → yardFill → grass, threaded via `updateBgTexts`'s optional trailing `ground` arg, stale-chunk → grass)
and `_makeGroundTextTexture` (area-bound path, 640² square, TRANSPARENT background). **An
area-bound entry (`grassAreaId`) is truly constrained to the area's POLYGON** (user-reported —
was a bbox rect painted grass-green over any material): `bgTextsResolved()` carries
`points`/`kind`/`elevationMm` on `grassArea` (rect cx/cy/w/h kept — stale-chunk BOTH ways:
renderer without points-support ignores them; a row without `points` takes the legacy rect
path, which the pre-existing tests still pin) → `_buildBgGroundPoly` builds a ShapeGeometry
in LOCAL coords about the bbox centre (`sx = cx − px, sy = cy − py` — round-trips to
`_w(px,py,y)` exactly, index-matched against the real `updateGroundAreas` patch verts), the
area's own patch material shows THROUGH the transparent canvas, and text ink comes from the
pure `groundTextInk(kind)`/`GROUND_TEXT_INK` (geometry.ts — grass keeps the shipped mowed
pair; concrete/blacktop etched greys, sand/mulch browns, water blues). **Camera-facing on the
polygon path rotates the TEXTURE, not the mesh** (the polygon must stay on the area): UVs map
a SQUARE window of side S = the polygon's FULL bbox diagonal (isotropic — no shear, uv stays
[0,1] at any rotation; the 10 %-inset rect's diagonal would NOT contain all verts) centred on
(cx,cy), `u = 0.5 + sx/S, v = 0.5 + sy/S`; `tex.center=(0.5,0.5)` and `_applyGrassYaw` eases
`tex.rotation = ψ` (SAME value as the mesh-yaw path — derived via setUvTransform's inverse
sampling; no flip/offset), `mesh.rotation.y` pinned 0, `grassTexRot` flags the rig. `scale` on
an area-bound entry multiplies the PAINTED text (mesh scale stays 1 — clipping at polygon
edges is deliberate); auto placement keeps the mesh-scale spill. Else the auto margin strip. Skywriting is weight-400 with ~0.12 em
per-char letter spacing (not bold — pinned typography) and `frustumCulled = false` (a
one-depth sprite otherwise pops in/out at the far plane). **Camera far = 150000** (was 60000
— at maxDistance 45000 the banner orbit/train loop far arcs clipped while the camera-centered
sky dome still painted, reading as "vanishing behind the sky"). Chopper banner hangs from its
LEADING TOP CORNER (the banner group origin — sway pivots there, wire belly→corner is rigid).
Train vehicles are ×1.8 scale (spacing 1480, wheelR 162).
**Tow-aircraft model** (`BgTextEntry.aircraft`, banner mode only): one of the eight FLIGHT
archetypes (`src/aircraft-types.ts`, via the SAME `_buildAircraftModel` the ADS-B rigs use —
civil paint, no beacons/livery) **OR one of the 19 `BG_CRAFTS` banner craft (2026-08-01,
user-requested; `_buildBannerCraft(craft, col, dim = false)` in three-renderer — geometry now
ALSO consumed by the live-ADS-B military skins (V3; banner call sites pass 2 args =
byte-identical), otherwise separate from the
archetype path, TYPE_ARCHETYPE untouched)**: 7 military/NASA (`f16 a10 f22 b2 b52 apache
shuttle`) + 11 fiction homages (`airwolf batwing trimaxion einstein_rocket enterprise
enterprise_c xwing falcon slave1 naboo serenity`) + **`news_chopper`** (the retired
`mode:'chopper'` build VERBATIM). Each carries `len` (feeds the standoff `len/2 + 500 +
halfBannerLen`) + `idY`; signature paint per craft, tintable via `colorMain`/`colorDetail`
(mkBody/mkAccent); all `_mat({fog:false})`, no Math.random, no blob shadows, outline shells via
a fog-free clone of `_outlineMaterial` (news_chopper keeps its shipped shell-free look);
spacecraft carry STATIC emissive glow (no new per-frame system); rotorcraft ride
`BgRig.props[]`/`rotorY`. Absent/unknown → the classic toy plane, byte-identical. **The chopper
FLIGHT PROFILE keys off `BG_CRAFTS[craft].chopper`, never mode**: `news_chopper` → dir −1, alt
7500 AGL, radius ×0.6, bob 150, corner-hung banner + rigid tow wire (the "Chopper tow point"
contract byte-preserved; `BgRig.newsChopper` flag, `BgRig.mode` always `'banner'` for tow
craft); apache/airwolf/`heli` fly the ordinary orbit. **`mode:'chopper'` is DEPRECATED**:
`_migrateBgTexts` maps it → `{...e, mode:'banner', aircraft: e.aircraft ?? 'news_chopper'}`
(idempotent, whole-entry passthrough preserved, existing `aircraft` wins); the type keeps the
member for stale stores; the renderer tolerates a raw chopper row (builds news_chopper,
ignoring its `aircraft` — a pre-roster value could only be an archetype). Settings: the Mode
dropdown is 4 modes; the Aircraft dropdown has 4 hard-coded optgroups (Toy plane & airliners 9
· Military & NASA 7 · Fiction 11 · News 1 = 28) **plus registry-driven optgroups appended after
(vehicle-pack aircraft/space members, loaded+active + 'banner' surface — see "Vehicle model
packs" batch V2)**; color swatch defaults are craft-aware (vehicle crafts from def body/accent).
**Per-entry model size** (`BgTextEntry.scale`, 0.5–5 default 1, pure `bgModelScale`): a
group-level BUILD-time multiplier on the whole rig — plane/chopper asm, sky sprite, grass decal
(deliberately spills past the fitted rect at >1), and the train's ×1.8 base WITH spacing/wheelR
scaled alongside. Flight paths/orbit radius/altitude/train loop untouched (the world grew ~190×
across the frustum work; the toys never shrank). Per-frame advances write position/rotation/
opacity only, never scale. `aircraft` + `scale` fold into `_keyBgText`'s entry hash + pass
through `bgTextsResolved`. UI: "Aircraft" dropdown (banner rows) + "Model size ×" (every row) in
Settings ▸ Display. **`Layers2D.bgText`** (absent = ON, label "Background text", in the shared `LAYER_DEFS` + `bgText: false` in `SIMPLE_LAYERS`): three-view folds the flag into `_keyBgText` and passes an EMPTY entries list when off — rigs dispose through the normal rebuild path, `_bgTextPhase` survives so re-enabling resumes mid-course. Tests: `bgtext-multi-test.html` (`BGTEXTMULTI PASS 560/560`).
- **`train`**: a toy toon train (engine + N cars, darker last car) circling a rounded-rect loop
  ~1800 mm OUTSIDE the floor rect (ellipse fallback for tiny floors), arc-length walked at
  ~1.1 m/s — each car independently posed on the loop so the train bends around corners; wheels
  spin ∝ speed. `N = clamp(ceil(len/6), 1, maxCars ?? 8)`, `maxCars` clamped 2..12 (sidebar
  input on train rows). **Both-sides readability**: each car carries FrontSide text planes on
  local ±X flanks (±90° Y-rotations — glyphs never mirrored); the −X (train-left) flank gets
  chunks engine→tail (`chunk[i]`), the +X flank gets `chunk[N−1−i]`, so BOTH viewers read
  left-to-right. Planes tagged `userData.textPlane` (+ test hooks `userData.flank/chunk`).
  No smoke puffs v1 (chimney geometry present; add a 3-sprite recycler later if wanted).
- **`chopper`**: toy news helicopter (cabin bubble + tail boom + skids + NEWS stripes) — main
  rotor spun fast about Y + tail rotor about X per frame; tows the double-sided banner
  BELOW-and-behind on a tow-line cylinder with trailing sway; orbits OPPOSITE the banner
  plane's direction, higher (~7500 mm), tighter (radius ·0.6), with ±150 mm hover bob.
**Operating REGION (2026-08-19, user-requested "a user definable circle or square that the
train can operate in … so the plane can be defined to operate in a specific visual space. Still
allow for the current method of anchoring off the center of the property")**: `BgTextEntry.region?:
BgTextRegion` (`{shape 'circle'|'rect', cx, cy, r?, w?, h?, rotationDeg?}`, WORLD/plan mm; modes
train/banner/chopper only) lifts both vehicles off the floor rect — a track in the backyard, past
the property line, or far off in the distance. **ABSENT = byte-identical to the property-anchored
build**, and that is proven the honest way: the golden fixture
`test-pages/fixtures/bgtext-preregion-golden.json` was captured from the REAL renderer at HEAD via
`git stash` (loop world+scene+cum+total, consist spacing/wheelR/baseY/per-vehicle poses, 3 banner
rigs' radius/alt/dir/angle/bob/position, camera triple, across 3 floor rects incl. the <3 m ellipse
fallback), compared by `JSON.stringify`, negative-controlled at 1e-9 loop and 1e-7 radius drift.
Pure layer in geometry.ts: `resolveBgRegion` (THE only validation — garbage/NaN → `null` = default;
clamps size 2 m–2 km, centre ±5 km), `bgRegionInscribedR`, `bgRegionReachMm`, `sanitizeBgScenery`,
and **`bgTextExtraKey(e)` — the ONE extension point for `_keyBgText`** (three-view calls it; that
key deliberately carries NO configRev, so a new build input not in the hash never rebuilds).
Sanitization lives in `Planner.bgTextsResolved()`, NOT the UI — there is no `setBgTexts`; modals
mutate `store.bgTexts` directly, so the resolver is the choke point every renderer read, import and
undo passes through. Orbit radius normalizes by `BG_ORBIT_FACTOR_MAX` so the 0.85/1.0/1.15 spread
survives as a RATIO with the widest ring landing ON the boundary (face-value factors would push
1.15 outside a rect region). **Altitude deliberately does NOT follow the region** — it stays AGL off
`_yardGroundY()`; a region is a plan footprint and there is no terrain past the property, so the
surroundings grade is the only honest datum. **FRUSTUM (real bug found here)**: bg-text recorded no
reach, so at stock `far` 150000 (measured FROM THE CAMERA) a ~400 m region's track fell outside the
frustum and the train silently VANISHED. `_recordFrustumReq` gained a third source `'bgtext'`,
recorded ONLY when it exceeds stock via a DERIVED condition (`CAM_MAXDIST_DEFAULT + 1.25·reach +
30000 > CAM_FAR_DEFAULT`, never a tuned number) so a back-garden region leaves the load-bearing
stock triple restored strict `===`; widens far/near only, NEVER `controls.maxDistance` (the flights
asymmetry — a decorative prop must not change zoom feel).
**Train SCENERY** (`BgTextEntry.scenery?: BgTrainScenery` = `{crossings?, signals?, tunnels?,
trees?, station?}`, train only, caps 4/6/2/24, all-zero → null): crossings (road slab + masts +
boom pivots + 4 antiphase lamps), signal masts (red-in-block/green-clear), segmented tunnels with
stone portals (the consist genuinely disappears inside), station (platform/canopy/crates/buffer),
lineside trees. Placed by ARC LENGTH on the loop so they follow a region change for free;
deterministic (mulberry32 over `_hashStr(entryId)` — no `Math.random` in a builder that reruns
under a dirty key); gate blends use the `grassYaw` idiom (`undefined` = snap) seeded in
`_seedBgPhase` so a rebuild lands in the pose the RESUMED lap demands. `_buildTrainScenery`'s
`place(s, lat)` (yaw to tangent, +X = outward from the loop centroid) is the general trackside-prop
primitive. 2D `drawBgTextRegions` (canvas-render) draws a dashed footprint + centre tick, EDIT MODE
ONLY, riding the `bgText` layer.
**ROAD CARS (2026-08-19, user-requested "cars operating on the road carrying messages and entity
displays … Road areas can be drawn using the same method as other ground areas. Cars can do u turns
and multiple can operate on the same area")**: mode `'road'` + `roadAreaId?` / `roadVehicle?` /
`roadCars?` (1–6, default 2). **NO new drawing tool — a road IS a path-backed `GroundArea`**
(`path.centerline` + width, the existing `path` tool); `roadAreaId` follows the `grassAreaId`
precedent so a stale/off-floor id FAILS SOFT. **`'road'` had to join `_migrateBgTexts`'s MODE
FILTER** — without it every road row was silently dropped on load (mutation-pinned; the migration
is still a whole-entry `{...e}` passthrough, never a field whitelist). Cars drive the CENTERLINE,
not the buffered polygon, with lanes from the SAME `bufferPolyline` mitred offset that drew the
ribbon (offsetting a sampled point by a segment normal would jump sideways at every vertex).
**The four legs — out lane → U-turn → back lane → U-turn — concatenate into ONE closed drive
cycle**, so a car is a single scalar `sigma` and position, heading AND speed are continuous by
construction (pinned: ≤5.02 mm jump per 5 mm of cycle, Δyaw ≤ dσ/lane). The U-turn is a real
half-circle of radius `lane` (= width/4) centred on the centreline end; its normal is DERIVED from
the lane endpoints, never a rotated tangent — `_w` mirrors X and flips handedness, so a hand-picked
rot90 sign is a coin flip. Spacing is a constant gap IN CYCLE SPACE, so it is exactly as stable
mid-turn as on the straight (two cars turning at the same end are two points on one arc —
test-pinned as genuinely co-occurring, not vacuously skipped); count is capped at
`floor(cycle / (carLen × 1.6))` so cars can never overlap. **Message chunking across cars was
REJECTED as wrong here**: road cars pass each other in OPPOSITE directions, so chunked text
scrambles on sight — each car carries the WHOLE message, which means there is no chunk order to
mirror and that half of the train technique is a no-op. The load-bearing half IS reused: two
FrontSide ±X planes, never one DoubleSide (whose far face shows mirrored glyphs). No roof sign — it
would carry the same ±X normals as the flanks, pure duplication at the same camera angle. Models
come from the vehicle registry via a renderer-local 4-line `roadVehicleDef` ('ground'-surface
filter, the `bannerVehicleDef` shape); `_buildVehicleCraft` gained a TRAILING `ground = false` flag
flipping exactly three things (material fog, outline-clone fog, `spin:'wheel'` collection) — every
banner call site byte-identical. **Shipped packs don't tag their wheels** (`spin:'wheel'` was
declared but animated by nothing), so a pack car's wheels are STATIC and only the hand-authored toy
car's roll — deliberate: animate what the model declares, never geometry guessed by heuristic.
Grade is sampled PER FRAME PER CAR via `_itemGroundY` (scene→plan inlined; `_w` allocates) —
NOT baked at build, because terrace edits don't bump `_keyBgText` (no configRev) so a baked height
would go stale. Road reach rides the SAME derived gate + single `_recordFrustumReq('bgtext', …)`
the region uses. 2D `drawBgTextRegions` gained a road branch — dashes the CENTRELINE and ticks both
U-turn ends. NB `updateBgTexts` deliberately TRUSTS `roadPath` to be planner-sanitized, exactly as
it already trusts `region` (consistency with that documented posture over an asymmetric guard).
Settings ▸ Display "Background text" is a 6-entry list editor (mode/static/entity/maxCars/
delete + "+ Add"). Test pages: `bgtext-test.html` (29/29, legacy wrapper) +
`bgtext-multi-test.html` (`BGTEXTMULTI PASS 560/560`).

- **Renderer** `_bgTextGroup` (added to `scene.add`/`clearTransientGroups`/`destroy` — cheap +
  floor-tied, UNLIKE `_skyGroup` which is not) + `updateBgText(text, mode, storm, windRad,
  windKmh)`: rebuilt only under three-view's **`_keyBgText`** (`configRev|floorId|mode|text|
  storm`). Per-frame motion is `_advanceBgText(dt, nowS)` from `_animate` (alongside
  `_advanceWeather`) — **zero allocation after build** (transform + opacity only). The per-text
  `CanvasTexture` (`_makeBgTextTexture`, DETERMINISTIC — sky wobble is hash-based, no
  `Math.random`) is freed on rebuild via the `_disposeSpriteMaps` + `_clearGroup` pairing (sky
  sprite via the `isSprite` branch; banner/grass meshes tagged `userData.textPlane`).
- **`sky`** (skywriting): one additive-blended `THREE.Sprite` billboard high in the sky
  (`opacity 0.9`, `AdditiveBlending`, glow baked as canvas `shadowBlur` — a flat-material
  exemption from `_mat`, consistent with `NoToneMapping`); `_advanceBgText` drifts it
  horizontally with the wind (bounded oscillation) + a slow opacity twinkle. The drift
  PHASE is an accumulated distance (`BgRig.skyDrift`, persisted in `_bgTextPhase`) (2026-09-26 review batch) —
  it was `sin(clock·speed)`, so any wind-speed change jumped the sprite; wind reaches the
  rig through the per-tick `setBgWind(rad, kmh)` setter, not a rebuild.
- **`banner`**: a toy `_mat()` toon tow-plane (fuselage + wing + tail + spinning prop) towing a
  wide double-sided text `PlaneGeometry` banner (normal = local +X so it's broadside-readable);
  `_advanceBgText` flies it on a slow horizontal orbit (`radius ≈ floor-diag·0.75`, alt ~6000 mm,
  ω 0.12 rad/s) yawing the assembly so its nose (local −Z) tracks the tangent, + prop spin.
- **`grass`**: a flat text decal on the ground at **y≈6** (between ground patches y=4 + blob
  shadows y=8) that **FACES THE CAMERA by default, with a per-entry static-rotation opt-out**
  (`BgTextEntry.faceCamera?` absent/true = follow; `false` + `rotationDeg?` = fixed — repo-wide
  screen-CW 0=+Y convention, ψ = π − deg·π/180 via the pure `bgGroundFixedYaw`; unclamped like
  `Light.rotation`; the static want feeds the SAME ease/shortest-arc machinery, and
  `_seedGrassYaw` applies it at build so a settings-edit rebuild SNAPS; a follow row emits
  neither field so its `_keyBgText` hash is byte-identical to pre-feature; `rotateFloorContent`
  deliberately skips bgTexts — store-level, not per-floor; modals: "Follow camera" checkbox +
  conditional "Rotation (°)"): the mesh keeps its own
  position with `rotation.order='YXZ'` (= `Ry(yaw)·Rx(−π/2)` — mathematically a yaw group at the
  rect centre with one fewer node; a real parent group would have broken terrain-test/bgtext-test
  reads of `_bgTextGroup.children[0]`), and per-frame `_advanceBgGrass` eases
  `yaw = atan2(camX−cx, camZ−cz)` (shortest arc, τ≈0.6 s, snap <0.5°) so text-top points AWAY
  from the viewer (page-on-the-floor; `cross(textRight, textUp) = +Y` ⇒ never mirrored at any
  yaw — world-space-asserted at 4 azimuths). Eased state = `BgRig.grassYaw`; `undefined` = first
  advance SNAPS, so a `_keyBgText` rebuild re-acquires the camera pose instantly. MESH yaw is
  the AUTO-placement path only — an area-bound POLYGON decal eases `tex.rotation` instead
  (`grassTexRot`, same ψ/easing — see the ground-writing paragraph above); both pivot about
  their rect/bbox centre. `_bgGrassPlacement` picks the WIDEST of the four margin strips around the
  wall-loop bbox and fits an aspect-locked rect inside it — the center is always OUTSIDE the
  footprint bbox (hence outside every wall loop) and inside the floor rect (`_bgGrassInfo`
  exposes it for the test). Letters-only transparent canvas (2026-07-31 — NO base rect ever; the surface beneath IS the backdrop; per-kind two-tone relief ink, blacktop chalk-INVERTED `#d3d8dd`/`#0e1113` — near-black-on-near-black failed without the box; grass-mode entries fold the pure `bgGroundInkKey(floor)` (geometry.ts — yardFill + per-area kind@100mm-bbox) into the `_keyBgText` entry hash so yard-paint edits re-ink WITHOUT configRev).
- **Weather interplay**: sky + banner HIDE during `pouring`/`lightning`/`lightning-rainy` (they
  read wrong in a downpour — three-view passes `storm`); grass (a ground decal) always shows.
- **UI**: Settings ▸ Display "Background text" block — mode select, static message input (capped
  40, disabled when an entity is bound), entity bind 🔗 / clear ✕, live-resolved hint. Renders in
  **all UI modes** (a display prop; no Layers2D entry — `mode` is the gate). Test:
  `test-pages/bgtext-test.html` (`BGTEXT PASS 30/30`; needs `value-rules.mod.js` via
  `esbuild --bundle` like rooms-test's geometry.mod.js).

### 3D weather effects (World Outside, Feature W — phase W2)
Outdoor effects driven by `Planner.weatherNow` (W1). three-view's `_weatherFxState(layers)` shapes a `WeatherFxState` (`condition`, `intensity01`, `windKmh`, `windBearingPlanRad`, `isDay`) — effects are live only when `layers.weatherFx !== false` **and** `weather.effects3d !== false` **and** a live `weatherNow` exists (else a no-effect `sunny` state clears everything). `conditionIntensity(condition)` in `weather.ts` (pure, testable) maps condition → 0..1 (pouring/hail 1.0, lightning-rainy 0.8, windy 0.65, lightning 0.6, rainy/snowy/snowy-rainy 0.55, fog 0.5, clear/cloudy/exceptional 0, unknown 0.4). Wind bearing (meteorological FROM-degrees) → plan frame: three-view maps `bearing+180` (blow-toward) through the geo transform θ (`geoFit().transform.thetaRad` when `quality !== 'none'`, else 0 = plan-north-relative).

- **Renderer** `_weatherGroup` + `updateWeather(fx)`: rebuilt only under three-view's `_keyWeather` — **NO configRev term (2026-08-01, user-reported "weather overlays redraw at entity changes"; the _keyBgText precedent)**: the composition is the pure exported `weatherRebuildKey(fx, floor, effPreset)` in `weather.ts` (three-view just calls it; testable without a component) = `floorId|w×d|condition|intensity·4|isDay|windBucket|w3Bucket|alertSeverity` — floor DIMS (spawn box/fog planes/storm-bank/puddle scatter derive from the bbox), `isDay` (lightning flash energy) and a 3° sun-elevation bucket (star ramp/sun-disc, sign kept for the horizon gate) were the terms configRev had been papering over; `weatherWindBucket(fx)` is SHARED with `_keyFlagpoles` so the two can't disagree; ground level/wall loops verified NOT consumed (puddles are floor-bbox+id-seeded, the group is never repositioned). Legit rebuilds still re-seed particles (accepted). Per-frame motion is `_advanceWeather(dt, nowS)` called every frame from `_animate` — **zero allocation after build**: it mutates each cloud's `position` buffer in place (`needsUpdate = true`), never reallocates.
- **Precipitation** — ONE `THREE.Points` cloud per precip type (`_buildPrecipCloud`): count `600 + intensity·1900` (dust `40 + intensity·80`), **DPR-capped ×0.6 on hi-density displays** (retina/iPad, `min(devicePixelRatio,2) >= 2`); spawn box = floor bbox inflated 6 m, vertical **recycle band 0..4000 mm** (fall subtracts, `< 0` adds 4000); horizontal wind drift + snow/dust sinusoidal wobble, wrapped in the spawn box so drift never walks the cloud off-screen. Rain = streak texture (fast), snow = soft round flake (slow + wobble), hail = small hard dot (fast), `snowy-rainy` = one rain + one snow cloud at half counts each, `windy`/`windy-variant` = drifting dust (no fall).
- **Fog** — scene-level `FogExp2` (target density `0.00018`) **eased in/out over ~2 s** in `_advanceWeather` (τ ≈ 2 s; nulled below `1e-5` when leaving — never a pop) + two large translucent ground planes (via `_mat`) scrolling in opposite directions outside the walls — each carries a TILE child one span to −X sharing geo + material, wrapped into `[0, span)`, so the pair always covers the plan (a lone one-span plane left the floor bare for half of every drift cycle (2026-09-26 review batch)). **Zoom-compensated**: the EASED density (`_fogEased`, the authored-strength source of truth; teardown gates on it, never on the applied value) is multiplied per frame by `clamp(REF_DIST / camDist, 0.15, 1)` — `REF_DIST = max(max(fw,fd)·1.35, 8000)` (the applyViewPreset framing distance) — so exponential distance fog doesn't grey-wash the whole plan at kiosk zoom; fully zoomed out keeps a faint 0.15 hint, zooming in never exceeds authored strength (weather-fx `?c=fog` 12/12).
- **Lightning** (`lightning`/`lightning-rainy`) — a dedicated flash `DirectionalLight` (intensity 0 at rest, `_buildFlash`), pulsed every 8–25 s with a **double-flash decay envelope** (pure function of age-since-strike; only the gap uses `Math.random()`, the fireplace-flicker idiom). Peak ~6.5 at night / ~2.2 by day. NO audio (permanent decision).
- **Lighting modulation** (`weather.affectLighting !== false`): `resolveScenePreset(sc, states, weather?)` — the **single** mechanism is a day→dusk preset DOWNGRADE for overcast/precip/fog/lightning conditions (`WEATHER_DIM_CONDITIONS`); night/dusk/partlycloudy/clear stay put. three-view's `_effectivePreset` passes the weather mod, so the dim already folds into `_keyFloor` — no new dirty key.
- **Materials**: `PointsMaterial` / `SpriteMaterial` are the documented **exemption** from the `_mat` toon factory (billboarded point sprites, not lit surfaces — flat color + a tiny `CanvasTexture`). Shared particle/fog maps (`_rainTex`/`_snowTex`/`_hailTex`/`_dustTex`/`_fogPlaneTex`) are built once and disposed only in `destroy()` (like the gradient/blob maps); `_clearWeather` tears the group down via `_clearGroup` (which disposes Points geometry + material but NOT the shared maps) and resets the tracking lists. Weather resets on floor switch (spawn box refits). Test page `weather-fx-test.html` (`?c=pouring|fog|lightning|sunny`).

### UI modes (edit / kiosk / view) & URL templates
`Planner.uiMode` (runtime + URL only, never persisted): `edit` (default), `kiosk` (views + device interaction, no editing), `view` (no interaction either). Enforcement layers: `Planner.save()` **no-ops outside edit** (kiosk devices must never write back — not even localStorage), `toggleEntity` refuses in view mode, `onCanvasMouseDown` returns early outside edit (no drags/selections), `onCanvasClick`/`onCanvasDblClick` have kiosk branches (toggle / light-config only), tool + Delete hotkeys are edit-only, and the sidebar / floor buttons / settings / save-view buttons render only in edit. URL params parsed in `app._applyUrlParams`: `mode`, `lock=1` (sets `uiModeLocked`, hides the switcher), `view`, `floor`, `layers` (preset name/id or `simple`/`full`), `view3d` (saved view name/id), `cam=x,y,z,tx,ty,tz`. Floor/layers apply via retry-on-config (store loads async, 20 s window, then defaults stand); `view3d`/`cam` apply in `three-view._applyUrlTemplate` (15 s, then iso fallback). `Planner.lastCam3d` is refreshed each 3D tick so the topbar "Kiosk link" button can mint a `cam=` URL.

### Device-local view + touch guards
`Planner.view` defaults from `localStorage['diorama:view']` (written in `setView`, try/catch-guarded) so a tablet reopens in its last 2D/3D view; the `?view=` URL param still wins. Both canvases stop touch propagation so two-finger gestures can't open HA's drawer — EXCEPT touches starting within 24 px of the left window edge (intentional edge-swipes still open the sidebar). The latch is per-gesture: set at touchstart only if every point clears the edge.

**Touch → click synthesis (load-bearing for iOS / HA app):** the 1-finger touch handlers `preventDefault`, which suppresses the browser's compatibility `click` on iOS — so anything living only in `onCanvasClick` (geo-landmark / room placement, kiosk tap-to-toggle, tap-to-place for every tool) would never fire from touch. `canvas-2d.ts` therefore records a tap candidate at touchstart (invalidated by a 2nd finger, >12 px move, or >600 ms) and, on a clean single-finger lift, synthesizes a click via the shared `_dispatchClick` (the native `'click'` listener also routes through it). This runs **AFTER `onCanvasMouseUp`** so the mouseup→click ordering — and the `dragJustEnded` swallow — matches a real mouse. `_lastSyntheticClick` timestamps each synthetic dispatch; the native listener ignores clicks within 700 ms of one (drops a duplicate Android compatibility click; desktop starts at `-Infinity` so real clicks always pass). Double-tap (2 valid taps <350 ms and <24 px apart) synthesizes `dblclick` instead of a second click (light-config on tablets). **Gesture hygiene (2026-09-26 review batch)**: every press clears `dragJustEnded` (a drag that ended with no follow-up click — mouseup off-canvas, a touch that moved/held too long — used to swallow the NEXT gesture's click; the touch-end reject paths clear it too); a pinch interrupting a one-finger drag calls `cancelCanvasDrag(p)`, which restores the press-time JSON snapshot of the current floor IN PLACE (minus the bg `dataUrl`) plus LD2450 zone/halo live state, so an interrupted drag leaves no stray inserted vertex or half-moved item for the next undo step; a mousemove with `buttons === 0` (released outside the window) and window `blur` end a pan/drag (and clear a held Space). Double-click finishes dedupe points (`pushDistinct` skips a click within 1 mm of the previous point; `dedupeDrawLatches` runs before every dblclick/Enter finish — `[A,B,B]` used to pass the ≥3 check as a zero-area polygon; the LD2450 zone editor skips a duplicate vertex too). An armed `editZone` now precedes the flight-card and Valetudo tap consumers and suppresses Alt+click identify (that click is a zone vertex). Arming a placement latch from the sidebar calls `maybeCloseSidebarForPlacement()` (auto-closes the overlay sidebar under the 900 px breakpoint) so the first tap lands on the canvas, not the backdrop.

### Plan rotation (set a new default top)
`Planner.rotateFloorContent(phiDeg)` (edit-only; sidebar Floors "Rotate plan" row: `↺ 15° · ↺ 1° · ↻ 1° · ↻ 15°`, ↻ = screen-CW = positive φ) — a one-shot DATA mutation mirroring `translateFloorContent`'s coverage: every placeable's x/y rotates about the current floor's centre via the pure `rotPointDeg(x, y, cx, cy, phiDeg)` (geometry.ts; screen-CW matrix `[[cosφ,sinφ],[−sinφ,cosφ]]`, EXACT 0/±1 factors on quarter turns) and every Diorama-owned angle field (`rotation`/`heading`, "0 = +Y world screen-CW" convention) gets `+= φ` — wall points, room anchors, zone/ground/void/pool polygons (+ path centerlines re-buffered), camCalib plan points (u/v fixed), bg (x/y + rotation), model3d. **Sign exceptions**: vacuum calibration `posRotDeg −= φ` (`vacuumRawToWorld` is CCW) + `posOffset` rotated as a world point — but the MOWER's GPS trim (same fields, 2026-07-31) is a DELTA vector, rotated about the ORIGIN with posRotDeg untouched (with landmarks rotated, `plan' = Rφ(plan−c)+c` ⇒ trimmed target `= plan' + Rφ·trim`; multi-floor no static trim can be exact); `geo.northDeg`/`compass.manualNorthDeg` `−= φ` (bearing plan +Y faces) so the compass keeps pointing at true north — INVARIANT: `resolveNorth` output rotates by exactly φ, both source paths. Geo landmarks rotate ONLY single-floor (translateFloorContent precedent); bearings bump regardless. mmWave `Sensor.heading` untouched (firmware `number.*_mount_angle` — position only; UI hint says re-check) and `Light.tilt` untouched (elevation, not yaw). LOCKED items rotate (frame change). Floor rect only GROWS to fit (grid-rounded, via `floorContentBbox`) — +φ/−φ never ratchets. One undo step per click (`save()` + `emitConfig()`; configRev drives every 3D key). Test `plan-rotate-test.html` (`PLANROTATE PASS 72/72`).

### Ruler tool & wall/structure dimensions (2D-ONLY — no three-renderer changes)
Both ride the `Layers2D.dimensions` layer (absent = ON, label "Dimensions") and draw LATE in `drawAll`.
- **Live drag dimensions** (edit-mode only, NOT layer-gated — they exist only while an
  interaction is in flight): the pure exported `liveDimChips(p): LiveDimChip[]`
  (`{x, y, text, dim?}`, WORLD-mm anchors — testable without a canvas) computes readout
  chips per drag/latch, and the dumb painter `drawLiveDims` (the LAST call in `drawAll`)
  paints them via `drawDimChip` (which gained a trailing `alpha = 1` param), clamped
  on-screen, never rotated, `fmtLen`-formatted (imperial-aware; rounds to the DISPLAYED 0.1 in / whole mm BEFORE splitting units (2026-09-26 review batch) — it printed 1828 mm as `5' 12.0"` and 1999.6 mm as `1 m 100.0 cm`). Coverage: wall drawing
  (rubber band live + committed segments dimmed), `wallv` (all segments, adjoining live),
  `floorEdge`/`furnCorner`/`bgCorner` (`W × D` chip — NB furniture DOES have a canvas
  corner resize, `hitFurnitureCorner` → `furnCorner`, rotation-aware min 50 mm; bg corner
  resize `bgCorner`, shift = aspect lock), polygon draw latches incl. LD2450 `editZone`
  (rubber band), polygon vertex drags incl. LD2450 `vert` (adjoining edges; path = open
  polyline, no wrap). Skips: ruler (has its own live chips), `envResize` (unitless),
  every move/rotate drag. The old inline `wallv` chips in `drawWalls` and the amber
  floor-edge `W × D` label were CONSOLIDATED into this one site.
- **Ruler** (`Floor.rulers: Ruler[]`, repairFloor + defaultFloor backfill `[]`; tool `ruler` 📏 in TOOLS + the toolbar Structure tab): each end is a `RulerEnd` — `{kind:'point', x, y}` | `{kind:'wall', wallId}` | `{kind:'furniture', furnitureId}`. Object-anchored ends re-resolve from LIVE geometry at draw time (`resolveRulerEnds(ruler, floor)` in geometry.ts, pure), so a ruler locked to two walls tracks their moves for free; a dangling id → null = "broken" (dim red dashed + "?" chip, never throws). Wall↔wall shows the INSIDE/clear dimension: `wallClearance` = `polylineClosestPair` centerline distance − 2·`WALL_HALF` clamped ≥0, endpoints pulled to the faces; `furnitureClearance` = rotated-rect min edge distance (SAT overlap → 0). Placement is a 2-click PARALLEL latch (`Planner.drawingRuler`, wall-draw idiom — stays armed for more rulers; ESC/tool-switch cancels): each click anchors to a hit wall body → wall end, furniture body → furniture end, else grid-snapped point. Select mode: point-end HANDLES drag (`rulerEnd` drag kind, hit first via `hitRulerEnd`); body select via `hitRulerBody` → `activeRulerId`. `deleteSelection` priority: right after vertex, before furniture. `rulerSetLength(ruler, floor, mm)` (pure) moves end b along the current bearing — ONLY when b is a point (sidebar length input disabled + "anchored" note otherwise); `Planner.setRulerLength` wraps it. Point ends ride `translateFloorContent` + `rotateFloorContent`. Sidebar `_section('rulers', …)`: live `fmtLen` distance, mm length input, end captions, lock, delete, "+ Add ruler" (arms the tool + `maybeCloseSidebarForPlacement`).
- **Wall dimensions** (`Floor.dimensionMode: 'off'|'all'|'outside'|'custom'`, absent = off, in repairFloor's list; `Wall.dimension?: boolean` item-level custom flag): `drawWallDimensions` draws CAD dims per wall SEGMENT — offset line to the `wallDimSide` outward side, extension ticks, `fmtLen` label rotated along the line (flipped so never upside-down), segments <300 mm skipped — plus overall STRUCTURE extents (total W below the south edge + total D along the west edge from `structureExtents`) in `all`/`outside` modes. **Exterior classification** (`outerWallSegments`): `closedWallLoops` returns minimal interior faces (rooms), so a segment is exterior when its midpoint lies on exactly ONE loop (two = interior partition, zero = standalone ≠ exterior) — a wall spanning the full structure with a CENTERED interior tee is a known midpoint-heuristic limitation. Sidebar `_section('dimensions', …)`: mode dropdown + (custom) a "Pick walls" latch (`Planner.pickingDimWalls`, runtime — while armed a Select-mode wall click TOGGLES `wall.dimension` instead of selecting; ESC/mode/tool change disarms) + selected count. Test pages: `ruler-dims-test.html` (`RULERDIMS PASS 107/107`), toolbar-test grew 41→42.

### GPS/geo distance readouts respect `store.imperial`
`fmtDistanceM(meters, imperial)` + `fmtAccuracyM(meters, imperial)` (pure, in geo.ts — still zero-import so the standalone no-bundle transpile works): metric `<1000 m` → `N m` else `N.N km`; imperial `<1000 m` → `N ft` else `N.NN mi` (the ft/mi boundary is the SAME underlying 1000 m as the metric branch — deliberate symmetry). Converted READOUTS (config inputs — boundary/gate m, lat/lon — stay metric): 2D `drawGpsPins` beyond-distance + indoor caution, `drawGeoLandmarks` ±accuracy, 3D GPS pin sprite labels (three-view), geo EVENT pin labels (composed once planner-side in `_computeGeoEventPins` — covers 2D+3D), sidebar People GPS status + `_gpsPinsPreview` + landmark accuracy + `_geoFitReadout` RMS/worst-outlier, calibration finish toast. geo-test grew to `GEO PASS 68/68`.

### Floor boundary editing (drag the canvas edges)
The floor rect (`0..w × 0..d` mm) is editable by dragging its four boundary edges (EDIT + Select only). Hover within ~10 px (screen) of an edge — after all item hits fail, before the pan fallback — shows a resize cursor (`hitFloorEdge` in canvas-hit.ts); mid-edge square handles always draw so the affordance is discoverable (`drawFloorEditHandles` in canvas-render.ts). Mousedown starts a `floorEdge` `Drag` (`{edge, startClient, startScale, startW, startD, startBbox, applied}`). Input is measured in **frozen start-of-drag screen space** (`startClient`/`startScale`), NOT live world coords, because resizing rescales the fit-to-canvas view and live coords would feed back. Grid-snapped to `GRID_MM`. `resolveFloorEdgeDrag` (geometry.ts, pure) resolves new `w/d` + a content translation `tx/ty`: `right`/`top` edges only resize; `left`/`bottom` edges resize AND translate all content so the plan stays glued to the opposite edge. Minimum size 2000 mm; shrinking clamps against the content bbox (`floorContentBbox` — wall / void / pool points + the center of EVERY point fixture; ground paint and presence zones are deliberately left out, or a floor with a full lawn could never shrink; a NEW fixture array must be added there as well as in `translateFloorContent`; content already past an edge never pushes that edge outward) + 100 mm margin so nothing strands. `Planner.translateFloorContent(dx,dy)` moves every placeable + wall points + room anchors + `bg.x/y` + `model3d.x/y`; it's a **frame change, so LOCKED items translate too**. Geo landmarks (`Store.geo.landmarks`, world-frame, shared across floors) translate ONLY when `store.floors.length === 1` — a multi-floor origin edit must not silently shift the shared geo frame. Release rounds `w/d` to grid + `save()` + `emitConfig()` (configRev → `_keyFloor` → 3D/nav rebuild); `viewCenter` is untouched.

### Visual placement toolbar (bottom dock)
`<diorama-toolbar>` (`src/ui/toolbar.ts`; design `docs/DESIGN-toolbar.md`) —
edit-mode-only bottom dock, a flex-column LAYOUT SIBLING below the canvas (the
canvas shrinks; the weather chip + 2D reset button clear it for free).
Category tabs (16 since the 2026-08-09 Plants tab — NB the earlier "16" claim was off by one, measured 15; the 2026-08-07 split's Furniture tab became
Seating/Tables/Bedroom/Storage/Decor and the stairs-cat cards joined Structure; the
"Vehicles" tab (id `'vehicle'`, 2026-08-06 merge, user-requested) carries the
`vehicle`-cat furniture kinds (car, ev_charger) FIRST
plus every loaded+active vehicle-pack model after; with no pack loaded it shows just the
two furniture kinds — the old conditional pack tab (retired id `'vehicles'`) is GONE;
furniture cats via `furnitureCat` + Lights + Controls &
Sensors + Structure + Ground + Custom) → scrollable ~72 px item cards →
variant CHIP row (door/window/wall/ground kinds). Model + arming live in the
pure `src/ui/tool-arm.ts` (`buildToolbarModel(planner)`; arm fns call the SAME
planner mutations as the sidebar — never fork semantics). Cards show REAL 3D
thumbnails from `src/ui/thumbs.ts`: ONE hidden 128×128 `ThreeDRenderer` via
the SAME dynamic-import specifier as three-view (never a static import — the
chunk-split check greps `dist/assets/app.js` for `MeshToonMaterial` = 0),
rAF-batched captures for furniture/lights/custom, authored glyph tiles for
sensor/control fixtures + all fallbacks (`src/ui/thumbs-cache.ts`; cache key =
`__DIORAMA_VERSION__` build tag + per-descriptor key + recipe hash for custom
objects; localStorage-persisted under `diorama:thumbs:v2` (2026-09-26 review batch): v2 invalidates
every v1 capture (the hidden renderer used to keep the LAST light capture's light group,
baking it + its floor pool into later furniture thumbs — captures now clear the light
group), `pruneStaleThumbStores` deletes every other `diorama:thumbs:*` key, the map is an
LRU (`rememberThumb`/`touchThumb`; storing a `c:`/`veh:` key evicts its version-stem
siblings) trimmed to `THUMB_CACHE_MAX_CHARS` 1.5 M chars, and a quota failure drops
the persisted copy and stops persisting for the session — thumbnails can never starve
the store writes; the hidden renderer's own `_animate` rAF is cancelled (captures
render synchronously); glyph tiles are memoized). Collapse persists in
`localStorage['diorama:toolbar:collapsed']`. Variant arming uses four
RUNTIME-ONLY planner fields (`pendingLightKind`/`pendingWindowKind`/
`pendingDoorKind`/`pendingGroundKind` — defaults reproduce classic drops;
never persisted, invisible to undo/config). Armed card ring tracks external
tool changes via the config channel. Test `toolbar-test.html` (97/97 — incl. the tab-count pin I10 (16), the Plants-tab card matrix, and the Theater-tab projector-card pins).

### Collapsible sidebar sections
Every collapsible section renders through `Sidebar._section(slug, title, bodyThunk, opts?)` (light-DOM wrapper: clickable `<h3 class="collapsible-header">` + `▸`/rotated arrow; the body thunk is only invoked while expanded) — **EXCEPT the floor picker (2026-07-30 sidebar reorg, user-directed)**: a deliberate NON-collapsible plain `.section` at the very top — COMPACT display-ordered click-to-switch rows (name + W×D + dim `(peek)`/`(disabled)` suffix, ZERO buttons) + "+ Add floor". **Layout order**: Floors (pinned) → **`floortools`** (NEW section — ALL per-floor controls: ✎ size/name modal, Order ▲/▼ (`moveFloor` on the CURRENT floor), Visibility cycle (👁/peek/🙈), elevation, HA-floor bind, Rotate/Move plan, imperial, lock, "This floor's 3D look" incl. yard fill) → a **Collapse all / Expand all** row (writes/clears the module-level `SECTION_SLUGS` — 41 top-level slugs ONLY, room-group `<slug>/<roomId>` sub-keys untouched, the pinned floor picker exempt) → Layers → **Rooms (moved up 2026-08-01, user-directed — per-room flooring made it a top-of-list concern)** → Dimensions → Rulers → **Tools (GROUPED via `TOOL_GROUPS`/`_toolGroups()`** — Select & edit / Structure (wall+kind picker+wall-editing prefs+lock-all) / Areas & ground / Devices & sensors / Furniture & decor; uncategorized ids land in a trailing "Other" safety-net group, so ADD NEW TOOLS TO `TOOL_GROUPS` too) → the rest in prior relative order. Collapsed keys persist **device-local** in `localStorage['diorama:sidebar:collapsed']` (JSON array, try/catch-guarded — NOT the HA store); absent from the set = expanded (default). Section keys are stable slugs — the former `floors` slug is stale-harmless; `floortools` joined the set. The former `scene3d` / `weather` / `data` sidebar sections MOVED into the tabbed settings drawer (Display / Weather / Data tabs — see "Settings drawer & avatar packs"); the per-floor `look3d` overrides live in Floor tools. Test `sidebar-org-test.html` (`SIDEBARORG PASS 184/184` — §M pins the three-way furniture-list split; NB its I2 hotkey pin needs a `sleep(1120)` past HOTKEY_BLUR_GRACE_MS after any focus-blurring section, the sensor-focus C5 remedy). **2026-07-30 polish wave**: the
Collapse/Expand-all row sits directly BELOW the floor picker (above Floor tools). **Floor
LIFECYCLE moved to Settings ▸ "Floor Plan"** (the `data` tab RENAMED — label only, slug
`'data'` unchanged, no caller passes `{tab:'data'}`): per-floor rows (inline name + W/D
inputs, 🗑 with a named `confirm()`, disabled + guarded on the last floor) + "+ Add floor",
ABOVE Configurations; the sidebar picker carries a pointer line and has NO add/edit/delete/
lock/imperial controls. **`Floor.boundsLocked` gates NOTHING anymore** (UI removed; the
canvas edge-drag ignores it — else already-locked floors would be stuck with no unlock;
field round-trips harmlessly, commented at all three sites). **`<diorama-floor-modal>` is
ORPHANED** (its two dispatchers were removed; component + app.ts wiring left inert — noted
follow-up). Imperial checkbox → Settings ▸ Display (above Ground level). **Glass headers**:
`.collapsible-header` is a glass pill — EMBOSSED (raised gradient + drop shadow) when
collapsed, DEBOSSED (inset shadows, brighter text) when `.open` — the relief REPLACED the
▸ arrow (`role="button"` + `aria-expanded` + Enter/Space; `backdrop-filter` is declared but
a no-op over the opaque sidebar — the visible glass is layered translucent gradients,
documented in the CSS so nobody "fixes" the blur). `.section-caption` = the flat no-relief
variant for the pinned Floors heading + tool-group captions; room-group headers KEEP their
▸ (that's the section-vs-group visual distinction). Peek visibility button: the monkey SVG
was `display:block` → 2-line wrap; button is now inline-flex nowrap, all three states one
line. Tool hints name the ARMED variant for furniture/light/door/window/ground (+switch
specifics): "Click to place: Oak tree (3000 × 3000 mm footprint)" + concrete bottom-toolbar
picker copy; hint block tagged `data-tool-hint`. **2026-07-31 polish**: `_section()` stamps a
`collapsed` class; the collapsed-pill rhythm is 25 px → 6 px (clears the emboss shadow's
~4.5 px reach). **2026-08-01 (user-reported "expanding restores the space and the header
jumps")**: the 3 px vertical padding now lives on the BASE `.section` rule (both states, no
divider in either) so a toggled header stays put under the pointer; expanded adds only
`.section:not(.collapsed) { padding-bottom: 8px }` BELOW the body — pinned by
sidebar-org L10/L11 (toggle Δ ≤ 1 px, both directions); the pinned floor picker shares the
tightened padding; the mmWave section title is "mmWave Sensors" (the "on this floor"
suffix was the ONLY wrapping title at 250 px — measured); the BOTTOM TOOLBAR's collapse
handle is LEFT-ANCHORED and 40×40 (first child of `.tb-tabs`, OUTSIDE the new `.tb-tabstrip`
scroller so it can never scroll away; 19 px chevron; collapsed dock flex-starts; same button
both directions, pref key unchanged, aria-expanded). SIDEBARORG 184/184, toolbar 93/93. Stale slugs in a persisted collapsed set are harmless. Room-grouped lists (`_groupedList(sectionSlug, …)`) get per-room-group collapse rows keyed `<sectionSlug>/<roomId>` (the "— No room —" bucket = `/none`). **mmWave detail editors are inline**: the selected sensor's per-sensor config editor (`_activeSensorSection()`) and its HA-data block (`_haSections()` — zones / objects / targets / sensor config) render as plain bordered **sub-blocks** directly beneath the selected sensor's row *inside* the `sensors` section (matching how the Motion section edits inline via `_motionItem`), NOT as separate `_section`s. There are no longer `active-sensor`/`ha-sensor` section slugs (stale keys in a persisted collapsed set are harmless).

`_autoExpandActive()` (called at the top of `render`) expands a section **only when its active id CHANGES** from the previous render: it keeps `_lastActiveSnapshot` (map of section slug → active id it read: `sensors`=`activeSensorId`, `motion`=`activeMotionId`, `env`/`ble`/`people`/`furniture` likewise) and, for each slug whose current id is set *and differs* from the snapshot, removes that slug from the collapsed set, then records the new snapshot. This fixes a bug where a **persisted** active id (`activeSensorId` is always set) re-expanded a just-collapsed section on the very next render — collapse could never stick. Now selecting an item on the canvas auto-expands once; collapsing while it stays selected sticks; selecting a *different* item expands again. It only ever *expands* — never force-collapses. Because every expanded section renders through the same `_section`/body-thunk call site in a fixed `render` hole (and the inline sensor sub-blocks keep stable identity while the same sensor stays active), Lit's surgical config-channel reconciliation (focused-input survival) is unaffected.

**Numeric inputs commit on `change`, not `input` (2026-09-26 review batch)** (sidebar + settings drawer): committing per keystroke clamped the half-typed text and the re-render wrote it back mid-typing ("600" → 50 → 500 → 5000; rotation 45 untypable) with one undo step per key. `src/ui/num-commit.ts` (`installNumCommit`, once per document) closes the two gaps generically for every `<input type=number>` carrying `data-model=${sameExpr}`: after the owner's update settles it re-syncs a field whose committed value normalized back to the already-rendered one (clamp revert), and a capture-phase `pointerdown` anywhere outside a field with a pending edit (text ≠ `data-model`) BLURS it first, so a canvas press commits the edit to the item being edited before the selection changes. Range sliders still live-preview on `input` (`_rangePreview`: mutate + `emitConfig`, no save) and commit on `change`. Also: sidebar LD2450 zone/halo edits are FENCED (`fenceZoneWrite`/`fenceObjectWrite`) before writing, like the mmWave editor, so a partial firmware echo can't revert them; door/window row badges read `doorOpenFraction(effectiveState)` (`OPEN N%` for partial covers, unbound localState honoured); Settings ▸ Floor Plan W/D inputs clamp a shrink against the content bbox + one grid step (the canvas edge-drag rule) and clamp only the dimension being edited.

### View layers & presets (2D + 3D)
`Store.layers2d` (`Layers2D`) gates `drawAll` per layer and the 3D scene: group-scoped layers (lights/**switches** (own `_switchGroup` since the split — hidden switches also drop out of raycast, like hidden lights)/sensors/motion/env/**info** (info-card plaques, own `_infoGroup`)/zones/targets/geo/weatherFx) flip `group.visible` each tick via `renderer.setLayerVisibility` (hidden lights also stop being raycast click targets; `weatherFx` off also hides the effect group + stops its per-frame particle motion); `furniture` (NON-appliance pieces) + **`appliances`** (appliance-category pieces incl. appliance custom objects — hiding them also drops their anchors/door pivots/nav footprints, same semantics as furniture) + `bg` + `labels` (room-name labels; hiding them keeps `_roomZones` alive for activity/TV room resolution) are gated at build time inside `updateFloor` (they live in `_floorGroup`) and are part of `_keyFloor`. Hiding furniture also removes sit spots, terrain, and stairwell floor holes. The `targets` layer's display label is **"Avatars"** (key unchanged for preset compat). 2D: gates `drawAll` per layer (bg, furniture, appliances, labels, lights, switches, sensors, motion, env, info, zones, targets — absent = on) plus `activity` (default OFF): glow pools where lights are ON / motion is firing, so the built-in "Simple floorplan" preset (everything off + targets + activity) still shows living rooms. Walls always draw; doors+windows ride the `openings` key (2026-07-29). `nameLabels` (default on) is a special case — it gates confident-rig name sprites (3D) + name text under fused/identified dots (2D); the 3D side is NOT a group flip (labels live inside `_targetGroup`) but a per-frame `sprite.visible` gate that `setLayerVisibility` folds into `_showNameLabels` (see Identity fusion). User presets persist in `Store.layerPresets2d`; sidebar "2D Layers" section. **The layer catalog lives in `src/layer-defs.ts`** (pure): `LAYER_DEFS` (key+label+**`cat`** — the sidebar grid AND the card editor's Custom… grid both render `layerDefsByCat()` GROUPED under `LAYER_CATS` section captions: **Labels / Structure & furniture / Ground & areas / Devices / People & presence / Outside world**; a NEW layer needs exactly one entry there incl. its cat), `SIMPLE_LAYERS` (the one shared "Simple floorplan" literal — sidebar + app.ts `?layers=simple` + card-shared all consume it), `DEFAULT_OFF_LAYERS`/`layerIsOn()` (the default-off ladder — activity/vacuumMap/heatmap are opt-IN; both surfaces delegate so they can't diverge). **2026-07-29 layer additions (all opt-out, absent = ON — old presets byte-identical)**: `objectLabels` ("Object labels") — 2D fixture/door/window/furniture NAME text, self-gating via `objectLabelsOn(p)` + the pure EXPORTED `fixtureCaption(showNames, name, badge?, showBadge = true)` (name drops, STATE badge survives — `Porch · armed away` → `armed away`); VALUE readouts (env readings, temps, watts, counts, now-playing) deliberately stay with their fixture layers; there are no 3D fixture name sprites so the key is legitimately 2D-only. **`openingStatus` ("Door & window status", cat labels, 2026-07-30, absent = ON)** — the ONE exception to "badges stay under the fixture layer": door/window OPEN/closed/% badges get their own switch (they have no value readout of their own); `showBadge` is the 4th `fixtureCaption` param, wired at the three pill sites (`pill()` closure + swing-door + window — all three now skip EMPTY captions, fixing a degenerate empty black plate on unbound openings with names off); both keys off = no pill; geometry cues (arcs, closed-position hints, padlocks, slats) untouched; 2D-only by design (3D expresses openness as geometry). `openings` ("Doors & windows") — doors+windows are NO LONGER always-drawn; ONE key for both (3D shares `_doorGroup` with curtains/deadbolts), and `hitDoor`/`hitDoorEnd`/`hitDoorLock`/`hitWindow`/`hitWindowEnd` early-return when hidden (hidden = untappable, the zonesInteractive rule; 3D via `_doorGroup.visible` off the raycast roots). `peekFloors` ("Peek floors") — the 2D onion-skin underlay. `labels` relabelled "Room & area labels" and now ALSO gates ground-area + pool NAME labels (re-homed from `ground`); `nameLabels` relabelled "Person name labels". **`robots` ("Robots", cat devices, 2026-07-31, absent = ON)** — vacuum/mower docks + bodies split off `sensors` (`robots: false` added to `SIMPLE_LAYERS` to preserve the simple look; `hitRobot` early-returns when hidden — the openings rule; see the Robot fixtures section). **2D floor paint**: `drawFloor` fills with the resolved floor look (`Room.floorColor/Tex` per loop → `look3d` → `scene3d` → `'#101820'`) + a cached deterministic 256px/800mm pattern tile for wood/tile/concrete (world-anchored, zoom-gated, try/caught) — **loop-scoped since 2026-08-01: with closed wall loops the fill covers ONLY the loops (per-room look); outside renders as ground** (see the Rooms section's per-room-flooring paragraph); no loops → full-rect fill. **Hidden = untappable is now UNIVERSAL (2026-09-26 review batch)**: every canvas-hit test is gated on the SAME layer its painter uses in `drawAll` (`layerVisible(p, key)` / `furnitureVisible(p, piece)` — appliance vs furniture by resolved cat; walls, bg image/corners, sensors, motion, env, info, switches, lights, ground/sprinklers, flagpoles…), so a kiosk on "Simple floorplan" can never toggle a real light by tapping empty-looking floor; `drawAll` also clears the px-extent maps (`envChipHalfPx`/`infoCardHalfPx`/`actionButtonHalfPx`) at the top of every frame, so a hidden layer leaves no stale hit extents. 3D already had this (raycast roots = visible groups). Hit radii are CSS px × `devicePixelRatio` (a DPR-2 tablet gets the same physical target). Also per frame: `drawAll` resets transform + `globalAlpha`; edit handles (wall vertices/insert, door/window ends, furniture corners, bg overlay) draw ONLY in edit mode; canvas-2d skips `drawAll` entirely while the canvas is hidden (<4 px) and on a render exception calls `ctx.reset()` (fallback: reset transform/alpha/composite/dash/shadow) before wiping, so an unbalanced save-stack can't offset every later frame. Wall solid intervals are cached next to `floorLoops()` (`wallSolidRuns(f)`, keyed on the wall + opening geometry hash). Test `layers2d-test.html` (`LAYERS2D PASS 113/113`; NB drawAll carries canvas state between calls — snapshot pages must paint twice).

### Device-state bindings on structural items (appliance in-use / fridge door / door lock)
- **Appliance in-use**: appliance-category furniture (`cat: 'appliance'`) with an ON/playing `effectiveState` shows a pulsing green LED + soft glow in 2D (`drawFurniture`, time-based alpha — the RAF redraws every frame) and an emissive green indicator in 3D (`_buildFurniture`, build-time). Because furniture builds under `_keyFloor` and `configRev` alone doesn't see state changes, three-view folds a **compact appliance-state hash** (each appliance's effective state + fridge door state) into `_keyFloor` and passes a `stateProvider` as `updateFloor`'s 5th param — a bound TV/washer now rebuilds in 3D on state change.
- **Fridge door** (`Furniture.doorEntity`, item-level; UI only on fridge kinds): binary_sensor 'on' = open → 3D door panel swung ~70° about its hinge edge (build-time, panel held proud — coincident-face gotcha), 2D amber swing wedge. Sidebar fridge editor has a "Door sensor" bind row.
- **Door lock** (`Door.lockEntity`, item-level, **display-only** — no toggle): lock.* state → 2D padlock glyph near the hinge (red locked / green-outline unlocked / grey unknown) + 3D emissive deadbolt box near the free edge. Folded into `_keyDoors` (which already hashed door/window open states).
- **Plant droop** (`Furniture.moistureEntity` + optional `moistureThreshold` default 20 %, item-level; UI + effect only on `isDroopPlant` pieces = `plant`/`flower_bed`/any `tend_plant` custom recipe): a bound soil-moisture `sensor.*` (device_class `moisture`, or a mislabeled `humidity` probe) reading below threshold → **THIRSTY**. **3D** foliage droops: `plant` leaf clumps and `flower_bed` stems (flower positions seeded off `_hashStr(fu.id)` since the (2026-09-26 review batch) — they were `Math.random` and reshuffled on every `_keyFloor` rebuild) each build on a **pivot group** (leaf/stem offset up from the pivot; radial direction from piece center) collected via `_buildFurniture`'s `plantSink` and registered in `_plants` with a build-time `thirsty` flag. Per-frame `_advancePlantDroop(dt)` (called from `updateTargets` beside `_advanceApplianceDoors`) eases a per-fixture-id blend (`_plantBlend`, τ = `PLANT_DROOP_TAU` = 2.2 s — slow wilt-in/perk-up, appliance-door idiom, **survives `_keyFloor` rebuilds**) tipping each pivot outward+down `PLANT_DROOP_ANGLE` (0.35 rad) + sagging ~40 mm + lerping the (per-piece) leaf/stem material toward `PLANT_WILT_COLOR` in place (no rebuild). `thirsty` is folded into three-view's `_keyFloor` **appliance-state hash** (`'t'`/`'h'`/`'x'` — a boolean, only flips on a threshold crossing) so a state flip rebuilds; the ease itself is per-frame. **2D**: a small 💧 chip near the pot when thirsty (self-gating like a battery badge — `drawFurniture`, screen-space, `plantThirsty` gate). Unbound plants show the effect only via the `plantDemoThirsty` "Test thirsty" sidebar toggle. `moistureEntity` is display/animation-only (never feeds `effectiveState`/activities) + config-path in `_isSlowEntity`. A sibling battery sensor auto-surfaces a 🔋 badge for free. Sidebar `_moistureBindRow` (bind + threshold input + demo toggle) on plant kinds.
- All the above binding ids are config-path in `_isSlowEntity` (scoped to the current floor's bound ids, never blanket domain rules).

### Info cards (Display & Controls arc — batch DC-A)
`InfoCard` (`Floor.infoCards`, repairFloor + defaultFloor backfill `[]`) — a generic
value-display plaque showing the live state + unit of ANY bound HA entity (no domain
filter) as crisp text (2D chip + 3D sprite/plane), or an entity-free clock/date mode.
Generalizes `EnvSensor` (which is hard-wired to `sensor.*` + a fixed kind table).
Built via the canvas-fixture recipe: tool `infocard` (🔢 Info), `drawInfoCards` (2D
bezel + auto-fit value text, color from rules; `infoCardHalfPx` px extents exported for
hit-testing), `hitInfoCard`, drag kind `info`, own **`info`** layer (default on — sidebar
Layers def), 3D `_infoGroup` + `updateInfoCards` under `_keyInfo` (three-view: configRev +
per-card bound state + `layers.info` flag; clock cards carry a static `clk` token — no
per-minute rebuild). Wall-mount cards flush-snap on drop/move-release via `snapInfoCardToWall`
(geometry.ts, no ganging; offset `WALL_HALF + 10` = 60 mm).

- **Shared rule engine** `src/value-rules.ts` (PURE, three-free, imports nothing —
  DC-B's ActionButton + logical lights consume it too): `ValueRule {op:
  lt|lte|gt|gte|eq|neq|between|contains|regex, value, value2?, color?, flash?, label?}`
  + `evalRules(rules, raw)` (first-match-wins; numeric ops coerce ONLY a wholly numeric
  state via the exported `strictNumber` (2026-09-26 review batch) — parseFloat read "14:35" as 14, so `gt 10`
  matched a clock time — NaN → no match; eq/neq numeric when both coerce else string;
  contains is case-insensitive; `regex` patterns compile ONCE into a 256-entry cache,
  capped at `RULE_REGEX_MAX_PATTERN` 200 chars and tested against the first
  `RULE_REGEX_MAX_INPUT` 500 chars of the state — invalid/over-long never matches). The
  sidebar rule editor stores a typed value via `ruleValueFromText` (strict numeric →
  number, else the raw text). `formatEntityValue(st, fmt, {imperial, now})` (mapping →
  binary_sensor short labels → enum Title Case → numeric+unit; °C→°F when
  imperial; prefix/suffix; relativeTime for ISO timestamps). **The numeric branch is
  STRICT-gated**: it fires only when the ENTIRE trimmed state matches
  `/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i` — a digit-PREFIXED state ("14:35",
  "2026-07-20", "12 kWh today") passes through VERBATIM (the old parseFloat prefix-parse
  truncated times to the hour / dates to the year across info cards + bgTexts). Title
  Case likewise applies only to enum-ish tokens (`/^[a-z][a-z0-9_-]*$/`) so dates/free
  text keep their dashes/colons. `BgTextEntry.format` (already plumbed through
  `bgTextsResolved`) gained its UI: prefix/suffix inputs + unit checkbox on entity-bound
  background-text rows (Settings ▸ Display). value-rules-test 83/83, bgtext-multi 61/61. `formatClock(mode, now,
  {clockFormat, dateFormat, timeZone})` + token formatter (`formatDateTokens`, LOCAL
  getters or Intl when a tz is given) — deterministic, `now` is always caller-supplied
  (never `Date.now()` inside a pure fn). geometry.ts wraps these as `infoCardText`/
  `infoCardRule` + `INFO_CARD_MOUNT_DEFAULTS` (wall/surface/floor size+height).
- **3D**: each card = a toon bezel box + a text carrier — a **camera-facing `THREE.Sprite`
  when `billboard !== false` (the default)**, else a fixed-orientation **`THREE.Mesh` +
  `PlaneGeometry` + `MeshBasicMaterial`** oriented to `rotation` (tagged
  `userData.textPlane` + `outlineSkip`). `_disposeSpriteMaps` extended to sweep the
  text-plane mesh's map (the `isSprite` guard would skip it — a leak per rebuild).
  Persistent per-card rigs (`_infoRigs`); `_advanceInfoCards(now)` (per frame from
  `_animate`) repaints clock/date cards WHEN their formatted text flips (minute/second
  boundary — text compare, `tex.version` bumps only on real change) and pulses the
  opacity of any card whose matched rule flagged `flash` — no rebuild, zero alloc.
  MeshBasicMaterial text is a documented `_mat()` exemption (flat self-lit readout, like
  the weather-particle sprites).
- **Bound ids config-path** in `_isSlowEntity` (scoped to current-floor info-card ids).
  Clock/date cards bind nothing. Display-only everywhere (no click behavior beyond
  selection in edit); no `localState`/`toggleItem`. Test pages: `value-rules-test.html`
  (`VALUERULES PASS 83/83`, pure engine matrix — transpile `value-rules.ts` standalone
  via `esbuild --format=esm`), `infocard-test.html` (`INFOCARD PASS 30/30`, renderer
  harness: build/text/rule-color/flash-pulse/billboard-vs-plane/clock-repaint/layer-hide).

### Alarm keypad fixture
`AlarmPanel` (`Floor.alarmPanels`, repairFloor backfills `[]`) — a wall-plate fixture bound to `alarm_control_panel.*`, built via the standard canvas-fixture recipe: tool `alarm` (🚨), `drawAlarmPanels` (2D state-colored screen band; arming/pending amber pulse, triggered red pulse; unbound dims), `hitAlarmPanel`, drag kind `alarm`, sidebar `_section('alarm', …)` (bind, "Allow arm/disarm" checkbox, label, lock), 3D `_alarmGroup` + `updateAlarmPanels` under `_keyAlarm` (configRev + alarm entity states), visibility riding the **sensors** layer (like BLE proxies). Wall-snap: `snapAlarmToWall` (geometry.ts) — flush like a switch (offset `WALL_HALF + 15` = 65 mm, rotation `atan2(nx, ny)`), **no ganging**. State colors live in `ALARM_STATE_COLORS`/`alarmStateColor` (geometry.ts, shared 2D+3D; covers armed_night/vacation/custom_bypass too). Clicking (2D click-vs-drag + kiosk branch, 3D raycast `userData.kind='alarm'`) opens `<diorama-alarm-modal>`: bound+`allowControl` → Disarm/Arm Home/Arm Away call `alarm_control_panel.alarm_disarm|alarm_arm_home|alarm_arm_away` (fire-and-forget, optional `code`); bound view-only → read-only status; unbound → the buttons flip `localState` (demo; save() no-ops outside edit so kiosk flips are session-only). View mode never opens it.

### Wall calendar & TV surfaces (research `docs/research/calendar-tv-surfaces.md`)
Two related "information surface" features. Pure rendering/parsing logic lives in
**`src/surfaces.ts`** (DOM-canvas only, NO three.js / Planner — shared by the
renderer, 2D canvas, AND the `calendar-tv-test.html` harness; imports `weather.ts`
for `CONDITION_GLYPH`, ha-client TYPE-only for `ForecastRecord`).

- **Wall calendar fixture** (`CalendarPanel`, `Floor.calendarPanels`, repairFloor +
  defaultFloor backfill `[]`) — a read-only wall plaque bound to one or more
  `calendar.*` entities, built via the standard canvas-fixture recipe: tool
  `calendar` (📅), `drawCalendarPanels` (2D plaque + today-accent header +
  next-event line; `surfaces.parseCalDate` reads a DATE-ONLY all-day value as a LOCAL
  day — `new Date('2026-07-20')` is UTC midnight, the previous evening west of UTC —
  and `normalizeCalendarEvents` sorts by the actual instant, not the ISO string (2026-09-26 review batch)), `hitCalendarPanel`, drag kind `calendar`, sidebar
  `_section('calendar', 'Wall Calendar', …)` (multi-bind via **repeated single-pick
  rows** — domain `calendar`; label, lock, height, live event preview), 3D
  `_calendarGroup` + `updateCalendarPanels(panels, eventsById)` (flat plaque box +
  a camera-facing `CanvasTexture` sprite painted by `surfaces.paintCalendarCanvas`)
  under `_keyCalendar` (configRev + per-panel `calendarIds` + event count +
  first-event start/summary), visibility riding the **sensors** layer. Wall-snap:
  `snapCalendarToWall` (geometry.ts) — flush like a switch/alarm (offset
  `WALL_HALF + CALENDAR_PLATE_DEPTH/2`, `atan2(nx, ny)`, no ganging). Click just
  selects (read-only — the sidebar section is the detail view; no modal).
  **Fetch mechanism (NOT `state_changed`)**: calendars don't push their full
  agenda — the entity state only carries the single next event. `HaApi.getCalendarEvents(entityIds, startISO, endISO)`
  (in BOTH clients + LocalApi inert `[]`) calls the `calendar.get_events` action
  (`return_response: true`) and normalizes via `surfaces.normalizeCalendarEvents`
  (flat chronologically-merged `CalEvent[]`, tolerates `{date}`/`{dateTime}`
  wrappers + `message` fallback). `Planner._refreshCalendars()` polls every bound
  calendar across ALL floors' panels, caching per-panel in `Planner.calendarEvents`
  (runtime-only, never persisted), repainting (`emitConfig`) only when a list
  changes. **Cadence**: `_startCalendarPoll()` (immediate + `CALENDAR_POLL_MS` =
  10 min timer) on connect + `_applyLoadedStore`; a bound calendar's `on`↔`off`
  state flip (visible over `state_changed`) is a cheap nudge to re-poll sooner —
  bound calendar ids are **config-path** in `_isSlowEntity`.
- **TV screen surfaces** (news ticker / weather card) — a **content mode on
  existing bound-TV furniture**, not a new fixture. `Furniture.screenMode?`
  (`'off'|'now_playing'|'news'|'weather'|'auto'`, item-level — no repairFloor) +
  `Furniture.newsEntity?` (any `sensor.*`/`event.*`; config-path in `_isSlowEntity`).
  **Precedence** (`surfaces.resolveScreenContent(mode, hasMedia, tvOn)`): a bound
  media_player presenting media (playing OR paused → `parseNowPlaying` non-null)
  ALWAYS wins (now-playing card hides the surface); else if the TV is on
  (`effectiveState` not off/standby/unavailable), `news`/`weather` render; else
  nothing. three-view resolves this per tv/wall_tv and folds a screen hash into
  `_keyNowPlaying` (NOT a parallel key — research doc §4.2), passing `screenData`
  to `updateNowPlaying`. **Renderer**: screen surfaces are flat **planes** (not
  sprites) oriented to the TV's front face (local −Z), proud ~2 mm (coincident-face
  gotcha), textured with a `CanvasTexture` via a **flat unlit `MeshBasicMaterial`
  — a documented `_mat()` exemption** (same as `PointsMaterial`/`SpriteMaterial`;
  a toon material would band a self-emitting screen wrong). They live in
  `_nowPlayingGroup` (tracked in `_tvScreens`, tagged `userData.textPlane` so
  `_disposeSpriteMaps` frees the map). **News ticker** scroll is per-frame in
  `_advanceTvScreens` (repaints the CanvasTexture at ~12 Hz with an advanced
  `surfaces.tickerScrollX` offset, rotating headlines every 10 s via
  `tickerHeadlineIndex`) — a cosmetic accumulator, NOT a dirty-key input;
  `surfaces.parseHeadlines` reads headline-shaped attributes defensively
  (feedparser list / event.* single / template — missing attrs tolerated).
  **Weather-on-TV** paints `surfaces.paintWeatherCardCanvas` from
  `Planner.weatherNow` + `Planner.forecastDaily` (repaint on data change only).
  **2D**: a glanceable `📰`/`⛅` line under the TV footprint (mirrors the `♪`
  now-playing line). Sidebar: TV furniture editor "Screen" subsection (mode
  dropdown + news-entity bind; weather needs no binding — global source). Test:
  `calendar-tv-test.html` (`CALTV PASS 73/73`).

### Per-room temperature heat-map (derived visual layer)
A DERIVED analysis layer — no new binding (research `docs/research/climate-hvac-controls.md` §4.5). For each room on the current floor it gathers temperature readings from placed `EnvSensor`s whose kind resolves to `temperature` (via `envKindOf`) AND whose position fuzzy-resolves into that room's wall loop, PLUS each bound `ThermostatFixture`'s `current_temperature` **only when the fixture sits inside a room's wall loop** (physical placement = implicit consent; never a whole-house bleed — §7). Readings normalize to °C via `tempToCelsius(value, unit)` (Kelvin accepted since the (2026-09-26 review batch)); a sensor STRICTLY inside some loop resolves exactly (that loop's room or none) and only a point outside every loop takes the 250 mm fuzzy probe — the probe used to bleed an interior sensor of an UNNAMED loop into its neighbour; the mean is the room's temperature; rooms with ZERO samples render **nothing** (unknown ≠ cold — no interpolation, honest). Pure core in geometry.ts: `aggregateRoomTemps(rooms, loops, samples)` → `RoomTemp[]` (`{roomId, loop, cx, cy, tempC}`, in `rooms` order, only sensor-bearing rooms) and `heatmapColor(tempC, comfortLo, comfortHi)` → `{band, color}` — a crude toon-flat 5-band diverging ramp (`cold #1e5fd0` / `cool #4dd0ff` = vent-cool / `comfort #7ec87e` faint / `warm #ffb74d` = env warn / `hot #ef5350` = env danger), `HEATMAP_BAND_SPREAD` = 3 °C past each comfort-band edge before the extreme. `Planner.roomHeatmap()` (runtime getter, gated on the layer — returns `[]` when off) reads live states + calls the pure aggregate; both the 2D RAF and the 3D key consume it. Comfort band lives in `Store.heatmap` (`{comfortLo?=20, comfortHi?=24}` in °C; in `_loadFromHa`'s field list; edited in Settings ▸ Display, °F-converted when `store.imperial`). **Layer** `Layers2D.heatmap` (DEFAULT OFF, like `activity`/`vacuumMap` — sidebar "Temperature heat-map"): 2D `drawHeatmap` fills each room's wall-loop at low alpha + a temp label near the centroid (after ground / before walls; RAF tracks live temps); 3D `_heatmapGroup` + `updateRoomHeatmap(rooms, comfortLo, comfortHi)` builds flat translucent `ShapeGeometry` patches at y≈5 (occupancy/ground-patch idiom), under the `_keyHeatmap` dirty key (`configRev + comfortLo/Hi + per-room 0.5°-bucketed temp` — jitter under 0.5° doesn't rebuild), visibility via `setLayerVisibility` (`v.heatmap === true`). Temperature EnvSensor + thermostat ids are **already** config-path in `_isSlowEntity` (no change).

### Water valves & smart plugs (Phase 2b)
Two per-floor bindable-control fixtures, built via the standard canvas-fixture
recipe. Both persist per-floor (`Floor.valves` / `Floor.plugs`, repairFloor +
defaultFloor backfill `[]`) and translate with `translateFloorContent`; both
click-to-toggle from every path (2D click-vs-drag + kiosk branch, 3D raycast).

- **Water valve** (`ValveFixture`, tool `valve` 🚰): a floor pipe run + valve
  wheel, **free placement with a rotation** (no wall snap). Bindable to a
  `valve.*` (open/opening/closed/closing + optional `current_position`), a
  `switch.*` (irrigation-zone pattern — `switch.*` is already slow-path), OR a
  `binary_sensor.*` (display-only). State resolves through the pure
  `valveOpenness(st)` (geometry.ts, 0..1, mirrors `doorOpenFraction`
  conventions) + `valveIsOpen`/`valveFlowing`/`valveTransitional`. **2D**
  (`drawValves`, sensors layer): pipe + hand-wheel (rotates ∝ openness), OPEN =
  blue water-flow dashes animating along the pipe (RAF `lineDashOffset`),
  opening/closing pulses; unbound dims. **3D** (`_valveGroup` +
  `updateValves(valves, stateProvider)` under three-view `_keyValves` =
  configRev + resolved state + 5%-bucketed openness): two pipe cylinders + a
  valve body + a hand-wheel torus whose `rotation.z` encodes openness; while
  OPEN a translucent blue flow segment is laid over the pipe and its material
  enrolled in `_valveFlows` for a per-frame opacity pulse via `_advanceValves()`
  (called from `updateTargets`, the `_evPulses` zero-alloc idiom; `_valveFlows`
  reset in `clearTransientGroups`). Rides the **sensors** layer; raycast
  `userData.kind='valve'`. **Toggle**: `Planner.toggleValve(v)` — valve domain →
  **`valve.open_valve`/`close_valve` picked by current state (NEVER a blind
  toggle)**; `switch` → `switch.toggle`; `binary_sensor` → display-only; unbound
  → flip `localState`. Gated by `allowControl !== false` + uiMode (view refuses,
  kiosk fires; save() no-ops outside edit → kiosk flips session-only). Valve
  entity ids are **config-path** in `_isSlowEntity` (scoped to current floor).
  Sidebar `_section('valves', …)`: label, rotation, "Allow open/close", bind
  (domains `['valve','switch','binary_sensor']`), lock, delete.
- **Smart plug** (`PlugFixture`, tool `plug` 🔌): a wall outlet plate,
  **wall-snaps flush like a switch (no ganging)** via `snapPlugToWall`
  (geometry.ts, offset `WALL_HALF + PLUG_PLATE_DEPTH_MM/2`, rotation
  `atan2(nx,ny)`) at `height` default 300 mm. Bindable to `switch.*`/`light.*`
  (the outlet load) + an optional `powerEntity` (sensor W) — **`powerEntity`
  stays LIVE-path** (chatty; the 3D key folds a 50 W-bucketed reading recomputed
  each tick, like `Furniture.powerEntity`), the main entity id is config-path.
  **2D** (`drawPlugs`, switches layer): outlet plate + socket slots + LED; ON =
  green energized glow scaled by `powerGlowScale(W)` + a `NW` chip when a power
  sensor is bound. **3D** (`_plugGroup` + `updatePlugs` under `_keyPlugs` =
  configRev + on/off + bucketed W): plate + slots + LED + cord hint, emissive
  green while on (intensity ∝ power glow). Rides the **switches** layer; raycast
  `userData.kind='plug'`. **Toggle**: exactly a switch — `Planner.toggleItem`
  (bound → `toggleEntity` domain-aware; unbound → flip `localState`), gated at
  every call site by `allowControl !== false` (toggleItem itself has no
  allowControl notion, so the guard lives in the click paths). Sidebar
  `_section('plugs', …)`: label, height, "Allow toggle", bind (`['switch','light']`),
  power bind (`sensor`), lock, delete.

Test page `test-pages/valve-plug-test.html` (`VALVEPLUG PASS 53/53`): pure
`valveOpenness`/`valveIsOpen`/flowing/transitional matrix + `snapPlugToWall`
flush offset; renderer wheel-rotation-differs + flow-segment-only-while-open +
flow-pulse + plug on/off emissive + layer gating; real-Planner `toggleValve`
dispatch (open_valve vs close_valve by state, switch.toggle, binary display-only,
allowControl refuse, unbound localState, view refuse / kiosk fire) + plug toggle.

### Projector fixture & screen bias lighting (home-theater arc)
`ProjectorFixture` (`Floor.projectors`, repairFloor + defaultFloor backfill `[]`) — a ceiling/shelf-mounted projector built via the camera-fixture recipe (free placement, no wall snap): tool `projector` (📽), `drawProjectors` (2D 📽 lens glyph + label; while PROJECTING a translucent **dashed throw wedge** toward the target screen — or along the `rotation` heading if none — the perpendicular half-spread at the screen ≈ `len/(2·throwRatio)`), `hitProjector`, drag kind `projector` (click-vs-drag: tiny move → `toggleItem`, real move → grid snap; **free placement, no wall snap** like a camera/safety sensor), sidebar `_section('projectors', …)` (bind via entity-picker domain `['media_player','switch','light']`, **screen picker dropdown** listing the floor's `isScreenKind` pieces (tv / wall_tv / both projector screens), height, rotation (shown only when no screen bound), throwRatio, beam color, lock, delete), 3D `_projGroup` + `updateProjectors(projectors, furniture, stateProvider)` under `_keyProjectors` (three-view: configRev + bound on/off state + `localState` + the aimed screen's plan geometry so the beam recomputes when the screen moves), visibility riding the **sensors** layer, raycast `userData.kind='projector'` → `toggleItem` (kiosk toggles session-only; view refuses). **Projecting** = `projectorProjecting(effectiveState?.state)` ('on'/'playing'); unbound pieces click-toggle `localState` (the "local control of unbound interactive objects" pattern). The 3D build (2026-08-09, user-requested "a body + show the orientation") = a real ceiling-mount assembly — ceiling plate + stem + 360×280×120 chassis + protruding 70r lens BARREL + status LED (green projecting / dim red idle), the WHOLE assembly yawed onto `projectorAim` (yaw from the SCENE delta — the scene mirrors X), every part click-tagged; the beam now originates at the barrel TIP (`LT`); 2D draws an ALWAYS-visible dim aim chevron (idle included; beam-tinted while projecting) under the glyph; while projecting, a translucent **light-frustum cone** from the lens (apex) to the aim point (base) + a soft additive **glow quad** on the screen face — both flat additive `MeshBasicMaterial` (the documented weather/fog exemption; `userData.outlineSkip`, NO inverted-hull shell; the cone carries `userData.dir` = the lens→screen unit vector as a test hook). **Aim math** is the pure `projectorAim(proj, screen|null)` (geometry.ts): screen present → its center (`screenCenterHeight(kind)`: wall_tv 1350 / tv 700 / projector_screen 1500 / projector_screen_ceiling 1400); else a heading-based default throw (`sin θ, cos θ` plan dir, distance = `throwRatio × PROJECTOR_DEFAULTS.reachImgW`). Bound projector entity ids are config-path in `_isSlowEntity` (scoped to the current floor). **Screen bias lighting**: `Furniture.biasLight?: { entityId?; color? }` on `tv`/`wall_tv` pieces — a bound light/switch `entityId` 'on' (else no entityId = AUTO while the TV itself plays/on) adds a soft **emissive halo plane BEHIND the screen** (proud toward the wall at +Z, larger than the panel — mind the coincident-face gotcha; `userData.biasHalo`, outline-skipped) in the config color (default warm white `#fff1d6`, `biasLightColor`), + a 2D halo-ring stroke around the footprint (`drawFurniture`). Bias state folds into three-view's `_keyFloor` appliance hash (`updateFloor` resolves `biasOn`/`biasColor` and passes them through `_buildFurniture`'s `opts`); the bias entity id is config-path too. Sidebar: a "Bias light" checkbox + color + optional entity bind on the tv/wall_tv furniture editor. Test page `test-pages/theater-test.html` (`THEATER PASS 31/31` — pure aim/throw/projecting helpers, projector body + beam-only-while-projecting + cone-aims-at-screen (dot ≈ 1) + cone-starts-at-lens-tip + glow overlay, unbound `localState` toggle, bias halo AUTO/entity/off/none). **Projection screens (2026-08-09, user-requested "behave like the tvs")**: FurnitureKinds `projector_screen` (wall — casing bar + dark frame + fabric face; in `HOUSE_MOUNTED_FURNITURE_KINDS` + physical.mjs `WALL_HUGGING_KINDS`) and `projector_screen_ceiling` (cassette + RETRACTABLE fabric: per-fixture eased drop blend `_screenDrop`/`_advanceScreenDrops` τ 0.6 s surviving rebuilds, target = `parseNowPlaying` non-null OR state on/playing/paused; the news/weather surface plane lives in `_nowPlayingGroup` under its own dirty key, so the advance drives its scale/Y/visibility from the same blend via recorded drop geometry), both cat `theater`, 2400×150×1600. **`SCREEN_SURFACE_KINDS`/`isScreenKind` (geometry.ts) replaced the hard-coded tv/wall_tv pair** at: the media click tag, `_tvsByRoom` (a theater screen IS the room's TV — watch_tv + dance), three-view's `screenData` gather (`_keyNowPlaying`), the 2D ♪/📰 line, the media dblclick binder, the sidebar Screen subsection + media bind row, and the projector screen picker; screens also joined the three-view APPLIANCE-STATE HASH predicate (`isScreenKind` — cat theater doesn't ride it, and the retract target needs the state in `_keyFloor`; the isSpeakerKind precedent). The four `biasLight` sites stay tv/wall_tv-LITERAL (a projection screen is passive fabric — nothing behind it to glow; negatively pinned). Nav = the wall_tv elevation≥300 exemption, asserted equal both directions. `projector_screen_ceiling` deliberately NOT house-mounted (an outdoor one follows the grade — flagged, noted follow-up). **Plush recliners (2026-08-09, user-requested)**: `theater_recliner_plush` (1100×1700) / `theater_loveseat_plush` (2300×1700, center console) / `recliner_row3_plush` (3300×1700), cat theater, leather 0x3e2723, seat 450, no `activity` (room-TV seated context) — ONE parametric builder (stacked inset arms, tufted back + headrest bolster, tilted extended footrest, straddling cupholders — fully-buried cylinders render as nothing, so they sit 32 mm in / 12 mm proud, both non-coplanar properties pinned) and ONE pure `plushReclinerLayout(kind, w, d)` (geometry.ts) feeding the 3D build, the SitSpot registration (1/2/3 spots — loveseat spots on cushions, never the console) and the 2D branch (resolve in mm, THEN scale to px — the helper has absolute mm clamps). The projector CARD moved to the toolbar Theater tab (`controlCardLike`, the flagpole idiom; removed from Controls & Sensors; sidebar TOOL_GROUPS untouched — grouping there is by device type). Tests: `theater-wave-test.html` (`THEATERWAVE PASS 199/199`), toolbar-test 97/97 (theater-tab card count DERIVED from FURNITURE_KINDS, projector-card presence + controls-tab negative).

### HVAC thermostat wall control fixture
`ThermostatFixture` (`Floor.thermostats`, repairFloor + defaultFloor backfill `[]`) — a wall-plate fixture bound to `climate.*`, built via the alarm-keypad recipe: tool `thermostat` (🌡), `drawThermostats` (2D plate with a **mode-colored screen band** (`hvacModeColor`: heat `#ff7043` / cool `#42a5f5` / heat_cool magenta / auto green / dry teal / fan_only grey / off dim) showing `cur°→target°`; while `hvac_action` is active it pulses (`performance.now()` alpha) + animates airflow arcs below the plate in the vent color), `hitThermostat`, drag kind `thermostat`, sidebar `_section('thermostats', …)` (bind via entity-picker domain `climate`, "Allow control" checkbox **default ON** (`allowControl !== false`), height, label, lock), 3D `_thermoGroup` + `updateThermostats` under `_keyThermo` (three-view: configRev + per-unit `mode|hvac_action|temps(bucketed 0.5°)|localTemp`), visibility riding the **sensors** layer, raycast `userData.kind='thermostat'`. Wall-snap: `snapThermostatToWall` (geometry.ts) — flush like a switch/alarm (offset `WALL_HALF + THERMO_PLATE_DEPTH_MM/2` = 63 mm), **no ganging**. Clicking (2D click-vs-drag + kiosk branch, 3D raycast) opens `<diorama-thermostat-modal>`: bound+`allowControl` → current/target temp with +/− steppers (single OR `target_temp_low/high` range), HVAC-mode buttons restricted to the entity's `hvac_modes`, fan/preset dropdowns gated on `supported_features` (`climateFeature`/`CLIMATE_FEATURE` bitmask) — setpoint taps are **optimistic + debounced ~400 ms** before the `climate.set_temperature` call (a pending tap is FLUSHED to the thermostat it was tapped on when the modal closes or `show()` switches units — never dropped (2026-09-26 review batch)); `climate.set_hvac_mode`/`set_fan_mode`/`set_preset_mode` fire immediately (all fire-and-forget). Bound view-only → readout only; unbound → local demo (`localState` mode + `localTemp` setpoint; single-setpoint only). View mode never opens it; kiosk opens it. **Planner dispatch**: `setThermostatMode`/`setThermostatTemp(id, temp[, low, high])`/`setThermostatFanMode`/`setThermostatPresetMode` — bound+allowControl → real service calls, unbound → mutate localState/localTemp + save (no-op outside edit → kiosk session-only) + emitConfig; **all refuse in view mode**. Bound climate ids are config-path in `_isSlowEntity` (scoped to the current floor). **Vent airflow** (the headline effect — `hvacAirflow(mode, action)` resolves `heat`/`cool`/`fan`/null; action wins, mode is the fallback for integrations w/o `hvac_action` + unbound demo): a slatted wall vent below the plate glows in the vent color (`HVAC_VENT_COLORS`) and, while airflow is active, emits ONE small `THREE.Points` cloud (~26 pts, `PointsMaterial` — the documented toon-factory exemption; shared `_ventTex` built once, disposed only in `destroy()`) built under `_keyThermo` and advanced every frame by `_advanceVents(dt)` from `_animate` — **zero allocation**: mutate the position buffer in place, recycling each particle at the vent origin once `life > _VENT_LIFE`. Heat rises + flares, cool sinks + spreads, fan blows straight out. `_ventClouds` is reset in `clearTransientGroups` (floor switch) so `_advanceVents` never iterates freed geometry. Colors + feature bitmask + `clampSetpoint` (shared modal stepper math) live in geometry.ts (pure, 2D+3D+modal). Test page `test-pages/thermostat-test.html` (`THERMO PASS 73/73`).

### Action buttons (Display & Controls arc, batch DC-B)
`ActionButton` (`Floor.actionButtons`, repairFloor + defaultFloor backfill `[]`) — a generic "any-action" button (wall plate / table / floor puck) that DISPATCHES a configurable HA service; NOT an entity to bind but a dispatcher UI. Canvas-fixture recipe: tool `action` (🔘), `drawActionButtons` (2D rounded plate + accent-colored circular cap + glyph + label; press flash = cap shrink 15 % ≤300 ms then expanding ring pulse ≤800 ms, read from `Planner.actionPressFx`; steady glow while a bound `script.*` is `on`), `hitActionButton` (square half-extent from `actionButtonHalfPx`, drawn last frame), drag kind `action`, sidebar `_section('actions', …)` (action-kind dropdown, per-kind target picker, custom domain/service + JSON service-data with inline validation, glyph/color, wallMount + confirm toggles, Test button, lock), 3D `_actionGroup` + `updateActionButtons` under `_keyActions` (three-view; configRev + fixture list + bound-script running state) with raycast `userData.kind='action'`, **rides the `switches` layer** (2D `drawAll` gate + 3D `setLayerVisibility`). Wall-snap `snapActionButtonToWall` (geometry.ts) — flush like a switch/alarm (offset 65 mm), **no ganging**; `wallMount:false` = free table/floor puck (3D pedestal + blob shadow, plate faces up). **Dispatch** `Planner.fireAction(btn, skipConfirm?)` (research §2.1 table): `button_press`→`<button|input_button>.press`, `scene`→`scene.turn_on`, `script`→`script.turn_on`, `automation_trigger`→`automation.trigger`, `toggle`→`toggleEntity` (domain-aware + `homeassistant.toggle` fallback), `custom`→chosen `domain.service` with optional entity target + parsed `serviceData` JSON. Fire-and-forget try/catch; **view refuses, kiosk fires** (like alarm/lock/robot — "no write-back" is Diorama's own store); `confirm` → browser `confirm()` (edit+kiosk; the sidebar Test button + `skipConfirm` bypass it); unbound non-custom → flip `localState 'on'` for a standalone pulse. No `save()`/`emitConfig()` on fire (nothing persisted mutates); `actionPressFx` is runtime-only (pruned >900 ms) — 2D reads it directly, 3D `advanceActionButtons` eases the cap depress + emissive pulse per-frame from a renderer press-time map three-view syncs (`syncActionPresses` each tick; `pressActionButton` on 3D click). Bound target ids are config-path in `_isSlowEntity` (scoped to the current floor). **Double-fire cooldown**: `fireAction` has a per-button ~500 ms cooldown (`_actionCooldownAt`, `performance.now()`) armed only once committed to fire (a cancelled confirm never arms it) — the 700 ms synthetic-click de-dupe only covers the 2D canvas layer, so the 3D-raycast + sidebar-Test + 2D-click paths could otherwise each dispatch the same press (asserted in `action-button-test.html`). **Last-fired affordance**: the sidebar action row shows a dim "fired N ago" line from `actionLastFired(st)` (geometry.ts, pure) — scene/button/input_button state IS the last-activation timestamp; script/automation carry `attributes.last_triggered`; relative-time via `relTimeText`; re-renders on the config channel (ids already config-path). **Recent-trigger bubble tier**: a press feeds the thought-bubble trigger tier as kind `action_button` (`BUBBLE_POOL_TRIGGER.action_button` = ✨💡🎬👍) — three-view's `_recentTrigs` scan reads `Planner.actionPressFx`, de-dupes on the press timestamp (`_actionTrigAt`, cleared on floor switch), and pushes one 45 s entry per press at the button's world x/y so nearby avatars react. Test page `action-button-test.html` (`ACTIONBTN PASS 32/32`).

### Vehicle, EV charging & mailbox (phase 1b)
Three state-driven `FurnitureKind`s riding the existing furniture pipeline
(types → `FURNITURE_KINDS` → `drawFurniturePrimitiveLocal` → `_buildFurniture`
→ appliance-state hash), all item-level bindings (no `repairFloor`), all bound
ids config-path in `_isSlowEntity` (the dedicated fields; the car's presence
`entity_id` stays live-path like other furniture — the hash reads it each tick).
The **`vehicle` cat** (new; `furnitureCat` optgroup "Vehicle / garage") groups
`car` + `ev_charger`; `mailbox` rides the **`outdoor`** cat.
- **Garage-bay vehicle** (`car`, ~1850×4800×1450): `isVehicleKind`. Binds a
  binary_sensor **presence** via the generic `entity_id` (picker domain
  `binary_sensor`). Bound + state ≠ `'on'` → renders **GHOSTED** (3D:
  translucent 0.15 — transparent materials auto-skip outline shells + the blob
  shadow is suppressed; 2D: dim dashed outline + "away" caption). Bound-on OR
  **unbound** → solid (unbound cars are plain furniture, never ghosted). 3D:
  body + cabin + dark glass band + 4 wheels + emissive head/tail light hints.
  Cars are NOT raycast-clickable (tagged with `fixtureId` only, no `userData.kind`).
- **EV charging status** (`Furniture.evCharger?: {statusEntity?; powerEntity?}`
  on `car` + the small `ev_charger` post fixture ~350×250×1200): status resolved
  by the pure **`evStatusOf(state)`** (geometry.ts) mapping ANY vendor's state
  STRING defensively (design around the common shape, never one vendor's ids —
  see `docs/research/ev-charger.md`): `charging` (green pulse) / `full` (steady
  green) / `error` (red) / `idle` (dim slate) via `EV_STATUS_COLORS`/`evStatusColor`.
  The `ev_charger` fixture shows a state-colored port LED + hanging cable hint.
  `carChargeState(car, furniture, stateOf)` (shared 2D+3D, geometry.ts) resolves
  whether a car should show a charge indicator: its OWN `evCharger` binding
  charging OR any charger piece within `EV_CAR_RANGE_MM` (1500) charging → a 2D
  bolt (+SoC % from a battery attr via `evChargePercent`, or kW) + a 3D emissive
  green **port glow** on the car. Charging ports (car + charger LED) register in
  `_evPulses`, pulsed per frame by `_advanceEvPulses` (fireplace-flicker idiom;
  reset each `updateFloor` like `_speakerPulses`).
- **Mail/packages badge** (`Furniture.mailCount?: {countEntity?; flagEntity?}` on
  `mailbox` — **rebuilt 2026-08-01 from reference photos** as a Gibraltar-style
  tunnel box, defaults 220×520×1150 near-black `0x23272b`): `countEntity`
  (Mail-and-Packages numeric sensor) > 0 → floating count badge ONLY (2D chip +
  3D `_makeTextSprite`, freed by the `_floorGroup` `_disposeSpriteMaps`
  pairing); `flagEntity` (binary_sensor, "outgoing mail") `'on'` raises the
  FLAG; **nothing opens the door** (permanently closed) — and the 2D resolver in
  `drawFurniture` now mirrors this exactly (it used to swap the two bindings:
  count raised the 2D flag, flagEntity "opened" the 2D lid — a real 2D/3D
  divergence, fixed). **Click-to-toggle (2026-08-01, user-reported)**: the 3D
  group is tagged `kind:'media'` (+`_mediaClickables`, the bin recipe) and the
  2D `binClick` branch + kiosk click include the mailbox, so a click →
  `toggleItem` flips `localState`, which raises/lowers the flag on an UNBOUND
  mailbox — both resolvers fall back `flagEntity ? sensor : localState==='on'`
  (a bound flag sensor stays authoritative; the local flip is then inert); 3D
  dblclick is a deliberate no-op (bindings live on `mailCount` in the
  sidebar's `_mailboxRows`, not `entity_id`). Zero/unbound with no localState
  = flag down, no badge. **Body**: wooden post
  + platform board + tunnel (rect shell + half-cyl arch, crest at HT, arch
  radius W/2), flush arched REAR cap, full arched front DOOR panel proud ~7 mm
  (rect + arch both at 0.94× so the tangent is consistent), latch tab standing
  ~22 mm ABOVE the crest, and a letters-only "U.S. MAIL" canvas decal plane on
  the door (`userData.textPlane` + `outlineSkip`, flat `MeshBasicMaterial` —
  documented `_mat()` exemption). **Flag geometry (2026-08-01,
  reference-photo-corrected in TWO passes — supersedes the 2026-07-30 spec AND
  the first rebuild, both of which had it wrong)**: the flag hangs off
  builder-local **−X**, which renders at WORLD +X — the box's LEFT as you face
  the door, the photographed side. **Chirality trap (documented at both code
  sites — do not "fix" one of them)**: the 3D scene mirrors X (`_w` =
  `fw/2 − wx` + the negated group yaw), so 3D builder-local −X and the 2D
  glyph's plan-local **+x** are the SAME physical flank; matching local signs
  across the two files puts the flag on OPPOSITE sides. Pivot at
  `(−(W/2+8), bodyBase + BH·0.45, −L·0.26)` (mid-body height, a quarter back
  from the front); arm authored along local **+Z** (REARWARD) = the DOWN pose
  — a SINGLE flag-head rectangle (long-axis ALONG the arm; **no step box** —
  user-directed, the stepped ⚑ silhouette read as a stray block between staff
  and flag, negative-pinned) at the far/rear end, hanging **BELOW the arm
  line**
  (**user-dialed 2026-08-01 over two corrections: "rotate 180° about X", then
  "180° about Y" = about the arm's own long axis — head-above-arm was the
  unwanted extra flip; both pinned in the test**); UP = `rotation.x = −π/2`
  (`Rx(−90°)` maps +Z→+Y: arm vertical near the front, the head is the TOP
  section, clearing the crest by ~100 mm at defaults, the below-arm offset
  becoming a slight REARWARD lean over the box). `_advanceMailFlags` writes
  `rotation.x = −(π/2)·blend` (τ 0.25 s, keyed by fixture id). The paddle is
  thin in X and X is the only rotation axis, so the paddle plane stays
  PARALLEL to the side in every pose by construction; red `0xe53935` in BOTH
  poses. 2D plan glyph matches on the same visual flank (+x): DOWN = red
  arm+paddle from the quarter-back pivot toward the REAR edge; UP =
  foreshortened bright paddle blob at the pivot. Tags
  `userData.mailFlagArm`/`mailFlagPaddle` (head box only).
- **Hash + keys**: three-view's appliance-state hash predicate widened to
  `isVehicleKind || ev_charger || mailbox || evCharger || mailCount`; it folds
  the car presence (`on`), ev status+power bucket, and mail count+flag states so
  `_keyFloor` rebuilds the whole floor on any change (which also refreshes an
  adjacent car's indicator when a charger's status flips). Sidebar: car gets the
  generic bind row (binary_sensor); car+ev_charger get `_evChargerRows`; mailbox
  gets `_mailboxRows`. Test page `vehicle-mail-test.html` (`VEHICLEMAIL PASS 57/57`).

### Alert center & beacons (Alert Center feature — see `docs/research/log-events-alerting.md`)
Surfaces HA's "needs a human's attention" streams (persistent notifications +
the Repairs issue registry) into the panel. Pure normalization lives in
**`src/alerts.ts`** (three.js-FREE, deterministic, testable — same shape as
weather.ts/geo.ts): the `PanelAlert {id, source, severity, title, message?,
createdAt, dismissible, domain?/issueId?/notificationId?/learnMoreUrl?}` shape,
`buildAlertFeed(notifications, repairs, cfg)` (per-source toggles, Repairs
severity floor, sorted most-severe-then-newest), the severity ladder
(`info<warning<error<critical`, `severityRank`/`SEVERITY_COLOR`),
`classifyNotificationSeverity` (heuristic — persistent_notification has NO
severity, inferred from title/message substrings, APPROXIMATE by design),
`repairSeverity`, `worstSeverity`/`unreadCount`, `alertCenterEnabled`/
`alertBellVisible`, plus the placeable beacon's state resolution
(`alertBeaconState`/`ALERT_STATE_COLORS`/`alertBeaconAlarming`/`isAlertDomain`).

- **HaApi additions** (all three clients + LocalApi inert): `subscribePersistentNotifications(cb)`
  (WS `persistent_notification/subscribe` — non-admin-safe, pushes a `current`
  snapshot then add/update/remove deltas keyed by id; resolves to an unsubscribe
  handle, never throws), `listRepairsIssues()` (WS `repairs/list_issues` —
  **admin-only**; catch → `[]` so a non-admin kiosk degrades to no repairs),
  `ignoreRepairsIssue(domain, issueId, ignore)` (WS `repairs/ignore_issue`).
  `normalizeRepairs` (shared in ha-client.ts) maps `dismissed_version` →
  `ignored`. Notification dismiss rides the existing `callService`
  (`persistent_notification.dismiss`) — no new HaApi method. Repairs have **no
  push** — polled on `Planner.ALERT_REPAIRS_POLL_MS` (3 min), same idiom as the
  Open-Meteo poll.
- **Store.alerts** (`AlertsConfig`, optional/opt-out, in `_loadFromHa`'s explicit
  field list): `enabled?` (absent = on), `showPersistentNotifications?`/
  `showRepairs?` (default true), `minRepairSeverity?` (default 'warning'),
  `showInKiosk?` (default false — §7: Repairs/notification text can be
  instance-specific, so the bell is edit-only unless opted into kiosk/view).
  **It was MISSING from `_normalizeStore`'s list until the (2026-09-26 review batch)** — the whole
  block silently reset on every load / undo / config switch / import.
- **Planner** (runtime-only, mirrors weatherNow/blePeople): `notifications`
  (kept live by the subscription — a Map maintained from the deltas, `emitConfig`
  on each change → the bell pulses), `repairIssues` (polled), the derived
  `alertFeed` getter, `setAlertsConfig(mut)`, `dismissAlert(a)` (routes by source;
  view mode refuses; optimistic local removal), `acknowledgeAlertBeacon(b)`
  (bound alert.* → `alert.turn_off` = ACKNOWLEDGE when active; bound
  binary_sensor = display-only; unbound → `toggleItem` demo flip). Collectors
  start one-time on the first full state load (auth done, states arrived — same
  hook as `_weatherInited`) via `_reconfigureAlertCenter`; re-run on
  `_applyLoadedStore` + `setAlertsConfig`; `_stopAlertCenter` tears the
  subscription + poll down when disabled.
- **Global Alert Center UI** (`<diorama-alert-center>`, light-DOM, self-contained
  like the weather chip): a topbar 🔔 bell + severity/unread badge that opens a
  screen-space dropdown of severity-tinted alert rows (relative time, per-source
  Dismiss/Ignore, "view in Repairs →" deep-link). A new unread alert PULSES the
  bell (CSS keyframe injected once). "Seen" ids are client-local
  (`localStorage['diorama:alerts:seen']`, never HA). Visibility via
  `alertBellVisible` (edit always; kiosk/view only with `showInKiosk`; hidden
  offline). Mounted in `topbar.ts` next to the conn pill. Settings ▸ Integrations
  gains an "Alert Center" block (per-source toggles + severity floor +
  showInKiosk). **Deferred (noted, not built): the separate bottom-right toast
  tray and the recent-trigger thought-bubble tie-in** (§4.1) — the bell+badge+
  drawer is the authoritative core; the bubble hook touches three-view._tickOnce
  (owned by a concurrent surface).
- **Alert Beacon fixture** (`AlertBeacon`, `Floor.alertBeacons`, repairFloor +
  defaultFloor backfill `[]`) — a near-clone of the Safety Sensor recipe (ceiling
  puck, free placement, no wall snap; rides the `sensors` layer). Tool
  `alertbeacon` (🔔), drag/userData kind `alert`. Bind an `alert.*` (ideal —
  three-state acknowledge) or ANY binary_sensor (§4.2, NOT domain-locked). 2D
  `drawAlertBeacons` + `hitAlertBeacon`; 3D `_alertGroup` + `updateAlertBeacons`
  (disc + LED + expanding rings while ACTIVE) under three-view's `_keyAlert`
  (configRev + per-beacon resolved state, **forced every frame while any beacon
  is active** — the safety/fireplace idiom). State via
  `effectiveState → alertBeaconState`: alert.* `on`→active (pulsing red), `off`→
  ack (steady amber), else idle (dim); binary_sensor only on(active)/off(idle).
  Clicking (2D click-vs-drag + kiosk + 3D raycast `userData.kind==='alert'`) →
  `acknowledgeAlertBeacon`. **Delta vs the task brief**: the doc (§4.2) binds an
  ENTITY (like the Safety Sensor), not a global-feed pattern-matching rule — the
  beacon is entity-bound, so "rule matching" reduces to entity-state resolution.
- **Explicitly NOT built** (§4.3): no beacon for system_log (no room association)
  or logbook (a query, not a live alert); those stay out of the scene.
- Test page `test-pages/alert-center-test.html` (`ALERTCENTER PASS 71/71`) —
  bundles the pure `alerts.ts` (feed/severity/floor/badge/beacon-state matrices)
  + the REAL Planner over an in-page fake HaApi (collector subscription snapshot/
  add/remove deltas, repairs poll, dismiss round-trips, view-mode refusal, beacon
  acknowledge routing). Build: two `esbuild --bundle` bundles like config-test.

### Sun-tracking solar panel fixture (2026-08-05, user-requested)
`SolarPanel` (`Floor.solarPanels`, repairFloor + defaultFloor backfill `[]`;
tool `solar` ☀️ in TOOLS + TOOL_GROUPS "Devices & sensors"; free placement,
grid-snap drag, standard delete/identify/lock/translate/rotate coverage;
display-only — nothing to toggle, no raycast kind tag): a motorized ground
panel that AIMS AT THE SUN. **Pure module `src/solar.ts`** (ZERO imports, the
geo.ts idiom, shared app graph + renderer chunk): `compassToPlanDeg`/
`sunAzimuthPlanDeg`/`sunElevationDeg` — **three-view's `_weatherFxState` sun
read now DELEGATES to these** (byte-equivalent, golden-pinned), so the W3
`sunPosition` scene light and the panel agree BY CONSTRUCTION;
`sunPlanFromClock(nowMs, θ)` deterministic local-clock fallback (rise 06:00
east, set 18:00 west, 60° peak; sine goes negative at night — parking needs
no special case); `resolveSunPlan` → `{sun, source: 'entity'|'clock'}`;
`solarAim(az, elev, baseRot)` → `{yawDeg, tiltDeg, parked}` with **tilt =
clamp(90 − elev, 10, 75)** (panel-normal elevation = sun elevation;
`SOLAR_PARK_TILT` 10 near-horizontal stow at base yaw when elev ≤ 0).
`rotation` is a BASE yaw the tracking composes onto. **3D** `_solarGroup` +
`updateSolarPanels(panels, stateProvider, sunAz, sunElev, uvIndex)`: footing
+ post + YXZ head (`rotation.y = −yaw·π/180`, `rotation.x = tilt·π/180`,
test hooks `userData.solarHead/yawDeg/tiltDeg/parked`); PV face + cell grid
are flat `MeshBasicMaterial` (documented `_mat()` exemption — toon bands
read as artifacts on dark glass); 4 frame rails tinted/emissive by
`weather.ts uvBand` (the SAME WHO ladder as the chip's UV row,
`userData.solarUvColor` hook); power bead glows `powerGlowScale(|W|)`,
AMBER on a negative reading (grid draw vs generation); grade-following via
`_itemGroundY`. **NO advance loop** — aim is built into the mesh under
`_keySolar` = `configRev | floorId | sensors layer | 3°-bucketed az:elev |
uvBand | per-panel(id:x:y:rot:hidden:100 W bucket)` (sun moves <1°/4 min ⇒
a rebuild every ~12 min). `powerEntity` stays LIVE-path (chatty — the
plug/furniture precedent; key folds the bucket per tick). **2D**
`drawSolarPanels` (sensors layer): aim-rotated rect with depth foreshortened
by cos(tilt), UV-band frame stroke, W chip (amber negative), sun arrow out
the face, dimmed arrow-less when parked. Sidebar `_section('solar', …)`:
label, base rotation, power bind, live aimed-az/tilt readout + a clock-
fallback note (or a "demo sun" note — the DEMO weather source's authored
sun overrides the panel aim in 2D, 3D and the readout; see "Demo source"
under Weather core), lock, delete. **Per-axis tracking switches + sun-position
display (2026-08-07, user-requested mid-aim-investigation)**: `SolarPanel.trackAzimuth?`/
`trackTilt?` (absent = true) + `fixedAzimuthDeg?` (COMPASS, default `SOLAR_FIXED_AZIMUTH_DEG`
180) / `fixedTiltDeg?` (default 35, clamped) + `showSun?` (absent = false) — all item-level.
The ONE compass→plan mapping is the pure `solarTrackOpts(sp, thetaRad)` (solar.ts —
returns `undefined` when both axes track = the byte-identical fast path; `== null`
treated as absent, `Number(null)===0` trap pinned), consumed by `solarAim`'s optional
trailing opts at all three call sites (3D via three-view's `solTheta` → `updateSolarPanels`'
trailing `thetaRad = 0`, 2D, sidebar). **Park rule**: `parked = !sunUp && (trackAzimuth ||
trackTilt)` — a fully-fixed mount NEVER parks (nothing to stow); a panel with ≥1 live axis
parks that axis (tilt → SOLAR_PARK_TILT, yaw → base) while the frozen axis HOLDS.
`showSun` builds an amber sun RAY + bead as a `_solarGroup`-level SIBLING of the head
(deliberately NOT a child — inheriting the head pose could never show a mis-aim, the whole
diagnostic; hooks `userData.solarSunRay {azDeg, elevDeg}`/`solarSunBead`; flat MeshBasic
exemption) + a 2D dotted sun ray + glyph distinct from the panel-aim arrow. Sidebar: the
two Track checkboxes (unchecking reveals the fixed input), "Show sun position", and a
**Sun row in COMPASS degrees** (`plan az + θ` — directly comparable to `sun.sun`'s own
attributes) with the entity/clock/demo source note; defaults stored ABSENT. `_keySolar`
folds θ + per-panel track/fixed/showSun terms. Test `solar-test.html`
(`SOLAR PASS 206/206`, §9 = the demo-sun override pins; the 2D arrow DIRECTION is pixel-pinned (2026-08-07 — a user aim report found presence-only coverage; az 117.67 → arrow centroid 117.67° screen-CW from up)).
NB the identify callout paints over everything — 2D pixel-measuring tests
must clear `identifyFx` first (this bit the solar test).

### Yard flagpole fixture & ground light kinds
- **Flagpole** (`FlagpoleFixture`, `Floor.flagpoles`, repairFloor + defaultFloor backfill `[]`; tool `flagpole` 🚩, free placement, no wall snap): a tapered two-cylinder pole + gold finial + a waving cloth flag. The flag design comes from the **pure flag library `src/flags.ts`** (`FLAG_PAINTERS: Record<id, {label, dominant, paint(g,w,h)}>` — canvas painters, ZERO three.js; 16 flags incl. country + novelty; default `usa`). 3D `_flagpoleGroup` + `updateFlagpoles(list, stateProvider, windRad, windKmh)` under three-view `_keyFlagpoles` (configRev + windBucket + per-pole flag/height/halfMast/bucketed-hoist); rides the **`furniture`** layer (yard decor). Flag = ONE `DoubleSide` flat `MeshBasicMaterial` mesh + ONE `CanvasTexture`, hoist edge on the pole (NOT the sky-banner two-FrontSide-planes technique — rotating a hoist-anchored plane π swung the back face to the pole's other side; the back face reads mirrored, accepted), rippled per-frame in `_advanceFlagpoles` (in-place vertex displacement, the `_animateBedCover` idiom; zero alloc, NO per-frame `computeVertexNormals` — an unlit material needs none) with an eased hoist blend (appliance-door idiom, survives rebuilds) + a slight eased wind yaw. Per-flag CanvasTextures cached in `_flagTexCache`, disposed only in `destroy()`. **Hoist fraction** (1 full / 0.5 half / 0 down) via pure `flagpoleHoistFraction(fp, st)` (geometry.ts): bound `entityId` (sensor/number percent 0..100, or cover.* position) → else `halfMast` → else full; entity is config-path in `_isSlowEntity`. Display-only (no click-to-toggle). Wind is reached cheaply from the same `_weatherFxState` (`windBearingPlanRad`/`windKmh`) that feeds bg-text — no new plumbing (0 / no yaw when no weather source). 2D `drawFlagpoles` (furniture layer): base dot + pole + waving-flag glyph tinted by the flag `dominant` + ½ half-mast mark. **Adding a flag = one painter + one `FLAG_PAINTERS` entry, nothing else** — see `docs/FLAGS.md`. Test page `test-pages/flagpole-test.html` (`FLAGPOLE PASS 53/53`).
- **Ground `LightIconKind`s** `inground` (⤒) + `ground_spot` (⟰): `inground` = recessed flush trim ring + emissive lens beaming UP (widening translucent cone, apex at ground) + a TIGHT glow ring around the lens INSTEAD of the standard floor pool (both in the pool-skip list, like sconce). `ground_spot` = a stake + aimable head using `lightRotation` (azimuth) + the NEW `Light.tilt?` (deg above horizon, default 35, clamp 5..85 via `lightTilt`; sidebar slider shown only for this kind) → a focused beam cone (carries `userData.dir` = world aim [fdx·cosT, sinT, fdz·cosT]) + an elongated ground pool ellipse offset along the azimuth by throw = `lr/tan(tilt)` (low tilt → long throw; `userData.poolOffset` test hook). `Light.tilt` rides `_keyLights` via configRev.

### Yard arc: ground coverings, outdoor objects, grid layer (batch K)
- **Ground areas** (`Floor.groundAreas`, repairFloor backfill; `GroundKind` grass/rock/concrete/blacktop/mulch/sand/water): polygon paint on the ground plane. Draw latch `drawingGroundArea` (PARALLEL field mirroring `drawingPresenceZone` — the codebase convention is parallel latch fields, not a shared-kind refactor), `ground` tool, `groundVert` vertex drag, low-priority hit-testing (after ALL item hits — paint never swallows fixture clicks). 3D: `updateGroundAreas` — one ShapeGeometry patch per area at **y=4** with procedural `_groundTexture(kind)` toon textures (`_groundTexCache`, disposed only in destroy; `_texCache` disposal was also added there); water = opacity 0.85. Blob shadows (transparent, y=8) always paint over patches. 2D: flat kind-colored fills right after the floor. Own layer key `ground` (absent = on); NON-nav (paint only). Note: like presence zones, a big area captures select-mode left-clicks — hide the layer to click through.

**Ground-stack depth layering (2026-08-06, user-reported "banding" on the zoo-grounds plan — the coincident-face gotcha at PLAN scale)**: areas painted OVER other areas at the same elevation all landed at exactly y=4 — literally ZERO depth separation, so the rasteriser interleaved them per pixel along triangulation diagonals (dark hatched wedges sweeping the whole yard; worst on plans that layer paint — zoo 19 areas, garden-center 10). NOT a precision shortfall you can nudge away: one depth-buffer LSB at the stock frustum (near 10 / far 150000) at ~24 m camera distance is ≈3 mm — the same order as the entire 2/4/6/8 mm ground stack, so world-space y-nudges small enough to preserve the stack cannot resolve. Fix is **polygonOffset by nesting level**: `groundDepthLevels(areas)` (level = 1 + max level of earlier same-elevation bbox-OVERLAPPING areas, strict bounds so seam-to-seam neighbours share a level; whole library max depth 3) → `groundDepthOffset(level)` = negative polygonOffset (factor AND units — units-only failed AT THE MAGNITUDE TRIED (−1/−2 per level; re-measured 2026-08-06 with a two-pose temporal probe: −8/level resolves ties at normal elevations but sits ~3× the noise floor at grazing el 8 and degrades under the neighborhood-widened frustum — the slope-scaled factor is load-bearing). Deterministic `renderOrder` painter-ordering is NOT a substitute: depthFunc is already LessEqualDepth, and per-pixel interpolation jitter between differently-triangulated coplanar polys makes the later polygon fail the depth TEST (measured 6.4% static error) — draw order cannot fix a test failure. Verified TEMPORALLY as well as statically (2026-08-06, user-reported 'flashing when moving the camera' — the depth fix was NOT the cause, it IMPROVED moving-camera stability 9.6×–79× across an 18-azimuth orbit and holds at the flights/neighborhood-widened frustum where the pre-fix state was ~2.5× worse; the observed flashing localized to the WALL-CUTAWAY cross-fade — masks showed every flipping pixel on wall faces, none on ground, and disabling wallCutaway cut the user-plan pixel churn 73×): terrain-test §M pins a 0.02° two-pose ground-region agreement (0.028% changed with the fix vs 7.2% without, negative-controlled) on each patch + its skirt, clamped `GROUND_DEPTH_LEVELS` 8; level 0 = no offset (single-area floors byte-identical). Two same-stack co-fighters fixed alongside: the MOTION-sensor coverage cone base sat at y=0 exactly coplanar with the slab → both coverage decals now share `COVERAGE_DECAL_Y = 12` (was already the mmWave wedge's literal); LIGHT floor pools sat at y=3, 1 mm UNDER ground paint → `LIGHT_POOL_Y = 7` + `LIGHT_POOL_DEPTH_BIAS` polygonOffset (deliberate behavior change: outdoor lamp pools now wash OVER painted ground/rugs, matching the 2D paint order which always drew lights after ground). Verified clean at the stock AND ceiling-widened frustum (near 900 / far 13.5e6). Known LATENT sibling (deferred, no repro): `yardFill` (y = 2+gl) is exactly coplanar with the neighborhood overlay's water layer (y=2 in the grade-offset group) — same bug class if both are ever run together. Moved pins: firepit B5 + terrain H7/H7b pool-y 3→7 (the invariants those tests guard are unchanged).

**Vertex insert & whole-shape drags (2026-08-01, user-requested "how do I add a point / drag all the points together")**: every polyline/polygon with vertex-drag machinery gets midpoint **INSERT handles** when editable (edit+Select, `insertHandlesEnabled`; dim "+", 0.7× the real-handle hit radius, edges <24 px screen skipped; pure `midpointHandles(pts, closed, minLenMm)` + `VertexInsertHandle` in geometry.ts; painter `drawInsertHandles`; hit fns `hit*Insert` run AFTER their real-vertex test so a real vertex always wins) — mousedown SPLICES the vertex and starts the ordinary vertex drag (release = one undo step; no save at insert). Coverage: walls (every unlocked wall, N−1 open-polyline handles; spliced vert rides `resolveWallPoint` + release weld), ground (active area, 20-cap), path-backed ground (CENTERLINE handles, 40-cap, regen live), pool (20), void (12 — at-cap shows nothing), pzone (uncapped); rulers/LD2450 zones out of scope. **Whole-shape body drags** `groundMove`/`pzoneMove`/`poolMove`/`voidMove` (+ walls' pre-existing move): first body press SELECTS (contract unchanged), a press on the ALREADY-selected body translates EVERY point by one `snap(delta, 10)` (shape bit-rigid; off-grid outlines preserved; wallMove keeps its raw delta — pre-existing); path-backed translates the centerline + regens live; locked refuses; release = one undo step; NOT in `alignCandidates` or `liveDimChips` (move drags get no chip); a press on a selected body sets `p.drag` so the following click is swallowed by `dragJustEnded` (standard draggable contract — the flight-card/Valetudo low-priority click consumers already tolerate it). Test `vertex-insert-test.html` (`VERTEXINSERT PASS 110/110`).
- **Ground grid**: the 3D backdrop is a single `THREE.GridHelper` on `_scene`, previously visible iff no bg image. Now `(layers.grid !== false) && !bgVisible` — gated in updateFloor (cached `_bgVisibleNow`) AND reapplied per tick in setLayerVisibility; `layers.grid` in `_keyFloor`; sidebar layer "3D grid". There is NO 2D plan grid (nothing to gate).
- **Outdoor FurnitureKinds** (`outdoor` cat — the optgroup label entry was also missing and is now added, surfacing the bins too; NB 2026-08-09: `tree`/`pine_tree`/`bush`/`flower_bed` + the five 2026-07-28 tree species MOVED to the `plants` cat — see the furniture-cat paragraph): `bird_bath`, `fountain` (static translucent water column — no particles v1), `swingset`, `lawn_chair` (`seat: 380` — real SitSpot, avatars sit outdoors), `picnic_table` (plain `surface` + `activity: eat_at_table`, NO seat — a centered SitSpot would land on the tabletop; sit at it via lawn_chairs). Standard blob shadows + outlines. Test page `yard-test.html` (YARD PASS 4/4).
- **Tree species + adjustable height (2026-07-28)**: five more tree kinds (cat `plants` since 2026-08-09) — `oak_tree` (thick trunk, 4-lobe canopy), `birch_tree` (white trunk + band rings, airy light-green clumps), `palm_tree` (curved 3-segment trunk — BASE segment vertical so it sits flat — 7 fan fronds + spear), `willow_tree` (squashed dome + 8 hanging drapes), `spruce_tree` (5 stacked blue-green cones, tier offset DERIVED so the tip lands on HT at any height). All authored as PROPORTIONS of (W, D, HT); `TREE_KINDS`/`isTreeKind` (geometry.ts — a NEW tree kind needs membership there to get the height override) + `treeHeightMm(fu, defHt)` (honours `Furniture.ht` on tree kinds only, clamp 1000–15000). **`Furniture.ht` is now a SHARED per-piece field with two DISJOINT consumers** — `stairsRiseMm` (stairs family) and `treeHeightMm` (tree kinds); every other kind still reads `def.ht`. Sidebar "Height (mm)" row on tree kinds (stairs "Rise (mm)" pattern, same slot, disjoint gates). Legacy `tree`/`pine_tree` are refactor-pinned byte-identical at defaults (goldens in tree-test §E; `tree` is AFFINE in HT — crown rises 0.42·Δ; `pine_tree` crown = 1.04·HT); canopy radius capped by `span·0.85` (fronds `py·0.9`) so a squat wide tree never sinks lobes under the lawn. Test `tree-test.html` (`TREE PASS 74/74`).

### Terraced terrain & yard fill (batch T1) + fences & gates (batch T2)
Design `docs/DESIGN-terrain.md`; research `docs/research/terrain-enhancements.md`.
- **Terraces**: `GroundArea.elevationMm?` (item-level, absent = 0 = flat) — the
  top patch builds at `elevationMm + 4` plus a per-edge quad-strip **skirt ring**
  down to `groundAreaSkirtBase(area, all)` (geometry.ts, pure — the elevation of
  the ENCLOSING tier: the smallest strictly-larger containing polygon, any
  elevation sign; nested tiers stack correctly, and a raised pad inside a sunken
  tier skirts down to that lawn instead of clamping at 0).
  Skirts are ANGLED (base out-flared `|Δh|×1.5`) for grass/mulch/sand, VERTICAL
  for rock/concrete/blacktop/water; same `_mat()`/`_groundTexture`; `outlineSkip`;
  concave self-intersection is an accepted v1 artifact. Hills = hand-nested
  polygons (no auto offsetting). **Nav**: `updateFloor` (which owns `_terrain`)
  registers each non-zero area top as `_terrain` kind `'terrace'` carrying its
  real polygon (bbox pre-filter + point-in-polygon), and `_groundYAt`'s flat-top
  branch includes it — avatars/blob shadows/ROBOT RIGS (now re-grounded via
  `_groundYAt` in `updateRobotRigs`) ride terrace tops; no slope walking (the
  stairs/riser precedent). GroundAreas still never block nav. 2D: inset
  lighter/darker contour ring + selected `±N mm` caption. Sidebar elevation input.
- **Yard fill**: `Floor.yardFill?: GroundKind` (optional pass-through, no
  repairFloor) — opt-in underlay patch at y=2 (2D analog) covering the floor rect
  MINUS closed wall loops (earcut holes), under user paint at y=4; "Yard fill"
  dropdown in the Floors section. `_keyGround` folds yardFill + floor dims + wall
  hash + per-area elevationMm.
- **Fences/hedge**: `WallKind` + `fence_picket` (rails+posts+flat pickets,
  h 1100) / `fence_privacy` (solid extrusion, h 1800, 60 thick) / `fence_chainlink`
  (posts + semi-transparent diamond-mesh plane — flat `MeshBasicMaterial`
  DoubleSide, a documented `_mat()` exemption; plane UVs scale per segment, never
  `texture.repeat` on the shared `_fenceMeshTexture`) / `hedge` (green solid
  extrusion + crown box, h 900, 450 thick, `_hedgeTexture` speckle). Shared
  textures disposed only in `destroy()`. Openings punch through ALL FOUR fence kinds + RAILING (2026-08-01 — the railing composite ignored the cuts full-segment exactly like picket/chainlink had; now per-solid-sub-interval with end posts = gate posts at each gap edge; 2D was already guarded)
  (2026-07-30, user-reported "the gate is not leaving a break in the fence line" —
  picket + chainlink were composite builds that IGNORED the cuts full-segment, and
  hedge's crown box bridged its punched gap; picket/chainlink now build PER SOLID
  SUB-INTERVAL — each run gets its own end posts = real gate posts — and the 2D
  picket ticks/chainlink hatch/railing balusters gained an `inSolid(t)` guard) via
  the kind-agnostic `wallCutsForSegment`; fences block nav like solid walls
  (rasterizer only skips `invisible`). Wall-kind picker in sidebar is HAND-LISTED
  (not enumerated) — new kinds must be added there.
- **Gates**: `Door.kind: 'gate'` — ONE kind whose PANEL STYLING branches on the
  HOST wall kind (2026-08-01, user-requested): a RAILING host builds a banister
  leaf (2 stiles at `WALL_KINDS.railing.h` 914 + 2 rails + slim balusters —
  stiles deepest / balusters thinnest so end caps die inside thicker members,
  the coincident-face trick); fence/hedge/no-host keep the picket leaf
  byte-identical (golden-pinned mesh multiset). Host resolved at BUILD time via
  `_openingHostKind(x, y)` (mirrors `_openingBaseY`'s nearest-segment search,
  same 500 mm reach, NO ground-level short-circuit — styling must resolve at
  grade 0; `_wallSegBases` entries carry a `kind` field). Shared
  swing/lock/doorbell/`doorOpenFraction` machinery (cover.* with device_class
  `gate` binds like any cover). Doors snapped onto a fence/hedge **or RAILING**
  wall DEFAULT to `'gate'` silently (`isFenceLikeKind` — now exported for the
  test pin — in canvas-interact; a 914 banister only sensibly hosts a gate);
  override via the Doors Kind dropdown (eight kinds — see "Covers & doorbell").
  2D gates draw via the host-neutral default swing branch (nothing
  picket-specific exists in 2D).
- Test pages `terrain-test.html` (126/126), `fence-gate-test.html` (86/86).

### Yard life (batch T3): water shimmer, fountain spray, sprinklers, rock_cluster
Design `docs/DESIGN-terrain.md` (T3 bullet); research `docs/research/terrain-enhancements.md`
§3.4a/§3.4b/§3.5/§3.7 + `docs/research/irrigation-sprinklers.md` (authoritative sprinkler design).
- **Water shimmer**: each `water`-kind GroundArea patch/skirt/yardFill gets a cheap
  build-time CLONE of the shared `_groundTexture('water')` (shares the source canvas,
  own `offset`/`repeat`) tracked in `_waterPatchTextures`; `_advanceGroundWater(dt)`
  (from `_animate`, early-returns when none) drifts each clone's `offset.y` per frame
  (zero alloc). Clones are NOT freed by `_clearGroup` (it disposes materials, not maps —
  the shared cache must survive) so they're disposed explicitly at the top of every
  `updateGroundAreas` rebuild + in `clearTransientGroups`/`destroy` (`_disposeWaterPatchTextures`).
  A patch + its skirt share one clone (ripple in unison).
- **Fountain spray**: the `fountain` FurnitureKind builds a ~40-pt `THREE.Points` plume
  (PointsMaterial — the documented `_mat()` exemption; reuses `_rainTexture()`) arcing up
  from the spout + recycling at basin height, registered in `_fountains` (reset in
  `updateFloor` + `clearTransientGroups`); `_advanceFountains(dt)` integrates ballistic
  motion + gravity in place (zero alloc, `BufferAttribute`-by-reference idiom like weather
  precip). Always-on v1 (no binding). Points are `outlineSkip`, not counted by `isMesh`.
- **Sprinkler zones** (`SprinklerZone`, `Floor.sprinklerZones`, repairFloor/defaultFloor
  backfill `[]`): canvas-fixture recipe mirroring the valve/safety-sensor flow — tool
  `sprinkler` (🚿, free placement, no wall snap), `drawSprinklerZones` (head disc + spray
  wedge while running: spray = pulse, rotor = sweeping sub-arc, drip = no wedge; 2D rides
  the **`ground`** layer), `hitSprinklerZone` (point-in-circle on the head; wedge non-
  interactive), drag kind `sprinkler` (click-vs-drag → `toggleItem`), delete-tool branch,
  cursor, kiosk click, sidebar `_section('sprinklers', …)` (bind `['switch','valve',
  'binary_sensor']`, head kind, arc/throw/heading, zone #, lock, delete). State via the
  pure `sprinklerRunning(st)` (geometry.ts, mirrors valveIsOpen; switch on / valve
  open+opening / position>0 / binary on). 3D `_sprinklerGroup` (rides the `ground` layer)
  + `updateSprinklerZones(zones, stateProvider)` builds a head nub (Y via **`_groundYAt`**
  so a head on a terrace sprays from terrace height — the T3 delta) + a per-RUNNING-zone
  `THREE.Points` fan (SCENE-coord velocities; rotor jets bias toward a `Math.sin` sweep);
  `_advanceSprinklers(dt)` recycles droplets in place (guarded on "any cloud exists" =
  "any zone running"). Dirty key `_keySprinklers` (three-view) = configRev + keyGround +
  per-zone geometry + a bucketed running boolean (spray animation is per-frame, NOT keyed).
  Raycast `userData.kind='sprinkler'` → `toggleItem`. Zone entity ids have no DEDICATED
  `_isSlowEntity` rule (the intent was prompt LIVE spray start/stop — NB a zone bound to
  `switch.*` was ALWAYS slow via the old blanket rule and stays slow via the 2026-08-01
  membership set, so behavior is unchanged); toggle uses the
  domain-sniffing `toggleEntity` (switch.toggle/valve.toggle), NOT the valve's
  open_valve/close_valve state pick.
- **`rock_cluster`** FurnitureKind (~800×600×500, `outdoor` cat): 4 overlapping low-poly
  grey icosahedron boulders (3D) / overlapping ellipse blobs (2D), deterministic offsets
  (no `Math.random` — survives `_keyFloor` rebuilds), ordinary nav-blocking (no exemption),
  no binding, no activity.
- Test page `yardlife-test.html` (`YARDLIFE PASS 59/59`).

### Authoring polish + pool (batch T4): path/driveway ribbon + pool/spa basin
Design `docs/DESIGN-terrain.md` (T4 bullet + pinned decision 3); research
`docs/research/terrain-enhancements.md` §3.6 + `docs/research/pool-spa.md` (authoritative pool design).
- **Path/driveway ribbon**: `GroundArea.path?: {centerline: Vec2[]; width: number}` — a
  pure AUTHORING convenience layered on the ordinary `GroundArea` pipeline (zero renderer/
  hit/3D changes; `elevationMm` terraces compose for free). `bufferPolyline(centerline,
  width)` (geometry.ts, pure — mitered-offset ribbon, flat end caps, `PATH_MITER_LIMIT` 4
  clamps sharp bends, `PATH_MIN_WIDTH` 100 clamp; returns a closed polygon left-forward +
  right-backward, `[]` when <2 pts; a DEGENERATE (<1 mm, e.g. double-clicked) segment
  borrows the nearest real segment's direction — backward for a vertex's incoming side,
  forward for its outgoing — instead of mitring a clamp-4 spike (2026-09-26 review batch); output stays
  exactly 2n vertices, which road-car lanes index by). `points` is a CACHE regenerated by `regenGroundAreaPath`
  on every centerline/width edit (never authoritative). New `path` tool (draw latch
  `drawingPath` records CENTERLINE clicks — PARALLEL latch field per convention; dblclick/
  Enter finish ≥2 pts → `finishPath` buffers into a `concrete`-kind path-backed area, ESC
  cancels), `pathVert` drag kind (regen on release + live during drag). Pinned decision 3:
  path-backed areas SUPPRESS raw polygon vertex handles (`hitGroundAreaVertex` bails on
  `g.path`) and show CENTERLINE handles instead (`hitPathVertex`, dashed polyline); sidebar
  gains a width input + "Detach shape" (`detachGroundAreaPath` clears `path`, keeps points →
  plain editable polygon) + "Redraw path" + a "+ Add path" button in Ground/Yard. Deleting a
  selected centerline vertex regens (min 2 pts). Kind defaults `concrete`, user-editable.
- **Pool / spa** (`Pool`, `Floor.pools`, repairFloor + defaultFloor backfill `[]`): a
  polygon water body (parallel latch `drawingPoolArea`, `pool` tool 🏊, `poolVert` drag,
  low-priority `hitPool`/`hitPoolVertex` AFTER all item hits — pool body-select/delete run
  BEFORE ground so a pool over grass selects the pool; selecting clears ground/void). Rides
  the **`ground`** layer (2D `drawPools` + 3D `_poolGroup` visibility — the "wet" sibling of
  ground paint, per pool-doc §4.2). **3D basin** (`updatePools(pools, stateProvider)` under
  three-view `_keyPool` = configRev + per-pool heater-state/pump-on/light-bitmask/
  depth/raised/color/points): a dark **basin floor** plane at `poolBasinFloorY` (= `raised −
  depth`), a **vertical skirt** quad-strip (pool-tile toon walls, generalizes T1's terrace-
  skirt builder — answers pool-doc §7's "does the recess technique generalize to an arbitrary
  polygon" = YES), a **coping** ring (radial-outset lip at the rim), a shimmering **water
  surface** at `poolWaterSurfaceY` (= `raised − POOL_WATERLINE_DROP` 100 mm) using the T3
  water-texture CLONE idiom in a SEPARATE `_poolWaterTextures` list (pools rebuild under their
  own key — reusing `_waterPatchTextures` would let `updateGroundAreas` free a pool's clone;
  disposed in updatePools rebuild + clearTransientGroups + destroy), drifted per-frame by
  `_advancePoolWater` (zero alloc). **Heater glow**: `poolHeaterState(st)` (pure, three-state
  off/idle/heating — `hvac_action` wins, else non-off → heating) tints the water material's
  emissive (`POOL_HEAT_GLOW`; heating full / idle dim / off none). **Underwater light**: a
  toon-blue emissive disc mid-basin when any bound `light.*` is on (ScreenLogic lights are
  on/off only → fixed glow). **NAV BLOCKS** the pool footprint in `_buildNav` (void-poly
  idiom, no inflation — avatars path around water). **2D** `drawPools`: water fill + coping
  ring + pump-on ripple bands (RAF) + heater amber glow pulse + a water-quality chip (temp ·
  pH · ORP · salt from bound sensors) + vertex handles + draw preview. **Bindings** (all
  optional, domain-flexible per pool-doc §7): heater `climate.*`|`water_heater.*`, pump
  `switch.*`, 0..n underwater `light.*`, chemistry `sensor.*` (waterTemp/pH/ORP/salt) — all
  config-path in `_isSlowEntity`. A Pool has a `localState` MAP (`{heater?, pump?}`, unlike
  every prior single-`localState` fixture) — `poolHeaterStateOf`/`poolPumpOnOf` resolve
  bound-entity-else-localState; `togglePoolHeater`/`togglePoolPump` flip the sub-field
  (session-only in kiosk). Sidebar `_section('pools', 'Pool & Spa', …)`: kind/name/color/
  depth/raised + equipment binds + chemistry binds + unbound demo toggles.
- **Consciously trimmed from pool-spa.md** (report): the equipment-pad `FurnitureKind`s
  (`pool_pump`/`pool_filter`/`pool_heater`/`pool_chlorinator`, §4.4 — independent furniture
  kinds, addable later via the standard recipe; the pool's own heater binding drives the hero
  water glow); spa bubble/steam `THREE.Points` clouds (§4.3 — `spa` kind is supported as data
  + visual defaults, no particle FX); 3D pump-ripple amplitude modulation (the 3D shimmer is
  always-on; the 2D pump ripple is the pump read); per-light distinct discs + real light
  color + `colorModeEntity` (single fixed-glow disc; ScreenLogic can't report color anyway).
- Test page `path-pool-test.html` (`PATHPOOL PASS 74/74`).

### Bins, floodlight, camera alerts (batch J)
- **Trash/recycle bins**: FurnitureKinds `trash_bin`/`recycle_bin` under the NEW `outdoor` cat (600×700×1100 wheeled curbside; recycle = blue + emblem panel). Bound entity 'on'/'full' = FULL → lid props −15° + overflow lump (3D) / fill-dot (2D); unbound click-toggles localState. Bins are click-tagged `kind:'media'` (its click path is plain toggleItem — `'appliance'` would flip doorOpen; the media dblclick is guarded to bind `binary_sensor` for bins). The `_keyFloor` appliance hash filter is `cat==='appliance' || isBinKind(kind)` — bins fold their state in.
- **Floodlight**: `LightIconKind 'flood'` — mount plate + twin angled emissive heads, pool disc ×1.4 + elliptical (no cone hint; toon pool carries it); wall-snaps flush on drop/release via `snapFloodlightToWall` (offset 70 = WALL_HALF 50 + plate 20, front local −Z, no ganging); glyph 🔆.
- **Camera alert popups**: `CameraFixture.alertEntity` (binary_sensor, config-path like camera ids). Planner `_detectCameraAlerts` (LIVE path) + `cameraAlerting()` with a 6 s linger. 2D: pulsing FOV wedge + a screen-fixed 220×140 snapshot card beside the marker (module image cache keyed by a 3 s cache-bust bucket; ALERT text fallback; drawImage try/caught). 3D: `_camAlertGroup` sprite cards (now-playing mechanics; `_keyCamAlerts` = configRev | sensors flag | per-camera picture + 3 s bucket → rebuilds every 3 s while alerting, clears after linger; `_disposeSpriteMaps` pairing). Renders in all UI modes. Test page `batchn-test.html` (13/13).

### Continuous walls, interactive locks, oven, bg-image fixes (batch I)
- **Walls are ONE extruded mesh per segment** (`_buildSolidWallSegment`): a 2D along-wall × height profile with door openings notching the bottom edge, window openings as interior HOLES, extruded wallT — replaces the old per-run/sub-sill/header/lintel BOX composition whose internal faces showed as horizontal/vertical seams at translucent opacities. `JAMB_OVL` is GONE. `wallCutsForSegment` still supplies the intervals; cutaway tags apply to the single mesh; railings keep their composite build — but PER SOLID SUB-INTERVAL since 2026-08-01 (see the fences/gates bullet: the composite ignored wallCutsForSegment full-segment, a gate never broke a railing); nav/floor-clip read wall DATA (unchanged). window-test asserts `wall_single_mesh`.
- **Interactive locks**: deadbolt boxes on BOTH door faces (`userData.kind='lock'`, `_doorGroup` in the raycast walker; 2D `hitDoorLock` wins over the panel) — click calls `lock.unlock`/`lock.lock` when bound, flips `Door.lockLocalState` when unbound (view mode refuses; kiosk allowed). `Planner.doorLockState`/`toggleDoorLock`. Sidebar lock badge is clickable. **`Door.lockControl?: 'full'|'display'`** (absent = 'full', today's behavior): `'display'` = the padlock/deadbolt is a PASSIVE state indicator — `toggleDoorLock` refuses (single choke point: `if (uiMode==='view' || door.lockControl==='display') return`), covering the 2D badge, 3D raycast, and sidebar-badge paths in EVERY ui mode incl. edit/kiosk; 2D `hitDoorLock` also skips display-mode doors so the padlock loses its click-priority (clicks fall through to the door open/close beneath, cursor stays `grab`) and draws at ~70 % alpha, and the 3D bolt drops emissiveIntensity ×0.65 as a "look-but-don't-touch" cue. Sidebar Doors editor shows a "Lock control" dropdown when a lock is bound or `lockLocalState` exists. **Lock state → visual resolution** is one shared helper in geometry.ts (mirrors `alarmStateColor`): `normalizeLockState` maps HA's full vocabulary, `lockGlyphColor` (locked=red, unlocked/open=green, **jammed=amber alert** distinct from locked, locking/unlocking/opening=target-state color, unavailable/unknown=grey), `lockGlyphTransitional` (dims the glyph/bolt), `lockGlyphJammed` (2D pulse), `lockGlyphSecured` (closed-shackle/filled 2D body). Consumed by `drawPadlock` (2D), the 3D deadbolt material, and the sidebar badge. `lockControl` folds into `_keyDoors`. Test page `lockoven-test.html` (`LOCKOVEN PASS 31/31`).
- **Oven**: `Furniture.tempEntity` (stove/fridge; config-path) → 2D `N°` chip + 3D temp sprite (env-sprite idiom; temp rounded into the `_keyFloor` appliance hash); stoves are click-tagged `kind='appliance'` — click toggles persisted `Furniture.doorOpen` (ORed into the appliance-door blend as forceOpen; avatar proximity still works), dblclick binds.
- **Bg image fixes**: `_applyBg` re-enables the `bg` layer (primary bug — a preset with bg off silently hid new images; section shows an amber hint when image-present-but-layer-off), names unsupported formats on decode error, downscales >2.5 MB rasters to ≤2000 px JPEG 0.85 before storing (the HA push failed SILENTLY on huge dataURLs — `save()` only console.warns), and sizes zero-intrinsic SVGs to the floor rect. Test page `lockoven-test.html` (8/8); window-test now 75/75.

### Roborock live position & media now-playing (batch H)
- **Vacuum live position**: `RobotFixture.posEntity` (Roborock map camera/image entity) + calibration `posScale`/`posOffsetX/Y`/`posFlipY`/`posRotDeg`. Pure helpers in geometry.ts: `parseVacuumPosition` (object/array/JSON-string, `robot_position`/`position` fallbacks, null on garbage), `vacuumRawToWorld` (`world = R(rot)·S(scale, flipY)·raw + offset`), `vacuumRawHeadingRad`, `solveVacuumDockOffset` (the sidebar "Set dock as reference" one-click solve: offset = dock − R·S·rawDock, reading the live raw at click). LIVE mode in `Planner._stepVacuum` eases to the projected point (no snap-park on docked; parse failure falls back to the simulated roam seamlessly). `posEntity` stays LIVE-path (frequent pushes; the calibration RAW readout refreshes on render).
- **Now-playing**: ANY furniture bound to a `media_player.*` shows, while playing/buffering (paused = dimmed), a camera-facing card sprite above the piece (title — artist, truncated; album art best-effort via `Image` `crossOrigin='anonymous'` from `haBaseUrl + entity_picture`, repainted only on successful load, drawImage try/caught → text-only fallback) + a 2D `♪ title` line. Sprites live in a dedicated `_nowPlayingGroup` OUTSIDE `_floorGroup` (so `_keyFloor` rebuilds don't churn them) under `_keyNowPlaying` = configRev + layer flags + per-media `id:state:title:picture` hash; `_disposeSpriteMaps` pairing on clear/destroy. `parseNowPlaying`/`isMediaPlayerId` are pure (geometry.ts). Media/furniture `entity_id`s remain LIVE-path. Tests: robot-test 48/48, `nowplaying-test.html` 15/15; media-raycast-test expectation corrected to 3 clickables (unbound TVs are intentionally clickable since the local-control batch).

### Presence zones, geo events, cameras, plumbob colors (batch G)
- **Presence zones** (`Floor.presenceZones`, repairFloor backfill; FP2/Frigate-style): user-drawn ≥3-vertex polygons bound to a binary_sensor (NB the old "3–12" claim was never enforced — actual caps: pzone unlimited (`POLY_VERTEX_CAP_PZONE = Infinity` documents it), ground 20, pool 20, void 12, path centerline 40; geometry.ts constants). Draw latch `drawingPresenceZone` (click verts, dblclick/Enter finish, ESC cancel — wall-draw idiom); selected zones get draggable orange VERTEX handles (`pzoneVert` drag) + midpoint INSERT handles + a Redraw button; body click selects, a press on the ALREADY-selected body starts a whole-shape `pzoneMove` drag (see "Vertex insert & whole-shape drags"). 2D outline (dashed unbound) + occupancy fill glow, 3D flat ShapeGeometry patch at y≈8 glowing when on — both ride the `zones` layer (+`zonesInteractive` gating); `_keyPzones` = configRev + bound states; ids config-path.
- **Geo event pins** (`Planner.geoEventPins`, runtime): scans `geo_location.*` states with numeric lat/lon; needs geoFit; projects/classifies/clamps like gpsPins; label = name + `M<mag> · N km <dir>`; cap 20 nearest; cache `{at, rev, pins}` (configRev + 60 s TTL). `Store.geo.showEvents` (absent = on) toggle in the GPS/Geo section. 2D warning-diamond per source color under the `geo` layer; 3D sprites through the `updateGpsPins` pipeline (sprite-dispose gotcha applies); LIVE-path entities.
- **Camera fixtures** (`Floor.cameras`, tool `camera` 📷): body + lens at `height` (default 2200) with a translucent FOV wedge (fov 90 / range 6000 / rotation like motion sensors) in both views, red tint while `recording`; `_cameraGroup` under `_keyCameras`, `sensors` layer; camera ids config-path. Sidebar row shows a snapshot `<img>` from `haBaseUrl + attributes.entity_picture` + cache-bust ↻ (`Planner.haBaseUrl` = '' in panel/iframe modes (same-origin), the stored connection origin in standalone mode; img `@error` hides — never breaks the sidebar). No in-scene video.
- **Plumbob colors**: `Sensor.plumbobColor` / `MotionSensor.plumbobColor` (optional per-fixture override) — sidebar color rows in the mmWave + motion editors. `TargetWorld.plumbobColor` (additive, optional) is stamped by three-view ONLY for an explicit override (radar/AI/demo/roamer read the fixture's `plumbobColor`; a **fused** radar target stamps the fused person's color when the sensor set none). When unset it is left undefined and **the renderer defaults the plumbob to the target's IDENTITY color** — `wantPlumbob = t.plumbobColor ?? t.color ?? PLUMBOB_GREEN` in `updateTargets`: `t.color` is the sensor tint (`sensorColor(s,idx)`) for radar, the motion/roamer `color` for AI/demo/roam, the person color for BLE — so every avatar's plumbob visually matches the source it originated from without any config. An EXPLICIT `plumbobColor` always wins; `PLUMBOB_GREEN` (0x2ee56a) is now only the build-time seed + a defensive last-ditch fallback for a color-less target. Plumbob materials are per-rig already — recolored IN PLACE via the `h.plumbobColor` compare (which starts undefined on a fresh rig, so the set/identity color **re-applies after every rebuild/respawn/re-roll/fade-reacquire**, no rebuild); pets ride along. Test pages: `roadmap-geom-test.html` 25/25, `geoevents-test.html` 16/16, `plumbob-color-test.html` 19/19.

### Covers & doorbell (batch F)
- **Eight door kinds (2026-07-28)**: `Door.kind` = `swing` (default) / `garage` / `gate` +
  `sliding` (barn slab proud of the wall on a 2×span top track, TRANSLATES `dir·frac·w`,
  never rotates) / `pocket` (0.6·DOOR_T slab inside the wall plane retracting into the
  adjacent solid run — the opaque wall extrusion hides it; slim jamb strip at the mouth) /
  `double` (two half-width leaves pivoting at the two span ends, mirrored ±π/2·frac, same
  opening side) / `french` (double + stile/rail frames, window-idiom glass `#c9ced4` 0.16 +
  2×3 muntin bars 42 mm proud of the 20 mm glass — coincident-face safe) / `sliding_glass`
  (two framed panes at z ±26; the FIXED pane sits on the slide-side half, the mover parks
  BEHIND it). Helpers in geometry.ts: `isSlidingDoorKind`/`isDoubleLeafDoorKind`/
  `isGlassDoorKind`/`doorSlideDir` (+1 default 'right' = retract toward the (x,y) hinge end)
  + `doorDefaultWidth(kind)`/`DOOR_DEFAULT_W` (kind-switch bumps width only when still 800:
  garage 2400, double/french/sliding_glass 1500). **`hinge` doubles as the slide side** on
  sliding kinds (sidebar label "Slide side"); hidden for double/french/garage. Locks build
  through one `addLockBolts()` helper (swing branch converted byte-equivalently). Toolbar
  door variant row (`DOOR_KINDS` in tool-arm.ts) lists all eight. **Open-door closed-span
  hint (user-requested)**: every OPEN door draws a dashed `rgba(144,164,174,0.55)` line
  along its CLOSED position (both leaves for double/french; the span guides upgrade in
  place for garage/sliding family) BEFORE the live panel, and **`hitDoor` tests the closed
  span FIRST, unconditionally** (an open door is clickable where it belongs — the old code
  only hit the swung panel; `hitDoorEnd`'s handle displacement is now swing/gate-only,
  following the glyph). Unknown kind strings fall through to the swing branch in BOTH
  renderers + both hit fns (stale-chunk safe, test-driven with a literal unknown kind).
  `hitDoor`/`hitDoorEnd` resolve openness via `doorOpenFraction(p.effectiveState(d)) > 0.02`
  (2026-07-29, tech-debt #2 — the old raw `states[entity_id] === 'on'` read bypassed
  `localState` and cover partials; an unbound-open or partially-open door's swung panel is
  now hittable, negative-controlled in tests). Test `door-kinds-test.html`
  (`DOORKINDS PASS 123/123`; combined canvas-render+canvas-hit bundle — same flightHitPx-style
  single-module-instance reasoning).
- **2D door swing arc sweeps the TRUE opening side (2026-07-28 fix, user-reported)**: a
  `doorEndpoint` offset lands at CANVAS angle `+rotation` (mmToCanvas's y-flip), so the dashed
  arc's canvas delta is `+openDelta` — the old `−openDelta` MIRRORED the hint to the wrong side
  of the panel (3D swing + the 2D open panel were always right; they share `doorOpenDeltaDeg`).
  The arc also sweeps the SIGNED 90° from the closed panel via `ctx.arc(..., closedA, openA,
  openDelta < 0)` — the old `min→max` endpoints drew the 270° complement whenever the two
  angles straddled the atan2 ±π seam. Pinned by ruler-dims-test §12 (diff-based pixel
  classification by canvas angle: right hinge, left hinge, seam-straddling left@135°).
- **`doorOpenFraction(st)`** (geometry.ts, pure) is THE openness resolver for doors/windows/covers — takes the RESOLVED state (effectiveState/itemState fold localState first): 'on'→1, off/unknown/null→0; cover 'open'→position/100 (else 1), 'closed'→position/100 (else 0), 'opening'/'closing'→position/100 (else 0.5). Swing doors now open PROPORTIONALLY to the fraction. `_keyDoors` folds bucketed `current_position` (5% steps, `openKey`); cover/doorbell ids stay LIVE-path (matching door open-sensors).
- **Garage doors**: `Door.kind: 'garage'` — 5 horizontal slats in a 2100 mm opening (`WallOpeningCut.head` carries the taller lintel); openFraction lifts the bottom edge and folds slats past the lintel flat onto a ceiling track. 2D: retracting dashed line + % pill. Sidebar Kind dropdown auto-bumps default w 800→2400 on switch. **Six STYLES (2026-08-06, user-requested)**: `Door.garageStyle?: GarageStyle` (`sectional | raised_panel | carriage | roll_up | glass_panel | tilt_up`, item-level — no repairFloor; absent = `sectional` = the pre-feature 5-slat build BIT-IDENTICAL, golden-pinned; rides configRev → `_keyDoors`, no new dirty-key input; garage-only "Style" dropdown in the sidebar door editor — picking Sectional `delete`s the field; toolbar door chips stay 8 kinds). The 3D branch switches behind a shared `placeSection()` reproducing the shipped roll-up parametrization verbatim: raised_panel = 4 proud embossed insets per slat; carriage = wood tone + centre seam/crossbuck/handles/strap hints (decorations ride their slat); roll_up = coiling drum + jamb guide rails, NO ceiling fold — slats past the lintel simply aren't drawn (in the coil); glass_panel = framed sections, panes 20 mm lapped 8 mm under 44 mm bars (doorGlassMat idiom — transparent panes auto-skip outlines); tilt_up = ONE-piece head-pivot slab (`rotation.x = π/2·frac`, landing flat toward local −Z, the same side sectional folds to). **Garage LOCKS are no longer excluded (the old "garage draws no padlock" rule is GONE everywhere)**: 3D calls the shared `addLockBolts` as a bottom-rail T-handle riding the leaf, gated `frac < GARAGE_LOCK_MAX_FRAC` (0.6 — a mostly-open door's lock is meaningless and the bolt would float at the ceiling; tilt_up parents the bolts to the pivot); 2D draws the standard `lockGlyph()` padlock; `hitDoorLock` accepts garage (display-mode skip retained); the lock bolt beats the panel in the 3D raycast like every other kind. **Open-% visualization (all styles)**: a camera-facing `_makeTextSprite` % badge above the opening while `0.02 < frac < 0.98` — `_doorGroup` carries sprites now, so `updateDoorsWindows` gained the `_disposeSpriteMaps` pairing before its `_clearGroup`; repaint cadence = the existing 5 % `openKey` bucket (accepted) — plus a 2D progress bar stacked ABOVE the % pill (below would smear into the 5 px door stroke — caught empirically, commented at the site). opening-click-test's old `garage builds NO deadbolt` assertion is INVERTED (count preserved 39/39). **NINE styles + hardware + height + colors (2026-08-07, user-requested)**: `GarageStyle` += `sectional_windows_top | sectional_windows_left | sectional_windows_right` — the sectional build + glass lites (doorGlassMat idiom; slab 60 / glass 84 / muntins 100 — three distinct depths because a 20 mm pane INSIDE a 60 mm slab would be invisible, panes 8 mm oversized so edges die inside the bars): top = 4 panes across the TOP slat (the row begins 4/5 up, the classic top-lite door); left/right = one pane per slat stacked at one end. **Chirality**: the exterior face is door-local +Z (sections fold to −Z = interior); an outside observer's LEFT is local −X (`sideSign` −1) — documented at the builder + world-space-pinned at rotation 0 with both doors in ONE scene. **Front/back cues**: the sectional family builds interior tracks (side channels + ceiling rails + curve + opener rail + motor head, all at local −Z), roll_up a drum-end motor, tilt_up side pivot arms, and EVERY style an exterior handle at +Z bottom-centre (hidden on roll_up at frac ≥ 0.99 — its curtain coiled away); all hardware tagged `userData.garageHw` and the test goldens filter it via `leafMeshes()` (the equality goldens — absent ≡ sectional, unknown ≡ sectional, absent height ≡ 2100, garbage color ≡ absent — still compare the WHOLE assembly). **Height**: `Door.garageHeight?` via pure `garageDoorHeightMm()` (clamp `GARAGE_HEIGHT_MIN/MAX` 1800–4200) — wired into `wallCutsForSegment`'s per-door `head`, the build H, lift/drum/pivot/badge/track ys; 5 slats scale; sidebar "Opening height (mm)". **Colors**: `Door.color?` tints the panel/slab/leaf across ALL door kinds (carriage's wood tone replaced; open state keeps a REDUCED green emissive 0x1b5e20 @ 0.18 vs stock 0.35 so state still reads); `Window.frameColor?` tints frames/sashes/mullions/bay casework; glass, shades, curtains, lock bolts, hardware, and the pocket mouth jamb NEVER tinted (asserted); hex validated via `validHexColor` (garbage ≡ absent); 2D closed/neutral strokes adopt the color — open green/unavailable red always win (2D color is state language first); sidebar shared `_colorRow` (door "Color", window "Frame color", ✕ deletes). Tests: `garage-test.html` (`GARAGE PASS 264/264`), door-kinds 123/123, window-test 75/75, curtain 36/36, covers 22/22 (its `slatsOf()` filters hardware too).
- **Window blinds**: `Window.coverEntity?` (cover.*) — 3D roller shade descends from the header ((1−fraction)·glassH + weight bar, proud of the glass); 2D closedness tick. Fraction 1 = shade UP (HA position 100 = open).
- **Doorbell pulses**: `Door.doorbellEntity?` (event/binary_sensor/button/input_button — picker now accepts `string | string[]` domains). Planner `_detectDoorbells` (LIVE path) pushes `{doorId, at}` into `Planner.doorbellRings` on state-string change (silent first-seed; prune >8 s cap 8). 2D expanding rings + 🔔; 3D generic **transient-pulse primitive** `TransientPulse {x,y,ageS,kind}` → `updateDoorbellPulses`/`_pulseGroup` (rebuilds only while pulses exist; RingGeometry/MeshBasicMaterial is a documented flat-material exemption). Rings feed the bubble trigger tier (`BUBBLE_POOL_TRIGGER.doorbell` 🔔🚪👀). Test page `covers-test.html` (`COVERS PASS 22/22`).

### Stairs rise, autofit & ramp (short flights between levels)
The stairs family is FOUR kinds — `stairs`/`stairs_half`/`stair_landing`/**`ramp`**
(`STAIRS_KINDS` in geometry.ts; **`isStairsKind` is a TYPE GUARD and the canonical
membership test** — the literal kind-triples were purged from three-renderer/
canvas-interact/physical.mjs; `STEP_LIGHT_EDGE_KINDS` deliberately stays
treads-only, a ramp has no tread to mount a step light on). **Per-piece rise**:
`Furniture.ht?` (item-level, no repairFloor) — resolved by the pure
`stairsRiseMm(fu, defHt)` which honours it ONLY on the family (absent /
non-finite / <50 mm → kind default; deliberately NOT a blanket all-kinds
override so `mountable` host-top math keeps reading `def.ht`); sidebar "Rise
(mm)" input on family pieces (min 50, placeholder = default, blank/default
clears). **Tread count** is the ONE pure rule `stairsTreadCount(depthMm,
riseMm, overrideN?) = min(max(3, round(depth/280)), max(1, floor(rise/130)))`
(`STAIRS_TREAD_DEPTH_MM` 280 / `STAIRS_MIN_RISER_MM` 130) consumed in exactly
three places — the 3D builder, `_groundYAt`'s tread quantization (the
`_terrain` entry carries the RESOLVED rise + the override as `treads?`), and
the 2D stairs glyph — so a 200 mm rise builds 1 step, 350 mm builds 2, while
default flights keep 13/6 treads byte-identically (the rise cap only bites
below ~390 mm). **`Furniture.stairTreads?` (2026-08-09, user-requested "an
entry for the number of stairs"; item-level, flights only)** is the trailing
`overrideN`: finite ≥ 1 WINS over both derivations (round + clamp 1–60 — a
user counting their real staircase is the authority); all three consumers pass
it so what a rig stands on can never diverge from the mesh; sidebar "Steps"
input under Rise (placeholder `auto: N`, blank clears) on stairs/stairs_half
only. It joins `ht` as a stairs-only per-piece field. **RISER COUNT ≠ TREAD
COUNT — the step-down DEFAULT (2026-08-09, user-directed DEFAULT CHANGE:
"stairs typically start at a step down from the ledge")**: a flight of n
treads has **n+1 risers** — riser = rise/`stairsRiserCount(n, topFlush)`
(geometry.ts, THE one divisor; never write an inline `n+1`), top tread at
rise·n/(n+1), ONE riser below the level delivered — the upper floor is the
final step (`docs/research/stair-anatomy.md` §1, the batch's Sonnet research
reference). `Furniture.stairsTopFlush?` ("Start at top level" checkbox)
restores the old flush-top rise/n byte-for-byte; the `_terrain` entry carries
`topFlush?` so `_groundYAt` quantizes identically. The RUN still divides into
n treads → plan footprint, tread count, 2D glyph, `stairsRiseMm`, autofit and
the elevation auto-compose ALL untouched; old flush values stay test-pinned
under `stairsTopFlush: true`. **Autofit**:
`Planner.autofitStairs(fu)` (edit-only, one undo step; sidebar "⇅ Fit between
levels" button, refusal reason shown dim) probes the ground just beyond the
foot (local −Z) and head (+Z) edges at `±(h/2 + 150)` via the pure
`resolveItemGroundMm(floor, floors, groundLevelMm, x, y)` (geometry.ts — the
app-side MIRROR of the renderer's `_itemGroundY`, terrace-first/grade/indoor
semantics pinned by test; any change to one must land in both), then sets
`elevation = footGround`, `ht = diff`; `|diff| < 50` refuses ("ends are
level"); a NEGATIVE diff auto-rotates the piece 180° and fits from the true
lower end; values landing exactly on defaults are stored as `undefined`.
**Ramp**: a toon right-triangle `ExtrudeGeometry` wedge (sloped top y=0 at the
−Z foot → HT at the +Z head) — a BARE wedge, no side curbs; `_groundYAt` has a
LINEAR `t.kind === 'ramp'` branch (`elevation + ht·frac`, no quantization —
rigs walk a smooth slope); 2D = rectangle + 3 chevrons toward the high end
(flipped + `DN` when sunk); rides the whole family contract (nav exemption,
blob-shadow skip, house-mounted set, rise input, autofit) via `isStairsKind`.
**No side walls on the family (2026-07-28 user request "remove the sides")**:
the ramp's curbs AND the sunken-flight dark shaft side walls (stairs/ramp/
landing, with their `faceOpen` adjacency probe) were REMOVED — outdoor flights
fitted between yard levels grew ugly flanking walls; the stairwell hole + dark
void plane still mark indoor wells, and `_buildFurniture`'s `neighbors` param
stays for interface stability. **Open underneath** (`Furniture.stairsOpen?`,
item-level, absent = solid = byte-identical; "Open underneath" sidebar
checkbox on family pieces; **3D-BUILD-ONLY** — top surfaces are bit-identical
so `_groundYAt`/nav/terrain/2D/autofit are untouched by construction): treads
become floating 60 mm slabs (the unchanged 22 mm nosing cap over a 38 mm body
inset 4 mm/side so the cap overhangs — no coplanar faces; `bodyH` clamps so a
50 mm first riser never dips below 0), the ramp becomes an 80 mm sloped slab
(parallelogram extrude profile CLIPPED at y=0 at the foot, top plane
identical; slope shallower than the slab thickness falls back solid), the
landing a 60 mm platform (unchanged 40 mm 1.02× cap over a 20 mm body).
**Open flights carry CLOSED STRINGERS (2026-08-09, user-reported "steps are
shown as floating" over rooms under the stairs)**: two sloped boards
(`STAIR_STRINGER_T_MM` 40 thick, `STAIR_STRINGER_DROP_MM` 300 below the
top line, ramp-wedge extrude idiom, clipped at y=0 so the foot touches down,
`userData.stairStringer`) whose OUTER faces sit `STAIR_STRINGER_INSET_MM` 2
inside ±W/2 — load-bearing for the coincident-face gotcha (full-width cap
sides stay 2 mm proud; inset tread-body sides land INSIDE the board
thickness); skipped for solid builds, landings, ramps and 1-tread flights
(horizontal top edge would be coplanar with the cap). NOT the 2026-07-28
removed shaft side walls — these are thin carriage boards under the treads,
commented at the site. The top edge runs `(−D/2, riser) → (D/2, riser·n)`
(= the LAST TREAD TOP — step-down aware; flush mode reduces to HT) — at or
below every tread top by construction (the true nosing line would overshoot
the head). **Stair ANATOMY options (2026-08-09, user-requested; all
item-level booleans, absent = off = byte-identical, flights only, 3D-BUILD-
ONLY — nav/`_groundYAt`/2D untouched, test-pinned; constants from
`docs/research/stair-anatomy.md`'s recommended table, declared next to
`STAIR_STRINGER_*`)**: `stairsSideWalls?` ("Side walls to level above") —
one raked panel per side from the stringer's bottom line UP to the STOREY
CEILING plane (`WALL_KINDS.full.h − elevation` local, so two half flights at
different elevations top out at the SAME absolute plane — the enclosed-
stairwell look); REPLACES the stringers when built (one continuous board, no
coplanar seam along the slope; same T 40 / inset 2 — the research doc's
100 mm deliberately overridden, architect's note at the constants), buried
inboard of a solid flight's mass, skipped when the ceiling ≤ the slope head,
`userData.stairsSideWall`. `stairsRisers?` — closed riser boards (19 mm, set
back `STAIR_NOSING_MM` 25 behind each nosing, buried 4 mm up into the tread
body) — OPEN flights only (solid has them inherently; checkbox renders only
while "Open underneath" is on). `stairsNewels?` — four capped 90 mm box
posts (foot at y=0 + head ON the top tread × both sides, 1150 tall, cap
overlaps the post top). `stairsHandrail?` — a 50 mm round rail per side
following the nosing line +900 mm vertical (step-down aware by construction)
+ one 35 mm baluster per tread sunk 6 mm into the cap and running to the
rail AXIS; with newels on the rail TERMINATES AT THE POST CENTRES (end caps
buried — a shallow rail's flat cap at the post face would near-coplanar);
with side walls on it becomes a WALL-MOUNTED rail (inboard of the panel, NO
balusters — they'd be buried). Sidebar checkbox order after "Open
underneath": Start at top level · Side walls · Risers · Newel posts ·
Handrail. Ramp/landing anatomy + per-side granularity are noted follow-ups.
**`snapStairEdges` v2 (2026-08-09, user-reported "cannot get 2
half flights and a landing to line up"; canvas-interact)**: (a) corner
candidates are taken in ascending distance and REJECTED when the weld would
bury the piece > `STAIR_MAX_PEN_MM` 30 inside ANY stair piece (the matched
neighbor alone can't see it — the defect welds a legitimately-touching corner
while burying the piece in a THIRD piece; SAT depth via the pure
`rectPenetrationMm(a, b)` in geometry.ts, the complement of
`furnitureClearance` which flattens any overlap to 0; planar, so stacked
same-footprint flights fall through to the parallel-edge path); (b) after a
successful position weld, **elevation AUTO-COMPOSES** so the climb continues:
edge-abutment scan (parallel ≤ 6°, gap ≤ 5 mm, shared run ≥ 150 mm) against
neighbor LEVEL edges only (flight/ramp foot = elevation, head = elevation +
rise, landing = top all round; flight SIDES are the slope → never compose) —
my foot abuts → elevation = that height; my head → height − my rise; I'm a
landing → height − my thickness; ONE compose, FOOT > HEAD > landing then
widest run, skipped under 0.5 mm so a correct staircase re-welds as a no-op
(idempotent), rides the caller's save() = one undo step, Alt skips the whole
resolver. Family still skips blob shadows (an open flight arguably wants one
— noted, not built). Test `stairs-fit-test.html` (`STAIRSFIT PASS 208/208` —
D3 pins the curb-less wedge, section H open-vs-solid top-surface +
`_groundYAt` equality, §I tread override, §J stringers, §K snap v2 incl. a
clean-start burial refusal negative-controlled against the old nearest-corner
result, §L step-down/flush matrix incl. the old flush goldens re-pinned under
`stairsTopFlush: true`, §M side walls, §N riser/newel/handrail anatomy; NB
tolerance on Float32 bbox reads is 0.01, not 1e-6).

### Descending stairs (below floor level)
Stairs-family pieces with `elevation < 0` cut their own stairwell hole and
build treads below the slab (dark void plane beneath); `_groundYAt` returns
NEGATIVE tread heights and rigs ease `h.groundY` onto them. `_buildNav` adds
**rails** around sunken flights: a one-cell blocked band on the two long
sides + deep end, top edge open (abutting sunken stairs-family footprints
keep shared edges open for chained flight→landing→flight), so nav can only
enter/leave a descending flight at the top — no sideways pop-through-the-slab.
`_nav.sunkenFlights` precomputes each flight's deepest walkable tread; the
AI/demo controller occasionally (~1/6 goal rolls) walks a rig down to it,
dwells ~1.5 s, fast-fades + disposes ("went downstairs" — normal spawn
re-seeds), and ~1/4 of fresh wander spawns EMERGE at the deepest tread and
walk up/out. Radar/BLE targets are never despawned/redirected by stairs (raw
truth wins; they just track tread heights). Ascending stairs unchanged.
Test page `stairs-descend-test.html`.

**Floor voids** (`Floor.voidAreas`, repairFloor/defaultFloor backfill; v2):
user-drawn 3–12-vertex "no floor here" polygons (presence-zone latch idiom:
`drawingVoidArea`, `void` tool, `voidVert` drag, low-priority hit; sidebar
`_section('voids', …)`). 2D dark hatched fill riding the **ground** layer;
3D the polygon is cut from the floor patches as a HOLE (same earcut path as
stairwell wells). **Hole clipping is `clipVoidToLoop` (2026-08-08, user-reported
"voids do not appear to be rendering as open areas")**: containment fast path —
every void vertex inside the loop OR within `VOID_BOUNDARY_TOL_MM` 30 of its
boundary (verts get snapped ONTO wall centerlines) and no proper edge crossing
→ the polygon comes back VERBATIM (exact at any concavity; on-boundary verts
earcut fine in practice, no inset); else falls back to `intersectLoopWithRect`,
which is Sutherland–Hodgman with the VOID as the CLIP region — exact ONLY for
convex voids (a concave void clips to its convex kernel: the user's 8-pt
stairwell void lost 58 % of its area, and a synthetic U loses 100 % — no hole
at all; the fallback's concave-straddler approximation is documented at both
fns, wells keep intersectLoopWithRect — rects are convex). **Every punched
hole gets an OPEN SHAFT** — toon quad-strip walls slab→`−voidDepthMm`
(0x262b31) + a darker ShapeGeometry bottom at `−depth+2` (0x14171b), tagged
`userData.voidShaft` + outlineSkip, glassHouse → transparent 0.18 depthWrite
false (the glass-see rule) — replacing the old global dark plane for pure
voids, which sat a flat 120 mm under the slab and read as black PAINT, not an
opening. The global plane now builds for sunken-stairs WELLS only (their look
byte-unchanged; both coexist on a mixed floor). Depth = the pure
`voidDepthBelowMm(floors, activeId)` (geometry.ts: drop to the next ENABLED
storey below, min `VOID_DEPTH_MIN_MM` 600, `STORY_H_MM` when nothing below),
passed as `updateFloor`'s trailing `voidDepthMm = STORY_H_MM`
(stale-chunk-safe; elevations are config → configRev, no new dirty-key input).
**Nav: void cells are BLOCKED** — except cells on any stairs-family footprint
(a flight bridges the void), so avatars route around missing floor and take
the stairs when that's the only connection; `_buildNav` deliberately keeps
RAW unclipped void polygons (nav was always concave-correct — the defect was
visual only). Radar/BLE raw positions never remapped. Ghost floors ignore
voids. Test page `void-test.html` (`VOID PASS 47/47`).

**Stair links & cross-floor transits** (`Furniture.stairLinkId`, item-level —
the same opaque id on exactly two stairs-family pieces on two floors; role
derives from `Store.floors` order (higher index = higher story), no offset
needed): sidebar "Linked stairs" picker (writes/clears BOTH sides; broken
links inert + clearable). `Planner.floorTransits` (runtime-only, keyed by
person id): `_watchFloorTransits` on `_solveBle` completion commits a
transit when an identified BLE person's solved floor changes with
fusion-style hysteresis (≥2 consecutive solves + ≥4 s; prune 30 s;
`viaLinkId` when both floors carry the linked pair; disabled floors skip).
Renderer handoff via OPTIONAL `TargetWorld.spawnAt`/`leaveVia` (stale-chunk
safe): arriving rigs fade in AT the linked stair and walk to the live solve;
leaving rigs walk to the stair and fast-fade there (cap 6 s; `_leftAt`
guard stops respawn while three-view still emits). 2D: linked stairs draw a
▲/▼ chip (`stairChipArrow`, geometry.ts); People rows show "on <floor>"
when a person's solved floor ≠ current. **Glass-house transit puppet**
(best-effort theater): one scripted rig in the always-on `_transitGroup`
walks the source flight while y interpolates across the two linked floors' elevation delta (~8 s), then
disposes — gated on glassHouse, cleared in clearTransientGroups/destroy.
Test page `stair-link-test.html`.

### Nav snap wall-LOS filter (bookcase pass-through fix)
`_nearestFreeCell`'s largest-region preference used to jump WALLS (a raw point in a wall-backed bookcase footprint snapped to the big outdoor region → rig locked outside). `_buildNav` now precomputes `_nav.wallSolids` (solid wall runs, DOOR openings excised via `wallCutsForSegment.navSolids` (windows are LOS-solid since 2026-08-05), invisible walls excluded — consistent with the rasterizer) and `_nearestFreeCell` filters ring candidates to those with clear wall-LOS from the query point BEFORE the largest-region tie-break, falling back to unfiltered only when every candidate is walled off (never fails where the old code succeeded). `_regionOfWorld` (and through it the stuck-respawn + radar/AI goal-region resolution) inherits; `_nearestFreeCellInRegion`/`InLoop` were already constrained-safe. Door openings pass LOS (windows do NOT), so walking out through a door still tracks. Regression: `test-pages/bookcase-los-test.html` (`BOOKCASE-LOS PASS 11/11`).

### Roadmap quick wins (batch E)
- **EnvKinds**: `radon` (☢ 100/300 Bq/m³), `sound` (🔊 `sound_pressure` 70/85 dB), `no2` (40/200 µg/m³), `o3` (100/180), `aqi` (100/150) — pure `ENV_KINDS`/`envKindOf` extensions; nothing enumerates EnvKind exhaustively.
- **Safety kinds `gas` + `leak` (+ `glass_break` 2026-07-30)**: sidebar section retitled "Safety sensors" (slug `safety` unchanged). Gas = ceiling ring beacon (amber-green). Leak = FLOOR puck (y≈15, `safetyIsFloor`) whose alarm grows a blue puddle ~30 s — growth curve is the shared pure `leakPuddleGrow`/`leakPuddleRadiusMm` (geometry.ts; sqrt ease-out from `LEAK_PUDDLE_MIN` 18 % — the old linear-from-zero curve was an invisible speck for seconds, and the gallery GIF captured a fixed-size patch until `capSafety` learned to ramp the age via `updateSafetySensors`' optional trailing `leakAgeS` provider) — (2D spreading ellipse + 💧; 3D flat decal on the shared `_puddleTexture` — never disposed per-fixture); rides the existing force-rebuild-while-alarming key. **`glass_break`** = a SQUARE mic plate (`safetyIsPlate`, blue-violet `#7e6bf5`, grille slots, `GB` glyph); alarming adds 2 spiky 8-point-star shatter bursts alongside the standard rings (no new per-frame system). **`siren`** (SHIPPED Phase 1 2026-07-17 — a blue ceiling beacon w/ sweep + strobe + rings, `Planner.triggerSiren`; was never documented here) gained its CONTROL SURFACE 2026-08-05: `triggerSiren` dispatches BY STATE for a bound `siren.*` (`siren.turn_off` when sounding, else `siren.turn_on` — the valve open/close precedent, never a blind toggle) carrying the fixture's `tone`/`volume`/`duration`, each **feature-gated** via the pure `SIREN_FEATURE`/`sirenSupports`/`sirenTones` (list AND dict forms)/`sirenTurnOnData` (geometry.ts — an unadvertised param is never sent, the tuya-local #2980 hazard); `switch.*` keeps the generic toggle, binary_sensor display-only, unbound flips localState. `SafetySensor.allowControl?/tone?/volume?/duration?` (item-level); `allowControl:false` refuses in EVERY mode through the one `triggerSiren` choke point (the EDIT-mode 2D click now routes a siren through `triggerSiren` too (2026-09-26 review batch) — it used to `toggleItem` an unbound siren and ignore a bound one) (the `lockControl:'display'` precedent — covers 2D/kiosk/3D/sidebar at once); sidebar tone/volume/duration controls appear only when the bound siren advertises the flag. Test `siren-test.html` (`SIREN PASS 45/45`).
- **Battery badges**: `Planner.scanBatteryRegistry()` on first full snapshot + every refreshStates → `_entityToDevice`/`_deviceSensors`/`_entityDeviceClass` caches (registry `original_device_class` added ADDITIVELY to `HaEntityReg` in both clients); `batteryFor(entityId)`/`batteryForDevice(deviceId)` resolve a sibling battery-class sensor (memoized in `_batteryResolve`, cleared per rescan; deprecated tracker `battery_level` attrs never read). 2D `drawBatteryBadge*` (self-gating: `battery` layer, ≤20 %) on mmWave/motion/env/BLE/alarm/safety/robots/locked doors; sidebar `🔋 N%` rows. `Layers2D.battery` absent = on.
- **Power glow**: `Furniture.powerEntity?` (visual-only, never feeds effectiveState/activities) — `powerGlowScale(W)` sqrt ramp (full ~1500 W) scales the 2D in-use glow + 3D LED `emissiveIntensity`; unbound appliance >10 W renders in-use. Power ids stay LIVE-path (chatty) — `_keyFloor` recomputes each tick from live states and folds the 50 W-bucketed reading.
- **Room occupancy glow**: `Room.occupancyEntity?` (binary_sensor; Frigate zone / FP2 / any occupancy) — 2D fills the room's wall-loop at low warm alpha under the `activity` layer; 3D builds the matching loop patch (`loopContaining(anchor)`) with warm emissive when on, hashed into `_keyFloor`; ids are config-path. Sidebar Rooms rows gain the bind + a ● occupied dot.
- **Bubble tail centering**: the bubble sprite's TAIL TIP anchors at head center via `spr.center` (position.x = 0; cloud body floats up-right); lying-pose repin + dispose lifecycle untouched; name label unaffected.

### Robot vacuum & lawn mower fixtures
`RobotFixture` (`Floor.robots`, repairFloor + defaultFloor backfill `[]`; tool `robot` 🤖, sidebar `_section('robots', …)`): the placed x/y is the DOCK. Kind `vacuum` binds `vacuum.*` (VacuumActivity), `mower` binds `lawn_mower.*` (LawnMowerActivity) + optional GPS: `trackerEntity` (device_tracker with latitude/longitude attrs + optional `direction` heading — Mammotion `<name>_gps` shape; its gps_accuracy is hard-coded 0, never draw accuracy rings) OR `latEntity`+`lonEntity` sensor pair (tracker wins). All bound ids config-path in `_isSlowEntity`. **Movement controller lives in the PLANNER** (`Planner.stepRobots(dt)`, advanced by `Planner.advanceFrame` right after `stepLerp` — see "Animated humanoid targets" for who calls it; `Planner.robotStates` is the single source of truth read by BOTH `drawRobots` (2D) and three-view→`updateRobotRigs` (3D) — a robot moves even if 3D was never opened). Steering: the VACUUM is **straight-line LOS with wall avoidance, NOT A*** (goals validated/re-picked against the pure `segCrossesSolidWall` — WHICH READS `wallCutsForSegment.navSolids` since 2026-08-05 (windows are solid to robots; a visual consumer must ask for `solids` explicitly, documented at the fn); serpentine wiggle ~0.30 m/s — byte-identical pins in robot-test). **The MOWER is a BICYCLE MODEL (2026-07-30, user-reported "needs to move more like a car")**: pure `stepBicycle`/`mowerWaypointReached`/`wrapAngle` + `MOWER_KINEMATICS` (geometry.ts — cruise 420 = ROBOT_DEFAULTS.mower.speed, floor 100, `turnRadiusMm` 500, `ω = clamp(k·err, ±v/R)`, accel 700, brake-to-park on `stop` targets); position advances STRICTLY along heading (never strafes), `RobotState.speed` added; EVERY branch (GPS chase, dock return, sweep, ellipse) routes through it; row pitch = `MOWER_ROW_MM` 1200 (≥2R) via `mowerSweepWaypoints`' trailing optional `rowCell` (legacy calls byte-identical); waypoints advance on pass-by; **inside-the-turning-circle goals hold the wheel straight until the target falls outside** (else the arc orbits forever); renderers read the kinematic `rs.heading` for free. GPS mode: the projected fix is the carrot under the same kinematics; mower in **GPS mode** (bound + `geoFit()` quality ≠ none), else **simulated** boustrophedon over cells outside all wall loops (ellipse-ring fallback when loops fill the rect). Unbound = autonomous demo (run 90–180 s → return → dock 60–120 s, hash-desynced; runs in kiosk/view). Click (2D + 3D `userData.kind='robot'`): bound → `vacuum.return_to_base`/`lawn_mower.dock` when active else `vacuum.start`/`lawn_mower.start_mowing`; unbound → flip run↔return. LED/state palette via `robotLedColor` (cleaning/mowing green + spin/bob, returning blue, docked amber breathing, paused amber, idle dim, error red blink). 3D: docks build under `_keyRobots`; rigs are persistent per-frame objects (`_robotRigs`, `_robotRigGroup`) mutated in place like humanoids; both ride their OWN **`robots` layer** (2026-07-31, split off `sensors` — `Layers2D.robots` absent = on, `robots: false` in `SIMPLE_LAYERS` to preserve the simple-floorplan look; `hitRobot` early-returns when hidden = untappable, 3D raycast free via `.visible`; `_keyRobots` needs no flag — setLayerVisibility runs per tick). **Position-info overlay** (`RobotFixture.showPosInfo?`, item-level, absent = off; "Show position info" sidebar checkbox): `Planner.robotPosInfo(r)` (runtime, per-frame-safe; exported `RobotPosInfo {mode:'live-map'|'gps'|'sim', rawText, worldX/Y, headingDeg}`) resolves vacuum raw→`vacuumRawToWorld` / mower GPS fix / sim fallback; 2D `drawRobotPosInfo` draws a crosshair at the PROJECTED (un-eased) reported point + dashed connector to the drawn body when >50 mm apart (`ROBOT_POS_DELTA_MM`) + a 3-line monospace plate (raw / → world mm / mode · Δ); 3D deliberately skipped v1 (2D-first diagnostic, recorded-pins precedent); both kinds get a `→ x, y mm · mode` sidebar readout. **Manual calibration nudges** ("Align position" sidebar row — vacuum with posEntity/valetudoId, mower with a GPS binding): ←↑↓→ adjust `posOffsetX/Y` by the shared `diorama:moveStep` (↑ = +Y world), vacuum-only ↺/↻ 0.5°/5° on `posRotDeg`, Reset clears; one undo step per click. The MOWER now honours `posOffsetX/Y` as a world-mm GPS TRIM — `_mowerGps` adds it to the projected fix BEFORE the inYard/`clampToBoundary` check (trim participates in the yard clamp); see the plan-rotation sign-exception note (mower trim = vector). **"Calibrate to dock"** (mower GPS block button): `Planner.calibrateMowerToDock(r)` — park the mower on its dock, click → solves the trim from the UNTRIMMED/unclamped `latLonToPlan` projection so the reported fix lands at the placed dock (r.x, r.y); refuses (false) on non-mower / no fit / no fix; saves itself = one undo step. **Dock rotation + front** (`RobotFixture.rotation?`, repo screen-CW deg, BOTH kinds; sidebar "Rotation (°)" row; `rotateFloorContent` robots loop `bump(it)`): at rotation 0 the dock OPENING faces world −Y (front = local −Y ⇒ `frontVectorPlan(rot) = (−sin r, −cos r)` — the pre-existing 3D build direction, byte-identical at 0); 3D `grp.rotation.y = −rot·π/180` (the `_buildFurniture` yaw idiom) + an emissive entry strip on the base's front edge (both kinds); 2D rotated dock rect + an ALWAYS-drawn front chevron at the opening; hit tests layered rotated-rect OVER the legacy centre circle (strict superset). Pure `dockParkedHeading(rot)` = **`+frontVectorPlan` — nose OUT of the mouth** (0 → −π/2, 90 → π, 180 → +π/2, 270 → 0): mower SPAWNS parked and the docked branch EASES yaw onto it under the bicycle yaw ceiling (never spins in place); vacuum spawn heading stays 0 (controller goldens pin it). **REVERSED 2026-08-09 (user-reported "the mower is docked 180 degrees incorrectly in the dock so it ends up intersecting the wall")** — the original convention aimed the nose INTO the dock, i.e. at its back wall and whatever the dock backs onto; measured on the real rigs the 3D mower's front reach is 276 mm against a dock back-wall inner face at 230 mm, so the chamfered nose sat 46 mm inside it. **The heading was only HALF the fix**: the drawn rig is ~546 mm nose-to-tail (nose, drive wheels and skirts all overhang the nominal 450 mm `bodyD`) while the dock's usable depth is ~494 mm, so a centre-parked body buries ~40 mm of itself whichever way it faces. Pure `dockParkedPoint(r)` + `MOWER_DOCK_PARK_OFFSET_MM` (60) seat a MOWER that far forward along the front vector (rear reach 270 − 60 = 210 < 230, clear at every rotation, nose poking out of the opening like a real mower in its carport); a VACUUM returns the dock ORIGIN unchanged (round puck, no nose, symmetric overhang — golden controller probes pinned). Applied at THREE sites — `_spawnRobot`'s pose, the docked/returning steering target `home` (clamped FROM the parked point, so ease / arrival / the relocation snap can never disagree) and canvas-render's no-controller-state fallback; the offset is far inside `arriveMm` (420) so every "arrived at its dock?" test is unchanged, and `calibrateMowerToDock` deliberately still targets the dock ORIGIN (it calibrates a fixed user-placed landmark and 60 mm is inside GPS noise). NB rotating a dock now moves its parked point too, so a docked mower drives a short re-seat leg (still never a spin in place). The rigs' forward axis was measured CORRECT in BOTH renderers (drawn nose ≡ `RobotState.heading`, dot 1.0000 at 0/45/90/180/270/117°) and is now permanently pinned — this was a parking-convention fix, NOT a cover-up for a forward-axis error, so never "fix" a parked-pose complaint by flipping the driving convention. **2D mower body is a heading-rotated rounded RECT** (600×450 matching the 3D box — `bodyD` 450 is ALONG travel, `bodyW` 600 across; `ctx.rotate(−heading)`, local +x = forward; nose bar replaces the centre tick; LED/progress-arc/label anchor off the half-diagonal; parked-heading fallback when no controller state); vacuum body stays a circle. **Mower OUTDOOR CONTAINMENT (2026-08-05, user-directed)**: EVERY position-writing mower branch routes through `Planner._mowerAdvance` — a step commits only if LEGAL (endpoint not inside a BUILDING loop + segment crosses no nav-solid run; `wasInside` forgives an already-indoors mower so it can leave through a door but never cross a wall) AND CLEAR (an 800 mm forward probe ≈ turn radius + body length — the PREDICTIVE half that makes deflection kinematic); illegal → re-step toward the smallest-deflection escape bearing from a FIXED fan (0..±145,180° — no Math.random), else brake + wheel toward escape at the min-speed turn rate (the station-keeping discipline; max Δθ 0.0397 rad/step < the 0.042 ceiling). GPS: an INDOOR projected fix clamps the CARROT via `nearestPointOutsideLoops` (in `_stepMower`, deliberately NOT `_mowerGps` — `robotPosInfo` keeps reporting the raw fix, the overlay delta stays honest). **GARAGE EXCEPTION (2026-08-08, user-reported "mower parked past the wall instead of inside the dock" — supersedes the old "indoor dock parks at the nearest outdoor point" rule)**: the loop(s) CONTAINING the dock are mower-legal — a real mower docks in a garage/shed/sunroom — gated on REACHABILITY (`_mowerDockUnreachable` = dock in a loop with NO door on its boundary; door test = `doorSpanCenter` within `MOWER_CONTAINMENT.dockDoorReachMm` 200 of the loop boundary via the shared `_mowerDockDoors`; unreachable → byte-identical shipped fallback, park at nearest outdoor point + the amber warning, now reworded to "room with no doorway"). `_stepMower` filters the dock's loop(s) out of the forbidden list (`dockLoops`) for the docked/returning branch AND the GPS clamp (a fix in the shed is honest, both directions); simulated MOWING keeps the unfiltered loops (mowing stays outdoors; `wasInside` forgiveness covers leaving). Wall-crossing stays fully enforced — entry is only ever through the doorway. **Doorway ROUTING (same batch — the greedy deflection steerer DEADLOCKS when the straight line to the dock crosses the room boundary far from the door; probe: corner door + far-corner dock never converged at ANY width 800–1200, stuck at a stable pocket; width was NEVER the issue — an aligned 800 mm default door threads fine)**: `_mowerDoorWaypoint` — when the mower and its target are on OPPOSITE sides of the dock room, the target becomes a point `dockDoorWaypointMm` 700 past the door span centre on the target's side (normal sign by `pointInAnyLoop` probe, 700→300→bare-centre fallback; door picked nearest the DOCK, never the mower — mower-relative oscillates between doors while rounding the building); the side FLIP is the phase transition (both inside → null → normal leg, no extra state); waypoint legs run WITHOUT `stop` (braking at the threshold stalls astride the span); wired into docked/returning, GPS both directions, and the mowing/ellipse EXIT. Known v1 limitation (documented at `_mowerDockUnreachable`): reachability is boundary-proximity, not door-graph — an interior door to another forbidden room false-passes. **Room-exit routing + GPS relocation (2026-08-09, user-reported "the mower has shown as going inside the house and stopped inside" — root-caused on the real 19-room plan: 13/19 in-room starts deadlocked; a mower ends up indoors when walls are drawn/closed around it (`wasInside` forgiveness) or via the one-drag-stale loop cache, and the dock-only router left it with just the greedy escape fan)**: (Prong A) `_stepMower` computes the room the MOWER is standing in per step and `doorWp` routes across THAT room's boundary FIRST (door picked nearest the MOWER via `_mowerDoorWaypoint`'s new trailing anchor params, default = dock so all shipped call sites are byte-identical; standing in the dock's own room keeps the dock anchor — loop-object identity off the shared cache), falling back to the dock-room routing; applies to every branch through the one shared closure. (Prong B) GPS branch only: movement-based stuck accounting (`RobotState.stuckRefX/Y/T`, runtime-only; `MOWER_CONTAINMENT.stuckMoveMm` 300 / `stuckRelocateS` 8 — MOVEMENT, not distance-to-carrot, so a long legitimate detour that keeps moving can never trip it) — a body that hasn't moved 300 mm net in 8 s SNAPS onto the clamped carrot (the real mower IS at the fix; the stuck body is a display error — the humanoid ground-truth-respawn rule; gliding would redraw the drive-through-walls artifact), gated on the carrot being legal (`nearestPointOutsideLoops`'s two-sided fallback can return an interior shared-wall point — there the mower HOLDS, guarded not fixed); stuck fields cleared on every non-GPS step. SIM mowers never relocate (synthetic bodies never teleport across walls — the humanoid synthetic-rig rule); a doored trap that CIRCLES (net movement > 300 mm) is Prong A's job by design, Prong B catches only genuinely stopped bodies (measured + commented). **Prong B also covers the DOCKED branch for BOUND mowers (2026-08-09, user-reported "the mower docking still is not aligned" — the deck-side approach crossed the long wall far from its end and wedged at the corner; docked never takes the GPS branch, so it had no backstop)**: `dockTruth = act === 'docked' && !!r.entity_id` keeps its own stuck accounting (same constants/fields) and past 8 s of no movement snaps the body onto `home` with `dockParkedHeading` — the entity state IS ground truth (the machine is physically on its dock; `home` needs no legality guard, it is the branch's own clamped steering target); `returning` deliberately excluded (mid-journey, no truth point) and unbound demo mowers never snap; the non-GPS stuck-field wipe is gated on `!dockTruth` so each mode earns its own full window. NB the true-stop class only occurs in slots narrower than the turning circle — wider wedges eventually grind free (measured). **`BOUNDARY_WALL_KINDS`** (4 fences + hedge + railing): solid runs (fences contain the mower; gates pass) but their loops are NOT building interior — `buildingWallLoops()` feeds BOTH the guard and `mowerSweepWaypoints` (a fenced yard sweeps as lawn, was 0 waypoints → ellipse fallback), and `canvas-interact.isFenceLikeKind` DELEGATES to the same set. Building loops, sweep waypoints and closed wall loops share one per-floor cache (`_wallLoopEntry`, keyed on an FNV wall-GEOMETRY hash + floor dims — (2026-09-26 review batch); the old floorId:configRev key went one drag-gesture stale because a vertex drag mutates walls without a save); the vacuum/mower LOS test reads a per-floor `_navSolidRuns` cache keyed on the wall + opening hash (geometry.ts exposes the same precompute split as `solidNavRuns` + `segCrossesRuns`, which `segCrossesSolidWall` now simply composes). `translateFloorContent` also shifts a VACUUM's calibrated `posOffsetX/Y` (mower GPS trim untouched) and every camera `camCalib` plan point. Test page `robot-test.html` (`ROBOT PASS 298/298` — incl. §g/§g2/§h parked pose (nose vs the dock's own MEASURED entry strip, seated body vs the dock's MEASURED back-wall obstruction, 2D pixel-measured nose bar, at 0/90/180/270 + a non-axis angle, each negative-controlled against a full pre-fix source rebuild; NB the 2D nose-bar pixel filter must stay min-channel-based with a ±40 guard — the white bar sits over the state-coloured body stroke, so an amber docked LED tints it and a tight ±14 spread finds nothing), window/door twin LOS, 4000-step every-step containment, GPS clamp + honesty, gate passability, the garage-exception matrix incl. the adversarial corner-door fixture + doorless fallback, §e room-exit/relocation (doored-trap exit w/ router-nulled negative control, doorless trap relocating at exactly 8 s, interior-carrot hold, detour non-regression, sim-never-teleports, anchor-pick matrix), and §f docked-bound relocation (four harness-only negative controls prove every pin discriminates).

### Smoke / CO detector fixtures
`SafetySensor` (`Floor.safetySensors`, repairFloor + defaultFloor backfill `[]`) — ceiling-mounted detector, kind `smoke` (red) / `co` (amber), bound to a binary_sensor ('on' = ALARM). Standard canvas-fixture recipe: tool `safety` (⚠️ Smoke/CO; free placement, NO wall snap), `drawSafetySensors` (2D disc; alarming → expanding pulse rings + halo, `performance.now()`-based), `hitSafetySensor`, drag kind `safety`, sidebar `_section('safety', 'Smoke / CO', …)` (kind dropdown, bind, Test button — disabled when bound), 3D `_safetyGroup` (ceiling disc at 2743 + LED; alarming → emissive glow + 3 expanding flat rings) riding the **sensors** layer under `_keySafety` — which three-view **forces every frame while any detector alarms** (the fireplace idiom; ring animation needs per-frame rebuild). Unbound: clicking the detector (2D + 3D, `userData.kind='safety'`) or the sidebar Test button flips `localState` (manual trigger); bound detectors are display-only. Bound ids are config-path in `_isSlowEntity`.

### Appliance door animation (unbound liveliness)
Appliance doors are **pivot groups built CLOSED** in `_buildFurniture` and registered in `_applianceDoors` (fridge side-hinge ~76°, dishwasher + stove fold-down ~79°, microwave side 90°, washer porthole ~99°; dryer/tv skipped). `_advanceApplianceDoors` (end of `updateTargets`, per-frame) eases a fixture-id-keyed blend (τ≈0.25 s, survives `_keyFloor` rebuilds — re-applied at registration so no pop) toward OPEN when: (a) bound fridge `doorEntity` on (via `ctx.doorSensorOpen` — this replaced Batch A's build-time swung door), (b) unbound + `localState` on/playing (manual click trigger via `toggleItem`), or (c) unbound + a rig ANCHORED to that furniture id (`h.activityAnchor.furnitureId`) OR any RAW target within 1100 mm dwelling >1.2 s (anti-feedback rule: raw positions only). The `_keyFloor` appliance hash still contains the fridge door term (harmless — rebuild re-applies the blend).

### Glass-house floor/stairs transparency + stair cutaway
Under `glassHouse`: the active floor slab builds `transparent, opacity 0.45, depthWrite ON` (all three slab paths; blob-shadow decals still read), and stairs-family meshes build at 0.35. Stairs-family materials (outline shells skipped; one tag per unique material) are enrolled in the cutaway system with `userData.cutFloor = 0.12` — `_updateWallCutaway` now honors a per-mesh `cutFloor` (walls keep the 0.06 default), so foreground stairs fade but stay legible. `baseOpacity` respects the glass-house build opacity (no pop on toggle); glassHouse reaches `_keyFloor` via `configRev`.

### Cinematic slow-orbit camera
`Scene3D.cinematicOrbit?` (persisted; 🎬 overlay button next to 🎥 + a "Cinematic orbit" 3D Scene checkbox). `_updateCinematicOrbit` (in `_animate`, after `_updateAutoFollow`) advances camera azimuth ~0.08 rad/s (~78 s/rev) preserving horizontal radius + height ("current zoom"). Composes cleanly with auto-follow because auto-follow preserves the current azimuth each frame (target + distance from auto-follow, azimuth from the orbit); auto-follow off → orbit center eases toward the active-rig bbox (floor center if none). Shares the manual-orbit 6 s pause timer; the Sims-cam 45° azimuth snap glide is SKIPPED while orbiting (the `_simsCam` flag itself is left intact).

### Floor ordering & per-floor disable
`Store.floors` array order is the canonical floor order (index 0 = LOWEST story) — glass-house ghost stacking, stair-link roles, and BLE floor ranking read array order, and `Planner.moveFloor(id, ±1)` (splice-swap + save + emitConfig) reorders everything at once. **DISPLAY is reversed**: the sidebar Floors list + the kiosk/view topbar select render via the pure `floorsDisplayOrder(floors)` (geometry.ts, reversed shallow copy — highest story on top, elevator-panel intuition); the ▲ button = `moveFloor(id, +1)` (up the DISPLAYED list = higher story = higher index), ▼ = `−1`. **Move plan nudges**: a "Move plan" row under "Rotate plan" — ↑↓←→ buttons calling `translateFloorContent` (↑ = +Y, world +Y is screen-up) + `save()`/`emitConfig()` (one undo step each; no rect change/clamp), step select fixed METRIC (10/100/500 mm, 1 m — deliberately ignores `store.imperial`; structural units), persisted device-local in `localStorage['diorama:moveStep']`.

**Three-state visibility — show / peek / hide**: `Floor.peek2d?: boolean` (in repairFloor's list) + the existing `disabled`. Derived tri-state: `disabled` → hide (exactly the old disable — all gates unchanged); else `peek2d` → peek; else show. `Planner.cycleFloorVisibility(id)` cycles show→peek→hide→show (invariant: never both flags). Sidebar button icons: 👁 show / an authored inline SVG peeking-monkey glyph (`_peekGlyph` — no such emoji exists) / 🙈 hide. **Peek** = enabled (appears in pickers, BLE, etc.) AND its wall polylines draw as a 2D onion-skin underlay when viewing OTHER floors — `drawPeekFloors` (canvas-render; pure selection `peekFloors(floors, currentId)` in geometry.ts): thin dashed `rgba(148,163,184,0.35)` ghost strokes + a dim floor-name tag, drawn after ground/heatmap before active walls, same world coords (stacked stories register when dims match), ALL UI modes, structure outline only (no doors/furniture, v1), NO 3D changes (glass house covers 3D). Test `floors-view-test.html` (`FLOORSVIEW PASS 32/32`). `Floor.disabled?: boolean` (in `repairFloor`'s explicit list) hides a floor from the live experience while keeping it editable — the point is coexisting test iterations of a plan. Gates: the kiosk/view topbar select lists `Planner.enabledFloors()` (falls back to ALL floors if every floor is disabled — never an empty picker); `setUiMode` to a non-edit mode `switchFloor`s off a disabled current floor (full switch semantics — view reset included); the `floor=` URL param ignores disabled floors outside edit mode; `three-view` filters disabled floors out of the `updateGhostFloors` call (keeping the current floor for index sanity — the builder skips `currentId` anyway); and Planner's cross-floor BLE loops skip disabled floors (`scanBermuda` proxy-MAC claiming, `_solveBle` floor ranking — a test copy with duplicate proxies must not win the floor pick — and `_fuseIdentities` radar gathering). Toggling rides `configRev`, which `_keyGhost` already hashes. Sidebar (2026-07-30 reorg): the pinned FLOOR PICKER is a compact click-to-switch row list (disabled rows dim with a suffix); the ▲/▼ reorder + visibility-cycle controls act on the CURRENT floor from the collapsible "Floor tools" section.

### Item locking
Every placeable (walls, mmWave sensors, motion, env, furniture, lights, switches, doors, windows) has `locked?: boolean`. Guards live in canvas-interact's mousemove drag cases (`item && !item.locked`) and the delete-tool branches — locked items can't be moved/rotated/resized/deleted **on the canvas**, but sidebar editing (incl. the 🔒 toggle via `_lockRow`) still works, and click-to-toggle on locked fixtures stays live. The RELEASE branches check `locked` too (2026-12-29) — a tried drag of a locked plate used to still run grid + wall snap and jump it up to 500 mm. **Press priority**: the wall BODY is hit-tested after every point fixture (and yields to mmWave sensors) — plates sit 60–70 mm off the axis, inside `hitWall`'s 150 mm reach; `identifyAt` matches, and a wall-body dblclick (kind cycle) is ignored when `itemBodyAt` finds anything under the cursor. Walls have a bulk lock/unlock button in the tools area (no per-wall editor exists).

### Undo/redo & delete key
**Undo/redo** (`Planner`, runtime-only, NEVER persisted). Snapshot history of serialized `Store` JSON: `_undoStack` / `_redoStack` + `_lastSnapshotJson` baseline. The single hook is **`save()`** — the choke point every store mutation funnels through (edit-mode only; `save()` no-ops outside edit). `_pushUndoSnapshot()` there pushes the PREVIOUS serialization onto `_undoStack` when it differs from `_lastSnapshotJson`, clears `_redoStack`, and re-baselines. **One step per text / colour field edit (2026-12-29)**: those fields save on every `input` (live preview), so `src/edit-gesture.ts` (installed by `num-commit.ts`) hands `_pushUndoSnapshot` an identity for the field being edited; a second save from the same edit only moves the baseline. The edit ends on `change`, `focusout`, or a pointerdown elsewhere (canvas presses don't blur). Because drags `save()` only on **release** (verified — `onCanvasMouseMove` never calls `save()`), a whole drag is ONE undo step; identical/no-op saves coalesce (serialize equality). Caps: `UNDO_CAP` = 50 entries AND `UNDO_BYTES_CAP` = 8 MB per stack, oldest dropped (`_trimUndoStacks`). `undo()`/`redo()` (edit-only, `canUndo`/`canRedo` getters) swap the displaced state onto the opposite stack and apply the snapshot through **`_applyHistorySnapshot`** → `_normalizeStore` (the SAME explicit field-list + `repairFloor` normalization loads use — extracted so the field list lives in ONE place, shared with `_applyLoadedStore`) but PRESERVING the current view (keeps the current floor id when it still exists, else floors[0]; keeps tool/pan/zoom; only clears transient drag/edit state + selections via `_clearTransientSelection`). Stacks CLEAR via `_resetUndoHistory()` called at the end of `_applyLoadedStore` — the single funnel for **initial load + switchConfig + newConfig + saveConfigAs + importConfig + importSh3dConfig + deleteConfig** (all route through `_applyLoadedStore`). Caveat: a firmware-driven `zoneCache` write (`_onStates` → `save()`) can record a snapshot, but only on an actual zone-polygon change (rare), not per frame. **`save({undo:false})` (2026-09-26 review batch)** persists WITHOUT an undo step — `_rebaselineSelection()` folds ONLY `currentFloorId`/`activeSensorId` into the baseline (any other unsaved difference is still captured by the next normal save); used by `setActiveSensor` and `switchFloor` (a floor switch / sensor click used to record a no-op step AND clear the redo stack). `save()` serializes ONCE and reuses that JSON for the localStorage write. **`_applyHistorySnapshot` reconfigures only CHANGED integrations**: per-subsystem signatures (`_integrationSigs` — mqtt/weather/alerts/neighborhood(+geo)/flights(+geo, weather lat/lon)/presence/calendar ids) are compared before/after, so undoing a furniture nudge no longer tears down the MQTT bridge, re-polls calendars or nulls the forecast arrays; it re-arms the Frigate feed when the bridge is up. UI: topbar ↶/↷ buttons (edit-only, disabled on empty stacks); keyboard **Ctrl/Cmd+Z** = undo, **Ctrl/Cmd+Shift+Z** / **Ctrl/Cmd+Y** = redo (in `canvas-2d._onKey`, after the edit-mode guard, ignored when focus is in a form control — see below).

**Delete key** deletes the CURRENT selection. `Planner.deleteSelection(): boolean` (edit-only) removes the highest-priority current selection — the same removal the delete TOOL performs, but keyed off the active-selection ids, not a cursor hit. Priority: **selected vertex → furniture → mmWave sensor → fixtures (motion/env/ble/alarm/calendar/thermostat/safety/alert/robot/camera/projector/valve/plug/info/action/solar) → presence zone → ground area → void area** (declarative table; robot delete also drops its `robotStates`). Stale active ids (item no longer on the floor) are cleared and skipped; a **locked** top selection refuses (returns false, no crash, no fall-through). A removal `save()`s (→ one undo snapshot) + `emitConfig()`s. **Vertex selection**: `Planner.selectedVertex` (`{kind:'pzone'|'ground'|'void'|'wall', itemId, index}`) is set on a vertex mousedown in canvas-interact (the `pzoneVert`/`groundVert`/`voidVert`/`wallv` drag branches), cleared on any fresh select-tool mousedown, `setTool`, and store load. Delete on a selected vertex removes THAT vertex: polygons refuse when it would drop below 3 points (return false; vertex kept); a wall vertex follows the delete-tool rule (2-point wall → whole wall removed, longer polyline → vertex dropped). Keyboard hotkeys (Delete/Backspace, tool picks, undo/redo) share the `isEditableTarget()` guard (`src/dom-utils.ts`, pure/dependency-free so tests bundle just it) so nothing fires while typing in an INPUT/TEXTAREA/SELECT/contentEditable. **Hotkey master switch (2026-07-30, user-reported "tool selection still keeps inadvertently happening when typing")**: `Planner.hotkeysEnabled` (device-local `diorama:hotkeys`, absent = ON, `setHotkeysEnabled` persists + emitConfig, never save(); Settings ▸ Display "Input" block). The investigated LEAK is STRUCTURAL, not a guard bug: clicking any non-focusable surface (collapsible header, list row, canvas) drops focus to `<body>`, where plain keys are legitimately live — undistinguishable from intentional shortcuts, hence the switch. With hotkeys OFF: tool letters/digits, Delete/Backspace, arrow-nudge are DEAD; Ctrl/Cmd+Z/Y/0, Escape (latch cancels), Enter (latch finish), Space pan-hold stay live (modifier combos + already-armed-latch keys can't fire from typing). Test page `test-pages/undo-test.html` (`UNDO PASS 59/59`; bundles the real `Planner` + `dom-utils` via esbuild + fake HaApi, same harness as config-test). **Typing protection v3 + REBINDABLE hotkeys (2026-08-07, user: "still experiencing tool behavior changes as a result of typing… I also need a method to set key binds")**: (1) focusing ANY editable target in edit mode REVERTS the tool to Select (canvas-2d `_onFocusIn`; setTool already clears every draw/placement latch, and the pending furniture/vehicle/custom kind is inert once `tool !== 'furniture'` — verified, documented at the site) — no armed tool survives into or out of a typing session; (2) `HOTKEY_BLUR_GRACE_MS` 1000 — plain-key bindings are DEAD for 1 s after focus leaves an editable (`_onFocusOut` stamps `_lastEditableBlurAt`; modifier combos/Escape/Enter/Space resolve above the grace check); (3) **`src/keybinds.ts`** (pure, zero-import): `KEYBIND_ACTIONS` catalog (8 `tool.*` + `tool.motionAlt` 'm' + `deleteSelection`/`deleteSelectionAlt`), device-local `localStorage['diorama:keybinds']` (action→key; explicit `null` = DISABLED binding), `resolveKeyAction`; canvas-2d `_onKey` resolves plain keys through it; HARD-CODED (documented at module top): Ctrl/Cmd combos, Escape, Enter, Space pan (e.code), arrow-nudge — all still under the `hotkeysEnabled` master switch, which kills the whole rebindable class above the resolver. Settings ▸ Display ▸ Input "Keyboard shortcuts": per-action rebind capture (button keydown `preventDefault`+`stopPropagation` — a `<button>` isn't an editableTarget, capture would otherwise fire the old binding), ✕ disable, Reset all; duplicate keys rejected. Tests `keybinds-test.html` (`KEYBINDS PASS 65/65`) + sensor-focus §D/§E (NB pre-existing C5 needed an `await sleep(grace+120)` — the grace itself is §D's subject; no production behavior softened).

**Hot-selection gate + placement autofocus** (the "typing a name deletes the sensor" fix): the Delete/Backspace HOTKEY additionally requires `Planner.selectionHot` — a runtime boolean set by `markSelectionHot()` from every interactive selection path (the 23 deletable `setActive*` setters + all canvas-interact selection/vertex sites), reset cold in `_applyLoadedStore` + `setUiMode` — so a PERSISTED selection (`activeSensorId` survives reloads) can never be deleted by a stray keypress in a fresh session (the delete TOOL + sidebar buttons bypass the gate; `deleteSelection` itself unchanged). Root cause of the report was typing into a never-focused field: keys fell through to body → hotkeys. Primary fix: every named-fixture PLACEMENT (18 canvas-interact creation sites) calls `markNewlyPlaced(kind, id)` (runtime `Planner.newlyPlacedFocus`, also heats the selection); `Sidebar.updated()`'s `_maybeFocusNewlyPlaced()` focuses + selects the editor's Label input (tagged `data-label-for=${id}`; ~3-frame retry; SKIPPED under 900 px where the overlay sidebar closes after placement) — typing after placing lands in the name field. Re-selection of an existing item never steals focus. **Focusin cooling (the "renaming a yard area deletes it" fix)**: canvas-2d's window `focusin` listener (`_onFocusIn`) sets `selectionHot = false` whenever ANY editable target gains focus — the in-input keystroke was already guarded by `isEditableTarget`, but the selection stayed hot through a typing session, so a stray blur (tap-away, Tab, tablet keyboard dismissing) + Backspace hit the body and fired `deleteSelection` on the still-selected item. A typing session now DISARMS the delete hotkey until a canvas / sidebar-row re-selection re-heats (the placement autofocus therefore also cools — protective; delete TOOL + sidebar Delete buttons unaffected). NB `setActiveGroundArea` TOGGLES (second call with the same id deselects) and `deleteSelection` is a PRIORITY list where the always-set `activeSensorId` outranks ground areas — both bit the regression test. Tests: `sensor-focus-test.html` (`SENSORFOCUS PASS 28/28` — bundles the REAL sidebar AND canvas-2d (`import './canvas-2d.js'` in the entry): copy `tsconfig.json` into the temp src dir (else esbuild leaves raw decorators → parse error) + `--alias:lit=...node_modules/lit/index.js` + `--alias:lit/decorators.js=...`; fake HaApi needs `states:{}` and the `onState`/`onConn` method names; run with `--window-size=1200,900`); ruler-dims-test grew to 63/63 (hot-flag transitions; later 107/107 with live drag dims + the door swing-arc fix).

### Wall kinds & clipped floor
`Wall.kind` (`WallKind`): `full` (2743 mm / 9 ft, default), `half` (1372), `railing` (914 / 3 ft — posts + top/bottom rails + balusters in 3D, thin line + ticks in 2D), `invisible` (renders as a faint dashed 2D line, nothing in 3D). New walls take `planner.pendingWallKind` (picker appears in the tools area when the Wall tool is active); double-clicking a wall body in Select mode cycles the kind among the SOLID kinds only — fence/hedge kinds sit outside the cycle and are left untouched (2026-09-26 review batch) (a dblclick used to turn a picket fence into a 9 ft wall; change a fence's kind in the sidebar). The 3D floor is **clipped to closed wall loops**: `closedWallLoops` (geometry.ts) traces self-closed polylines plus chains stitched by **nearest-node clustering within 25 mm** (`WELD`/`EPS`, raised from 1.5 mm so it heals the small 3–22 mm gaps already baked into saved plans — safe because the 2D grid snap is 100 mm and walls are 80+ mm thick, so no distinct parallel walls fall within 25 mm) — each loop becomes a `ShapeGeometry` floor patch (texture repeat 1/800 to match the plane path's mm scale). Invisible walls count toward loops — that's their purpose (close a floor region without drawing a wall). No closed loops → classic full-rectangle floor.

### Wall openings (doors / windows)
Doors and windows **snap onto the nearest wall** on drop and on move-release (`snapOpeningToWall`, ≤500 mm: position lands on the wall axis, rotation aligns to the segment keeping the nearer of the two directions so the hinge side survives). `wallCutsForSegment` (geometry.ts) computes the solid sub-intervals of each wall segment minus door/window spans, and carries each **window's `sill`/`height`** on its `WallOpeningCut` so the 3D builder can size the runs per-window — note a door's (x, y) is its **hinge**, so its span center is offset via `doorSpanCenter`. 2D strokes only the solid intervals (visible breaks; the 2D plan is unaffected by sill/height). 3D builds solid runs full-height (walls are 2743 mm ≈ 9 ft); a window keeps a **sub-sill (0→`sill`) + header (`sill`+`height`→top)** — both per-window, defaulting to 900 / 800 → 900 / 1700 (`WINDOW_DEFAULTS` in geometry.ts) — and a door keeps a lintel (2050→top) above the 2000 mm panel. Each sub-sill/header/lintel is extended **~3 mm INTO the abutting jamb runs** (`JAMB_OVL`) so its end-cap faces aren't coplanar with the jamb (coincident transparent faces hatch into thin vertical seams up the wall — the coincident-face gotcha; overlap buries the caps, never a gap). Open door/window panels swing/tilt/slide out of a real gap.

**Window kinds** (`Window.kind`: `single` (default, legacy one-pane) / `double_hung` / `casement_pair` / `sliding` / `picture` / **`bay` / `bay_bench` (2026-07-30)**) drive the 3D pane composition in `_buildWindows` (all item-level, no `repairFloor`): single tilts outward when open (every sash motion scales with the resolved `doorOpenFraction` since the (2026-09-26 review batch), so a cover-bound window at 40 % opens 40 % instead of snapping fully open); double_hung stacks two sashes at offset depths split by a horizontal meeting rail and slides the lower sash up behind the upper on open; casement_pair splits a vertical center mullion with two leaves hinged on their outer edges that swing open symmetrically; sliding places two side-by-side sashes at offset depths and slides the movable one behind its neighbor on open; picture is a fixed pane (open = tint only). **Bay family**: three-pane assembly projecting OUTWARD — projection side from the pure `bayProjectSign(w, loops)` (local +Z is the INTERIOR by the shade/curtain-rod convention; loop-probe resolves honestly, no-loop falls back −Z); `bayPlan(W)` (returns 28 % of W, depth min(600, sideRun) ⇒ splay ≤45°); kind-aware defaults via `windowSillMm`/`windowGlassHMm`/`windowDefaultWidth` (bay 450/1500/1800; others unchanged — `wallCutsForSegment` resolves sill/height through these so cut and glazing can't disagree); centre pane is the operable awning sash, returns fixed; CURTAINS GATED OFF for bay kinds; knee wall + head board + roof + corner posts. **`bay_bench`** adds a cushioned window seat registered as a REAL SitSpot in `updateFloor`'s window pass (`win:<windowId>:0`, seatY = sill, front normal INTO the room — back to the glass, `soft: true` so pets curl; SitSpots are NO LONGER furniture-only) and is EXCLUDED from the `gaze_window` anchor list (the standing anchor fought the seat). 2D: protruding trapezoid notch + cushion bar. Mullions/rails are **opaque frame bars, thicker than and overlapping the glass** so their shared planes hide (no coincident-face hatching against the transparent sashes). Sidebar Windows editor adds the kind dropdown + sill/height (mm) inputs. Window kind/sill/height changes ride `configRev` (already in `_keyDoors`).

### Window glass & curtains
Glass across all five window kinds is LIGHT GREY `#c9ced4`, opacity 0.16
closed → 0.08 open (interpolated by `doorOpenFraction`), and **0.42
near-opaque behind a CLOSED curtain** (the daylight-block cue — daylight is
the preset sun, there is no per-window light to occlude; ghost floors build
no windows). **Curtains** are per-window config, NOT a fixture:
`Window.curtain?: {style: 'horizontal'|'vertical'|'split', side?, entityId?,
color?}` + `Window.curtainPos?` (0..100 unbound slider). Styles: roman shade
rising with fold ridges / one drape drawing to `side` / center-split pair;
interior-face rod, panels proud of the glass (coincident-face safe). Openness
= bound entity through `doorOpenFraction` (cover/binary_sensor/switch) else
`curtainPos`; eased via `_curtainBlend` (survives rebuilds, reset on floor
switch). `curtain.entityId` is config-path; state hashed into `_keyDoors`
(coverEntity idiom). 2D: interior curtain tick (solid closed / dashed open).
**Curtains are INTERACTIVE (2026-08-08, user-requested)**: `Planner.toggleCurtain(w)`
— bound cover → STATE-PICKED `cover.open_cover`/`close_cover` (the valve
precedent, never a blind toggle), switch → toggle, binary_sensor display-only,
unbound → flip `curtainPos` 0↔100 (edit = one undo step; kiosk session-only;
view refuses); `Planner.curtainFraction(w)` is the one openness rule (mirrors
the renderer's `_resolveCurtainFrac`). 3D: `'curtain'` is IN the click union —
fabric panels stamp `fixtureId`/`entity_id` and resolve BEFORE the parent
window (deadbolt-over-door layering); the ROD stays pass-through→window;
dblclick no-op; Alt+click identifies the window. 2D: the tick is a real hit
target — the exported `curtainTickPx(view, w)` (canvas-render) is the ONE
band geometry both `drawWindows` and `hitWindowCurtain` consume (they can't
disagree); hit priority AFTER `hitWindowEnd` (the band runs the full span
inside the ~10 px endpoint tolerance — curtain-first would make curtained
windows un-rotatable) and BEFORE `hitWindow`; edit mode uses a press-only
`windowCurtain` drag kind (windows toggle at mouseup click-vs-drag, so a
plain click-path hook would be swallowed by `dragJustEnded`); kiosk clicks
+ pointer cursor wired. NB the 2D tick sits on the OPPOSITE flank from the
3D drape (screen perp `(−dy,dx)` = window-local −Z vs the drapes' interior
+Z) — same flank as the coverEntity blind tick; a plan tick is a symbol,
documented at `curtainTickPx`, don't "fix" one in isolation. Bay kinds now
gate the 2D tick too (3D already did — symbol and model agree).
Sidebar Windows editor "Curtain" sub-block. Test `curtain-test.html` (71/71).

### Wall editing preferences (angle/grid/weld toggles + Alt free placement, 2026-07-28)
Three DEVICE-LOCAL prefs (localStorage `diorama:wall:angleSnap`/`:gridSnap`/`:weld`, absent =
ON — joins the `diorama:moveStep`/`diorama:view`/`diorama:sidebar:collapsed` device-local
family; runtime `Planner.wallAngleSnap`/`wallGridSnap`/`wallWeld` + setters that persist +
`emitConfig` but NEVER `save()` — deliberately outside the undo choke point; toggling is
store-byte-identical, test-pinned). Gating is centralized in the exported
`resolveWallPoint(p, prev, next, raw, free)` (canvas-interact; `snapVertex15` then
`snap(_, WALL_GRID_MM = 10)` — **wall vertices always used a 10 mm grid, NOT the 100 mm
GRID_MM**, now named) called identically by draw-mousemove (sets `p.cursor`), draw-click
commit, and the `wallv` drag — so the live-dims rubber-band chip and the commit agree BY
CONSTRUCTION (the cursor previously missed the 10 mm quantization). `free = e.altKey`:
**holding Alt suspends all three for the gesture** (mouseup gained an optional trailing
event param so release-time weld sees it; touch paths pass none = snaps ON, tablets use the
checkboxes). All three `connectWallEnds` sites gate on `wallWeld && !alt`. Untouched:
`snapOpeningToWall`, fixture wall-snaps/ganging, door/window rotate 15°, zone editor
`snapVertex15`, non-wall grid placement (pinned OFF-state test). Sidebar Tools section hosts
an always-visible "Wall editing" row (3 checkboxes + the Alt hint) under the wall-kind
picker. Test `wall-edit-test.html` (`WALLEDIT PASS 55/55`).

### Wall endpoint welding
`connectWallEnds` (canvas-interact) welds a wall's endpoints within 250 mm onto other walls — endpoint-to-endpoint (corner joins, preferred) or onto the closest point anywhere along a segment (T-junctions), plus a wall's own far endpoint (closing room loops). LOCKED walls are still valid weld **targets** (`bestWeldTarget` no longer skips them — being snapped ONTO doesn't mutate them, so an invisible room-divider can weld onto a locked structural wall); the locked wall just can't be a weld **source** (the `wall.locked` guard in `connectWallEnds` / the drag flow keeps it put). An end never welds onto its OWN neighbour vertex (a stub under 250 mm used to collapse to zero length). Runs after vertex drags and draw-finish (per-endpoint weld) and after whole-wall moves (single-delta translate so the shape isn't distorted). Welding wins over the 15° angle snap at connection points.

### Imported 3D model (Sweet Home 3D)
`Floor.model3d` (`Model3D`) holds placement metadata only (name, rev, scale mm/unit, x/y offset, rotation, opacity, visible). The OBJ/MTL **text lives in IndexedDB** (`model-store.ts`, db `diorama-models`) keyed by floor id — multi-MB exports don't fit HA user_data or localStorage. `three-view._syncModel` loads text async when `rev` changes and calls `updateModel3D`. SH3D exports **cm with Y-up**; default scale 10 mm/unit. The renderer scales X and Z by `-scale` (double mirror, determinant positive) to line up with the 2D plan. Re-import per browser; placement syncs via HA. **Imported materials are toon-converted** — `updateModel3D` calls `_toonConvertModel(obj)` after parse, replacing each mesh material with a `_mat({...})` toon material carrying the source diffuse `color` (MTL `Kd`) + `opacity` (`d`), CACHED per source-material uuid (shared MTL entries stay shared) and disposing the replaced originals; a material with a texture `map` is left alone (this text-only MTL path never loads maps, but the guard keeps a future textured import legible). So SH3D shells shade with the same toon bands as everything else. `meta.opacity` is applied over the converted materials.

**Structural `.sh3d` importer (`src/sh3d.ts`)** — a SEPARATE path that reads the native `.sh3d` archive and builds REAL editable Diorama data (floors / walls / rooms / doors / windows / furniture) as a NEW config, distinct from the OBJ visual shell above. Zero deps (imports only pure `geometry.ts`). Flow: `analyzeSh3dFile(File)` → `readSh3dHomeXml` → `convertSh3dHome(doc)`. **ZIP reader** (`readZipEntries`) is hand-rolled — EOCD scan → central directory → per-entry local header → method 0 (stored) / method 8 (deflate via native `DecompressionStream('deflate-raw')`); sizes/method read from the CENTRAL dir (local header may zero them via a data descriptor); encryption (flag bit 0) and ZIP64 (`0xFFFF*`) error clearly; a missing `Home.xml` → "older save, re-save with SH3D 5.3+". **Conversion**: SH3D coords are **cm** (×10 → mm) with plan **y-DOWN**; a SINGLE shared transform `tx=xCm·10−globalMinX+500`, `ty=globalMaxY−yCm·10+500` (Y-flip + 500 mm margin) is applied to EVERY level from the GLOBAL bbox, so stacked levels REGISTER and all floors get identical `w`/`d` (bbox + 2·margin, min 2000, grid-rounded up). `<level>` (sorted by elevation, lowest-first → `Store.floors` order) buckets `<wall>`/`<room>`/`<doorOrWindow>`/`<pieceOfFurniture>` by their `level` attr (no levels → one "Floor 1"). Walls → 2-point `Wall` kind `full` (zero-length skipped). Rooms → `Room{name, anchor}` where anchor = area centroid, or (concave) the first interior vertex-pair-diagonal midpoint (`interiorPoint`). Openings → nearest wall within 500 mm via `snapOpeningToWallLocal` (MIRRORS canvas-interact's `snapOpeningToWall` — kept dep-free so the module + test stay UI-free); `name`/`catalogId` matches window/fenetre OR `elevation>0` → `Window` (sill from elevation, height from the `height` attr) else `Door` (SH3D x/y is the piece CENTER; snap the center to the wall then offset back by w/2 so `doorSpanCenter(hinge)` recovers the center). Furniture → best-effort ordered keyword table (`FURNITURE_KEYWORDS`, specific-before-generic + a few FR terms; matched at a WORD START with camelCase/letter-digit ids split into words first, and short prefix-prone words also need a word end — "orange" was a range (stove), "woven" an oven (2026-09-26 review batch)) → `FurnitureKind` at its real width/depth footprint; unmatched pieces are SKIPPED (never spam blocks); gated behind an "import furniture" checkbox default ON. **Validation**: after conversion `closedWallLoops` + a room-anchor-in-loop test appends an "not enclosed by walls (open plan)" warning per open room (imported anyway). Every anomaly → `warnings[]`; the function never throws. **Planner**: `importSh3dConfig(name, floors)` mirrors `newConfig` but seeds `defaultStore()` then replaces floors (each through `repairFloor`) + switches. **UI**: Settings ▸ Data "Import Sweet Home 3D (.sh3d)" button (furniture checkbox + a confirm summary "`N levels, W walls, R rooms, O doors/windows, F furniture`" + a dismissible warnings list) AND a sidebar "3D Model" section button (distinguished from the visual OBJ import by a hint). `angle` is RADIANS, clockwise on screen = Diorama's own sense (`sh3dRotationDeg` converts the unit, never the sign — it was read as degrees and negated, so a 90° sofa imported at 358°). Test page `sh3d-test.html` (`SH3D PASS 49/49` — ZIP stored+deflate roundtrip, 2-level conversion counts + y-flip/translate/registration coords, door center→hinge round-trip, furniture mapping, open-room warning, old-format-no-Home.xml error).

### HA = source of truth (storage) — multi-configuration registry
The store persists via HA's `frontend.user_data` table as a **config registry** (`docs/DESIGN-roamers-config.md` § B): an index at key `diorama-configs` (`{version, activeId, configs:[{id,name,updatedAt}]}`) + one full-Store body per config at `diorama-cfg-<id>`. The legacy single `diorama` key migrates once (→ config 'Default') and is never written again. `localStorage['diorama:store:v1']` stays the ACTIVE body cache (instant paint) + `diorama:configs` mirrors the index; the index's `activeId` is the last-active config restored on next load. Saves debounce 600 ms; `switchConfig`/`saveConfigAs` FLUSH the pending save first (edits land on the old config) and rewrite the active-body cache (no stale bleed). Planner API: `listConfigs`/`switchConfig`/`saveConfigNow`/`saveConfigAs`/`newConfig` (fresh `defaultStore()` body, no bleed; flushes the old config's pending save first, then switches)/`renameConfig`/`deleteConfig` (refuses the last; tombstones the body `{}`)/`exportConfig`/`importConfig` — edit-mode-guarded; UI in Settings ▸ Data ("Configurations": dropdown, Save, Save as…, New… (prompt → brand-new blank config), Rename, Import ADDS a config + switches, Export, Delete w/ confirm, disabled at 1). (2026-09-26 review batch): `importConfig` validates BEFORE writing anything (`floors.length === 0` or a non-object floor → error; a dry-run `_normalizeStore` must succeed — `{"floors":[]}` used to write a broken body + index entry) and flushes the current config's pending save first like every other switch path; `_applyLoadedStore` cancels a debounced save queued before the load (it would push the stale pre-load body over the fresh one) and never restores an unbound toilet's mid-flush `localState 'on'`; the constructor seeds `activeConfigId` from the cached index so a pre-load save targets the right body. **Export envelope** `{diorama:2, name, exportedAt, store, userAvatarPacks?}` serializes the WHOLE store (roamers, avatar pools, bound entity ids, people, avatarPacks config, weather/geo/layers/customObjects/views3d) + user-imported avatar-pack bodies from IndexedDB — a fresh-browser import is self-contained; legacy bare-store JSON still imports (wrapped). **`Store.notes`** (free text) is a per-configuration description carried in `_loadFromHa`'s explicit field list (absent → undefined; `Planner.setNotes` trims-or-clears), edited via the Settings ▸ Data "Notes" textarea, and rides export/import with the rest of the store. Test pages `config-test.html` (fake-HaApi Map stub; `CONFIG PASS 66/66`), `offline-test.html`.

Connection settings (URL + token) use `diorama:url` / `diorama:token` in localStorage.

### Shared configurations (2026-10-09 — every HA user sees a published plan)
`frontend.user_data` is keyed PER HA USER, so a kiosk-tablet account or a family member used to open the panel to an empty Default (Export/Import was the only bridge). A config can now be PUBLISHED as static files under `<config>/www/diorama/shared/`: `index.json` (`{version:1, configs:[{id,name,updatedAt,sharedBy?}]}`) + `<id>.json` = the SAME `{diorama:2, name, exportedAt, store, userAvatarPacks?}` envelope `exportConfig` produces (built by the extracted `_buildEnvelope`, so a shared file imports by hand and a reader registers the sharer's user-imported avatar packs via `_importUserPacks`). Pure helpers in **`src/shared-config.ts`** (ZERO imports, the flights.ts idiom; never throws): `SHARED_WRITE_COMMAND = 'diorama_shared_write'`, `SHARED_DIR_REL`, `sharedChunkPlan`, `sharedWriteServiceData` (the ONE service-data builder) + `sharedWriteYaml(configDir='/config')` (renders the `shell_command:` block from the SAME field names — the `flightProxyYaml` precedent), `sharedUrl`, `parseSharedIndex`, `sanitizeSharedName` (`^[a-z0-9_-]{1,64}$` — excludes `.` and `/`, so `..`/paths can't reach the disk; `index` + `_probe` are reserved), `sharedErrorIsMissingService`.
- **READS** are plain fetches of `haBaseUrl + /local/diorama/shared/<name>.json?v=…` (index cache-busted with `Date.now()`, bodies with the entry's `updatedAt`; `cache:'no-store'`, 10 s abort); a 404 OR a non-JSON 200 = "no file" (some HA installs answer unknown `/local` paths with the frontend shell). In standalone mode a cross-origin HA won't let the browser read `/local/` — documented limit, use the native panel.
- **WRITES** go through a user-pasted `shell_command` (HA has python3 everywhere): **Linux caps ONE argv string at 128 KiB (MAX_ARG_STRLEN)** and a templated shell_command hands each rendered field over as one argv (HA: `cmd.split(" ",1)` → Jinja-render args → `shlex.split` → `create_subprocess_exec`, NO shell), so the client base64-encodes the JSON and sends `{name, seq, total, data}` chunks of ≤ `SHARED_CHUNK_B64` (96 KiB). The script is a `|-` literal block `python3 -c "…"` whose lines are all top-level (survives YAML indent stripping) and contain no `"`, `\`, `{{`, `{%`, `{#` (safe as one shlex token AND as Jinja text). It re-validates the name, keeps the partial as **`<name>.part<seq>`** (chunk s>0 is accepted only when `.part<s-1>` exists — a dropped/interleaved chunk aborts instead of assembling a SHORTER-BUT-STILL-VALID JSON, which a plain append did: dropping middle chunks of a repetitive payload decoded fine), and on the last chunk base64-decodes, `json.loads`-validates, writes `<name>.json.tmp` and **`os.replace`s it — atomic, readers never see half a file**. Verified with a real-python harness emulating HA's exact templated path (round trip of a 4-chunk 250 KB non-ASCII payload byte-identical; bad names, out-of-sequence, missing-middle and non-JSON all refused with the old file intact). **HA reports a shell_command that exits non-zero as a SUCCESS**, so every index write is VERIFIED by reading it back (`_writeSharedIndexEntry`); a mismatch → `sharedStatus 'error'` with a "check the HA log / www/ writable / www/ existed at startup" message. `www/` must exist when HA STARTS or `/local/` isn't served at all.
- **Planner**: runtime `sharedStatus` (`'unknown'` until a write is attempted | `'ok'` | `'needs-command'` (HA said the service doesn't exist — `code:'not_found'`) | `'error'`) + `sharedLastError`, emitConfig on transition. `_loadConfigs` fetches the shared index BEFORE validating `activeId` (the last-active config may be a shared one with no user_data entry); a shared-only active whose file can't be read falls back to the user's first own config. **Merge is computed, never persisted**: `configIndex` stays this user's own registry (no shared entries ever written to user_data); `listConfigs()` returns own configs (a shared id they own is marked `shared:true` with the shared name/stamp) + every other shared entry + a placeholder for the active id when it vanished (e.g. unshared elsewhere while open). `_hasConfig` (own ∪ shared) gates `switchConfig`; a shared config whose file can't be read REFUSES the switch (falling back to `defaultStore()` would publish a blank over everyone's plan). `_flushSave` on a shared active config publishes body → index (read-modify-write upsert, last-writer-wins) and NEVER writes user_data; writes are SERIALIZED (`_sharedJob` chain — overlapping flushes would interleave chunks of one file). `shareConfig(id)` RE-KEYS an id of `'default'` (or an invalid file name) to a fresh `_newConfigId` first — every user's first config is `default`, so publishing it under that id would shadow every other user's own Default; `_newConfigId` also avoids shared ids. `unshareConfig(id)` copies the body back into the caller's user_data (adding a registry entry if needed) and drops it from the index; the `<id>.json` stays on disk as an orphan (the command can only create/replace). `deleteConfig` refuses a shared config (unshare first). `renameConfig` on a shared config rewrites only the index name (stamp unchanged — no reload storm). `testSharedWrite()` writes `_probe` and reads it back.
- **Concurrency**: `refreshSharedIndex()` runs at load, every `SHARED_POLL_MS` 120 s (cleared in `dispose()`), and on `visibilitychange` resume. When the ACTIVE config is shared and its index stamp differs from `_activeSharedAt` (the stamp we loaded/wrote) it re-fetches the body and `_applyRemoteSharedBody`s it — the `_applyHistorySnapshot` shape (floor/view kept, `_reconfigureChangedIntegrations` — extracted from undo — restarts only what moved) but it NEVER writes back and **undo history RESETS** — skipped while a save is pending/in flight, a drag/zone edit is live, or there was a local edit (`_lastLocalEditAt`, stamped in `save()`) in the last 5 s (checked again after the body fetch).
- **Never publish what was not read (2026-12-29 review batch — all confirmed data-loss paths)**: `_activeSharedAt === SHARED_UNREAD` (−1) means the plan on screen did NOT come from the shared file (it was unreadable, so a private copy / cache is showing): `_flushSharedNow` refuses to publish it and the next poll reloads. `_loadBody` hands its stamp over via `_loadedSharedAt`, adopted by `_applyLoadedStore`; `activeConfigId` and the store always change in the SAME tick in every registry op. Index writes take a `make(prev)` callback applied to the entry ON DISK (never our cached copy — a rename used to revert another user's save stamp and vice versa); `make` returning null = no longer shared → the edit goes to the private copy. `save({undo:false})` (floor / sensor selection) never republishes a shared plan. A 200 login/proxy page for `index.json` no longer reads as "no shares" once an index was read. `dispose()` waits for an in-flight publish (`_sharedDraining`) before closing the connection — `panel.ts` must NOT close the adapter itself. The remote reload waits for half-drawn walls/polygons (`_sharedEditing()`).
- **Private configs, same rule**: `getUserData` answers null for BOTH "absent" and "failed", so `_readUserData` asks twice and `_loadBody` sets `_loadedUnread` when an index HA served before is gone too. `_loadConfigs` returns false (nothing changed) → retry every 5 s; a device without a cached plan shows a placeholder under `_bodyUnread`, which blocks `save()` until a load succeeds. Switch/delete refuse on an unread body (they used to write the wrong plan, or a blank, over it).
- **Permissions**: optional `HaApi.isAdmin?()` (panel adapter from `hass.user.is_admin`; `HassClient` → `undefined` = unknown = allow; `LocalApi` → false) + `userName?()` (→ `sharedBy`). `canUnshare` = owns a copy in their registry OR `isAdmin() !== false`. Editing a shared plan is governed by HA's service permissions on `shell_command.diorama_shared_write` (any user who can call it can edit).
- **Inert offline** (`sharingAvailable` = connected + `!isOffline` + fetch exists): no fetch, no poll, no UI. DEVIATION from the original spec: the Lovelace card's shared planner still READS (so a dashboard whose user's active config is shared renders it and picks up edits); it never writes (kiosk `save()` no-ops) and has no settings UI.
- **NOT shared**: localStorage caches (active body, viewport, thumbs), presence history (IDB, per device), imported OBJ models (IDB). User-imported avatar packs ARE (envelope `userAvatarPacks`).
- UI: Settings ▸ Floor Plan — the Configurations dropdown marks `(shared)`; Delete disables for shared configs and counts only own configs; a "Shared configurations" sub-block (status line, per-config Share/Unshare + `shared` chip, Test write, collapsible Setup with the YAML from `sharedWriteYaml()` + Copy). Test: `config-test.html` sections (n)–(u) (`CONFIG PASS 128/128`, was 66 — the original 66 unchanged; a fake `window.fetch` serves the in-page shared files, 404 for everything pre-existing sections see, and the fake HaApi emulates the script's sequence rules; mutation-checked: dropping the shared `_flushSave` branch, the 5 s edit guard, the read-back verify, or the `default` re-key each fails its targeted assertions).

### Roaming AI avatars (`Floor.roamers`)
Persistent, sensor-free display presences (`Roamer {id, name?, avatarKind?, avatarKinds?, plumbobColor?, color?, enabled?}`, per-floor, repairFloor/defaultFloor backfill). Avatar selection = the motion-sensor model exactly (shared `_avatarGrid`; pool → stable hash pick + respawn re-roll, single → that one, none/invalid → adult). three-view appends `key:'roam_<id>'` targets (`ai:true, roam:true`) in ALL UI modes. The AI controller gives `roam` rigs NO home-loop confinement + an interior-activity goal bias (~50 % activity anchor/sit spot → ~35 % free cell inside a wall loop → ~15 % anywhere), so they mostly live indoors (sitting/TV/appliances) with occasional yard excursions; stairs descend/emerge applies. **The "free-range" wander is genuinely per-rig since 2026-08-06**: the wander search centre FOLLOWS the rig (`ai.anchorX = ai.x` — it had been pinned to the floor centre, confining every roamer to a `AI_WANDER_RADIUS_MM` disc around one point) and spawns scatter (`ROAM_SPAWN_SCATTER_MM`) instead of seeding one cell — on a large plot roamers now really do take yard excursions (~19 % of frames; roamer-test's ≥0.6 interior guard still holds at ~0.7). Never enters fusion/BLE paths. Sidebar `_section('roamers', …)` after People. Test page `roamer-test.html`.

### Avatar device interactions (synthetic rigs use UNBOUND devices, contemplate BOUND ones)
Only SYNTHETIC rigs act: `ai` (presence/demo avatars) and `roam` (roamers) — NEVER radar/BLE/cam rigs (real people mirror reality, not fiction). Gate: `Store.avatarInteractions` (absent = ON; Settings ▸ Display "Avatars use unbound devices"; in `_loadFromHa`'s explicit field list). three-view builds a per-floor `ActivityContext.interactive: InteractiveItem[]` (lights incl. fireplaces minus read-only logic lights, switches, appliance-category/TV furniture — same set `toggleItem` covers; namespaced ids `L`/`S`/`F`, world pos, `ctrl`, `fkind`, `bound`, `on`) + `avatarInteract` flag. **Actuation** (session-only): `Planner.avatarToggleItem(item)` flips `localState` IN MEMORY + `emitConfig()` but NEVER `save()` (avatar antics must not dirty the store, sync to HA, or push an undo snapshot — undo snapshots on real edits + save(), not emitConfig); HARD-refuses BOUND items (`entity_id`) and computed logic lights. **Interaction flow** (renderer): `_aiPickGoal` gains a ~1/8 goal branch targeting a random UNBOUND `interactive` item (home-loop confinement still applies to `ai`; roamers unrestricted; per-item **90 s** + per-rig **45 s** cooldowns; **time-of-day flavor** — a LIGHT is only eligible when toggling FIXES it for the hour: wants ON evening/night, OFF morning/day; switches/appliances/TVs either-way). On arrival the rig dwells ~1.3 s, faces the device, plays a **reach one-shot** (`Humanoid.reachT/reachDur/reachFacing`, arm-raise, independent of the idle-fidget gate; the reach TIMER keeps advancing while a prop session holds the arm — only the arm-pose override is skipped — so a held prop can no longer freeze the one-shot (2026-09-26 review batch)), and fires ONCE via the `onAvatarInteract(id)` callback (three-view wires it to `avatarToggleItem` — mirrors the `onFixtureClick`→`toggleItem` flow; the renderer never imports the planner). The flipped `localState` then feeds `ctx.entityOn`/`recentTriggers` (via `effectiveState`), so the recent-trigger bubble tier + appliance-door animation + entityOn-gated activities react organically. **Status contemplation**: a new bubble sub-tier (BELOW recent-trigger + ctx tiers, ABOVE idle chatter) — a synthetic rig standing idle within ~1.8 m of a BOUND interactive device, during a chatter window (`chatterT > 0`), bubbles the device's CURRENT status glyph (`_deviceStatusGlyph`: light 💡/🌙, fireplace 🔥/🌙, TV 📺, dishwasher/microwave 🍽, washer/dryer 👕, stove/oven 🍳, fridge 🧊, generic ⚡/🔌); reads state, never actuates. The picker uses a seedable RNG (`setInteractRng`, tests only). **USER-TOGGLE IMMUNITY (2026-08-09, user-reported "can turn a firepit on but cannot turn it off" — a roamer was relighting it after dark via the wants-ON-evening rule)**: `Planner.toggleItem` (user paths only — audited: every call site is a click/kiosk/sidebar action; `avatarToggleItem` deliberately does NOT stamp) records the item id in runtime-only `_userToggleAt`; `avatarMayActuate(id)` (the ONE place the rule lives, `USER_TOGGLE_IMMUNITY_MS` 10 min) is consulted by three-view when building `ActivityContext.interactive`, so a device the USER just toggled disappears from the avatar's shopping list — an avatar must never undo a deliberate user action while the user is around to notice; the hour rule resumes after the window; accepted consequence: bound-item contemplation also pauses for the window (pinned deliberate). Test page `avatar-interact-test.html` (`AVINTERACT PASS 42/42`).

### Lovelace card (`<diorama-card>` — third build entry)
`src/card.ts` → `dist/diorama-card.js` (Vite third entry; chunkVersionQuery covers it generically — its generateBundle busts every chunk's imports, entry-agnostic; ONE shared three-renderer chunk across all three entries). Registered on `window.customCards`; resource `/hacsfiles/diorama/diorama-card.js` (README "Lovelace card" section has the YAML + config table). **Shared planner**: `card-shared.ts`'s `getOrCreatePlanner(hass)` — ONE module-level Planner + HassPanelAdapter per tab, shared by every card instance, **forced `uiMode='kiosk'` permanently** (save() no-ops; dashboards can never write the store). **Stepping**: the shared planner has ONE stepper — every mounted 2D card's canvas registers in `stepperViews`; only when none is mounted does a 3D card's `_tickOnce` call `advanceFrame` itself (see "Animated humanoid targets"); `advanceFrame` also dedupes a repeated timestamp so two views never double-step. **Unmount (2026-09-26 review batch)**: `disconnectedCallback` calls `_disposeTpl` (cancels a still-pending floor/layers retry, which otherwise kept re-applying this card's config to the SHARED planner for up to 20 s while another card was on screen). `validateCardConfig` rejects a `panelPath` that doesn't start with `/` (or starts `//` / `/\` — protocol-relative, an open-redirect shape). **Mode is CARD-LOCAL**: `mode:'view'` suppresses interaction via a per-component `interactive` prop on `<diorama-canvas-2d>`/`<diorama-three-view>` (never flips the shared planner's uiMode); `mode:'edit'` is rejected by `validateCardConfig` (card-config.ts, pure). Cards mount by CARD-local view (different cards can show 2D and 3D simultaneously; FLOOR stays planner-global — documented shared-planner limitation). Config `{floor?, view?, mode?, layers?, view3d?, cam?, compact?, panelPath?, scene?}` applied via `applyCardConfig` (retry-on-config floor/layers; view3d/cam through `urlTemplate`). **`layers` accepts a preset-name string OR an explicit `{layerKey: boolean}` object** (object applies immediately, no retry — still planner-GLOBAL like the string path). **`scene?: CardSceneConfig`** (card-config.ts; `CARD_SCENE_BOOLS` = glassHouse/wallCutaway/autoFollow/cinematicOrbit/simsCam/plumbobs/skyBackdrop + fovV 10–120/fovH 10–150, throw-on-invalid) = CARD-LOCAL 3D overrides: three-view gained reactive `scene3dOverride: Partial<Scene3D> | null` merged over `store.scene3d` by the private `_sc3()` (override wins; ALL ~19 former `p.store.scene3d` reads route through it; no-override path returns the store object by IDENTITY so the panel is byte-identical; the 3D-bar toggles still mutate the store — an overridden key just pins the effective value) + `simsCamOverride: boolean | null` (NOT a Scene3D field — drives the runtime azimuth-snap; `true` enables snap always but applies the 'sims' pose ONLY when the card gave no cam/view3d; re-applied on live editor edits). 2D cards ignore `scene`. `compact` (or auto <~360 px) hides the 3D bar / reset button / floor chip / ⤢ expand link. Sizing: BOTH `getCardSize()` (masonry) + `getGridOptions()` (sections; HA floor 2024.6.0 already exceeds the sections introduction — hacs.json unchanged). **Reconnect**: three-view gained `_setup()` re-run on `connectedCallback` + canvas-2d restarts its RAF (cards detach/reattach on view switches; `firstUpdated` alone was one-shot). **`disconnectedCallback` must reset everything describing the destroyed renderer** (`_resetForReconnect`: every `_key*` dirty key — cleared REFLECTIVELY so a new key can't be missed — `_lastFloorId`, the boot-pose latch + URL template (`_tplPending`), model text/miss, bg-wind guard, the `_memo` structural cache) — else the fresh renderer's scene stays EMPTY (keys still match → no `update*`; the weather/bg-text keys carry no configRev so nothing ever re-runs them) and the camera sits at the constructor pose. card-test §i2 pins it (negative-controlled). Editor: hand-rolled `<diorama-card-editor>` (ui/card-editor.ts, dynamically imported → own chunk; floor picker from the live store w/ text fallback; **Layers = preset dropdown** ((unchanged)/Full/Simple/store `layerPresets2d` by name/Custom…) where Custom… reveals a `LAYER_DEFS` checkbox grid emitting the explicit all-keys object (seeded from the LIVE store's layers so Custom starts from what's on screen); **Scene (3D) block** (rendered only when view:'3d') = tri-state (inherit)/On/Off selects for the 7 `CARD_SCENE_BOOLS` + fovV/fovH inputs — `_emit` sweeps undefined keys inside the nested `scene` and drops the block when empty, on top of the type-first spread). **`type` must survive the editor round-trip** (user-reported "No type provided" wedged the visual editor): `validateCardConfig` carries `c.type` through, `STUB_CONFIG` includes it, and the editor's `_emit` spreads `{type:'custom:diorama-card', ...}` FIRST so even a pre-fix stored config re-emits complete. Test `card-test.html` (`CARD PASS 96/96`; bundle needs the lit + three + tsconfig aliases — the sensor-focus recipe plus three aliases; editor elements must be `stage.appendChild`ed BEFORE awaiting `updateComplete` — Lit never starts updating a disconnected element, the page hangs).

### Recorded position pins (reverse landmarks — boundary walking)
`GeoConfig.recorded?: RecordedPin[]` + `recordedClosed?` + `calibTracker?` (geo whole-object through `_loadFromHa`). A `RecordedPin` stores **lat/lon as SOURCE OF TRUTH — never plan x/y**; pins re-project through `geoFit()` at READ time (`projectRecordedPins(pins, fit)` in geo.ts, zero-import; `ok:false` when quality 'none'), so recalibrating landmarks retroactively corrects every recorded pin. Planner: `recordPositionPin(trackerId?)` (edit-only; tracker resolves arg → persisted `geo.calibTracker` → first person's tracker; reads the raw fix; **records past the accuracy gate with a `warn` return — never refuses mid-walk**), `addManualRecordedPin` (parseLatLon; no accuracy = manual sentinel), update/delete/`moveRecordedPin` (order = the boundary), `setRecordedClosed`, `clearRecordedPins`, and `recordedChainToGroundArea(kind)` (fit≠none + ≥3 projected pins → appends an EXACT-coordinate `GroundArea` on the current floor, no grid rounding; chain retained). 2D `drawRecordedPins` (geo layer): amber diamonds + index numbers + dashed chain (+ closing segment) + per-segment `fmtLen` labels + `fmtAccuracyM`/manual captions; nothing drawn when the fit can't project (the sidebar explains). 3D skipped v1. Sidebar: "Recorded positions (boundary)" sub-block in GPS/Geo (record button w/ fix readout + reason-disabled state, manual add, list w/ ↑/↓ reorder, close-chain, total length, convert w/ kind dropdown, clear). Tests: geo-test → `GEO PASS 83/83`; `record-pin-test.html` (`RECORDPIN PASS 53/53`).

### Docs tiles deep-link into the live demo (`?model=` boot)
Floor-plan pages carry "▶ Open in live demo" → `../demo/index.html?demo=<slug>`; model-gallery cards for the DEMO-RENDERABLE types only (furniture/appliance/bin/light — others get no link) carry "▶ View in demo" → `?model=<kind>`. `shouldStartOffline` honors `?model=` too. `seedModelViewer(planner, kind)` (demo-seed.ts): upserts ONE reusable "Model viewer" config (6000×5000 scratch floor, one centered instance — furniture at default dims, or a light with `iconKind` + `localState:'on'`), replaces content on reuse (no config spam), boots 3D with the dimetric sims cam via `urlTemplate.cam` (the floorplans-capture 2D-first flip idiom); unknown kind → plain `?demo` first-home fallback. Emitters have light `--pages-only` modes (floorplans.mjs 13 pages / generate.mjs 18 pages) to regen tile HTML WITHOUT the heavy CDP captures. demo-boot-test → `DEMOBOOT PASS 50/50`.

### GitHub Pages live demo (editable offline playground)
The full app runs client-side on the docs site (`pwsh.github.io/diorama/demo/`) — the real production build in offline mode, no HA. **Auto-start**: `shouldStartOffline(storage?, search?)` now also returns true for `?offline=1` or ANY `?demo=` param (not just the localStorage flag), so a first-time visitor boots offline with zero clicks (panel mode never consults it). **Demo seeding** (`src/demo-seed.ts` — DOM-free, type-only Planner import, NOT in the 3D chunk): `_launchOffline` sets `Planner.demoMode` + `_bootDemo` (app.ts, standalone only) when `?demo` present — waits for `configIndex`, fetches `./floorplans/index.json` + the envelope files (relative → resolves under the gh-pages subpath; all try/caught), then `seedDemoConfigs(planner, manifest, envelopes, requestedSlug)` imports the 18 `docs/floorplans/*.json` envelopes as configs **idempotently** (skips names already present) and `switchConfig`s to `?demo=<slug>` (unknown → first). Re-seed is gated by `demoSeedHash(manifest)` in `localStorage['diorama:demo:seeded']` (new build with more homes adds the missing ones; a reload doesn't duplicate); `_applyUrlParams` (view/mode/floor/cam) still applies on top. **Reset demo** button (topbar, gated on `demoMode`) → `clearDemoStorage(localStorage)` (surgical: removes `diorama:local:*` + `diorama:configs` + `diorama:store:v1` + `diorama:demo:seeded`, leaves the offline flag / view pref / unrelated keys) + reload. **Docs build**: `scripts/docs-site/demo.mjs` (`npm run docs:demo`) copies `dist/` → `docs-site/demo/` + the envelopes + a `floorplans/index.json` manifest; shell.mjs nav gains a "Live demo" link, build.mjs a home CTA. Build order: `build → docs:site → docs:gallery → docs:floorplans → docs:demo → docs:publish` (demo before publish; publish's recursive `cpSync` sweeps `docs-site/demo/` with no filter). Test `demo-boot-test.html` (`DEMOBOOT PASS 28/28`).

### Offline / standalone mode (`src/ha-local.ts`)
`LocalApi implements HaApi` (`readonly offline = true`): user_data → `localStorage['diorama:local:<key>']` (the whole config registry works offline unchanged), states empty, subscriptions/services/registries inert, `connect()` emits a deferred connected + empty snapshot matching the WS boot shape. The auth screen offers "Use offline — no Home Assistant" (persists `diorama:offline=1`; startup checks `shouldStartOffline()` in the STANDALONE entry only — panel mode adopts a planner first and never sees the flag); topbar shows an **Offline** pill; Settings ▸ Connection swaps to "Exit offline mode". Binding-driven features are inert-but-safe (`effectiveState` null; `localState` interactivity + Open-Meteo weather still work). Never import LocalApi into the renderer chunk. Test page `offline-test.html`; README documents serving `dist/` statically.

### Sync on bind
`Planner.bindSensor(sensorId, deviceSlug)` runs discovery + `_syncZonesObjects` immediately and schedules retries at 500 ms / 2 s / 5 s. Each retry calls `disc.invalidate()` first so any entities ESPHome pushes after the initial `get_states` snapshot get picked up. `discoverForDevice(states, slug, knownDevices?)` (2026-09-26 review batch) excludes entities belonging to a LONGER device slug sharing the prefix (device `radar` no longer claims `switch.radar_kitchen_zone_1_enable`); `knownDevices` defaults to the instance's own `listDevices` scan. The sidebar binding dropdown calls this — zones / objects load without a manual click.

### mmWave technical editor (2026-08-19, user-requested "a more robust independent editor")
`<diorama-mmwave-editor>` (`src/ui/mmwave-editor.ts`) — a large overlay panel
(`min(1180px,96vw) × min(820px,92vh)`, NOT a full-screen takeover; the codebase has
no full-screen precedent and the settings drawer is the nearest shape), light DOM,
`show(sensorId)` + `open`, registered via `./define.js`, mounted once in `app.ts`,
opened by an `open-mmwave-editor` CustomEvent from the sidebar's active-sensor
block. **EDIT MODE ONLY** (guarded in app.ts — zone edits write `zoneCache` through
`save()`, which no-ops outside edit, so a kiosk zone edit would push to the device
but not cache). Live repaint = the `<diorama-flight-modal>` idiom exactly: subscribe
to BOTH `live` and `config`, gate `requestUpdate()` on `this.open`, **no polling**.
Design: `docs/DESIGN-mmwave.md` §A–D. Test `mmwave-editor-test.html`
(`MMWAVEEDITOR PASS 121/121`, real Planner + real component over a fake HaApi; 21
source mutations each produced exactly its targeted failure).
- **Five panes**: live targets (raw `tx/ty` AND eased `cx/cy` side by side, speed,
  **angle**, resolution, world position via `localToWorld`, observed rate, age);
  zones (a **sensor-local canvas at its own zoom** — fit/±/pan, independent of
  `planner.zoom`, test-asserted: FOV wedge, range rings, inclusion + filter polygons
  with draggable vertices, live raw (hollow) + eased (filled) dots, numeric vertex
  table alongside); objects (halo x/y/radius on the same canvas + the icon picker);
  device settings; diagnostics.
- **FOUR discovered-but-dead values now render**: `procTime`, `procWarn`,
  `zoneStillCount`/`zoneMovingCount`, and target **`angle_id` — which had NO consumer
  anywhere in `src/`** (the 2D tooltip's "dir" is a local `atan2`, not the device's
  own report). `presence_target_count` was likewise only a battery-badge fallback.
- **Generic device enumeration (the real gap).** `sensor-discovery.ts` is a fixed
  regex set, so anything the firmware names differently — a `select.*` mode, a
  `button.*` restart, a device-side interval knob — was invisible: not read, not
  listed, not bindable. The regexes stay the **SEMANTIC** layer (which entity *means*
  target 1's X); `Planner.mmwaveDeviceEntities` adds the **COMPLETENESS** layer via
  `getEntityRegistry()`+`getDevices()` grouped by `device_id` (the `scanBatteryRegistry`
  pattern; registry-first, slug-prefix fallback only when the registry knows nothing),
  rendered by domain (`number`→input, `switch`→toggle, `select`→dropdown,
  `button`→press, else read-only). `semanticEntityIds` re-derives the synthesized
  zone-vertex/object ids so up to 48 `number.*` don't flood the generic list.
  **`select.select_option` and `button.press` had ZERO dispatch sites in the whole
  codebase** — `Planner.selectOption`/`pressButton`/`setSwitchState` add them (view
  mode refuses). `callService` was already generic, so this is UI + dispatch, NOT new
  HaApi surface (`ha-client.ts`/`ha-panel-adapter.ts`/`ha-local.ts` are UNCHANGED).
- **Write discipline**: writes on RELEASE, never during drag; `fenceZoneWrite`/
  `zoneWriteFenced` extend the 3 s echo-clobber guard that object halos had and zones
  did NOT (zones relied only on the coarser `verts.length >= 3` coherence rule);
  `trimZoneVertices`/`padZoneVertices` honour the 8-slot cap and the `(0,0)`-past-
  index-0 sentinel in BOTH directions. `Planner.mmwaveEditing` + `mmwaveSyncBlocked()`
  fold the editor's own edit state into the `drag || editZone` gate (**all three sync
  call sites now consult one predicate**) — an editor holding edit state outside that
  gate gets silently overwritten by a firmware echo mid-edit. **PAN does NOT latch the
  gate** (only vertex/halo drags do — idle panning must not freeze sync); released on
  close and `disconnectedCallback`. Undo is UNCHANGED, not spammed: during the fence
  `_syncZonesObjects` skips the zone entirely (no `zoneCache` write, no snapshot),
  and the applied echo is adopted once after it expires → one `save()` per completed
  edit.
- **NO new slow-path rule.** Enumerated `select`/`button`/`text` entities repaint from
  the LIVE channel; the pre-existing bound-device `number.`/`switch.` prefix rule is
  untouched, so `churn-test` stays `CHURN PASS 48/48`. A blanket rule would resurrect
  the idle-churn regression that rebuilt the whole 3D floor every few seconds.
- **"Faster refresh" — THERE IS NO THROTTLE TO REMOVE** (audit-verified; say this to
  the next person who asks). `updateLerpGoals()` reads `hass.states` FRESH on every
  call, driven by the 2D canvas RAF at ~60 Hz; target `sensor.*`/`binary_sensor.*`
  entities never enter `_isSlowEntity` and are ALWAYS live-path; the ω=9 `stepLerp`
  spring is a DISPLAY smoother, not a freshness limiter. So **no polling loop was
  invented**. `targetPushBy`/`targetPushStat` measure cadence at that existing choke
  point counting only **DISTINCT** raw pairs (an identical republish is not a push —
  mutation-pinned), so the readout reports the RADAR's rate, not the RAF rate. ESPHome's
  API `batch_delay` (default 100 ms, settable 0) governs the ESPHome→HA hop only and is
  firmware-side YAML — unreachable from a browser panel, and it does not affect HA→panel
  delivery. A device-side interval knob becomes reachable purely as a side effect of
  enumeration.
- **`heading` vs `mount_angle`: NEVER compare them (2026-08-19 — the design originally
  specified a disagreement warning; that spec was WRONG and the implementing agent
  caught it before shipping).** `mount_angle` drives `tiltGrp.rotation.x` — a downward
  TILT about local X — while `Sensor.heading` drives rotation about Y, a plan YAW.
  Different axes ⇒ comparing them numerically is a category error, and on a normal
  install (heading 90 = facing west, mount_angle 0 = no tilt) the warning fires on a
  CORRECT configuration. A warning that cries wolf on a correct setup is worse than
  none. The audit's real finding is that the two are **decoupled and a user cannot see
  both**, so the deliverable is VISIBILITY: a neutral (not amber, not alarm-styled)
  side-by-side "Orientation" block naming what each drives, stating they are **not
  expected to match**, and noting the firmware's own interpretation of `mount_angle`
  is **not verified in this repo** (the ESPHome component is out of tree) — the copy
  says "Diorama applies it as" a tilt, describing THIS repo's behaviour rather than
  asserting the device's. `headingMountMismatch`/`HEADING_MOUNT_TOL_DEG`/`angleDeltaDeg`
  were removed entirely (swept for callers first) and the dead `.mmw-warn` alarm CSS
  deleted with them — styled-but-unused alarm CSS is how a removed alarm comes back
  fully dressed. A comment records WHY there is no comparator so nobody re-adds one.

### ESPHome's built-in LD2450 entities (2026-12-31)
ESPHome 2026.11 added to its own `ld2450` component: `xy` text sensors (`"x,y"` mm from ONE frame / `"NA"`), on-device polygon zones (a `text.*` holding `x,y;x,y;…` + a presence `binary_sensor.*`) and the `xy_unfiltered` button (10 s of unthrottled `xy` per press). Pure formats + discovery in **`src/ld2450-native.ts`**; everything there is in the radar's RAW frame. Test `ld2450-native-test.html` (`LD2450NATIVE PASS 64/64`, simulated device; run with a 250 s virtual-time budget).
- **Target source order** (`updateLerpGoals`): averaged sensors (custom firmware, unless raw is chosen) → `xy` → separate X / Y. ESPHome throttles and sends X and Y independently, so pairing them mixes frames. `Sensor.separateXY` opts out; `Sensor.mirrorRaw` (upside-down mount) mirrors `xy` + polygon zones only, never separate X / Y.
- **Zones are a third group `pz`** (`ZonePrefix`; resolve through `zoneGroup()` / `Planner.zoneExpanded()`, never an `iz ? … : …` ternary). No 8-slot or (0,0)-sentinel rule: 3–23 points, (0,0) is an ordinary point (`zoneMaxVertices`). One text write per edit; the device rejects the whole polygon for one bad point, so `fitPolygonToDevice` clamps first.
- **A rejected polygon is SILENT** (the device republishes the old one = no HA event): `_polyPending` waits 5 s for the echo, then restores the device's shape + sets `polygonZoneError`. An empty polygon is the only "off", so the shape is kept in `zoneCache.polygon` (raw frame, by text id).
- **No config-path rule for `text.*`**: `_syncPolygonZones` string-compares on every state event and emits config only on a real change.
- **Presence sensors are paired by NAME** (ESPHome publishes no link); a tie stays unpaired. Entities renamed off the slug are found through the registry, only when that device hosts one radar.
- **Fast updates**: `_fastXyTick` (4 s) presses the button only while the technical editor holds it or `Sensor.fastUpdates` is on AND frames are being drawn. If the button's state moved since our last press another screen is pressing, so we skip.

### mmWave presence history + heat-map (2026-08-19, user-requested)
`src/mmwave-history.ts` (PURE, ZERO imports, no `Date.now()` — caller always supplies
the epoch; the geo/trilateration/flights idiom, node-safe) + `src/history-store.ts`
(IndexedDB `diorama-history`, store `presence`, the model-store/avatar-store/
neighborhood-store idiom exactly) + planner recorder + a baked overlay in BOTH views.
Design `docs/DESIGN-mmwave.md` §E/§F. Tests `mmwave-history-test.html`
(`MMWAVEHISTORY PASS 64/64`) + `presence-heatmap-test.html`
(`PRESENCEHEATMAP PASS 49/49`).
- **PER-SAMPLE LOGGING IS A NON-STARTER — do not re-propose it.** At 2–10 Hz per
  target, ~100 B/row, a realistic 3-active-target home produces **1.5–7.6 GB/month**,
  unbounded. That rules out HA's recorder (GB/month of coordinate churn into a DB the
  user manages for unrelated purposes, and NOT undoable from inside Diorama — the
  standing guidance is to `exclude:` those entities) AND the synced `Store` (`save()`
  swallows write failures with a `console.warn` — the bg-image dataURL bug at ~2.5 MB
  is the precedent — and `Store` is ONE CONFIGURATION, so export/import/switchConfig
  would duplicate weeks of history into every copy. Telemetry is not configuration).
- **What is stored**: dwell **SECONDS** per **200 mm** cell, sparse, ONE record per
  `(floorId, hourBucket)`, merged ADDITIVELY. Bucketing lives in the KEY so a range
  query is a handful of direct `get()`s — no index, no departure from the existing IDB
  idiom. **MEASURED**: 214 cells / occupied hour = **1712 B**, ~26.8 KB/day,
  **0.784 MB/month**; the SAME hour at 10 Hz = 1.90 KB — **1.14× the payload for 10×
  the samples**, i.e. size tracks CELLS TOUCHED, not push cadence. Encoding is two
  index-sorted parallel typed arrays = exactly **8 B per touched cell** (Float32
  seconds, NOT a 6-byte quantization — records merge repeatedly and quantization error
  would compound per flush).
- **200 mm is deliberately NOT the 150 mm nav grid** — that constant is tuned for
  collision precision against furniture and may change for pathing reasons that must
  never silently reshape stored history; 200 mm also roughly matches LD2450 positional
  noise. `remapCellIndex` re-indexes across a floor resize (the rect is user-editable).
  **Out-of-rect samples are DROPPED, not clamped** — radar reports through walls and
  clamping would invent dwell against a wall nobody stood at. Hour buckets are
  UTC-derived (`floor(ms/3600000)`) ⇒ DST is a non-event; the key parses at the LAST
  colon so a floor id containing one survives.
- **Recorder**: ~1 Hz `setInterval` — **NEVER the RAF**, which re-reads the same HA
  push dozens of times and would multiply-count dwell — sampling the **RAW**
  `LerpSlot.tx/ty` through `localToWorld`, **never the eased `cx/cy`** (recording the
  renderer's own smoothing as if it were an observation is a lie). Dwell = elapsed
  time since the previous sample (clamped 2× interval). Flush every 60 s +
  `visibilitychange`/`pagehide`; retention sweep on start + every 6 h.
- **PRIVACY (§F) — structural, each test-pinned**: `Store.presenceHistory
  {enabled?, retentionDays?}` (**in `_normalizeStore`'s explicit field list** — the
  recurring silent-reset trap, mutation-verified) holds SETTINGS ONLY; the data lives
  solely in IDB, so it cannot ride an export envelope or `switchConfig`. Recording is
  **OPT-IN, default OFF** (binding a sensor must never silently start a movement log)
  — separate from AND additional to the layer being default-off. A `.rec-chip`
  indicator shows in ALL UI modes (matters most on a shared wall tablet). Retention
  default 30 d (clamp 1–365), enforced by an **ACTIVE DELETE SWEEP, not the read-time
  TTL `neighborhood-store.ts` uses** — "the UI won't show it" does not satisfy an
  erase expectation; an **unparseable key is swept too** so no un-erasable residue
  accumulates. One-call `clearPresenceHistory()` behind a confirm. The planner's `clearPresenceHistoryData()` also bumps `_presEpoch` and waits for a running remap / flush first, so neither can write a record back after the erase (2026-12-29).
- **Plan moves remap the history (2026-09-26 review batch)**: records are ABSOLUTE floor mm, so `translateFloorContent`/`rotateFloorContent` QUEUE a point transform per floor (`_queuePresenceRemap`), HOLD that floor's un-flushed samples, and after a 1.5 s debounce (`PRESENCE_REMAP_DEBOUNCE_MS` — a floor-edge drag translates per mousemove) `_runPresenceRemap` rewrites every stored record through the composed transforms onto the CURRENT grid (off-rect cells dropped) and merges the held samples back; flushes pause meanwhile. **Limit**: undo/redo of the move does NOT move the history back (the remap is an IDB side effect, not store state).
- **Layer `presenceHistory`** (cat `people`, in `LAYER_DEFS` **and**
  `DEFAULT_OFF_LAYERS`). **`Layers2D.heatmap` is the room TEMPERATURE map — never
  reuse it**, and the ramp is `presenceHeatColor` (a SEQUENTIAL indigo→yellow,
  monotone in luminance so it survives greyscale), deliberately shaped apart from
  `geometry.ts`'s diverging `heatmapColor`.
- **Rendering copies the VACUUM-MAP idiom, not the room-temperature one** (that draws
  one polygon per room — right for one number per room, useless for a dense grid): one
  baked `CanvasTexture` per revision, ONE quad in 3D / one `setTransform`+`drawImage`
  in 2D. **`CanvasTexture`s are NOT freed by `_clearGroup`** — `_clearPresenceHeat()`
  disposes explicitly on rebuild, `clearTransientGroups` and `destroy()` (probe
  `presenceTexDisposals`). Depth via **`polygonOffset`** (both terms), NOT a
  hand-picked Y gap — the ground stack already produced one shipped z-fighting bug
  that Y nudges could not fix. **`_keyPresence` carries NO configRev** (the
  `_keyBgText`/`_keyWeather` lesson): it is `presOn|floorId|presenceHistoryRev|cols×rows`
  and `presenceHistoryRev` bumps on a FLUSH or range/erase change ONLY — a routine
  flush never `emitConfig`s.
- **v1 scope**: time-range presets (last hour/today/7 d/30 d) + per-sensor toggles;
  weighted by dwell SECONDS, never visit count. Continuous scrubbing and per-person
  filtering are stated as unbuilt IN THE UI rather than half-implemented.
- **Two honest limits, surfaced not hidden**: (1) `Sensor.recordHistory?` is a
  **RECORDING** filter, not a display filter — the record schema has no sensor
  dimension, so stored dwell cannot be attributed back and a toggle "does not remove
  what it already contributed" (labelled as such). (2) **Two SIMULTANEOUSLY VISIBLE
  tabs each run a recorder** and both merge additively, so shared dwell double-counts;
  nothing is lost or corrupted (read-modify-write in one transaction) and a uniform
  doubling is invisible after normalization, but a partly-open tab skews relative heat.
  A `document.hidden` guard halves the exposure; a real fix wants cross-tab leader
  election (BroadcastChannel/Web Locks). Documented at `flushPresenceHistory`.

### Upstream review (2026-08-19, refreshed 2026-09-26 and 2026-12-29)
**2026-12-29 refresh** (HA 2026.10–2026.12):
- **Child devices** (HA 2026.8+; Tuya/Z-Wave/ZHA/Matter/HomeKit/UniFi use them from 2026.11/12): `config/device_registry/list` returns children with `parent_device_id` and NO manufacturer/model/`connections`; a null `area_id` inherits the parent's. `HaDevice.parent_device_id` is carried by both normalizers; Planner's `_deviceParent`/`_deviceKids` + `_deviceChain()` (cycle-safe) drive `entityAreaId` (walks up), battery siblings (device → parents → children, children only when they hold exactly ONE battery between them), mmWave enumeration, and Bermuda grouping / proxy MACs. `config_entries`/`primary_config_entry` go away in 2027.8 — unused here.
- `mqtt.publish` is admin-only since 2026.10 (the HA-relay bridge already needed an admin for `mqtt/subscribe`). HA frontend dropped `ha-md-list`/`ha-formfield` (2026.11) and `ha-list*` (2026.12) — Diorama uses no HA elements. `friendly_name` is announced as going to be deprecated (no date): it is only ever a display fallback here.
- **Deps**: three 0.186.1→0.188.0 (+types), vite 8.3.5→8.4.6 (**critical** dev-server advisory GHSA-p4f5-76q4-ffq7 covered 8.3.0–8.3.6), typescript 7.0.2→7.1.2 — no source changes; full test-page suite identical before/after.

Original pass 2026-08-19 covered 12 months of ESPHome + HA; the 2026-09-26 refresh
resolved its open items and added the entries marked (2026-09-26).
- **LD2450 entity naming is SAFE** — the component's current docs match
  `sensor-discovery.ts`'s regexes byte-for-byte. ESPHome's 2026.1→2026.8 `id`/`name_id`
  migration is scoped to **ESPHome's OWN web-server URLs and SSE payload**, NOT HA
  `entity_id`s. The component's NEWER entities (`xy`, polygon zones) are supported too — see "ESPHome's built-in LD2450 entities". ESPHome 2025.8's `[ld2450] replace throttle with native filters` is a
  firmware YAML-syntax break only (no entity/id change). Close this worry.
- **No new HA mechanism beats `state_changed`** for a browser panel, and recorder
  guidance for ~10 Hz positional data is unchanged: don't. See the presence-history
  section for what to do instead.
- **`recorder/import_statistics`**: `has_mean` → `mean_type` (0/1/2), removal in HA
  **2026.11**; `unit_class` deprecated-if-omitted since 2025.11. Diorama calls no
  statistics-import command today, so this is not a live break — but any future
  aggregated push must use `mean_type` from day one.
- **`getEntitySuggestion`** (HA 2026.6): a `window.customCards` entry may offer itself
  in the entity picker's "Community" section. `src/card.ts` already registers there —
  additive, pure discoverability. NOT built yet; noted follow-up.
- **`handle_safe_area` — RESOLVED (2026-09-26).** Core 2026.8.0's schema rejected the
  key; 2026.8.2 (core PR #178598, "Add `handle_safe_area` opt-out to `panel_custom`")
  accepts `handle_safe_area: true` as a real YAML key that opts OUT of the host's
  safe-area padding. Diorama's self-sizing (`src/panel.ts`) already reserves each inset
  exactly once whichever host applies it, so the key stays OMITTED from the README
  YAML: omitting it works on every HA version, adding it would break ≤2026.8.1. See
  the "HA 2026.8 panel hosting" paragraph.
- **MQTT dev-blog posts — fetched 2026-09-26, no impact.** Both are Python-internal
  integration APIs: the 2025-11 post adds `mqtt.async_on_subscribe_done` (a
  subscribe-status callback for integrations), the 2026-05 post re-types `publish()`'s
  `qos`/`retain` parameters. Neither touches the WS `mqtt/subscribe` command or the
  `mqtt.publish` service that `src/mqtt-bridge.ts`'s Path A uses — unaffected.
- **(2026-09-26) `persistent_notification/subscribe`**: HA 2026.9 now delivers existing
  notifications that change as `type: 'updated'` deltas (core's `UpdateType.UPDATED`;
  the WS event key is still `type`, verified against core `dev`). `planner.ts`'s
  subscription handler already treats every non-`current`/non-`removed` delta
  (added AND updated) identically — upsert into the map — so no change was needed
  (verified).
- **(2026-09-26) ESPHome**: 2026.8 landed the web_server `name_id` drop (esphome PR
  #17586, "[web_server] Switch entity id to the new format and drop name_id") — web
  server URLs/SSE only, no HA `entity_id` effect; 2026.9 has no LD2450 change. The
  LD2450 naming verdict above stands.
- **(2026-09-26) GitHub Actions Node 20 removal**: GitHub removed the Node 20 action
  runtime from hosted runners on 2026-09-23, so every action declaring `using: node20`
  fails. `.github/workflows/{ci,release}.yml` now use `actions/checkout@v5`,
  `actions/setup-node@v5` and `softprops/action-gh-release@v3` (all `using: node24`,
  verified from each tag's `action.yml`); the JOB still builds on `node-version: 22`.
  The release zip now excludes sourcemaps (`zip … -x '*.map'`), and CI gained a
  "Verify build invariants" step enforcing the three properties listed under Deps
  below — mutation-tested: stripping one `?v=` (static OR dynamic import), leaking
  `MeshToonMaterial` into `app.js`, or deleting an entry file each fails it. NB vite
  emits DYNAMIC imports with BACKTICKS (`` import(`./x.js?v=…`) ``), so the `?v=` grep's
  quote class must include the backtick or the check passes vacuously; it also carries
  a positive control (≥1 versioned specifier found) for the same reason.
- **Deps (2026-09-26)**: three ^0.185.1→^0.186.1, `@types/three` ^0.186.0, vite
  ^8.2.1→^8.3.1, esbuild ^0.28.1→^0.28.2 (lit 3.3.3 / typescript 7.0.2 current).
  Typecheck + build clean with NO source changes; terrain 122/122, flights-render
  591/591 and camera 88/88 re-run green on the new build. TS 7.0 is the native
  compiler and `tsc -b` passes on it. After ANY vite bump re-verify the three
  load-bearing build properties (CI now enforces them): `grep -c MeshToonMaterial
  dist/assets/app.js` = 0, unhashed output filenames, and `chunkVersionQuery`'s `?v=`
  on every chunk import.

### Local visual occupancy
Inclusion-zone glow and object-halo glow are computed locally in `canvas-render.ts` from the lerped target positions (point-in-polygon / radius test), **not** from HA's `target_count` / `*_halo_occupied`. Reason: HA's WS push order can race target X/Y updates with count updates, briefly highlighting a zone before the dot has moved. Local testing keeps the glow in sync with what the user sees. The HA-derived counts are still kept on `z.targetCount` for numeric labels.

### Entity picker
`<diorama-entity-picker>` pulls HA's `config/device_registry/list` + `config/entity_registry/list` on first open. Lets the user filter by domain (default to the appropriate one for the call site, e.g. `binary_sensor` for motion, `light` for light fixtures), filter by HA device, or search by entity / friendly / device name. Each row shows the parent device name as a subtitle. Third scoping axis: an optional per-open `areaFilter` (`PickerAreaFilter`) narrows to one HA area's entities with a removable header chip — see "Rooms" (HA area binding).

### Toggle dispatch
`Planner.toggleEntity(entity_id)` routes through the pure exported `toggleServiceFor(entityId, state)` (2026-09-26 review batch): READ-ONLY domains (`binary_sensor`/`sensor`/`event`/`device_tracker`/`person`/`zone`/`sun`/`weather`/`calendar`/`image`/`alarm_control_panel`) → null = no-op (a door/bin/sink bound to a binary_sensor used to call a non-existent `binary_sensor.toggle`); real toggle domains (light/switch/fan/media_player/cover/climate/humidifier/siren/valve/input_boolean/remote/automation/script/group) → `<domain>.toggle`; domains WITHOUT a toggle pick by CURRENT state, never blind — `lock` locked/locking/jammed → `unlock` else `lock`, `water_heater` off → `turn_on` else `turn_off`, `vacuum` cleaning/on → `return_to_base` else `start`, `lawn_mower` mowing → `dock` else `start_mowing`; `button`/`input_button` → `press`; `scene` → `turn_on`; anything else → `homeassistant.toggle`. The call is fire-and-forget with failures caught + `console.warn`ed. So a "switch" fixture bound to `light.foo` still calls `light.toggle`, not `switch.toggle`. `Planner.isLightEntity(entity_id)` is the boolean used by sidebar + dblclick handlers to decide whether to offer the LightConfig modal (color/brightness/temp). Its sliders THROTTLE `light.turn_on` to one call per `LIGHT_THROTTLE_MS` 150 ms (trailing), flushing the final value on slider release, entity switch and close (2026-09-26 review batch) — pointer-move rate used to flood HA.

#### Local control of unbound interactive objects
Interactive placeables — `Door`, `Window`, `Light`, `SwitchFixture`, and `Furniture` (TVs / appliances) — carry an **item-level** optional `localState?: string` so an object with **no** `entity_id` can still be controlled from the panel. Semantics match the entity state it stands in for: doors/windows `'on'`(open)/`'off'`, lights/switches/fireplaces `'on'`/`'off'`, media/appliance furniture `'on'`/`'off'`/`'playing'` (playing = on). It's item-level, so no `repairFloor` / `_loadFromHa` changes are needed (those pass item arrays through, never reconstruct them field-by-field).

- **One resolver**: `Planner.effectiveState(item)` → `HassState | null`. Bound → `hass.states[entity_id] ?? null` (exactly the pre-existing semantics). Unbound → a synthetic `{ state: localState, attributes: {} }` when `localState` is set, else `null`. **Every** render + interaction consumer routes through it: 2D `canvas-render` (lights on-glow + activity pools, switches, door open-swing, window open, fireplace flicker), 3D `three-renderer` (via the module-level `itemState(item, stateProvider)` mirror — the same `id => states[id]` closures already flow through it) for doors/windows/lights/switches, the three-view `entityOn` ActivityContext map (a locally-ON dishwasher/TV gates activities + `watch_tv` — furniture `hasEntity` in `updateFloor` is now `entity_id != null || localState != null`), and the fireplace force-every-frame check. Unbound brightness/color falls back to defaults (attributes `{}` → the existing missing-attr defaults; no NaN paths).
- **Toggle routing**: `Planner.toggleItem(item)` — bound → `toggleEntity`; unbound → flip `localState` (`'on'`↔`'off'`, `'playing'` counts as on) + `save()` + `emitConfig()`. Wired into every click path: 2D fixture/door/window click-vs-drag (edit) **and** the kiosk click branch, and the 3D raycast `onFixtureClick` (light/switch/media walker — unbound now resolves the item by `kind`+`fixtureId` and toggles locally; unbound TVs are tagged clickable in `_buildFurniture` regardless of binding). Dirty keys need no new inputs — `emitConfig` bumps `configRev`, which `_keyDoors`/`_keyLights` already hash. Fan/TV **dblclick** still opens the config/entity-picker modal; unbound single-click just toggles.
- **Binding transition**: binding an entity makes `localState` **inert** (the resolver prefers the bound entity) but leaves the field in place — so **unbinding returns to the last local state**.
- **Kiosk semantics (honest)**: local toggles in kiosk mode are **session-only**. `toggleItem` calls `save()`, but `Planner.save()` no-ops outside `edit` mode, so the flipped `localState` lives on the in-memory object for the session and is never written to HA or localStorage. **View** mode makes no changes at all (`toggleItem`/`toggleEntity` both refuse).
- **UI**: sidebar door/window/light/switch rows show a dim, clickable **`local: on/off`** badge (`_localBadge`) in place of the `—` when unbound + `localState` is set, so the user understands why it renders active without HA (and can flip it there too).

### 2D pan / zoom
`Planner.viewCenter` (mm in world frame) and `Planner.zoom` are runtime state — **but
device-locally RESTORED on load since 2026-07-31 (view persistence + the boot-framing fix)**:
`src/view-persist.ts` (pure, zero-import — `VIEW_RETAIN_MARGIN_FRAC` + `viewCenterFitsFloor`
MOVED here from planner.ts, re-exported for compat; + `camTargetFitsFloor`, parse/validate, the
pure `resolveBootPose()` boot ladder). Keys `diorama:view2d` `{configId, floorId, cx, cy,
zoom}` + `diorama:cam3d` `{configId, floorId, pos[3], target[3]}` — single-slot, written
throttled 1.2 s w/ rounded-signature compare (2D from the canvas RAF; 3D at `_tickOnce` tail +
a disconnect flush; SKIPPED while autoFollow/cinematicOrbit own the camera), gated on
**`Planner.viewPersist`** (runtime opt-in — app.ts sets it in all three launch paths incl.
kiosk; Lovelace cards leave it FALSE — they share one Planner and are framed by their own
cam/view3d). Restore: 2D in `_applyLoadedStore`, 3D in three-view `_applyBootPose` once
`configIndex` loads, probed once per config|floor, bounds-validated. `resetView()` clears the
2D entry ONLY (it doesn't touch the 3D camera and the writer would re-save within 1.2 s).
**Boot-framing BUG FIX (universal, the "zoomed in a lot on reload" report)**: the renderer
constructor parks the camera at a hard-coded `(0, 9000, −6000)` (~10.8 m) and NOTHING on the
app path ever framed it — `_applyUrlTemplate` returns immediately with no cam/view3d and its
iso call was only the 15 s named-view fallback; bigger plans read progressively more zoomed-in
(20×16 m wants ~35 m). Boot ladder (pure `resolveBootPose`): URL template > user-posed latch
(`cameraGestures()` — a NEW renderer counter fed by OrbitControls 'start' + the pivot-rotate
gesture; view-bar/Sims/saved-view clicks mark posed too) > valid saved pose > iso (or sims
under a card's simsCamOverride). A 20 s reframe latch re-applies default framing when
`floorId|w|d` changes (cached store → HA authoritative body) IFF un-posed — runs at
`_tickOnce` END so `_fw/_fd` are current; supersedes (never fights) `floorSwitchCameraDelta`.
Tests `view-persist-test.html` (`VIEWPERSIST PASS 82/82` — 6d used to fail because headless virtual time starves rAF during a `sleep`, so the throttled tick-tail write never ran; the page now ticks once itself — never an app defect), camera-test 88/88. `computeView(canvas, fw, fd, viewCenter, zoom)` derives the actual `View` (`ox`, `oy`, `scale`). Wheel zooms anchored at cursor. Middle/right-mouse OR Space+left pans. Two-finger touch pinches and pans. `Ctrl/Cmd+0` or the bottom-left "⟳ Reset view" button resets.

**Floor switches RETAIN pan/zoom** (both views). Stacked stories share ONE world-mm frame — the ghost-floor stacking + 2D peek underlay both depend on identical world coords landing at identical positions — so a floor switch does not change the coordinate frame; floors differ only in rect SIZE. `switchFloor` keeps `viewCenter`/`zoom`, resetting only when the retained centre fails the pure `viewCenterFitsFloor(w, d, cx, cy)` guard (planner.ts: the new floor's rect inflated by `VIEW_RETAIN_MARGIN_FRAC` = 0.5 × `max(w, d)` on every side — the margin keys off the LARGER dimension in BOTH axes) or the id is unknown; `viewCenter === null` (never panned) stays null and fit-to-canvas self-adapts. `switchFloor` (2026-09-26 review batch) also clears the per-floor latches/selections (exclusion draw, alert beacon, selected vertex, identify callout, align guides/pool, room + camera-calibration placement — geo landmarks are store-level, that latch stays), deactivates lerp slots of mmWave sensors not on the new floor, and persists via `save({undo:false})`. `resetView()`, `_applyLoadedStore`, and every config switch still reset — a different CONFIG genuinely is a different plan. **3D** compensates the floor-dim-derived scene frame: because `_w(wx, wy, h) = (fw/2 − wx, h, wy − fd/2)`, a floor with different `w`/`d` shifts all content in scene coords, so three-view's `_lastFloorId` block translates BOTH `cameraView().pos` and `.target` by the pure `floorSwitchCameraDelta(prevW, prevD, nextW, nextD, prevElevMm?, nextElevMm?)` = `{(nextW−prevW)/2, −(nextD−prevD)/2, dy: prevElev−nextElev}` via `setCameraView` (equal dims + elevs → exact no-op; the **dy term keeps the camera's height above the FIXED GROUND PLANE constant**, so the grade/neighborhood/ghost stack visually stay put across a floor switch; `_lastFloorW/D/_lastFloorElev` refresh every tick so a floor-edge resize or elevation edit can't stale them; non-finite elevs → dy 0). Auto-follow / cinematic orbit / sims-cam snap ease from the current pose, so they continue from the compensated one. NB the `floor=` URL param does NOT route through `switchFloor` (app.ts / card-shared.ts set `currentFloorId` directly and reset the view — boot-time, unpanned anyway). NB `zoom` is a multiplier over fit-to-canvas (`baseScale` derives from fw/fd), so a DIFFERENT-dims switch preserves the centre but the effective mm/px shifts with the fit — pre-existing semantics. Test `floors-view-test.html` (`FLOORSVIEW PASS 86/86`).

### Smart alignment guides (2D drag) — UNIVERSAL cross-category pool (2026-08-01 rewrite, user-requested)
While dragging in edit mode, the dragged point snaps to align on X / Y independently against a GLOBAL candidate pool — every wall VERTEX (corner), every room ANCHOR, and the CENTER of every placed fixture/furniture on the floor (all ~21 fixture kinds + furniture; polygon/centerline drags (`ALIGN_POLY_DRAG_KINDS`) additionally see other areas'/pools'/voids'/pzones' vertices + path centerlines — fixture drags deliberately don't, so they never feel magnetic to terrace vertices). Doors/windows are neither candidates nor aligned drags (they wall-snap). Enrolled drags (`ALIGN_DRAG_KINDS`, geometry.ts — ONE shared set read by BOTH the snap logic and `drawAlignGuides`; they diverged once and safety/alert/robot/camera/projector snapped with no visible line): the fixture family + `furnMove` + `wallv` + `wallMove` + `roomAnchor` + polygon vertex drags + the whole-shape body moves. Snapping points: fixtures = item center; `wallv` = the vertex measured against the RAW cursor (align OVERRIDES the fired axis of the 15° angle lock — measuring the angle-snapped result could never fire; the other axis keeps the lock); `wallMove` = ALL the wall's own points, min-magnitude shift (a wall IS its corners); body moves = bbox center (one predictable point). Tolerance 8 screen px via `view.scale` (pure `bestAlignShift`, geometry.ts); pool snapshotted LAZILY on the drag's first mousemove into `Planner.alignPool {xs, ys}` (two flat arrays, self ids excluded — ~579 candidates on a 400-piece floor, <1 ms, zero per-frame alloc), dropped at mouseup/`_clearTransientSelection`. **Guides engage only once the pointer has left the click slop** (2026-09-26 review batch) (`pressPastSlop()` — a 1 px jitter on a click-to-toggle fixture must never snap it 8 px onto a guide and push it past its own click test). Precedence: per-kind move → align (beats grid intent) → release snaps (fireplace/switch wall-lock, wall WELD) still win. **Alt suspends alignment globally** (one coherent free-placement modifier, alongside the wall angle/grid/weld snaps). Excluded: doors/windows, LD2450 zone editor, ruler ends, bg drags, `furnCorner`, and the click-vs-drag control fixtures (alarm/calendar/thermostat/action — their click-vs-drag decision must not be nudged). **Click-vs-drag is SCREEN px (2026-09-26 review batch)**, replacing the old 30 mm floor rule for EVERY toggle-on-click fixture (lights/switches/doors/windows/plugs/valves/robots/sprinklers/projectors/safety/alarm/…, + the `furnMove` "barely moved" test): canvas-interact records the press point and the MAX pointer distance during the press (`notePress`/`notePressMove`, so an out-and-back drag still counts as a drag) against `CLICK_SLOP_PX_MOUSE` 5 / `CLICK_SLOP_PX_TOUCH` 12 (canvas-2d calls `markTouchPress()` before forwarding a touch start); `isClickRelease` falls back to 30 mm only when no press was recorded (a programmatic drag). The mm rule made fine placement impossible zoomed in and turned taps into drags zoomed out. `drawAlignGuides` (end of drawAll) draws the dashed lines. Test `align-guides-test.html` (`ALIGNGUIDES PASS 175/175`).

### Furniture canvas rotate handle (2026-08-07, user-requested "double arrow rotate icon outside the corner")
The SELECTED furniture piece (edit + Select, not locked) draws a circular chip (~9·dpr) with a double-curved-arrow glyph floating ~14 px beyond its ROTATED top-right corner (`FURN_ROTATE_R_PX`/`FURN_ROTATE_OFFSET_PX`, canvas-render — published as a pure SCREEN anchor `furnRotateHandlePx`, NOT the envChipHalfPx world-anchor shape: the chip floats a fixed px distance beyond a rotated corner so there is no stable world point; `hitFurnitureRotateHandle` converts the cursor via mmToPx instead; the map clears OUTSIDE the furniture layer gate = hidden layer un-rotatable). Drag kind `furnRotate` (hit BEFORE corner-resize + body): rotation = pointer bearing about the piece centre minus the grab offset (no jump on grab), snapped 15° (Alt = free, quantized 0.1° so the store never records 12-decimal noise); release = one undo step; NOT in ALIGN_DRAG_KINDS (rotation isn't translation). NB an Alt-held UN-MOVED release is the Alt-identify gesture (`altIdentifyAt` abandons the drag) — a real Alt rotation always exceeds the 5 px slop; §18d releases without Alt. Noted follow-up: fixtures with `rotation` but no canvas affordance (projectors/valves/plugs/solar/sprinklers/robots/info/action/calendar/alarm/thermostat plates); cameras + motion + mmWave already have orange handles; doors/windows keep endpoint-drag.

### Alt+click identify (2026-08-01, user-requested "locked items are hard to find")
Edit mode, Select tool, BOTH views: **Alt+click** identifies instead of acting. 2D: `identifyAt()` sweeps the body-level hit tests in select-mode priority order (drag HANDLES refuse locked items; bodies never did — locked items are identifiable; layer-hidden stays unhittable; incl. walls, doors/windows, furniture, every fixture kind, rulers, areas/pools/voids/pzones, room labels, geo landmarks via the new `hitGeoLandmark`). Alt+press falls through to a normal drag (Alt = free placement); identify resolves only if the pointer never moved (5 px slop) at mouseup→click. On hit: the matching `setActive*`-equivalent SET (never toggle) + `markSelectionHot` + the runtime `Planner.identifyFx {kind, id, label, locked, x, y, at}` latch (TTL/fade constants in geometry.ts; cleared on floor switch/`_clearTransientSelection`; NEVER save()d — no undo step) + emitConfig. 2D callout (`drawIdentifyCallout`, last in drawAll, ~3 s fade): kind glyph + label, `🔒 locked — unlock in the sidebar` line when locked. Sidebar: `_maybeNavigateIdentify()` in `updated()` expands the owning slug AND the `<slug>/<roomId>` sub-group (bucketed by the item's own position), scrolls the `data-item-row=${id}` row into view (all 28 list-row wrappers tagged), pulses `.identify-flash` ~1.5 s, once per `identifyFx.at`, never steals focus. Walls navigate to `tools` (bulk lock lives there; no per-wall editor). 3D: three-view records `altKey` via a capture-phase pointerdown (the renderer callback carries no event), maps raycast kinds (`media`/`appliance`→furniture, `lock`→door; `flight` absent) → `identifyItem`, suppresses the toggle/dblclick/vacseg paths; no 3D callout v1 (sidebar nav is the payoff). Edit-only; touch has no Alt (out of scope v1). Test `identify-test.html` (`IDENTIFY PASS 57/57`).

### 3D fixture click

**Glass is PICK-THROUGH (2026-08-10, user-reported).** From ~9 of 384 camera poses around an outdoor fire pit, a window pane at 0.16 opacity won the raycast and silently toggled that WINDOW instead of the fire — and under `wallCutaway` the wall AROUND the pane fades to 0.06 while the pane stays fully clickable, so there is no cue anything is in the way. Ruling: **you can see through it, so you click through it.** Window + door GLAZING carries `userData.pickThrough`, set in exactly three places, all keyed on MATERIAL IDENTITY so the flag can't drift onto a frame: `_buildWindows`' `glass()` helper (single / double_hung ×2 / casement_pair ×2 / sliding ×2 / picture / sliding_glass), its bay `face()` helper guarded `m === mat` (the three bay panes only), and `_buildDoors`' `addBox()` guarded `m === doorGlassMat` (french leaves, sliding_glass panes, the glass_panel garage lites). `_raycastFixture` remembers a hit that reaches its tag THROUGH a flagged mesh as `glassFallback` (`??=`, so nearest-first) and keeps scanning the ray, returning it only when nothing else resolves — so a fixture behind a pane wins AND a pane with nothing behind it still toggles its own window (windows never become unclickable). Frames, sashes, mullions, muntins, meeting rails, bay knee walls/head boards/posts/roof/bench, roller shades, curtain FABRIC (its own `kind:'curtain'` — cloth is opaque) and the curtain rod, garage slats/tracks/hardware and lock deadbolts all stay ordinary pick targets; lock still beats door, curtain still beats window, flights stay last. **Deliberately a FLAG, never an opacity threshold** — two independent reasons, both measured: a light's always-on 400 mm hit sphere is `opacity: 0`, and glass opacity is STATE-DEPENDENT (a CURTAINED pane jumps to 0.42 as the blocked-daylight cue, so a threshold stops treating it as glass and the pane swallows the curtain click — a negative-control run with a `< 0.3` threshold fails exactly that assertion). `_raycastFlightNear` needs no change (screen-space projection pick — it never casts a ray, so occlusion never applied) and neither does `_raycastVacSeg` (casts only into `_vacMapGroup` floor patches, and only after `_raycastFixture` misses). Test `glass-pick-test.html` (`GLASSPICK PASS 21/21`; dist-only harness, no extra bundles).

**STALE PICK MATRICES — the "can turn the firepit on but not off" bug (2026-08-09, user-reported three times; the two prior root causes were WRONG and are recorded below so nobody re-runs them).** A raycast reads `object.matrixWorld`, and ONLY `renderer.render()` recomputes it. A freshly CONSTRUCTED `Object3D` has an identity `matrix`/`matrixWorld` **and `matrixWorldNeedsUpdate === false`** — that flag is raised by `updateMatrix()`, which has never run — so between a rebuild and the next render a rebuilt fixture's world matrix claims it sits at the SCENE ORIGIN and a ray aimed where the user can see it hits nothing. Normally invisible; but three-view **force-rebuilds the light group EVERY frame while a fire is lit** (flicker needs `Math.random()` per frame) and that rebuild runs in three-view's rAF tick — a SEPARATE rAF callback from the renderer's own render — so for most of every frame the newest geometry has never been rendered and a click lands in that window essentially always. **That IS the on/off asymmetry**: an UNLIT pit is not force-rebuilt, so lighting it always worked; putting it out never did. Measured on the reporting user's real store, static camera, one fixed pixel: 60/60 raycast MISS while lit vs 60/60 hit while unlit; end-to-end real clicks 12/12 ON, **0/12 OFF** → 12/12 after the fix; an ordinary `wall_sconce` (never force-rebuilt) 40/40 throughout. The blast radius was every force-rebuilt fixture — a lit fireplace/heatlamp/firepit, an **ALARMING safety sensor**, an **ACTIVE alert beacon**, a flashing logic light: you could not acknowledge an alarm from 3D at the moment it mattered. Fix: `_syncPickMatrices()` (`scene.updateMatrixWorld(false)` + `camera.updateMatrixWorld(false)` — the camera is NOT a scene child so it needs its own call) at the top of `_raycastFixture` AND `_raycastVacSeg`; `_raycastFlightNear` needs none (`getWorldPosition()` self-updates its ancestor chain). Deliberately UNCONDITIONAL rather than flag-guarded: 0.997 ms/call on a 2440-object scene (0.7 % of one frame there), and a "have we rendered since the last rebuild?" flag would have to be correct at every build site. Pinned by `firepit-test.html` §F (`FIREPIT PASS 92/92`) — it rebuilds the light group and picks in ONE SYNCHRONOUS BLOCK so the renderer's rAF cannot heal the matrices (deterministic, not a timing race), F2 asserts the hazard is genuinely present, and both fixtures are deliberately OFF-CENTRE because `_w` maps the floor centre to the scene origin — exactly where a stale matrix puts things, so a centred fixture cannot discriminate. **Two earlier theories, both DISPROVEN — do not revive them**: (1) untagged ON-only flame meshes (raycast-probed: the body Group's backstop tag resolved flame clicks all along); (2) a roaming avatar re-lighting the pit (the reporting user's store has all 8 roamers `enabled: false` and zero motion-avatar/demo rigs — the user-toggle immunity shipped for it is defensible on its own but was never this bug). Related, found in the same hunt and fixed: the tap gate's `lastTapT` seeds at **-Infinity, never 0** (`e.timeStamp` runs from the document time origin, so a 0 seed made every tap in the page's first 350 ms a dblclick — for an unbound light, the entity picker instead of a toggle; same seed and reasoning as canvas-2d's `_lastSyntheticClick`), and three-view resolves every hit through `byFixtureId(arr, id)` (`String(x.id) === id`) because `_raycastFixture` emits `fixtureId: String(...)` — a store with a NON-STRING id was otherwise permanently and silently dead in 3D while still working in 2D, since the 2D path resolves fixtures by ARRAY INDEX (`hitFixture` returns `{kind, idx}`). That id-vs-index asymmetry is the general shape behind "works in the plan, does nothing in 3D"; DUPLICATE ids are deliberately NOT handled at the click site (they key every id-keyed subsystem, so they must be fixed in the data). Known remaining pick quirks, both symmetric in on/off and therefore NOT the report: a ~16 %-opacity window pane can win the pick from ~9 of 384 camera poses (toggling that window instead — the 2D-layered vs 3D-spatial asymmetry is deliberate, but glass gives no cue, and under `wallCutaway` the wall around it fades to 0.06 while the pane stays fully clickable), and a lit firepit costs ~44 % of the frame rate on a large plan purely from the per-frame rebuild (the flicker only needs material mutation — the `_advanceX` idiom would remove the cost AND this whole bug class at the source; noted, not built).
`<diorama-three-view>` registers `click` and `dblclick` on the WebGL canvas. The renderer raycasts into the visible interactive groups **recursively**; the hit-walker climbs parents to the first ancestor whose `userData.kind` is in the fixture-click union (`FixtureClickKind`, now **19 kinds** — tested via `FIXTURE_CLICK_KINDS` + the frozen `FIXTURE_CLICK_KIND_LIST` export so union and walker can't drift). Click → `planner.toggleItem` (bound → `toggleEntity`; unbound → flip `localState`). Dblclick on a `light.*` entity → light config modal; dblclick on unbound → entity picker. Both light **body** and **floor disc** carry the same `userData`. **2D↔3D interaction parity (2026-08-01 full audit, user-reported "doors respond in 2D but not 3D")**: door PANELS (`kind:'door'` on the per-door hinge Group, tagged BEFORE the kind branches so all 8 kinds + outline shells resolve) and WINDOWS (`kind:'window'` on the window group — sashes, mullions, bay casework, shades, bay casework and the curtain ROD all resolve to the one window, mirroring 2D's span-based `hitWindow` — but curtain FABRIC panels are their own click target since 2026-08-08 (user: "curtains should be interactive"): `'curtain'` joined the union, panels stamp `fixtureId`/`entity_id`, and the walker resolves them before the parent window — the deadbolt-over-door layering, no ordering hack) are now 3D-clickable → the IDENTICAL `toggleItem` call the 2D click/kiosk branches make; door/window 3D dblclick early-returns (2D has no opening dblclick — binding is sidebar-only). **Lock beats panel with NO ordering hack**: deadbolts carry `kind:'lock'` on the MESH itself, so the walker resolves them before the parent door — 2D's `hitDoorLock > hitDoor` priority by construction. **No invisible closed-span click-catchers** — 3D clicks the ACTUAL geometry ("click what you see"; a catcher would eat clicks through an open doorway); note the pick-order asymmetry: 2D is layered (fixtures before openings), 3D is spatial (nearest geometry — a lamp seen THROUGH a window pane resolves to the window; orbiting disambiguates). The audit's full matrix lives in docs/STATUS.md's parity bullet; deliberately 2D-only (no device action to mirror; since the (2026-09-26 review batch) every 2D hit test also honours its layer — see "View layers", so the two views now agree that hidden = untappable): pool heater/pump (sidebar toggles), cameras/calendars/info cards/flagpoles/mmWave/motion/BLE (select/drag only), env dblclick-bind (optional follow-up), all canvas-editing concerns (vertices/zones/rooms/rulers). New kinds ride Alt+click identify (`IDENTIFY_KIND_FOR_CLICK` += door/window) and the touch tap gate for free. Test `opening-click-test.html` (`OPENCLICK PASS 41/41`).

### 3D fixture rendering with user-set props
- **Light**: `lightHeight(l)` (mm above floor, default 2500), `lightRadius(l)` (floor-pool size, default 900), `lightIntensity(l)` (0..2 multiplier on HA brightness, default 1), `lightIconKind(l)` (default `'bulb'`). All adjustable per-fixture in the sidebar editor.
  - **Logical-state lights** (`Light.logic?: { entityId; rules: ValueRule[]; offColor? }`, batch DC-B): the light's ON / color / flash DERIVES from ANY entity's raw state through the shared `evalRules` engine (`src/value-rules.ts` — no second rule syntax) instead of a `light.*` binding. Resolution is planner/geometry-side: the pure `resolveLightLogic(logic, raw)` / `logicLightState(logic, raw)` (geometry.ts, reuses `ruleMatches`) package a synthetic HA state envelope — matched rule → `state:'on'` with the rule color as `rgb_color` (+ `_flash` marker); no match + `offColor` → dim `on` (brightness 40, `_dim`); no match + no offColor → `off`. `Planner.effectiveState(light)` **and** the renderer's module-level `itemState(item, stateOf)` both route through it (logic WINS over `entity_id`/`localState` when set), so 2D + 3D and the `_keyLights` hash all resolve identically with no new render path. **Flash**: a matched-flash rule pulses the existing light visuals — 2D per-frame alpha (`attrs._flash`), 3D per-frame emissive (three-view force-rebuilds `updateLightsSwitches` while any logic light flashes, the fireplace idiom). Logic entity ids are config-path in `_isSlowEntity`. **A logic light is read-only** — `toggleItem` no-ops when `logic.entityId` is set (its state is computed), so clicks in 2D/3D/kiosk do nothing. Sidebar Lights editor gains a "Logic binding" sub-block (source pick + the shared `_ruleRows` editor extracted from the info-card editor + offColor + clear). Test: `test-pages/logical-light-test.html` (`LOGICLIGHT PASS 22/22`).
- **Light icon kinds** (`LightIconKind` in `types.ts`):
  - `bulb` — single ceiling sphere (default).
  - `spot` — cone tip-up at `lightHeight`, opens downward.
  - `pendant` — sphere on a stem hanging from the ceiling. Group origin sits at the bulb's hang height; stem reaches up to `lightHeight`.
  - `sconce` — half-sphere mounted at `lightHeight`. **Skips the floor disc** since it lights walls, not the floor below.
  - `strip` — long thin LED bar.
  - `fireplace` — open-front firebox (`W2`=1000 × `H2`=1000 × `D2`=450 mm) with a mantel + animated flames. Forces warm orange-red regardless of HA color, plus per-frame `Math.random()` flicker on emissive intensity, point-light intensity, and floor-pool opacity. Cheap because the renderer rebuilds every tick. The **mantel's back is aligned FLUSH with the firebox back plane (`+D2/2`), never proud of it** (its extra depth overhangs the FRONT toward the opening) so a wall-snapped fireplace doesn't poke the shelf through the wall. The 2D hearth footprint (`drawFireplace2D`, canvas-render.ts) is 1000 × 450 mm to match `W2`×`D2` and the flush-snap assumption. **Wall lock**: `snapFireplaceToWall` (geometry.ts) runs on DROP + MOVE-RELEASE — the 450 mm-deep firebox (`D2`, `FIREBOX_DEPTH_MM`) snaps flush to the nearest wall within 500 mm (`snapToWallEdge`), its BACK on the wall face and its opening (local −Z) into the room: center = wall axis + normal·(wallT/2 + D2/2) = axis + normal·**275** (wallT = 100), rotation = `atan2(−nx, −ny)` (light front-axis convention). Skips invisible walls; locked walls are valid targets. No wall in range → free placement.
  - `lamp` — floor lamp: pole + base disc + cone shade + bulb. `lightHeight` ≈ pole height.
  - `firepit_round` (◉) / `firepit_square` (▣) — outdoor fire features on the fireplace pattern (2026-08-01, user-requested): shared 900 mm footprint from the pure `FIREPIT_SIZE_MM`/`FIREPIT_KINDS`/`isFirepitKind()` (geometry.ts — 3D/2D/hit all key off it). Round = 9 index-hashed stones (deterministic wobble, NO `Math.random` in geometry — the builder reruns per frame while lit) + ash basin + 3 crossed logs; square = 4 rim runs (side runs overrun so end caps are buried — coincident-face) + boxed basin + logs. ON = ember-bed decal + 4 swaying emissive flame cones + hot core + warm PointLight (raised to the flame bowl) + the standard flicker-scaled floor pool; OFF = dark basin, no light, no pool. Forced warm tint (fireplace idiom); in three-view's per-frame force-rebuild predicate (`fireplace || heatlamp || isFirepitKind`); in `GROUND_STANDING_LIGHT_KINDS` (grade-following, terrain §H7b); builds at ground (`bodyY = 0`, ignores `lightHeight` — the inground/ground_spot precedent, generic Height row stays visible); NO wall snap (snapFireplaceToWall is `iconKind === 'fireplace'`-keyed, negative-controlled); 2D `drawFirepit2D` real-scale ring/square + warm flickering inner glow; 450 mm hit radius in `hitFixture`. NOT a `warm_hands` anchor (that anchor needs a hearth front; a radial pit has no front — noted follow-up). Gallery hand-lists updated (31 light kinds since the vanity family, guard-parity verified). **ON-only meshes (flames/ember/core) carry the click `ud` (2026-08-09)** — they occlude the tagged rim from most angles; the body-Group backstop tag already resolved clicks (probe-verified), the direct tags are hardening; sibling audit: the fireplace's flames live inside its full-carcass hit box (pinned), heatlamp's ON adds no geometry. NB the user report behind that audit ("can turn a firepit on but not off") was actually the avatar-interaction system relighting it — see USER-TOGGLE IMMUNITY in the avatar-interactions section. Test `firepit-test.html` (`FIREPIT PASS 65/65`).
  - **Vanity family (2026-08-09, user-requested "lights for bathroom vanities")**: `vanity_bar` 💄 (3-globe bar), `vanity_hollywood` 🎬 (5-globe marquee strip), `mirror_light` 🪞 (backlit mirror — panel + emissive rim halo). Wall-plane fixtures: flush-snap on drop + move-release via the pure `snapVanityToWall` (floodlight pattern, offset `WALL_HALF + 15` = 65, `isVanityLightKind` gate, no ganging); NO floor pool (join sconce/inground in the pool-skip list — they light the person, not the floor); follow the HA color/brightness normally (never forced warm — a blue bulb renders blue, pinned); globes stand off the plate on short arms (a globe hung under a 30 mm plate at the 65 mm offset buries in the wall — caught by test). **`LIGHT_KIND_HEIGHT_DEFAULTS` (geometry.ts) is the FIRST per-kind mount-height table**: `lightHeight(l)` now also reads `l.iconKind` — vanity_bar/hollywood 1950, mirror_light 1700, everything else byte-identical 2500 (NB pre-existing divergence left alone: the sidebar Height placeholders suggest per-kind values for under_cabinet/wall_sconce/step/flood/exhaust_wall that the renderer does NOT honour — migrating them into the table is a noted follow-up). Test `vanity-light-test.html` (`VANITYLIGHT PASS 105/105`).
  - `fan` / `fan_light` — ceiling fan (downrod + motor hub + 4-blade rotor; `fan_light` adds a center globe), bound via `Light.fanEntity` (falls back to the light's own `entity_id`). **Blade spin ∝ the fan entity's `percentage` attribute** (0–100 → 0–`MAX_FAN_RPS` = 2.5 rev/s; no `percentage` attr → the legacy fixed 1 rev/s; off → 0). `direction === 'reverse'` **negates the sign**. Speed is seeded at BUILD time as the SIGNED nominal `rps` on each `_fanRotors` entry (three-view's `keyLights` folds `fanSt.state` + `percentage` + `direction` so a change reseeds it); the per-frame `_advanceFanSpin(dt)` (called from `_animate`) EASES each fan's live velocity toward that nominal (`_fanSpin[fixtureId]`, τ = `FAN_SPIN_TAU` = 0.5 s) and INTEGRATES the angle — so a speed change ramps, a reverse glides through zero, and turning off spins DOWN smoothly instead of hard-stopping. `_fanSpin` is keyed by fixture id so it survives `keyLights` rebuilds (continuous phase); reset on floor switch. `percentage_step`/preset modes are NOT surfaced (out of scope). 2D shows only the static glyph (`❋`/`✺`). NB: the `_fanRotors` entry field is named `rps` (not `targetRps`) because the docs-gallery capture reads `rot.rps` for its own absolute-clock spin — keep that name.
- **Switch**: `switchHeight(s)` (default 1200), `switchRotation(s)` (deg, 0 = +Y world, default 0). Box mesh rotated to match. **Wall lock + ganging** (`snapSwitchToWall`, geometry.ts, on DROP + MOVE-RELEASE): the 40 mm-deep plate snaps flush to the nearest wall within 500 mm — center = axis + normal·(wallT/2 + 40/2) = axis + normal·**70**, rotation = `atan2(nx, ny)` (plate front = local +Z; 0 = +Y world, vertical wall → 90). Then it **gangs** with other switches already on the same segment (rotation ±5°, perpendicular offset ±50 mm, within 2.5 gang pitches along the wall): the new plate aligns onto that gang's offset + rotation at the nearest FREE along-wall slot on the drop side (`gangSlot`), walking outward past occupied slots. `gangPitch = max(sizeA, sizeB) + 75` (defaults 320+75 = 395).
- **Sensor**: pose from HA's `number.<slug>_sensor_height` + `number.<slug>_mount_angle`. Heading rotates the body around Y; tilt rotates a child group around local X; nub indicator on the front face. `store.coverage` (topbar "Cov" toggle, same flag as 2D) adds a flat floor wedge (unlit translucent fill + `LineLoop` rim) from `s.fov`/`s.range`/`s.heading` — the flag is part of `_keySensors`. Targets seen by this sensor are tinted by `Sensor.color` (default from `SENSOR_PALETTE[idx]`); see "Per-sensor target color" below.
- **Motion sensor**: `MotionSensor.color` (hex, default `#ba68c8`) and `MotionSensor.intensity` (0..2, default 1). Color drives both 2D fill/stroke and 3D body emissive + cone material color. Intensity scales 2D fill alpha + glow blur, and 3D emissive intensity + opacity.
- **Environmental sensor** (`EnvSensor`, "Env" tool): bound to any `sensor.*` entity; shows the live reading (`envValueText` formats a number only for a wholly numeric state — `strictNumber`, the `formatEntityValue` rule — (2026-09-26 review batch)). `kind` (`EnvKind`: temperature/humidity/co2/co/pm/voc/pressure/illuminance/generic) is auto-derived from the entity's `device_class` via `envKindOf`, overridable per fixture. `ENV_KINDS` in `geometry.ts` maps kind → glyph/color plus `warn`/`danger` thresholds (CO₂ ≥1000/1500 ppm, CO ≥9/35 ppm, PM ≥12/35) that escalate the color amber/red via `envColor`. 2D: value chip (`drawEnvSensors`). 3D: emissive puck at `height` (default 1500 mm) + camera-facing canvas-text `THREE.Sprite` (`updateEnvSensors`, keyed by `_keyEnv`). `scale` (0.4–4, default 1, clamped via `envScale`) multiplies the 2D chip metrics and the 3D puck/sprite size; editable via the sidebar Size slider or by dragging the orange handle on the selected chip's right edge (2D). Chip hit-testing reads the px extents canvas-render exported into `envChipHalfPx` during the last frame's draw. Sprite `CanvasTexture`s are NOT disposed by `_clearGroup` — `_disposeSpriteMaps` (isSprite-guarded) runs before every env rebuild / transient clear / destroy (`_envGroup` joined `clearTransientGroups` in the (2026-09-26 review batch)); keep that pairing if you add sprites elsewhere. Bound env entity ids are slow-path entities in `Planner._isSlowEntity` so sidebar readings re-render on change.

### 3D furniture rendering
Each piece becomes a `THREE.Group` built by `_buildFurniture` (in `three-renderer.ts`). World mapping: `_w(wx, wy, h) = (fw/2 − wx, h, wy − fd/2)` mirrors X, so **local +Z = world +Y** — the "front" side where backrests, headboards, and pillows live. Per-kind composites:

| Kind | Composition |
|------|------------|
| `block` | Single box (legacy default) |
| `table` / `desk` | 60 mm top + 4 corner legs |
| `chair` | Seat + tall backrest on +Z + 4 legs |
| `rocking_chair` | Seat + tall backrest on +Z + 2 thin rockers along X (in place of legs) |
| `chaise` | Long seat + low back at the head end (-X side) + low base plate |
| `bench` | Thin seat + 4 legs |
| `sofa` | Cushion seat + back band on +Z + armrests on -X / +X |
| `bed` | Mattress + headboard on +Z + two pillows |
| `rug` | Flat 5 mm slab (opaque, depthWrite on, doesn't z-fight the floor) |
| `bookshelf` | Solid box + 2 horizontal shelf hints |
| `speaker_tower` | Slim cabinet + 3 stacked driver rings on the front (−Z); playing → emissive pulse |
| `speaker_bookshelf` | Compact cabinet + 2 drivers; `mountable` (lands on a surface host) |
| `subwoofer` | Squat cube + one big front driver; playing → slower/deeper pulse |
| `center_channel` | Wide short horizontal cabinet + 2 woofers + a tweeter; `mountable` |
| `theater_recliner` | Plinth + seat cushion + tall back band + 2 thick arms + cupholder; single SitSpot |
| `recliner_row3` | Three-seat shared-arm recliner row; registers 3 SitSpots (arm-excluded pitch) |
| `riser_platform` | Low (220 mm) dark carpeted deck + front step-edge lip; walkable (see below) |

Beyond the classics above there are casework kinds (coffee_table, tv_stand, dresser, nightstand, wardrobe, ottoman, stool, plant, counter, island, cabinet), **appliances** (fridge, stove, dishwasher, washer, dryer, microwave, tv — `cat: 'appliance'`, spec-sheet default sizes), **bathroom** kinds (toilet, sink, bathtub, shower — `cat: 'bathroom'`), **countertop/fitness** kinds (`coffee_maker`, `toaster` — `mountable`; `exercise_equipment`), and **home-theater** kinds — speakers/sub/center under `cat: 'theater'` (`isSpeakerKind`). **The over-inclusive default `furniture` cat was SPLIT 2026-08-07 (user-requested)**: `FurnitureCat` += `seating | tables | bedroom | storage | stairs | decor` and every built-in kind now carries an EXPLICIT cat — seating (chair family, sofas, ottoman, stool), tables (table/desk/coffee_table/counter/island), bedroom (beds, nightstand, dresser, wardrobe), storage (bookshelf/tv_stand/cabinet), stairs (the stairs family + riser_platform), decor (rug/block/exercise_equipment); theater_recliner/recliner_row3 moved to `theater`. **`plants` cat ("Plants & trees", 2026-08-09, user-requested "put these into their own categories in the side bar")**: exactly TEN kinds — `plant` (ex-decor) + `tree/pine_tree/oak_tree/birch_tree/palm_tree/willow_tree/spruce_tree/bush/flower_bed` (ex-outdoor); audited — NO runtime gate keys on `'decor'`/`'outdoor'` (all cat gates are `'appliance'`-style) and kind-based predicates (`isTreeKind`/`isDroopPlant`) are cat-independent, so the move is UI-classification only. Surfaces: `_kindOptions` optgroup after Decor; a toolbar Plants tab (🪴 — `CAT_GLYPH.decor` changed 🪴→🖼 to break the collision, commented) before Outdoor; gallery `CAT_PAGE.plants = 'outdoor'` (9 of 10 lived there — `plant`'s GIF URL moves furniture→outdoor page on the next gallery regen, accepted); AND the sidebar PLACED-ITEMS list split three ways — `_furnitureSection()` renders THREE `_section`s (Furniture → Plants & Trees (slug `plants`) → Appliances (slug `appliances`)), membership via `_furnSectionSlug` = `furnitureCat(resolveFurnitureDef(...))` (never `FURNITURE_KINDS[kind]` — vehicle/custom fallback kinds would mis-bucket; `!== 'appliance'`-ladder, never a positive `cat === 'furniture'` test), full-array `indexOf` idiom kept, all three render whenever the floor has any furniture, `SECTION_SLUGS`/`IDENTIFY_GROUPED_SECTIONS` gained both slugs, and `_autoExpandActive` + Alt+click identify route to the OWNING section (only that slug carries the active id in the snapshot). `'furniture'` stays in the union ONLY as the legacy/custom-object fallback (`furnitureCat()`'s `?? 'furniture'`; its sidebar optgroup renders only when something resolves to it). The 9 runtime layer/hash gates all test `=== 'appliance'`-style (audited — NEVER write a positive `cat === 'furniture'` test, commented at the union); the gallery's `CAT_PAGE` maps all six back to the ONE furniture page (distinct in-page group headings — six new pages would have orphaned every published `media/furniture/*.gif` URL). Toolbar: the Furniture tab became FIVE tabs (Seating/Tables/Bedroom/Storage/Decor) and the stairs-cat cards joined the existing Structure tab. **Bed SIZES (2026-08-07, user-requested)**: `bed_twin` (990×1910, 1 pillow) / `bed_full` (1370×1910, 2) / `bed` relabeled "Bed · queen" (id unchanged — back-compat; 2 pillows, PILLOW build bit-exact via `bedPillowLayout`'s 21/22 ratio; **dims CORRECTED 2000×1500 → 1524×2032 on 2026-08-09, user-reported** — the relabel had carried the legacy generic-double footprint, so the queen rendered sideways/short with the headboard on the long edge; both renderers are dim-generic, placed pieces keep stored dims; the demo library has since been regenerated onto canonical dims — re-measured 2026-08-19, all 19 `bed` instances are 1524×2032 and the last off-spec beds (two `bed_twin` at 900×1900 in starship) were corrected then) / `bed_king` (1930×2030, 3), all cat bedroom; **`isBedKind` (geometry.ts) is the canonical membership** for every former literal-`'bed'` predicate (lie lanes, covers, nav-occupiable exemption, sharedBedCovers UI — the isStairsKind precedent); lie-lane capacity auto-scales via width. Test `bed-sizes-test.html` (`BEDSIZES PASS 75/75` — §H pins h > w for every bed kind + real-world nominals within 25 mm; NB `bed-test.html` is a PRE-EXISTING manual visual harness — don't overwrite it). **`resolveFurnitureWallCollision` is PUSH-OUT-ONLY (2026-08-07, user-reported "bed sucked into the wall")**: it acts only when the near edge overlaps the keep-out band (< FLUSH 55 mm from the wall axis) and pushes out to exactly FLUSH — the old magnet also PULLED any piece within ~150 mm of the face flush, teleporting deliberately-gapped placements; dropping ON a wall still yields flush via push-out, so flush stays one gesture away; **STAIRS-family pieces are EXEMPT from the push-out and Alt = free placement skips the drop/release resolvers entirely (2026-08-09, user-reported "extend the lower stairway under this room and it will not allow me even while holding alt")** — a flight legitimately runs under walls/rooms into its shaft (physical.mjs `wallCollidable` always exempted stairs; the editor now agrees), and Alt (the align/wall-snap modifier) now also suspends `snapStairEdges` + the wall push-out + the seat tuck at BOTH the drop and the drag-release sites (`snapFurnitureToSurface` stays live under Alt — mounting is a semantic, not a snap) (align-guides §17 pins all scenarios incl. §17f–h stairs/Alt, 162/162; floorplans lib.mjs's settleWalls is its own push-only replica — regen verified exportedAt-only). **Six CHAIR kinds (2026-08-07, user-requested "styles for different rooms and uses"; all cat seating, real `seat` heights, NO `activity` — activities come from the HOST table/desk via seat capture, exactly like `chair`)**: `armchair` (club chair, seat 420), `office_chair` (5-star base + casters + gas lift, 480), `bar_stool` (750 — the tall seat flows into `SitSpot.seatY`, the `seatYeff` shoulder-clearance IK handles the perch; keeps `frontArrow` unlike stool/ottoman — aiming at a counter is useful), `wingback_chair` (wing panels, 430), `folding_chair` (X-fold tube frame, 440), `gaming_chair` (racing bolsters + proud accent stripes, 470; shares the office 5-star base build). The seat-capture pipeline has NO kind list — `resolveSeatTableCollision`/`carryTuckedSeatsWithTable`/SitSpot registration all key on `def.seat` presence, so new seat kinds ride along automatically (counters/islands are deliberately NOT activity hosts — only eat_at_table/work_at_desk tables capture). Builder meshes carry test-hook tags (`chairStarLeg`/`chairCaster`/`chairWing`/`stoolFootring`/… — the mailFlagArm idiom). Test `chairs-test.html` (`CHAIRS PASS 129/129`). `furnitureCat(def)` groups the sidebar kind dropdowns into optgroups. A def with `seat` set is **sittable** (humanoid seating anchors — see below).

**Home-theater kinds**: speakers bound to a `media_player.*` show the shipped now-playing card (kind-agnostic `isMediaPlayerId` path) and, while `'playing'`/`'buffering'`, an emissive **driver pulse** — three-view folds their state into the `_keyFloor` appliance hash (alongside appliances/bins via `isSpeakerKind`) so the pulse rebuilds on a playback change; the pulse itself breathes per frame in `_advanceSpeakerPulses` (subwoofers slower + deeper), enrolling each playing speaker's driver material in `_speakerPulses` (cleared each `updateFloor`, so idle speakers never glow). `theater_recliner` leaves `activity` undefined so `watch_tv` resolves from the room's ON TV via the seated-context SitSpot path; `recliner_row3` is a fixed 3-across row mirroring the sofa multi-seat SitSpot distribution. The **`riser_platform` is walkable**: `isRiserKind` exempts its footprint from `_buildNav`'s block rasterization (like rugs/beds) and it's registered as flat **terrain** (`_groundYAt` returns `elevation + ht` like a landing) so avatars climb onto it; place recliners on top with their own `elevation` set to the riser height. It skips the blob shadow (a floor-like deck).

`FurnitureKindDef` (geometry.ts) carries the Sims metadata: `activity?` (`ActivityKind` this piece anchors — see "Activity system"), `surface?` (counter-height top other pieces can sit ON), `mountable?` (sits on a surface piece, not the floor), `frontArrow?` (show the 2D front chevron on select; default on, off on symmetric kinds). **Mountable auto-snap**: dropping/moving a mountable piece near a `surface` host lands it on the top (`elevation` = host top; `mountOnId` records the host). **Live-parenting**: moving a `surface` host carries every furniture with `mountOnId === host.id` — the `furnMove` mousemove case translates them by the host's exact per-frame delta (captured `furnHostPrev`, applied AFTER the align-snap so they stay glued), and on release `snapFurnitureToSurface` re-settles each mounted piece's elevation/mountOnId. LOCKED mounted pieces do NOT follow (mount-on-host is not a frame change like `translateFloorContent`); they keep their `mountOnId` and re-snap on their next drag. Similarly, moving a table/desk (`activity` `eat_at_table`/`work_at_desk`) carries the chairs (seat-bearing kinds) that were tucked to its OLD position — `seatBelongsToTable` (geometry.ts, host footprint inflated by `TABLE_CARRY_MARGIN_MM` = 450 mm) selects them, they translate by the table's move delta then re-`resolveSeatTableCollision`, so a dining set moves as a unit (locked chairs stay put). **Both are WALL-AWARE since 2026-08-09 (found by the floorplan audit: a bedroom desk's capture box crossed a partition and silently re-aimed a hall-bath TOILET in the next room — 2 real instances in the shipped library)**: each gained a **TRAILING OPTIONAL `walls`** param (`seatBelongsToTable`'s 9th, `resolveSeatTableCollision`'s 5th) — **ABSENT ⇒ byte-identical** (pinned differentially against a pre-change build over 169 662 cases, the differ itself negative-controlled), the stale-caller idiom, so the floorplan scripts kept their exact behavior until opted in separately. The probe is the pure `seatWallBlocked` = `segCrossesSolidWall(walls, [], [], hostCentre, seatCentre)` — **the EMPTY doors/windows arrays ARE the design decision: a DOORWAY is OPAQUE to a capture** (a chair across an open doorway is not "at" the table; contrast the robot/avatar consumers of the same helper, which legitimately pass through doors); invisible walls stay passable, fences/hedges/railings block. Documented limit: a proper-crossing test misses a host whose CENTRE lies exactly on a wall centerline — only reachable under Alt free placement, where check 10 already flags it. Alongside it `NON_TABLE_SEAT_KINDS`/`isTableSeatKind` (the `STAIRS_KINDS` precedent) exclude `toilet` + `swingset` — seat-bearing pieces whose `seat` exists only for the piece ITSELF (a toilet even carries its own conflicting `activity: 'toilet'`; a 2800×1600 swingset sits beside a yard `picnic_table` with no wall between) — applied at the canvas-interact CALL SITES, never inside the geometry helpers, so the set stays inert for anything that hasn't opted in. Accepted consequence: a dropped toilet is no longer shoved out of a desk footprint (the wall push-out still runs). The RENDERER's SitSpot host capture in `updateFloor` applies the same two rules (2026-09-26 review batch): only `isTableSeatKind` seats capture a host, and a host whose centre→seat segment crosses a solid wall (`segCrossesSolidWall(walls, [], [], …)` — doorways opaque) is skipped. Test `seat-wall-test.html` (`SEATWALL PASS 32/32` — §A the byte-identity differential, §B/§C the guard incl. the doorway matrix and a real `small-bungalow.json` case, §D a derived 24-seat-kind exclusion sweep, §E end-to-end through the REAL `onCanvasMouseUp`; every assertion negative-controlled in place). Both are release/per-frame moves only, never rotate (furniture has no canvas rotate handle). The 2D front **chevron** draws on the selected piece toward local **−Z** — the FUNCTIONAL front (cabinet doors, screens, seat openings, humanoid faces), which is the opposite edge from the backrest/headboard (+Z) decorations.

Defaults (footprint, height, seat height, back size, tint) live in `FURNITURE_KINDS` in `geometry.ts`. The drop flow uses `pendingFurnitureKind` (or `pendingCustomObjectId`) to pick the kind + its default `w` / `h`. The sidebar Furniture section lets the user re-label, change kind (auto-resizes if dimensions still match the previous kind's defaults), tune width/depth, and 🔗 **Bind** an appliance/TV entity.

### Custom objects (recipes)
User-authored objects live in `Store.customObjects: ObjectRecipe[]` (`ObjectRecipe extends FurnitureKindDef` + `id` + `primitives: RecipePrimitive[]`). Each primitive is a `box`/`cylinder`/`sphere`/`cone` with `size`/`pos`/`rot?`/`color?` in local mm (origin = piece center at floor level, **+Z = front**). A `Furniture` instance references one via `customKindId` (its `kind` stays as a `block` fallback). `resolveFurnitureDef(fu, customObjects)` returns the recipe def or `FURNITURE_KINDS[kind]`. 3D: a generic recipe builder in `_buildFurniture` walks `primitives`; 2D: a top-down primitive projection — **drawn at canvas (−x, −z) with the part's yaw negated (2026-12-29)**, because the 3D scene mirrors X (`_w`); it used to draw +x, so every asymmetric custom object / vehicle was left-right reversed between plan and 3D (`recipe-mirror-test.html`, `RECIPEMIRROR PASS 12/12`) (each primitive's footprint — box → rotated rect, cylinder/cone/sphere → circle — at its local x/z, painted by vertical center so upper parts win; labeled rect only when the recipe has no primitives). **3D front-arrow indicator**: when a custom-recipe piece is the SELECTED furniture, `updateFloor` (5th–6th params: `stateProvider`, `selectedFurnitureId`) drops a flat accent chevron (`_frontArrowDecal(fu.h)`) on the floor just outside the piece's functional front (local −Z, matching the 2D chevron convention). It's a flat `MeshBasicMaterial` (documented `_mat` exemption, like the TransientPulse rings — an unlit ground decal), `outlineSkip`, added AFTER `_buildFurniture` ran its outlines so no inverted-hull shell wraps it, no blob shadow. Selection (`activeFurnitureId`) is runtime-only and does NOT bump `configRev`, so three-view folds the selected custom piece's id into `_keyFloor` explicitly (scoped to custom pieces so selecting an ordinary piece never churns the rebuild). `_frontArrowMat` is shared, disposed only in `destroy()`. The sidebar "Custom Objects" section is the **form editor** (label, w/h/ht, surface/mountable checkboxes, activity dropdown, seat, and a parts list with numeric fields) — a new object is auto-placed at the view center so the live scene is the preview. Recipes sync in the store like everything else. **Adding a `Store` field reminder**: `customObjects`, `people`, `bleShowUnknown`, `bermudaEnabled`, `alerts` (the last was missing until the (2026-09-26 review batch)) (and per-floor `Floor.rooms` / `Floor.bleProxies`) must be in `Planner._loadFromHa`'s explicit field list / `repairFloor` + `defaultFloor` or they reset on load.

### Vehicle model packs (batch V1 — ground vehicles; research `docs/research/vehicle-model-library.md`)
Selectable vehicle models organized as PACKS mirroring avatar packs.
**`src/vehicles.ts`** (pure, ZERO three.js — the avatars.ts twin, imported by
geometry.ts so it's in the startup graph AND node-safe for the floorplans
validator): `VehicleModelDef {id '<packId>/<member>', label, category
'aircraft'|'space'|'ground', era?, lenMm (real length — the V2 banner-standoff
anchor), dims [W×D×H mm], body?/accent? hex slot defaults, prims:
VehiclePrimitive[], surfaces: ('ground'|'banner'|'adsb')[]}`;
`VehiclePrimitive` = the RecipePrimitive vocabulary + `color` SLOTS
(`'body'|'accent'|'glass'|'dark'` or hex) + V2-reserved `emissive?`/`spin?:
'prop'|'rotor'|'wheel'` (dropped by the V1 ground path). Registry singleton +
`resolveVehicleDef(id)` (null when pack unloaded/inactive/subset-excluded →
callers fall back) + **`vehicleRecipe(id): ObjectRecipe | null`** (MEMOIZED —
resolveFurnitureDef runs per piece per 2D frame; cleared on registry
invalidation): converts a def into the EXISTING Custom-Objects recipe shape
(slots→hex, spin/emissive dropped, dims→w/h/ht, `cat:'vehicle'`,
`frontArrow:true`) so the WHOLE furniture pipeline (3D build, 2D projection,
nav blocking, physical checks, thumbnails) renders vehicles through proven
machinery. Model-local: front = −Z, y=0 = ground, REAL mm scale.
**Resolution**: `Furniture.vehicleModelId?` (item-level; `kind` stays
`'block'` as the unloaded-pack fallback, the avatar-adult precedent) —
`resolveFurnitureDef` branches on it FIRST, and the TWO builders that
re-resolve recipes directly (three-renderer `_buildFurniture`'s customKindId
lookup + canvas-render's projection branch) are widened alongside, plus the
3D front-arrow gate + three-view's `selCustomId` `_keyFloor` term. Placed
vehicles are PLAIN furniture (no `userData.kind` — decor, not a device).
**Packs** (`src/vehicle-packs/` — manifest.ts eager index, bodies LAZY
dynamic-import-only chunks + a lazy-only `prims.ts` helper module; the
avatar-packs chunk discipline): `base-ground-civil` (**20** since 2026-08-06 (v5,
user-requested "common models" — sedan/hatchback/minivan/delivery_van/box_truck/
garbage_truck/tow_truck/rv_camper/tractor/golf_cart/bicycle joined the original 9:
pickup/suv/school_bus/transit_bus/semi_truck/fire_engine/ambulance/police_cruiser/
motorcycle)) +
`base-ground-military` (7: model_t/beetle/microbus/jeep_willys/humvee/
sherman/abrams) default loaded+active; `franchise-ground-fiction` (8 — incl. the black-and-white ex-police sedan 2026-08-05,
**default UNLOADED** — labels are DESCRIPTIVE-GENERIC per the IP posture,
never franchise names). `Store.vehiclePacks?: Record<packId, {loaded?,
active?, members?}>` (in `_loadFromHa`'s list); Planner
`_hydrateVehiclePacks` + `setVehiclePackLoaded/Active/Members` (avatar
idiom); 4 static passthroughs on ThreeDRenderer (register/unregister/
setConfig/vehicleRecipe) so tests configure the SAME shared-chunk registry.
**UI**: Settings ▸ **Vehicles** tab (after Avatars; path tree, Loaded/Active,
member subsets w/ body-color swatches; NO user JSON import v1 — deferred);
the toolbar **Vehicles** tab (MERGED 2026-08-06 — one always-present tab, id
`'vehicle'`: car + ev_charger furniture kinds first, pack models after; see
"Visual placement toolbar") arming runtime `Planner.pendingVehicleModelId` (mutually exclusive with
pendingCustomObjectId/plain kinds at every arming site; thumbs keyed
`veh:<id>:<packVersion>`); sidebar furniture editor shows model label + pack
(dim) instead of the kind dropdown for vehicle pieces. **Display naming
(2026-08-06, user-reported "vehicles are labeled block")**: the sidebar furniture
LIST row, the Label-input placeholder and ruler end captions all resolve through
`resolveFurnitureDef` (never `FURNITURE_KINDS[kind]` — a vehicle piece keeps
`kind:'block'` only as its unloaded-pack fallback), and the row's type chip shows
**Vehicle** for `vehicleModelId` pieces; 2D captions + Alt+click identify were
already correct. Tests:
`vehicle-pack-test.html` (`VEHICLEPACK PASS 1446/1446` — NB its `veh.mod.js` is
ONE bundle carrying vehicles.ts + geometry.ts so the registry instance is
shared, and the page ALSO needs `vmanifest.mod.js` + the 8 per-pack
`vp-<id>.mod.js` bundles or it ERRs). **Repo-wide geometry audit (2026-08-06
cleanup, user-requested — §2n/§2o)**: EVERY member of EVERY pack must (a) have
every part's AABB overlap ≥1 sibling (no floating parts — AABB overlap is a
superset of real overlap, so non-overlap is always a real detachment) and (b)
share no face plane between two sibling BOXES with axis-preserving rotations
(the coincident-face gotcha; tilted boxes + curved prims are excluded — their
AABB extremum isn't a face, ~160 false positives otherwise; reasoning at the
predicate). The 2026-08-06 sweep fixed 135 floating parts + 38 coplanar pairs
across 48/71 models; the systemic levers live in `prims.ts` — `lamps()`
`LAMP_SINK` 220 (plate grows INWARD, outer face where the caller put it) and
`propBlades`/`rotorBlades`/`tailRotorBlades` `BLADE_STAGGER` 4 (per-blade
thickness stagger — crossing blades share a hub, and at n=2 the pair used to
be the same solid twice; `pos` deliberately unchanged, the renderer keys spin
groups on `spin|pos`). Fix idiom: GROW a part inward, never move the visible
face; all 8 pack versions bumped (thumb-cache invalidation). Sky-craft prim
budget in the test is 16 (fixed-gear DC-3/172/Cub gained genuine gear legs).
+ `vehicle-build-test.html` (`VEHICLEBUILD PASS 535/535` — builds
every GROUND member; sky craft (surface-gated since 2026-08-05 — the space rovers place as ground furniture) are gated by vehicle-craft-test instead — centred-vertically aircraft would sink through
the floor as furniture).
**Batch V2 — aircraft/space packs + the banner-tow surface (2026-08-04)**:
five more lazy packs — `base-aircraft-military-historical` (10: Spitfire →
Fokker Dr.I triplane), `base-aircraft-military-modern` (9 — §3.1 rows 11–24
minus the five shipped BG_CRAFTS dupes), `base-aircraft-civil` (8 incl. a
floatplane Beaver + "Modern narrowbody jet"), `base-space-real` (5: Saturn V / Apollo LM / Falcon 9 sky-only + the Apollo Lunar Roving Vehicle and Perseverance Mars rover — GROUND-placeable space hardware, `category:'space'` + `surfaces:['ground']`, added 2026-08-05),
`franchise-space-fiction` (4, default UNLOADED, descriptive-generic labels;
the blue call-box row is EXCLUDED pending a product-owner call). All
`surfaces:['banner']`, REAL-mm prims. **Renderer** `_buildVehicleCraft(def,
col)` — the generic sky interpreter: `_mat({fog:false})`, slots via
mkBody/mkAccent (BgColors colorMain/colorDetail override), `emissive:true`
prims static-glow, spin prims collect by kind+position — `'prop'`/`'rotor'`
→ `BgRig.props`, **`'tail'` (V2 spin-union extension, spins about local X)**
→ `BgRig.tailRotor` (Huey/Black Hawk/Chinook); rotorY derived from any
`'rotor'` prim; no model mixes prop+rotor (test-pinned); fog-free outline
clone, no blob shadows. **Display scale**: pure `bannerCraftScale(lenMm)` in
vehicles.ts — `displayLen = clamp(lenMm × 0.18, 1400, 5200)` (747 → 5200 vs
the shipped b52's 3400 = 1.53×, matching the 1.56× real ratio; floor just
under the news chopper's 1600). Scale applies to an INNER model group so the
banner never shrinks with it; the standoff feeds the SCALED length through
the existing `len/2 + 500 + halfBannerLen`. **Vertical rockets**:
`VehicleModelDef.vertical?` — authored upright (+Y up); the orbit yaw only
writes rotation.y (spins the rocket about its own axis, no pitch anywhere),
and the pure `bannerCraftHullZMm(def)` = `vertical ? dims[1] : lenMm` feeds
the standoff its DIAMETER (a 110 m stack must not tow its message 110 m
astern). **Resolution order** (updateBgTexts): archetype ids → BG_CRAFTS →
vehicle registry (loaded+active + 'banner' surface) → toy plane (also the
unloaded-pack fallback — saved entries never error). BG_CRAFTS is NOT
registered as a pack (deferred — stays hard-coded + always available).
`_keyBgText` folds a monotonic `vehicleRegistryRev` (bumped on
register/config change) so pack deactivation rebuilds WITHOUT configRev
(the key's no-configRev property is preserved). **Dropdown** (modals.ts
bg-text rows): the 4 hard-coded optgroups stay byte-identical; registry
optgroups append after (grouped by pack path; swatch defaults from def
body/accent). Tests: `vehicle-craft-test.html` (`VEHICLECRAFT PASS 483/483`
— every banner member builds, fog exemption, clamp band via built bbox,
spin advance deltas, tint override, BG_CRAFTS/archetype golden multisets
pre/post hydration). V3 (live-ADS-B military skins) is the remaining batch.

### Avatar motion fluidity (2026-08-19, user-requested "more fluid movement")
Measured first (`test-pages/avatar-fluidity-test.html`, `FLUIDITY PASS 20/20`,
deterministic under `mulberry32(20260819)`); **three of the four plausible
culprits were REFUTED by measurement and one unsuspected cause dominated** —
the numbers are recorded here so none of them is re-proposed.
- **THE defect: the blocked-cell carrot snap.** The `gap <= 600` graze branch in
  `updateTargets` ASSIGNED a nav-cell centre straight into the spring's setpoint
  (deliberately leaving `navX/navZ` + `nvx/nvz` alone, commented as "a mere
  corner graze mid-walk is small"). Measured, that graze is a **94–232 mm step
  input against a 26–32 mm/frame walking rate**: nav jerk median 174 417 mm/s³
  vs a **33 mm/s³** walking baseline (**5230×**), owning **8 of the 8** worst
  frames of a 300 s run, none of them corners. A spring cannot absorb a step in
  its own target. Fix = **rate-limit, never teleport**: the carrot now WALKS to
  the same cell at `max(1800 mm/s, seek pace)`. Cell choice, region/LOS/A*
  semantics and the `gap > 600` hard-reset branch are byte-unchanged (that one
  is a deliberate "rig is badly wrong" re-seat and DOES hard-set nav). Moving
  nav by the same delta instead was REJECTED — it converts the jerk into a
  232 mm instant teleport of the drawn body (~7 m/s apparent at 30 fps). Carrot
  direct assignments 23 → **0**; step max 191 → 48.8 mm/frame; nav jerk
  p99/median **1557 → 417**; the carrot's blocked-cell streak is bounded and
  asserted ≤12 frames (the invariant the snap exists for).
- **Facing stays FIRST-ORDER. Do not "fix" it.** The hypothesis that yaw needs a
  critically damped spring was measured and is WRONG in both halves; four real
  builds were compared over the same 300 s run (peak yaw accel rad/s², lower
  better): shipped first-order + hard 50 mm/s gate **52.9**, vs 67.7 / 79.0 /
  121.8 / 152.6 for every alternative. (a) An angular spring answers a heading
  error with `α = ω²·e`, so it AMPLIFIES exactly the errors that occur and
  builds momentum — facing lag 32° → 130°. Second-order is right for POSITION
  (`_springNav`) because the carrot never steps; a heading target genuinely
  does. (b) The nav→carrot lead vector is NOT a better source: it collapses
  through zero and REVERSES while a figure decelerates (carrot stops first, the
  spring-trailed body coasts past), injecting 180° flips in the same 200–235
  mm/s band the worst events live in. (c) Hysteresis loses both ways. NB yaw is
  ~15 % worse after this batch purely because item 1 changed the TRAJECTORY (the
  rig walks different corners) — the facing code is behaviourally identical
  apart from exact easing. Rationale is duplicated in-code so it isn't retried.
- **Exact easing `1 − e^(−k·dt)`** replaces `Math.min(1, dt*k)` at the MOTION
  sites (both velocity low-passes k=4, amp k=6, groundY k=8, anchored-nav k=3,
  facing) — the documented wall-cutaway lesson. Facing divergence vs 120 fps:
  29.7° → **14.0°** @10 fps, 9.4° → **6.0°** @30, 3.1° → **2.0°** @60. Below
  10 fps the 0.1 s dt clamp dominates, so @6 fps is slightly worse (60.2 →
  65.8°) — accepted. **Pose blends (`sit`/`act`/`lie`/`idleBlend`/`privacy`) and
  the spawn/despawn scale eases were deliberately NOT converted**: they set
  CAPTURE and LIFECYCLE timing pinned across many suites (`despawn-test` pins
  `alpha@5s`), and the measured payoff was entirely in facing/nav/amp.
- **Cadence now derives from the EASED amp** (`persAmp` divided back out so walk
  personalities survive; envelope 0.4–2.5× `cadenceNom`; steady state returns
  `cadenceNom` exactly). Foot/ground speed ratio p99 **1.59 → 1.00**; frames
  with >25 % foot skate **10.76 % → 0.07 %**.
- **`_separateRigs` is a FORCE, not a position write**: rate-limited carrot
  displacement + a repulsion ACCELERATION into `nvx/nvz` ∝ overlap depth.
  The trailing "re-commit `group.position` = nav" loop is DELETED (2026-09-26 review batch) — it
  was a no-op for pure walkers and, for a mover whose sit/act/lie blend was in
  (0, 0.3), discarded that frame's eased blend toward the seat (a sideways pop).
  Near-pass jerk p99 3 428 391 → **346 532** (ratio vs free walk 318 → 35).
  Min gap 380 → 251 mm is EXPECTED — the old 380 was held only by the teleport
  being removed; two rigs on a head-on course now brush for ~0.3 s instead of
  popping apart.
- **REFUTED, do not revisit**: the gait-phase freeze (real mechanically — phase
  advance after stop is exactly 0 rad — but amp has already eased to ~0.07 rad
  before the `walking` boolean flips, so legs sit within 4.6° of neutral and
  settle to ~0.8° in 1 s: invisible); `_seek`'s clamps and the `far > 1200`
  catch-up (0 % / 0 % / 0 % engaged in every run, max `far` 185 mm against the
  1200 gate); and corner/waypoint arc-blending (real, but the spring already
  absorbs 44–168× of it and it yields 7× less nav jerk than the carrot snap for
  far more invasive surgery).
- Every one of the 20 assertions is **negative-controlled by a real broken
  build**, not by inspection: a full `git stash` revert fails 11/20; a
  deliberate-breakage build trips the rest; `SEP → 0` trips the min-gap pin.

### Animated humanoid targets (3D)
Target positions come from `Planner.stepLerp` — a critically damped spring (ω = 9 rad/s) with velocity state on each `LerpSlot` (`vx`/`vy`), so on-screen motion stays velocity-continuous between HA's few-Hz coordinate pushes. (A plain exponential ease surged after every push and stalled before the next; the walk cycle inherited the lurch — don't regress to one.) The integrator **substeps so ω·h ≤ ~0.36** — a single semi-implicit Euler step at the 0.1 s dt clamp (10 fps device) makes the spring *diverge*, not just ring. `stepLerp` (+ `stepRobots`) run through `Planner.advanceFrame(nowMs)` (planner-owned dt, dedupes a repeated timestamp). **ONE stepper per planner**: every mounted `<diorama-canvas-2d>` registers in `connectedCallback` (`Planner.stepperViews++`, `--` on disconnect, clamped ≥0) and its RAF — which keeps running hidden while the 3D view is up — is THE stepper; `<diorama-three-view>._tickOnce` calls `advanceFrame` ONLY when `stepperViews === 0` (a 3D-only Lovelace card). Test harnesses that seed `lerpBy` by hand and drive `_tickOnce` (confine/real-pos/demo-avatar) set `planner.stepperViews = 1` to stand in for the app's 2D canvas — otherwise `updateLerpGoals` re-derives their slots from the target-less fake hass and despawns the rigs.

Targets render as persistent stick-figure rigs (head + torso + 2 arms + 2 legs, two-segment limbs with elbow / knee pivots, face features, hands, shoes). The torso carries the full identity tint (per-sensor / person color); rigs whose legs would otherwise render in that same raw tint (`spec.legColor == null && spec.skin === color` — adult / child / professional / movie_star / cowboy / farmer / athlete / cyborg / …) instead get **pants**: both leg segments (not the shoes) in a derived trouser tone via `trouserTone(color)` — bright tints (luma ≥ 110) use the tint × 0.5; DARK tints (whose halved tone would still read as the avatar color) deterministically pick the farthest neutral from a small trouser palette (navy/charcoal/khaki/olive), no `Math.random` so pants stay stable across rebuilds — computed in `_buildHumanoid` from the passed-in `color` so it rides every recolor path (per-sensor tint, fused person, BLE person). Kinds with an explicit `spec.legColor` (duck) or a non-tint skin (robot / alien / hacker / ninja / wise_oracle / astronaut / mascots) keep their costume legs untouched. Per-target `Humanoid` state in `_humanoids` keyed by `target.key` carries:
- `vx`, `vz` — smoothed 3D velocity (low-pass, time constant ~0.25 s) from the rig's own position deltas. **Gait and facing are both derived from this on-screen displacement, not HA's speed entity** — that entity updates on its own cadence and made feet pump while standing / skate while moving.
- `phase` — walk-cycle radians. Cadence = `max(speed / 1.2, 0.7)` cycles/s while walking: low speeds shorten the stride at near-normal cadence instead of slowing the legs to glacial giant steps.
- `facing` — body yaw, **eased along the shortest arc** (τ ≈ 0.13 s) toward `atan2(-vx, -vz)` so body-local **−Z** (where face/eyes/toes/leading-leg position all live) aligns with the velocity vector without frame-to-frame whip. Held below ~5 cm/s.
- `amp` — eased swing amplitude, **stride-matched**: `amp = v / (4·L·cadence)` (L = 0.81 m hip height, clamped 0.05–0.55 rad) so foot arc travel equals ground travel at every speed — a fixed amplitude made feet skate ~6× at low speeds where the cadence floor dominates.
- `scale` — eased spawn/despawn scale. Despawn shrinks out over ~0.4 s instead of popping, so brief LD2450 target flicker barely dents the figure and re-acquire recovers the same rig.
- `torso` (breathing scale) and `idleOffset` (desyncs idle sway / breathing between rigs).
- `sit` / `dwell` / `sitSpot` / `sitSpotId` — **seating v2**: sittable furniture (`def.seat`) registers one or more `SitSpot`s during `updateFloor`; a target dwelling >1.2 s (raw speed <0.15 m/s) within a spot's radius eases (`sit` 0→1) into a seated pose — root drops so the (per-rig) hip pivot lands on the seat, hips +1.45 / knees −1.45 rad, arms to lap, facing turns to the seat's front. Raw speed >0.4 m/s or leaving the radius stands it back up. All dwell/speed triggers use the RAW target position so the visual blend can't feed back. Three v2 refinements:
  - **Claims (never sit on each other)**: each `SitSpot` has a stable `id` (`${furnitureId}:${i}`) plus an explicit `furnitureId` field ((2026-09-26 review batch) — consumers such as `_advanceToilets` read it instead of splitting the id, which broke on ids containing `:`) and each rig stores `sitSpotId`. A per-frame `seatClaims` map (spot id → rig key) is rebuilt from every LIVE rig at the top of `updateTargets` (so a despawned/disposed rig can't leak a claim) and updated in-loop as rigs capture; the capture scan skips spots another rig claims. Released the instant `sit` hits 0 (also on despawn — the rig drops out of the rebuild). `sitSpot` is re-resolved from the live `_sitSpots` by `sitSpotId` each frame so it survives furniture rebuilds (cleared if the piece was deleted). AI/BLE avatars sit via the same dwell path, so claims cover them too.
  - **Multi-seat pieces**: sofas register `floor(W/600)` spots distributed across the arm-excluded usable width (`W − 2·armW`, `armW = W·0.08` → ~504 mm pitch); benches `floor(W/600)` across the full width; sectionals (`sofa_l_*`/`sofa_u`) spread spots along the main run (X, near the back) plus one per return arm (skipping the corner the return serves); everything else is one centered spot. A dwelling rig captures the NEAREST FREE spot; if all are claimed it keeps standing/wandering. Beds carry `floor(bedWidth/700)` lie-lanes (min 1) — occupants beyond capacity do NOT lie (stand, no stacking); the ≥2-occupant shared-covers effect still hides in-capacity rigs.
  - **Front-only entry + leg clearance**: each spot carries a scene-XZ front normal (`frontNx/frontNz`) and an `approachX/approachZ` staging point ~350 mm in front of the cushion edge. Capture is gated to the seat's front halfspace (dot the seat→NAV vector with the front normal) OR the approach zone — a rig behind the backrest is rejected and its nav walks it around; the exception is a RAW position already on the cushion (<500 mm from the spot, since nav may have been snapped off the blocked footprint). The seated x/z blend routes THROUGH the approach point (nav→approach over `sit` 0→0.5, approach→seat 0.5→1) so the root never crosses the backrest; bed lie enters the lane from the FOOT end the same way. Lounge seats forward-shift the hip toward the cushion front by `depth/2 − 140` (parametrized off the actual seat depth per anchor) so the knees clear the cushion box; eat/work seats keep centered (legs tuck under the table, host-outside clamp governs).
- Velocity divides by the UNCLAMPED frame gap (`dtFull`) — dividing by the 0.1 s animation clamp overestimated speed after tab-resume / on slow devices and broke facing + sit detection.
- Hip / knee / shoulder / elbow joint groups for limb animation.

Root rotation order is **YXZ**: yaw = facing, pitch = forward lean (∝ speed), roll = lateral sway once per stride. Limb math: positive `rotation.x` on a downward limb cylinder moves the foot to body-local **−Z** per Three's right-handed rotation matrix; this is the body-forward direction in this rig. Knees flex (`max(0, sin(phase)) · 0.9 · ampNorm`) only during forward swing; arms counter-swing at 0.8× hip amplitude with a baseline elbow flex plus extra during forward swing; shoulders carry a small static `rotation.z` splay (relaxed A-pose). Vertical bob `|sin(phase)| · 40 mm · ampNorm`.

Rigs are persistent across frames (no rebuild churn). Cleaned up when a target disappears (after the scale-out grace) or via `clearTransientGroups()` on floor switch.

**Quadruped rigs (pets)**: avatar kinds `cat` / `dog` build a **separate** rig via `_buildQuadruped` (horizontal torso, 4 two-segment legs, head with ears + snout, 2-segment tail; cat ≈ 58% of the dog, dog ≈ beagle ~520 mm shoulder height). Body-forward is local **−Z** like humanoids, so the shared facing/nav/carrot/spring, scale/despawn-fade, blob shadow, outline-shell, and plumbob (scaled ~0.7×) machinery is reused unchanged. A `quad` flag on the `Humanoid` (the 4 leg pivots alias the humanoid joint fields to satisfy the interface) switches the per-frame pose to `_applyQuadPose`: a **trot** (diagonal leg pairs antiphase, stride-matched amp off `h.vx/vz`) + tail sway + head bob + idle ear-flick; **sit** (haunches down, front legs straight) and **curl/lie** (all legs tucked) blends driven by the SAME `h.sit` / `h.lie` triggers as humanoids — soft lounge SitSpots (`SitSpot.soft`: sofa/chaise/ottoman/bed) route the sit blend into the curl pose so a pet curls up rather than sitting upright. Pets NEVER trigger privacy blur, standing activity anchors, or thought bubbles (all gated on `!h.quad`). `cat`/`dog` (and every `pet: true` pack member) are valid selectable avatar ids but kept OUT of the random-human fallback pool (see "Avatar packs"). A `DioramaPerson` with `isPet` and no explicit `avatarKind` renders as `cat` (three-view BLE-target default). Test page `test-pages/pet-test.html`.

### Mechanical & utility appliances (water heater / HVAC plant / pumps / 3D printer / network rack)
Eleven `FurnitureKind`s, all `cat: 'appliance'` (they ride the appliances layer + the three-view
appliance-state hash with no predicate change): `water_heater`, `air_handler`, `floor_radiator`,
`wall_radiator` (default elevation 200), `boiler`, `ac_condenser`, `heat_pump`, `sump_pump`,
`recirc_pump`, `printer_3d` (`mountable`), + **`network_rack` (2026-08-05,
peripheral-fixtures research)**: 600×500×1200 home 12U cabinet OR NAS tower
(`Furniture.rack {problemEntities[], cpuEntity, tempEntity, shape}` — nested
like mailCount/evCharger); pure `rackHealth` aggregate (problem > update >
ok > unknown; `update.*` 'on' = firmware amber, other domains' 'on' = fault,
unknown/unavailable contribute NO opinion — the heat-map honesty rule) drives
ONE emissive LED bead (3D) + a corner LED pulsing only on problem (2D), both
views through the same resolver; DISPLAY-ONLY (fixtureId tag only, never
clickable — the vehicle precedent), excluded from the generic in-use LED, the
DERIVED health band (not raw member states) folds into the appliance hash so
a flapping diagnostic can't thrash rebuilds; bound ids config-path. Test
`rack-test.html` (`RACK PASS 44/44`). Gate helper `isMechanicalApplianceKind` (+ `isPumpKind`);
per-kind picker domains from the pure `mechanicalBindDomains` (water_heater accepts HA's
`water_heater` domain; air handler/heat pump `climate|fan|switch`; condenser/radiators/boiler
`climate|switch|binary_sensor`; pumps `switch|binary_sensor`; printer `switch|binary_sensor|sensor`).
**State + glow** resolve through the pure `mechanicalRun(st, kind)` → `{running, glow:
'heat'|'cool'|'fan'|'none', progress}` off the RESOLVED envelope (`effectiveState`/`itemState`,
localState folded): airflow via the shared `hvacAirflow` (action beats mode, `action:'idle'` =
honest dark radiator), then single-purpose plant is pinned to its one color — a condenser bound to
a plain switch still glows cool, radiator/boiler/water_heater always heat; heat_pump/air_handler in
a non-airflow mode glow white. `MECH_GLOW_COLORS` reuses the HVAC vent palette. **The glow IS the
state language** — these kinds are excluded from the generic green in-use LED (3D) and green halo
(2D; they get a kind-colored pulsing halo instead, + pump flow dashes + a printer `N%` chip). All
ten click-tag `'media'` (single click → `toggleItem`; unbound flips `localState`; the 3D dblclick
binder has a mechanical branch using `mechanicalBindDomains`, never a media_player). 3D:
`_mechGlowMat` enrols a RUNNING glow in `_climateGlows` for the per-frame breathe (space-heater
ember idiom); condenser/heat-pump rotors register in `_floorFans` (the condenser's rotor sits in a
holder rotated −90°/X so the shared spin-about-local-Z code drives a horizontal fan); **pumps**
scroll a per-pump CLONE of the shared `_flowTexture()` (`_pumpFlowTextures`, the
`_waterPatchTextures` dispose discipline — rebuild + floor switch + destroy; only RUNNING pumps
enrol, so a stopped pump's water is frozen by construction); the **3D printer** oscillates its
gantry head and grows a print box — height from a bound numeric progress (entity state, or
`Furniture.printProgressEntity`, or a progress-shaped attribute via the defensive
`printerProgress`), else a deterministic ~60 s loop — head phase in `_printerPhase` (survives
`_keyFloor` rebuilds, never the absolute clock). The three-view `clim` hash term is gated
`isClimateApplianceKind || isMechanicalApplianceKind` (a same-mode `hvac_action` flip rebuilds) and
folds `printProgressEntity`'s state (live-path, the powerEntity idiom). Test `mechanical-test.html`
(`MECHANICAL PASS 100/100`).

### Climate & airflow appliances (AC / floor fans / heaters / exhaust)
Eleven `FurnitureKind`s + four `LightIconKind`s, all state-animated:
- **AC** (`cat:'appliance'`, bind `['climate','fan','switch']`): `window_ac`
  (elevation 900, cool-air particle wisp + LED), `mini_split` (elevation 2100,
  louver bar rotates open ~35° while running — eased blend survives rebuilds —
  + airflow particles colored by `hvacAirflow` heat/cool), `portable_ac`
  (caster tower + exhaust-hose hint + top-vent particles).
- **Floor fans**: `floor_fan` (caged stand), `retro_fan` (brass, `mountable`),
  `modern_fan` (bladed trio — all three spin via `_floorFans`/`_floorFanSpin`/
  `_advanceFloorFans`, signed rps from a bound `fan.*` percentage/direction or
  ~1.2 rev/s fixed; **`Furniture.oscillate?`** (sidebar checkbox on bladed
  kinds) sweeps the HEAD subgroup ±45° at 0.15 Hz while running); `tower_fan`
  (bladeless slot shimmer strip); `bladeless_fan` (ring + pulsing translucent
  air disc). Climate kinds are EXCLUDED from the generic `applianceOn` LED gate
  — a dedicated LED reads `climateApplianceRun` (a `climate.*` unit in
  cool/heat never has state 'on').
- **Heaters** (bind `['climate','switch']`): `space_heater` (breathing ember
  coil, ev-pulse idiom), `wall_heater` (elevation 200, glow + rising heat
  shimmer), `towel_warmer` (`cat:'bathroom'` — the appliance-hash predicate is
  widened for it; bar glow eases up ~4 s / down ~6 s, blend survives rebuilds).
- **Exhaust light kinds**: `heatlamp` (ceiling red domes, fireplace-style
  forced warm-red + pool + breathe; in the per-frame force-rebuild set),
  `exhaust` (ceiling grille, blades spin via `_fanRotors`/`fanEntity`-fallback,
  no floor disc), `exhaust_wall` (wall-snapped flush via `snapExhaustToWall`,
  offset 70, louver props open), `exhaust_light` (grille + center globe — light
  entity lights the globe, fanEntity spins blades; `fan_light` precedent).
  Glyphs: ♨ ❊ ⊛ ❈. three-view appliance hash gained a `clim` term
  (hvac_action/percentage/direction). Test `climate-appliance-test.html`
  (64/64).

### Bath water (2026-07-30 — shower spray / tub stream / toilet flush + gallery pairs)
**`isWetBathKind`** (geometry.ts: the 5 sinks + bathtub + shower + toilet) is now THE single
predicate behind the three-view appliance hash, the `'media'` click tag, the dblclick binder
(`['switch','binary_sensor']` — no `button` for the toilet: no steady state for the edge
detector) and the sidebar bind domains (`isSinkKind` stays the narrower basin-geometry test).
**Shower**: 34-pt Points spray (shared `_rainTexture()`) head→pan + splash ring, built always,
gated per frame by the eased `_showerRun` blend (τ 0.35 s, survives `_keyFloor`); runs on
entityOn OR an anchored shower/bathe rig OR a >1.2 s dwell within 1.1 m (raw positions);
recycle Y jittered (exact-headY respawn banded visibly under steady dt). **Bathtub** gained
the faucet stream mesh (fill plane pre-existed). **Toilet**: ~4 s flush ONE-SHOT
(swirl/drain/hold/refill), EDGE-triggered — run-state rising edge or a rig finishing its
`toilet` engagement; **`toggleItem`'s toilet branch is a save-free self-clearing one-shot**
(`localState 'on'` + emitConfig, `TOILET_FLUSH_MS` 4300 timer flips it back — the store never
records a half-flush, no undo snapshot; re-click mid-flush is a no-op). **Gallery**: subject
type `bathwater` + `capBathWater` — every isWetBathKind piece emits `<kind>` + `<kind>-running`
twins on its BASE page (kitchen_sink-running lands on Appliances); toilet capture primes the
off state then flips (the capSafety age-ramp precedent); the hand-list guard is unaffected
(furniture counts unguarded by design). Test `bath-water-test.html` (`BATHWATER PASS 69/69`);
vehicle-mail 57/57, robot 168/168.

### Sinks v2 (basins, running water, fill/drain)
Five sink kinds (`isSinkKind`, geometry.ts): `sink` (compact vanity),
`sink_vanity` (wide), `pedestal_sink`, `kitchen_sink` (double-bowl, stays
`cat:'appliance'`, `surface:true`, NOT mountable — it builds its own cabinet),
`utility_sink` (deep tub). All: open recessed bowl (floor well below rim,
coincident-face-safe), faucet + spout, and WATER — a stream mesh + a fill plane
that eases up (~8 s) while RUNNING and drains (~6 s) when off. Running =
`effectiveState` on (bound switch/binary_sensor OR unbound `localState` —
sinks are click-tagged `'media'` so clicking toggles; dblclick binds) OR a rig
engaged in `wash_hands` at the sink (appliance-door proximity idiom, raw
positions). Registered in `_sinks` (rebuilt per `updateFloor`); the per-fixture
fill blend `_sinkFill` survives `_keyFloor` rebuilds (plant-droop idiom);
`_advanceSinks` per frame, zero-alloc; kitchen_sink registers two water rigs.
Run-state folds into three-view's appliance hash via `isSinkKind`. 2D: blue
basin tint ∝ fill + flow ticks (entity/localState only — the wash-hands run is
3D-side). **Sink TOPS rebuilt (2026-08-07, user-reported "intersecting geometric
shapes instead of a cohesive top with a bowl")**: the old counters were FOUR
abutting rim boxes (shared face planes hatch under flat toon; each box's
inverted-hull shell z-fought its neighbor's into black seams) and — worse — on
4 of 5 kinds the solid body's top face sat ABOVE the recessed bowl floor, so
the bowl was never actually visible. Now: `addSinkDeck` builds ONE
`ExtrudeGeometry` slab whose opening is a real HOLE (the wall-with-window
idiom); `addOvalBowl`/`addRectBasin` stand walls `SINK_BOWL_LIP` (10) outside
the hole and bury their tops `SINK_WALL_BURY` (6) under the deck top; all basin
parts are `outlineSkip` (their shells punched up through the deck as bars);
bodies became SHELLS with basin shafts (pedestal's cap was hiding its bowl;
utility's basin walls now ARE the visible tub sides; kitchen_sink = one slab
with TWO holes — the deck strip between them IS the divider). Faucets, water
rigs, wash_hands anchors, `surface:true`, footprints all unchanged. Test
`sink-test.html` (`SINK PASS 84/84`). NB pedestal's splayed foot (r 115) is
fully inside the column base (r 130) and never renders — known cosmetic,
untouched.

### Shared avatar props (chores, snacks, umbrella, fetch)
Research `docs/research/shared-props.md` (+ one pinned delta below).
`PROP_DEFS` (three-renderer): 14 props (parasol added 2026-08-05 — the
umbrella's structural sibling, class-3 passive weather garment for ALL rigs
incl. radar/BLE, gated by the pure `uvParasolWanted(uvIndex, condition)` in
geometry.ts: UV ≥ 8 AND condition sunny; RAIN WINS — the umbrella checks
first and the parasol predicate refuses under rain;
`_wantActiveWeatherProp` releases by the ACTIVE prop's own predicate;
`ActivityContext.weather.uvIndex` optional/stale-chunk-safe) —
vacuum_cleaner, broom, dish_towel,
window_squeegee, watering_can, snow_shovel, umbrella, plate_of_food,
ice_cream_cone, drink_cup, popcorn_bucket, book, fetch_toy. Eligibility
`propEligible`: tier `'hands'` (every non-sessile non-quad humanoid INCLUDING
`hover` rigs) / `'quad'` (fetch_toy only, mouth-carried at `qhead`) / none
(sessile, `AvatarDef.noProps`). Four trigger classes: (1) chore GOAL sessions
(~1/10 `_aiPickGoal` branch, cooldowns, session persists across wander repicks
with the held pose), (2) idle ambient snacks/book (new `idleSeated` gate;
mutually exclusive with fidgets), (3) **umbrella — ALL rigs incl. radar/BLE/cam
(pinned delta: passive weather garment like costumes; checked BEFORE the
synthetic gate)** when outdoors + rainy, (4) quad carry. Classes 1/2/4 are
synthetic-only (`ai`/`roam`). Prop-swap: authored HAND accessories (tracked via
`handAccessories` — ALL accessories are declarative since the 2026-07-20
migration, so the coverage is complete) hide during a session, restore after; per-session meshes build
via the extracted `_buildPrimitiveMesh` (shared with `_addDeclarativeAccessories`)
and dispose sparkle-style (hex materials owned; `'tint'`/shared never disposed).
Gate: `Store.avatarProps` (absent = ON, in `_loadFromHa`; Settings ▸ Display
"Avatars use props") → `ActivityContext.props`. Pose overrides compose via the
fidget-envelope idiom (`PropPoseDelta` incl. yaw); `_advanceAnimPrims`/
`_advanceTwoHandProps` take array params now (prop prims ride the same
machinery).

**Hand-frame conventions (2026-07-20 fix — load-bearing).** The rig has NO
WRIST: a hand group's world orientation is exactly `Rx(shoulder + elbow)`, so
a prim authored "hanging below the hand" (`[0,−h,0]`) actually points wherever
the FOREARM points. That silently inverted most props (watering can upside
down, umbrella canopy BELOW the raised hand, plate/bucket inverted, book facing
away, vacuum floating at chest height). Two mechanisms fix it:
- **`PropDef.handPitch?`** — the pose's nominal `shoulder + elbow`.
  `_startPropSession` counter-rotates every prim by `−handPitch`, so prop prims
  are authored in an UPRIGHT frame (+Y = world up, −Z = rig front) and the
  residual (pose pitch − handPitch) becomes the natural pour / sip / bite tilt.
  Animate-base transforms are re-captured AFTER that rotation. Two-handed props
  deliberately opt out.
- **Handle convention** (`_attachToHandle`, build-time only): the `twoHanded`
  prim IS the prop's handle and **must be authored FIRST**; every later prim on
  the SAME hand anchor is re-parented onto it transform-preservingly
  (`p' = qH⁻¹(p−pH)`, `q' = qH⁻¹q`) so attachments ride the per-frame re-aim
  rigidly. Before this the broom's brush / shovel's blade stayed pinned to the
  HAND while the shaft re-aimed — they detached by ~800 mm.
  `_advanceTwoHandProps` itself is unchanged (still zero-alloc).
Broom sweep is arm-driven (upper hand tucked at the chest, lower hand pushing
out front, brush ON the floor ahead-left, ~220 mm stroke); the torso only
contributes `yaw ±0.12`/`rollZ ±0.05` (the old ±0.3 yaw spun the whole avatar).
11 of 13 props were corrected in the same pass (window_squeegee + fetch_toy were
already right). Test `props-test.html` (`PROPS PASS 125/125` — section 15b drives
real `poseHold` curves and measures WORLD geometry: head constant in the handle
frame across poses, brush at floor level, canopy above the head, eating props
reaching mouth height, plate level, book facing the reader).

### Rooms
`Floor.rooms: Room[]` (`{id, name, anchor, haAreaId?}`, persisted via `repairFloor`/`defaultFloor` backfill of `[]`).
**HA floor/area binding (2026-07-29, user-requested)**: `Floor.haFloorId?` (per-floor — in
`repairFloor`'s explicit field list) binds a Diorama floor to an HA FLOOR-registry entry;
`Room.haAreaId?` (item-level) binds a room to an HA AREA. HaApi gained
`getFloorRegistry()`/`getAreaRegistry()` (WS `config/floor_registry|area_registry/list`,
shared normalizers in ha-client.ts, LocalApi inert `[]`) and ADDITIVE `area_id?` on
`HaDevice`/`HaEntityReg`. Planner: `ensureHaAreaRegistry()` (idempotent one-flight
Promise.all over all four registries, emitConfig on completion; invalidated on manual
refresh), `haFloors()`/`haAreas()` (lazy-kick sync getters), `entityAreaId(id)` (entity
area_id → device area_id → null, reusing `_entityToDevice`), `roomAreaName(room)`.
**Naming ladder** — `roomLabel(rm, areaName?)` (optional trailing param, one-arg calls
byte-identical): typed `name` → bound area's name → "Unnamed room"; binding never
overwrites `name`. 3D labels thread AT THE three-view CALL SITE (shallow-copied floor with
resolved room names; an `areaRoomKey` of unnamed+bound rooms folds into `_keyFloor` because
the registry lands async — configRev alone isn't enough; no-bound path passes the original
floor by IDENTITY). Sidebar: Floors "Home Assistant floor" dropdown; Rooms per-room "HA
area" dropdown (scoped to the bound HA floor's areas + the currently-bound off-floor area;
all areas when unbound), name placeholder shows `<Area> (from area)`, `⇄ Match all by name`
(case-insensitive, one undo step). **Area-filtered pickers**: `EntityPicker.show(domain,
onPick, areaFilter?)` — `PickerAreaFilter {areaId, areaName}`, per-open only; header chip
`Area: <name> ✕` (clearing leaves a re-apply button); wired from room-occupancy,
env-sensor and thermostat binds (the latter two via `_areaFilterForPoint` fuzzy room
resolve); unbound room → null = classic behavior. Test `area-binding-test.html`
(`AREABIND PASS 116/116`). The anchor is a world-mm point; `resolveRoomForPoint(rooms, loops, x, y)` (geometry.ts) maps it to whichever **live closed wall loop** (`closedWallLoops`) contains it, so room identity survives wall edits. `resolveRoomForPointFuzzy(rooms, loops, x, y, probeMm = 250)` is the boundary-tolerant variant: it tries the exact point, then probes a ring of offsets (order: +y, -y, +x, -x, then the four diagonals) and returns the first room hit — needed because doors, windows, and flush wall-mounted fixtures (switches, fireplaces) sit exactly ON a wall line, which `pointInPolygon` excludes, so an exact resolve would drop them into "No room". The sidebar `_groupByRoom` bucketing uses the **fuzzy** resolver for all item kinds; a boundary item touching two rooms goes to whichever probe lands first (deterministic, acceptable). Created via the sidebar "Rooms" section: **+ Add room** then `placingRoomId` arms a click-to-anchor on the 2D canvas — the room is created **unnamed** (no prompt); `roomLabel(rm)` (geometry.ts) supplies an italic/dimmer "Unnamed room" placeholder until the sidebar input names it, and an anchor outside every loop draws an amber "not enclosed by walls" marker at the anchor in 2D. Labels render **AT THE ROOM'S ANCHOR (2026-08-01, user-requested "labels don't center; make the placed marker hold the label position")** in 2D and as a `THREE.Sprite` in 3D (same world x/y; the 3D sprite is **BOTTOM-anchored** — `sprite.center.set(0.5, 0)`, the bubble-tail idiom — since 2026-08-06 (user-reported "labels cut into the floor"): the 360 mm billboard sits only ~50 mm above the slab, so a CENTER anchor hung its lower half below floor level and the opaque slab depth-clipped it at shallow camera angles; bottom-anchoring is exact at every angle — pinned by vertex-insert L4), both gated by the `labels` layer — and the label is DRAGGABLE in edit+Select (`roomAnchor` drag; hit via the `roomLabelHalfPx` px-extent export, the envChipHalfPx idiom, cleared outside the labels gate = hidden layer undraggable; runs after every fixture hit and BEFORE pool/ground/void body hits so a fixture under the label still wins). Dragging the label re-homes the room to whichever loop holds the anchor (per-room flooring + bindings follow — the room IS where its anchor is); outside all loops → the amber not-enclosed state live. The heat-map temp label deliberately stays at the loop CENTROID (room-wide datum; would collide with the name). The sidebar re-place latch (`placingRoomId`) is unchanged. Room names feed the activity + bubble systems — a name containing the substring **`kitchen`** (case-insensitive) gates the snack/coffee bubbles, and the seated-person's room scopes TV watching.

**Per-room flooring + no-floor-outside-rooms + outdoor binding (2026-08-01, user-directed)**: `Room.floorColor?`/`Room.floorTex?` (item-level; ladder room → `Floor.look3d` → `Store.scene3d` → defaults, `null` = inherit; pure `roomsByLoop`/`roomFloorLook` in geometry.ts) give each room's wall LOOP its own floor look — 3D: per-loop slab material via a `color|tex` cache seeded with the floor-wide `floorMat` (occupancy `occMat()` still WINS while occupied, room look returns on clear); 2D: `drawFloor` fills EACH loop with its room look (`drawFloorTexture` gained an optional px `region`, tiling anchored at world (0,0) so grain is continuous across rooms) and — the headline — **fills NOTHING outside the loops** (the canvas background shows; yardFill/ground areas paint as before via `drawGroundAreas`; boundary stroke, grid, bg-image clip and dim labels stay full-rect; no loops → classic full-rect fill; NAV UNTOUCHED — the yard stays walkable, NAVPARITY 70/70 pins it). 2D wall loops now come from ONE module-level single-slot cache `floorLoops()` (canvas-render; keyed `floorId | wallCount | FNV-1a wall-point hash` — NOT configRev, a wall vertex DRAG mutates walls without save(); 5 former per-frame `closedWallLoops` call sites share it — net perf win). **Bindable outdoors**: `Floor.outdoor?: OutdoorArea` (`{name?, haAreaId?}`, in `repairFloor`'s field list — storage.ts; the sidebar "Outdoors" pseudo-row pinned at the BOTTOM of the Rooms list auto-prunes when both fields clear, the look3d idiom) + `GroundArea.haAreaId?` (item-level, per-area "HA area" dropdown in Ground/Yard). The pure `resolveAreaBindingForPoint(floor, loops, x, y)` (geometry.ts) ladder: (1) fuzzy ROOM hit ends the ladder even when unbound; (2) else SMALLEST bound containing GroundArea (by |polygonArea|, hidden/unbound skipped; label name → area name → kind); (3) else `floor.outdoor` when outside every loop AND `outdoorConfigured` (non-blank name or bound area; label name → area name → "Outdoors"); (4) null. `_areaFilterForPoint` (sidebar) runs the full ladder so env/thermostat/occupancy pickers scope outdoors + ground areas too; `_groupByRoom`'s "— No room —" bucket takes the outdoor LABEL when configured (the `/none` collapse key is UNCHANGED — persisted keys never migrate); `_areaOptions` widened to any `{haAreaId}` holder. Tests: AREABIND 116/116, LAYERS2D 113/113 (§8 paint matrix incl. live wall-edit cache), TERRAIN 126/126 (§L per-loop 3D materials).

### Geo reference (GPS landmarks & lat/lon↔plan — Feature G, phase G1)
`Store.geo` (`GeoConfig`: `landmarks[]`, `northDeg?`, `boundaryM?` default 30, `accuracyGateM?` default 30) — **store-level (property-wide), NOT per-floor**; added to `Planner._loadFromHa`'s explicit field list (`geo: remote.geo ?? undefined`) or it resets on load. A `GeoLandmark` (`{id, name, x, y, lat?, lon?, accuracy?, sampleCount?, sampledAt?, hidden?}`) is a plan point (world mm) that gets a real-world lat/lon by calibration; absent lat/lon = placed but uncalibrated.

**Transform math** lives in `src/geo.ts` — **pure, deterministic, ZERO imports** (same shape as `trilateration.ts`; the test page transpiles it with `esbuild --format=esm` *no* `--bundle`). Conventions: `projectLatLon(lat,lon,lat0,lon0)` returns local **metres** (lon delta wrapped via `wrapLonDelta` into [−180, 180), and `planToLatLon` normalizes its output longitude — antimeridian-safe (2026-09-26 review batch)), x = east, **y = NORTH-positive** (an ENU tangent plane; the caller absorbs the plan↔north rotation into the fit — projection never pre-rotates). Plan world frame is +X right / +Y up in **mm**. `fitGeoTransform(pairs, northDeg?)` → `GeoTransform {originLat, originLon, thetaRad, tx, ty, rmsMm, residualsMm[], fittedScale, quality}` mapping **geo→plan** (project → ×1000 mm → rotate θ → translate). **Scale is FIXED at 1** (plan mm are physical); `fittedScale` (Horn RMS ratio √(Σ‖q′‖²/Σ‖p′‖²)) is a **diagnostic only** — far from 1 ⇒ a bad landmark. ≥2 calibrated → 2D Procrustes closed form (`θ = atan2(Σ(pₓ·q_y − p_y·qₓ), Σ(pₓ·qₓ + p_y·q_y))`, `t = q̄ − R·p̄`); 1 → translation + rotation from `northDeg` (**compass bearing, ° CW from true north, of plan +Y**; default 0 → plan +Y faces true north); 0 → quality `'none'`. `latLonToPlan`/`planToLatLon` apply/invert it; `medianLatLon(samples)` takes independent lat + lon medians (robust to outliers) plus count + median gps_accuracy. Test page `test-pages/geo-test.html` → **`GEO PASS 83/83`**.

Every calibrated landmark row (manual AND sampled) shows a dimmed monospace `lat, lon` (6 dp) readout line beside its status caption; the manual "Set coordinates" card inputs prefill from stored values (display-only — no mutation until a user change event).

**Calibration flow** (`Planner.startGeoCalibration`/`finishGeoCalibration`/`cancelGeoCalibration`, sidebar "GPS / Geo" section, **edit-only** — the whole sidebar renders only in edit mode). Pick a `device_tracker`, Start records `startedAt` and fires the Android companion-app `command_high_accuracy_mode` `force_on` + `high_accuracy_set_update_interval` 5 s via `notify.mobile_app_<slug>` (slug auto-derived from the tracker id, user-overridable); it ALSO pumps a documented `request_location_update` notify (message-only, works on iOS + Android) immediately and every **25 s** on `geoCalib.reqTimer` (`setInterval`, stored on the session, cleared in BOTH finish + cancel via `_clearGeoCalibTimer`, and again at the top of any new `startGeoCalibration`). All sends are **fire-and-forget, try/catch, never block the UI**. Live accounting on the session (bumped on the LIVE path in `_onStates` via `_geoCalibSample`, classified by `_geoSampleClass`): `seen` (every fix with lat/lon), `used` (passes), `exclAccuracy` (`gps_accuracy > gate`), `exclSource` (`source_type` present and ≠ `gps`), `lastSeenAt` (ISO of last fix) — buckets are exclusive so `seen = used + exclAccuracy + exclSource`. The card shows a pulsing dot + elapsed `m:ss` + "last fix Ns ago" + the running counts, driven by a 1 s `setInterval` on the sidebar (`_calibLiveTimer`, reconciled in `updated()` while the active card is visible, cleared on disconnect/collapse/finish) so a zero-sample window never looks frozen. Closing the panel is still fine because Finish pulls the whole window from recorder history (`HaApi.getHistory` → WS `history/history_during_period`, `significant_changes_only:false`, normalized from compressed rows `s/a/lu/lc` with attributes forward-filled), filters `source_type==='gps'` (missing tolerated) AND `gps_accuracy ≤ accuracyGateM`, and requires **≥5 usable samples** (else keeps old values); the finish summary (success OR failure) states "N used / M excluded (accuracy: k, source: j)" so a failure is explainable. `getHistory` is implemented in **both** `HassClient` and `HassPanelAdapter` (`normalizeHistory` shared from `ha-client.ts`).

**Geo layer**: `Layers2D.geo` (default on) gates `drawGeoLandmarks` in canvas-render. Placement reuses the room latch pattern (`Planner.placingLandmarkId`, `NEW_LANDMARK` sentinel): "+ Add landmark" arms a 2D canvas click; landmarks are **2D-only in G1** (📍 pin + name + ±accuracy caption; calibrated solid, uncalibrated dashed/dim) — no 3D pins yet (G2; the fold-in point is commented at `three-view._keyFloor`). The section shows per-landmark status, a fit readout (quality, RMS m, fittedScale with a warning when |fittedScale−1|>0.15, worst-outlier name), a `northDeg` input (only when exactly 1 calibrated), and boundary + accuracy-gate inputs.

### Activity system (Sims contextual behavior)
The state machine lives in `three-renderer.ts` (`updateTargets`) fed by an `ActivityContext` (`{ entityOn, roomNames, timeBucket }`) that `three-view._tickOnce` builds cheaply every frame — `entityOn` from bound furniture entity states, `timeBucket` from `resolveTimeBucket` (time-of-day.ts). `updateTargets(targets, ctx?)` runs **every frame** (never dirty-keyed); a missing ctx (stale-chunk pairing) falls back to empty maps + `'day'`.

- **Anchors & spots**: `updateFloor` collects `_activityAnchors` (from furniture whose def has `activity`) alongside `_sitSpots` (from `def.seat`), each tagged with `roomId` (live-loop resolve) + `hasEntity`. `_tvsByRoom` groups bound TVs by room for watch_tv.
- **Ambient idle-activity anchors** (renderer-synthesized, NOT authored on furniture defs — the kinds `warm_hands` / `gaze_window` live in a renderer-local `ExtActivityKind`, not `types.ts`): `updateFloor` also pushes into `_activityAnchors` a **`warm_hands`** anchor ~700 mm in front of each fireplace-`iconKind` LIGHT's opening (opening dir = `(sin lr, −cos lr)` scene, `lr = lightRotation·rad`; `facing = atan2(offsetDir.x, offsetDir.z)`, `standOff` 0, `lightId` stamped) and, for the **6 largest windows per floor**, a **`gaze_window`** anchor 600 mm inside the room (interior side = the window normal whose inset point falls in a closed wall loop, floor-center fallback; faces the glass). Both ride the standard PHASE4 standing-dwell machinery (`>1.2 s`, RAW pos). **Activity anchors are SINGLE-OCCUPANCY since 2026-08-06 (user-reported "avatars gather near windows like they are trying to escape" — root-caused on the user's real plan: anchors had NO occupancy rule (unlike `seatClaims`), the roamer wander centre was PINNED to the floor centre which sat ~540 mm from one window wall, and that window's `gaze_window` anchor was the only in-range candidate → 7 of 8 roamers piled on one anchor, 59 % of all rig-frames within 1.5 m of one window; NOT a windows-block-nav regression — the pre-fix nav measured the same 52 % crowd, it just leaked outdoors)**: `_anchorClaims` (the standing twin of `seatClaims`, rebuilt per frame from live rigs) + `AiState.anchorGoalId` reserves an anchor from goal-pick through capture — one rig per hearth/window/appliance face; ambient `gaze_window`/`warm_hands` anchors whose stand cell is nav-blocked are DROPPED at build. AI goal picks resolve reachability from the RIG's region (`ai.x/ai.y`, not the search anchor), reject cross-region snaps, and an A* failure RE-PICKS (`_aiNoGoal`) instead of straight-lining the carrot into a wall. The `warm_hands` anchor is built regardless of on/off; it's ACTIVE only per-frame when `ctx.fireplaceOn[lightId]` (from three-view's fireplace-light effective state) — checked in the dwell scan + engagement release, NOT baked at build, so it deactivates the instant the fire goes out. Poses: warm_hands = both arms forward toward the fire (shoulder ≈1.1, elbows ≈0.5, slight forward lean); gaze_window = still, one hand drifting up to the pane (shoulder ≈0.7–1.05), other arm relaxed.
- **Solo (standing) activities** (`PHASE4_ACTIVITIES`: shower/bathe/toilet/wash_hands/load_dishwasher/make_coffee/forage_fridge/exercise/warm_hands/gaze_window): a target dwelling ~1.2 s near an anchor eases an `act` 0→1 pose blend and turns to face the appliance. **Orientation gate (2026-07-30, user-reported "looking into the fridge from behind")**: pieces with a functional front (`hasFunctionalFront(def)` = `frontArrow !== false`; `frontVectorPlan`/`inFrontHalfspace` in geometry.ts) gate anchor CAPTURE on the rig's RAW position being in the FRONT halfspace (`ActivityAnchor.frontNx/frontNz` — the standing analogue of SitSpot front-only entry), the STAND point is out the functional front (the old `facing = −rot` computed local +Z = the BACK for every appliance — sign fixed to `pieceYaw + π`), `_advanceApplianceDoors`' proximity trigger requires front-halfspace, and `_aiPickGoal` aims `INTERACT_FRONT_STANDOFF` 700 mm in front of oriented interactive items (fire gate front-only; cooldowns arm regardless — no retry storm). Symmetric pieces (`frontArrow: false` — plants, tables' seat-driven paths, bins, stools…) stay radial; `tend_plant` approachable from any side by authored data. **`tend_plant` pose rebuilt (user-reported)**: static forward lean + one-arm tending oscillation (shoulder/elbow, ~3.9 s, idleOffset-desynced), NO rhythmic pelvis motion (the old ±0.05 rad root-pitch cycle rocked the hips ±40 mm — the entire old animation); `browse_bookshelf` inspected, already static, regression-pinned. Test `orient-interact-test.html` (`ORIENT PASS 23/23` — incl. pelvis-travel <6 mm vs hand-travel >40 mm world-geometry pose pins). `ENTITY_GATED_ACTIVITIES` (load_dishwasher, make_coffee) engage only while the bound entity is on; `warm_hands` gates on the fireplace light being lit (see above).
- **Seated (contextual) activities**: resolved from the `SitSpot.hostActivity` once `sit > 0.5` — `eat_at_table` / `work_at_desk` from the seat's own def; `watch_tv` only when a **bound, ON** TV sits in the seat's room; otherwise plain sitting. Sitting and standing-activities are mutually exclusive (anchor only acquired while `sit ≈ 0`).
- **Seated table arms (IK)**: for eat/work seats the arms rest ON the tabletop via a sagittal law-of-cosines solve (`tableArmIK`, hand target `hostTopY + 40`; `hostTopY` includes the host's grade offset since the (2026-09-26 review batch) — `furnGY` for a seat's own def, `_itemGroundY(host)` for a captured host unless house-mounted — so outdoor/terrace tables no longer put hands under the top). Two clamps keep the whole forearm above the slab, not just the hand: (1) the seat is lifted (`seatYeff`) so the seated **shoulder clears the tabletop by `SH_CLEAR` = 150 mm** — derived from the rig's own torso-sit height (`shoulderY − hipY`), generalizing the old fixed "bar/island barstool" cheat to every rig size; (2) an elbow-above-slab minimum shoulder angle (`shMin`) that **wins over the 1.4 rad sanity ceiling** (`Math.min(Math.max(1.4, shMin), sh)`). Both were needed — without the seat lift a short rig's (child) seated shoulder landed ≈16 mm above a normal table, forcing `shMin` past 1.4 and dropping the elbow through the slab (the forearm-ghosting bug). `tabletest.html` asserts elbow AND hand above `top − 10` across adult+child × eat/work/tall.
- **Shower / bathtub capture ignores the front-only gate when the raw position is INSIDE the footprint** (`ActivityAnchor.insideHw/insideHd`, 2026-12-29) — someone standing in the back half of a shower was never recognised.
- **Privacy blur**: shower/bathe/toilet ease a `privacy` 0→1 blend; above ~0.5 a lazily-built `blurSprite` is swapped in over the rig (the body meshes are hidden from the main camera). It shows a **live render-to-texture MOSAIC**: a shared 24×32 `WebGLRenderTarget` (`_privRT` + `_privCam` + a tiny lit `_privScene`, all ONE-per-renderer, disposed only in `destroy()` via `_disposePrivMosaic`) into which ONLY the rig body is rendered in isolation (reparented into `_privScene` for the capture, body shown / sprite+plumbob+blob+name hidden, then reparented back + visibility restored — all synchronous, render state saved/restored), displayed on the sprite with `NearestFilter` so it reads as chunky live pixels. Throttled to ~4 Hz per rig (`h.privMosaicT`) and the target is SHARED across privacy rigs (last-captured wins; rare). Falls back to the static pixel-silhouette `_blurTexture` (standing/seated hand-coded masks) when render-target creation fails (`_privMosaicOK` latches false). The RT texture is shared — `_disposeHumanoid` must NOT free it (guarded alongside the blur silhouette maps). The blur sprite and the costume sparkle sprite carry `userData.sharedMap` (2026-09-26 review batch), and `_disposeSpriteMaps` additionally identity-guards every renderer-lifetime map (priv RT, both blur silhouettes, `_sparkleTex`, `_beaconGlowTex`, `_blobTex`) — a freed shared map re-uploads black on next use.
- **Bed covers**: per-bed occupancy by footprint containment (raw positions) in `_beds`/`_bedDwell`/`_bedCovers`; at ≥2 settled occupants the rigs hide and a vertex-displaced blanket plane breathes (`_animateBedCover`).
- **Thought bubbles** (`_resolveBubbleKind` → per-frame `bubbleWant`, 2.5 s hysteresis before committing `bubbleKind` + rebuilding the sprite): suppressed during any engaged activity / privacy blur / under-covers; else the matching context tier picks from a **weighted POOL** (not one fixed glyph). Tiers, top priority first: **event** (Phase 2a — the NEW top tier: a real house-wide "moment" that hijacks the bubble for a bounded window; `BUBBLE_POOL_EVENT` keyed `dishwasher_done`🍽️✅✨ / `laundry_done`🧺✅👕 / `oven_done`🍞😋✅ / `appliance_done`✅🎉 / `rain_start`🌧️☔ / `severe_weather`⛈️⚡😰 / `severe_alert`🚨⚠️; fed by `ctx.eventTriggers`. Fixture-anchored appliance events keep a generous 6000 mm radius; house-wide weather events (`x/y == null`) skip the distance gate so EVERY rig on the floor reacts. Per-rig **adoption stagger** 0–`EVENT_STAGGER_S`=4 s keyed off `h.idleOffset` (deterministic, no `Math.random`) so figures don't all snap to the same glyph on the same frame; events **expire after `EVENT_TTL_S`=40 s** ("urgent, then gone"). The 2.5 s commit hysteresis still applies unchanged. Source: `Planner.householdEvents` — `_detectApplianceEvents` (a bound `Furniture.jobStateEntity` — Home Connect operation_state / a `running` binary_sensor / a `*_program_finished` event sensor — else a job-capable kind's own `entity_id` auto-watched — leaving a RUNNING state for a terminal after a ≥5 min run; `jobDoneValue` gates the terminal, default by domain (2026-09-26 review batch) — `'off'` for a `binary_sensor.*` job entity, else `'finished'`; an `event.*` job entity fires on any new event (or only when `event_type === jobDoneValue`); PAUSE keeps the run alive) + `_detectWeatherEvents` (`weatherNow.condition` dry→precip = `rain_start`; `conditionIntensity` crossing 0.6 = `severe_weather`; `weatherAlerts` empty→non-empty / worst-severity up = `severe_alert`), both LIVE-path like `_detectDoorbells`, pruned >45 s cap 8, runtime-only. A finished appliance also shows a **BLUE "done" badge** (2D front-right LED / 3D emissive dot — distinct from the green in-use LED) via `Planner.applianceJustFinished(fu)`, folded into three-view's appliance-state hash → `_keyFloor` (no new dirty key)), then **recent-trigger** (a fixture toggled in the last 45 s within 3500 mm of the rig's RAW world pos: `BUBBLE_POOL_TRIGGER` keyed `light_on`💡💡✨😲 / `light_off`🌙 / `fireplace`🔥🔥😎🕯️ / `tv`📺🍿 / `doorbell`🔔🚪👀 / `action_button`✨💡🎬👍; fed by `ctx.recentTriggers`), then kitchen-night (`BUBBLE_POOL_KITCHEN_NIGHT` 🍪🍕🧀🍫🍿🍦, night+kitchen+standing idle), kitchen-morning (`BUBBLE_POOL_KITCHEN_MORNING` ☕🥞🍳🧇🥐🍊, morning+kitchen+standing idle), seated-evening (`BUBBLE_POOL_SEATED_EVE` 📖📱🎵📺🍪💤💭🎧📻🍷🎮, evening/night+seated, TV off — so a seated avatar is no longer *always* reading), bed (`BUBBLE_POOL_BED` 📱💤💭⭐🛌🧸🌜, sole occupant idling in a bed). `_pickCtxBubble` rolls the glyph ONCE when a tier engages and holds it (`ctxBubbleTier`/`ctxBubbleGlyph`) while the tier holds, so the pick stays stable for the 2.5 s commit and doesn't reroll every frame; a tier change re-rolls, anything else clears. Below the tiers sits the **generalized idle roll** (`_rollIdleBubble`, replaces the old plain personality pick; keeps the 25–60 s chatter timer + 7.5 s hold, allowed while walking): one glyph from a composite pool = per-kind personality (`AVATAR_BUBBLES`, listed TWICE for prominence) + `BUBBLE_POOL_GENERAL` (22 everyday glyphs) + `weatherBubblePool(ctx.weather)` (current condition + 🥵≥30°/🥶≤0° + forecast anticipation ☔/⛄ when tomorrow turns wet/snowy) when weather is present + a social pool (`BUBBLE_POOL_SOCIAL` / `_SOCIAL_PET`) when another live rig (visible, scale>0.5) is within 3000 mm and in this rig's front hemisphere (±~75° of `h.facing`, body-forward = scene −Z). The O(n²) neighbor scan runs ONLY at chatter-roll time (~30 s apart), never per frame. New glyphs ride the same canvas-sprite pipeline (Noto/Segoe emoji font stack) and their per-rig CanvasTextures are freed in `_disposeHumanoid`. `ActivityContext` carries three OPTIONAL additive fields for these tiers — `weather` ({condition, tempC, forecastCondition}), `recentTriggers` ({kind, x/y WORLD mm, ageS}), and `eventTriggers` ({kind, x/y WORLD mm **or null**, ageS}) — all built cheaply each tick in three-view `_tickOnce` (weather from `p.weatherNow`; triggers from a persistent `_trigPrevOn` prev-on map + `_recentTrigs` rolling list scanning current-floor lights/switches/TVs on on/off flips, pruned to 45 s / 8 entries, cleared on floor switch; events mapped from `p.householdEvents` — furniture-anchored ones resolved to the current floor's fixture x/y, weather ones passed with x/y null, pruned >45 s); all optional so a stale renderer chunk still animates. The bubble's local Y is **anchored per-rig off `h.plumbob.position.y`** (`+ BUBBLE_ABOVE_PLUMBOB` = 460 mm; the plumbob already sits head-top + margin), NOT a fixed constant — so it tracks child / teddy / supermodel proportions and drops with the root when seated instead of floating detached over short rigs (adult resolves to ≈ 2462, the old constant). The B3 name label rides the same anchor (`+ NAME_ABOVE_PLUMBOB` = 318). The lying pose still repins the bubble in world space via `worldToLocal`.
- **Anti-feedback rule**: every trigger (dwell, sit, bed occupancy, activity radius) reads the **RAW** target position / speed, never the eased visual pose, so the blend can't feed itself. Poses use the sit-blend idiom (`joint = walkValue·(1−blend) + POSE·blend`).
- **Dispose rules**: `_disposeHumanoid` frees the rig's `blurSprite` + `bubble` sprite maps (sprite `CanvasTexture`s are NOT freed by `_clearGroup`); keep that pairing. Shared style textures (gradient/blob/outline) are never per-rig disposed.

### Per-sensor target color
`Sensor.color` (hex, optional) tints all targets seen by that sensor in both 2D and 3D. Default falls through to `SENSOR_PALETTE[idx % palette.length]` (where `idx` is the sensor's index in `floor.sensors`). In 2D, T2 / T3 within a sensor are `lighten()`-shaded variants of the base so they stay distinguishable while sharing the sensor hue. Detail tooltip frames (when `showDetails` is on) use `hexToRgba(tintColor, …)` for stroke at 0.53 / 0.80 alpha.

### Avatar packs & settings drawer (see `docs/DESIGN-avatars.md`)
Avatars are organized into **packs** that load/unload and activate/deactivate at
runtime (Settings ▸ Avatars). Reference research for every pack lives in
`docs/avatars/**` (59 regeneration-ready group/franchise docs). **Authoring a
new pack** (schema, categorization taxonomy + placement tiebreaks, member
template, conventions, checklist): `docs/avatars/AUTHORING.md` — the canonical
reference; keep it updated when the schema grows.

- **`src/avatars.ts`** (pure, three.js-FREE, shared chunk — imported by BOTH the
  app graph and the lazy renderer chunk; never import three.js or renderer code
  into it): `AvatarDef`/`AvatarPackDef`/`AvatarPrimitive` types, the registry
  singleton, and `resolveDef`/`resolveAvatar`/`avatarFromPool`. `AvatarKind` is
  now a plain `string` (`AvatarId`); legacy kinds keep their bare ids, pack
  members are namespaced `'<packId>/<member>'`. `resolveDef(unknown)` → core
  `adult` (never throws) — that IS the stale-chunk / unloaded-pack fallback.
- **Core pack** = `adult` ONLY (`locked: true`, always loaded+active — the
  irremovable default). The other 23 legacy kinds live in the 9 `base-*` packs
  (builtin, default loaded+active → out-of-the-box parity with the pre-split
  app: same 24 avatars, same 22-humanoid random pool). **Franchise packs**
  (`franchise: true`, 52 packs incl. fallout-tv/sesame-street/wall-e) default UNLOADED — opt-in novelty.
- **Random/stranger fallback pool** = active humanoid non-pet members of
  builtin NON-franchise packs (franchise members never surprise an
  unidentified person); degrades to `['adult']`. Sensor/motion `avatarKinds`
  pools may hold ANY id; resolution filters to loaded+active (+ `members`
  subset), so deactivating a pack silently drops its members from every pool.
- **Persistence**: `Store.avatarPacks?: Record<packId, {loaded?, active?, members?}>`
  (in `_loadFromHa`'s explicit list). Pack BODIES are not in the store:
  builtins ship as lazy chunks (`src/avatar-packs/manifest.ts` is the eager
  index; bodies are dynamic-import-only — never static-import one into the
  startup graph), user-imported packs live in IndexedDB
  (`avatar-store.ts`, db `diorama-avatars`) as raw JSON. Planner hydrates on
  connect (`_hydrateAvatarPacks`) + `setPackLoaded/Active/Members` helpers;
  import validates via `validatePackJson` (never throws).
- **Declarative accessories** (`AvatarPrimitive[]` on a def): box/sphere/
  cylinder/cone at anchors `crown|head|face|chest|back|hip|root|handL|handR|
  shoulderL|shoulderR|neck|tailbone` (+ quad `qhead|qneck|qback|qrump`), sizes
  mm at sk=1 (cone accepts 2-tuple `[r,h]`), colors hex/`'tint'`/`'skin'`/
  `'body'`/`'dark'`/`'accent'`, optional `sphereArc`, `'torus'` shape
  (`size:[radius, tube, arc?]`), per-prim `opacity` (transparent → auto
  outline-skip) + `segments` (cone/cylinder radial count — the professional's
  flat shirt-V is a 3-segment cone). Built via `_mat()`, parented to the rig
  root (outline/fade/privacy pick them up automatically).
  **The imperative legacy path is GONE (2026-07-20 migration)**: ALL ~625
  members incl. the original 24 base kinds are fully declarative —
  `_addAvatarAccessories` + `legacyAccessories` + every kind-string rig branch
  were deleted. The former special cases are now def fields: `gown?: boolean`
  (wise_oracle), `earSkip: boolean | 'left' | 'right'` ('right' = skip the +x
  ear; cyborg keeps its −x organic ear), and `limbColors` entries widened to
  `number | {color, metalness?, roughness?, emissiveIntensity?}` (object form
  = prosthetic — recolors the whole arm INCLUDING the hand; number form =
  flat recolor, hand stays skin; note `_mat()` is MeshToonMaterial and DROPS
  metalness/roughness — steel is observable only via color+emissive).
  Hand-anchored declarative accessories register in `handAccessories` and
  hide/restore during prop sessions — the old "legacy imperative hand props"
  prop-swap gap is CLOSED. Parity is locked by
  `test-pages/legacy-migration-test.html` + the IMMUTABLE fixture
  `test-pages/fixtures/legacy-accessory-parity.json` (world-geometry
  signatures captured from the pre-migration build; `LEGACYMIG PASS 187/187`
  at ≤0.05 mm; regen procedure in the page header — only regenerate if a
  deliberate visual change to those members is intended). Migration inventory:
  `docs/research/legacy-accessory-migration.md`. Humanoid rig note: there is
  NO independent head group (head accessories parent to root at fixed offsets
  — a hat never head-tracks); the QUAD `qhead` anchor DOES ride the nodding
  head group.
  **ANCHOR ASYMMETRY (2026-07-20 fix — the "invisible accessory" trap)**:
  `chest` resolves to the torso FRONT face (`z = −TORSO_D/2` = −70 at sk 1) so
  a chest tie needs only −6…−16 more, but `neck` resolves to the torso CENTRE
  in z (`z = 0`, y = torso top) so neck-ENCIRCLING pieces can be authored
  symmetrically. Authoring a FRONT accessory on `neck` with a chest-sized
  offset builds it INSIDE the 140·sk-deep torso → never renders. 45 prims
  across 34 members in 17 packs were invisible this way; fixed by one uniform
  rule — a front accessory on `neck` carries the missing half-depth itself
  (`pos.z −= 70`). Sibling rule for neck-encircling RINGS: size them, don't
  move them — half-extent along z ≥ `TORSO_D/2 + 8` (= 78 authored mm) so the
  band overhangs front AND back (8 rings were authored smaller than the torso
  and showed only their top edge; a ring exactly tangent at r=70 also hatches
  — the coincident-face gotcha). Both rules are documented in
  `docs/avatars/AUTHORING.md` and at the `neck` case in `anchorOf`. Legacy
  `professional`/`magician` had a related bug: a 3-segment `ConeGeometry`
  V-neck needs `rotation.y = π/3` (vertices every 120°), NOT π/4, to put a
  flat face on body-front, and the tie must clear the cone's inradius
  (`TORSO_W·0.17`) or it renders buried behind the shirt. Test
  `necktie-test.html` (`NECKTIE PASS 155/155`, world-vertex measurements +
  a negative control).
- **Rig extensions** (batch C1): `headShape 'cylinder'|'oval'`; `eyes 'none'`
  + `noFace`; `opacity` (transparent materials — outline shells auto-skip);
  `hover` (mm — legs omitted, root floated, constant bob; every leg-joint
  access in updateTargets is null-guarded); `limbColors {armL,armR,legL,legR}`;
  `posture.pitch` (static root-pitch bias, both rigs); parameterized
  quadruped (`bodyLen/W/H, legLen, headR, headScale, neckLen, ears
  pointy|floppy|round|long|none, tail up|down|curl|tuft|none, snout, coat,
  belly, earColor, snoutColor, pawColor, tailTipColor`) — cat/dog are now
  data with today's exact proportions; quads read `def.personality` (walk
  multipliers) but still never bubble.
- **Animated appendages & gait (Phase 4b)**: `AvatarPrimitive.animate {kind:
  'sway'|'flap'|'orbit'|'spin', speed?, amp?, phase?}` registers a prim for
  per-frame motion — `_addDeclarativeAccessories` captures its base transform
  ONCE into `Humanoid.animPrims` (`{mesh,kind,speed,amp,sk,t,baseRot*,basePos*}`;
  `t` is an ACCUMULATED phase, init = the prim's `phase`), and `_advanceAnimPrims`
  (called every frame in updateTargets for BOTH rigs, `t += dt·speed`) oscillates
  it — **zero per-frame alloc, no new resources** (prims are rig-root children →
  outline/fade/dispose pick them up). `sway` = rotation.x sin (amp rad); `flap` =
  rotation.z |sin|, mirrored wings author +amp/−amp, speed DOUBLES while
  `walking`; `orbit` = position circles the base in x/z, radius amp·sk mm; `spin`
  = continuous rotation.y. Defaults speed 2, amp sway 0.3/flap 0.6/orbit 60,
  phase 0. `HumanoidFields.gait 'walk'|'hop'|'knuckle'` (stored on `Humanoid.gait`;
  absent = `'walk'`, a HARD gate leaving the classic walk-pose formulas
  byte-identical): the gait block reshapes the `w*` walk-pose values ONLY while
  walking (`hop` = phase-locked legs + `hopBob` 2.1× the shared bob term + tucked
  arms; `knuckle` = short leg swing + arm swing >leg + `wLeanX −= 0.5·ampNorm`
  torso pitch); sit/activity/lie blends + idle fidgets compose on top unchanged.
  `QuadrupedFields.earAnimate 'flick'|'swivel'|'none'` (→ `Humanoid.earAnim`) in
  `_applyQuadPose`: `swivel` = slow independent per-ear yaw wander. Test page
  `avatar-anim-test` (`AVATARANIM PASS 32/32`).
- **Torso decals & two-handed props (rig-gap batch)**: **STYLE RULE — prints /
  text / glyphs ship as crisp canvas-painted DECAL PLANES, NEVER a texture map
  on the flat-toon BODY mesh** (the no-body-texture house style is deliberate;
  decal planes are their own family like the blob / pulse / front-arrow decals).
  `HumanoidFields.decals?: AvatarDecal[]` (cap **2**; `{kind:'text'|'glyph'|
  'print', text?, glyph?, print?:'dots'|'stripes'|'check'|'heart-scatter', color?:
  hex|'tint'|'dark', bg?, scale?, anchor?:'chest'|'back'}`): `_addDecals` builds a
  thin `PlaneGeometry` quad ~8 mm proud of the torso chest (−Z, `rotation.y=π`) /
  back (+Z) face, with a per-rig `CanvasTexture` painted ONCE (`_decalTexture` →
  jersey-uppercase text / one big emoji glyph / deterministic tiled `print` via
  `_paintPrint`, no `Math.random`). Material = flat **`MeshBasicMaterial`** (a
  documented `_mat()`-toon exemption — the 4-step toon gradient muddies fine art);
  `userData.outlineSkip` + `userData.decal` (the latter flags the per-rig map for
  disposal). `_disposeHumanoid`'s MESH branch now frees `material.map` when
  `userData.decal` (guarded so the shared `_blobTex` on the blob shadow is never
  touched). `AvatarPrimitive.twoHanded?: true` (valid only on a `handL`/`handR`
  prim): registered into `Humanoid.twoHandProps` (`{mesh, otherHand}`);
  `_advanceTwoHandProps` (every frame in updateTargets, after `_advanceAnimPrims`;
  reused module-scope `_thp*` scratch vectors/quaternions — zero alloc) re-aims
  the prop's local **+Y** from the anchor hand toward the other hand so a staff /
  broom stays two-hand-gripped through walk/sit/activity poses. Position stays at
  the anchor hand — author ONE centered cylinder (origin = grip). Plain one-handed
  hand props (no flag) stay rigidly parented in the single hand group. Test page
  `avatar-build-test` covers decal builds + canvas readback + chest/back proud
  offset + cap 2 + per-rig map disposal + two-handed aim + one-handed sit-attach.
- **Costume swaps (look variants)**: a rig keeps ONE identity (kind + color)
  but can wear an alternate **look** — an OVERLAY spread over the base def at
  build time, never a sibling member. `resolveLook(def, look)` (avatars.ts,
  pure): member-authored `AvatarDef.variants` (matching `id`) WINS, else the
  universal look applies only when `universalLookEligible` (the trousers
  predicate: tint skin + no explicit legColor + not pet/quad + no `hover` —
  costume-identity kinds like robot never take universals). Overlay keys are
  whitelisted (`skin`/`legColor`/`limbColors` numeric hex; `decals`/`prims`
  REPLACE, `addPrims` APPEND). Three auto-triggered `LookKey`s (v1, no manual
  selection): `sleep` (lie > 0.5 + evening/night/late_night — day naps keep
  day clothes; pajama legColor + dot-print decal + nightcap), `exercise`
  (engaged `exercise` activity; headband + charcoal shorts), `cooking`
  (engaged load_dishwasher/make_coffee/forage_fridge; stripe-print apron
  decal). Renderer: `Humanoid.look/lookWant/lookHoldT`, `_resolveLookWant` +
  `_advanceLook` (2 s commit / 3 s clear hysteresis), swap rides the EXISTING
  kind-rebuild path with `_carryLookState` preserving sit/lie/act/nav/claims
  (runs on every rebuild — fused kind swaps also keep pose now) and the
  `forcedKind` pool carry-over; a committed swap fires a sparkle one-shot
  (shared `_sparkleTex` disposed only in `destroy()`; per-swap rig-parented
  sprite self-disposes ~0.6 s). Gates: `Store.avatarCostumes` (absent = ON,
  in `_loadFromHa`'s list; Settings ▸ Display "Avatars change outfits") +
  `DioramaPerson.allowCostumes` (item-level; People editor) → three-view
  builds `ActivityContext.costumes` + stamps `TargetWorld.noCostumes` on
  identified targets (fused/BLE/cam) — all optional/stale-chunk-safe. Quads/
  pets never swap. Test page `costume-test.html` (`COSTUME PASS 47/47`).
- **Settings drawer** (`<diorama-settings-drawer>`, ~560 px, tabbed:
  Connection | Display | Weather | Avatars | Integrations | Floor Plan (slug `data`); non-edit
  modes see Connection only). Display/Weather/Data tabs hold the sections
  moved off the sidebar; Avatars is the pack manager (path-grouped tree,
  Loaded/Active toggles, per-member subsets with color swatches, Import/
  Export/Remove JSON packs; core row locked). `show(tab?)`; the weather chip's
  `open-weather` opens the Weather tab. The Connection tab's About block ends
  with a scrollable **"Recent releases"** list (2026-08-07, user-requested) fed
  by `src/changelog.ts` (pure data, ZERO imports — `ChangelogEntry[]` newest
  first + `CHANGELOG_DISPLAY_COUNT` 10; BUNDLED, never fetched, so it works
  offline/kiosk/demo). **Every release PREPENDS an entry there** — a release
  runbook step (docs/STATUS.md); keep all history in the file, the UI slices
  the first 10; the first entry's version should match package.json at release.
  **Containing block (2026-10-23, user-reported "can't close settings on the
  phone app")**: the drawer is `position:absolute`, and nothing above it in
  Diorama was positioned — in panel mode it anchored to HA's host, whose
  PADDING box (the safe-area inset) starts at the screen top, so the ✕ sat
  under the status bar. diorama-app's ROOT div is now `position:relative`
  (load-bearing — commented), the panel lives in a `.settings-ov` backdrop
  (z 40; a backdrop CLICK closes, pointerdown doesn't), Escape closes (a
  window listener reconciled in `updated()`; the keybind-capture button
  stopPropagation()s, so its Escape only cancels the capture), and the ✕ is a
  44×44 `aria-label` target. No `env(safe-area-inset-top)` padding on the
  header — panel.ts already reserves the inset (it would double-pad). Test
  `settings-drawer-test.html` (`SETTINGSDRAWER PASS 34/34`, mounts the REAL
  app at a phone width inside a padded positioned "host" + a negative control).
- Test pages: `avatar-pack-test` (registry/config math), `avatar-build-test`
  (declarative builds + rig extensions), `avatar-store-test` (IDB + validator),
  `avatar-content-test` (builds EVERY member of every builtin pack).

### People registry & BLE identity ("World Outside" arc — see `docs/DESIGN-world.md`)
- **People** (`Store.people: DioramaPerson[]`): the shared identity concept. Each person has `id`, `name`, optional `color`, `avatarKind` (single pick — any avatar id from a loaded+active pack), `isPet`, and three HA bindings (`haPersonId` person entity, `bermudaDeviceId` HA device id of the tracked BLE device, `gpsTrackerId` device_tracker). BLE trilateration and GPS both resolve to a person; rendering resolves a person to an avatar (fusion / rendering land in B2+). Sidebar "People" section is the CRUD (`Planner.addPerson/updatePerson/deletePerson`, `activePersonId` for list expansion). `Store.bleShowUnknown` (absent = true) gates showing configured-but-unmapped BLE devices — persisted now, consumed in B2.
- **BLE proxies** (`Floor.bleProxies: BleProxy[]`, `{id, name, x, y, height?, haDeviceId?, locked?, hidden?}`): a near-clone of the motion-sensor fixture flow (place with the **BLE** tool → 2D antenna puck in `drawBleProxies` + `hitBleProxy` + `ble` drag kind → 3D mast+bead in `updateBleProxies` under the `_keyBle` dirty key). Visibility **rides the `sensors` layer** in both views (`_bleGroup.visible = v.sensors`). Binding picks the physical proxy **device** (entity-picker device mode) — the scanner-MAC ↔ fixture match runs through that device's registry `connections`.
- **Bermuda enable/disable** (`Store.bermudaEnabled?`, absent/true = enabled): the Settings drawer "Integrations" block (edit mode only) toggles it. When `=== false` the whole Bermuda BLE path is inert — `scanBermuda()` early-returns, the one-time auto-scan is skipped, the `state_changed` hook skips BLE sample recording + `_solveBle`, and `blePeople` returns `[]` (which empties `bleUnfused` + no-ops fusion downstream, hiding all BLE targets/2D dots). Sidebar-side: the People "Bermuda BLE" subsection + "Show unknown BLE devices" toggle + per-person Bermuda-device binding row are hidden; the BLE Proxies section still renders (user-placed fixtures) but shows a dim "(Bermuda integration disabled in Settings)" hint.
- **Bermuda discovery** (`Planner.scanBermuda()`, runtime-only, `Planner.bermuda`): scans the entity registry for `platform === 'bermuda'`, groups per-tracked-device, parses per-scanner distance unique_ids `{device_mac}_{scanner_mac}_range[_raw]` (colon-MAC token regex), records each smoothed-range entity's `disabled_by`, and matches scanner MACs to placed proxies via device `connections` (normalized through `normMac`). The sidebar's Bermuda subsection lists devices + disabled-entity counts; `enableBermudaDevice(dev)` flips `disabled_by: null` via `config/entity_registry/update` (consent button; HA needs ~30 s / an integration reload to start reporting). The solver + BLE targets are B2.
- **Entity-picker device mode**: `EntityPicker.showDevices(devices, onPick, title)` renders a flat device list (returns a device id). The `open-entity-picker` event carries a `devices` array for this mode; a bare `domain` stays the classic entity mode. Used for the BLE-proxy device bind and the person→Bermuda-device bind.
- **HaApi additions** (both `HassClient` + `HassPanelAdapter`): `getDevices` now returns `connections`; `getEntityRegistry` now returns `platform`/`unique_id`/`disabled_by`/`original_name`/`name` (all additive); new `updateEntityRegistry(entityId, changes)` → `config/entity_registry/update`.

### Identity fusion (Feature B, phase B3 — mmWave precision + BLE identity)
- **Matcher core** (`src/fusion.ts`, pure + deterministic — no `Date`/`Math.random`, the caller passes candidate distances + a `dtMs`; test-driven in `test-pages/fusion-test.html`). `stepFusion(state, {cands, presentPersons, stalePersons, presentTargets}, dtMs, cfg)` mutates + returns the persistent `FusionState` (`pending` per candidate pair + committed `fused` targetKey→person). A radar target adopts a BLE person's identity when the (person,target) pair is the **unique** in-gate candidate — the person's nearest target AND the target's nearest person, with **no** second candidate for either side within `gate×AMBIG_FACTOR` — held **continuously** for `FUSE_HOLD_MS`. Every threshold carries hysteresis so it can never oscillate: `BASE_GATE_MM 1500` (widened per pair to `max(1500, confidenceMm)`), `FUSE_HOLD_MS 4000`, `AMBIG_FACTOR 1.25` (ambiguity blocks NEW fusion but does NOT touch an existing fusion's timers), `RELEASE_FACTOR 2.0` + `RELEASE_HOLD_MS 6000` (a fused pair releases only after separating past `gate×2` for 6 s), plus **instant** release on radar-target-gone / BLE-person-stale / person-gone. All constants are documented at the top of `fusion.ts`.
- **Planner integration** (`_fuseIdentities`, runtime-only): runs on each BLE solve **and** a ~2 s timer (`FUSION_TICK_MS`; both no-op when no BLE people exist). It gathers candidates from **LERPED** radar positions (`lerpBy[s.id]` → `localToWorld`, key `<sensorId>_<i>` — the same source the renderer/2D see) × `blePeople` on the **same floor**, keying persons by `BlePerson.key` (so unknown devices with no `personId` still take part), then decorates the committed pairs into `Planner.fusions: Record<targetKey, Fusion>` (`{personId?, name, color, avatarKind?, isPet?, since}`) + `Planner.fusedPersonIds: Set<BlePerson.key>`. `since` is stamped once per pair. Repaints (`emitConfig`) only when the fused set changes, so the 2 s timer doesn't churn. `Planner.bleUnfused` = `blePeople` minus fused ones — **renderers draw BLE ghost rigs only for these** (a fused person's ghost hides; the radar target now carries their identity, so nobody renders twice). Fusion state is **never persisted**.
- **3D rendering**: three-view stamps `TargetWorld.person` (from `fusions[key]`) on radar targets and builds BLE targets from `p.bleUnfused` instead of `p.blePeople`. In `updateTargets` a fused target's `wantKind`/`wantColor` come from the person (their avatar, else a pet default → quadruped, else keep the sensor pool pick; color = `hexToInt(person.color)`) — the existing rebuild-on-kind/color-change path swaps the rig cleanly, **including humanoid⇄quadruped** for a pet fused onto a radar target.
- **Name labels** (`Layers2D.nameLabels`, default on — sidebar layer def + presets like geo/weatherFx): a camera-facing sprite at `NAME_LOCAL_Y` (above the plumbob) showing the person name + a colored underline, shown ONLY when **confident** — a fused radar target OR an identified (`personId != null`) BLE rig; NOT unknown devices. `_syncNameLabel(h, t)` runs every frame for ALL rigs (pets included — outside the non-quad bubble block); it (re)paints the canvas **only when the name/color changes** (cached in `h.nameText`/`h.nameColor`), gates `sprite.visible` on `_showNameLabels` (`setLayerVisibility(v.nameLabels)`) + rig visibility + `lie < 0.5`, and follows the **bubble sprite lifecycle exactly**: the sprite is a child of `h.group` so it **fades with the rig** via `_fadeRig` and its per-rig `CanvasTexture` is freed by `_disposeHumanoid`'s sprite traverse (never a shared map — the blur/gradient/blob textures are exempt).
- **2D rendering**: fused radar dots (`drawTargets`) adopt the person color, draw the shared initials chip (`drawInitialsChip`) instead of the `T#` label, and — when `nameLabels` is on — a dim person-colored name line under the chip. `drawBlePeople` iterates `p.bleUnfused` and adds a name label for identified people only. Both share `nameInitials`/`drawInitialsChip`/`drawNameLabel` helpers.

### Weather core (Feature W — see `docs/DESIGN-world.md`)
- **Config** (`Store.weather: WeatherConfig`, optional/opt-in): `source` (`'entity' | 'sensors' | 'openmeteo' | 'demo'`), `entityId` (weather.*), `sensors` (`{precip, windSpeed, temp, lightning}` entity ids), `zip`/`lat`/`lon`/`placeLabel` (Open-Meteo location; zip geocoded once → lat/lon cached), `chip` (default true), `effects3d` + `affectLighting` (default true — **persisted now, consumed in W2**), `demo?: DemoWeatherConfig` (see the demo-source bullet). In `_loadFromHa`'s explicit field list; no per-floor fields.
- **Normalization** (`src/weather.ts`, pure + two isolated fetch helpers — the codebase's FIRST third-party network call): every source maps to a runtime `WeatherNow {condition, tempC, windKmh, windBearing, isDay, stale, label?, forecastCondition?}` where `condition` is HA's 15-state vocabulary (`HaCondition`). `forecastCondition` is tomorrow's condition (Open-Meteo `daily=weather_code&forecast_days=2` → `weather_code[1]` through `wmoToCondition(code,true)` day-framed; entity source reads the legacy `attributes.forecast[0].condition` best-effort, accepted only if a known `HaCondition`; sensors source leaves it undefined) — feeds forecast-anticipation thought bubbles. `resolveWeatherEntity` reads a weather.* entity (unit-normalizes temp/wind from its own attrs); `deriveFromSensors` runs the station heuristic (precip>0.1→rainy, >7.6→pouring, cold precip→snowy, wind>38 km/h→windy, lightning→storm, else clear); `wmoToCondition(code,isDay)` is HA core's exact WMO→HA table; `fetchOpenMeteo`/`geocodeZip` hit Open-Meteo (keyless, CORS *) and **return null on any failure**. `toCelsius`/`toKmh`/`toMmPerH` are the unit normalizers (`toMmPerH` (2026-09-26 review batch): per-DAY rates ÷ 24, per-MINUTE × 60, imperial only when the unit STARTS with `in` — `mm/min` used to match). The Open-Meteo forecast request adds `timeformat=unixtime` (epoch seconds → `openMeteoTimeIso`): with `timezone=auto` the hourly strings were the LOCATION's offset-less wall clock, parsed in the BROWSER's zone, so `rainSoon`'s 3 h window was shifted. sunny↔clear-night is always re-gated through `isDay` (exported from `time-of-day.ts` — do NOT duplicate the sun read).
- **Planner integration**: `Planner.weatherNow` (runtime). Entity/sensors sources recompute in `_onStates` on a bound-entity change or full refresh (those ids are added to `_isSlowEntity` so the chip + sidebar re-render). Open-Meteo polls on connect + every 15 min (`setInterval`, cleared on reconfigure); zip geocoded once then cached via `save()` (no-op outside edit) with a `zone.home` fallback. Offline tolerance: `weatherNow` holds its last value and is marked `stale` after 45 min. All network work stays inside `weather.ts` try/catch — a fetch failure never reaches the RAF/tick paths. `setWeather(mut)` (sidebar edits) + `refreshWeatherLocation()` (zip Search) are the entry points; `_reconfigureWeather()` restarts/stops the poll on a source switch.
- **Demo source (2026-08-05, user-requested — hand-authored weather)**: `source: 'demo'` + `WeatherConfig.demo?: DemoWeatherConfig` (all-optional: `condition`, `tempC`/`apparentC`/`humidity`, `windKmh`/`windBearing`/`windGustKmh`, `cloudCoverage`/`visibilityKm`/`uvIndex`, `rainSoon`, `forecastCondition` (anticipation bubbles), `moonPhase` (8 HA states; absent = follow `moonEntity`), `sunElevationDeg`/`sunAzimuthDeg` (absent = real sun), `alertSeverity`; rides the whole-object `weather` passthrough). Pure synthesis in weather.ts: `demoWeatherNow` (defaults sunny/22 °C/8 km/h, clamps, `isDay` from demo sun elevation when set else condition, sunny↔clear-night re-gated; `stale:false`, `label:'Demo'`), `demoSunAltAz(weather)` (**THE single sun-override helper** — non-null only under demo + both fields finite), `demoMoonPhase`, `demoWeatherAlerts` (one synthetic alert → the beacon/chip badge; the alert-entity path is bypassed under demo). Planner: `_recomputeLocalWeather` demo branch — no poll, no network, offline-safe, never stale; forecast ARRAYS stay null (chip strips hide — honest). **Sun-override consumers (all follow the demo sun — enumerated so nobody adds an eighth silently)**: three-view `_weatherFxState` sun stamp (scene sun light, sky sun disc, star gate, `_keyWeather` buckets; azimuth is a compass bearing through the existing `compassToPlanDeg` — no second convention), three-view `_keySolar` → `resolveSunPlan(..., override)` (solar.ts stays zero-import; `SunSource` gained `'demo'`), 2D `drawSolarPanels`, the sidebar solar readout, `_effectivePreset` → `resolveScenePreset(..., sunElevOverrideDeg)` (clock-mode lighting genuinely flips night at a demo −10°), the three-view moon-phase resolve, and `resolveTimeBucket`'s ActivityContext read (avatar kitchen morning/night tiers follow the demo night). `resolveScenePreset`/`resolveTimeBucket` gained optional trailing overrides (absent = byte-identical). Settings ▸ Weather: "Demo (hand-authored)" radio swaps in the authoring block (imperial-aware temps; wind stays km/h; entity/station/Open-Meteo + alert-entity rows hide). Tests: weather-test demo matrix + a real-Planner/fake-HaApi section with a `window.fetch` counter pinning ZERO network calls; solar-test §9 (demo sun reaches the array, incl. a 2D painted-depth end-to-end pin).
- **Chip** (`<diorama-weather-chip>`, light DOM via `define.ts`): mounted ONCE in `app.ts`'s shared canvas container so it overlays both 2D and 3D without a duplicate interval. Glyph + temp (respects `store.imperial` for °F) + place/entity label; dims when stale; hidden when `weather.chip === false` or no source resolved. Non-interactive except an edit-mode click → `open-weather` event → the Settings drawer's Weather tab. **DC-C position/content/forecast** (all on `WeatherConfig`, additive, whole-object through `_loadFromHa`): `chipAnchor` (`'tl'|'tm'|'tr'|'bl'|'bm'|'br'`, default `'br'` = the legacy bottom-right; TOP anchors clear the 3D view-controls bar — at `top:8px`, ~30 px tall — via a `barOffsetPx` default 44), `chipCustom {x,y}` (px offsets from the anchor's edges, WINS over the pure anchor), and `chipContent {apparent?, humidity?, wind?, uv?, hourly?, daily?}` (extra rows + forecast-strip entry counts, 0/absent = hidden). The chip stays a compact pill until any content/forecast is enabled, then grows a panel: current row + optional feels-like/humidity/wind rows + a horizontal hourly strip (hour/glyph/temp) + a vertical daily list (day/glyph/hi-lo), reading `Planner.forecastHourly`/`forecastDaily`. Position CSS comes from the PURE `chipAnchorStyle(anchor, custom, barOffsetPx)` in `weather.ts` (shared with the test page); content defaults from `resolveChipContent` (counts clamped 0..12 / 0..7). Settings ▸ Weather tab has a "Chip appearance" block (`_weatherAppearance` in modals.ts): 6-anchor button grid + custom x/y inputs (+ Clear) + content checkboxes + hourly/daily count inputs. **Minimize-to-pill (2026-08-08, user-requested)**: a chevron on the current-conditions row (own stopPropagation target, the alert-badge idiom; shown ONLY when panel content exists — a bare pill stays byte-identical) collapses the grown panel to just the pill; DEVICE-LOCAL `localStorage['diorama:weather:min']` (toolbar-collapse idiom, never the synced store — kiosk tablets minimize independently), absent = expanded; an open ALERTS panel still expands a minimized chip (urgent > tidy). Test `weather-chip-test.html` (`WCHIP PASS 22/22` — a planner-shaped stub, no real Planner; recipe in the page header). Test page `test-pages/weather-test.html` (`WEATHER PASS 353/353`: WMO table, sensor heuristic, unit normalization, entity sun-gating, forecast extraction, chip anchor/content resolution, Open-Meteo forecast parse, alert parse matrix) — bundle `weather.ts` via `esbuild --bundle` like `trilateration.html`.

### Weather alerts (DC-D — see `docs/research/weather-alerts.md` + `docs/DESIGN-display-controls.md` §8)
Government/agency weather WARNINGS (tornado warning, flood watch, heat advisory…) surfaced from a user-picked HA alert entity. Distinct from the forecast *condition* — discrete, severity-ranked, time-bounded events. **Own feature parallel to the weather chip/FX**, but v1 rides the chip (badge + panel) + a 3D beacon; the standalone HUD banner from the research doc is DEFERRED.
- **Normalizer** (`src/weather.ts`, pure, no network — every source is an HA entity read): `WeatherAlert {event, severity: 'advisory'|'watch'|'warning', headline?, expires?}` + `parseWeatherAlerts(state): WeatherAlert[]`. 3-level scale = the NWS product tier users recognize (advisory<watch<warning). Auto-detects the major shapes **defensively, first-nonempty-wins**: (1) an `alerts` array of CAP-ish dicts or title strings (NWS custom `nws_alerts`, Environment Canada `{title, alert_colour_level, expiry_time}`, cap_alerts); (2) DWD indexed `warning_count` + `warning_N_level/name/headline/end` (level 1–4 ladder); (3) MeteoAlarm binary_sensor `awareness_level`/`awareness_type` pair (single alert; strips the numeric code, off/'' = inactive); (4) NWS legacy pipe-joined parallel `event|severity|expires` strings; (5) a generic `event`/`headline`/`severity` single-alert fallback. Severity resolution: **event-name tier word wins** (`tierFromText`: warning/emergency→warning, watch→watch, advisory/statement→advisory) → else the explicit severity FIELD (`severityFromField`: CAP Extreme/Severe→warning, Moderate→watch, Minor→advisory; color words red/orange/yellow; numeric level ≥4/3/≤2) → else `'advisory'`. CAP `status`/`messageType` non-`Actual`/cancel entries dropped (test-alert filter). Absent/unavailable/unknown entity → `[]`; anything unparseable → skipped. Helpers: `alertSeverityRank`, `worstAlertSeverity`, `ALERT_SEVERITY_COLOR` (yellow `#f5c400`/orange `#ff8c00`/red `#e6291a`, MeteoAlarm ramp).
- **Config**: `WeatherConfig.alerts?: {entityId?, beacon?}` (additive, whole-object through `_loadFromHa`'s `weather:` passthrough; `beacon` default ON). **Planner**: runtime `weatherAlerts: WeatherAlert[]` (NOT persisted), recomputed in `_onStates` on the alert entity's change or a full refresh + in `_reconfigureWeather` (so a settings edit repaints), cleared when unconfigured. The alert entity id is **config-path** in `_isSlowEntity` (any domain — scoped to that one bound id) so the chip badge + sidebar preview repaint on a fire/clear.
- **Chip** (`weather-chip.ts`): a severity-tinted `⚠ N` badge (highest severity color) when alerts exist. Clicking the **badge** (a distinct target, `stopPropagation`) toggles an expanded alerts panel in EVERY mode — severity pill + event + headline + relative expiry per alert, capped 4. Clicking the chip **body** in edit mode still opens the Weather settings tab (`open-weather`); in non-edit modes the body toggles the panel too. The chip becomes pointer-interactive in non-edit mode only when alerts exist (else display-only as before). (Chip still requires a resolved `weatherNow` to show at all — alerts configured with no weather source won't badge; the 3D beacon is independent.)
- **Settings ▸ Weather** (`_weatherAlertsBlock` in modals.ts): an "Alerts" block — alert entity picker (entity mode, domain `['sensor','binary_sensor']`) + Clear + beacon checkbox + a live preview (`N alerts · worst: <sev>` / `none parsed`).
- **3D beacon** (`three-renderer.ts` + `three-view.ts`): `WeatherFxState.alertSeverity?` (stale-chunk safe — absent = none), stamped by `_weatherFxState` from `worstAlertSeverity(planner.weatherAlerts)` gated by the weatherFx LAYER + effects3d MASTER + `alerts.beacon` (but NOT on a live weather source — an alert shows under "Clear"). Renderer: `_alertPulseLight` — a low colored `PointLight` above floor center (built lazily, disposed only in `destroy()`, lives on `_scene` outside `_weatherGroup`), color/peak/period per severity (`ALERT_BEACON`); `_setAlertBeacon` sets the target in `updateWeather`, `_advanceWeather` eases presence in/out (τ≈1.5 s) and sine-pulses intensity (~0.2 Hz warning → slower/dimmer advisory) — a faint edge-of-vision wash, NOT a strobe, zero geometry/allocation. Severity folded into `_keyWeather` so the light rebuilds only on a transition. Test pages: `weather-test.html` (alert parse matrix, part of `353/353`) + `weather-fx-test.html?c=alert` (beacon builds/pulses/color/clears, `WFX PASS alert 7/7`).

### MQTT bridge (phase 5 — see `docs/DESIGN-mqtt-bridge.md` + `docs/research/frigate-mqtt-bridge.md`)
Reads genuinely-spatial MQTT topics HA's WebSocket API doesn't expose — **Frigate** raw bounding boxes and **Valetudo** room maps. Batch M-A is the **bridge core only** (no Frigate/Valetudo consumers yet; those are Batches M-B / M-C). Two transport paths converge on one internal shape: per-topic-filter callbacks fed `{topic, payloadString}`.
- **Two transport paths** (`docs/research` §2.5): **Path A `'ha-relay'`** rides HA's own `mqtt/subscribe` WS command over the already-authenticated connection — no new credentials, but **admin-gated** (`raise Unauthorized` for a non-admin HA user → the bridge surfaces status `'unauthorized'` and the UI suggests direct mode). Publishing is the ordinary `mqtt.publish` service (not admin-restricted). **Path B `'direct'`** connects straight to the broker over MQTT-over-WebSocket (browsers can't speak raw TCP MQTT) — needs the broker's **websocket listener** enabled (mosquitto add-on does NOT by default; user edits its config), **`wss://`** when the panel is served over HTTPS (mixed-content otherwise), and separate host/port/user/pass.
- **`src/mqtt-ws.ts`** (ZERO imports — the codec half runs under node for tests; only the client class touches `WebSocket`, inside methods): a pure MQTT 3.1.1 packet codec — `encodeConnect/Subscribe/Publish/PingReq/Disconnect` (QoS 0 only, clean session, no will), incremental `decodePackets(buffer) → {packets, rest}` (CONNACK/SUBACK/PUBLISH/PINGRESP decoded, others gracefully skipped as `'other'`, malformed → structured `'error'` packet, **never throws**; a partial trailing packet becomes `rest` for the next chunk), and `matchTopicFilter(filter, topic)` (`+`/`#` semantics: `#` must be last + matches parent, `+` = one level, `$`-topics excluded from a wildcard root per §4.7.2). `MqttWsClient` over native WebSocket (`binaryType='arraybuffer'`, subprotocol `'mqtt'`): connect/CONNACK handshake with timeout, keepalive PINGREQ timer, subscribe/publish, onMessage/onStatus. **Reconnect is NOT the client's job.** (2026-09-26 review batch): payloads are BINARY-SAFE — `onMessage` delivers `{topic, payload, payloadBytes}` where `payload` = `payloadToString(bytes)` (strict UTF-8 decode when the bytes ARE valid UTF-8, else `bytesToBinaryString` — one code point per byte, lossless; deliberately NOT `TextDecoder('latin1')`, which is windows-1252 and remaps 0x80–0x9F) — the old plain UTF-8 decode replaced invalid sequences with U+FFFD and destroyed Valetudo's zlib map irreversibly; a **PINGRESP watchdog** fails the link when nothing at all arrived for 1.5 × keepalive (a half-open TCP path never fires onclose; injectable `now` clock for tests); a TEXT frame is UTF-8-encoded instead of silently becoming an empty buffer; an MQTT string > 65535 bytes throws `RangeError` rather than masking the 16-bit length and corrupting the stream. Lazy-chunked — `mqtt-bridge.ts` does `await import('./mqtt-ws.js')` only in the direct path, so it stays out of the startup graph.
- **`src/mqtt-bridge.ts`** (weather.ts-style isolation; itself dynamic-imported by the Planner): `startBridge(cfg, api, handlers) → {subscribe(filter,cb), publish(topic,payload,retain?), stop(), status}`. Status ladder `idle | connecting | up | error | unauthorized` via `onStatus`. Path A subscribes per-filter through `HaApi.subscribeMqtt` (HA matches server-side; a probe subscription up front lets the status pill report before any consumer subscribes; a subscribe error containing "unauthorized" → `'unauthorized'`). Path B owns the **reconnect backoff (2→30 s, cap; reset to 2 s only after the link has stayed `up` for `stableUpMs` 30 s — a broker that accepts CONNECT then drops us used to reset the backoff every time and storm; a retired client's late `closed` is identity-guarded)** + resubscribes every registered filter on reconnect + dispatches inbound PUBLISHes through `matchTopicFilter`; **broker creds read from localStorage `diorama:mqtt:user`/`diorama:mqtt:pass` ONLY** (never the synced Store — mirrors `diorama:token`). `BridgeApi` is a narrow `subscribeMqtt`/`publishMqtt` subset (fake-able in tests). `BridgeMessage` = `{topic, payloadString, payloadBytes?}` — `payloadBytes` on the direct path only (the HA relay hands over HA's JSON-serialized string). The Planner's consumer subscriptions are recorded (`_frigateSubEntry`/`_vacSubEntries`) and PRUNED when the frigate topic / valetudo namespace changes (`_pruneStaleConsumerSubs`), and `_reconfigureMqtt` carries a generation (`_mqttGen`) so a superseded dynamic import or a stale bridge's `onStatus` can't win.
- **HaApi additions (BOTH clients + LocalApi inert)**: `subscribeMqtt(topic, cb): Promise<() => void>` — the WS `{type:'mqtt/subscribe', topic}` subscription command (HassClient adds a generic id-keyed `_subscriptions` map routing `{type:'event', id, event}` messages + `unsubscribe_events` cancel; HassPanelAdapter rides `connection.subscribeMessage`; **neither swallows the rejection** so the admin gate surfaces) — and `publishMqtt(topic, payload, retain?)` via `call_service` `mqtt.publish`. `LocalApi` returns a no-op unsub / no-ops.
- **Config**: `Store.mqttBridge?: {mode?: 'off'|'ha-relay'|'direct'; brokerHost?; brokerPort? (9001); useTls?; frigateTopic? ('frigate'); valetudoNs? ('valetudo')}` — in `_loadFromHa`'s explicit list (`mode` syncs; **secrets never here**). **Planner**: `_reconfigureMqtt()` (async — dynamic-imports the bridge; inert when mode off/absent or `isOffline`; stop-then-start idempotent; re-checks config after the await) wired into `_applyLoadedStore` + a one-time `_mqttInited` first-load init (mirrors `_weatherInited`); runtime `mqttStatus` getter; `setMqttBridge(mut)` mutator; `restartMqtt()` (Settings "Test connection"); `mqttSubscribe(filter, cb)` — the consumer seam (Batches B/C) that **queues subscriptions and replays them on every bridge restart**.
- **Settings ▸ Integrations** (`_mqttBlock` in modals.ts, edit-only): mode radio + live status pill (with the admin-gate hint on `'unauthorized'`) + direct-mode fields (host, port 9001, TLS, username/password → **localStorage only, "stored on this device only"** hint) + frigate-topic / valetudo-namespace inputs + Test-connection button.
- **Tests**: `test-pages/mqtt-codec-test.html` (`MQTTCODEC PASS 57/57` — encode goldens incl. creds, SUBSCRIBE, binary-safe PUBLISH; remaining-length multi-byte at 127/128/16383/16384; decode roundtrips; PUBLISH split across chunk boundaries incl. mid-varint; malformed-frame tolerance; ~18-case topic-filter matrix — transpile `mqtt-ws.ts` with plain `esbuild --format=esm`, no bundle, like trilateration) and `test-pages/mqtt-bridge-test.html` (`MQTTBRIDGE PASS 23/23` — fake HaApi relay incl. unauthorized surfacing; fake WebSocket direct path via the real codec incl. reconnect/backoff/resubscribe + queued-subscription replay — bundle `mqtt-bridge.ts` with `esbuild --bundle` to inline its dynamic import, plus `mqtt-ws.mod.js` for the fake socket's wire protocol).

### Frigate ground-truth targets (phase 5, Batch M-B — Frigate raw boxes → floor targets)
Turns a camera's Frigate detection bounding boxes into real `(x,y)` floor-plan targets — feeding the SAME humanoid-rig/target pipeline mmWave + BLE drive, but for yard/driveway/porch areas no radar or BLE covers. Consumes `<frigateTopic>/events` off the MQTT bridge (Batch M-A).
- **`src/homography.ts`** (pure, ZERO imports — the geo.ts/trilateration.ts idiom; test page transpiles it with `esbuild --format=esm`, no bundle): `solveHomography(pairs: {u,v,x,y}[]) → number[9] | null` (planar DLT, h33=1; 8×8 Gaussian elimination with partial pivoting at exactly 4 points, normal equations `AᵀA h = Aᵀb` for N>4; null on <4 points, singular/collinear-degenerate, or non-finite input), `applyHomography(h, u, v) → {x,y} | null` (null when the projective denominator `h31·u+h32·v+1 ≈ 0`), `homographyResidualsMm(h, pairs)` (per-pair reprojection error mm; Infinity for a point that fails to project). Points are Hartley-normalized first (2026-12-29): the raw normal equations square u·x ≈ 1e7 and reported nearly every ≥5-point calibration as degenerate. The solved matrix is **derived, never persisted** — only the raw points are stored.
- **Calibration data** (`CameraFixture.camCalib?: {detectW?, detectH?, points: {u,v,x,y}[]}`, item-level; plus `CameraFixture.frigateName?` + `CameraFixture.color?`): image↔floor correspondences. `u,v` are **DETECT-resolution** pixels (the frame Frigate reports boxes against — often lower than the stream; surfaced in the UI copy). Planner memoizes the solved homography per camera on a points-hash (`_camHomography`).
- **Calibration UI** (`_cameraFrigateBlock` in the camera sidebar editor): Frigate-name input (default = `slugifyFrigateName(label)`), dot-color picker (`cameraColor(cam, idx)` — SENSOR_PALETTE by fixture index), detect W×H inputs (auto-default from the snapshot's natural size on `@load`), and a **clickable snapshot** — a click records `u/v` scaled displayed→detect (`fraction × detectW/H`) into `Planner.pendingCamCalibUV` and ARMS a plan click via the geo-landmark latch idiom (`Planner.placingCamCalibId`; canvas-interact's click branch + mousedown early-return + tool/uiMode resets mirror `placingLandmarkId`), whose next 2D click pushes the `{u,v,x,y}` pair. Numbered pair list w/ per-row delete + a live fit readout (`solved · max residual N mm` / `need ≥4 points` / `degenerate`). 2D `drawCameras` draws numbered ⌖ crosshairs at calibrated plan points while the camera is selected.
- **Runtime consumption** (Planner, LIVE path — NEVER `emitConfig` per detection): `ensureFrigateSub()` subscribes `<frigateTopic>/events` ONCE (idempotent `_frigateSubscribed` guard) the first time the bridge is configured AND some enabled-floor camera has a solvable homography — called from `_reconfigureMqtt`, and from canvas-interact/sidebar after a calibration edit; queues via `mqttSubscribe` until the bridge is up. `_onFrigateEvent(payloadString)` (all try/caught): parse `{type, before, after}`, use `after ?? before`, skip `false_positive === true`, accept `type` new/update (`end` releases the slot), label allow-list `['person','dog','cat','car']`, match `after.camera` to a `CameraFixture` via `frigateName ?? slugify(label)` (unmatched cameras **ignored**, never guessed), project `((box[0]+box[2])/2, box[3])` (bottom-center = foot-contact, coords already at detect res) through the homography. `Planner.camTargets` map keyed `cam_<cameraId>_<label>_<slot>` (max 3 slots/camera/label; assignment = exact event-id match → nearest existing slot within `CAM_MATCH_MM`=2500 mm (successor match across Frigate's event-id churn — but (2026-09-26 review batch) a slot still held by a DIFFERENT live event id is only a successor candidate once it has been quiet ≥ `CAM_SUCCESSOR_STALE_MS` 1000 ms, so two people walking together no longer steal each other's slot) → free slot → drop). Each key feeds a `cam_`-prefixed lerp slot (mirrors the `ble_` pattern in stepLerp — snap on first activation) so 2D + 3D read one smoothed source. Release = `type:'end'` for the event id OR `CAM_RETIRE_MS`=8 s without an update (pruned in the `camPeople` runtime getter, which also drops the lerp slot → renderer fades the rig).
- **Rendering**: three-view appends synthetic `TargetWorld` targets (origin flag `cam: true` — a DISTINCT flag from `ble` so despawn/labels behave; GOAL mode via the existing `_advanceBleGoal` posture — `goalMode = !!t.ble || !!t.cam`, advance gate `(t.ai||t.ble||t.cam)`) for `camPeople` on the current floor: `person` → humanoid (`'random'` pool), `dog`/`cat` → the matching quadruped default kind, **`car` → NO rig (2D dot only)**. Color = the owning camera's tint. 2D `drawCamTargets` (targets layer): tinted dot + a small 📷 badge; a fused cam target adopts the person color + initials chip + name label.
- **Fusion** (LANDED, clean): `_fuseIdentities` gathers cam targets (excluding `car`) into the SAME radar candidate pool (lerped world pos, key = the cam key, floorId) so a BLE person walking from the yard (camera-only) through the door (BLE/radar) carries one identity — the fused cam target then renders with the person's avatar/label (2D + 3D) exactly like a fused radar target. Only runs when BLE people exist (the early-return guard is upstream).
- Tests: `test-pages/homography-test.html` (`HOMOGRAPHY PASS 19/19` — exact 4-pt roundtrip + matrix-entry match, overdetermined 6-pt noisy residuals, collinear/<4/NaN → null, apply denom≈0 → null, detect-scale invariance) and `test-pages/frigate-target-test.html` (`FRIGATE PASS 32/32` — real Planner + fake HaApi with a subscribeMqtt relay surface, calibrated camera, faked `Date.now`: spawn/update/second-slot/handoff/end/8 s-timeout lifecycle, projection within tolerance, successor matching, false_positive/unmatched-camera/non-allowlist/malformed skips, car target). Bundle the planner via esbuild like config-test.

### Valetudo map overlay (phase 5, Batch M-C — SLAM room segmentation → floor overlay + clean-this-room)
Draws a robot vacuum's own Valetudo SLAM room segmentation as a translucent per-segment floor overlay (a "does my plan match reality" diagnostic), glows the room being cleaned, and lets you tap a room to send the vacuum there. Consumes `<valetudoNs>/+/MapData/map-data` + `.../StatusStateAttribute/{value,flag}` off the MQTT bridge (Batch M-A). Reuses each robot's EXISTING `posScale/posOffsetX/Y/posFlipY/posRotDeg` dock calibration for the map→plan transform (calibrate once via the vacuum editor's "Set dock as reference").
- **`src/valetudo-map.ts`** (pure/ZERO imports — geo.ts/trilateration.ts idiom; test transpiles it with `esbuild --bundle --format=esm`): `parseValetudoMap(json) → ParsedVacMap | null` (deterministic; extracts `pixelSize`, `size`, `metaData.nonce`, and every `type==='segment'` layer with a `metaData.segmentId` → `VacSegment {id, name, runs, pixelCount, bbox, centroidPx}`). **compressedPixels decode**: the flat array is `[xStart, y, count, …]` triples — each a HORIZONTAL run of `count` pixels starting at `(xStart, y)`; `pixels` (flat `[x,y,…]`) coalesces same-row adjacent pixels into runs (verified against Hypfer/Valetudo `MapLayer.js`). `decodeMapDataPayload(payload: string | Uint8Array) → Promise<ParsedVacMap|null>` (2026-09-26 review batch) prefers the raw BYTES (the direct bridge's `payloadBytes`) and tries `JSON.parse` first (uncompressed sender / fixtures) then native `DecompressionStream` in order **`deflate` → `gzip` → `deflate-raw`** (Valetudo's backend zlib-deflates → the zlib-wrapped `'deflate'` wins; a string payload is reversed to bytes with `charCodeAt & 0xff`, exact for the bridge's binary-safe strings — NB a lossy decode on the HA-RELAY side is unrecoverable client-side; the writer promises' rejections are swallowed so a wrong format can't surface as an unhandled rejection per message); unsupported browser / all-fail → null (quiet). `vacMapAffine(pixelSize, cal)` → the pixel→world affine `{A,B,C,D,E,F}` derived to be IDENTICAL to `geometry.vacuumRawToWorld({x:px·pixelSize, y:py·pixelSize}, cal)` (so 2D + 3D + hit-test all line up); `vacPixelToWorld` / `vacWorldToPixel` (inverse, for hit-testing) / `vacSegHasPixel`. `cleanSegmentPayload(id)` → the clean/set JSON (see below). `vacSegColor(i)` = a 15-hue palette.
- **Types**: `RobotFixture.valetudoId?` (the topic identifier segment; vacuum-only sidebar input). `Layers2D.vacuumMap?` — DEFAULT **OFF** (absent = off, like `activity`); the sidebar `isOn` + 2D `drawAll` (`L.vacuumMap === true`) + 3D `setLayerVisibility` (`v.vacuumMap === true`) all special-case it.
- **Planner** (runtime-only, never persisted): `vacuumMaps` / `vacuumMapRev` (monotonic revision → dirty key + 3D texture disposal) / `vacuumStatus` (`{value, flag}`) / `lastCommandedSegments`, all keyed by robot id. `ensureVacuumSubs()` (called from `_reconfigureMqtt`) registers **wildcard** subscriptions per namespace (`<ns>/+/MapData/map-data`, `.../StatusStateAttribute/value`, `.../flag`) ONCE — NOT per robot id (research §6) — so adding a robot / editing `valetudoId` needs no re-subscribe; inbound topics resolve to a `RobotFixture` at message time (`_robotForVacTopic`). `_onVacMapData` decodes async, stores + bumps the revision (skipping same-nonce republishes), `emitConfig`s. `vacuumGlowSegments(robotId)` → the glow set: `value==='cleaning' && flag==='segment'` → the `lastCommandedSegments` ids, else cleaning-without-known-segments → ALL segments (soft glow), else null. `cleanVacuumSegment(robot, segId)` publishes `<ns>/<valetudoId>/MapSegmentationCapability/clean/set` (view mode refused) + records `lastCommandedSegments`. New `mqttPublish(topic, payload, retain?)` fire-and-forget wrapper.
- **Publish payload** (`cleanSegmentPayload`): `{"segment_ids":["<id>"],"iterations":1,"customOrder":false}` — Valetudo's `MapSegmentationCapabilityMqttHandle` requires a `segment_ids` string array (iterations/customOrder optional; the explicit full shape is sent so a strict handler never rejects).
- **Rendering** (groundAreas idiom): **2D** `drawVacuumMaps` (canvas-render, gated `L.vacuumMap === true`, drawn as floor paint under walls) — per-segment tinted offscreen canvas cached by `<robotId>:<rev>:<segId>` (built once per map revision, NEVER re-tinted per frame), drawn via a `setTransform` composing the pixel→world affine with the view + a centroid name label; glow = draw-time `globalAlpha` pulse (RAF). **3D** `updateVacuumMaps` (three-renderer, `_vacMapGroup` at y≈6, under `_keyVacMap` = configRev|layer|per-robot rev+cal+glow) — one translucent quad per segment (4 world corners from the segment bbox affine + a `CanvasTexture` of the tinted raster, `flipY=false`, Nearest) + a camera-facing name sprite; glowing segment materials collected into `_vacGlowMats` and opacity-pulsed each frame in `_advanceVacMap`. Raster textures are tagged `SRGBColorSpace` (untagged canvas colours washed out; same fix on the presence heat-map + avatar decal textures). CanvasTextures are NOT freed by `_clearGroup` (same as sprite maps) — `_clearVacMap` disposes them explicitly (probe `vacMapTexDisposals`) on every rebuild/floor-switch/destroy.
- **Tap-to-clean**: 2D `hitVacuumSegment` (canvas-hit — world→pixel inverse affine then `vacSegHasPixel`) wired LOW-priority in `onCanvasClick` (kiosk branch after all fixtures; edit + select after the placement latches — draggable fixtures start a drag so their click is swallowed by `dragJustEnded` and never reaches it) via `tryVacuumSegmentClean` (gated on the layer being on, `confirm()` then `cleanVacuumSegment`). 3D: patches carry `userData.kind='vacseg'`; a dedicated `_raycastVacSeg` + `onVacSegClick` (kept OUT of the shared fixture-click union) fires only when `_raycastFixture` misses. Renders + taps in kiosk too; view refuses.
- **Sidebar**: the vacuum editor gains a "Valetudo room map" block (topic-id input + helper copy pointing at the MQTT bridge + the shared map calibration). The layer list gains "Vacuum room map".
- Test: `test-pages/valetudo-map-test.html` (`VALETUDO PASS 37/37` — uncompressed 2-segment fixture: parse counts/names/bbox/centroid, `compressedPixels`-run raster hits, transform-through-known-cal centroid == `vacuumRawToWorld` + inverse roundtrip + rot/flip consistency, async plain-JSON decode + garbage→null, publish payload shape via a fake bridge, renderer layer-flag gating both directions, glow only on the commanded segment, texture-dispose-count bump on map-revision rebuild, glow opacity pulse). Bundle `valetudo-map.ts` + `geometry.ts` via esbuild, import the built renderer for the 3D assertions.

### Rotation pivots (2026-08-07, user-reported "a door should not rotate about an edge")
The SIDEBAR Rotation inputs for doors route through the pure
`rotateDoorAboutCenter(d, newRotationDeg)` (geometry.ts): a door's stored (x, y)
is its HINGE, so mutating `rotation` alone swept the panel about that end — a
180° flip teleported it to the far side. The helper re-anchors the hinge as a
DELTA (`x + (cos t₀ − cos t₁)·w/2`) so the span centre is invariant and
+180/+180 cancels (round-trip pinned ≤1e-9 mm — BIT-exact is unreachable in
doubles, `(x+d)−d` re-associates; measured worst 4.6e-13 mm; don't "fix" by
quantizing, reasoning at the helper; `rotation` itself IS bit-exact). Windows'
(x, y) is already the pane CENTRE (`rotateWindowAboutCenter` returns x/y
untouched — windows were never broken; `hitWindowEnd`'s 'a'|'b' misleads).
Doors are the ONLY end-anchored rotatable (swept: all 12 other sidebar rotation
inputs rotate about their stored centre/mount point). The CANVAS endpoint-drag
deliberately keeps pivoting about the grabbed end (that gesture IS "swing this
end" — commented at the drag site). door-kinds 131/131, chairs-test 137/137
(exercise_equipment gained its missing motor cowl — its deck and tower AABBs
were TWO disconnected components 291 mm apart, the floating-car-parts bug
class; 1 mm-touch-tolerance connectivity pin, negative-controlled).

### Mobile / robustness
- `touchAction: 'none'` on both 2D and 3D canvases so default touch gestures don't fight orbit / pan.
- DPR cap of 2 in the 3D renderer to keep iPad / tablet frame rates sane.
- `webglcontextlost` listener prevents iOS Safari blackouts.
- **canvas-2d `_resize` has a SAME-VALUE guard (2026-08-07, user-reported rhythmic 2D flicker — frame-diffed from their video: one fully-blank frame every 2.0 s)**: per the HTML spec ANY assignment to `canvas.width/height` wipes the bitmap, even to the unchanged value; `_onConfig` routes EVERY config emit through `_resize`, and on a live instance with periodic emits (mmWave firmware `number.*` slow-path sync ≈ every 2 s) the unconditional assignment blanked the canvas once per emit — when the wipe landed after that frame's RAF paint, the compositor presented a blank frame. Guard: assign only when the rounded px size actually changed. Verified via CDP screencast: forced 2 s emits → zero assignments, zero blank frames. Never remove the guard.
- 2D canvas RAF and 3D `_tickOnce` are wrapped in `try/catch`; the next frame is scheduled **before** the work, so one bad frame can't pause the loop and leave stale meshes / pixels visible.

## Conventions

- All length units are **mm**. Time units mostly seconds. HA may report distances in user-locale units; the panel's `Planner.stateMm(entityId, nativeToMM)` normalizes via `attributes.unit_of_measurement`.
- World floor frame: `+X` right, `+Y` up. Canvas Y is flipped so world `+Y` is screen-up.
- 3D renderer mirrors X (`_w(wx, wy, h) = (fw/2 − wx, h, wy − fd/2)`) so screen-right matches 2D world `+X` regardless of camera azimuth. **Local +Z = world +Y** — that's where furniture backrests / headboards live and where humanoid faces / toes point.
- Custom element prefix is `diorama-*`. CSS `floor-planner-*` selectors do not exist anymore.
- User-facing copy calls positional radar sensors **"mmWave"** (tool button, sidebar section, Cov tooltip) to distinguish them from binary motion sensors. LD2450-specific naming survives only where it's hardware-derived: entity slugs / prefixes in `sensor-discovery.ts` and firmware entity conventions.

## Color helpers (`geometry.ts`)

- `hexToRgb(hex)` / `hexToRgba(hex, a)` / `hexToInt(hex)` — parse `#rgb` or `#rrggbb`.
- `lighten(hex, t)` — returns a **hex** (not `rgb(...)`) lightened toward white by factor `t`. Returning hex matters because callers feed the result back into `hexToRgba` / `hexToInt`.
- `motionColor(m)` / `motionIntensity(m)` / `sensorColor(s, idx)` / `lightIconKind(l)` / `furnitureKind(f)` / `furnitureDef(f)` — per-element default-aware getters.

## Common gotchas

- Vite ^8 needs Node 20.19+ or 22.12+. On older Node, pin `vite: ^6.x` and add an `overrides.esbuild: ^0.25.x` to close the dev-server CVE.
- Build has **two entries** (`index.html` + `src/panel.ts` → `diorama-panel.js` at dist root). Don't collapse `rollupOptions.input` back to a single entry — panel_custom mode loads `diorama-panel.js` directly.
- Output filenames are deliberately **stable / unhashed** (`entryFileNames` / `chunkFileNames` / `assetFileNames` in `vite.config.ts`). HA + browsers cache module URLs aggressively; with content hashes, a cached `diorama-panel.js` imports a chunk filename that no longer exists after redeploy → "Unable to load custom panel". Don't reintroduce `[hash]`.
- Stable filenames alone allowed **mixed-version module graphs**: the browser could pair a fresh `app.js` with a stale cached `assets/three-renderer.js` across the lazy dynamic import. This bit for real: removing `speed` from `TargetWorld` made a stale renderer compute `Math.abs(undefined)` → `h.phase = NaN` → humanoid limbs (whose joint rotations went NaN) vanished while head/torso kept rendering. The `chunkVersionQuery` plugin in `vite.config.ts` now appends a per-build `?v=` query to every chunk import specifier + index.html src/preload, pinning each build's graph together. Keep it when touching the build config, and don't assume interface changes across the app ↔ three-renderer boundary are safe without it. Flip side: a STALE entry + fresh renderer chunk can load a SECOND app.js instance (different ?v= = different module identity) whose re-run element registrations threw on iOS — all `customElement` registrations therefore go through `src/ui/define.ts` (idempotent; first definition wins). Never import `customElement` from `lit/decorators.js` directly.
- GitHub Actions removed the node20 action runtime on 2026-09-23: `actions/checkout@v5`, `actions/setup-node@v5` and `softprops/action-gh-release@v3` are `using: node24` — never pin back to checkout/setup-node v4 or gh-release v2 (the job itself still builds on `node-version: 22`).
- Never add an npm dependency literally named `node` — it downloads a full Node.js binary into node_modules (this happened once).
- Three.js scene rebuilds MUST go through `_clearGroup` (disposes geometry + materials); raw `g.remove(child)` leaks WebGL buffers and eventually freezes the tab on view switch.
- Adding HA-side props to a fixture (e.g. light radius) → also update the 2D / 3D renderers to actually use the field, not just the type.
- Adding a new `LightIconKind`: extend `LIGHT_GLYPH` in `canvas-render.ts`, the `switch (kind)` block in `three-renderer.ts.updateLightsSwitches` (build the body + decide whether to keep the floor disc), and `LIGHT_KINDS` in `sidebar.ts` (UI selector).
- Adding a new `FurnitureKind`: extend `FURNITURE_KINDS` in `geometry.ts`, the `switch (kind)` block in `canvas-render.ts.drawFurniturePrimitive`, and the `switch (kind)` block in `three-renderer.ts._buildFurniture`. Stairs-family membership goes through `STAIRS_KINDS`/`isStairsKind` (a type guard — the canonical test; never re-introduce literal kind lists). The sidebar dropdown enumerates `Object.keys(FURNITURE_KINDS)` so it's automatic — EXCEPT a **new `cat`** (e.g. `vehicle`) also needs a `FurnitureCat` union member + a `_kindOptions` optgroup entry in `sidebar.ts` (else its kinds silently don't surface), and if its bound state drives the 3D build it must be added to the three-view appliance-state-hash predicate (alongside `cat==='appliance' || isBinKind || isSpeakerKind || isVehicleKind || …`) or `_keyFloor` won't rebuild on a state change. Item-level binding fields on `Furniture` need no `repairFloor`; new bound ids that should refresh the sidebar go into `Planner._isSlowEntity` (config-path).
- Adding a canvas fixture (mirror the **motion-sensor / BLE-proxy** flow): types → geometry defaults → `canvas-render` draw + `drawAll` gating → `canvas-hit` hit test → `canvas-interact` (mousedown/move/up drag case + place-tool + delete-tool + cursor) → sidebar section + `TOOLS` entry + tool hint → three-renderer group (declared, added to `scene.add`, `clearTransientGroups`, `destroy`, `setLayerVisibility`) + `update*` builder → three-view dirty key. BLE proxies ride the existing `sensors` layer instead of owning one.
- `HaApi` additions must land in **both** `HassClient` and `HassPanelAdapter` (panel adapter goes through `hass.connection.sendMessagePromise`). Extend the shared return types in `ha-client.ts` (`HaDevice` / `HaEntityReg`) additively.
- When changing the rotation convention or the body-forward axis of the humanoid, **also** flip the limb-rotation signs and the body `atan2` argument signs together — they're coupled.
- Local-storage migration is **not** in place: changing the `diorama:store:v1` key, or the HA `frontend.user_data` key (`diorama`), would orphan existing data. Bump version + migrate, or get user buy-in.
- `Planner._loadFromHa` reconstructs the store from an **explicit field list** — any new top-level `Store` field MUST be added there or it silently resets on every load (this happened to `scene3d` for a while, and to `alerts` until the (2026-09-26 review batch) — the list lives in `_normalizeStore`). Same for new per-floor fields in `repairFloor`.
- `lighten()` returns hex on purpose — earlier it returned `rgb(...)` and broke callers that piped its output back through `hexToRgba`. Don't change it back without auditing every call site.
- Light bodies in 3D are now `THREE.Group`s (multi-mesh per kind). Raycaster must use `intersectObjects(_lightGroup.children, true)` (recursive) and walk parents to find `userData`. Reverting to `false` will silently break click-toggle on lamp / pendant / fireplace / spot / sconce / strip.
- LD2450 firmware-side gotchas (vertex (0,0) sentinel, max 8 verts, max 3 zones / 3 objects, hardware vs software zone filter) still apply on the firmware side — see that repo.
