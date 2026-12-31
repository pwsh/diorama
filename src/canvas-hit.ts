import { switchSize, distMM, pointToSeg, transformVerts, centroid, localToWorld,
         bgLocalToWorld, bgWorldToLocal, furnitureWorldToLocal,
         furnitureCorners, furnitureLocalToWorld, doorEndpoint,
         doorOpenDeltaDeg, doorOpenFraction, isDoubleLeafDoorKind, windowEndpoints, pointInPolygon, resolveRulerEnds, SPRINKLER_DEFAULTS, FLAGPOLE_DEFAULTS, ROBOT_DEFAULTS,
         lightIconKind, isFirepitKind, FIREPIT_SIZE_MM,
         midpointHandles, resolveFurnitureDef } from './geometry.js';
import { layerIsOn } from './layer-defs.js';
import type { Layers2D } from './types.js';
import type { Planner } from './planner.js';
import type { Vec2, ZonePrefix, Wall, Sensor, Furniture, BgImage, MotionSensor, EnvSensor, BleProxy, AlarmPanel, CalendarPanel, ThermostatFixture, SafetySensor, AlertBeacon, RobotFixture, CameraFixture, ProjectorFixture, ValveFixture, PlugFixture, SprinklerZone, FlagpoleFixture, SolarPanel, PresenceZone, InfoCard, ActionButton, Door, Window as WindowType, Floor, Ruler } from './types.js';
import { SOLAR_DEFAULTS } from './solar.js';
import type { FloorEdge } from './geometry.js';
import { envChipHalfPx, infoCardHalfPx, actionButtonHalfPx, flightHitPx, roomLabelHalfPx,
         furnRotateHandlePx, mmToPx, curtainTickPx, CURTAIN_TICK_TOL_PX,
         insertHandleMinLenMm, insertHandlesEnabled, POLY_CAPS, type View } from './canvas-render.js';
import { vacMapAffine, vacWorldToPixel, vacSegHasPixel } from './valetudo-map.js';

// Canvas-px hit radius, converted to mm. The 12 px is in CSS px and multiplied
// by devicePixelRatio (the canvas backing store is dpr-scaled, and view.scale is
// canvas-px per mm), so a DPR-2 tablet gets the same physical target as a
// desktop — the lock / door-end / floor-edge tests already did this.
export function hitPx(view: View): number {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  return Math.max(60, (12 * dpr) / Math.max(view.scale, 1e-9));
}

// ── Layer gates ────────────────────────────────────────────────────────────────
// Hidden = untappable. Every hit test below is paired with the SAME layer key its
// painter is gated on in `drawAll` (the openingsVisible / robots rule), so a
// kiosk on the "Simple floorplan" preset can never toggle a real light by tapping
// empty-looking floor, and a hidden layer never grabs an edit-mode press first.
// 3D gets this for free (the raycast roots only include visible groups).
export function layerVisible(p: Planner, k: keyof Layers2D): boolean {
  return layerIsOn(p.store.layers2d, k);
}

// Furniture splits across two layers by category, exactly as drawFurniture does.
export function furnitureVisible(p: Planner, piece: Furniture): boolean {
  const isAppliance = (resolveFurnitureDef(piece, p.store.customObjects).cat ?? 'furniture') === 'appliance';
  return layerVisible(p, isAppliance ? 'appliances' : 'furniture');
}

// Tap-to-clean hit: which Valetudo room segment (if any) sits under the world
// point. Low-priority — callers run it AFTER every fixture hit (like ground
// areas). Only vacuum robots with a valetudoId + a parsed map are considered.
export function hitVacuumSegment(p: Planner, mm: Vec2):
    { robot: RobotFixture; segId: string; name: string } | null {
  const f = p.floor();
  for (const ro of f.robots ?? []) {
    if (ro.kind !== 'vacuum' || !ro.valetudoId) continue;
    const map = p.vacuumMaps[ro.id];
    if (!map) continue;
    const aff = vacMapAffine(map.pixelSize, ro);
    const px = vacWorldToPixel(mm.x, mm.y, aff);
    if (!px) continue;
    const ix = Math.floor(px.x), iy = Math.floor(px.y);
    for (const seg of map.segments) {
      if (vacSegHasPixel(seg, ix, iy)) {
        return { robot: ro, segId: seg.id, name: seg.name?.trim() || `Room ${seg.id}` };
      }
    }
  }
  return null;
}

// Nearest floor boundary edge within ~10 px (screen) of the cursor, or null.
// Only the edge alongside the cursor qualifies (the perpendicular coordinate
// must be within the rect span + tolerance) so a distant corner never grabs.
// Ties (a corner) resolve to the closer edge. Callers gate on edit + select.
export function hitFloorEdge(f: Floor, view: View, mm: Vec2): FloorEdge | null {
  const dpr = window.devicePixelRatio || 1;
  const tol = 10 * dpr / Math.max(view.scale, 1e-9);
  const inX = mm.x >= -tol && mm.x <= f.w + tol;
  const inY = mm.y >= -tol && mm.y <= f.d + tol;
  const cands: { edge: FloorEdge; dist: number }[] = [];
  if (inY && Math.abs(mm.x) <= tol) cands.push({ edge: 'left', dist: Math.abs(mm.x) });
  if (inY && Math.abs(mm.x - f.w) <= tol) cands.push({ edge: 'right', dist: Math.abs(mm.x - f.w) });
  if (inX && Math.abs(mm.y - f.d) <= tol) cands.push({ edge: 'top', dist: Math.abs(mm.y - f.d) });
  if (inX && Math.abs(mm.y) <= tol) cands.push({ edge: 'bottom', dist: Math.abs(mm.y) });
  if (!cands.length) return null;
  cands.sort((a, b) => a.dist - b.dist);
  return cands[0].edge;
}

export function hitSensor(p: Planner, view: View, mm: Vec2): Sensor | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  for (let i = f.sensors.length - 1; i >= 0; i--)
    if (distMM(f.sensors[i], mm) < hitPx(view) * 1.5) return f.sensors[i];
  return null;
}

export function hitSensorRotateHandle(p: Planner, view: View, mm: Vec2): Sensor | null {
  if (!layerVisible(p, 'sensors')) return null;
  const sa = p.activeSensor(); if (!sa || sa.locked) return null;
  const dpr = window.devicePixelRatio || 1;
  const rPx = 34 * dpr;
  const t = (sa.heading || 0) * Math.PI / 180;
  const hx = sa.x + Math.sin(t) * rPx / view.scale;
  const hy = sa.y + Math.cos(t) * rPx / view.scale;
  return distMM({ x: hx, y: hy }, mm) < hitPx(view) ? sa : null;
}

export function hitWallVert(p: Planner, view: View, mm: Vec2): { wall: Wall; idx: number } | null {
  if (!layerVisible(p, 'walls')) return null;
  const f = p.floor();
  const h = hitPx(view);
  // Locked walls expose no vertex anchors (they aren't drawn either).
  for (const w of f.walls) {
    if (w.locked) continue;
    for (let i = 0; i < w.points.length; i++)
      if (distMM(w.points[i], mm) < h) return { wall: w, idx: i };
  }
  return null;
}

export function hitWall(p: Planner, mm: Vec2): Wall | null {
  if (!layerVisible(p, 'walls')) return null;
  const f = p.floor();
  for (const w of f.walls)
    for (let i = 0; i < w.points.length - 1; i++)
      if (pointToSeg(mm.x, mm.y, w.points[i].x, w.points[i].y,
                     w.points[i + 1].x, w.points[i + 1].y) < 150) return w;
  return null;
}

export function hitFurniture(p: Planner, mm: Vec2): { item: Furniture; idx: number } | null {
  const f = p.floor();
  for (let i = f.furniture.length - 1; i >= 0; i--) {
    const piece = f.furniture[i];
    if (!furnitureVisible(p, piece)) continue;
    const lp = furnitureWorldToLocal(piece.rotation, mm.x - piece.x, mm.y - piece.y);
    if (Math.abs(lp.x) < piece.w / 2 && Math.abs(lp.y) < piece.h / 2)
      return { item: piece, idx: i };
  }
  return null;
}

export interface FurnCornerHit { idx: number; anchor: Vec2; sx: number; sy: number; }
export function hitFurnitureCorner(p: Planner, view: View, mm: Vec2): FurnCornerHit | null {
  const f = p.floor();
  const h = hitPx(view);
  for (let i = 0; i < f.furniture.length; i++) {
    const piece = f.furniture[i];
    if (piece.locked) continue;  // no anchors on locked pieces
    if (!furnitureVisible(p, piece)) continue;
    // Corner positions account for piece.rotation so anchors stay grabbable
    // for rotated pieces too. Anchor is the OPPOSITE corner in world coords.
    const corners = furnitureCorners(piece);
    for (const c of corners) {
      if (Math.hypot(mm.x - c.x, mm.y - c.y) < h) {
        const aw = furnitureLocalToWorld(piece.rotation,
                                         -c.sx * piece.w / 2, -c.sy * piece.h / 2);
        return { idx: i, anchor: { x: piece.x + aw.x, y: piece.y + aw.y },
                 sx: c.sx, sy: c.sy };
      }
    }
  }
  return null;
}

// Rotate handle for the SELECTED furniture piece. Unlike every other hit test
// here the anchor is pure SCREEN space (the chip floats a fixed px distance
// beyond the rotated corner), so the world point is converted to px and tested
// against the map the last frame published. An empty map = nothing painted
// (hidden layer, nothing selected, not edit+select) = untappable.
export function hitFurnitureRotateHandle(p: Planner, view: View, mm: Vec2):
    { item: Furniture; idx: number } | null {
  const id = p.activeFurnitureId; if (!id) return null;
  const h = furnRotateHandlePx.get(id); if (!h) return null;
  const f = p.floor();
  const idx = f.furniture.findIndex(x => x.id === id);
  if (idx < 0) return null;
  const piece = f.furniture[idx];
  if (piece.locked) return null;   // handles never grab locked items
  const px = mmToPx(view, mm.x, mm.y);
  return Math.hypot(px.x - h.x, px.y - h.y) <= h.r ? { item: piece, idx } : null;
}

export interface FixtureHit { kind: 'light' | 'switch'; idx: number; }
export function hitFixture(p: Planner, mm: Vec2, hitMM: number): FixtureHit | null {
  const f = p.floor();
  let best: FixtureHit | null = null;
  let bd = (hitMM || 300) ** 2;
  const lightsOn = layerVisible(p, 'lights'), switchesOn = layerVisible(p, 'switches');
  for (let i = 0; lightsOn && i < f.lights.length; i++) {
    const l = f.lights[i];
    const d2 = (l.x - mm.x) ** 2 + (l.y - mm.y) ** 2;
    // Fire pits draw a real-scale FIREPIT_SIZE_MM footprint, so the whole basin
    // stays clickable even when the generic hit radius is smaller (the oversized
    // switch-plate idiom just below).
    const r2 = isFirepitKind(lightIconKind(l))
      ? Math.max(bd, (FIREPIT_SIZE_MM / 2) ** 2) : bd;
    if (d2 < r2 && (best === null || d2 < bd)) { bd = d2; best = { kind: 'light', idx: i }; }
  }
  for (let i = 0; switchesOn && i < f.switches.length; i++) {
    const sw = f.switches[i];
    const d2 = (sw.x - mm.x) ** 2 + (sw.y - mm.y) ** 2;
    // Oversized plates stay clickable across their whole face.
    const r2 = Math.max(bd, (switchSize(sw) / 2 + 60) ** 2);
    if (d2 < r2 && (best === null || d2 < bd)) { bd = d2; best = { kind: 'switch', idx: i }; }
  }
  return best;
}

export interface VertOrZoneHit {
  kind: 'vert' | 'zone';
  prefix: ZonePrefix;
  zi: number;
  vi: number;
  startVerts: Vec2[];
}
export function hitVertexOrZone(p: Planner, view: View, mm: Vec2): VertOrZoneHit | null {
  const sa = p.activeSensor(); if (!sa) return null;
  const dpr = window.devicePixelRatio || 1;
  const vHit = Math.max(30, (10 * dpr) / Math.max(view.scale, 1e-9));
  const cHit = Math.max(50, (14 * dpr) / Math.max(view.scale, 1e-9));
  const check = (zoneArr: { vertices: Vec2[] }[], expanded: Set<number>,
                 prefix: ZonePrefix): VertOrZoneHit | null => {
    for (let zi = 0; zi < zoneArr.length; zi++) {
      const z = zoneArr[zi];
      if (!expanded.has(zi) || z.vertices.length === 0) continue;
      const wv = transformVerts(sa, z.vertices);
      for (let vi = 0; vi < wv.length; vi++) {
        if (distMM(mm, wv[vi]) < vHit)
          return { kind: 'vert', prefix, zi, vi, startVerts: z.vertices.map(v => ({ ...v })) };
      }
      if (wv.length >= 3) {
        const c = centroid(wv);
        if (distMM(mm, c) < cHit)
          return { kind: 'zone', prefix, zi, vi: -1, startVerts: z.vertices.map(v => ({ ...v })) };
      }
    }
    return null;
  };
  // An active sensor that was never bound has no live-state slots yet —
  // dereferencing them threw here, which killed EVERY canvas mousedown
  // while such a sensor was selected (the canvas appeared frozen).
  const zl = p.zonesBy[sa.id];
  if (!zl || !p.izExpanded[sa.id] || !p.fzExpanded[sa.id]) return null;
  return check(zl.inclusion, p.izExpanded[sa.id], 'iz') ||
         check(zl.filter,    p.fzExpanded[sa.id], 'fz') ||
         check(zl.polygon ?? [], p.pzExpanded[sa.id] ?? new Set(), 'pz');
}

export interface ObjectHit { oi: number; startObj: Vec2; }
export function hitObject(p: Planner, view: View, mm: Vec2): ObjectHit | null {
  const sa = p.activeSensor(); if (!sa) return null;
  const objs = p.objectsBy[sa.id]; if (!objs) return null;
  const hit = Math.max(150, (25 * (window.devicePixelRatio || 1)) / Math.max(view.scale, 1e-9));
  for (let oi = 0; oi < objs.length; oi++) {
    const o = objs[oi]; if (!o.enabled) continue;
    const wp = localToWorld(sa, o.x, o.y);
    if (distMM(mm, wp) < hit) return { oi, startObj: { x: o.x, y: o.y } };
  }
  return null;
}

export interface ObjectRadiusHit { oi: number; startR: number; startMm: Vec2; }
export function hitObjectRadiusHandle(p: Planner, view: View, mm: Vec2): ObjectRadiusHit | null {
  const sa = p.activeSensor(); if (!sa) return null;
  const objs = p.objectsBy[sa.id]; if (!objs) return null;
  const eo = p.editObject[sa.id];
  if (eo === undefined || eo < 0) return null;
  const o = objs[eo]; if (!o?.enabled) return null;
  const wp = localToWorld(sa, o.x + o.radius, o.y);
  const hit = Math.max(100, (15 * (window.devicePixelRatio || 1)) / Math.max(view.scale, 1e-9));
  return distMM(mm, wp) < hit ? { oi: eo, startR: o.radius, startMm: mm } : null;
}

// Doors + windows are only hittable while the `openings` layer is visible
// (absent = on) — invisible geometry must never capture input (the same rule
// zonesInteractive / groundInteractive enforce in canvas-interact, and the same
// semantics the 3D side gets from `_doorGroup.visible` gating the raycast
// roots). Gated HERE rather than at the ~10 call sites so the mousedown, cursor,
// click and kiosk paths can't drift apart.
export function openingsVisible(p: Planner): boolean {
  return p.store.layers2d?.openings !== false;
}

export function hitDoor(p: Planner, view: View, mm: Vec2): { door: Door; idx: number } | null {
  if (!openingsVisible(p)) return null;
  const f = p.floor();
  const tol = Math.max(80, (10 * (window.devicePixelRatio || 1)) / Math.max(view.scale, 1e-9));
  for (let i = f.doors.length - 1; i >= 0; i--) {
    const d = f.doors[i];
    // The CLOSED span is ALWAYS a valid target — an open door draws a dashed
    // hint along it, and clicking where the door BELONGS is how you shut it
    // (user-reported: an open swung panel left no obvious close affordance).
    // For a closed door this is the live panel, so nothing changes.
    const closed = doorEndpoint(d);
    if (pointToSeg(mm.x, mm.y, d.x, d.y, closed.x, closed.y) < tol)
      return { door: d, idx: i };
    // Openness resolves through the SAME one resolver the drawer uses
    // (`effectiveState` → `doorOpenFraction`), so an unbound door driven by
    // `localState` and a cover reporting a partial position both put their
    // swung panel where it is DRAWN — and therefore where it is hittable.
    // Reading `states[entity_id]` raw here bypassed both.
    const frac = doorOpenFraction(p.effectiveState(d));
    const isOpen = frac > 0.02;
    if (!isOpen) continue;
    const kind = d.kind ?? 'swing';
    if (isDoubleLeafDoorKind(kind)) {
      // Two half-width leaves swung to the same side: A about (x, y) at canvas
      // −90°, B about the span endpoint at +90° off its (rotation+180) closed
      // direction — mirrors the 3D leaves and the 2D arcs. The 2D leaves are
      // drawn at the PARTIAL angle (±90·frac), so the hit follows the glyph.
      const fr = Math.min(1, Math.max(0, frac));
      const a = doorEndpoint({ x: d.x, y: d.y, w: d.w / 2, rotation: d.rotation }, -90 * fr);
      if (pointToSeg(mm.x, mm.y, d.x, d.y, a.x, a.y) < tol) return { door: d, idx: i };
      const b = doorEndpoint({ x: closed.x, y: closed.y, w: d.w / 2, rotation: d.rotation + 180 }, +90 * fr);
      if (pointToSeg(mm.x, mm.y, closed.x, closed.y, b.x, b.y) < tol) return { door: d, idx: i };
    } else if (kind === 'swing' || kind === 'gate') {
      const end = doorEndpoint(d, doorOpenDeltaDeg(d));
      if (pointToSeg(mm.x, mm.y, d.x, d.y, end.x, end.y) < tol) return { door: d, idx: i };
    }
    // Sliding family + garage: the panel only ever travels along (or retracts
    // out of) the span, so the closed-span test above already covers them.
  }
  return null;
}

// The small padlock glyph near a door's hinge (drawn at screen offset
// (-9, -11) dpr from the hinge, for EVERY kind incl. garage). Only clickable
// when the door carries a lock binding (bound lockEntity OR unbound
// lockLocalState). Wins over the door-panel hit within its small radius so a
// lock toggle doesn't also open the door.
export function hitDoorLock(p: Planner, view: View, mm: Vec2): { door: Door; idx: number } | null {
  if (!openingsVisible(p)) return null;
  const f = p.floor();
  const dpr = window.devicePixelRatio || 1;
  const tol = Math.max(60, (11 * dpr) / Math.max(view.scale, 1e-9));
  for (let i = f.doors.length - 1; i >= 0; i--) {
    const d = f.doors[i];
    if (!d.lockEntity && !d.lockLocalState) continue;
    // Display-only locks are passive indicators: drop them from hit-testing so
    // the padlock loses its click-priority over the door panel (clicks fall
    // through to open/close) and the hover cursor stays 'grab', not 'pointer'.
    if (d.lockControl === 'display') continue;
    // Screen +Y is world −Y, so the (-9, -11) px screen offset is (−9, +11) px world.
    const cx = d.x - (9 * dpr) / Math.max(view.scale, 1e-9);
    const cy = d.y + (11 * dpr) / Math.max(view.scale, 1e-9);
    if (Math.hypot(mm.x - cx, mm.y - cy) < tol) return { door: d, idx: i };
  }
  return null;
}

export function hitDoorEnd(p: Planner, view: View, mm: Vec2): { door: Door; idx: number } | null {
  if (!openingsVisible(p)) return null;
  const f = p.floor();
  const dpr = window.devicePixelRatio || 1;
  const tol = Math.max(80, (10 * dpr) / Math.max(view.scale, 1e-9));
  for (let i = f.doors.length - 1; i >= 0; i--) {
    const d = f.doors[i];
    if (d.locked) continue;  // no rotate anchor on locked doors
    // Only the single swung kinds move their handle with the panel; every other
    // kind (garage / sliding family / double / french) draws it at the CLOSED
    // span endpoint, so the hit target must follow the glyph.
    const swings = (d.kind ?? 'swing') === 'swing' || d.kind === 'gate';
    // Same one-resolver rule as hitDoor: localState + partial cover positions.
    const isOpen = swings && doorOpenFraction(p.effectiveState(d)) > 0.02;
    const end = doorEndpoint(d, isOpen ? doorOpenDeltaDeg(d) : 0);
    if (distMM(end, mm) < tol) return { door: d, idx: i };
  }
  return null;
}

export function hitWindow(p: Planner, view: View, mm: Vec2): { win: WindowType; idx: number } | null {
  if (!openingsVisible(p)) return null;
  const f = p.floor();
  const tol = Math.max(80, (10 * (window.devicePixelRatio || 1)) / Math.max(view.scale, 1e-9));
  for (let i = f.windows.length - 1; i >= 0; i--) {
    const w = f.windows[i];
    const ends = windowEndpoints(w);
    if (pointToSeg(mm.x, mm.y, ends.a.x, ends.a.y, ends.b.x, ends.b.y) < tol)
      return { win: w, idx: i };
  }
  return null;
}

// The interior curtain tick → open/close the drapes. The clickable band IS the
// painted band: `curtainTickPx` (canvas-render) is the single geometry source
// for both, and it already excludes curtain-less + bay windows. Tested in SCREEN
// px (the tick is a fixed px offset off the span, so a world-mm tolerance would
// drift with zoom); the caller runs this BEFORE `hitWindow` — the door-lock
// priority — but AFTER `hitWindowEnd`, so the rotate handles at the span ends
// stay reachable on a curtained window (the band passes within a few px of them).
export function hitWindowCurtain(p: Planner, view: View, mm: Vec2):
    { win: WindowType; idx: number } | null {
  if (!openingsVisible(p)) return null;
  const f = p.floor();
  const dpr = window.devicePixelRatio || 1;
  const tol = CURTAIN_TICK_TOL_PX * dpr;
  const at = mmToPx(view, mm.x, mm.y);
  for (let i = f.windows.length - 1; i >= 0; i--) {
    const w = f.windows[i];
    const tick = curtainTickPx(view, w);
    if (!tick) continue;
    if (pointToSeg(at.x, at.y, tick.ax, tick.ay, tick.bx, tick.by) < tol)
      return { win: w, idx: i };
  }
  return null;
}

export function hitWindowEnd(p: Planner, view: View, mm: Vec2):
    { win: WindowType; idx: number; end: 'a' | 'b' } | null {
  if (!openingsVisible(p)) return null;
  const f = p.floor();
  const dpr = window.devicePixelRatio || 1;
  const tol = Math.max(80, (10 * dpr) / Math.max(view.scale, 1e-9));
  for (let i = f.windows.length - 1; i >= 0; i--) {
    const w = f.windows[i];
    if (w.locked) continue;  // no rotate anchors on locked windows
    const ends = windowEndpoints(w);
    if (distMM(ends.a, mm) < tol) return { win: w, idx: i, end: 'a' };
    if (distMM(ends.b, mm) < tol) return { win: w, idx: i, end: 'b' };
  }
  return null;
}

export function hitMotionSensor(p: Planner, view: View, mm: Vec2): MotionSensor | null {
  if (!layerVisible(p, 'motion')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  for (let i = f.motionSensors.length - 1; i >= 0; i--) {
    if (distMM(f.motionSensors[i], mm) < h) return f.motionSensors[i];
  }
  return null;
}

export function hitBleProxy(p: Planner, view: View, mm: Vec2): BleProxy | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.bleProxies ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].hidden) continue;
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

export function hitAlarmPanel(p: Planner, view: View, mm: Vec2): AlarmPanel | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.alarmPanels ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

export function hitCalendarPanel(p: Planner, view: View, mm: Vec2): CalendarPanel | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.calendarPanels ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

export function hitThermostat(p: Planner, view: View, mm: Vec2): ThermostatFixture | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.thermostats ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

export function hitValve(p: Planner, view: View, mm: Vec2): ValveFixture | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.8;
  const list = f.valves ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

// Sprinkler head — point-in-circle on the head position (small radius, free
// placement). The running spray wedge is NOT clickable (clicking toggles the
// head, not the water). A fixed-mm floor keeps a tiny head clickable when zoomed out.
export function hitSprinklerZone(p: Planner, view: View, mm: Vec2): SprinklerZone | null {
  if (!layerVisible(p, 'ground')) return null;
  const f = p.floor();
  const h = Math.max(hitPx(view) * 1.2, SPRINKLER_DEFAULTS.hitRadiusMm);
  const list = f.sprinklerZones ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

// Flagpole — point-in-circle on the base (free placement, small hit radius).
export function hitFlagpole(p: Planner, view: View, mm: Vec2): FlagpoleFixture | null {
  if (!layerVisible(p, 'furniture')) return null;
  const f = p.floor();
  const h = Math.max(hitPx(view) * 1.3, FLAGPOLE_DEFAULTS.hitRadiusMm);
  const list = f.flagpoles ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].hidden) continue;
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

// Solar panel — point-in-circle on the pedestal base (free placement). The
// tilting array itself is non-interactive; the base is the handle.
export function hitSolarPanel(p: Planner, view: View, mm: Vec2): SolarPanel | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = Math.max(hitPx(view) * 1.3, SOLAR_DEFAULTS.hitRadiusMm);
  const list = f.solarPanels ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].hidden) continue;
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

export function hitPlug(p: Planner, view: View, mm: Vec2): PlugFixture | null {
  if (!layerVisible(p, 'switches')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.plugs ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

export function hitActionButton(p: Planner, view: View, mm: Vec2): ActionButton | null {
  if (!layerVisible(p, 'switches')) return null;
  const f = p.floor();
  const list = f.actionButtons ?? [];
  const fallback = hitPx(view) * 1.6;
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i];
    if (b.hidden) continue;
    // Square plate test against the half-extent (px) drawn last frame; falls back
    // to a radius before the first draw.
    const half = actionButtonHalfPx.get(b.id);
    if (half != null) {
      const pad = 4 * (window.devicePixelRatio || 1);
      const dxPx = Math.abs(mm.x - b.x) * view.scale;
      const dyPx = Math.abs(mm.y - b.y) * view.scale;
      if (dxPx < half + pad && dyPx < half + pad) return b;
    } else if (distMM(b, mm) < fallback) return b;
  }
  return null;
}

export function hitSafetySensor(p: Planner, view: View, mm: Vec2): SafetySensor | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.safetySensors ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

export function hitAlertBeacon(p: Planner, view: View, mm: Vec2): AlertBeacon | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.alertBeacons ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].hidden) continue;
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

// Robot fixtures: hit either the DOCK (x,y — the fixture / drag anchor) or the
// live robot body (Planner.robotStates position — moves), so a click lands on
// whichever the user aimed at.
export function hitRobot(p: Planner, view: View, mm: Vec2): RobotFixture | null {
  // Hidden = untappable (the openingsVisible rule): the `robots` layer gates the
  // 2D draw, so a hidden dock/puck must not capture clicks either. 3D gets the
  // same for free — the raycast roots only include VISIBLE groups.
  if (p.store.layers2d?.robots === false) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.6;
  const list = f.robots ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    const kind = r.kind === 'mower' ? 'mower' : 'vacuum';
    const dk = kind === 'mower' ? ROBOT_DEFAULTS.mower : ROBOT_DEFAULTS.vacuum;
    // DOCK: the drawn footprint is a ROTATED rectangle (RobotFixture.rotation is
    // screen-CW degrees, the furniture convention), so test it in the dock-local
    // frame — a turned dock is grabbable exactly where it draws. The legacy
    // centre-proximity circle stays as the grab tolerance, so this is a strict
    // superset of the old behaviour and rotation 0 reduces to the AABB.
    const dl = furnitureWorldToLocal(r.rotation, mm.x - r.x, mm.y - r.y);
    if (Math.abs(dl.x) < dk.dockW / 2 && Math.abs(dl.y) < dk.dockD / 2) return r;
    if (distMM(r, mm) < h) return r;
    const rs = p.robotStates[r.id];
    if (!rs) continue;
    if (kind === 'mower') {
      // BODY: the mower draws as a rotated bodyW × bodyD box aimed along its
      // live plan heading (the 2D twin of the 3D box rig). furnitureWorldToLocal
      // rotates a world delta by the NEGATIVE of its screen-CW degree argument,
      // so feeding −heading gives the heading-aligned frame (local +x = forward
      // along bodyD, local +y = across along bodyW). The legacy centre circle
      // below still supplies the grab tolerance.
      const bl = furnitureWorldToLocal(-rs.heading * 180 / Math.PI, mm.x - rs.x, mm.y - rs.y);
      if (Math.abs(bl.x) < ROBOT_DEFAULTS.mower.bodyD / 2
       && Math.abs(bl.y) < ROBOT_DEFAULTS.mower.bodyW / 2) return r;
    }
    if (Math.hypot(rs.x - mm.x, rs.y - mm.y) < h) return r;   // vacuum puck / tolerance
  }
  return null;
}

// Which live aircraft (if any) sits under the world point. LOW priority — the
// callers run this AFTER every fixture hit, so a dart drifting over a lamp never
// swallows the lamp's click. Reads the positions drawFlights published last
// frame (the envChipHalfPx idiom: world anchor + screen-px radius); the map is
// cleared every frame in drawAll, so a hidden `flights` layer is untappable and
// a stale aircraft cannot be picked. Nearest dart wins.
export function hitFlight(p: Planner, view: View, mm: Vec2): string | null {
  if (!p.store.flights?.enabled) return null;
  if (flightHitPx.size === 0) return null;
  const pad = 3 * (window.devicePixelRatio || 1);
  let best: string | null = null, bestD = Infinity;
  for (const [hex, t] of flightHitPx) {
    const d = distMM(t, mm);
    if (d < (t.rPx + pad) / Math.max(view.scale, 1e-9) && d < bestD) { bestD = d; best = hex; }
  }
  return best;
}

export function hitCamera(p: Planner, view: View, mm: Vec2): CameraFixture | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.cameras ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].hidden) continue;
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

// Orange rotate handle for the active camera (mirrors the motion-sensor handle).
export function hitCameraRotateHandle(p: Planner, view: View, mm: Vec2): CameraFixture | null {
  if (!layerVisible(p, 'sensors')) return null;
  const id = p.activeCameraId; if (!id) return null;
  const c = (p.floor().cameras ?? []).find(x => x.id === id);
  if (!c || c.locked) return null;
  const dpr = window.devicePixelRatio || 1;
  const rPx = 28 * dpr;
  const t = (c.rotation || 0) * Math.PI / 180;
  const hx = c.x + Math.sin(t) * rPx / view.scale;
  const hy = c.y + Math.cos(t) * rPx / view.scale;
  return distMM({ x: hx, y: hy }, mm) < hitPx(view) ? c : null;
}

// Projector fixture hit (small point fixture, like a BLE proxy / camera body).
export function hitProjector(p: Planner, view: View, mm: Vec2): ProjectorFixture | null {
  if (!layerVisible(p, 'sensors')) return null;
  const f = p.floor();
  const h = hitPx(view) * 1.4;
  const list = f.projectors ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].hidden) continue;
    if (distMM(list[i], mm) < h) return list[i];
  }
  return null;
}

// A presence zone is hit when the point is inside its polygon (respect hidden).
export function hitPresenceZone(p: Planner, view: View, mm: Vec2): PresenceZone | null {
  void view;
  const list = p.floor().presenceZones ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const z = list[i];
    if (z.hidden) continue;
    if (z.points.length >= 3 && pointInPolygon(mm.x, mm.y, z.points)) return z;
  }
  return null;
}

// A draggable vertex handle of the ACTIVE presence zone (mirrors wall-vertex
// editing — vertices are world-mm like wall points). Returns the zone + index.
export function hitPresenceZoneVertex(p: Planner, view: View, mm: Vec2): { zone: PresenceZone; idx: number } | null {
  const id = p.activePZoneId; if (!id) return null;
  const z = (p.floor().presenceZones ?? []).find(x => x.id === id);
  if (!z || z.locked || z.hidden) return null;
  const h = hitPx(view);
  for (let i = 0; i < z.points.length; i++) {
    if (distMM(z.points[i], mm) < h) return { zone: z, idx: i };
  }
  return null;
}

// A ground area is hit when the point is inside its polygon (respect hidden).
// Mirrors hitPresenceZone.
export function hitGroundArea(p: Planner, view: View, mm: Vec2): import('./types.js').GroundArea | null {
  void view;
  const list = p.floor().groundAreas ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const g = list[i];
    if (g.hidden) continue;
    if (g.points.length >= 3 && pointInPolygon(mm.x, mm.y, g.points)) return g;
  }
  return null;
}

// A draggable vertex handle of the ACTIVE ground area. Mirrors hitPresenceZoneVertex.
export function hitGroundAreaVertex(p: Planner, view: View, mm: Vec2): { area: import('./types.js').GroundArea; idx: number } | null {
  const id = p.activeGroundAreaId; if (!id) return null;
  const g = (p.floor().groundAreas ?? []).find(x => x.id === id);
  if (!g || g.locked || g.hidden) return null;
  if (g.path) return null;   // path-backed: centerline handles (hitPathVertex) replace raw verts
  const h = hitPx(view);
  for (let i = 0; i < g.points.length; i++) {
    if (distMM(g.points[i], mm) < h) return { area: g, idx: i };
  }
  return null;
}

// A draggable CENTERLINE handle of the ACTIVE path-backed ground area (T4). When
// a ground area has a `path`, its raw polygon vertices are NOT draggable (pinned
// decision 3) — the centerline handles replace them.
export function hitPathVertex(p: Planner, view: View, mm: Vec2): { area: import('./types.js').GroundArea; idx: number } | null {
  const id = p.activeGroundAreaId; if (!id) return null;
  const g = (p.floor().groundAreas ?? []).find(x => x.id === id);
  if (!g || g.locked || g.hidden || !g.path) return null;
  const h = hitPx(view);
  for (let i = 0; i < g.path.centerline.length; i++) {
    if (distMM(g.path.centerline[i], mm) < h) return { area: g, idx: i };
  }
  return null;
}

// A pool is hit when the point is inside its polygon (respect hidden). Mirrors
// hitGroundArea. Low priority — called after all item hits (paint never swallows
// fixture clicks).
export function hitPool(p: Planner, view: View, mm: Vec2): import('./types.js').Pool | null {
  void view;
  const list = p.floor().pools ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const pl = list[i];
    if (pl.hidden) continue;
    if (pl.points.length >= 3 && pointInPolygon(mm.x, mm.y, pl.points)) return pl;
  }
  return null;
}

// A draggable vertex handle of the ACTIVE pool. Mirrors hitGroundAreaVertex.
export function hitPoolVertex(p: Planner, view: View, mm: Vec2): { pool: import('./types.js').Pool; idx: number } | null {
  const id = p.activePoolId; if (!id) return null;
  const pl = (p.floor().pools ?? []).find(x => x.id === id);
  if (!pl || pl.locked || pl.hidden) return null;
  const h = hitPx(view);
  for (let i = 0; i < pl.points.length; i++) {
    if (distMM(pl.points[i], mm) < h) return { pool: pl, idx: i };
  }
  return null;
}

// A void area is hit when the point is inside its polygon (respect hidden).
// Mirrors hitGroundArea. Low priority — called after all item hits.
export function hitVoidArea(p: Planner, view: View, mm: Vec2): import('./types.js').VoidArea | null {
  void view;
  const list = p.floor().voidAreas ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const vd = list[i];
    if (vd.hidden) continue;
    if (vd.points.length >= 3 && pointInPolygon(mm.x, mm.y, vd.points)) return vd;
  }
  return null;
}

// A draggable vertex handle of the ACTIVE void area. Mirrors hitGroundAreaVertex.
export function hitVoidAreaVertex(p: Planner, view: View, mm: Vec2): { area: import('./types.js').VoidArea; idx: number } | null {
  const id = p.activeVoidAreaId; if (!id) return null;
  const vd = (p.floor().voidAreas ?? []).find(x => x.id === id);
  if (!vd || vd.locked || vd.hidden) return null;
  const h = hitPx(view);
  for (let i = 0; i < vd.points.length; i++) {
    if (distMM(vd.points[i], mm) < h) return { area: vd, idx: i };
  }
  return null;
}

// --- Midpoint vertex-INSERT handle hits --------------------------------------
// Each of these mirrors the matching real-vertex hit test and MUST be run AFTER
// it in the mousedown chain: an existing vertex inside its own radius always
// wins over a nearby midpoint (they can only compete on short edges, which the
// draw-side minimum-length filter already declutters). The hit radius is
// deliberately smaller than the real handles' for the same reason.
const INSERT_HIT_FACTOR = 0.7;

export interface InsertHit { idx: number; x: number; y: number }

function insertHitIn(pts: Vec2[], closed: boolean, view: View, mm: Vec2): InsertHit | null {
  const h = hitPx(view) * INSERT_HIT_FACTOR;
  for (const cand of midpointHandles(pts, closed, insertHandleMinLenMm(view))) {
    if (distMM(cand, mm) < h) return cand;
  }
  return null;
}

// Wall midpoint (OPEN polyline: N points → N−1 handles). Walls have no active
// selection, so every unlocked wall exposes handles, exactly like its vertex
// anchors. Walls have no vertex cap.
export function hitWallVertInsert(p: Planner, view: View, mm: Vec2): { wall: Wall; at: InsertHit } | null {
  if (!insertHandlesEnabled(p)) return null;
  if (!layerVisible(p, 'walls')) return null;
  for (const w of p.floor().walls) {
    if (w.locked) continue;
    const at = insertHitIn(w.points, false, view, mm);
    if (at) return { wall: w, at };
  }
  return null;
}

export function hitPresenceZoneVertexInsert(p: Planner, view: View, mm: Vec2): { zone: PresenceZone; at: InsertHit } | null {
  if (!insertHandlesEnabled(p)) return null;
  const id = p.activePZoneId; if (!id) return null;
  const z = (p.floor().presenceZones ?? []).find(x => x.id === id);
  if (!z || z.locked || z.hidden || z.points.length >= POLY_CAPS.pzone) return null;
  const at = insertHitIn(z.points, true, view, mm);
  return at ? { zone: z, at } : null;
}

export function hitGroundAreaVertexInsert(p: Planner, view: View, mm: Vec2): { area: import('./types.js').GroundArea; at: InsertHit } | null {
  if (!insertHandlesEnabled(p)) return null;
  const id = p.activeGroundAreaId; if (!id) return null;
  const g = (p.floor().groundAreas ?? []).find(x => x.id === id);
  if (!g || g.locked || g.hidden || g.path) return null;   // path-backed → hitPathVertexInsert
  if (g.points.length >= POLY_CAPS.ground) return null;
  const at = insertHitIn(g.points, true, view, mm);
  return at ? { area: g, at } : null;
}

// Path-backed ground areas insert into the CENTERLINE (an OPEN polyline) — the
// derived ribbon polygon is regenerated from it (pinned decision 3).
export function hitPathVertexInsert(p: Planner, view: View, mm: Vec2): { area: import('./types.js').GroundArea; at: InsertHit } | null {
  if (!insertHandlesEnabled(p)) return null;
  const id = p.activeGroundAreaId; if (!id) return null;
  const g = (p.floor().groundAreas ?? []).find(x => x.id === id);
  if (!g || g.locked || g.hidden || !g.path) return null;
  if (g.path.centerline.length >= POLY_CAPS.path) return null;
  const at = insertHitIn(g.path.centerline, false, view, mm);
  return at ? { area: g, at } : null;
}

export function hitPoolVertexInsert(p: Planner, view: View, mm: Vec2): { pool: import('./types.js').Pool; at: InsertHit } | null {
  if (!insertHandlesEnabled(p)) return null;
  const id = p.activePoolId; if (!id) return null;
  const pl = (p.floor().pools ?? []).find(x => x.id === id);
  if (!pl || pl.locked || pl.hidden || pl.points.length >= POLY_CAPS.pool) return null;
  const at = insertHitIn(pl.points, true, view, mm);
  return at ? { pool: pl, at } : null;
}

export function hitVoidAreaVertexInsert(p: Planner, view: View, mm: Vec2): { area: import('./types.js').VoidArea; at: InsertHit } | null {
  if (!insertHandlesEnabled(p)) return null;
  const id = p.activeVoidAreaId; if (!id) return null;
  const vd = (p.floor().voidAreas ?? []).find(x => x.id === id);
  if (!vd || vd.locked || vd.hidden || vd.points.length >= POLY_CAPS.void) return null;
  const at = insertHitIn(vd.points, true, view, mm);
  return at ? { area: vd, at } : null;
}

// A room's NAME LABEL, as a rect around the room's anchor sized from the px
// extents the last frame published. An empty map (labels layer hidden, or the
// floor has no rooms) means no hits — that is the layer gate. Rooms carry no
// `locked` flag, so there is nothing to refuse. Topmost-first.
export function hitRoomLabel(p: Planner, view: View, mm: Vec2): { room: import('./types.js').Room } | null {
  const rooms = p.floor().rooms ?? [];
  for (let i = rooms.length - 1; i >= 0; i--) {
    const rm = rooms[i];
    const ext = roomLabelHalfPx.get(rm.id);
    if (!ext) continue;
    const hw = ext.w / Math.max(view.scale, 1e-9);
    const hh = ext.h / Math.max(view.scale, 1e-9);
    if (Math.abs(mm.x - rm.anchor.x) <= hw && Math.abs(mm.y - rm.anchor.y) <= hh) return { room: rm };
  }
  return null;
}

// Geo landmark pin (store-level, drawn on every floor). Landmarks are NOT
// canvas-draggable — this exists purely so Alt+click IDENTIFY can name one and
// jump to its GPS/Geo row. Same layer gate + `hidden` skip the painter uses.
export function hitGeoLandmark(p: Planner, view: View, mm: Vec2):
    { id: string } | null {
  if (p.store.layers2d?.geo === false) return null;
  const list = p.geoLandmarks();
  const h = hitPx(view) * 1.2;
  for (let i = list.length - 1; i >= 0; i--) {
    const lm = list[i];
    if (lm.hidden) continue;
    if (distMM(lm, mm) < h) return { id: lm.id };
  }
  return null;
}

// A draggable ruler ENDPOINT handle (only POINT ends are draggable; object-
// anchored ends track their item). Highest ruler priority — small explicit
// targets. Locked rulers expose no handles.
export function hitRulerEnd(p: Planner, view: View, mm: Vec2): { ruler: Ruler; end: 'a' | 'b' } | null {
  const list = p.floor().rulers ?? [];
  const h = hitPx(view);
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (r.locked) continue;
    if (r.b.kind === 'point' && distMM(r.b, mm) < h) return { ruler: r, end: 'b' };
    if (r.a.kind === 'point' && distMM(r.a, mm) < h) return { ruler: r, end: 'a' };
  }
  return null;
}

// A ruler BODY hit — near the resolved measurement line. Broken rulers (an
// object end was deleted → null resolve) have no line and aren't body-hittable
// (select via the endpoint handle / sidebar instead).
export function hitRulerBody(p: Planner, view: View, mm: Vec2): Ruler | null {
  const f = p.floor();
  const list = f.rulers ?? [];
  const tol = Math.max(150, hitPx(view) * 0.6);
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    const res = resolveRulerEnds(r, f);
    if (!res) continue;
    if (pointToSeg(mm.x, mm.y, res.ax, res.ay, res.bx, res.by) < tol) return r;
  }
  return null;
}

export function hitEnvSensor(p: Planner, view: View, mm: Vec2): EnvSensor | null {
  if (!layerVisible(p, 'env')) return null;
  const f = p.floor();
  const fallback = hitPx(view) * 2;
  for (let i = f.envSensors.length - 1; i >= 0; i--) {
    const e = f.envSensors[i];
    // Rect test against the chip actually drawn last frame (px extents from
    // canvas-render); falls back to a radius before the first draw.
    const half = envChipHalfPx.get(e.id);
    if (half) {
      const pad = 4 * (window.devicePixelRatio || 1);
      const dxPx = Math.abs(mm.x - e.x) * view.scale;
      const dyPx = Math.abs(mm.y - e.y) * view.scale;
      if (dxPx < half.w + pad && dyPx < half.h + pad) return e;
    } else if (distMM(e, mm) < fallback) return e;
  }
  return null;
}

export function hitInfoCard(p: Planner, view: View, mm: Vec2): InfoCard | null {
  if (!layerVisible(p, 'info')) return null;
  const f = p.floor();
  const list = f.infoCards ?? [];
  const fallback = hitPx(view) * 2;
  for (let i = list.length - 1; i >= 0; i--) {
    const ic = list[i];
    if (ic.hidden) continue;
    // Rect test against the chip drawn last frame (px extents from canvas-render);
    // falls back to a radius before the first draw.
    const half = infoCardHalfPx.get(ic.id);
    if (half) {
      const pad = 4 * (window.devicePixelRatio || 1);
      const dxPx = Math.abs(mm.x - ic.x) * view.scale;
      const dyPx = Math.abs(mm.y - ic.y) * view.scale;
      if (dxPx < half.w + pad && dyPx < half.h + pad) return ic;
    } else if (distMM(ic, mm) < fallback) return ic;
  }
  return null;
}

// Orange dot on the selected chip's right edge — drag to scale the chip.
export function hitEnvResizeHandle(p: Planner, view: View, mm: Vec2): EnvSensor | null {
  if (!layerVisible(p, 'env')) return null;
  const id = p.activeEnvId; if (!id) return null;
  const e = p.floor().envSensors.find(x => x.id === id);
  if (!e || e.locked) return null;
  const half = envChipHalfPx.get(e.id);
  if (!half) return null;
  const dpr = window.devicePixelRatio || 1;
  const hx = e.x + (half.w + 6 * dpr) / view.scale;
  return distMM({ x: hx, y: e.y }, mm) < hitPx(view) ? e : null;
}

export function hitMotionRotateHandle(p: Planner, view: View, mm: Vec2): MotionSensor | null {
  if (!layerVisible(p, 'motion')) return null;
  const id = p.activeMotionId; if (!id) return null;
  const m = p.floor().motionSensors.find(x => x.id === id);
  if (!m || m.fov >= 359.99 || m.locked) return null;
  const dpr = window.devicePixelRatio || 1;
  const rPx = 28 * dpr;
  const t = (m.heading || 0) * Math.PI / 180;
  const hx = m.x + Math.sin(t) * rPx / view.scale;
  const hy = m.y + Math.cos(t) * rPx / view.scale;
  return distMM({ x: hx, y: hy }, mm) < hitPx(view) ? m : null;
}

export function bgEditable(p: Planner): BgImage | null {
  // Hidden `bg` layer = the image isn't drawn, so its body/corners must not grab
  // a press either (the layer-gate rule above).
  if (!layerVisible(p, 'bg')) return null;
  const bg = p.floor().bg;
  return (bg && bg.visible !== false && bg.dataUrl && !bg.locked) ? bg : null;
}

export interface BgCornerHit { sx: number; sy: number; }
export function hitBgCorner(p: Planner, view: View, mm: Vec2): BgCornerHit | null {
  const bg = bgEditable(p); if (!bg) return null;
  const hit = Math.max(80, (12 * (window.devicePixelRatio || 1)) / Math.max(view.scale, 1e-9));
  const signs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sy] of signs) {
    const wp = bgLocalToWorld(bg, sx * bg.w / 2, sy * bg.h / 2);
    if (distMM(mm, wp) < hit) return { sx, sy };
  }
  return null;
}

export function hitBgBody(p: Planner, mm: Vec2): BgImage | null {
  const bg = bgEditable(p); if (!bg) return null;
  const lp = bgWorldToLocal(bg, mm.x, mm.y);
  return (Math.abs(lp.x) <= bg.w / 2 && Math.abs(lp.y) <= bg.h / 2) ? bg : null;
}
