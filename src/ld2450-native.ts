// ESPHome's BUILT-IN ld2450 component: target `xy` text sensors, on-device
// polygon zones and the `xy_unfiltered` button (all since ESPHome 2026.11).
//
// PURE, types-only imports. Formats mirror esphome/components/ld2450
// (text.py POLYGON_PATTERN, polygon.h limits, update_target_xy_):
//   sensor.<dev>_target_N_xy      "x,y" (whole mm) | "NA" (no target)
//   text.<dev>_<zone>             "x,y;x,y;…" (3–23 points) | "" (zone off)
//   binary_sensor.<dev>_<zone>…   presence, evaluated on the device at 10 Hz
//   button.<dev>_xy_unfiltered    each press = 10 s of unthrottled `xy`
//
// Every coordinate here is in the radar's RAW frame. Diorama's own firmware
// zones (`iz` / `fz`) are up to 8 `number.*` pairs per polygon and live in
// sensor-discovery.ts; `pz` is the prefix for these.
import type { HassState, PolygonZoneRef, Vec2, Zone, ZonePrefix, ZonesLive } from './types.js';

export const POLYGON_MIN_POINTS = 3;
export const POLYGON_MAX_POINTS = 23;
export const POLYGON_X_LIMIT = 4860;
export const POLYGON_Y_MAX = 7560;

// How often to re-press `xy_unfiltered` while full rate is wanted. The device
// stays unfiltered for 10 s per press, so one missed press leaves no gap.
export const FAST_XY_PRESS_MS = 4000;

// One target's `xy` state. null = no position (NA, unknown, unavailable, or
// anything a user filter turned it into).
export function parseTargetXY(state: string | null | undefined): Vec2 | null {
  const m = /^\s*(-?\d{1,5})\s*,\s*(-?\d{1,5})\s*$/.exec(state ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

// A polygon zone's text state. [] = empty (zone off); null = not a polygon
// (unknown / unavailable / garbage), which must never be read as "off".
export function parsePolygonText(state: string | null | undefined): Vec2[] | null {
  if (typeof state !== 'string') return null;
  const t = state.trim();
  if (t === '') return [];
  const out: Vec2[] = [];
  for (const part of t.replace(/;\s*$/, '').split(';')) {
    const v = parseTargetXY(part);
    if (!v) return null;
    out.push(v);
  }
  return out.length >= POLYGON_MIN_POINTS ? out : null;
}

// The canonical text the device stores and publishes back.
export function formatPolygonText(verts: readonly Vec2[]): string {
  return verts.map(v => `${v.x},${v.y}`).join(';');
}

// Whole mm inside the range the device accepts — it rejects the WHOLE polygon
// for one point outside — with repeated points and anything past the 23rd dropped.
export function fitPolygonToDevice(verts: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const v of verts) {
    if (!isFinite(v.x) || !isFinite(v.y)) continue;
    // `+ 0` turns -0 into 0
    const x = Math.max(-POLYGON_X_LIMIT, Math.min(POLYGON_X_LIMIT, Math.round(v.x))) + 0;
    const y = Math.max(0, Math.min(POLYGON_Y_MAX, Math.round(v.y))) + 0;
    const last = out[out.length - 1];
    if (last && last.x === x && last.y === y) continue;
    out.push({ x, y });
  }
  while (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
  return out.slice(0, POLYGON_MAX_POINTS);
}

// A radar mounted upside down reports left and right swapped. Its own inverse.
export function mirrorX(verts: readonly Vec2[], on: boolean): Vec2[] {
  return verts.map(v => ({ x: on ? 0 - v.x : v.x, y: v.y }));
}

// Is this `text.*` entity an ld2450 polygon zone? Told from other text entities
// by the length limit and the shape of the validation pattern HA publishes.
export function isPolygonZoneEntity(id: string, st: HassState | undefined): boolean {
  if (!st || !id.startsWith('text.')) return false;
  const a = st.attributes as Record<string, unknown>;
  const pat = a?.pattern;
  return Number(a?.max) === 255 && typeof pat === 'string'
    && /-\?\\d\{1,4\} \*, \*-?\??\\d\{1,4\}/.test(pat) && pat.includes(';');
}

const NOISE = new Set(['zone', 'zones', 'polygon', 'occupied', 'occupancy', 'presence',
                       'present', 'area', 'sensor', 'the', 'in']);

// Entity-id tail after the device slug: `text.den_couch_zone_polygon` → "couch_zone_polygon".
function tail(id: string, prefix: string): string {
  const name = id.slice(id.indexOf('.') + 1);
  return name.startsWith(prefix + '_') ? name.slice(prefix.length + 1) : name;
}

export function polygonZoneName(id: string, prefix: string): string {
  const t = tail(id, prefix).replace(/_polygon$/, '') || 'zone';
  return t.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// Find a device's polygon zones among its entities and pair each with its
// presence sensor. ESPHome gives every zone exactly one but publishes no link,
// so they are matched on the words left after dropping "zone" / "occupied" /
// …: identical words first, then the largest overlap. A tie stays unpaired —
// a wrong pairing would light up the wrong zone.
export function findPolygonZones(states: Record<string, HassState>, ids: readonly string[],
                                 prefix: string): PolygonZoneRef[] {
  const textIds = ids.filter(id => isPolygonZoneEntity(id, states[id])).sort();
  if (!textIds.length) return [];
  const words = (id: string): Set<string> =>
    new Set(tail(id, prefix).split('_').filter(w => w && !NOISE.has(w)));
  const cands = ids
    .filter(id => id.startsWith('binary_sensor.')
      && states[id]?.attributes?.device_class === 'occupancy')
    .map(id => ({ id, w: words(id) }));
  const zones = textIds.map(id => ({
    ref: { textId: id, presenceId: null as string | null, name: polygonZoneName(id, prefix) },
    w: words(id),
  }));
  const score = (a: Set<string>, b: Set<string>): number => {
    let n = 0;
    for (const w of a) if (b.has(w)) n++;
    return n && n === a.size && n === b.size ? 1000 + n : n;
  };
  const free = new Set(cands);
  const open = new Set(zones);
  for (;;) {
    let best = 0;
    for (const z of open) for (const c of free) best = Math.max(best, score(z.w, c.w));
    if (!best) break;
    const hits: [typeof zones[number], typeof cands[number]][] = [];
    for (const z of open) for (const c of free) if (score(z.w, c.w) === best) hits.push([z, c]);
    for (const [z, c] of hits) {
      if (hits.every(([z2, c2]) => (z2 === z) === (c2 === c))) z.ref.presenceId = c.id;
      open.delete(z);
      free.delete(c);
    }
  }
  return zones.map(z => z.ref);
}

// The target N `xy` sensor / fast-update button among a device's entities, for
// names that don't start with the device slug.
export function findTargetXY(ids: readonly string[], n: number): string | null {
  const re = new RegExp(`^sensor\\.(?:.*_)?target_?${n}_xy$`);
  return ids.find(id => re.test(id)) ?? null;
}
export function findFastXyButton(states: Record<string, HassState>, ids: readonly string[]): string | null {
  const btn = ids.filter(id => id.startsWith('button.'));
  const named = btn.filter(id => /_xy_unfiltered$/.test(id));
  if (named.length) return named[0];
  // Renamed: the component's default icon, which no other ld2450 button uses.
  const icon = btn.filter(id => states[id]?.attributes?.icon === 'mdi:filter-off');
  return icon.length === 1 ? icon[0] : null;
}

// ── Zone groups ──────────────────────────────────────────────────────────────
export function zoneGroup(z: ZonesLive, prefix: ZonePrefix): Zone[] {
  return prefix === 'iz' ? z.inclusion : prefix === 'fz' ? z.filter : (z.polygon ??= []);
}
