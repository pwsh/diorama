import { HassClient, type HaApi, type ForecastRecord,
         type HaDevice, type HaFloorReg, type HaAreaReg } from './ha-client.js';
import { activeEditGesture } from './edit-gesture.js';
import { parseHeadlines, type CalEvent } from './surfaces.js';
import { SensorDiscovery } from './sensor-discovery.js';
import { FAST_XY_PRESS_MS, POLYGON_MIN_POINTS, fitPolygonToDevice, formatPolygonText, mirrorX,
         parsePolygonText, parseTargetXY, zoneGroup } from './ld2450-native.js';
import { loadStore, saveStore, newId, repairFloor, defaultStore, STORE_KEY,
         cfgBodyKey, loadConfigsCache, saveConfigsCache } from './storage.js';
import { slugToName, normMac, localToWorld, segmentsIntersect, wallKind, wallCutsForSegment, mowerSweepWaypoints,
         MOWER_KINEMATICS, MOWER_ROW_MM, MOWER_CONTAINMENT, stepBicycle,
         mowerWaypointReached, wrapAngle, buildingWallLoops, pointInAnyLoop,
         nearestPointOutsideLoops, pointInPolygon, doorSpanCenter,
         ROBOT_DEFAULTS, robotLedColor, dockParkedHeading, dockParkedPoint, parseVacuumPosition, vacuumRawToWorld,
         vacuumRawHeadingRad, isStairsKind, logicLightState, actionButtonKind,
         furnitureKind, normalizeLockState, valveIsOpen, cameraColor, slugifyFrigateName,
         closedWallLoops, envKindOf, tempToCelsius, aggregateRoomTemps,
         bufferPolyline, PATH_DEFAULT_WIDTH, poolHeaterState, poolPumpOn,
         rotPointDeg, floorContentBbox, GRID_MM, rulerSetLength,
         furnitureLocalToWorld, furnitureDef, resolveFurnitureDef, resolveItemGroundMm, STAIRS_MIN_RISE_MM,
         IDENTIFY_TTL_MS, sirenTurnOnData, doorOpenFraction,
         resolveBgRegion, sanitizeBgScenery, type BgSceneryCounts,
         sanitizeBgRoadPath, type BgRoadPath,
         type LockGlyphState, type RoomTemp, type TempSample,
         type BicycleState } from './geometry.js';
import { solveHomography, applyHomography } from './homography.js';
import { SHARED_WRITE_COMMAND, SHARED_INDEX_NAME, SHARED_PROBE_NAME, SHARED_MAX_CHUNKS,
         sharedChunkPlan, sharedWriteServiceData, sharedUrl, parseSharedIndex, sharedConfigIdOk,
         upsertSharedIndex, removeFromSharedIndex, sharedErrorIsMissingService,
         type SharedIndex, type SharedIndexEntry } from './shared-config.js';
import { loadKeybinds, saveKeybinds, type KeybindAction, type KeybindMap } from './keybinds.js';
import { viewCenterFitsFloor as _viewCenterFitsFloor,
         browserViewStorage, loadView2d, saveView2d } from './view-persist.js';
import { stepFusion, newFusionState, DEFAULT_FUSION_CFG,
         type FusionState, type FusionCand } from './fusion.js';
import { buildAlertFeed, alertCenterEnabled, isAlertDomain,
         type PanelAlert, type HaNotification, type RepairIssue } from './alerts.js';
import { fitGeoTransform, latLonToPlan, clampToBoundary, planBearingDeg, compass8, medianLatLon,
         fmtDistanceM, fmtAccuracyM, projectRecordedPins, parseLatLon, parseLandmarkCsv,
         type GeoTransform, type GeoPair, type LatLonSample, type ProjectedRecordedPin } from './geo.js';
import type { GeoConfig, GeoLandmark, RecordedPin, GroundKind, DioramaPerson, RobotFixture, ActionButton, Light, ValveFixture, BgTextEntry, BgTextEntryMode, BgTextRegion } from './types.js';
import { formatEntityValue } from './value-rules.js';

// ── Bermuda BLE discovery (runtime-only) ──────────────────────────────────
// One per-scanner distance sensor for a tracked device. `disabled` reflects
// the smoothed range entity's registry disabled_by (per-scanner sensors are
// disabled by default in Bermuda).
export interface BermudaScannerLink {
  scannerMac: string;         // normalized (bare hex) scanner MAC from the unique_id
  rangeEntityId: string | null;     // number/sensor smoothed `Distance to <scanner>`
  rangeRawEntityId: string | null;  // `Unfiltered Distance to <scanner>`
  disabled: boolean;          // smoothed range entity disabled in the registry
  proxyId: string | null;     // matched BleProxy fixture id (via device connections), else null
}

// A Bermuda tracked BLE device (a config-flow-selected device / iBeacon / IRK).
export interface BermudaDevice {
  deviceId: string | null;    // HA device id (registry) — the bind target for a person
  mac: string;                // best-effort device MAC (normalized) from the unique_ids
  name: string;               // friendly name (device registry, else entity original_name)
  scanners: BermudaScannerLink[];
  disabledCount: number;      // per-scanner smoothed range entities still disabled
}

export interface BermudaDiscovery {
  devices: BermudaDevice[];
  scannedAt: number;
}
import type {
  Store, Floor, Sensor, Zone, ZonesLive, ZonePrefix, ObjectHalo, LerpSlot, TargetPushStat,
  HassState, ConnStatus, DiscoveredDevice, Vec2, AvatarKind, WeatherConfig, CameraFixture,
  ConfigIndex, ConfigMeta, ThermostatFixture, SafetySensor, AlertBeacon, Furniture, MqttBridgeConfig,
  AlertsConfig, GroundArea, Pool, CompassConfig, Ruler, RulerEnd, DimensionMode, NeighborhoodConfig,
  FlightsConfig, Door, Window as WindowType, PresenceHistoryConfig, PresenceRangeKey,
} from './types.js';
import { normalizeFlightPayload, flightBearingDistance, MAX_AIRCRAFT,
         isEmergency, emergencySquawk, sanitizeLabelFields,
         resolveFlightSource, flightSourceNeedsProxy, flightSourceNeedsHa,
         flightDefaultPollSeconds,
         sanitizeFlightProxyCommand, FLIGHTS_DEFAULT_SOURCE,
         sanitizeFlightGlowRules, FLIGHTS_DEFAULT_RADIUS_NM,
         demoFlightPoints, demoFlightsOrigin, sanitizeDemoFlights,
         FLIGHT_SHELL_DEFAULT_RADIUS_M, FLIGHT_SHELL_MIN_RADIUS_M,
         FLIGHT_SHELL_MAX_RADIUS_M,
         flightVerticalScale, FLIGHT_VSCALE_DEFAULT,
         sanitizeSideText, sanitizeBannerText,
         type FlightPoint, type IssNow } from './flights.js';
import { fetchLocalAircraft, fetchAirplanesLive, fetchProxiedAircraft,
         fetchIssNow } from './adsb-sources.js';
// The ONE satellite alt/az routine (the renderer's sky uses the same function —
// never re-derive it here). sky-astro is pure + three.js-FREE, so importing it
// does NOT pull three into the startup graph (verified: dist/assets/app.js still
// greps 0 for MeshToonMaterial, three-renderer remains its own lazy chunk).
// Measured cost: because sky-astro also pulls its sibling star table
// (sky-catalog.ts, which does NOT tree-shake — the renderer's skySnapshot needs
// it and both consumers now share one copy), this moved ~14 kB raw / ~6 kB gzip
// out of the three-renderer chunk and into the shared startup chunk. Total
// shipped bytes are unchanged; only the split point moved.
import { satAltAz } from './sky-astro.js';

// Full export envelope (Batch B). `store` is the WHOLE Store serialized (no
// field list on export — nothing stripped); `userAvatarPacks` carries the
// user-imported avatar pack bodies from IndexedDB so an import on a fresh
// browser is self-contained. Import also accepts a legacy bare-store JSON.
export interface DioramaEnvelope {
  diorama: 2;
  name: string;
  exportedAt: string;
  store: Store;
  userAvatarPacks?: AvatarPackDef[];
}

// How long a camera alert lingers (snapshot card + FOV pulse) after its
// alertEntity flips back off. See Planner.cameraAlerting.
const CAMERA_ALERT_LINGER_MS = 6000;

// How many recent radar-report timestamps to keep per target slot for the
// observed-cadence readout. 12 spans ~1.2 s at LD2450's ~10 Hz and ~6 s at a
// slow 2 Hz, so the rate settles fast without a long stale tail.
const PUSH_STAMP_CAP = 12;
import { solvePosition, type ProxyObs } from './trilateration.js';
// Type-only — the bridge VALUE is dynamic-import()ed in _reconfigureMqtt so
// mqtt-bridge.ts (and, in turn, mqtt-ws.ts) stay OUT of the startup chunk.
import type { BridgeStatus, BridgeHandle } from './mqtt-bridge.js';
// Valetudo map parsing is pure (no three.js) — a plain static import is fine.
import { decodeMapDataPayload, cleanSegmentPayload, type ParsedVacMap } from './valetudo-map.js';
// Neighborhood overlay (OpenFreeMap) — all pure, zero three.js (stays in app.js).
import { decodeTile, type MvtLayer } from './mvt-decode.js';
import {
  tilesForRadius, buildNeighborhoodFeatures, tileUrl, tileTemplateSchemeOk,
  buildingCapForRadius, DEFAULT_TILE_ZOOM, type NeighborhoodFeatures, type TileAddr,
} from './neighborhood.js';
import { getTile, putTile, tileCacheKey, clearNeighborhoodTiles, TILE_TTL_MS } from './neighborhood-store.js';
// mmWave presence history (design §E/§F). The data layer is PURE + zero-import
// and the store is the device-local `diorama-history` IndexedDB — both are
// plain static imports (no three.js, nothing heavy).
import {
  PRESENCE_SAMPLE_MS, PRESENCE_FLUSH_MS, PRESENCE_RETENTION_DAYS_DEFAULT,
  HOUR_MS, accumulateSample, hourBucket, historyKey, historyKeysForRange,
  makePresenceRecord, presenceGridCols, presenceGridRows, presenceMaxSeconds,
  sumPresenceRecords, type PresenceCellMap,
  presenceCellCenter, presenceCellIndex, parseHistoryKey, decodePresenceCells, accumulateDwell,
} from './mmwave-history.js';
import {
  mergePresenceRecord, getPresenceRecords, sweepPresenceHistory, clearPresenceHistory,
  listPresenceKeys, putPresenceRecord,
} from './history-store.js';
import {
  fetchOpenMeteo, fetchOpenMeteoForecast, geocodeZip, resolveWeatherEntity, deriveFromSensors,
  toCelsius, toKmh, toMmPerH, forecastRainSoon, parseWeatherAlerts,
  conditionIntensity, alertSeverityRank, worstAlertSeverity,
  demoWeatherNow, demoWeatherAlerts,
  type WeatherNow, type HaCondition, type WeatherAlert,
} from './weather.js';
import { isDay } from './time-of-day.js';
import {
  setAvatarPacksConfig, registerPack, getPack, unregisterPack,
  type AvatarPackConfig, type AvatarPacksConfig, type AvatarPackDef,
} from './avatars.js';
import { AVATAR_PACK_MANIFEST } from './avatar-packs/manifest.js';
import {
  setVehiclePacksConfig, registerVehiclePack, getVehiclePack,
  type VehiclePacksConfig, type VehiclePackConfig,
} from './vehicles.js';
import { VEHICLE_PACK_MANIFEST } from './vehicle-packs/manifest.js';
import {
  loadAllPacks, savePackJson, deletePackJson, validatePackJson,
} from './avatar-store.js';

// ── BLE trilateration output (runtime-only) ───────────────────────────────
// One resolved BLE person/pet position for rendering. Not persisted — recomputed
// from Bermuda samples + placed proxies on every solve. See Planner.blePeople.
export interface BlePerson {
  key: string;                 // synthetic target key: `ble_<deviceKey>`
  personId?: string;           // matched Store.people id, else undefined (unknown device)
  name: string;
  color: string;               // hex tint
  avatarKind?: AvatarKind;     // person's chosen rig (undefined → fallback pool)
  isPet?: boolean;
  x: number; y: number;        // smoothed (lerped) solve position, world mm
  floorId: string;             // floor whose proxies won the solve
  confidenceMm: number;        // uncertainty radius (2D confidence circle)
  updatedAt: number;           // ms epoch of the last successful solve
  stale: boolean;              // no fresh samples within the staleness window
}

// ── Frigate ground-truth camera target (runtime-only) ─────────────────────
// One tracked object from a Frigate detection box, projected through the owning
// camera's ground-plane homography to floor mm. Not persisted — maintained live
// from the MQTT `frigate/events` stream. Feeds a per-key lerp slot (`cam_<...>`)
// so 2D dots and 3D rigs read one smoothed source, exactly like BLE people.
// The `before`/`after` object inside a Frigate `frigate/events` payload — only
// the fields the projection needs are typed (the payload carries many more).
interface FrigateObj {
  id?: string;
  camera?: string;
  label?: string;
  false_positive?: boolean;
  box?: number[];         // [x1,y1,x2,y2] pixels at the camera's DETECT resolution
}

export interface CamTarget {
  key: string;            // synthetic target key: `cam_<cameraId>_<label>_<slot>`
  cameraId: string;
  label: string;          // frigate object label: person / dog / cat / car
  color: string;          // owning camera tint (hex)
  x: number; y: number;   // projected (lerped) floor position, world mm
  floorId: string;        // floor the owning camera lives on
  eventId: string | null; // frigate event id currently occupying the slot
  updatedAt: number;      // ms epoch of the last update
}

// One committed identity fusion for rendering (Feature B, phase B3). A live
// mmWave radar target (keyed `<sensorId>_<i>`) has adopted a BLE person's
// identity. Runtime-only — never persisted; recomputed by _fuseIdentities.
export interface Fusion {
  personId?: string;           // matched Store.people id (undefined = unknown device)
  name: string;
  color: string;               // person tint
  avatarKind?: AvatarKind;
  isPet?: boolean;
  since: number;               // ms epoch the fusion first committed
}

// A stored per-device solve result (world mm) before lerp smoothing.
interface BleSolve {
  x: number; y: number; floorId: string; confidenceMm: number; updatedAt: number;
}

// A committed cross-floor transit for an identified BLE person (Tier 2 stair
// portals). Runtime-only — NEVER persisted; recomputed by _watchFloorTransits on
// each BLE solve. Keyed in Planner.floorTransits by the person's Store.people id.
// `viaLinkId` is set only when a stairs-family piece carrying that same
// stairLinkId exists on BOTH the from- and to-floor (drives the arriving/leaving
// rig handoff); undefined = a plain pop/fade transition. Pruned after ~30 s.
export interface FloorTransit {
  fromFloorId: string;
  toFloorId: string;
  viaLinkId?: string;
  at: number;                  // ms epoch the transit committed
}

// One resolved GPS device pin for rendering (Feature G, phase G2). Recomputed
// from Store.people GPS sources + the geo transform on demand (getter) — not
// persisted. Positions are world mm on the CURRENT floor's plan; `zone` decides
// how a view draws it. See Planner.gpsPins.
export type GpsZone = 'indoor' | 'yard' | 'beyond';
export interface GpsPin {
  key: string;                 // synthetic key: `gps_<personId>`
  personId: string;
  name: string;
  color: string;               // hex tint (person color, else a default)
  isPet: boolean;
  x: number; y: number;        // TRUE world-mm position (unclamped)
  accuracyMm: number;          // gps_accuracy → mm (0 when absent)
  lastUpdated: number;         // ms epoch of the source entity's last_updated (0 = unknown)
  stale: boolean;              // last_updated older than the staleness window
  zone: GpsZone;               // indoor (inside floor rect) | yard (within boundary) | beyond
  clampedX: number; clampedY: number;  // render position (== x,y unless beyond → boundary edge)
  bearingDeg: number;          // true compass bearing (0..360) from floor centre to the true pos
  distanceM: number;           // plan distance (m) from floor centre to the true pos
}

// One resolved geo_location event pin for rendering (roadmap #9). geo_location.*
// entities (USGS/GeoNet quakes, NSW/Qld fires, GDACS) each carry lat/lon + a
// `source` + a state that is the distance-from-home (km). Projected through the
// SAME geo transform as GPS pins and classified/clamped identically. Runtime-only
// (nothing persisted) — see Planner.geoEventPins.
export interface GeoEventPin {
  key: string;                 // entity id
  name: string;                // friendly_name or entity-id tail
  source: string;              // attributes.source (e.g. 'usgs_earthquakes_feed')
  category: 'quake' | 'fire' | 'other';  // derived from source substring → marker color
  x: number; y: number;        // TRUE world-mm position (unclamped)
  clampedX: number; clampedY: number;    // render position (== x,y unless beyond → boundary edge)
  zone: GpsZone;               // indoor | yard | beyond
  bearingDeg: number;          // true compass bearing (0..360) from floor centre
  distanceKm: number;          // the entity state (distance from home, km)
  magnitude: number | null;    // attributes.magnitude (earthquakes) → label prefix
  label: string;               // e.g. 'M4.2 · 12 km NW' (composed once)
}

// ── Alt+click IDENTIFY (edit mode) ─────────────────────────────────────────
// Every canvas item kind Alt+click can name. Deliberately item-level (not
// section-level): the sidebar maps kind → section slug, the 2D painter maps
// kind → glyph, and `Planner.identifyItem` maps kind → the collection to look
// the id up in. Adding a new placeable means one entry in each of those three.
export type IdentifyKind =
  | 'wall' | 'furniture' | 'light' | 'switch' | 'sensor' | 'motion' | 'env'
  | 'info' | 'action' | 'ble' | 'alarm' | 'calendar' | 'thermostat' | 'safety'
  | 'alert' | 'robot' | 'camera' | 'projector' | 'valve' | 'plug' | 'sprinkler'
  | 'flagpole' | 'solar' | 'door' | 'window' | 'ruler' | 'pzone' | 'ground' | 'pool'
  | 'void' | 'room' | 'landmark';

// The runtime identify latch. `at` is a performance.now() stamp — the canvas
// callout fades out over the last stretch of IDENTIFY_TTL_MS and the sidebar
// navigates ONCE per distinct `at`.
export interface IdentifyFx {
  kind: IdentifyKind;
  id: string;
  label: string;      // human name (the item's own, else a kind name)
  locked: boolean;    // drives the "🔒 locked — unlock in the sidebar" line
  x: number; y: number;   // world mm anchor for the callout
  at: number;
}
// Drag state covers every interaction kind. Only active during a mousedown→up.
export type Drag =
  | { kind: 'sensor'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'rotate'; sensorId: string }
  | { kind: 'wallv'; wallId: string; idx: number; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'wallMove'; wallId: string; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'furnMove'; idx: number; startMm: Vec2; start: Vec2 }
  | { kind: 'furnCorner'; idx: number; anchor: Vec2 }
  // Canvas rotate handle on the SELECTED furniture piece. `grabOffsetDeg` is
  // (pointer bearing at grab − piece rotation) so the piece never jumps to the
  // cursor on grab; `startRot` is kept for reference/debug. Rotation only — the
  // centre never moves, so this is deliberately NOT in ALIGN_DRAG_KINDS.
  | { kind: 'furnRotate'; idx: number; startRot: number; grabOffsetDeg: number }
  | { kind: 'fixture'; fxKind: 'light' | 'switch'; idx: number; startMm: Vec2; start: Vec2 }
  | { kind: 'obj'; oi: number; startMm: Vec2; startObj: Vec2 }
  | { kind: 'objR'; oi: number; startMm: Vec2; startR: number }
  | { kind: 'vert'; prefix: ZonePrefix; zi: number; vi: number; startMm: Vec2; startVerts: Vec2[] }
  | { kind: 'zonemove'; prefix: ZonePrefix; zi: number; startMm: Vec2; startVerts: Vec2[] }
  | { kind: 'bgMove'; startMm: Vec2; start: Vec2 }
  | { kind: 'bgCorner'; sx: number; sy: number; startBg: { x: number; y: number; w: number; h: number; rotation: number } }
  | { kind: 'motion'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'motionRotate'; id: string }
  | { kind: 'ble'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'alarm'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'calendar'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'thermostat'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'safety'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'alert'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'robot'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'camera'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'cameraRotate'; id: string }
  | { kind: 'projector'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'valve'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'sprinkler'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'flagpole'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'solar'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'plug'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'info'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'action'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'pzoneVert'; id: string; idx: number; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'groundVert'; id: string; idx: number; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'pathVert'; id: string; idx: number; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'poolVert'; id: string; idx: number; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'voidVert'; id: string; idx: number; startMm: Vec2; startPts: Vec2[] }
  // Whole-shape body moves: translate EVERY vertex by ONE snapped delta (the
  // wallMove idiom) so the outline can never distort. Started by pressing the
  // body of an ALREADY-SELECTED item — the first click still just selects, which
  // keeps area paint's deliberately low hit priority intact. `path` marks a
  // path-backed ground area whose startPts is the CENTERLINE (ribbon regenerated).
  | { kind: 'groundMove'; id: string; path: boolean; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'pzoneMove'; id: string; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'poolMove'; id: string; startMm: Vec2; startPts: Vec2[] }
  | { kind: 'voidMove'; id: string; startMm: Vec2; startPts: Vec2[] }
  // Room name label → the room's ANCHOR (which is what picks its wall loop).
  | { kind: 'roomAnchor'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'rulerEnd'; rulerId: string; end: 'a' | 'b' }
  | { kind: 'env'; id: string; startMm: Vec2; start: Vec2 }
  | { kind: 'envResize'; id: string; startDist: number; startScale: number }
  | { kind: 'doorMove'; idx: number; startMm: Vec2; start: Vec2 }
  | { kind: 'doorLock'; idx: number }
  | { kind: 'doorRotate'; idx: number; startMm: Vec2; start: { rotation: number } }
  | { kind: 'windowMove'; idx: number; startMm: Vec2; start: Vec2 }
  // Curtain tick → open/close the drapes. A press-only kind (no movement, like
  // 'doorLock'): the tick is a control affordance, never a drag handle.
  | { kind: 'windowCurtain'; idx: number }
  | { kind: 'windowRotate'; idx: number; startMm: Vec2; start: { rotation: number } }
  // Dragging a floor boundary edge. Input is measured in FROZEN start-of-drag
  // screen space (startClient + startScale) so resizing the floor — which
  // rescales the fit-to-canvas view — can't feed back into the cursor→world
  // mapping. `startBbox` is the content bbox at drag start (clamp reference);
  // `applied` is the content translation already applied this gesture.
  | { kind: 'floorEdge'; edge: import('./geometry.js').FloorEdge;
      startClient: Vec2; startScale: number;
      startW: number; startD: number;
      startBbox: import('./geometry.js').FloorBox | null; applied: Vec2 };

export interface EditZone {
  sensorId: string;
  prefix: ZonePrefix;
  zi: number;
  verts: Vec2[];        // sensor-local mm
  mousePos: Vec2 | null;
}

export type Tool = 'select' | 'wall' | 'sensor' | 'motion' | 'env' | 'infocard' | 'action' | 'bleproxy' | 'alarm' | 'calendar' | 'thermostat' | 'safety' | 'alertbeacon' | 'robot' | 'camera' | 'projector' | 'valve' | 'sprinkler' | 'flagpole' | 'solar' | 'plug' | 'pzone' | 'ground' | 'path' | 'pool' | 'void' | 'nbhd_excl' | 'ruler' | 'furniture' | 'light' | 'switch' | 'door' | 'window' | 'delete';

// Live robot state (runtime-only). `x/y/heading/phase/activity/led` are the
// DISPLAY fields both canvases read; the rest are the movement controller's
// bookkeeping. See Planner.stepRobots.
export interface RobotState {
  x: number; y: number;       // live plan position (world mm)
  heading: number;            // radians; body-forward direction (renderer −Z aligns to this)
  phase: number;              // animation phase (spin/bob/LED)
  activity: string;           // resolved: cleaning/mowing/returning/docked/idle/paused/error
  led: string;                // resolved LED color hex
  goalX: number; goalY: number;
  demoPhase: 'run' | 'return' | 'dock';   // unbound autonomous cycle
  demoTimer: number;          // seconds remaining in the current demo phase
  wpIdx: number;              // mower sweep-waypoint cursor
  wpDir: 1 | -1;              // mower sweep direction (ping-pong)
  ellipseAng: number;         // mower fallback ellipse-orbit angle
  goalTimer: number;          // vacuum goal re-pick countdown
  speed: number;              // mm/s — MOWER kinematic velocity (bicycle model);
                              //   unused by the vacuum branch (point-chaser)
  // MOWER GPS stuck accounting (runtime-only, never persisted; see the Prong-B
  // block at the end of _stepMower's GPS branch). Reference position the net
  // displacement is measured from, and how long the body has failed to move it.
  stuckRefX?: number; stuckRefY?: number; stuckT?: number;
}

// Calibration diagnostic for one robot (runtime-only, derived — never stored).
// `worldX/worldY` is the REPORTED position projected onto the plan (the point
// the alignment offsets move), NOT the eased body the canvas draws; comparing
// the two is the whole purpose of the readout. See Planner.robotPosInfo.
export interface RobotPosInfo {
  mode: 'live-map' | 'gps' | 'sim';
  rawText: string;                 // the source's own numbers, verbatim-ish
  worldX: number; worldY: number;  // projected plan mm
  headingDeg: number | null;       // reported heading (plan frame, ° CCW from +X), when known
}

// FNV-1a over a floor's wall geometry (points + kinds). Cheap enough to run per
// call (a few hundred numbers), so wall-derived caches stay correct even across
// a live vertex drag that mutates walls without a save()/configRev bump.
function fnvMix(h: number, v: number): number {
  return Math.imul(h ^ (Math.round(v * 16) | 0), 16777619);
}
function fnvStr(h: number, s: string): number {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h;
}
function wallsHash(walls: { points: Vec2[]; kind?: string }[]): number {
  let h = 2166136261;
  for (const w of walls) {
    h = fnvStr(h, w.kind ?? 'full');
    h = fnvMix(h, w.points.length);
    for (const p of w.points) { h = fnvMix(h, p.x); h = fnvMix(h, p.y); }
  }
  return h >>> 0;
}
function openingsHash(doors: { x: number; y: number; w: number; rotation: number; kind?: string }[],
                      windows: { x: number; y: number; w: number }[]): number {
  let h = 2166136261;
  for (const d of doors) { h = fnvMix(h, d.x); h = fnvMix(h, d.y); h = fnvMix(h, d.w); h = fnvMix(h, d.rotation || 0); h = fnvStr(h, d.kind ?? ''); }
  h = fnvMix(h, -1);
  for (const w of windows) { h = fnvMix(h, w.x); h = fnvMix(h, w.y); h = fnvMix(h, w.w); }
  return h >>> 0;
}

// Current-floor fixture lists whose bound ids feed Planner._ifaceIds.
const IFACE_ARRAY_KEYS = [
  'envSensors', 'infoCards', 'actionButtons', 'lights', 'furniture', 'doors', 'windows',
  'alarmPanels', 'calendarPanels', 'thermostats', 'safetySensors', 'alertBeacons', 'rooms',
  'robots', 'presenceZones', 'cameras', 'projectors', 'valves', 'plugs', 'flagpoles', 'pools',
] as const;

const SLOW_ARRAY_KEYS = [...IFACE_ARRAY_KEYS, 'sensors', 'switches', 'motionSensors', 'sprinklerZones'] as const;

// Current-floor-scoped id sets consulted per state_changed (see
// Planner._ifaceIds).
interface IfaceIds {
  cfg: Set<string>;      // non-number/switch config-path ids (the _isSlowEntity ladder)
  door: Set<string>;     // Door.doorbellEntity
  cam: Set<string>;      // CameraFixture.alertEntity
  appl: Set<string>;     // appliance job entities (jobStateEntity ?? own entity for job kinds)
  cal: Set<string>;      // wall-calendar calendar ids
  weather: Set<string>;  // local weather SOURCE ids (entity / station sensors)
}

// Unbound-toilet flush window (ms). Slightly longer than the renderer's 4 s
// one-shot so the animation always completes before localState clears.
export const TOILET_FLUSH_MS = 4300;

// USER-TOGGLE IMMUNITY window (ms). After a USER flips an interactive item, that
// item is off-limits to the avatar-interaction system for this long. See
// Planner.avatarMayActuate / toggleItem for the full rationale.
export const USER_TOGGLE_IMMUNITY_MS = 600_000;   // 10 min

// Domains whose entities are READ-ONLY state (a door/window/bin/sink bound to a
// binary_sensor is a display binding) — toggleEntity must never call
// `<domain>.toggle` on them (HA rejects binary_sensor.toggle etc.).
const READ_ONLY_TOGGLE_DOMAINS = new Set([
  'binary_sensor', 'sensor', 'event', 'device_tracker', 'person', 'zone', 'sun',
  'weather', 'calendar', 'image', 'alarm_control_panel',
]);
// Domains that genuinely expose a `<domain>.toggle` service.
const NATIVE_TOGGLE_DOMAINS = new Set([
  'light', 'switch', 'fan', 'media_player', 'cover', 'climate', 'humidifier',
  'siren', 'valve', 'input_boolean', 'remote', 'automation', 'script', 'group',
]);

// The service a "toggle this bound entity" click should call, picked by domain
// (and, for domains without a toggle service, by the entity's CURRENT state —
// never a blind toggle). null = read-only / nothing to do. Pure + exported for
// tests. Unknown domains fall back to the generic `homeassistant.toggle`.
export function toggleServiceFor(entityId: string, state: string | null):
    { domain: string; service: string } | null {
  const dot = entityId.indexOf('.');
  const domain = dot > 0 ? entityId.slice(0, dot) : '';
  if (!domain) return null;
  if (READ_ONLY_TOGGLE_DOMAINS.has(domain)) return null;
  if (NATIVE_TOGGLE_DOMAINS.has(domain)) return { domain, service: 'toggle' };
  switch (domain) {
    case 'lock':
      return { domain, service: (state === 'locked' || state === 'locking' || state === 'jammed') ? 'unlock' : 'lock' };
    case 'water_heater':
      return { domain, service: state === 'off' ? 'turn_on' : 'turn_off' };
    case 'button': case 'input_button':
      return { domain, service: 'press' };
    case 'scene':
      return { domain, service: 'turn_on' };
    case 'vacuum':
      return { domain, service: (state === 'cleaning' || state === 'on') ? 'return_to_base' : 'start' };
    case 'lawn_mower':
      return { domain, service: state === 'mowing' ? 'dock' : 'start_mowing' };
    default:
      return { domain: 'homeassistant', service: 'toggle' };
  }
}

// Sentinel for Planner.placingRoomId meaning "create a new room at the next
// canvas click" (vs an existing room id = re-place that room's anchor).
export const NEW_ROOM = '__new_room__';

// Sentinel for Planner.placingLandmarkId meaning "create a new geo landmark at
// the next canvas click" (vs an existing landmark id = re-place that pin).
export const NEW_LANDMARK = '__new_landmark__';

// ── Floor-switch viewport retention (pure) ─────────────────────────────────
// World mm coordinates are SHARED across stacked stories — the ghost-floor /
// 2D peek machinery depends on identical world coords landing at identical
// positions — so a floor switch does NOT change the coordinate frame; floors
// differ only in rect SIZE. That's why `switchFloor` retains pan/zoom.
//
// `VIEW_RETAIN_MARGIN_FRAC` + `viewCenterFitsFloor` MOVED to `view-persist.ts`
// (zero-import) so the same guard governs BOTH the live floor-switch retention
// and the reload-time restore — one constant, one predicate. Re-exported here
// because that's where every existing caller (and floors-view-test) imports
// them from.
export { VIEW_RETAIN_MARGIN_FRAC, viewCenterFitsFloor } from './view-persist.js';

/**
 * Scene-space translation that keeps the 3D camera looking at the SAME WORLD
 * POINT across a floor switch. The renderer's world→scene mapping is
 * floor-dim-derived (`_w(wx, wy, h) = (fw/2 − wx, h, wy − fd/2)`), so a floor
 * with different `w`/`d` shifts all content by this delta in scene coords:
 *   x: fw/2 − wx  →  fw′/2 − wx  = x + (fw′ − fw)/2
 *   z: wy − fd/2  →  wy − fd′/2  = z − (fd′ − fd)/2
 *
 * The frame is ALSO floor-ELEVATION-derived: the active slab always builds at
 * scene y=0, so switching from a floor at elevation E to one at E′ slides the
 * whole world (ground plane, neighborhood, the other stories in glass house)
 * down by (E′ − E) in scene coords. Compensating with `dy = E − E′` keeps the
 * camera at the same height ABOVE THE GROUND, which is what makes the fixed
 * ground plane read as fixed across a floor switch.
 *
 * Equal dims + equal elevations → exact `{0, 0, 0}` no-op. Add it to BOTH camera
 * position and target. Elevation args are optional (default 0) so callers that
 * predate the ground-plane work behave exactly as before.
 */
export function floorSwitchCameraDelta(
  prevW: number, prevD: number, nextW: number, nextD: number,
  prevElevMm = 0, nextElevMm = 0,
): { dx: number; dz: number; dy: number } {
  const ok = (n: number) => Number.isFinite(n);
  if (!ok(prevW) || !ok(prevD) || !ok(nextW) || !ok(nextD)) return { dx: 0, dz: 0, dy: 0 };
  const dy = (ok(prevElevMm) && ok(nextElevMm)) ? prevElevMm - nextElevMm : 0;
  return { dx: (nextW - prevW) / 2, dz: -(nextD - prevD) / 2, dy };
}

// Active geo-calibration session (runtime only). Records the sampling window
// and a live sample counter; the median is pulled from recorder history at
// Finish so the panel need not stay open at the landmark.
export interface GeoCalibSession {
  landmarkId: string;
  trackerId: string;      // device_tracker.* being sampled
  startedAt: string;      // ISO — window start
  notifySlug: string;     // notify.mobile_app_<slug> for high-accuracy commands ('' = none)
  // Live accounting, bumped on every tracker state_changed with lat/lon while the
  // panel is open. seen = used + exclAccuracy + exclSource (buckets are exclusive).
  seen: number;           // fixes with lat/lon observed
  used: number;           // passed the filters (accuracy gate + source_type)
  exclAccuracy: number;   // dropped: gps_accuracy > gate
  exclSource: number;     // dropped: source_type present and !== 'gps'
  lastSeenAt: string | null; // ISO of the last fix with lat/lon (used OR excluded)
  // Repeated `request_location_update` notify pump (works on iOS + Android).
  reqTimer: ReturnType<typeof setInterval> | null;
}

// Result of finishGeoCalibration — surfaced to the sidebar.
export interface GeoCalibResult {
  ok: boolean;
  message: string;
  count: number;          // usable samples the median was taken over
}

// Appliance "running" state vocabulary (event-focused thought bubbles). Covers
// the appliance's own entity (on/playing), Home Connect operation_state (`run`),
// and generic running binary_sensors (`on`). PAUSE keeps a run alive (Home
// Connect run→pause→run); any OTHER non-running state ends the run.
const APPLIANCE_RUNNING_STATES = new Set(['on', 'playing', 'run', 'running', 'active']);
const APPLIANCE_PAUSE_STATES = new Set(['pause', 'paused']);

// Map an appliance furniture piece → the household-event bubble-pool key (see
// BUBBLE_POOL_EVENT in three-renderer). Generic fallback keeps unknown kinds working.
function applianceEventKind(fu: { kind?: import('./types.js').FurnitureKind }): string {
  switch (furnitureKind(fu)) {
    case 'dishwasher': return 'dishwasher_done';
    case 'washer': case 'dryer': return 'laundry_done';
    case 'stove': case 'microwave': return 'oven_done';
    default: return 'appliance_done';
  }
}

// The "fit to area" payload a ground-writing (mode 'grass') entry carries when
// its grassAreaId resolves on the current floor. cx/cy = the area bbox CENTRE
// (the decal's world position); w/h = the ~10%-inset bbox the text block is
// fitted into; points/kind/elevationMm describe the REAL area so the renderer
// can clip the decal to that geometry and paint it through the area's own
// surface. points/kind are optional purely for stale-chunk pairing — a renderer
// built before they existed reads only cx/cy/w/h and draws the legacy rect.
export type BgTextGrassArea = {
  cx: number; cy: number; w: number; h: number;
  points?: Vec2[]; kind?: GroundKind; elevationMm?: number;
};
export type BgTextResolved = {
  id: string; mode: BgTextEntryMode; text: string; maxCars?: number;
  aircraft?: string; scale?: number;
  grassAreaId?: string; grassArea?: BgTextGrassArea;
  // Ground-writing orientation (grass rows only; see BgTextEntry). Both absent =
  // autofollow, exactly as shipped. `faceCamera` is only ever emitted as the
  // explicit `false` opt-out, so a row that follows the camera hashes/serializes
  // identically to a pre-feature one.
  faceCamera?: boolean; rotationDeg?: number;
  // Per-entry colour customization (banner / train / chopper only — see
  // BgTextEntry). Absent = the shipped palette; the renderer owns the hex-format
  // validation, so these pass straight through as authored.
  colorMain?: string; colorDetail?: string;
  bannerBg?: string; bannerText?: string; bannerFrame?: string;
  // Operating region (train / banner / chopper) — ALREADY SANITIZED by
  // resolveBgRegion, so the renderer can trust every number. Absent = the
  // shipped property-anchored path, byte-for-byte.
  region?: BgTextRegion;
  // Trackside scenery counts (train only) — already clamped by
  // sanitizeBgScenery; absent = nothing built.
  scenery?: BgSceneryCounts;
  // ── Road cars (mode 'road') ────────────────────────────────────────────
  // The chosen path-backed GroundArea's CENTRELINE + ribbon width, in world/plan
  // mm, ALREADY SANITIZED by sanitizeBgRoadPath (the region posture — this drives
  // geometry and the camera far plane). Absent = the id did not resolve to a
  // drivable road on THIS floor, and the renderer builds nothing. `roadVehicle` /
  // `roadCars` pass through as authored; the renderer owns the model fallback and
  // the overlap-safe car-count cap.
  roadAreaId?: string; roadPath?: BgRoadPath;
  roadVehicle?: string; roadCars?: number;
};

// Single-source-of-truth Planner. Lit components subscribe via addEventListener.
// ── Wall-editing preference storage (device-local) ───────────────────────────
// Three independent toggles persisted in localStorage ONLY — never the Store,
// so they cost nothing in HA sync / undo. Absent key = ON (today's behavior).
export const WALL_PREF_ANGLE = 'diorama:wall:angleSnap';
export const WALL_PREF_GRID = 'diorama:wall:gridSnap';
export const WALL_PREF_WELD = 'diorama:wall:weld';
// Keyboard shortcuts master switch — same device-local storage discipline as the
// wall prefs above (absent key = ON = today's behavior). OFF kills every PLAIN
// key binding (tool letters/digits, Delete/Backspace, arrow nudges) because
// those are the ones that fire when focus silently lands on <body> mid-typing;
// modifier combos (Ctrl/Cmd+Z / +Y / +0), Escape, Enter and the Space pan-hold
// stay live — see canvas-2d._onKey.
export const HOTKEY_PREF = 'diorama:hotkeys';

function readWallPref(key: string): boolean {
  try { return localStorage.getItem(key) !== '0'; } catch { return true; }
}
function writeWallPref(key: string, on: boolean): void {
  try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* private-mode Safari throws */ }
}

export class Planner extends EventTarget {
  store: Store;
  hass: HaApi | null = null;
  disc = new SensorDiscovery();

  // Config-channel membership for `number.*` / `switch.*` entities (perf). See
  // _slowIds() / _rebuildSlowIds() — rebuilt lazily whenever `_storeRev` moves.
  private _slowIdSet: Set<string> | null = null;
  private _slowIdPrefixes: string[] = [];
  private _slowIdsRev = -1;
  // STORE revision: bumped ONLY where bindings can change — save() (the store
  // mutation choke point), _applyLoadedStore, bindSensor. NOT configRev: every
  // emitConfig bumps that (incl. each bound number./switch. state change), which
  // used to rebuild the membership sets on nearly every such event.
  private _storeRev = 0;
  // Current-floor-scoped "interesting id" sets for the per-event detectors +
  // the non-number/switch config-path rules (see _ifaceIds). Keyed on
  // `${_storeRev}|${currentFloorId}` (several rules are current-floor-only).
  private _iface: IfaceIds | null = null;
  private _ifaceKey = '';
  private _ifaceGen = 0;        // bumped on every rebuild
  private _ifaceRefs: unknown[] = [];   // structural fingerprint (array identities + lengths)
  private _detSeededGen = -1;   // _ifaceGen the detectors last ran a FULL (seeding) pass for

  // Per-bound-sensor live state, keyed by sensor.id
  discBy: Record<string, DiscoveredDevice> = {};
  zonesBy: Record<string, ZonesLive> = {};
  objectsBy: Record<string, ObjectHalo[]> = {};
  lerpBy: Record<string, LerpSlot[]> = {};
  objWritePending: Record<string, boolean[]> = {};
  objWriteTimer: Record<string, (ReturnType<typeof setTimeout> | null)[]> = {};
  // Zone-vertex write fence — the polygon twin of objWritePending. Keyed
  // `<sensorId>` → 6 slots (3 inclusion then 3 filter). Before this existed,
  // zone reads relied ONLY on the coarse `verts.length >= 3` coherence rule,
  // which cannot tell "the firmware echoed my write back" from "the firmware
  // is publishing the OLD polygon it has not applied yet" — so a live-drag
  // editor writing on release could see its own shape reverted one tick later.
  // See fenceZoneWrite.
  zoneWritePending: Record<string, boolean[]> = {};
  zoneWriteTimer: Record<string, (ReturnType<typeof setTimeout> | null)[]> = {};
  // Observed radar push cadence per target slot (runtime-only). Filled in
  // updateLerpGoals — the one place that already reads every raw coordinate —
  // so measuring costs three comparisons per sensor per frame and adds no
  // timer, no subscription and no polling. See targetPushStat().
  targetPushBy: Record<string, TargetPushStat[]> = {};
  izExpanded: Record<string, Set<number>> = {};
  fzExpanded: Record<string, Set<number>> = {};
  pzExpanded: Record<string, Set<number>> = {};
  editObject: Record<string, number> = {};
  drawingWall: { points: Vec2[]; id?: string } | null = null;

  // Interaction state. The last view is remembered PER DEVICE in localStorage
  // (not the HA store — different tablets want different views). A ?view= URL
  // param still wins: app._applyUrlParams sets `view` directly after construction
  // without persisting, so an explicit link doesn't clobber the saved default.
  view: '2d' | '3d' = (() => {
    try {
      const v = localStorage.getItem('diorama:view');
      if (v === '2d' || v === '3d') return v;
    } catch { /* private-mode Safari throws */ }
    return '2d';
  })();
  tool: Tool = 'select';
  // Wall-editing preferences — DEVICE-LOCAL, runtime only. These are editing
  // ERGONOMICS, not plan data: they never enter the Store, so they never sync
  // to HA and never push an undo snapshot (same precedent as
  // localStorage['diorama:moveStep'] / ['diorama:view']). Absent key = ON, so
  // an existing install behaves exactly as before.
  //   wallAngleSnap — the 15° angle lock while drawing / dragging wall points
  //   wallGridSnap  — the WALL_GRID_MM quantization of wall points
  //   wallWeld      — connectWallEnds endpoint welding on release / draw finish
  // Holding Alt on the driving pointer event overrides all three momentarily
  // (see canvas-interact's `free` flag).
  wallAngleSnap = readWallPref(WALL_PREF_ANGLE);
  wallGridSnap = readWallPref(WALL_PREF_GRID);
  wallWeld = readWallPref(WALL_PREF_WELD);
  // Keyboard-shortcut master switch (device-local, same discipline as the wall
  // prefs). Absent = ON. See HOTKEY_PREF for exactly which keys it gates.
  hotkeysEnabled = readWallPref(HOTKEY_PREF);
  // Per-action key overrides (device-local; absent action = shipped default,
  // explicit null = disabled). Read once at construction like the prefs above.
  keybinds: KeybindMap = loadKeybinds();
  cursor: Vec2 | null = null;
  drag: Drag | null = null;
  dragJustEnded = false;
  editZone: EditZone | null = null;
  // The mmWave TECHNICAL EDITOR's own edit gate (runtime only, never
  // persisted). Slow-path sync — which includes the whole zone/object resync —
  // is skipped while `drag || editZone` is set, at three call sites. The
  // technical editor holds its edit state inside its own overlay (a vertex
  // drag on its sensor-local canvas, a numeric field mid-type), NOT in
  // `editZone`, so without this third flag a firmware echo arriving mid-edit
  // would silently overwrite the shape being edited. Set for the duration of
  // an editor interaction and cleared on release. See mmwaveSyncBlocked().
  mmwaveEditing = false;
  // Smart alignment guides (Feature C, universalized). Runtime only — never
  // persisted. `alignGuides` are the active guide lines drawn while a drag is in
  // flight; `alignPool` is the CROSS-CATEGORY candidate pool (wall vertices,
  // room anchors, every fixture/furniture centre — plus other shapes' vertices
  // while editing a polygon), snapshotted ONCE per drag as two flat coordinate
  // arrays and never rescanned per frame. Built lazily on the drag's first
  // mousemove and dropped on release (see canvas-interact).
  alignGuides: { axis: 'x' | 'y'; mm: number }[] = [];
  alignPool: { xs: number[]; ys: number[] } | null = null;

  conn: ConnStatus | 'connecting' = 'connecting';
  showDetails: boolean;
  useRawTargets: boolean;
  lastDevices: string[] = [];

  // Active motion sensor (for selection / rotate-handle visibility on canvas)
  activeMotionId: string | null = null;

  // Active roaming avatar (sidebar list expansion only; roamers have no canvas
  // fixture — they spawn like AI avatars).
  activeRoamerId: string | null = null;

  // Active environmental sensor (sidebar selection / canvas highlight)
  activeEnvId: string | null = null;

  // Active BLE proxy fixture (sidebar selection / canvas highlight)
  activeBleId: string | null = null;

  // Active alarm keypad fixture (sidebar selection / canvas highlight)
  activeAlarmId: string | null = null;

  // Active wall-calendar fixture (sidebar selection / canvas highlight)
  activeCalendarId: string | null = null;

  // Active thermostat fixture (sidebar selection / canvas highlight)
  activeThermoId: string | null = null;

  // Active smoke / CO detector fixture (sidebar selection / canvas highlight)
  activeSafetyId: string | null = null;

  // Active alert beacon fixture (sidebar selection / canvas highlight)
  activeAlertBeaconId: string | null = null;

  // Active robot fixture (sidebar selection / canvas highlight)
  activeRobotId: string | null = null;

  // Active camera fixture (sidebar selection / canvas highlight)
  activeCameraId: string | null = null;

  // Active projector fixture (sidebar selection / canvas highlight)
  activeProjectorId: string | null = null;

  // Active water valve fixture (sidebar selection / canvas highlight)
  activeValveId: string | null = null;

  // Active sprinkler zone (sidebar selection / canvas highlight)
  activeSprinklerId: string | null = null;

  // Active flagpole fixture (sidebar selection / canvas highlight)
  activeFlagpoleId: string | null = null;

  // Active solar panel fixture (sidebar selection / canvas highlight)
  activeSolarId: string | null = null;

  // Active smart plug fixture (sidebar selection / canvas highlight)
  activePlugId: string | null = null;

  // Active info card fixture (sidebar selection / canvas highlight)
  activeInfoId: string | null = null;

  // Active action-button fixture (sidebar selection / canvas highlight)
  activeActionId: string | null = null;

  // Active presence zone (sidebar selection / canvas vertex-edit highlight)
  activePZoneId: string | null = null;

  // Presence-zone draw latch (same pattern as drawingWall): while the pzone tool
  // is armed, each canvas click appends a world-mm vertex; double-click finishes
  // (≥3 pts). Runtime-only. `id` is set when re-drawing an existing zone.
  drawingPresenceZone: { points: Vec2[]; id?: string } | null = null;

  // Ground / yard covering area (the "yard" arc). Mirrors the presence-zone
  // polygon flow exactly (parallel field, same latch idiom).
  activeGroundAreaId: string | null = null;
  drawingGroundArea: { points: Vec2[]; id?: string } | null = null;

  // Path / driveway ribbon (T4). Records CENTERLINE clicks (not polygon verts);
  // finishPath() calls bufferPolyline once → a plain path-backed GroundArea.
  // Parallel latch field per the codebase convention. `id`/`width` set when
  // re-drawing an existing path-backed area.
  drawingPath: { points: Vec2[]; id?: string; width?: number } | null = null;

  // Pool / spa water body (T4). Mirrors the ground-area polygon flow exactly
  // (parallel field, same latch idiom). `id` set when re-drawing an existing pool.
  activePoolId: string | null = null;
  drawingPoolArea: { points: Vec2[]; id?: string; kind?: 'pool' | 'spa' } | null = null;

  // Floor void / opening area (Tier-1 floor voids). Mirrors the presence-zone
  // polygon flow exactly (parallel field, same latch idiom).
  activeVoidAreaId: string | null = null;
  drawingVoidArea: { points: Vec2[]; id?: string } | null = null;

  // Neighborhood-overlay exclusion mask (OpenFreeMap). A plan-mm clip polygon —
  // neighborhood geometry intersecting one is dropped at extraction. Same
  // presence-zone draw-latch idiom (parallel field): each click appends a vertex,
  // dblclick/Enter finishes (3–12 pts). NO vertex-drag editing v1 (delete +
  // redraw). Runtime-only; the finished polygon lands in store.neighborhood.
  drawingExclusion: { points: Vec2[] } | null = null;

  // Ruler (measure tool). `drawingRuler` is the half-placed latch: the first
  // click (ruler tool) sets end `a`; the second click sets `b` + creates the
  // ruler (staying armed for more). Cleared on tool switch / ESC / store load /
  // uiMode change. `activeRulerId` is the selected ruler (Select mode).
  activeRulerId: string | null = null;
  drawingRuler: { a: RulerEnd } | null = null;

  // Dimension-mode wall-pick latch (Feature B `custom` mode). While armed, a
  // Select-mode press on a wall body TOGGLES Wall.dimension instead of
  // selecting/dragging. Cleared on tool change / ESC / mode change / store load.
  pickingDimWalls = false;

  // Live robot positions (runtime-only, advanced by stepRobots from the 2D RAF —
  // like stepLerp). BOTH the 2D canvas and the 3D renderer read this, so the
  // robot moves consistently whether or not the 3D view was ever opened. See
  // RobotState / stepRobots below.
  robotStates: Record<string, RobotState> = {};
  // (Mower sweep waypoints + BUILDING loops are cached per floor on the WALL
  // GEOMETRY HASH — see _wallLoopEntry — so a live vertex drag is never stale.)

  // Active person (sidebar People list expansion). Runtime only.
  activePersonId: string | null = null;

  // Currently-selected polygon / wall vertex (runtime only). Set on a vertex
  // mousedown in canvas-interact; cleared on any other selection / tool change /
  // store load. Delete targets this vertex (highest priority) — see
  // deleteSelection(). `kind` picks the collection; `index` is the point index.
  selectedVertex: { kind: 'pzone' | 'ground' | 'void' | 'wall' | 'path' | 'pool'; itemId: string; index: number } | null = null;

  // ── Undo / redo (runtime only, never persisted) ─────────────────────────
  // Snapshot history of serialized Store JSON. Every store mutation funnels
  // through save() (the single choke point); _pushUndoSnapshot there records the
  // PREVIOUS serialization when it differs from the current one, so a whole drag
  // (which save()s only on release) is one undo step. Stacks clear on every
  // config load/switch/import (they all funnel through _applyLoadedStore).
  private _undoStack: string[] = [];
  private _redoStack: string[] = [];
  private _lastSnapshotJson: string | null = null;
  private _undoGesture: object | null = null;   // field edit that made the top undo step
  private static readonly UNDO_CAP = 50;
  private static readonly UNDO_BYTES_CAP = 8 * 1024 * 1024;
  get canUndo(): boolean { return this.uiMode === 'edit' && this._undoStack.length > 0; }
  get canRedo(): boolean { return this.uiMode === 'edit' && this._redoStack.length > 0; }

  // Bermuda discovery result (runtime-only; scanned on demand via scanBermuda).
  bermuda: BermudaDiscovery | null = null;

  // ── BLE trilateration (runtime-only) ──────────────────────────────────
  // Latest distance sample per (deviceKey × scannerMac): mm + arrival time.
  // Populated on the LIVE path from state_changed (never slow/config).
  private bleSamples: Record<string, Record<string, { mm: number; at: number }>> = {};
  // Reverse map entityId → {deviceKey, scannerMac}, rebuilt from `bermuda`.
  private bleEntityMap: Record<string, { deviceKey: string; scannerMac: string }> = {};
  // Latest solved position per deviceKey (pre-lerp), keyed for hold/staleness.
  private bleSolves: Record<string, BleSolve> = {};
  // Best-effort deviceKey → friendly name / HA device id, from the last scan.
  private bleDeviceInfo: Record<string, { name: string; deviceId: string | null }> = {};
  private _bleAutoScanned = false;
  // Staleness / retirement windows (ms). A sample older than STALE is dropped
  // from the solve; a device unheard-from for RETIRE stops rendering entirely.
  private static readonly BLE_STALE_MS = 30_000;
  private static readonly BLE_RETIRE_MS = 120_000;

  // ── Battery-badge sibling resolution (runtime-only, from the entity registry) ──
  // HA's own frontend convention: a low-battery warning comes from a SIBLING
  // sensor with device_class 'battery' on the SAME HA device. We mirror that —
  // resolve a bound fixture's entity → its device → a battery sensor on that
  // device. Registry fetch is async, so batteryFor() no-ops until it lands.
  private _batteryRegLoaded = false;
  private _entityToDevice: Record<string, string> = {};        // entity_id → device_id
  private _deviceSensors: Record<string, string[]> = {};       // device_id → sensor.* entity ids on it
  private _entityDeviceClass: Record<string, string> = {};     // entity_id → registry original_device_class
  // device_id → EVERY entity id on that device, any domain. The generic
  // device-enumeration layer (mmWave technical editor) reads this; the battery
  // resolution above deliberately keeps its own sensor-only map so widening
  // this one can never change which sibling a battery badge picks.
  private _deviceEntities: Record<string, string[]> = {};
  private _entityRegName: Record<string, string> = {};          // entity_id → registry name/original_name
  // Cached RESOLUTION so per-frame batteryFor() calls are cheap map hits:
  // bound entity id → battery sensor entity id, or null when the device has no
  // battery sibling. `undefined` (absent) = not resolved yet (retry next call).
  private _batteryResolve: Record<string, string | null> = {};

  // ── HA floor / area registries (runtime-only; area binding) ───────────────
  // Fetched ONCE lazily (first haFloors()/haAreas()/entityAreaId() call after
  // connect) and again after a manual full refresh. Everything degrades to an
  // empty list — offline, an older HA without a floor registry, or a fetch
  // failure all just mean "no areas to bind", never a broken panel.
  private _haFloorsCache: HaFloorReg[] = [];
  private _haAreasCache: HaAreaReg[] = [];
  private _areaNameById: Record<string, string> = {};       // area_id → display name
  private _entityAreaDirect: Record<string, string> = {};   // entity_id → entity-level area_id
  private _deviceArea: Record<string, string> = {};         // device_id → area_id
  // HA child devices: child device_id → parent_device_id. A child carries no
  // connections and, with a null area, sits in its parent's area.
  private _deviceParent: Record<string, string> = {};
  private _deviceKids: Record<string, string[]> = {};       // the inverse (batteryFor reads it per frame)
  private _areaRegLoaded = false;
  private _areaRegPromise: Promise<void> | null = null;

  // ── Identity fusion (runtime-only, phase B3) ──────────────────────────────
  // The matcher's persistent state (pending + committed pairs) plus its rendered
  // output. `fusions` maps a radar targetKey → the adopted person; `fusedPersonIds`
  // is the set of BLE person join-keys (BlePerson.key — a stable per-device key
  // that also covers unknown devices with no Store.people id) currently fused, so
  // `bleUnfused` can hide their ghost rigs. Recomputed by _fuseIdentities on each
  // BLE solve + a ~2 s timer (both no-ops when no BLE people exist).
  private _fusionState: FusionState = newFusionState();
  fusions: Record<string, Fusion> = {};
  fusedPersonIds: Set<string> = new Set();
  private _fusionSince: Record<string, number> = {};   // targetKey → commit epoch
  private _lastFuseAt = 0;
  private _fusionTimer: ReturnType<typeof setInterval> | null = null;
  private static readonly FUSION_TICK_MS = 2000;

  // ── Cross-floor transits (Tier 2 stair portals, runtime-only) ─────────────
  // When an identified BLE person's solved floor CHANGES, we don't trust a
  // single solve (a bad multilateration can flick to an adjacent floor). The new
  // floor must be held with fusion-style hysteresis — ≥ TRANSIT_MIN_SOLVES
  // consecutive solves agreeing AND ≥ TRANSIT_HOLD_MS since the flip first
  // appeared — before a transit commits into `floorTransits` (keyed by
  // Store.people id). Committed records prune after TRANSIT_PRUNE_MS. Unknown
  // devices (no person) never transit. Never persisted.
  floorTransits: Record<string, FloorTransit> = {};
  // Per-person hysteresis tracking: the ESTABLISHED floor + a pending candidate.
  private _transitTrack: Record<string, {
    floorId: string; candFloorId: string | null; candSince: number; candCount: number;
  }> = {};
  private static readonly TRANSIT_MIN_SOLVES = 2;
  private static readonly TRANSIT_HOLD_MS = 4000;
  private static readonly TRANSIT_PRUNE_MS = 30_000;
  // GPS pin staleness: a device_tracker / person fix older than this reads as
  // stale (dimmed + age caption). GPS pushes are minutes apart, so 15 min.
  private static readonly GPS_STALE_MS = 15 * 60 * 1000;

  // ── Valetudo room-map overlay (Phase 5, batch M-C; runtime-only) ──────────
  // Latest parsed map per robot id, a monotonic revision counter (dirty key +
  // 3D texture disposal), the last StatusStateAttribute value/flag, and the
  // segment ids Diorama itself last commanded to clean (glow source when the
  // status can't say which room). Never persisted; keyed by RobotFixture.id.
  vacuumMaps: Record<string, ParsedVacMap> = {};
  vacuumMapRev: Record<string, number> = {};
  vacuumStatus: Record<string, { value?: string; flag?: string }> = {};
  lastCommandedSegments: Record<string, string[]> = {};
  private _vacSubNs: string | null = null;   // valetudoNs the wildcard subs were registered against

  // ── mmWave presence history (design §E/§F; runtime-only) ──────────────────
  // The RECORDER's in-memory accumulator plus the summed overlay both live
  // here. NOTHING in this block is persisted to the Store: the settings are two
  // scalars in `store.presenceHistory`, the DATA lives exclusively in the
  // device-local `diorama-history` IndexedDB (see history-store.ts).
  //
  // presenceHistoryRev is the renderers' ONE dirty-key input. It bumps on a
  // FLUSH or a range/erase change — never per sample and never per frame. A
  // texture rebuilt at RAF rate is the fire-flicker performance bug class.
  // Deliberately NOT paired with emitConfig(): a routine 60 s flush must not
  // bump configRev, or every configRev-keyed 3D group would rebuild each minute
  // (the flights routine-poll lesson). three-view recomputes its keys every
  // tick, so the counter alone drives the rebuild.
  presenceHistoryRev = 0;
  // Summed overlay for the current floor + range. null = not loaded yet.
  presenceHeat: {
    floorId: string; cols: number; rows: number; max: number; cells: PresenceCellMap;
  } | null = null;
  // Which window the overlay sums (view control — never persisted, never undo).
  presenceRange: PresenceRangeKey = 'today';
  // Test/diagnostic probes (runtime): samples taken, flushes completed.
  presenceSamples = 0;
  presenceFlushes = 0;
  // Accumulator, keyed `<floorId>:<hourBucket>` so a flush spanning an hour
  // boundary writes TWO correct records rather than smearing one.
  private _presAccum = new Map<string, {
    floorId: string; bucket: number; cols: number; rows: number; map: PresenceCellMap;
  }>();
  private _presLastSampleAt = 0;   // epoch ms of the previous sample (0 = no baseline)
  private _presSampleTimer: ReturnType<typeof setInterval> | null = null;
  private _presFlushTimer: ReturnType<typeof setInterval> | null = null;
  private _presSweepTimer: ReturnType<typeof setInterval> | null = null;
  private _presVisHandler: (() => void) | null = null;
  private _presInited = false;
  private _presHeatBusy = false;   // one in-flight refresh at a time
  private _presHeatKey = '';       // floorId|range|rev the loaded heat was read for

  // ── Weather (runtime-only; recomputed from the configured source) ─────────
  // Normalized current weather. Chip + (later) 3D effects read this. Local
  // sources (entity/sensors) recompute from state_changed; Open-Meteo polls.
  weatherNow: WeatherNow | null = null;
  // DC-D: normalized active weather alerts (runtime, NOT persisted). Recomputed
  // from the bound alert entity's state on change + full refresh; [] when
  // unconfigured. The chip badge/panel, the settings preview, and the 3D beacon
  // read this. Independent of the weather SOURCE — an alert entity is separate.
  weatherAlerts: WeatherAlert[] = [];
  private _weatherTimer: ReturnType<typeof setInterval> | null = null;
  private _weatherInited = false;

  // ── Wall calendars (runtime-only; polled via calendar.get_events) ─────────
  // Upcoming events per CalendarPanel id (chronologically merged across the
  // panel's bound calendar.* entities). NOT persisted — refreshed by
  // _refreshCalendars() on connect + a ~10 min timer + when a bound calendar's
  // entity state flips (see _isSlowEntity). The 2D/3D renderers read this.
  calendarEvents: Record<string, CalEvent[]> = {};
  private _calendarTimer: ReturnType<typeof setInterval> | null = null;
  private _calendarInited = false;
  private static readonly CALENDAR_POLL_MS = 10 * 60 * 1000;
  private static readonly CALENDAR_WINDOW_H = 48;   // fetch this many hours ahead

  // ── Alert Center (runtime-only; never persisted) ──────────────────────────
  // Live persistent notifications (kept current by the WS subscription — a
  // `current` snapshot then add/update/remove deltas maintained in this map) and
  // the polled Repairs issue registry. Both feed the derived `alertFeed` getter,
  // mirroring how weatherNow/blePeople are runtime-only derived state.
  notifications: HaNotification[] = [];
  repairIssues: RepairIssue[] = [];
  private _alertNotifUnsub: (() => void) | null = null;
  private _alertRepairsTimer: ReturnType<typeof setInterval> | null = null;
  private _alertInited = false;
  private static readonly ALERT_REPAIRS_POLL_MS = 3 * 60 * 1000;  // Repairs change rarely; no WS push exists
  // ── MQTT bridge (Phase 5) ──────────────────────────────────────────────────
  // The active bridge handle (null when mode off / offline / not yet started),
  // its last-reported status, a one-time init guard (mirrors _weatherInited), and
  // the subscription registry consumers (Batches B/C) register through
  // mqttSubscribe — queued until the bridge is up and REPLAYED on every restart.
  private _mqttBridge: BridgeHandle | null = null;
  private _mqttStatus: BridgeStatus = 'idle';
  private _mqttInited = false;
  private _mqttSubs: Array<{ filter: string; cb: (m: { topic: string; payloadString: string }) => void }> = [];

  // ── Frigate ground-truth targets (Phase 5) ─────────────────────────────────
  // Live tracked objects from `frigate/events`, keyed `cam_<cameraId>_<label>_<slot>`.
  // Read (lerped + pruned) via the camPeople getter. Never persisted.
  camTargets: Record<string, CamTarget> = {};
  private _frigateSubscribed = false;                 // one-time subscription guard
  private _camHgCache: Record<string, { key: string; h: number[] | null }> = {};  // cameraId → solved homography (memoized on calib hash)
  private static readonly CAM_LABELS = ['person', 'dog', 'cat', 'car'];
  private static readonly CAM_SLOTS = 3;              // max tracked objects per camera/label
  private static readonly CAM_MATCH_MM = 2500;        // nearest-position successor match radius
  private static readonly CAM_SUCCESSOR_STALE_MS = 1000;   // a nearby slot must be this quiet to be a successor
  private static readonly CAM_RETIRE_MS = 8000;       // release a slot after this long without an update

  // ── Neighborhood overlay (OpenFreeMap — Wave 1 data layer) ─────────────────
  // Resolved plan-frame features (buildings/roads/water/landuse). Runtime-only,
  // NEVER persisted (same rule as weatherNow / blePeople). The renderer wave
  // consumes this. Null when disabled / no geo fit / offline / fetch failed.
  neighborhoodData: NeighborhoodFeatures | null = null;
  // Monotonic revision bumped every time _extractNeighborhood rewrites
  // neighborhoodData (including → null). Runtime-only, NEVER persisted. The
  // renderer wave folds this into its _keyNeighborhood dirty key so a completed
  // async fetch / align nudge triggers exactly one rebuild (the Floor.model3d
  // rev-changed idiom).
  neighborhoodRev = 0;
  // Warm in-memory decoded-layer cache (keyed by tileCacheKey) so an align /
  // verticalScale / exclusion change RE-EXTRACTS without re-fetching or even
  // re-decoding (PIN: extraction is separable from fetching). IDB holds the raw
  // bytes for cross-session reuse; this is the per-session convenience layer.
  private _nbhdDecoded = new Map<string, { addr: TileAddr; layers: Record<string, MvtLayer> }>();
  private _nbhdTemplate: { source: string; custom?: string; template: string } | null = null;
  private _nbhdSourceKey = '';                     // last source/custom key — clears the caches on a source switch
  private _nbhdPropKey = '';                         // footprint key of the last extract (save() re-extracts on change)
  private _nbhdRunId = 0;                           // guards against an older async reconfigure clobbering a newer

  // ── Flights & ISS (roadmap P4) ────────────────────────────────────────────
  // Runtime-only, NEVER persisted (the weatherNow / neighborhoodData rule).
  // `flightsNow` is already filtered (radius + altitude band), sorted nearest
  // first and capped at MAX_AIRCRAFT, with distNm filled in. `flightsRev` is a
  // monotonic revision bumped on EVERY data change (aircraft or ISS) so the
  // renderer wave can fold it into one dirty key. Null data + status 'off'
  // whenever the feature is disabled.
  flightsNow: FlightPoint[] | null = null;
  flightsAt = 0;                 // ms epoch of the last successful aircraft poll
  flightsRev = 0;
  issNow: IssNow | null = null;
  // 'needs-proxy' = a server-side source (opensky / adsblol) is selected but no
  // `rest_command` name has been configured yet — nothing is called at all, and
  // the settings drawer shows the YAML to paste. Never a silent no-op.
  // 'needs-ha'    = we are running on the offline LocalApi (the gh-pages demo /
  //   standalone offline mode) with a source that CANNOT work without Home
  //   Assistant (flightSourceNeedsHa). It outranks 'needs-proxy': pasting YAML
  //   into a configuration.yaml that does not exist is not a fix, so the drawer
  //   must not offer it. The ISS is unaffected — it is a separate CORS-open
  //   feed and remains the one flight visual that still works offline.
  flightsStatus: 'off' | 'no-origin' | 'ok' | 'error' | 'needs-proxy' | 'needs-ha' = 'off';
  private _flightsTimer: ReturnType<typeof setInterval> | null = null;
  private _issTimer: ReturnType<typeof setInterval> | null = null;
  private _flightsFetching = false;
  private _flightsInited = false;
  private static readonly ISS_POLL_MS = 10000;   // well under wheretheiss.at's ~350 req / 5 min
  // Shared with both renderers + the settings UI — see flights.ts.
  private static readonly FLIGHTS_DEFAULT_RADIUS_NM = FLIGHTS_DEFAULT_RADIUS_NM;

  // Client-local flight/ISS alerts (research §6.3). Runtime-only, NEVER
  // persisted — they are recomputed from live poll data, so a reload simply
  // starts clean (the doorbellRings / householdEvents rule). They reach the
  // shared Alert Center through buildAlertFeed's `extra` param: no HA source
  // collects them, so the per-source toggles / severity floor don't apply.
  flightAlerts: PanelAlert[] = [];
  private _flightAlertDismissed = new Set<string>();     // ids the user dismissed this session
  private _flightAlertAt = new Map<string, number>();    // per-hex cooldown clock (ms epoch)
  private _issWasUp = false;                             // ISS-above-horizon edge detector
  private static readonly FLIGHT_ALERT_TTL_MS = 15 * 60 * 1000;  // prune window
  private static readonly FLIGHT_ALERT_CAP = 8;                   // newest-wins cap
  private static readonly FLIGHT_LOW_COOLDOWN_MS = 10 * 60 * 1000;
  private static readonly FLIGHT_WATCH_COOLDOWN_MS = 30 * 60 * 1000;
  // A dismissed EMERGENCY re-arms after this long if the aircraft is still
  // declaring one (an active emergency is otherwise exempt from the TTL prune).
  private static readonly FLIGHT_EMERG_COOLDOWN_MS = 10 * 60 * 1000;
  private static readonly FLIGHT_LOW_DIST_NM = 3;        // "overhead", not merely in-radius
  private static readonly ISS_UP_ALT_DEG = 10;           // horizon threshold for a pass notice

  private _weatherGeocoding = false;
  private _weatherFetching = false;
  private _weatherOkAt = 0;     // ms epoch of the last successful Open-Meteo fetch
  private static readonly WEATHER_POLL_MS = 15 * 60 * 1000;
  private static readonly WEATHER_STALE_MS = 45 * 60 * 1000;
  // Forecast plumbing (entity source only — Open-Meteo carries its forecast in
  // the same fetch). weather.get_forecasts (HA 2024.4+) replaces the removed
  // `forecast` state attribute. Refreshed every 30 min + on reconfigure; the
  // derived bits are re-applied over weatherNow after each local recompute (which
  // rebuilds weatherNow from scratch). Undefined = not fetched yet / unsupported.
  private _weatherFcTimer: ReturnType<typeof setInterval> | null = null;
  private static readonly WEATHER_FC_MS = 30 * 60 * 1000;
  private _fcCond: HaCondition | null | undefined;
  private _fcRainSoon: boolean | undefined;
  // DC-C: full normalized forecast arrays (runtime cache, NOT persisted). The
  // chip's forecast strip reads these. Entity source fills them from
  // weather.get_forecasts; Open-Meteo from fetchOpenMeteoForecast; the sensors
  // source has no forecast (both stay null). Refreshed on the same cadences as
  // weatherNow and reset on a source switch.
  forecastDaily: ForecastRecord[] | null = null;
  forecastHourly: ForecastRecord[] | null = null;

  // Active furniture piece (last grabbed/dropped) — drives the 2D front-arrow
  // chevron. Runtime only.
  activeFurnitureId: string | null = null;

  // Defense-in-depth for the destructive Delete/Backspace keys. True once ANY
  // genuine interactive selection happens THIS session (a sidebar/canvas select
  // or a fresh placement — see markSelectionHot). A selection restored from disk
  // (activeSensorId persists across sessions) leaves this false, so a stray
  // keypress at body focus can't delete a selection the user never touched.
  // Reset on store load + uiMode change. Runtime only, never persisted.
  selectionHot = false;

  // Set on a NEW named-fixture placement so the sidebar autofocuses that
  // fixture's Label input once (the reported bug: typing the name at body focus
  // ran the Backspace hotkey and deleted the just-placed sensor). Cleared by the
  // sidebar after it focuses, and on store load / uiMode change. Runtime only.
  newlyPlacedFocus: { kind: string; id: string } | null = null;

  // UI mode. Runtime + URL-driven, never persisted.
  //   edit  — full editor (default)
  //   kiosk — views + device interaction only; nothing editable, nothing saved
  //   view  — pure visualization; no device interaction either
  uiMode: 'edit' | 'kiosk' | 'view' = 'edit';
  // ?lock=1 hides the mode switcher (wall tablets).
  uiModeLocked = false;
  // Runtime-only (never persisted): the standalone offline app was launched as
  // the hosted demo (URL had ?demo). Gates the topbar "Reset demo" affordance.
  demoMode = false;
  // Parsed ?floor/?layers/?view3d/?cam template args (applied by app/three-view
  // with fallback to defaults when the named things no longer exist).
  urlTemplate: { floor?: string; layers?: string; view3d?: string; cam?: number[] } = {};
  // Live 3D camera pose (scene coords), updated by three-view each tick so
  // the topbar can mint kiosk links that reproduce the current view.
  lastCam3d: { pos: [number, number, number]; target: [number, number, number] } | null = null;

  // Doorbell transient rings (World-Outside transient-pulse primitive). Pushed on
  // the LIVE path when a bound Door.doorbellEntity's state STRING changes (event
  // timestamp bump / binary off→on / button press). Pruned > 8 s, capped at 8.
  // `_doorbellPrev` seeds silently on first observation (the _trigPrevOn idiom) so
  // reconnecting never fires a phantom ring. `at` is Date.now() ms.
  doorbellRings: { doorId: string; at: number }[] = [];
  private _doorbellPrev: Record<string, string> = {};

  // Action-button press animation transients (batch DC-B). Pushed on every fire
  // (any UI mode except view) so both 2D (drawActionButtons) and 3D
  // (advanceActionButtons) show the tactile depress + ring. Runtime-only (like
  // doorbellRings) — a press mutates NO persisted state. Pruned > 900 ms, capped.
  // `at` is performance.now() ms so the render passes read one clock.
  actionPressFx: { id: string; at: number }[] = [];
  // Per-button last-fire timestamp (performance.now() ms) for the fireAction
  // double-fire cooldown. Runtime-only.
  private _actionCooldownAt: Record<string, number> = {};

  // Camera alert linger (#10 extension): the last time each current-floor camera's
  // alertEntity was seen 'on' (Date.now() ms). `cameraAlerting(cam)` returns true
  // while the sensor is on OR within CAMERA_ALERT_LINGER_MS of the last on-time,
  // so the FOV-wedge pulse + snapshot card stay up briefly after the sensor clears.
  private _camAlertLastOn: Record<string, number> = {};

  // Household events (event-focused thought bubbles — Phase 2a). Pushed on the
  // LIVE path when a real "moment" happens: a bound appliance finishes a >=5 min
  // run (furnitureId anchored), or rain / severe weather / a weather alert
  // arrives (furnitureId null = house-wide). `at` is Date.now() ms. Read by
  // three-view (mapped into ActivityContext.eventTriggers → the top-priority
  // bubble tier) + the appliance "done" badge. Pruned > EVENT_WINDOW_MS, capped
  // at 8. Runtime-only — an event mutates NO persisted state (like doorbellRings).
  householdEvents: { furnitureId: string | null; kind: string; at: number }[] = [];
  private _jobStatePrev: Record<string, string> = {};   // fuId → last-seen watched state (seeds silently)
  private _jobRunStart: Record<string, number> = {};    // fuId → ms the watched entity entered a running state
  private _prevWeatherCondition: string | undefined;    // last weatherNow.condition (seeds silently)
  private _prevAlertRank = 0;                            // worst active weatherAlerts severity rank (0 = none)
  private static readonly EVENT_WINDOW_MS = 45000;       // household-event retention (TTL for the bubble tier)
  private static readonly APPLIANCE_RUN_MIN_MS = 5 * 60 * 1000;  // min run before a stop counts as "finished"

  setUiMode(m: 'edit' | 'kiosk' | 'view'): void {
    this.uiMode = m;
    // A mode change starts a fresh interaction context — cool any selection so a
    // stray destructive key can't act on a carry-over selection, and drop a
    // pending autofocus (the sidebar only renders editors in edit mode).
    this.selectionHot = false;
    this.newlyPlacedFocus = null;
    if (m !== 'edit') {
      // Leave no edit affordances dangling.
      this.drag = null; this.editZone = null; this.drawingWall = null;
      this.drawingPresenceZone = null; this.drawingGroundArea = null; this.drawingVoidArea = null;
      this.drawingPath = null; this.drawingPoolArea = null; this.drawingExclusion = null;
      this.drawingRuler = null; this.pickingDimWalls = false;
      this.tool = 'select'; this.placingRoomId = null; this.placingLandmarkId = null;
      this.landmarkSuggestId = null;
      this.placingCamCalibId = null; this.pendingCamCalibUV = null;
      this.alignGuides = []; this.alignPool = null; this.identifyFx = null;
      // A disabled floor is hidden from the kiosk/view picker — don't strand the
      // view on one. Jump to the first enabled floor (if any exists).
      const cur = this.store.floors.find(f => f.id === this.store.currentFloorId);
      if (cur?.disabled) {
        const enabled = this.store.floors.filter(f => !f.disabled);
        if (enabled.length) this.switchFloor(enabled[0].id);
      }
    }
    this.emitConfig();
  }

  // Which furniture kind the next drop should create. Runtime only.
  pendingFurnitureKind: import('./types.js').FurnitureKind = 'block';

  // When set, the next furniture drop creates an instance of this custom
  // object recipe (kind stays 'block' as the fallback). Runtime only.
  pendingCustomObjectId: string | null = null;

  // When set, the next furniture drop creates an instance of this VEHICLE MODEL
  // (Furniture.vehicleModelId; kind stays 'block' as the fallback). The
  // pendingCustomObjectId twin — runtime only, never persisted.
  pendingVehicleModelId: string | null = null;

  // Which wall kind the next drawn wall gets. Runtime only.
  pendingWallKind: import('./types.js').WallKind = 'full';

  // Which fixture-kind the next drop of a variant-bearing tool creates. All
  // runtime-only (never persisted) and default to today's drop kind, so the
  // classic sidebar tools keep their exact behavior while the visual toolbar
  // can pre-select a variant (mirrors pendingFurnitureKind / pendingWallKind).
  pendingLightKind: import('./types.js').LightIconKind = 'bulb';
  pendingWindowKind: import('./types.js').WindowKind = 'single';
  pendingDoorKind: import('./types.js').DoorKind = 'swing';
  pendingGroundKind: import('./types.js').GroundKind = 'grass';

  // Room placement latch: when set, the next 2D canvas click sets a room's
  // anchor. Holds the room id being re-placed, or NEW_ROOM to create a fresh
  // room at the click point. Runtime + edit-only, never persisted.
  placingRoomId: string | null = null;

  // Geo-landmark placement latch (same pattern as placingRoomId): the next 2D
  // click places a landmark pin. NEW_LANDMARK = create fresh; else re-place the
  // held landmark id. Runtime + edit-only, never persisted.
  placingLandmarkId: string | null = null;

  // Suggested-position latch: when set, the 2D canvas draws a ghost pin where
  // the CURRENT geo fit says this landmark SHOULD sit (its lat/lon projected
  // back onto the plan — the exact endpoint the "off by N m" residual measures
  // against) and the sidebar offers to move the pin there. A pure inspection
  // affordance: nothing changes until the user applies it. Runtime + edit-only,
  // never persisted.
  landmarkSuggestId: string | null = null;

  // Active geo-calibration session (runtime only; see GeoCalibSession).
  geoCalib: GeoCalibSession | null = null;

  // Camera ground-calibration latch (Phase 5, same pattern as placingLandmarkId):
  // the sidebar clicks a pixel on the camera snapshot (staging `pendingCamCalibUV`
  // in detect-resolution coords) which arms this with the camera id; the NEXT 2D
  // canvas click records the matching floor (x,y) and pushes the {u,v,x,y} pair
  // onto that camera's camCalib.points. Runtime + edit-only, never persisted.
  placingCamCalibId: string | null = null;
  pendingCamCalibUV: { u: number; v: number } | null = null;

  // Sidebar visibility. Persisted locally (not in HA store — it's a
  // per-device preference). Defaults open on wide screens, closed on phones.
  sidebarOpen: boolean = (() => {
    try {
      const saved = localStorage.getItem('diorama:sidebarOpen');
      if (saved !== null) return saved === '1';
    } catch { /* ignore */ }
    return typeof window === 'undefined' || window.innerWidth > 900;
  })();

  toggleSidebar(): void {
    this.sidebarOpen = !this.sidebarOpen;
    try { localStorage.setItem('diorama:sidebarOpen', this.sidebarOpen ? '1' : '0'); } catch { /* ignore */ }
    this.emitConfig();
  }

  // When a placement latch (room / geo landmark) is armed from the sidebar on a
  // narrow (overlay) screen, auto-close the sidebar so the FIRST canvas tap
  // lands on the map rather than the dimmed backdrop. 900 px matches the
  // overlay breakpoint in styles.ts.
  maybeCloseSidebarForPlacement(): void {
    if (this.sidebarOpen && typeof window !== 'undefined' && window.innerWidth <= 900) {
      this.toggleSidebar();
    }
  }

  // 2D view pan/zoom — runtime only; RESTORED from the device-local store on
  // load when `viewPersist` is on (see view-persist.ts).
  // viewCenter is the world-mm point shown at canvas center; zoom is the
  // multiplier on top of fit-to-canvas scale.
  viewCenter: { x: number; y: number } | null = null; // null = auto-fit center
  zoom = 1;

  // Device-local viewport persistence opt-in (2D pan/zoom + 3D camera pose).
  // The APP sets this true for its one Planner (app.ts, every launch path —
  // including panel adoption and kiosk/view modes: localStorage is device-local
  // and NOT gated by `save()`'s edit-mode rule, so a wall tablet comes back
  // where it was). Lovelace CARDS deliberately leave it FALSE: several cards
  // share ONE kiosk Planner, they are framed by their own `cam:` / `view3d:`
  // config, and none of them should inherit — or clobber — the panel's saved
  // viewport. Runtime-only, never persisted into the Store.
  viewPersist = false;

  private _lastDevKey: string | null = null;
  private _initialSyncDone = false;
  private _retrySyncTimers: ReturnType<typeof setTimeout>[] = [];
  // HA-side JSON storage state (frontend/user_data).
  // Legacy single-store key: read ONCE for migration, never written again after
  // (old panel versions still find their data there).
  private static readonly HA_STORE_KEY = 'diorama';
  // Config registry index key (Batch B — multiple configurations).
  private static readonly INDEX_KEY = 'diorama-configs';
  private _haStoreLoaded = false;
  private _haSaveTimer: ReturnType<typeof setTimeout> | null = null;
  // Suppress save-back to HA when we're applying a freshly-loaded HA payload.
  private _suppressHaSave = false;
  // Multi-configuration registry. Populated on first load / migration; null
  // until then. `activeConfigId` mirrors `configIndex.activeId`.
  configIndex: ConfigIndex | null = null;
  activeConfigId = 'default';
  private _lastSavedAt: number | null = null;

  constructor() {
    super();
    this.store = loadStore();
    // Seed the active config id from the cached registry index so a pre-load
    // save (before HA's index arrives) targets the RIGHT config body instead of
    // the 'default' placeholder.
    try {
      const ci = loadConfigsCache();
      if (ci && typeof ci.activeId === 'string' && ci.activeId) this.activeConfigId = ci.activeId;
    } catch { /* no cache — keep the placeholder */ }
    this.showDetails = this.store.showDetails === true;
    this.useRawTargets = this.store.useRawTargets === true;
    // Seed the avatar-pack registry config from the (cached) store so the very
    // first render resolves pool/active membership correctly.
    setAvatarPacksConfig(this.store.avatarPacks);
    setVehiclePacksConfig(this.store.vehiclePacks);
  }

  // ── Persistence ─────────────────────────────────────────────────────────
  floor(): Floor {
    return this.store.floors.find(f => f.id === this.store.currentFloorId) || this.store.floors[0];
  }
  activeSensor(): Sensor | null {
    if (!this.store.activeSensorId) return null;
    return this.floor().sensors.find(s => s.id === this.store.activeSensorId) || null;
  }
  // `opts.undo === false` persists WITHOUT recording an undo step — for pure
  // selection / view state that happens to live in the Store (the active mmWave
  // sensor, the current floor). Recording those made no-op undo steps AND
  // cleared the redo stack on every floor switch / sensor click.
  save(opts?: { undo?: boolean }): void {
    // Any persisted mutation may have changed a BINDING, so invalidate the
    // store-derived membership sets (_slowIds + the detector interest sets).
    // save() is THE store-mutation choke point, so pinning it here means a
    // setter that only saves can never leave a new binding on the live path.
    // Bumped even outside edit mode (cheap; kiosk never binds anything).
    this._storeRev++;
    // Kiosk / view-only modes never persist anything — a wall tablet must
    // not write its runtime view tweaks (or anything else) back to HA or
    // even its own localStorage cache.
    if (this.uiMode !== 'edit') return;
    // Undo history: record the pre-mutation baseline before persisting. Cheap
    // no-op when nothing changed since the last snapshot (identical serialize).
    // The ONE serialization is reused for the local cache write below.
    const json = opts?.undo === false ? this._rebaselineSelection() : this._pushUndoSnapshot();
    // Shared configs: a recent local edit holds off reloading another user's
    // newer version over it (refreshSharedIndex's 5 s rule).
    if (!this._suppressHaSave) this._lastLocalEditAt = Date.now();
    // Neighborhood property exclusion follows a floor resize (cheap key compare).
    this._maybeReextractNeighborhoodForFootprint();
    this._reapplyGeoConsumers();
    // Local cache (diorama:store:v1) is the ACTIVE config body — written
    // immediately so it survives reload / paints instantly next load.
    if (this._bodyUnread) return;   // a placeholder plan — see the field
    try { localStorage.setItem(STORE_KEY, json); } catch { /* ignore */ }
    // HA is the source of truth: debounce a push so rapid edits (drag, slider)
    // don't hammer the WS. Skip while applying an HA payload to avoid a save
    // loop right after fetching.
    if (this._suppressHaSave) return;
    // Selection / current floor alone never republishes a SHARED plan: merely
    // clicking a floor would push this tab's (possibly older) copy over another
    // user's newer edits, and make every other client reload.
    if (opts?.undo === false && this.isSharedConfig(this.activeConfigId)) return;
    if (this._haSaveTimer) clearTimeout(this._haSaveTimer);
    this._haSaveTimer = setTimeout(() => {
      this._haSaveTimer = null;
      void this._flushSave();
    }, 600);
  }

  // Push the ACTIVE config's body to HA + bump its index updatedAt. The index
  // write piggybacks on the (debounced) body write so it's naturally throttled.
  // Never writes the legacy `diorama` key.
  private async _flushSave(): Promise<void> {
    if (!this.hass || this._bodyUnread) return;
    const id = this.activeConfigId;
    // A SHARED active config persists to the shared files, never to this
    // user's user_data (another HA user may be the one who created it).
    if (this.isSharedConfig(id)) { await this._flushShared(id); return; }
    try {
      await this.hass.setUserData(cfgBodyKey(id), this.store);
      const meta = this.configIndex?.configs.find(c => c.id === id);
      if (meta && this.configIndex) {
        meta.updatedAt = Date.now();
        this._lastSavedAt = meta.updatedAt;
        saveConfigsCache(this.configIndex);
        await this.hass.setUserData(Planner.INDEX_KEY, this.configIndex);
      } else {
        this._lastSavedAt = Date.now();
      }
    } catch (err) {
      console.warn('HA storage save failed (kept local cache):', err);
    }
  }

  // ── Undo / redo ───────────────────────────────────────────────────────────
  // Push the last-known baseline onto the undo stack when the store changed.
  // Called from save() (edit-mode only). Coalesces identical serializations so
  // repeated save()s within one mutation, or unchanged saves, don't stack.
  // Returns the current store serialization (reused by save()).
  private _pushUndoSnapshot(): string {
    const cur = JSON.stringify(this.store);
    if (this._lastSnapshotJson === null) { this._lastSnapshotJson = cur; return cur; }
    if (cur === this._lastSnapshotJson) return cur;   // no net change
    const gesture = activeEditGesture();
    if (gesture && gesture === this._undoGesture) {
      // Next keystroke of the same field edit: keep the step already on the
      // stack (it holds the state from BEFORE the edit) and move the baseline.
      this._lastSnapshotJson = cur;
      if (this._undoStack[this._undoStack.length - 1] === cur) {
        this._undoStack.pop();                     // typed back to the original
        this._undoGesture = null;
      }
      return cur;
    }
    this._undoGesture = gesture;
    this._undoStack.push(this._lastSnapshotJson);
    this._redoStack = [];                          // a fresh edit invalidates redo
    this._lastSnapshotJson = cur;
    this._trimUndoStacks();
    return cur;
  }

  // save({undo:false}) path: fold ONLY the selection/view fields (current floor,
  // active sensor) into the undo baseline without pushing a step, so the next
  // real edit doesn't record a phantom "selection changed" undo entry. Any other
  // (unsaved) difference stays un-absorbed and is still captured by the next
  // normal save(). Returns the current store serialization.
  private _rebaselineSelection(): string {
    const cur = JSON.stringify(this.store);
    if (this._lastSnapshotJson === null) { this._lastSnapshotJson = cur; return cur; }
    if (cur === this._lastSnapshotJson) return cur;
    try {
      const b = JSON.parse(this._lastSnapshotJson) as Store;
      b.currentFloorId = this.store.currentFloorId;
      b.activeSensorId = this.store.activeSensorId;
      this._lastSnapshotJson = JSON.stringify(b);
    } catch { /* keep the old baseline */ }
    return cur;
  }

  // Enforce the entry cap (50) and total-byte cap (~8 MB) — drop oldest first.
  private _trimUndoStacks(): void {
    for (const stack of [this._undoStack, this._redoStack]) {
      while (stack.length > Planner.UNDO_CAP) stack.shift();
      let bytes = 0;
      for (const s of stack) bytes += s.length;
      while (stack.length > 1 && bytes > Planner.UNDO_BYTES_CAP) bytes -= stack.shift()!.length;
    }
  }

  // Reset the whole history to a clean baseline of the CURRENT store. Called on
  // every config load/switch/import (via _applyLoadedStore) + initial load.
  private _resetUndoHistory(): void {
    this._undoGesture = null;
    this._undoStack = [];
    this._redoStack = [];
    this._lastSnapshotJson = JSON.stringify(this.store);
  }

  // Undo the last store mutation. Edit-mode only; no-op with an empty stack.
  undo(): boolean {
    if (this.uiMode !== 'edit' || !this._undoStack.length) return false;
    const cur = JSON.stringify(this.store);
    const prev = this._undoStack.pop()!;
    this._redoStack.push(cur);
    this._trimUndoStacks();
    this._applyHistorySnapshot(prev);
    return true;
  }

  // Redo the last undone mutation. Edit-mode only; no-op with an empty stack.
  redo(): boolean {
    if (this.uiMode !== 'edit' || !this._redoStack.length) return false;
    const cur = JSON.stringify(this.store);
    const next = this._redoStack.pop()!;
    this._undoStack.push(cur);
    this._trimUndoStacks();
    this._applyHistorySnapshot(next);
    return true;
  }

  // Apply a history snapshot through the SAME normalization loads use (field
  // list + repairFloor via _normalizeStore) but PRESERVE the current view
  // context (floor if still present, tool, pan/zoom) — only transient
  // drag/edit state and selections are cleared. Persists to HA (debounced) but
  // never pushes a new undo snapshot (baseline is set to the applied store).
  // Per-subsystem signatures of the config each background integration reads.
  // _applyHistorySnapshot compares before/after and restarts ONLY what changed
  // (an undo of a furniture nudge must not tear down the MQTT bridge, re-poll
  // calendars, or null the weather forecast arrays).
  private _integrationSigs(): Record<'mqtt' | 'weather' | 'alerts' | 'nbhd' | 'flights' | 'presence' | 'calendars', string> {
    const st = this.store;
    const j = (v: unknown): string => JSON.stringify(v ?? null);
    const cal = new Set<string>();
    for (const f of st.floors ?? []) for (const c of f.calendarPanels ?? []) for (const id of c.calendarIds ?? []) cal.add(id);
    const geo = j(st.geo);
    return {
      mqtt: j(st.mqttBridge),
      weather: j(st.weather),
      alerts: j(st.alerts),
      // The neighborhood overlay is positioned by the geo fit.
      nbhd: j(st.neighborhood) + '|' + geo + '|' + this._nbhdPropertyKey(),
      // The flight observer origin chain reads the geo fit, then weather lat/lon.
      flights: j(st.flights) + '|' + geo + '|' + j([st.weather?.lat, st.weather?.lon]),
      presence: j(st.presenceHistory),
      calendars: [...cal].sort().join('\x00'),
    };
  }

  private _applyHistorySnapshot(json: string): void {
    this._undoGesture = null;
    let remote: Store;
    try { remote = JSON.parse(json) as Store; } catch { return; }
    const before = this._integrationSigs();
    this._suppressHaSave = true;
    try {
      this.store = this._normalizeStore(remote, this.store.currentFloorId);
      setAvatarPacksConfig(this.store.avatarPacks);
      setVehiclePacksConfig(this.store.vehiclePacks);
      void this._hydrateAvatarPacks();
      void this._hydrateVehiclePacks();
      this._clearTransientSelection();
      this.showDetails = this.store.showDetails === true;
      this.useRawTargets = this.store.useRawTargets === true;
      saveStore(this.store);
      this._lastSnapshotJson = JSON.stringify(this.store);
    } finally {
      this._suppressHaSave = false;
    }
    // Reconfigure ONLY the integrations whose config the undo/redo actually
    // changed (before/after signature compare).
    this._reconfigureChangedIntegrations(before);
    // Persist the restored store to HA (debounced). save() sees the baseline
    // == current, so it won't record a fresh undo snapshot for the undo itself.
    this.save();
    this.emitConfig();
  }

  // Restart only the integrations whose config signature moved since `before`
  // (shared by undo/redo and the shared-config remote reload).
  private _reconfigureChangedIntegrations(before: ReturnType<Planner['_integrationSigs']>): void {
    const after = this._integrationSigs();
    if (before.weather !== after.weather) this._reconfigureWeather();
    if (before.calendars !== after.calendars) { this._calendarInited = true; this._startCalendarPoll(); }
    if (before.mqtt !== after.mqtt) { this._mqttInited = true; void this._reconfigureMqtt(); }
    if (before.alerts !== after.alerts && this._alertInited) this._reconfigureAlertCenter();
    if (before.nbhd !== after.nbhd) void this._reconfigureNeighborhood();
    if (before.flights !== after.flights) { this._flightsInited = true; void this._reconfigureFlights(); }
    if (before.presence !== after.presence) { this._presInited = true; this._reconfigurePresenceHistory(); }
    // Undo/redo can restore a camera calibration — (re)arm the Frigate feed if
    // the bridge is up (idempotent; also retires a stale topic).
    if (this._mqttBridge) this.ensureFrigateSub();
  }

  // Clear per-item selections + transient drag/edit/drawing state (used by undo/
  // redo apply). Does NOT touch view (tool/pan/zoom) — undo preserves those.
  private _clearTransientSelection(): void {
    this.store.activeSensorId = null;
    this.activeMotionId = null; this.activeRoamerId = null; this.activeEnvId = null;
    this.activeBleId = null; this.activeAlarmId = null; this.activeCalendarId = null;
    this.activeThermoId = null; this.activeSafetyId = null; this.activeAlertBeaconId = null;
    this.activeRobotId = null; this.activeCameraId = null; this.activeProjectorId = null;
    this.activeValveId = null; this.activePlugId = null; this.activeInfoId = null;
    this.activeSprinklerId = null; this.activeFlagpoleId = null; this.activeSolarId = null;
    this.activeActionId = null; this.activePZoneId = null; this.activeGroundAreaId = null;
    this.activePoolId = null;
    this.activeVoidAreaId = null; this.activeFurnitureId = null; this.activePersonId = null;
    this.activeRulerId = null;
    this.selectedVertex = null;
    this.drag = null; this.editZone = null;
    this.drawingWall = null; this.drawingPresenceZone = null;
    this.drawingGroundArea = null; this.drawingVoidArea = null;
    this.drawingPath = null; this.drawingPoolArea = null; this.drawingExclusion = null;
    this.drawingRuler = null; this.pickingDimWalls = false;
    this.landmarkSuggestId = null;
    this.identifyFx = null; this.alignGuides = []; this.alignPool = null;
  }

  // ── Delete the current selection ────────────────────────────────────────────
  // Removes the highest-priority current selection — the same result the delete
  // TOOL produces for that item, but driven off the active-selection ids instead
  // of a cursor hit. Priority: selected vertex → furniture → mmWave sensor →
  // fixtures (motion/env/ble/alarm/calendar/thermostat/safety/alert/robot/camera/
  // projector/valve/plug/info/action) → presence zone → ground area → void area.
  // Locked items refuse (no crash). Edit-mode only. Returns true if it removed
  // something. Deletion persists via save(), which records an undo snapshot.
  deleteSelection(): boolean {
    if (this.uiMode !== 'edit') return false;
    const f = this.floor();
    // Highest priority: a selected polygon / wall vertex.
    if (this.selectedVertex) return this._deleteSelectedVertex(f);

    type Entry = {
      id: string | null;
      arr: Array<{ id: string; locked?: boolean }> | undefined;
      remove: (id: string) => void;
      clear: () => void;
    };
    const E = (
      id: string | null,
      arr: Array<{ id: string; locked?: boolean }> | undefined,
      remove: (id: string) => void,
      clear: () => void,
    ): Entry => ({ id, arr, remove, clear });

    const entries: Entry[] = [
      // Ruler wins right after a vertex, before furniture — it's a thin overlay
      // line, so let a selected ruler delete rather than the item beneath it.
      E(this.activeRulerId, f.rulers,
        id => { f.rulers = (f.rulers ?? []).filter(x => x.id !== id); },
        () => { this.activeRulerId = null; }),
      E(this.activeFurnitureId, f.furniture,
        id => { f.furniture = f.furniture.filter(x => x.id !== id); },
        () => { this.activeFurnitureId = null; }),
      E(this.store.activeSensorId, f.sensors,
        id => { f.sensors = f.sensors.filter(x => x.id !== id); },
        () => { this.store.activeSensorId = null; }),
      E(this.activeMotionId, f.motionSensors,
        id => { f.motionSensors = f.motionSensors.filter(x => x.id !== id); },
        () => { this.activeMotionId = null; }),
      E(this.activeEnvId, f.envSensors,
        id => { f.envSensors = f.envSensors.filter(x => x.id !== id); },
        () => { this.activeEnvId = null; }),
      E(this.activeBleId, f.bleProxies,
        id => { f.bleProxies = (f.bleProxies ?? []).filter(x => x.id !== id); },
        () => { this.activeBleId = null; }),
      E(this.activeAlarmId, f.alarmPanels,
        id => { f.alarmPanels = (f.alarmPanels ?? []).filter(x => x.id !== id); },
        () => { this.activeAlarmId = null; }),
      E(this.activeCalendarId, f.calendarPanels,
        id => { f.calendarPanels = (f.calendarPanels ?? []).filter(x => x.id !== id); },
        () => { this.activeCalendarId = null; }),
      E(this.activeThermoId, f.thermostats,
        id => { f.thermostats = (f.thermostats ?? []).filter(x => x.id !== id); },
        () => { this.activeThermoId = null; }),
      E(this.activeSafetyId, f.safetySensors,
        id => { f.safetySensors = (f.safetySensors ?? []).filter(x => x.id !== id); },
        () => { this.activeSafetyId = null; }),
      E(this.activeAlertBeaconId, f.alertBeacons,
        id => { f.alertBeacons = (f.alertBeacons ?? []).filter(x => x.id !== id); },
        () => { this.activeAlertBeaconId = null; }),
      E(this.activeRobotId, f.robots,
        id => { f.robots = (f.robots ?? []).filter(x => x.id !== id); delete this.robotStates[id]; },
        () => { this.activeRobotId = null; }),
      E(this.activeCameraId, f.cameras,
        id => { f.cameras = (f.cameras ?? []).filter(x => x.id !== id); },
        () => { this.activeCameraId = null; }),
      E(this.activeProjectorId, f.projectors,
        id => { f.projectors = (f.projectors ?? []).filter(x => x.id !== id); },
        () => { this.activeProjectorId = null; }),
      E(this.activeValveId, f.valves,
        id => { f.valves = (f.valves ?? []).filter(x => x.id !== id); },
        () => { this.activeValveId = null; }),
      E(this.activePlugId, f.plugs,
        id => { f.plugs = (f.plugs ?? []).filter(x => x.id !== id); },
        () => { this.activePlugId = null; }),
      E(this.activeInfoId, f.infoCards,
        id => { f.infoCards = (f.infoCards ?? []).filter(x => x.id !== id); },
        () => { this.activeInfoId = null; }),
      E(this.activeActionId, f.actionButtons,
        id => { f.actionButtons = (f.actionButtons ?? []).filter(x => x.id !== id); },
        () => { this.activeActionId = null; }),
      E(this.activePZoneId, f.presenceZones,
        id => { f.presenceZones = (f.presenceZones ?? []).filter(x => x.id !== id); },
        () => { this.activePZoneId = null; }),
      E(this.activeSprinklerId, f.sprinklerZones,
        id => { f.sprinklerZones = (f.sprinklerZones ?? []).filter(x => x.id !== id); },
        () => { this.activeSprinklerId = null; }),
      E(this.activeFlagpoleId, f.flagpoles,
        id => { f.flagpoles = (f.flagpoles ?? []).filter(x => x.id !== id); },
        () => { this.activeFlagpoleId = null; }),
      E(this.activeSolarId, f.solarPanels,
        id => { f.solarPanels = (f.solarPanels ?? []).filter(x => x.id !== id); },
        () => { this.activeSolarId = null; }),
      E(this.activeGroundAreaId, f.groundAreas,
        id => { f.groundAreas = (f.groundAreas ?? []).filter(x => x.id !== id); },
        () => { this.activeGroundAreaId = null; }),
      E(this.activePoolId, f.pools,
        id => { f.pools = (f.pools ?? []).filter(x => x.id !== id); },
        () => { this.activePoolId = null; }),
      E(this.activeVoidAreaId, f.voidAreas,
        id => { f.voidAreas = (f.voidAreas ?? []).filter(x => x.id !== id); },
        () => { this.activeVoidAreaId = null; }),
    ];

    for (const ent of entries) {
      if (!ent.id) continue;
      const item = ent.arr?.find(x => x.id === ent.id);
      if (!item) { ent.clear(); continue; }   // stale selection — clear + keep scanning
      if (item.locked) {                       // locked: refuse, don't fall through
        console.info('Diorama: selected item is locked — not deleted.');
        return false;
      }
      ent.remove(ent.id);
      ent.clear();
      this.save();
      this.emitConfig();
      return true;
    }
    return false;
  }

  // Delete the currently-selected vertex. Polygons (presence/ground/void) keep
  // ≥3 points — a delete that would drop below refuses. A wall vertex uses the
  // delete-tool rule: a 2-point wall is removed whole, longer polylines lose the
  // vertex. Locked owners refuse. Clears the vertex selection either way.
  private _deleteSelectedVertex(f: Floor): boolean {
    const sv = this.selectedVertex!;
    if (sv.kind === 'wall') {
      const wall = f.walls.find(w => w.id === sv.itemId);
      if (!wall) { this.selectedVertex = null; return false; }
      if (wall.locked) { console.info('Diorama: wall is locked — vertex not deleted.'); return false; }
      wall.points.splice(sv.index, 1);
      if (wall.points.length < 2) f.walls = f.walls.filter(x => x.id !== wall.id);
      this.selectedVertex = null;
      this.save(); this.emitConfig();
      return true;
    }
    // Path-backed ground area: the handle is a CENTERLINE point — drop it (min 2)
    // and regenerate the derived polygon.
    if (sv.kind === 'path') {
      const g = (f.groundAreas ?? []).find(x => x.id === sv.itemId);
      if (!g || !g.path) { this.selectedVertex = null; return false; }
      if (g.locked) { console.info('Diorama: shape is locked — vertex not deleted.'); return false; }
      if (g.path.centerline.length <= 2) {
        console.info('Diorama: a path needs at least 2 centerline points — vertex not deleted.');
        return false;
      }
      g.path.centerline.splice(sv.index, 1);
      this.regenGroundAreaPath(g);
      this.selectedVertex = null;
      this.save(); this.emitConfig();
      return true;
    }
    const arr = sv.kind === 'pzone' ? f.presenceZones
              : sv.kind === 'ground' ? f.groundAreas
              : sv.kind === 'pool' ? f.pools
              : f.voidAreas;
    const poly = arr?.find(x => x.id === sv.itemId);
    if (!poly) { this.selectedVertex = null; return false; }
    if (poly.locked) { console.info('Diorama: shape is locked — vertex not deleted.'); return false; }
    if (poly.points.length <= 3) {
      console.info('Diorama: a polygon needs at least 3 points — vertex not deleted.');
      return false;   // refuse (keep the vertex selected so the user sees no change)
    }
    poly.points.splice(sv.index, 1);
    this.selectedVertex = null;
    this.save(); this.emitConfig();
    return true;
  }

  // ── Eventing ────────────────────────────────────────────────────────────
  // 'live' = ~10 Hz HA updates + lerp; canvas listens
  // 'config' = structural / slow entity changes; sidebar listens
  // Monotonic config revision. Cheap dirty-key source for renderers that
  // want to rebuild only when structural state changed (3D scene graph).
  configRev = 0;

  emitLive(): void { this.dispatchEvent(new CustomEvent('live')); }
  emitConfig(): void { this.configRev++; this.dispatchEvent(new CustomEvent('config')); }
  emitConn(): void { this.dispatchEvent(new CustomEvent('conn')); }

  // ── HA connection ───────────────────────────────────────────────────────
  // Standalone (iframe) mode: own WS + long-lived token.
  connect(url: string, token: string): void {
    this.connectWith(new HassClient(url, token));
  }

  // Shared wiring for both modes. Native panel mode passes a
  // HassPanelAdapter riding HA frontend's authenticated connection.
  connectWith(api: HaApi): void {
    if (this._disposed) return;   // torn down — never restart timers / polls
    this.hass = api;
    this.hass.onConn(s => { this.conn = s; this.emitConn(); });
    this.hass.onState((states, changedId) => this._onStates(states, changedId));
    this.hass.connect();
    // Hydrate loaded avatar packs (dynamic-import bodies). _loadFromHa also
    // calls this once the authoritative config arrives; both are idempotent.
    void this._hydrateAvatarPacks();
    void this._hydrateVehiclePacks();
    // Identity fusion re-runs on a light ~2 s cadence (between the ~0.1 Hz BLE
    // solves) so a radar target that walks toward / away from a settled BLE
    // person still fuses / releases promptly against the LERPED positions.
    // Cheap no-op when there are no BLE people (guarded inside _fuseIdentities).
    if (!this._fusionTimer && typeof setInterval !== 'undefined') {
      this._fusionTimer = setInterval(() => {
        if (Object.keys(this.bleSolves).length) this._fuseIdentities();
      }, Planner.FUSION_TICK_MS);
    }
    if (!this._fastXyTimer && typeof setInterval !== 'undefined') {
      this._fastXyTimer = setInterval(() => this._fastXyTick(), FAST_XY_PRESS_MS);
    }
    // Auto-poll when the tab regains focus. WS state_changed events can be
    // missed while the page is backgrounded (browsers throttle WS on hidden
    // tabs); a fresh get_states resyncs everything cheaply.
    if (typeof document !== 'undefined' && !this._visListenerBound) {
      this._visListenerBound = true;
      this._visHandler = () => {
        if (document.visibilityState === 'visible' && this.hass) {
          this.hass.refreshStates().catch(err =>
            console.warn('visibility refreshStates failed:', err));
          // Pick up another HA user's shared-config edit on resume.
          if (this.configIndex) void this.refreshSharedIndex();
        }
      };
      document.addEventListener('visibilitychange', this._visHandler);
    }
  }

  private _visHandler: (() => void) | null = null;
  private _disposed = false;

  // Tear the planner down: stop every timer / poll / subscription it owns, stop
  // the MQTT bridge, drop the listeners it registered, flush a pending HA save,
  // and close the HA connection. IDEMPOTENT (a second call is a no-op). Called
  // by the app / panel / card hosts when their element is torn down for good —
  // previously a remounted panel left the old planner's intervals running
  // forever (weather / calendar / flights polls, the fusion tick, presence
  // recorder …) against a dead connection.
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    // Pending debounced HA save: send it NOW. _flushSave issues the body write
    // synchronously (its first await is inside setUserData), so the message is
    // on the socket before close() below; the follow-up index write is best
    // effort. The local cache was already written by save().
    if (this._haSaveTimer) {
      clearTimeout(this._haSaveTimer); this._haSaveTimer = null;
      try { void this._flushSave(); } catch { /* best effort */ }
    }
    const ci = (t: ReturnType<typeof setInterval> | null): void => { if (t) clearInterval(t); };
    const ct = (t: ReturnType<typeof setTimeout> | null | undefined): void => { if (t) clearTimeout(t); };
    ci(this._fusionTimer); this._fusionTimer = null;
    ci(this._fastXyTimer); this._fastXyTimer = null;
    for (const k of Object.keys(this._polyPending)) ct(this._polyPending[k].timer);
    this._polyPending = {};
    ci(this._calendarTimer); this._calendarTimer = null;
    ci(this._weatherTimer); this._weatherTimer = null;
    ci(this._weatherFcTimer); this._weatherFcTimer = null;
    ci(this._flightsTimer); this._flightsTimer = null;
    ci(this._issTimer); this._issTimer = null;
    ci(this._sharedTimer); this._sharedTimer = null;
    for (const t of this._retrySyncTimers) ct(t);
    this._retrySyncTimers = [];
    for (const k of Object.keys(this._toiletFlushTimers)) ct(this._toiletFlushTimers[k]);
    this._toiletFlushTimers = {};
    for (const k of Object.keys(this._bleSolveTimers)) ct(this._bleSolveTimers[k]);
    this._bleSolveTimers = {};
    for (const rec of [this.zoneWriteTimer, this.objWriteTimer]) {
      for (const k of Object.keys(rec)) for (const t of rec[k] ?? []) ct(t);
    }
    ct(this._presRemapTimer); this._presRemapTimer = null;
    this._clearGeoCalibTimer();
    // Alert Center: notification subscription + Repairs poll (bumps the
    // generation so a still-pending subscribe resolves into its own unsub).
    this._stopAlertCenter();
    // Presence recorder: sample / flush / sweep timers + its visibility and
    // pagehide listeners. Un-flushed samples are dropped (as on disable).
    this._stopPresenceHistory();
    // Any in-flight neighborhood / MQTT reconfigure is superseded.
    this._nbhdRunId++;
    this._mqttGen++;
    if (this._mqttBridge) { try { this._mqttBridge.stop(); } catch { /* ignore */ } this._mqttBridge = null; }
    if (this._visHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._visHandler);
    }
    this._visHandler = null;
    this._visListenerBound = false;
    const hass = this.hass;
    const close = (): void => { this._sharedDraining = false; try { hass?.close?.(); } catch { /* ignore */ } };
    // A shared publish is several round trips (body chunks, index, read-back);
    // closing now would drop the last edit, so let it finish first.
    if (this._sharedFlushes > 0) { this._sharedDraining = true; void this._sharedFlush.then(close, close); }
    else close();
  }

  // ── Avatar packs ──────────────────────────────────────────────────────────
  // Dynamic-import + register every built-in pack whose effective config says
  // loaded (respecting pack defaults). Pack BODIES are code-split — never static
  // imports — so the startup bundle stays lean. Emits config ONCE at the end so
  // grids / dirty keys refresh. Idempotent (registerPack is a no-op at the same
  // id+version; dynamic import is cached).
  private async _hydrateAvatarPacks(): Promise<void> {
    const cfg = this.store.avatarPacks;
    let changed = false;
    for (const row of AVATAR_PACK_MANIFEST) {
      const c = cfg?.[row.id];
      const defaultLoaded = !row.franchise;   // base packs default loaded; franchise opt-in
      const loaded = c?.loaded ?? defaultLoaded;
      if (!loaded || getPack(row.id)) continue;
      try {
        const mod = await row.load();
        const def = mod.default ?? mod.pack;
        if (def) { registerPack(def, 'builtin'); changed = true; }
      } catch (err) {
        console.warn(`avatar pack "${row.id}" failed to load:`, err);
      }
    }
    // User-imported packs live in IndexedDB (device-local). Register ALL of them
    // so they stay visible / removable in the pack manager even when unloaded —
    // the per-pack config gates loaded/active, so registering an unloaded user
    // pack never activates its members.
    try {
      for (const { id, json } of await loadAllPacks()) {
        if (getPack(id)) continue;
        let parsed: unknown;
        try { parsed = JSON.parse(json); } catch { continue; }
        const v = validatePackJson(parsed);
        if (v.ok && v.pack) { registerPack(v.pack, 'user'); changed = true; }
      }
    } catch (err) {
      console.warn('avatar user packs failed to load:', err);
    }
    if (changed) this.emitConfig();
  }

  // Import a user pack from raw JSON text: validate → persist to IDB → register
  // → mark loaded. Returns { ok } with a readable error on rejection (never
  // throws). save() no-ops outside edit mode, but the config write still lands
  // in-memory so the manager reflects it for the session.
  async importAvatarPack(text: string): Promise<{ ok: boolean; id?: string; error?: string }> {
    let parsed: unknown;
    try { parsed = JSON.parse(text); }
    catch (err) { return { ok: false, error: 'Invalid JSON: ' + (err as Error).message }; }
    const v = validatePackJson(parsed);
    if (!v.ok || !v.pack) return { ok: false, error: v.error ?? 'Invalid pack.' };
    const def = v.pack;
    try { await savePackJson(def.id, JSON.stringify(def)); }
    catch (err) { return { ok: false, error: 'Could not store pack: ' + (err as Error).message }; }
    registerPack(def, 'user');
    this._mutatePackConfig(def.id, c => { c.loaded = true; });   // emits config
    return { ok: true, id: def.id };
  }

  // Remove a user-imported pack: unregister → IDB delete → drop its config entry.
  async removeAvatarPack(id: string): Promise<void> {
    if (id === 'core') return;
    unregisterPack(id);
    try { await deletePackJson(id); } catch { /* best effort */ }
    const packs: AvatarPacksConfig = { ...(this.store.avatarPacks ?? {}) };
    delete packs[id];
    this.store.avatarPacks = Object.keys(packs).length ? packs : undefined;
    setAvatarPacksConfig(this.store.avatarPacks);
    this.save();
    this.emitConfig();
  }

  // Serialize a registered pack's def to pretty JSON (export / update path).
  exportPackJson(id: string): string | null {
    const entry = getPack(id);
    return entry ? JSON.stringify(entry.def, null, 2) : null;
  }

  // Load / register a single pack body on demand (used by setPackLoaded(true)).
  private async _loadAvatarPack(id: string): Promise<boolean> {
    if (getPack(id)) return true;
    const row = AVATAR_PACK_MANIFEST.find(r => r.id === id);
    if (!row) return false;
    try {
      const mod = await row.load();
      const def = mod.default ?? mod.pack;
      if (def) { registerPack(def, 'builtin'); return true; }
    } catch (err) {
      console.warn(`avatar pack "${id}" failed to load:`, err);
    }
    return false;
  }

  private _mutatePackConfig(id: string, mut: (c: AvatarPackConfig) => void): void {
    const packs: AvatarPacksConfig = { ...(this.store.avatarPacks ?? {}) };
    const c: AvatarPackConfig = { ...(packs[id] ?? {}) };
    mut(c);
    packs[id] = c;
    this.store.avatarPacks = packs;
    setAvatarPacksConfig(packs);
    this.save();
    this.emitConfig();
  }

  // Load ↔ unload a pack. Loading triggers the dynamic import + register first.
  async setPackLoaded(id: string, on: boolean): Promise<void> {
    if (on) await this._loadAvatarPack(id);
    this._mutatePackConfig(id, c => { c.loaded = on; });
  }
  setPackActive(id: string, on: boolean): void {
    this._mutatePackConfig(id, c => { c.active = on; });
  }
  // Set the active member subset (undefined = all members active).
  setPackMembers(id: string, members: string[] | undefined): void {
    this._mutatePackConfig(id, c => { c.members = members; });
  }

  // ── Vehicle model packs ───────────────────────────────────────────────────
  // Exact mirror of the avatar-pack hydration above: dynamic-import + register
  // every built-in vehicle pack whose effective config says loaded (respecting
  // pack defaults — base packs loaded, franchise opt-in). Bodies are code-split;
  // never static-import one. Emits config ONCE at the end so the toolbar tab /
  // pack manager / dirty keys refresh. Idempotent.
  private async _hydrateVehiclePacks(): Promise<void> {
    const cfg = this.store.vehiclePacks;
    let changed = false;
    for (const row of VEHICLE_PACK_MANIFEST) {
      const c = cfg?.[row.id];
      const defaultLoaded = !row.franchise;
      const loaded = c?.loaded ?? defaultLoaded;
      if (!loaded || getVehiclePack(row.id)) continue;
      try {
        const mod = await row.load();
        const def = mod.default ?? mod.pack;
        if (def) { registerVehiclePack(def, 'builtin'); changed = true; }
      } catch (err) {
        console.warn(`vehicle pack "${row.id}" failed to load:`, err);
      }
    }
    if (changed) this.emitConfig();
  }

  private async _loadVehiclePack(id: string): Promise<boolean> {
    if (getVehiclePack(id)) return true;
    const row = VEHICLE_PACK_MANIFEST.find(r => r.id === id);
    if (!row) return false;
    try {
      const mod = await row.load();
      const def = mod.default ?? mod.pack;
      if (def) { registerVehiclePack(def, 'builtin'); return true; }
    } catch (err) {
      console.warn(`vehicle pack "${id}" failed to load:`, err);
    }
    return false;
  }

  private _mutateVehiclePackConfig(id: string, mut: (c: VehiclePackConfig) => void): void {
    const packs: VehiclePacksConfig = { ...(this.store.vehiclePacks ?? {}) };
    const c: VehiclePackConfig = { ...(packs[id] ?? {}) };
    mut(c);
    packs[id] = c;
    this.store.vehiclePacks = packs;
    setVehiclePacksConfig(packs);
    this.save();
    this.emitConfig();
  }

  // Load ↔ unload a vehicle pack (loading dynamic-imports + registers first).
  async setVehiclePackLoaded(id: string, on: boolean): Promise<void> {
    if (on) await this._loadVehiclePack(id);
    this._mutateVehiclePackConfig(id, c => { c.loaded = on; });
    if (!on && this.pendingVehicleModelId?.startsWith(id + '/')) this.pendingVehicleModelId = null;
  }
  setVehiclePackActive(id: string, on: boolean): void {
    this._mutateVehiclePackConfig(id, c => { c.active = on; });
    if (!on && this.pendingVehicleModelId?.startsWith(id + '/')) this.pendingVehicleModelId = null;
  }
  // Set the active member subset (undefined = all members active).
  setVehiclePackMembers(id: string, members: string[] | undefined): void {
    this._mutateVehiclePackConfig(id, c => { c.members = members; });
  }

  // Manual full state re-poll (also wired to a topbar button).
  async refreshStates(): Promise<void> {
    if (!this.hass) return;
    // Drop discovery cache: bound sensors may have new entity slugs (e.g.
    // filter zones renamed `fz1`/`fz2`/`fz3`) that an older cached
    // DiscoveredDevice doesn't reflect. Re-running discovery is cheap.
    this.disc.invalidate();
    // Force per-sensor discovery to re-run on the next _onStates so cached
    // discBy entries refresh too.
    for (const sid of Object.keys(this.discBy)) delete this.discBy[sid];
    await this.hass.refreshStates();
    void this.scanBatteryRegistry();   // registry may have gained/lost battery siblings
    // Areas can be renamed / reassigned in HA while the panel is open.
    this.invalidateHaAreaRegistry();
    void this.ensureHaAreaRegistry();
    this.emitConfig();
  }

  private _visListenerBound = false;

  private _onStates(states: Record<string, HassState>, changedId?: string): void {
    if (this._disposed) return;   // connection may outlive dispose() while a shared publish drains
    if (changedId === undefined) {
      const devices = this.disc.listDevices(states);
      const devKey = devices.join('\x00');
      if (devKey !== this._lastDevKey) {
        this._lastDevKey = devKey;
        this.lastDevices = devices;
        this.emitConfig();
      }
    }

    const f = this.floor();
    for (const s of f.sensors) {
      if (!s.deviceSlug) continue;
      if (!this.discBy[s.id]) this.discBy[s.id] = this._discover(s, states);
      this.ensureLiveState(s.id);
    }
    // Detector gating (perf): each detector skips an event whose entity it does
    // not watch. The FIRST event after the watched sets change (store edit /
    // floor switch) runs every detector in full so new bindings seed silently,
    // exactly as a full refresh does.
    const ifc = this._ifaceIds();
    const detId = this._detSeededGen === this._ifaceGen ? changedId : undefined;
    this._detSeededGen = this._ifaceGen;
    this._syncOccupancy(states);
    this._detectDoorbells(states, detId);
    this._detectCameraAlerts(states, detId);
    this._detectApplianceEvents(states, detId);

    // BLE trilateration (live path only): record fresh per-scanner distances and
    // re-solve on new samples. A full refresh (changedId undefined) re-reads
    // every mapped entity; a single change records just that one. Solve cadence
    // follows Bermuda's ~0.1 Hz push rate — never per frame.
    if (this.store.bermudaEnabled !== false && Object.keys(this.bleEntityMap).length) {
      if (changedId === undefined) {
        // Full refresh: stamp each sample with the state's OWN last_updated —
        // Date.now() made a distance HA last reported minutes ago look fresh.
        for (const eid of Object.keys(this.bleEntityMap))
          if (states[eid]) this._recordBleSample(eid, states[eid].last_updated);
        this._solveBle();
        this._fuseIdentities();
      } else if (this.bleEntityMap[changedId]) {
        this._recordBleSample(changedId);
        // Re-solve ONLY the device this sample belongs to, throttled to ~1 Hz
        // per device (trailing edge) — Bermuda pushes one entity per scanner
        // per device, so the old re-solve-everything-per-sample multiplied out.
        this._scheduleBleSolve(this.bleEntityMap[changedId].deviceKey);
      }
    }

    // Geo calibration live counter (live path; device_tracker is not a slow
    // entity). Cheap no-op unless a calibration session is running.
    if (this.geoCalib) this._geoCalibSample(states, changedId);

    // Weather (local sources): recompute when a bound weather/sensor entity
    // changes, or on a full refresh. Open-Meteo runs on its own timer instead.
    // Mutates weatherNow only — the emitConfig that follows on the slow path
    // (these entities are slow-classified) repaints the chip + sidebar.
    const w = this.store.weather;
    if (w && w.source !== 'openmeteo') {
      if (changedId === undefined || ifc.weather.has(changedId)) {
        this._recomputeLocalWeather(states);
      }
    }
    // Weather alerts (independent of the weather source): recompute when the
    // bound alert entity changes or on a full refresh. Config-path (see
    // _isSlowEntity) so the chip badge + sidebar preview repaint on change.
    const alertId = w?.alerts?.entityId;
    if (changedId === undefined || (alertId != null && changedId === alertId)) {
      this._recomputeWeatherAlerts(states);
    }
    // Weather "moment" detection (rain/severe/alert onset → house-wide event
    // bubbles). Idempotent: no-op when nothing transitioned. Runs after both
    // recomputes above so it sees the fresh condition + alert list.
    // Gated: weatherNow / weatherAlerts only change on the recomputes above, so
    // an unrelated entity's event cannot produce a transition.
    if (detId === undefined || ifc.weather.has(detId) || detId === alertId) this._detectWeatherEvents();
    // One-time weather setup on the first full state load (starts the Open-Meteo
    // poll if that source is configured in the local cache). _loadFromHa may
    // replace the config afterward and re-runs _reconfigureWeather itself.
    if (!this._weatherInited && changedId === undefined) {
      this._weatherInited = true;
      this._reconfigureWeather();
    }
    // One-time wall-calendar poll start on the first full state load. Re-run by
    // _applyLoadedStore once the authoritative config lands (both idempotent).
    if (!this._calendarInited && changedId === undefined) {
      this._calendarInited = true;
      this._startCalendarPoll();
    }
    // A bound calendar entity flipping on↔off is a cheap nudge to re-poll the
    // full agenda sooner than the timer (a new/ended event just changed state).
    if (changedId !== undefined && ifc.cal.has(changedId)) {
      void this._refreshCalendars();
    }
    // One-time presence-history recorder start on the first full load (mirrors
    // _weatherInited). Inert unless the user opted IN — this is the recorder,
    // so the guard is the whole point. _applyLoadedStore re-runs it once HA's
    // authoritative config lands; both are idempotent.
    if (!this._presInited && changedId === undefined) {
      this._presInited = true;
      this._reconfigurePresenceHistory();
    }
    // One-time MQTT bridge start from the local-cache config on first full load
    // (mirrors _weatherInited). _applyLoadedStore re-runs it once HA's
    // authoritative config lands; both are idempotent.
    if (!this._mqttInited && changedId === undefined) {
      this._mqttInited = true;
      void this._reconfigureMqtt();
    }
    // One-time Alert Center start on the first full load (auth is done + states
    // arrived, so the WS subscribe / Repairs poll won't race auth). Idempotent;
    // _applyLoadedStore re-runs _reconfigureAlertCenter once HA's config lands.
    if (!this._alertInited && changedId === undefined) {
      this._alertInited = true;
      this._reconfigureAlertCenter();
    }
    // One-time flight/ISS poll start from the local-cache config on the first
    // full load (mirrors _weatherInited). _applyLoadedStore re-runs it once HA's
    // authoritative config lands; both are idempotent.
    if (!this._flightsInited && changedId === undefined) {
      this._flightsInited = true;
      void this._reconfigureFlights();
    }
    // 'entity' flight source: the bound rest-sensor proxy pushed new aircraft.
    // Its id is config-path (see _isSlowEntity) so the sidebar repaints too.
    const fCfg = this.store.flights;
    if (fCfg?.enabled && resolveFlightSource(fCfg.source) === 'entity' && fCfg.entityId
        && (changedId === undefined || changedId === fCfg.entityId)) {
      this._recomputeFlightsFromEntity();
    }

    this.emitLive();

    const slow = changedId === undefined || this._isSlowEntity(changedId);
    if (!slow) return;
    // One-time first-full-load work runs BEFORE the mmWave sync-blocked early
    // return: a drag / zone edit in flight during connect used to postpone the
    // authoritative HA config load (and the BLE / battery scans) until the NEXT
    // full refresh, which might be a tab-refocus away.
    if (changedId === undefined) this._firstFullLoadOnce();
    if (this.mmwaveSyncBlocked()) return;

    this._runFullSync(states);
  }

  private _firstFullLoadOnce(): void {
    // After the first state load, schedule a couple of follow-up syncs.
    // ESPHome can trickle entities in after `get_states` returned, so the
    // initial discovery may be incomplete. Retries cover that window without
    // requiring the user to click on the sensor to force it.
    if (!this._initialSyncDone) {
      this._initialSyncDone = true;
      for (const ms of [500, 2000, 5000]) {
        this._retrySyncTimers.push(setTimeout(() => {
          if (!this.hass) return;
          this.disc.invalidate();
          this._runFullSync(this.hass.states);
        }, ms));
      }
      // Load diorama from HA (source of truth). Localstorage is a cache.
      void this._loadFromHa();
    }

    // One-time Bermuda auto-scan so BLE trilateration works without a manual
    // sidebar click when the house is already set up (people bound / proxies
    // placed). scanBermuda rebuilds bleEntityMap; the next state event onward
    // records samples + solves. Cheap, guarded to run once.
    if (!this._bleAutoScanned && this.store.bermudaEnabled !== false) {
      this._bleAutoScanned = true;
      const wantsBle = (this.store.people ?? []).some(p => p.bermudaDeviceId)
        || this.store.floors.some(fl => (fl.bleProxies ?? []).length > 0);
      if (wantsBle) void this.scanBermuda();
    }

    // One-time battery-sibling registry scan (first full state snapshot). Cheap;
    // batteryFor() no-ops gracefully until it lands.
    if (!this._batteryRegLoaded) void this.scanBatteryRegistry();
  }

  // Pull the persisted config registry from HA (source of truth). Runs once,
  // after the first full state sync. Migrates the legacy single-store `diorama`
  // key on first run. Falls back to the localStorage caches on any failure.
  private async _loadFromHa(): Promise<void> {
    if (!this.hass || this._haStoreLoaded) return;
    this._haStoreLoaded = true;
    try {
      if (await this._loadConfigs() || this._disposed) return;
      // Not readable yet. A device with its own cached plan keeps showing (and
      // saving) THAT under its own id; one without has only a blank placeholder.
      let cached = false;
      try { cached = localStorage.getItem(STORE_KEY) !== null; } catch { /* no storage */ }
      if (!cached) this._bodyUnread = true;
      console.warn('HA storage could not be read — retrying.');
      this._retrySyncTimers.push(setTimeout(() => {
        this._haStoreLoaded = false;
        void this._loadFromHa();
      }, 5000));
    } catch (err) {
      console.warn('HA storage load failed (using local cache):', err);
    }
  }

  // Config load order: index (HA → cache → migrate) then the ACTIVE body
  // (HA → active-body cache), applied through the shared normalization.
  // configIndex / activeConfigId / the index mirror change only once the body is
  // in hand: until then the screen (and the body cache) hold the plan of the OLD
  // activeConfigId, and a save landing meanwhile must go there.
  // Returns false, with nothing changed, when HA's storage could not be read.
  private async _loadConfigs(): Promise<boolean> {
    if (!this.hass) return true;
    const sharedReady = this._refreshSharedIndexOnly();   // never rejects
    let index = await this._readUserData<ConfigIndex>(Planner.INDEX_KEY);
    if (index) this._indexRead = true;
    if (!index || !Array.isArray(index.configs) || index.configs.length === 0) {
      index = loadConfigsCache();
    }
    if (!index || !Array.isArray(index.configs) || index.configs.length === 0) {
      index = await this._migrateLegacy();
      if (!index) return false;
    }
    // Shared configurations (www/diorama/shared/) — fetched BEFORE the active id
    // is validated, because the last-active config may be a shared one this
    // user has no user_data entry for. Inert offline / unreachable.
    await sharedReady;
    if (!index.configs.some(c => c.id === index!.activeId) && !this.isSharedConfig(index.activeId)) {
      index.activeId = index.configs[0].id;
    }
    // Does this device's body cache hold THIS config?
    let cachedHere = false;
    try {
      cachedHere = loadConfigsCache()?.activeId === index.activeId && localStorage.getItem(STORE_KEY) !== null;
    } catch { /* no storage */ }
    let body = await this._loadBody(index.activeId);
    if (this._loadedSharedAt === Planner.SHARED_UNREAD && !cachedHere
        && this.isSharedConfig(index.activeId) && !index.configs.some(c => c.id === index!.activeId)) {
      // A shared-only active config whose file can't be read right now and that
      // this device has no cached copy of: fall back to this user's first own
      // config (_loadBody only had a blank default to offer).
      index.activeId = index.configs[0].id;
      body = await this._loadBody(index.activeId);
    }
    if (!body && this._loadedUnread) return false;
    this.configIndex = index;
    this.activeConfigId = index.activeId;
    saveConfigsCache(index);
    this._startSharedPoll();
    if (body) {
      this._applyLoadedStore(body);
    } else {
      // Nothing stored anywhere for the active id — promote the current cache.
      this._bodyUnread = false;
      await this._writeBody(index.activeId, this.store);
      this._reconfigureWeather();
      this.emitConfig();
    }
    return true;
  }

  // What is on screen is a blank placeholder: the active config's stored body
  // could not be read and this device has no cached plan. Nothing may be saved
  // until a load succeeds, or the blank would overwrite the real plan.
  private _bodyUnread = false;
  private _loadedUnread = false;   // _loadBody's last null meant "unreadable", not "absent"
  private _indexRead = false;      // HA has returned a registry index this session

  // getUserData answers null both for "nothing stored" and for a failed request
  // (e.g. the socket dropped mid-read), so a null is asked for once more.
  private async _readUserData<T>(key: string): Promise<T | null> {
    if (!this.hass) return null;
    return await this.hass.getUserData<T>(key) ?? await this.hass.getUserData<T>(key);
  }

  // First-run migration: the legacy single-store `diorama` key becomes config
  // { id:'default', name:'Default' } (body copied to diorama-cfg-default, index
  // written). Legacy key is LEFT in place but never written again. If legacy is
  // empty, seed the default body from the current (cached / default) store.
  // null = HA refused the write (so the empty reads before it prove nothing).
  private async _migrateLegacy(): Promise<ConfigIndex | null> {
    let base = this.store;
    if (this.hass) {
      const legacy = await this._readUserData<Store>(Planner.HA_STORE_KEY);
      if (legacy && Array.isArray(legacy.floors) && legacy.floors.length > 0) base = legacy;
    }
    const index: ConfigIndex = {
      version: 1, activeId: 'default',
      configs: [{ id: 'default', name: 'Default', updatedAt: Date.now() }],
    };
    if (await this._writeBody('default', base) === false) return null;
    await this.hass?.setUserData(Planner.INDEX_KEY, index);
    return index;
  }

  // Read a config body from HA; fall back to the active-body cache only for the
  // active id (that's the one diorama:store:v1 mirrors). null if nowhere, or —
  // with _loadedUnread set — if HA could not be read.
  private async _loadBody(id: string): Promise<Store | null> {
    this._loadedUnread = false;
    if (!this.hass) return null;
    this._loadedSharedAt = Planner.SHARED_UNREAD;
    if (this.isSharedConfig(id)) {
      await this._sharedFlush;   // our own publish may still be writing this file
      const sb = await this._fetchSharedBody(id);
      if (sb) { this._loadedSharedAt = sb.updatedAt; return sb.store; }
      // Unreadable: what follows is a possibly months-old private copy / cache.
      // Fine to LOOK at, but SHARED_UNREAD keeps _flushShared from publishing it.
    }
    const remote = await this._readUserData<Store>(cfgBodyKey(id));
    if (remote && Array.isArray(remote.floors) && remote.floors.length > 0) return remote;
    // An index HA served before and no longer does = storage is unreachable.
    this._loadedUnread = remote === null && this._indexRead
      && await this._readUserData(Planner.INDEX_KEY) === null;
    let haveCache = false;
    try { haveCache = localStorage.getItem(STORE_KEY) !== null; } catch { /* no storage */ }
    // (without a cache loadStore() is a blank default)
    if (id === this.activeConfigId && (haveCache || !this._loadedUnread)) {
      const cached = loadStore();
      if (cached && Array.isArray(cached.floors) && cached.floors.length > 0) return cached;
    }
    return null;
  }

  private async _writeBody(id: string, store: Store): Promise<boolean> {
    if (!this.hass) return false;
    try { return await this.hass.setUserData(cfgBodyKey(id), store); }
    catch (err) { console.warn('config body write failed:', err); return false; }
  }

  // Apply a loaded / imported / switched Store through the SAME normalization
  // the initial load uses — the field list lives ONLY here (the _loadFromHa
  // explicit-list gotcha: any new top-level Store field MUST be added here).
  // Resets transient view state like a floor switch, rewrites the active-body
  // cache, reconfigures weather, and emits config. Suppresses save-back while
  // applying so the fresh payload isn't immediately pushed back.
  private _applyLoadedStore(remote: Store): void {
    if (this._disposed) return;   // torn down — never restart timers / polls
    // A debounced save queued BEFORE this load (an edit made against the local
    // cache while HA was still loading, or against the old config) must not
    // fire afterwards and push the stale pre-load body over the fresh one.
    // Every registry-op caller already flushes deliberately before getting here.
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; }
    this._activeSharedAt = this._loadedSharedAt;
    this._loadedSharedAt = Planner.SHARED_UNREAD;
    this._bodyUnread = false;
    this._storeRev++;   // a whole new store — every binding-derived set is stale
    this._suppressHaSave = true;
    try {
      // Prefer the loaded store's own current floor (a fresh load / switch).
      this.store = this._normalizeStore(remote, remote.currentFloorId ?? null);
      // Reflect the authoritative pack config into the registry snapshot so
      // resolveAvatar / activeAvatarIds see it, then re-hydrate loaded packs.
      setAvatarPacksConfig(this.store.avatarPacks);
      setVehiclePacksConfig(this.store.vehiclePacks);
      void this._hydrateAvatarPacks();
      void this._hydrateVehiclePacks();
      // Reset transient view state to match the loaded store.
      this.activeMotionId = null;
      this.activeRoamerId = null;
      this.activeEnvId = null;
      this.activeBleId = null;
      this.activeAlarmId = null;
      this.activeCalendarId = null;
      this.activeThermoId = null;
      this.activeSafetyId = null;
      this.activeAlertBeaconId = null;
      this.activeRobotId = null;
      this.activeCameraId = null;
      this.activeProjectorId = null;
      this.activeValveId = null;
      this.activePlugId = null;
      this.activeInfoId = null;
      this.activeActionId = null;
      this.activePZoneId = null;
      this.activeGroundAreaId = null;
      this.activePoolId = null;
      this.activeVoidAreaId = null;
      this.activeRulerId = null;
      this.robotStates = {};
      this.activePersonId = null;
      this.selectedVertex = null;
      // Fresh session: a restored selection is COLD (the user hasn't touched it),
      // so the destructive keys stay gated until a genuine selection happens.
      this.selectionHot = false;
      this.newlyPlacedFocus = null;
      this.viewCenter = null;
      this.zoom = 1;
      // Device-local viewport restore. Runs AFTER the reset above (so a miss
      // leaves the classic fit-to-canvas default) and only for the config +
      // floor the entry was written for — which is exactly why a config
      // switch / new / import needs no invalidation: those all mint a new
      // `activeConfigId`, so the stored entry simply can't match. Every caller
      // of _applyLoadedStore sets `activeConfigId` BEFORE calling.
      if (this.viewPersist) {
        const vf = this.floor();
        const sv = vf && loadView2d(browserViewStorage(), this.activeConfigId, vf.id, vf.w, vf.d);
        if (sv) { this.viewCenter = { x: sv.cx, y: sv.cy }; this.zoom = sv.zoom; }
      }
      this.drag = null;
      this.editZone = null;
      this.drawingWall = null;
      this.drawingPresenceZone = null;
      this.drawingGroundArea = null;
      this.drawingVoidArea = null;
      this.drawingPath = null;
      this.drawingPoolArea = null;
      this.drawingExclusion = null;
      this.drawingRuler = null;
      this.pickingDimWalls = false;
      this.landmarkSuggestId = null;
      this.showDetails = this.store.showDetails === true;
      this.useRawTargets = this.store.useRawTargets === true;
      // Mirror to localStorage as the ACTIVE config body cache.
      saveStore(this.store);
    } finally {
      this._suppressHaSave = false;
    }
    // Re-apply the weather source now that the authoritative config loaded
    // (restarts / stops the Open-Meteo poll, recomputes local sources).
    this._reconfigureWeather();
    // (Re)start the wall-calendar poll to match the authoritative config.
    this._calendarInited = true;
    this._startCalendarPoll();
    // (Re)start the MQTT bridge to match the authoritative config.
    this._mqttInited = true;
    void this._reconfigureMqtt();
    // (Re)resolve the OpenFreeMap neighborhood overlay to match the config +
    // geo fit (inert unless enabled + a calibrated landmark exists).
    void this._reconfigureNeighborhood();
    // (Re)start the flight/ISS polls to match the authoritative config (inert
    // unless enabled + an observer origin resolves).
    this._flightsInited = true;
    void this._reconfigureFlights();
    // (Re)start the Alert Center collectors to match the authoritative config
    // (honors the enabled toggle; only starts once a connection exists).
    if (this._alertInited) this._reconfigureAlertCenter();
    // (Re)start the presence-history recorder to match the authoritative config.
    // A config switch also invalidates the loaded overlay (different floors).
    this._presInited = true;
    this._reconfigurePresenceHistory();
    this.presenceHeat = null;
    this._presHeatKey = '';
    // A fresh config load / switch / import invalidates undo history (and this
    // is the single funnel for initial load + every registry op — so the stacks
    // clear in ONE place). Baseline is the just-loaded store.
    this._resetUndoHistory();
    this.emitConfig();
  }

  // Normalize a loaded / imported / restored Store through the explicit field
  // list (the _loadFromHa gotcha: any new top-level Store field MUST be added
  // here) + repairFloor on each floor. `preferFloorId` keeps that floor current
  // when it still exists (undo preserves the view; a load passes the loaded
  // store's own current floor). Pure — sets nothing on `this`.
  private _normalizeStore(remote: Store, preferFloorId: string | null): Store {
    const floors = remote.floors.map(f => repairFloor(f));
    // An unbound toilet's localState 'on' is a ~4 s FLUSH one-shot, never a
    // sustained state — if a save landed mid-flush the store carries a stale
    // 'on'. Never restore one (it would otherwise read as a flush in progress).
    for (const fl of floors) {
      for (const fu of fl.furniture ?? []) {
        if (fu.localState === 'on' && !fu.entity_id && furnitureKind(fu) === 'toilet') fu.localState = 'off';
      }
    }
    const currentFloorId = preferFloorId && floors.some(f => f.id === preferFloorId)
      ? preferFloorId : floors[0].id;
    return {
      v: 2,
      floors,
      currentFloorId,
      activeSensorId: null,
      coverage:      remote.coverage      ?? true,
      imperial:      remote.imperial      ?? false,
      showDetails:   remote.showDetails   ?? false,
      useRawTargets: remote.useRawTargets ?? false,
      showMotionZones: remote.showMotionZones ?? true,
      // Pass-through settings objects. scene3d was silently DROPPED here for a
      // while (3D appearance reset on every load) — keep every new top-level
      // Store field in this list.
      scene3d:        remote.scene3d        ?? undefined,
      views3d:        remote.views3d        ?? undefined,
      layers2d:       remote.layers2d       ?? undefined,
      layerPresets2d: remote.layerPresets2d ?? undefined,
      customObjects:  remote.customObjects  ?? undefined,
      people:         remote.people         ?? undefined,
      bermudaEnabled: remote.bermudaEnabled ?? undefined,
      bleShowUnknown: remote.bleShowUnknown ?? undefined,
      weather:        remote.weather        ?? undefined,
      geo:            remote.geo            ?? undefined,
      mqttBridge:     remote.mqttBridge     ?? undefined,
      // Alert Center config (source toggles / severity floor / showInKiosk).
      // Was MISSING from this list — the whole block silently reset on every
      // load / undo / config switch / import.
      alerts:         remote.alerts         ?? undefined,
      neighborhood:   remote.neighborhood   ?? undefined,
      flights:        remote.flights        ?? undefined,
      avatarPacks:    remote.avatarPacks    ?? undefined,
      vehiclePacks:   remote.vehiclePacks   ?? undefined,
      notes:          remote.notes          ?? undefined,
      avatarInteractions: remote.avatarInteractions ?? undefined,
      avatarCostumes: remote.avatarCostumes ?? undefined,
      avatarProps: remote.avatarProps ?? undefined,
      showFloorStats: remote.showFloorStats ?? undefined,
      bgText:         remote.bgText         ?? undefined,
      bgTexts:        this._migrateBgTexts(remote),
      heatmap:        remote.heatmap        ?? undefined,
      compass:        remote.compass        ?? undefined,
      // Presence-history SETTINGS only (two scalars). The recorded history
      // itself lives in device-local IndexedDB and is deliberately absent from
      // Store — so it never rides export / import / switchConfig (design §F).
      presenceHistory: remote.presenceHistory ?? undefined,
    };
  }

  // Resolve the persisted background-text list, migrating the legacy single
  // `bgText` config into a one-entry `bgTexts` list ONCE (when bgTexts is absent
  // and the legacy config has a non-off mode with content). Runs in the same
  // normalize path as every load/import/undo, so migration is idempotent — once
  // `bgTexts` exists we use it and the legacy field is never read again. Caps the
  // list at 6 entries and drops malformed rows.
  private _migrateBgTexts(remote: Store): BgTextEntry[] | undefined {
    if (Array.isArray(remote.bgTexts)) {
      const modes: BgTextEntryMode[] = ['sky', 'banner', 'grass', 'train', 'chopper', 'road'];
      // WHOLE-ENTRY passthrough (shallow copy so we never alias the caller's
      // objects). This used to rebuild each row FIELD-BY-FIELD from a hard-coded
      // whitelist — every per-entry field added after that list was written
      // (aircraft / scale / grassAreaId / faceCamera / rotationDeg, and now the
      // five colour fields) was silently DROPPED on every load, undo and import,
      // so placement / size / static-rotation "reset to auto" on reload
      // (user-reported). Item arrays elsewhere in the store pass through
      // untouched for exactly this reason; only `id` + `mode` are validated,
      // because those two are what the rig keying and the mode switch depend on.
      const out = remote.bgTexts
        .filter(e => e && typeof e.id === 'string' && modes.includes(e.mode))
        .slice(0, 6)
        // MODE MIGRATION (the news chopper stopped being a mode when the banner
        // tow-craft roster landed): `{mode:'chopper'}` becomes the equivalent
        // banner entry towing `news_chopper`, which renders identically — same
        // build, same opposite/higher/tighter orbit, same corner-hung banner —
        // while gaining the whole craft dropdown. IDEMPOTENT (a banner row is
        // left alone, and re-running on the migrated row is a no-op) and every
        // other field survives via the whole-entry spread, colours included. An
        // `aircraft` already on a chopper row wins, so a hand-edited config that
        // pre-picked a craft is honoured instead of being stomped.
        .map(e => e.mode === 'chopper'
          ? { ...e, mode: 'banner' as BgTextEntryMode, aircraft: e.aircraft ?? 'news_chopper' }
          : { ...e });
      return out.length ? out : undefined;
    }
    const bt = remote.bgText;
    if (bt && (bt.mode ?? 'off') !== 'off') {
      const hasContent = !!(bt.entityId || (bt.text ?? '').trim());
      if (hasContent) {
        return [{
          id: 'bt_' + Math.random().toString(36).slice(2, 9),
          mode: bt.mode as BgTextEntryMode,
          text: bt.text, entityId: bt.entityId, format: bt.format,
        }];
      }
    }
    return undefined;
  }

  // ── Configuration registry API (Batch B) ─────────────────────────────────
  // All mutating ops are edit-mode-only (guarded like save()). Kiosk/view can't
  // reach them (settings tabs are edit-only) but the guard is belt-and-braces.

  // The MERGED view: this user's own configs (user_data) + every shared config
  // (www/diorama/shared/index.json). A shared id this user also owns is listed
  // once, marked shared, with the shared name/updatedAt. The persisted per-user
  // index never carries shared entries (see ConfigMeta).
  listConfigs(): ConfigMeta[] {
    if (!this.configIndex) return [];
    const shared = new Map((this._sharedIndex?.configs ?? []).map(c => [c.id, c] as const));
    const out: ConfigMeta[] = this.configIndex.configs.map(c => {
      const sh = shared.get(c.id);
      if (!sh) return { ...c };
      shared.delete(c.id);
      return { id: c.id, name: sh.name, updatedAt: sh.updatedAt, shared: true,
               ...(sh.sharedBy ? { sharedBy: sh.sharedBy } : {}) };
    });
    for (const sh of shared.values()) {
      out.push({ id: sh.id, name: sh.name, updatedAt: sh.updatedAt, shared: true,
                 ...(sh.sharedBy ? { sharedBy: sh.sharedBy } : {}) });
    }
    // The active config always appears (e.g. a shared one another user just
    // unshared, still open here until the user switches away).
    if (!out.some(c => c.id === this.activeConfigId)) {
      out.push({ id: this.activeConfigId, name: this._activeNameHint ?? this.activeConfigId, updatedAt: 0 });
    }
    return out;
  }
  get lastSavedAt(): number | null { return this._lastSavedAt; }

  private _newConfigId(name: string): string {
    const slug = (name || 'config').toLowerCase().replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '').slice(0, 24) || 'config';
    const taken = new Set([...(this.configIndex?.configs ?? []), ...(this._sharedIndex?.configs ?? [])]
      .map(c => c.id));
    let id = slug + '-' + Math.random().toString(36).slice(2, 7);
    while (taken.has(id)) id = slug + '-' + Math.random().toString(36).slice(2, 7);
    return id;
  }

  // Explicit immediate write of the active config (cancels the debounce).
  async saveConfigNow(): Promise<void> {
    if (this.uiMode !== 'edit' || this._bodyUnread) return;
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; }
    saveStore(this.store);
    await this._flushSave();
  }

  // Switch the active config: flush the current config's pending save, load the
  // target body, persist activeId, and swap the store through the SAME
  // normalization as initial load (full emitConfig + view/tool/selection reset).
  async switchConfig(id: string): Promise<void> {
    if (this.uiMode !== 'edit' || !this.configIndex) return;
    if (id === this.activeConfigId) return;
    if (!this._hasConfig(id)) return;
    // Flush any pending save of the CURRENT config first so its edits aren't
    // lost AND don't land on the new body (the debounce uses activeConfigId).
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
    const loaded = await this._loadBody(id);
    // A shared config whose file can't be read must NOT fall back to a blank
    // store — the next save would publish that blank over everyone's plan.
    // Nor to this user's own pre-share copy, for the same reason.
    if (this._loadedSharedAt === Planner.SHARED_UNREAD && this.isSharedConfig(id)) {
      this.sharedLastError = 'Could not read the shared configuration file — not switched.';
      this.emitConfig();
      return;
    }
    // Same for a private one: a blank would be saved over the unread plan.
    if (!loaded && this._loadedUnread) {
      console.warn('Could not read that configuration from Home Assistant — not switched.');
      this.emitConfig();
      return;
    }
    // Edits made while the body loaded still belong to the OLD config.
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
    const body = loaded ?? defaultStore();
    // Id and store change in the SAME tick (here and in every op below): a save
    // firing between them would write the old plan under the new id.
    this.activeConfigId = id;
    this.configIndex.activeId = id;
    saveConfigsCache(this.configIndex);
    // _applyLoadedStore rewrites the diorama:store:v1 cache to the new body, so
    // a stale cache from config A never paints config B's session.
    this._applyLoadedStore(body);
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
  }

  // Clone the current store under a new id + switch to it.
  async saveConfigAs(name: string): Promise<string> {
    if (this.uiMode !== 'edit' || !this.configIndex) return '';
    // Persist the current config first so its body reflects the latest edits.
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
    const id = this._newConfigId(name);
    const clone = JSON.parse(JSON.stringify(this.store)) as Store;
    await this._writeBody(id, clone);
    this.configIndex.configs.push({ id, name: name || 'Untitled', updatedAt: Date.now() });
    this.configIndex.activeId = id;
    this.activeConfigId = id;
    saveConfigsCache(this.configIndex);
    this._applyLoadedStore(clone);
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
    return id;
  }

  // Start a brand-new config from a FRESH default store + switch to it. Same
  // semantics as saveConfigAs except the new body is defaultStore() (all
  // top-level Store fields at their first-boot defaults) instead of a clone of
  // the current store — so it never bleeds the old config's floors/notes.
  async newConfig(name: string): Promise<string> {
    if (this.uiMode !== 'edit' || !this.configIndex) return '';
    // Persist the current config first so its pending edits land on the OLD
    // body (the debounce keys off activeConfigId, so flush before switching).
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
    const id = this._newConfigId(name);
    const fresh = defaultStore();
    await this._writeBody(id, fresh);
    this.configIndex.configs.push({ id, name: name || 'Untitled', updatedAt: Date.now() });
    this.configIndex.activeId = id;
    this.activeConfigId = id;
    saveConfigsCache(this.configIndex);
    this._applyLoadedStore(fresh);
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
    return id;
  }

  // Create a new config from a Sweet Home 3D structural import. Mirrors
  // newConfig() but seeds the body with the CONVERTED floors instead of a fresh
  // default's single empty floor: defaultStore() for every top-level Store
  // field at its first-boot default, then replace floors (each passed through
  // repairFloor so every backfilled array is present). See src/sh3d.ts.
  async importSh3dConfig(name: string, floors: Floor[]): Promise<{ ok: boolean; id?: string; error?: string }> {
    if (this.uiMode !== 'edit') return { ok: false, error: 'Editing disabled.' };
    if (!this.configIndex) return { ok: false, error: 'Configs not loaded yet.' };
    if (!floors.length) return { ok: false, error: 'Nothing to import (no floors).' };
    // Flush the current config's pending save onto the OLD body before switching.
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
    const id = this._newConfigId(name);
    const fresh = defaultStore();
    fresh.floors = floors.map(f => repairFloor(f));
    fresh.currentFloorId = fresh.floors[0].id;
    await this._writeBody(id, fresh);
    this.configIndex.configs.push({ id, name: name || 'Imported', updatedAt: Date.now() });
    this.configIndex.activeId = id;
    this.activeConfigId = id;
    saveConfigsCache(this.configIndex);
    this._applyLoadedStore(fresh);
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
    return { ok: true, id };
  }

  async renameConfig(id: string, name: string): Promise<void> {
    if (this.uiMode !== 'edit' || !this.configIndex) return;
    const sh = this._sharedIndex?.configs.find(c => c.id === id);
    if (sh && name) {
      // Shared: the name lives in the shared index (updatedAt unchanged — the
      // body didn't change, so other clients must not reload for a rename).
      await this._writeSharedIndexEntry(id, prev => prev ? { ...prev, name } : null, false);
    }
    const meta = this.configIndex.configs.find(c => c.id === id);
    if (!meta) { if (sh) this.emitConfig(); return; }
    meta.name = name || meta.name;
    meta.updatedAt = Date.now();
    saveConfigsCache(this.configIndex);
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
    this.emitConfig();
  }

  // Delete a config. Refuses when it's the only one. If active, switches to the
  // first remaining. The body is tombstoned (empty {} — some HA builds reject a
  // null set_user_data value) and dropped from the index.
  async deleteConfig(id: string): Promise<void> {
    if (this.uiMode !== 'edit' || !this.configIndex) return;
    if (this.configIndex.configs.length <= 1) return;   // never delete the last one
    if (!this.configIndex.configs.some(c => c.id === id)) return;
    if (this.isSharedConfig(id)) return;   // unshare first (deleting would orphan everyone's copy)
    const wasActive = id === this.activeConfigId;
    const first = this.configIndex.configs.find(c => c.id !== id)!.id;
    let body: Store | null = null;
    if (wasActive) {
      // Read the plan we land on FIRST (while the body cache still belongs to the
      // deleted id, so it can't be mistaken for this one); unreadable = no delete.
      body = await this._loadBody(first);
      if (!body && this._loadedUnread) {
        console.warn('Could not read the remaining configuration — nothing deleted.');
        return;
      }
      if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; }
    }
    try { await this.hass?.setUserData(cfgBodyKey(id), {}); } catch { /* best effort */ }
    this.configIndex.configs = this.configIndex.configs.filter(c => c.id !== id);
    if (wasActive) {
      this.configIndex.activeId = first;
      this.activeConfigId = first;
    }
    saveConfigsCache(this.configIndex);
    if (wasActive) this._applyLoadedStore(body ?? defaultStore());
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
    if (!wasActive) this.emitConfig();
  }

  // Full export envelope. Serializes the WHOLE store (nothing stripped) +
  // pulls the user-imported avatar pack bodies from IndexedDB so an import on a
  // fresh browser is self-contained.
  async exportConfig(): Promise<DioramaEnvelope> {
    const name = this.listConfigs().find(c => c.id === this.activeConfigId)?.name ?? 'Diorama';
    return this._buildEnvelope(name, this.store);
  }

  // The export envelope for `store` under `name` — ALSO the shared-file format,
  // so a shared `<id>.json` is importable by hand.
  private async _buildEnvelope(name: string, src: Store): Promise<DioramaEnvelope> {
    const store = JSON.parse(JSON.stringify(src)) as Store;
    let userAvatarPacks: AvatarPackDef[] | undefined;
    try {
      const defs: AvatarPackDef[] = [];
      for (const { json } of await loadAllPacks()) {
        try {
          const v = validatePackJson(JSON.parse(json));
          if (v.ok && v.pack) defs.push(v.pack);
        } catch { /* skip malformed */ }
      }
      if (defs.length) userAvatarPacks = defs;
    } catch { /* IDB unavailable */ }
    return { diorama: 2, name, exportedAt: new Date().toISOString(), store, userAvatarPacks };
  }

  // Import an envelope OR a legacy bare-store JSON as a NEW config + switch to
  // it. Never overwrites the current config. Returns { ok } with a readable
  // error (never throws).
  async importConfig(text: string, fallbackName = 'Imported'): Promise<{ ok: boolean; id?: string; error?: string }> {
    if (this.uiMode !== 'edit') return { ok: false, error: 'Editing disabled.' };
    if (!this.configIndex) return { ok: false, error: 'Configs not loaded yet.' };
    let parsed: unknown;
    try { parsed = JSON.parse(text); }
    catch (err) { return { ok: false, error: 'Invalid JSON: ' + (err as Error).message }; }
    const p = parsed as Record<string, unknown> | null;
    let store: Store;
    let name = fallbackName;
    let userPacks: unknown[] | undefined;
    if (p && p.diorama === 2 && p.store && Array.isArray((p.store as Store).floors)) {
      store = p.store as Store;
      if (typeof p.name === 'string' && p.name.trim()) name = p.name;
      if (Array.isArray(p.userAvatarPacks)) userPacks = p.userAvatarPacks;
    } else if (p && Array.isArray((p as unknown as Store).floors)) {
      store = p as unknown as Store;   // legacy bare store
    } else {
      return { ok: false, error: 'Not a Diorama export (no floors).' };
    }
    // Validate BEFORE writing anything: `{"floors":[]}` used to pass the shape
    // check, write a body + index entry, and only then throw inside
    // _normalizeStore (floors[0].id) — leaving a broken config in the registry.
    if (store.floors.length === 0 || !store.floors.every(f => f && typeof f === 'object')) {
      return { ok: false, error: 'Not a Diorama export (no floors).' };
    }
    try { this._normalizeStore(JSON.parse(JSON.stringify(store)) as Store, null); }
    catch (err) { return { ok: false, error: 'Invalid Diorama export: ' + (err as Error).message }; }
    // Flush the CURRENT config's pending save onto the OLD body before
    // switching — every other switch path does this (the debounce keys off
    // activeConfigId, so an unflushed edit would otherwise be lost).
    if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
    if (userPacks) await this._importUserPacks(userPacks);
    const id = this._newConfigId(name);
    const clone = JSON.parse(JSON.stringify(store)) as Store;
    await this._writeBody(id, clone);
    this.configIndex.configs.push({ id, name: name || 'Imported', updatedAt: Date.now() });
    this.configIndex.activeId = id;
    this.activeConfigId = id;
    saveConfigsCache(this.configIndex);
    this._applyLoadedStore(clone);
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
    return { ok: true, id };
  }

  // Register user-imported avatar packs (from an envelope) into IDB + the
  // registry, skipping id collisions with builtins / already-present packs.
  private async _importUserPacks(defs: unknown[]): Promise<void> {
    for (const raw of defs) {
      const v = validatePackJson(raw);
      if (!v.ok || !v.pack) continue;
      const def = v.pack;
      if (getPack(def.id)) continue;   // skip collisions (builtins / existing)
      try {
        await savePackJson(def.id, JSON.stringify(def));
        registerPack(def, 'user');
      } catch (err) {
        console.warn('avatar pack import failed:', err);
      }
    }
  }

  // ── Shared configurations (www/diorama/shared/ — see src/shared-config.ts) ──
  // READS: plain same-origin fetches of /local/diorama/shared/*.json (every HA
  // user can read them). WRITES: a user-pasted `shell_command`, in base64
  // chunks (the 128 KiB argv cap), atomically replaced by the script. Inert
  // offline (LocalApi) and before a connection exists. The per-user user_data
  // index never carries shared entries — listConfigs() merges at read time.
  static readonly SHARED_POLL_MS = 120_000;
  // 'unknown' = no write attempted yet this session (the command may or may not
  // exist); 'needs-command' = HA said the service doesn't exist.
  sharedStatus: 'unknown' | 'ok' | 'needs-command' | 'error' = 'unknown';
  sharedLastError: string | null = null;
  private _sharedIndex: SharedIndex | null = null;
  private _sharedTimer: ReturnType<typeof setInterval> | null = null;
  // updatedAt of the shared version the ACTIVE config was loaded from / last
  // written as. A shared index stamp that differs = another user's edit.
  // SHARED_UNREAD = what is on screen did NOT come from the shared file, so it
  // must never be published over it (the next poll reloads instead).
  private static readonly SHARED_UNREAD = -1;
  private _activeSharedAt = Planner.SHARED_UNREAD;
  // The stamp _loadBody just read; _applyLoadedStore adopts it with the store.
  private _loadedSharedAt = Planner.SHARED_UNREAD;
  private _lastLocalEditAt = 0;
  private _activeNameHint: string | null = null;
  // Shared writes are SERIALIZED: two overlapping flushes of the same file
  // would interleave chunks (the script then rejects the sequence).
  private _sharedChain: Promise<unknown> = Promise.resolve();
  private _sharedBusy = 0;
  // Whole publishes (body + index) in flight, and a promise for all of them.
  private _sharedFlushes = 0;
  private _sharedFlush: Promise<unknown> = Promise.resolve();
  private _sharedDraining = false;   // disposed, but a publish is still finishing
  private _sharedIndexRev = 0;       // bumped by our own index writes

  get sharingAvailable(): boolean {
    return !!this.hass && !this.isOffline && (!this._disposed || this._sharedDraining)
      && typeof globalThis.fetch === 'function';
  }
  isSharedConfig(id: string): boolean {
    return !!this._sharedIndex?.configs.some(c => c.id === id);
  }
  private _hasConfig(id: string): boolean {
    return !!this.configIndex?.configs.some(c => c.id === id) || this.isSharedConfig(id);
  }
  // Unshare permission: admins (or unknown — the standalone client can't tell;
  // HA's own service permissions still apply), or the user who owns a copy of
  // it in their own registry (i.e. the one who shared it).
  canUnshare(id: string): boolean {
    if (!this.isSharedConfig(id)) return false;
    if (this.configIndex?.configs.some(c => c.id === id)) return true;
    return this.hass?.isAdmin?.() !== false;
  }

  private _setSharedStatus(st: Planner['sharedStatus'], err: string | null = null): void {
    const changed = st !== this.sharedStatus || err !== this.sharedLastError;
    this.sharedStatus = st;
    this.sharedLastError = err;
    if (changed) this.emitConfig();
  }

  private _startSharedPoll(): void {
    if (this._sharedTimer || !this.sharingAvailable || typeof setInterval === 'undefined') return;
    this._sharedTimer = setInterval(() => { void this.refreshSharedIndex(); }, Planner.SHARED_POLL_MS);
  }

  // GET one shared file. 'missing' = 404 OR a non-JSON 200 (HA answers an
  // unknown /local path with its frontend shell on some installs).
  private async _fetchShared(name: string, v: string | number):
    Promise<{ status: 'ok'; json: unknown } | { status: 'missing' } | { status: 'fail'; error: string }> {
    if (!this.sharingAvailable) return { status: 'fail', error: 'offline' };
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ac ? setTimeout(() => ac.abort(), 10_000) : null;
    try {
      const r = await globalThis.fetch(sharedUrl(this.haBaseUrl, name, v),
        { cache: 'no-store', credentials: 'same-origin', ...(ac ? { signal: ac.signal } : {}) });
      if (r.status === 404) return { status: 'missing' };
      if (!r.ok) return { status: 'fail', error: `HTTP ${r.status}` };
      const text = await r.text();
      try { return { status: 'ok', json: JSON.parse(text) }; }
      catch { return { status: 'missing' }; }
    } catch (err) {
      return { status: 'fail', error: (err as Error)?.message || String(err) };
    } finally { if (t) clearTimeout(t); }
  }

  // Fresh shared index: parsed index, empty when none exists yet, null when the
  // fetch itself failed (callers keep what they had).
  private async _fetchSharedIndex(): Promise<SharedIndex | null> {
    const r = await this._fetchShared(SHARED_INDEX_NAME, Date.now());
    if (r.status === 'fail') return null;
    // A proxy / login page answering 200 also reads as 'missing'. An index we
    // have already read doesn't vanish — treating it as empty would let the next
    // read-modify-write drop everyone else's entries.
    if (r.status === 'missing' && this._sharedIndex?.configs.length) return null;
    return r.status === 'ok' ? parseSharedIndex(r.json) : { version: 1, configs: [] };
  }

  private async _fetchSharedBody(id: string): Promise<{ store: Store; updatedAt: number } | null> {
    const e = this._sharedIndex?.configs.find(c => c.id === id);
    if (!e) return null;
    const r = await this._fetchShared(id, e.updatedAt);
    if (r.status !== 'ok') return null;
    const env = r.json as Record<string, unknown> | null;
    const store = (env && env.diorama === 2 && env.store ? env.store : env) as Store | null;
    if (!store || !Array.isArray(store.floors) || store.floors.length === 0) return null;
    // The envelope carries the sharer's user-imported avatar packs — register
    // them here so a reader on another device sees the same avatars.
    if (env && Array.isArray(env.userAvatarPacks)) await this._importUserPacks(env.userAvatarPacks as unknown[]);
    return { store, updatedAt: e.updatedAt };
  }

  private _sharedSig(idx: SharedIndex | null): string {
    return idx ? idx.configs.map(c => `${c.id}|${c.name}|${c.updatedAt}`).sort().join(';') : '-';
  }
  private async _refreshSharedIndexOnly(): Promise<boolean> {
    if (!this.sharingAvailable) return false;
    const rev = this._sharedIndexRev;
    const idx = await this._fetchSharedIndex();
    if (!idx || rev !== this._sharedIndexRev) return false;   // failed, or older than our own write
    const changed = this._sharedSig(idx) !== this._sharedSig(this._sharedIndex);
    const prev = this._sharedIndex?.configs.find(c => c.id === this.activeConfigId);
    if (prev) this._activeNameHint = prev.name;
    this._sharedIndex = idx;
    return changed;
  }

  // Re-read the shared index (load, every SHARED_POLL_MS, tab resume). When the
  // ACTIVE config is shared and its stamp moved (another user saved it), reload
  // its body — unless this tab has a pending/in-flight write or a local edit in
  // the last 5 s (last-writer-wins; never clobber the user mid-edit).
  async refreshSharedIndex(): Promise<void> {
    if (!this.configIndex || !this.sharingAvailable) return;
    const changed = await this._refreshSharedIndexOnly();
    const e = this._sharedIndex?.configs.find(c => c.id === this.activeConfigId);
    if (e && e.updatedAt !== this._activeSharedAt && !this._sharedEditing()) {
      const sb = await this._fetchSharedBody(e.id);
      // Re-check: the user may have switched / edited while the body loaded.
      if (sb && this.activeConfigId === e.id && !this._sharedEditing()) {
        this._activeSharedAt = sb.updatedAt;
        this._applyRemoteSharedBody(sb.store);
        return;   // _applyRemoteSharedBody emitted
      }
    }
    if (changed) this.emitConfig();
  }

  // Pending / in-flight write, a recent edit, or an unfinished gesture (a drag,
  // or a half-drawn wall / polygon the reload would discard).
  private _sharedEditing(): boolean {
    return this._haSaveTimer !== null || this._sharedBusy > 0 || this._sharedFlushes > 0
      || Date.now() - this._lastLocalEditAt < 5000 || this.mmwaveSyncBlocked()
      || !!(this.drawingWall || this.drawingPresenceZone || this.drawingGroundArea || this.drawingVoidArea
        || this.drawingPath || this.drawingPoolArea || this.drawingExclusion || this.drawingRuler);
  }

  // Swap in another user's newer version of the active shared config, keeping
  // the view (floor, pan/zoom, tool) like an undo does. Undo history RESETS
  // (the stacks describe a store that no longer exists). Never writes back.
  private _applyRemoteSharedBody(remote: Store): void {
    if (this._disposed) return;
    const before = this._integrationSigs();
    this._storeRev++;
    this._suppressHaSave = true;
    try {
      this.store = this._normalizeStore(remote, this.store.currentFloorId);
      setAvatarPacksConfig(this.store.avatarPacks);
      setVehiclePacksConfig(this.store.vehiclePacks);
      void this._hydrateAvatarPacks();
      void this._hydrateVehiclePacks();
      this._clearTransientSelection();
      this.showDetails = this.store.showDetails === true;
      this.useRawTargets = this.store.useRawTargets === true;
      saveStore(this.store);
    } finally {
      this._suppressHaSave = false;
    }
    this._reconfigureChangedIntegrations(before);
    this._resetUndoHistory();
    this.emitConfig();
  }

  // Serialize one shared-write job behind any in flight.
  private _sharedJob<T>(fn: () => Promise<T>): Promise<T> {
    this._sharedBusy++;
    const run = this._sharedChain.then(fn, fn);
    this._sharedChain = run.catch(() => undefined);
    return run.finally(() => { this._sharedBusy--; });
  }

  // Write one shared file (`name`.json = json) through the chunked
  // shell_command. Sets sharedStatus on failure. Returns success.
  private async _sharedWriteFile(name: string, json: string): Promise<boolean> {
    if (!this.hass || !this.sharingAvailable) return false;
    const { chunks } = sharedChunkPlan(json);
    if (chunks.length > SHARED_MAX_CHUNKS) {
      this._setSharedStatus('error', `Configuration too large to share (${chunks.length} chunks).`);
      return false;
    }
    for (let i = 0; i < chunks.length; i++) {
      const res = await this.hass.callService('shell_command', SHARED_WRITE_COMMAND,
        sharedWriteServiceData(name, i, chunks.length, chunks[i]));
      if (!res || !res.success) {
        const err = res?.error as { message?: unknown } | undefined;
        if (sharedErrorIsMissingService(err)) {
          this._setSharedStatus('needs-command',
            `shell_command.${SHARED_WRITE_COMMAND} is not configured.`);
        } else {
          const msg = typeof err?.message === 'string' ? err.message : JSON.stringify(err ?? 'no response');
          this._setSharedStatus('error', `Shared write failed: ${msg}`);
        }
        return false;
      }
    }
    return true;
  }

  // Read-modify-write one entry of the shared index. `make` maps the entry as it
  // is on disk NOW (undefined = not shared) to its replacement — so a stamp or
  // name another user just wrote is never reverted from our cached copy — and
  // aborts by returning null. `make === null` removes the entry.
  // Then VERIFIES by reading back — HA reports a shell_command that exited
  // non-zero as a success, so the read-back is the only honest confirmation.
  private async _writeSharedIndexEntry(
    id: string, make: ((prev?: SharedIndexEntry) => SharedIndexEntry | null) | null, verify = true,
  ): Promise<boolean> {
    return this._sharedJob(async () => {
      const cur = await this._fetchSharedIndex();
      if (!cur) { this._setSharedStatus('error', 'Could not read the shared index.'); return false; }
      const want = make ? make(cur.configs.find(c => c.id === id)) : null;
      if (make && !want) { this._sharedIndex = cur; this._sharedIndexRev++; return false; }
      const next = want ? upsertSharedIndex(cur, want) : removeFromSharedIndex(cur, id);
      if (!await this._sharedWriteFile(SHARED_INDEX_NAME, JSON.stringify(next))) return false;
      this._sharedIndexRev++;
      if (verify) {
        const back = await this._fetchSharedIndex();
        const got = back?.configs.find(c => c.id === id);
        const okBack = !!back && (want ? !!got && got.updatedAt === want.updatedAt && got.name === want.name : !got);
        if (!okBack) {
          this._setSharedStatus('error', 'Home Assistant accepted the write but the file did not change — '
            + 'check the HA log for shell_command errors (is www/ writable, and did it exist when HA started?).');
          return false;
        }
        this._sharedIndex = back;
      } else {
        this._sharedIndex = next;
      }
      this._setSharedStatus('ok', null);
      return true;
    });
  }

  private _userNameOrUndef(): string | undefined {
    try { return this.hass?.userName?.() || undefined; } catch { return undefined; }
  }

  // Publish `store` as shared config `id` (body, then index). Returns the new
  // updatedAt stamp, or 0 on failure. `entry` builds the index row from the one
  // on disk (null = give up: no longer shared).
  private async _publishShared(id: string, name: string, store: Store,
    entry: (at: number, prev?: SharedIndexEntry) => SharedIndexEntry | null): Promise<number> {
    const env = await this._buildEnvelope(name, store);
    const okBody = await this._sharedJob(() => this._sharedWriteFile(id, JSON.stringify(env)));
    if (!okBody) return 0;
    const at = Date.now();
    const ok = await this._writeSharedIndexEntry(id, prev => entry(at, prev));
    return ok ? at : 0;
  }

  // _flushSave for a shared active config. The active-body localStorage cache
  // (written by save()) keeps the edit if this fails.
  private _flushShared(id: string): Promise<void> {
    this._sharedFlushes++;
    const run = this._flushSharedNow(id)
      .catch(err => console.warn('shared config save failed (kept local cache):', err))
      .finally(() => { this._sharedFlushes--; });
    this._sharedFlush = Promise.all([this._sharedFlush, run]);
    return run;
  }
  private async _flushSharedNow(id: string): Promise<void> {
    if (this._activeSharedAt === Planner.SHARED_UNREAD) {
      this._setSharedStatus('error', 'Not saved: the shared file could not be read when this plan was opened, '
        + 'so saving could overwrite newer work. It reloads once the file is readable.');
      return;
    }
    const e = this._sharedIndex?.configs.find(c => c.id === id);
    const at = await this._publishShared(id, e?.name ?? id, this.store,
      (t, prev) => prev ? { ...prev, updatedAt: t } : null);
    if (at && this.activeConfigId === id) { this._activeSharedAt = at; this._lastSavedAt = at; }
    if (at) this.emitConfig();
    // Unshared (by anyone) while we were publishing: keep the edit privately.
    else if (this.activeConfigId === id && !this.isSharedConfig(id)) await this._flushSave();
  }

  // Publish one of THIS user's configs to every HA user. The user_data copy is
  // kept (it becomes the owner record + the unshare fallback) but is no longer
  // written while shared.
  async shareConfig(id: string): Promise<{ ok: boolean; id?: string; error?: string }> {
    if (this.uiMode !== 'edit' || !this.configIndex) return { ok: false, error: 'Editing disabled.' };
    if (!this.sharingAvailable) return { ok: false, error: 'Sharing needs a Home Assistant connection.' };
    const meta = this.configIndex.configs.find(c => c.id === id);
    if (!meta) return { ok: false, error: 'Unknown configuration.' };
    if (this.isSharedConfig(id)) return { ok: true, id };
    // Every user's FIRST config is id 'default' (migration), so publishing it
    // under that id would collide with — and shadow — every other user's own
    // Default. Such an id (or one that isn't a valid file name) is re-keyed to
    // a fresh unique id in this user's registry first.
    if (id === 'default' || !sharedConfigIdOk(id)) {
      const newId = await this._rekeyLocalConfig(id);
      if (!newId) return { ok: false, error: 'Could not read or copy that configuration.' };
      id = newId;
    }
    let store: Store | null;
    if (id === this.activeConfigId) {
      if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
      store = this.store;
    } else {
      store = await this.hass!.getUserData<Store>(cfgBodyKey(id));
      if (!store || !Array.isArray(store.floors) || !store.floors.length) store = null;
    }
    if (!store) return { ok: false, error: 'Could not read that configuration.' };
    const editsBefore = this._lastLocalEditAt;
    const sharedBy = this._userNameOrUndef();
    const at = await this._publishShared(id, meta.name, store,
      t => ({ id, name: meta.name, updatedAt: t, ...(sharedBy ? { sharedBy } : {}) }));
    if (!at) return { ok: false, error: this.sharedLastError ?? 'Shared write failed.' };
    if (id === this.activeConfigId) {
      this._activeSharedAt = at; this._lastSavedAt = at;
      // An edit made during the publish went to the private copy only.
      if (this._lastLocalEditAt !== editsBefore && !this._haSaveTimer) void this._flushSave();
    }
    this.emitConfig();
    return { ok: true, id };
  }

  // Move one of this user's configs to a new id (body + index entry + active
  // id); the old body is tombstoned. Returns the new id, or null (nothing
  // changed) when the body couldn't be read or copied.
  private async _rekeyLocalConfig(oldId: string): Promise<string | null> {
    const ci = this.configIndex!;
    const meta = ci.configs.find(c => c.id === oldId)!;
    if (oldId === this.activeConfigId && this._haSaveTimer) {
      clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave();
    }
    const newId = this._newConfigId(meta.name);
    const body = oldId === this.activeConfigId ? this.store : await this.hass!.getUserData<Store>(cfgBodyKey(oldId));
    if (!body || !await this._writeBody(newId, JSON.parse(JSON.stringify(body)) as Store)) return null;
    meta.id = newId;
    if (ci.activeId === oldId) ci.activeId = newId;
    if (this.activeConfigId === oldId) this.activeConfigId = newId;
    saveConfigsCache(ci);
    await this.hass?.setUserData(Planner.INDEX_KEY, ci);
    try { await this.hass?.setUserData(cfgBodyKey(oldId), {}); } catch { /* best effort */ }
    return newId;
  }

  // Stop sharing: copy the shared body back into THIS user's user_data under
  // the same id (adding a registry entry if they didn't have one), then drop it
  // from the shared index. The `<id>.json` file stays on disk as an orphan
  // (the write command can only create/replace files, never delete).
  async unshareConfig(id: string): Promise<{ ok: boolean; error?: string }> {
    if (this.uiMode !== 'edit' || !this.configIndex) return { ok: false, error: 'Editing disabled.' };
    if (!this.isSharedConfig(id)) return { ok: false, error: 'Not a shared configuration.' };
    if (!this.canUnshare(id)) return { ok: false, error: 'Only an administrator or the user who shared it can unshare it.' };
    const e = this._sharedIndex!.configs.find(c => c.id === id)!;
    let store: Store | null = null;
    // A publish finishing AFTER the removal below would re-add the entry.
    await this._sharedFlush;
    const unread = id === this.activeConfigId && this._activeSharedAt === Planner.SHARED_UNREAD;
    if (id === this.activeConfigId && !unread) {
      if (this._haSaveTimer) { clearTimeout(this._haSaveTimer); this._haSaveTimer = null; await this._flushSave(); }
      store = this.store;
    } else {
      store = (await this._fetchSharedBody(id))?.store ?? null;
    }
    if (!store) return { ok: false, error: 'Could not read the shared configuration file.' };
    if (!await this._writeBody(id, JSON.parse(JSON.stringify(store)) as Store)) {
      return { ok: false, error: 'Could not save a private copy — still shared.' };
    }
    const meta = this.configIndex.configs.find(c => c.id === id);
    if (meta) { meta.name = e.name; meta.updatedAt = Date.now(); }
    else this.configIndex.configs.push({ id, name: e.name, updatedAt: Date.now() });
    saveConfigsCache(this.configIndex);
    await this.hass?.setUserData(Planner.INDEX_KEY, this.configIndex);
    const ok = await this._writeSharedIndexEntry(id, null);
    if (ok && id === this.activeConfigId) {
      this._activeSharedAt = Planner.SHARED_UNREAD;
      if (unread) this._applyLoadedStore(store);   // the screen was showing an outdated copy
    }
    this.emitConfig();
    return ok ? { ok: true } : { ok: false, error: this.sharedLastError ?? 'Could not update the shared index.' };
  }

  // Settings "Test write": write a probe file and read it back over /local/.
  async testSharedWrite(): Promise<{ ok: boolean; error?: string }> {
    if (!this.sharingAvailable) return { ok: false, error: 'Sharing needs a Home Assistant connection.' };
    const token = Math.random().toString(36).slice(2, 10);
    const ok = await this._sharedJob(() =>
      this._sharedWriteFile(SHARED_PROBE_NAME, JSON.stringify({ probe: token, at: Date.now() })));
    if (!ok) return { ok: false, error: this.sharedLastError ?? 'Write failed.' };
    const back = await this._fetchShared(SHARED_PROBE_NAME, Date.now());
    if (back.status !== 'ok' || (back.json as { probe?: unknown } | null)?.probe !== token) {
      const err = back.status === 'fail'
        ? `Wrote the probe but could not read it back (${back.error}).`
        : 'Home Assistant accepted the write but the file did not appear — check the HA log for '
          + 'shell_command errors, and that www/ existed when HA started (or /local/ is not served).';
      this._setSharedStatus('error', err);
      return { ok: false, error: err };
    }
    this._setSharedStatus('ok', null);
    return { ok: true };
  }

  private _runFullSync(states: Record<string, HassState>): void {
    if (this.mmwaveSyncBlocked()) return;
    const f = this.floor();
    for (const s of f.sensors) {
      if (!s.deviceSlug) continue;
      this.discBy[s.id] = this._discover(s, states);
      this.ensureLiveState(s.id);
      this._syncZonesObjects(s, states);
    }
    this.emitConfig();
  }

  // ---- Config-channel membership set for number.* / switch.* -------------
  //
  // HISTORY: this used to be a blanket `id.startsWith('number.'|'switch.')`
  // rule. In a real HA instance those two domains change constantly for
  // entities Diorama never displays, and every one of them emitted config →
  // bumped `configRev` → rebuilt EVERY configRev-keyed 3D group (incl. the
  // whole `_keyFloor` floor group: walls, furniture, nav). The scene churned
  // at idle every few seconds. The blanket rule is now a MEMBERSHIP TEST.
  //
  // Two mechanisms, because the config channel serves two different consumers:
  //   1. `_slowIdSet` — every `number.`/`switch.`-capable BOUND entity id swept
  //      out of the whole store (ALL floors, not just the current one: a floor
  //      switch must not silently drop a binding, and several of the scoped
  //      per-fixture rules below are deliberately current-floor-only).
  //   2. `_slowIdPrefixes` — `number.<slug>_` / `switch.<slug>_` for every
  //      BOUND mmWave sensor's deviceSlug. This is the load-bearing half of the
  //      old blanket rule and CANNOT be served by sweeping `discBy`: the
  //      firmware's zone-vertex entities are built on demand from discovered
  //      SLUGS (`zoneEntityId` → `number.<slug>_<zoneSlug>_v<n>_x`) and never
  //      appear in `DiscoveredDevice` as entity ids at all. A prefix rule also
  //      survives ESPHome trickling new zone/config entities in long after
  //      discovery cached, which a discBy sweep would miss until the next
  //      `disc.invalidate()`. Still tightly scoped — only ids belonging to a
  //      device the user actually bound.
  //
  // Rebuilt lazily whenever `configRev` moves (binding edits are exactly the
  // config-path events, and discovery completion emits config too). Must never
  // itself emitConfig — it only reads.
  private _slowIds(): Set<string> {
    if (this._slowIdSet === null || this._slowIdsRev !== this._storeRev || !this._slowRefsMatch()) this._rebuildSlowIds();
    return this._slowIdSet!;
  }

  // Structural fingerprint for the ALL-floors number/switch set (array
  // identities + lengths), so a fixture list replaced / grown without save()
  // still invalidates. Only consulted on number./switch. events.
  private _slowRefs: unknown[] = [];
  private _slowRefsNow(): unknown[] {
    const st = this.store;
    const out: unknown[] = [st.floors, st.floors?.length, st.people, st.people?.length, st.weather,
      st.scene3d, st.flights, st.bgTexts, st.bgTexts?.length, st.geo];
    for (const fl of st.floors ?? []) {
      const f = fl as unknown as Record<string, unknown>;
      out.push(f);
      for (const k of SLOW_ARRAY_KEYS) { const a = f[k] as unknown[] | undefined; out.push(a, a?.length); }
    }
    return out;
  }
  private _slowRefsMatch(): boolean {
    const now = this._slowRefsNow();
    const r = this._slowRefs;
    if (now.length !== r.length) return false;
    for (let i = 0; i < now.length; i++) if (now[i] !== r[i]) return false;
    return true;
  }

  // Current-floor-scoped id sets (perf, _onStates runs ~500×/s with three
  // LD2450s): `cfg` = every non-number/switch id the config-path ladder in
  // _isSlowEntity used to find with ~30 `.some` scans per event; the rest are
  // the ids each per-event detector actually reads, so a state change for any
  // OTHER entity skips that detector entirely. Rebuilt lazily when the store
  // revision or the current floor moves. Never emits.
  private _ifaceIds(): IfaceIds {
    const key = `${this._storeRev}|${this.store.currentFloorId}`;
    // Belt-and-braces structural fingerprint: array identities + lengths of
    // every watched fixture list (current floor) + the store-level sources. A
    // fixture list REPLACED or grown without a save() (direct mutation) still
    // invalidates. Allocation-free compare; ~30 reads per event.
    if (this._iface && this._ifaceKey === key && this._ifaceRefsMatch()) return this._iface;
    this._ifaceKey = key;
    this._ifaceGen++;
    this._ifaceRefs = this._ifaceRefsNow();
    const cfg = new Set<string>(), door = new Set<string>(), cam = new Set<string>();
    const appl = new Set<string>(), cal = new Set<string>(), weather = new Set<string>();
    const add = (s: Set<string>, v: string | null | undefined): void => { if (v) s.add(v); };
    const st = this.store;
    const f: Partial<Floor> = this.floor() ?? {};
    if (st.flights?.source === 'entity') add(cfg, st.flights.entityId);
    for (const e of f.envSensors ?? []) add(cfg, e.entity_id);
    for (const c of f.infoCards ?? []) add(cfg, c.entity_id);
    for (const b of f.actionButtons ?? []) add(cfg, b.entity_id);
    for (const l of f.lights ?? []) add(cfg, l.logic?.entityId);
    for (const fu of f.furniture ?? []) {
      add(cfg, fu.doorEntity); add(cfg, fu.tempEntity); add(cfg, fu.jobStateEntity);
      add(cfg, fu.moistureEntity); add(cfg, fu.evCharger?.statusEntity); add(cfg, fu.evCharger?.powerEntity);
      add(cfg, fu.mailCount?.countEntity); add(cfg, fu.mailCount?.flagEntity);
      add(cfg, fu.newsEntity); add(cfg, fu.biasLight?.entityId);
      if (fu.rack) {
        for (const x of fu.rack.problemEntities ?? []) add(cfg, x);
        add(cfg, fu.rack.cpuEntity); add(cfg, fu.rack.tempEntity);
      }
      add(appl, fu.jobStateEntity ?? this._autoJobEntity(fu));
    }
    for (const d of f.doors ?? []) { add(cfg, d.lockEntity); add(door, d.doorbellEntity); }
    for (const w of f.windows ?? []) add(cfg, w.curtain?.entityId);
    for (const a of f.alarmPanels ?? []) add(cfg, a.entity_id);
    for (const c of f.calendarPanels ?? []) for (const id of c.calendarIds ?? []) { add(cfg, id); add(cal, id); }
    for (const t of f.thermostats ?? []) add(cfg, t.entity_id);
    for (const s of f.safetySensors ?? []) add(cfg, s.entity_id);
    for (const b of f.alertBeacons ?? []) add(cfg, b.entity_id);
    for (const rm of f.rooms ?? []) add(cfg, rm.occupancyEntity);
    for (const r of f.robots ?? []) {
      add(cfg, r.entity_id); add(cfg, r.trackerEntity); add(cfg, r.latEntity);
      add(cfg, r.lonEntity); add(cfg, r.progressEntity);
    }
    for (const z of f.presenceZones ?? []) add(cfg, z.entity_id);
    for (const c of f.cameras ?? []) { add(cfg, c.entity_id); add(cfg, c.alertEntity); add(cam, c.alertEntity); }
    for (const pr of f.projectors ?? []) add(cfg, pr.entity_id);
    for (const v of f.valves ?? []) add(cfg, v.entity_id);
    for (const pl of f.plugs ?? []) add(cfg, pl.entity_id);
    for (const fp of f.flagpoles ?? []) add(cfg, fp.entityId);
    for (const pl of f.pools ?? []) {
      add(cfg, pl.heaterEntity); add(cfg, pl.pumpEntity);
      for (const x of pl.lightEntities ?? []) add(cfg, x);
      add(cfg, pl.waterTempEntity); add(cfg, pl.phEntity); add(cfg, pl.orpEntity); add(cfg, pl.saltEntity);
    }
    for (const pe of st.people ?? []) { add(cfg, pe.haPersonId); add(cfg, pe.gpsTrackerId); }
    add(cfg, st.weather?.alerts?.entityId);
    for (const e of st.bgTexts ?? []) add(cfg, e.entityId);
    for (const id of this._weatherEntityIds()) { add(cfg, id); add(weather, id); }
    this._iface = { cfg, door, cam, appl, cal, weather };
    return this._iface;
  }

  private _ifaceRefsNow(): unknown[] {
    const f = this.floor() as unknown as Record<string, unknown> | undefined;
    const st = this.store;
    const out: unknown[] = [f, st.people, st.people?.length, st.bgTexts, st.bgTexts?.length, st.weather, st.flights];
    for (const k of IFACE_ARRAY_KEYS) {
      const a = f?.[k] as unknown[] | undefined;
      out.push(a, a?.length);
    }
    return out;
  }
  private _ifaceRefsMatch(): boolean {
    const r = this._ifaceRefs;
    const f = this.floor() as unknown as Record<string, unknown> | undefined;
    const st = this.store;
    if (r[0] !== f || r[1] !== st.people || r[2] !== st.people?.length || r[3] !== st.bgTexts
        || r[4] !== st.bgTexts?.length || r[5] !== st.weather || r[6] !== st.flights) return false;
    let i = 7;
    for (const k of IFACE_ARRAY_KEYS) {
      const a = f?.[k] as unknown[] | undefined;
      if (r[i++] !== a || r[i++] !== a?.length) return false;
    }
    return true;
  }

  private _rebuildSlowIds(): void {
    this._slowIdsRev = this._storeRev;
    this._slowRefs = this._slowRefsNow();
    const set = new Set<string>();
    const pre: string[] = [];
    const add = (v: string | null | undefined): void => { if (v) set.add(v); };
    const addAll = (v: readonly (string | null | undefined)[] | undefined): void => {
      if (v) for (const x of v) add(x);
    };
    const st = this.store;
    for (const f of st.floors ?? []) {
      for (const s of f.sensors ?? []) {
        if (!s.deviceSlug) continue;
        pre.push(`number.${s.deviceSlug}_`, `switch.${s.deviceSlug}_`);
      }
      for (const x of f.switches ?? []) add(x.entity_id);
      for (const x of f.lights ?? []) { add(x.entity_id); add(x.fanEntity); add(x.logic?.entityId); }
      for (const x of f.furniture ?? []) {
        add(x.entity_id); add(x.doorEntity); add(x.powerEntity); add(x.tempEntity);
        add(x.moistureEntity); add(x.jobStateEntity); add(x.newsEntity);
        add(x.printProgressEntity); add(x.biasLight?.entityId);
        add(x.evCharger?.statusEntity); add(x.evCharger?.powerEntity);
        add(x.mailCount?.countEntity); add(x.mailCount?.flagEntity);
        addAll(x.rack?.problemEntities); add(x.rack?.cpuEntity); add(x.rack?.tempEntity);
      }
      for (const x of f.motionSensors ?? []) add(x.entity_id);
      for (const x of f.envSensors ?? []) add(x.entity_id);
      for (const x of f.doors ?? []) { add(x.entity_id); add(x.lockEntity); add(x.doorbellEntity); }
      for (const x of f.windows ?? []) { add(x.entity_id); add(x.coverEntity); add(x.curtain?.entityId); }
      for (const x of f.rooms ?? []) add(x.occupancyEntity);
      for (const x of f.alarmPanels ?? []) add(x.entity_id);
      for (const x of f.calendarPanels ?? []) addAll(x.calendarIds);
      for (const x of f.thermostats ?? []) add(x.entity_id);
      for (const x of f.safetySensors ?? []) add(x.entity_id);
      for (const x of f.alertBeacons ?? []) add(x.entity_id);
      for (const x of f.robots ?? []) {
        add(x.entity_id); add(x.trackerEntity); add(x.latEntity); add(x.lonEntity);
        add(x.posEntity); add(x.progressEntity);
      }
      for (const x of f.presenceZones ?? []) add(x.entity_id);
      for (const x of f.cameras ?? []) { add(x.entity_id); add(x.alertEntity); }
      for (const x of f.projectors ?? []) add(x.entity_id);
      for (const x of f.valves ?? []) add(x.entity_id);
      for (const x of f.plugs ?? []) { add(x.entity_id); add(x.powerEntity); }
      for (const x of f.sprinklerZones ?? []) add(x.entity_id);
      for (const x of f.pools ?? []) {
        add(x.heaterEntity); add(x.pumpEntity); addAll(x.lightEntities);
        add(x.waterTempEntity); add(x.phEntity); add(x.orpEntity); add(x.saltEntity);
      }
      for (const x of f.infoCards ?? []) add(x.entity_id);
      for (const x of f.actionButtons ?? []) add(x.entity_id);
      for (const x of f.flagpoles ?? []) add(x.entityId);
    }
    // Store-level bindings.
    for (const pe of st.people ?? []) { add(pe.haPersonId); add(pe.gpsTrackerId); }
    const w = st.weather;
    if (w) {
      add(w.entityId); add(w.moonEntity); add(w.alerts?.entityId);
      const ws = w.sensors ?? {};
      add(ws.precip); add(ws.windSpeed); add(ws.temp); add(ws.lightning);
    }
    add(st.scene3d?.luxEntity);
    add(st.flights?.entityId);
    for (const e of st.bgTexts ?? []) add(e.entityId);
    add(st.geo?.calibTracker);
    this._slowIdSet = set;
    this._slowIdPrefixes = pre;
  }

  // Slow vs live classification: bound number/switch entities are config,
  // everything else is ~10 Hz live data.
  private _isSlowEntity(id: string): boolean {
    if (!id) return false;
    if (id.startsWith('number.') || id.startsWith('switch.')) {
      if (this._slowIds().has(id)) return true;
      for (const pfx of this._slowIdPrefixes) if (id.startsWith(pfx)) return true;
      // Unrelated number.*/switch.* traffic: LIVE-only. Nothing in Diorama
      // displays it, so no configRev bump and no 3D rebuild. (The rest of this
      // function still runs — a bound id in one of the scoped rules below can
      // legitimately be in either domain and is caught above via the set.)
      return false;
    }
    // Every non-number/switch config-path rule — documented one by one below
    // (the reference ladder) — is now ONE Set lookup built by _ifaceIds()
    // from exactly the same sources, so a state_changed burst no longer runs
    // ~30 `.some` scans + a fresh array per event.
    return this._ifaceIds().cfg.has(id);
  }

  // REFERENCE LADDER — no longer on the hot path. It documents what
  // _ifaceIds().cfg contains and why, and is kept callable so a test can
  // assert the Set agrees with it (non-number/switch ids only). Keep in sync.
  _isSlowEntityLadder(id: string): boolean {
    if (!id) return false;
    // The 'entity' flight source's bound rest-sensor proxy: config-path so the
    // sidebar status + the renderer dirty key repaint when a new aircraft list
    // lands. Scoped to that ONE configured id, and only while that source is
    // selected (a blanket rule would emit for unrelated sensor traffic).
    if (this.store.flights?.source === 'entity' && this.store.flights.entityId === id) return true;
    // Bound environmental sensor entities route through the config channel so
    // the sidebar's live readings re-render. Only entities actually bound on
    // the current floor qualify — a blanket sensor.* rule would emit config
    // for every sensor state change in HA.
    if (this.floor().envSensors.some(e => e.entity_id === id)) return true;
    // Bound info-card entities (any domain) route through the config channel so
    // the sidebar reading + the 3D _keyInfo dirty key repaint on change. Scoped
    // to the current floor's bound ids (a blanket rule would emit for every
    // state change in HA). Clock/date cards bind nothing and repaint per-tick.
    if ((this.floor().infoCards ?? []).some(c => c.entity_id === id)) return true;
    // Action-button bound targets (script/scene/button/automation/toggle entity):
    // config-path like alarm/lock ids — they change rarely (a bound script's
    // on/off running-glow only needs config-cadence, not 10 Hz).
    if ((this.floor().actionButtons ?? []).some(b => b.entity_id === id)) return true;
    // Logical-state light logic entities: the light's ON/color/flash derives from
    // this entity through the rule engine. Config-path so the sidebar preview + the
    // 3D _keyLights dirty key repaint on change (the 2D RAF reads live regardless).
    if (this.floor().lights.some(l => l.logic?.entityId === id)) return true;
    // Fridge door sensors (Furniture.doorEntity) + door lock entities
    // (Door.lockEntity) + alarm panel entities: bound display-only bindings that
    // aren't number/switch, routed through the config channel so the sidebar
    // badges (and the 3D dirty keys, which also fold these) refresh on change.
    const f2 = this.floor();
    if (f2.furniture.some(fu => fu.doorEntity === id || fu.tempEntity === id ||
      fu.jobStateEntity === id || fu.moistureEntity === id ||
      fu.evCharger?.statusEntity === id || fu.evCharger?.powerEntity === id ||
      fu.mailCount?.countEntity === id || fu.mailCount?.flagEntity === id)) return true;
    if (f2.doors.some(d => d.lockEntity === id)) return true;
    // Window curtain bound entities (cover.*/binary_sensor; switch.* already caught
    // above): config-path so the sidebar openness preview + the 3D _keyDoors dirty
    // key repaint on change. Scoped to current-floor window ids (Window.coverEntity
    // deliberately stays LIVE-path; the 2D RAF reads curtains live regardless).
    if (f2.windows.some(w => w.curtain?.entityId === id)) return true;
    if ((f2.alarmPanels ?? []).some(a => a.entity_id === id)) return true;
    // Wall-calendar bound calendar.* ids: config-path so the sidebar next-event
    // line + the 3D _keyCalendar dirty key refresh on an on↔off flip (a cheap
    // nudge to also re-poll the full agenda sooner — see _refreshCalendars). The
    // full event list is a separate poll, not read from state.
    if ((f2.calendarPanels ?? []).some(c => (c.calendarIds ?? []).includes(id))) return true;
    // TV "news" screen source entity (sensor.*/event.* headline feed): config-
    // path so the ticker text + _keyNowPlaying rebuild when new headlines land.
    if ((f2.furniture ?? []).some(fu => fu.newsEntity === id)) return true;
    // Network-rack health bindings (problem/update sensors + the cosmetic
    // cpu/temp readouts): a fault flips a handful of times a day, so config-path
    // is right — the sidebar health badge + the _keyFloor appliance hash (which
    // carries the aggregate) refresh promptly. Scoped to current-floor pieces.
    if ((f2.furniture ?? []).some(fu => fu.rack != null && (
      (fu.rack.problemEntities ?? []).includes(id) ||
      fu.rack.cpuEntity === id || fu.rack.tempEntity === id))) return true;
    // Bound climate/thermostat entities: current_temperature can tick often, but
    // config-cadence is enough for the sidebar reading + the 3D _keyThermo dirty
    // key (which buckets temps). Scoped to the current floor's bound ids.
    if ((f2.thermostats ?? []).some(t => t.entity_id === id)) return true;
    // Smoke / CO detector binary_sensors: display-only bindings routed through
    // the config channel so 2D/3D dirty keys + sidebar badges refresh on alarm.
    if ((f2.safetySensors ?? []).some(s => s.entity_id === id)) return true;
    // Alert Beacon bound entities (alert.*/binary_sensor): config-path (alert.*
    // changes a handful of times a day) so the 2D/3D beacon + sidebar badge
    // rebuild when it flips active/acknowledged/idle.
    if ((f2.alertBeacons ?? []).some(b => b.entity_id === id)) return true;
    // Room occupancy sensors (#1): config-path so the sidebar ● indicator + the
    // 3D floor-patch tint (folded into _keyFloor) rebuild on an occupancy flip
    // (infrequent). The 2D activity glow reads live regardless.
    if ((f2.rooms ?? []).some(rm => rm.occupancyEntity === id)) return true;
    // Robot bindings (vacuum/lawn_mower activity + mower GPS source ids): route
    // through the config channel so the sidebar state badge + GPS status refresh
    // on change. Scoped to the current floor's bound ids only.
    if ((f2.robots ?? []).some(r =>
      r.entity_id === id || r.trackerEntity === id || r.latEntity === id || r.lonEntity === id ||
      r.progressEntity === id)) return true;
    // Presence-zone occupancy sensors (#5): config-path so 2D/3D dirty keys +
    // sidebar badge refresh on an occupancy flip. The 2D RAF reads the glow live.
    if ((f2.presenceZones ?? []).some(z => z.entity_id === id)) return true;
    // Camera entities + alert sensors (#10): recording-state / alert changes are
    // rare; the sidebar wants to refresh the badge + the alert-row status. The
    // 2D/3D canvases read the alert live regardless. Scoped to current-floor ids.
    if ((f2.cameras ?? []).some(c => c.entity_id === id || c.alertEntity === id)) return true;
    // Projector fixtures: the bound on/off entity (media_player/switch/light) is
    // config-path so the 3D beam + 2D throw wedge rebuild when it flips. A TV's
    // bias-light bound entity (Furniture.biasLight.entityId) too — its glow folds
    // into _keyFloor via the appliance hash. Scoped to current-floor bound ids.
    if ((f2.projectors ?? []).some(pr => pr.entity_id === id)) return true;
    if ((f2.furniture ?? []).some(fu => fu.biasLight?.entityId === id)) return true;
    // Water valves (valve.*/switch.*/binary_sensor) + smart plugs (switch.*/
    // light.*): the bound on/off entity is config-path so the 3D _keyValves /
    // _keyPlugs dirty keys + sidebar badges rebuild when it flips. A plug's
    // powerEntity is deliberately LEFT LIVE-path (chatty W; the 3D key folds a
    // bucketed reading recomputed each tick, like Furniture.powerEntity). Scoped
    // to the current floor's bound ids.
    if ((f2.valves ?? []).some(v => v.entity_id === id)) return true;
    if ((f2.plugs ?? []).some(pl => pl.entity_id === id)) return true;
    // Flagpole hoist source (sensor/number percent or cover position): config-path
    // so the 3D _keyFlagpoles dirty key + sidebar preview repaint on a change.
    if ((f2.flagpoles ?? []).some(fp => fp.entityId === id)) return true;
    // Pools (T4): all bound heater/pump/light/chemistry sensor ids are config-path
    // (per pool-spa.md §4.6) so the water glow, 2D chip, and 3D _keyPool dirty key
    // repaint promptly on a state change. Scoped to the current floor's bound ids.
    if ((f2.pools ?? []).some(pl =>
      pl.heaterEntity === id || pl.pumpEntity === id ||
      (pl.lightEntities ?? []).includes(id) ||
      pl.waterTempEntity === id || pl.phEntity === id || pl.orpEntity === id || pl.saltEntity === id)) return true;
    // GPS source entities (a person.* or device_tracker.* bound to a Store.people
    // entry) are config-path so the sidebar GPS status line + 3D pins refresh on
    // a new fix. Bounded to the specific bound ids (GPS pushes are minutes apart,
    // so the extra config emits are negligible) — same precedent as env/weather;
    // the 2D canvas RAF reads gpsPins live regardless.
    if ((this.store.people ?? []).some(pe => pe.haPersonId === id || pe.gpsTrackerId === id)) return true;
    // Bound weather source entities are config-path too (chip + sidebar preview
    // re-render on change). Only the specific bound ids qualify.
    // The alert entity (any domain, rare-but-urgent) is config-path as well so
    // the chip badge + settings preview repaint the moment an alert fires/clears.
    if (this.store.weather?.alerts?.entityId === id) return true;
    // Background-text bound entities (store-level, multi-entry): config-path so
    // the 3D _keyBgText dirty key + settings preview repaint when a message
    // changes. Scoped to the specific bound ids, like today's single one.
    if ((this.store.bgTexts ?? []).some(e => e.entityId === id)) return true;
    return this._weatherEntityIds().includes(id);
  }

  // Resolve one background-text entry's displayed string: the bound entity's
  // FORMATTED state (formatEntityValue) when an entity is bound, else the static
  // `text`. Cap is PER-MODE — grass reflows multi-line so it takes 160 chars;
  // every other style (banner/skywriting/train/chopper) wants short text → 40.
  // Returns null when the entry is empty / has no reading yet.
  private _resolveBgEntryText(e: BgTextEntry): string | null {
    let s: string | null = null;
    if (e.entityId) {
      const st = this.hass?.states?.[e.entityId] ?? null;
      const v = formatEntityValue(st, e.format, { imperial: this.store.imperial, now: new Date() });
      s = v === '—' ? null : v;   // no reading yet → skip
    } else {
      s = (e.text ?? '').trim() || null;
    }
    if (s == null) return null;
    const cap = e.mode === 'grass' ? 160 : 40;
    return s.length > cap ? s.slice(0, cap) : s;
  }

  // The "fit to area" target of a ground-writing entry: the chosen GroundArea's
  // bbox CENTRE + a ~10%-inset bbox (the text-fit rect), PLUS the area's raw
  // polygon / kind / elevation so the renderer can constrain the decal to the
  // real geometry and paint it through that surface's own material. Returns
  // null when the id isn't a valid area ON THE CURRENT FLOOR (bgTexts is
  // store-level; ground areas are per-floor) — a stale id fails soft and the
  // renderer auto-places. cx/cy stay the bbox centre (the decal's position).
  private _grassAreaRect(areaId: string): BgTextGrassArea | null {
    const ga = (this.floor().groundAreas ?? []).find(a => a.id === areaId);
    if (!ga || !Array.isArray(ga.points) || ga.points.length < 3) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of ga.points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const w = maxX - minX, h = maxY - minY;
    if (!(w > 0) || !(h > 0)) return null;
    return {
      cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: w * 0.8, h: h * 0.8,
      // Raw polygon (copied — the renderer must never alias store points),
      // surface kind + authored elevation. A renderer chunk from before this
      // shipped simply ignores the extra fields and draws the legacy rect.
      points: ga.points.map(p => ({ x: p.x, y: p.y })),
      kind: ga.kind,
      ...(ga.elevationMm != null ? { elevationMm: ga.elevationMm } : {}),
    };
  }

  // The road a `road` entry drives: the chosen GroundArea's PATH CENTRELINE +
  // ribbon width (world mm), sanitized. Returns null when the id isn't a
  // path-backed area ON THE CURRENT FLOOR — bgTexts are store-level and ground
  // areas are per-floor, so a road chosen on another floor (or deleted, or
  // "Detach shape"-d into a plain polygon) fails soft and the entry simply
  // builds nothing. Points are COPIED: the renderer must never alias store data.
  private _roadAreaPath(areaId: string): BgRoadPath | null {
    const ga = (this.floor().groundAreas ?? []).find(a => a.id === areaId);
    if (!ga || !ga.path) return null;
    // sanitizeBgRoadPath REBUILDS every vertex object, so the returned path
    // never aliases store data — the copy lives there, not here.
    return sanitizeBgRoadPath({ centerline: ga.path.centerline, width: ga.path.width });
  }

  // Resolved background-text entries for the renderer/settings preview: one row
  // per configured entry that currently has content (empty/no-reading entries are
  // skipped). Order follows the stored list. Read by three-view (3D). Ground-
  // writing rows with a resolvable grassAreaId carry that area's fit rect AND its
  // real polygon/kind (world mm) so the renderer clips the decal to the actual
  // area geometry and lets its surface material show through, instead of the auto
  // margin strip.
  bgTextsResolved(): BgTextResolved[] {
    const list = this.store.bgTexts ?? [];
    const out: BgTextResolved[] = [];
    for (const e of list) {
      const text = this._resolveBgEntryText(e);
      if (text == null) continue;
      const row: BgTextResolved = { id: e.id, mode: e.mode, text };
      if (e.mode === 'train') row.maxCars = e.maxCars;
      // The tow-aircraft silhouette is banner-only; the size knob applies to
      // every style. Both pass STRAIGHT through — the renderer owns the
      // validity check (unknown archetype → the toy plane) and the clamp.
      if (e.mode === 'banner' && e.aircraft) row.aircraft = e.aircraft;
      if (e.scale != null) row.scale = e.scale;
      if (e.mode === 'grass' && e.grassAreaId) {
        const rect = this._grassAreaRect(e.grassAreaId);
        if (rect) { row.grassAreaId = e.grassAreaId; row.grassArea = rect; }
      }
      // Ground-writing orientation. Only the STATIC opt-out travels — a follow
      // row carries neither field, so the renderer's "absent = follow the
      // camera" default (and the _keyBgText hash) stay byte-identical to the
      // shipped build. rotationDeg passes straight through; the renderer owns
      // the finite guard + the degrees→yaw mapping.
      // Colour customization travels for the three VEHICLE styles only. sky is
      // an additive glow and grass reads its ink off the surface below, so both
      // carry nothing — their hash + build stay byte-identical to pre-feature.
      if (e.mode === 'banner' || e.mode === 'train' || e.mode === 'chopper'
          || e.mode === 'road') {
        if (e.colorMain)   row.colorMain = e.colorMain;
        if (e.colorDetail) row.colorDetail = e.colorDetail;
        if (e.bannerBg)    row.bannerBg = e.bannerBg;
        if (e.bannerText)  row.bannerText = e.bannerText;
        if (e.bannerFrame) row.bannerFrame = e.bannerFrame;
      }
      // ── Operating region + trackside scenery ────────────────────────────
      // UNLIKE colours/aircraft (which pass through raw for the renderer to
      // validate), these are SANITIZED HERE: this is the one path every store —
      // loaded, imported, undone, or hand-edited — travels before the renderer
      // sees it, and the region drives geometry (loop radii, orbit centres,
      // camera far-plane reach) where a NaN would poison the whole scene rather
      // than falling back to a default silhouette. Garbage → the field is simply
      // not emitted, i.e. the property-anchored default.
      if (e.mode === 'train' || e.mode === 'banner' || e.mode === 'chopper') {
        const reg = resolveBgRegion(e.region);
        if (reg) row.region = reg;
      }
      if (e.mode === 'train') {
        const sc = sanitizeBgScenery(e.scenery);
        if (sc) row.scenery = sc;
      }
      // Road cars. The path is resolved + sanitized HERE for the same reason the
      // region is: it is the one path every store (loaded, imported, undone,
      // hand-edited) travels before the renderer sees it, and the numbers drive
      // geometry and the camera far plane. An unresolvable road emits NOTHING —
      // not even roadAreaId — so a stale id is indistinguishable from "no road
      // chosen" downstream, and the renderer's single `roadPath` check covers
      // both. `roadVehicle`/`roadCars` pass through raw (the aircraft/scale
      // precedent — the renderer owns the model fallback and the count cap).
      if (e.mode === 'road') {
        const rp = e.roadAreaId ? this._roadAreaPath(e.roadAreaId) : null;
        if (rp) { row.roadAreaId = e.roadAreaId; row.roadPath = rp; }
        if (e.roadVehicle) row.roadVehicle = e.roadVehicle;
        if (e.roadCars != null) row.roadCars = e.roadCars;
      }
      if (e.mode === 'grass' && e.faceCamera === false) {
        row.faceCamera = false;
        if (e.rotationDeg != null) row.rotationDeg = e.rotationDeg;
      }
      out.push(row);
    }
    return out;
  }

  // Entity ids the current (local) weather source depends on. Empty for the
  // Open-Meteo source (no HA entity) or when unconfigured.
  private _weatherEntityIds(): string[] {
    const w = this.store.weather;
    if (!w) return [];
    if (w.source === 'entity') return w.entityId ? [w.entityId] : [];
    if (w.source === 'sensors') {
      const s = w.sensors ?? {};
      return [s.precip, s.windSpeed, s.temp, s.lightning].filter((x): x is string => !!x);
    }
    return [];
  }

  // Cheap occupancy refresh — runs on every state event so live data stays current.
  private _syncOccupancy(states: Record<string, HassState>): void {
    const f = this.floor();
    for (const s of f.sensors) {
      if (!s.deviceSlug) continue;
      const d = this.discBy[s.id]; const z = this.zonesBy[s.id]; const o = this.objectsBy[s.id];
      if (!d) continue;
      if (z) {
        for (let i = 0; i < d.inclusionZoneSlugs.length && i < 3; i++) {
          const tcId = d.zoneTargetCount[i];
          const tc = tcId ? parseInt(states[tcId]?.state ?? '') : NaN;
          z.inclusion[i].occupied = !isNaN(tc) && tc > 0;
          z.inclusion[i].targetCount = !isNaN(tc) ? tc : 0;
        }
        this._syncPolygonZones(s, states);
      }
      if (o) {
        for (let i = 0; i < d.objectSlugs.length && i < 3; i++) {
          const oc = d.haloOccupied[i] ? states[d.haloOccupied[i]!] : null;
          o[i].occupied = oc?.state === 'on';
        }
      }
    }
  }

  // Doorbell transient-pulse detection (LIVE path, every state event). Watches
  // each current-floor Door.doorbellEntity for a state-STRING change: an event.*
  // timestamp bump, a binary_sensor off→on (button ring), or a button.* press
  // timestamp all change the string. First observation seeds silently (no ring on
  // reconnect — the _trigPrevOn idiom). binary_sensor only rings on activation
  // (new state 'on'); unavailable/unknown transitions update the seed but never
  // ring. Rings are pruned > 8 s and capped at 8. Cheap no-op with no doorbells.
  private _detectDoorbells(states: Record<string, HassState>, changedId?: string): void {
    // changedId given → skip unless it is a watched doorbell (other doors'
    // states are unchanged, so the full loop below would be a no-op for them).
    if (changedId !== undefined && !this._ifaceIds().door.has(changedId)) return;
    const f = this.floor();
    const now = Date.now();
    for (const d of f.doors) {
      const eid = d.doorbellEntity;
      if (!eid) continue;
      const cur = states[eid]?.state;
      if (cur == null) continue;
      const prev = this._doorbellPrev[d.id];
      this._doorbellPrev[d.id] = cur;
      if (prev === undefined || prev === cur) continue;         // seed / no change
      if (cur === 'unavailable' || cur === 'unknown') continue; // not a real ring
      if (eid.startsWith('binary_sensor.') && cur !== 'on') continue;  // only on activation
      this.doorbellRings.push({ doorId: d.id, at: now });
    }
    if (this.doorbellRings.length) {
      this.doorbellRings = this.doorbellRings.filter(r => now - r.at < 8000);
      if (this.doorbellRings.length > 8)
        this.doorbellRings.splice(0, this.doorbellRings.length - 8);
    }
  }

  // Camera-alert linger tracking (LIVE path). Records the last time each
  // current-floor camera's alertEntity was 'on' so the snapshot card + FOV pulse
  // can linger CAMERA_ALERT_LINGER_MS after the sensor clears. Cheap no-op with
  // no cameras / no alert bindings.
  private _detectCameraAlerts(states: Record<string, HassState>, changedId?: string): void {
    if (changedId !== undefined && !this._ifaceIds().cam.has(changedId)) return;
    const now = Date.now();
    for (const cam of this.floor().cameras ?? []) {
      if (!cam.alertEntity) continue;
      const on = states[cam.alertEntity]?.state === 'on';
      // Stamp while on AND on the on→off edge: with per-entity gating this
      // detector only runs when the alert entity itself changes, so the linger
      // must count from when it turned OFF (as the per-event stamping used to).
      if (on || this._camAlertWasOn[cam.id]) this._camAlertLastOn[cam.id] = now;
      this._camAlertWasOn[cam.id] = on;
    }
  }
  private _camAlertWasOn: Record<string, boolean> = {};

  // Appliance "job finished" detection (LIVE path; mirrors _detectDoorbells).
  // Fires a household event when a bound appliance leaves a RUNNING state for a
  // terminal state after having run >= APPLIANCE_RUN_MIN_MS — a brief on/off blip
  // never fires. Watches Furniture.jobStateEntity when bound (Home Connect
  // operation_state, a `running` binary_sensor, or a *_program_finished event
  // sensor), else the appliance's own entity_id for job-capable kinds
  // (dishwasher/washer/dryer). Done value = jobDoneValue, defaulting BY DOMAIN
  // when jobStateEntity is bound ('off' for a binary_sensor, 'finished' for an
  // operation_state sensor; an event.* fires on any change — see below) / any
  // non-running terminal in the auto mode.
  private _detectApplianceEvents(states: Record<string, HassState>, changedId?: string): void {
    if (changedId !== undefined && !this._ifaceIds().appl.has(changedId)) return;
    const now = Date.now();
    for (const fu of this.floor().furniture) {
      const eid = fu.jobStateEntity ?? this._autoJobEntity(fu);
      if (!eid) continue;
      const cur = states[eid]?.state;
      if (cur == null || cur === 'unavailable' || cur === 'unknown') continue;
      const prev = this._jobStatePrev[fu.id];
      this._jobStatePrev[fu.id] = cur;
      // An event.* "program finished" entity: its state is the timestamp of the
      // last firing, so it is never "running" — the event ITSELF is the done
      // signal. Any genuine change after the silent seed fires (the ≥5 min
      // guard exists to filter on/off blips of STATE entities; an event entity
      // only fires when HA says a program finished).
      if (eid.startsWith('event.')) {
        if (prev === undefined || prev === cur) continue;
        if (fu.jobDoneValue != null && (states[eid]?.attributes as Record<string, unknown> | undefined)?.event_type !== fu.jobDoneValue) continue;
        this.householdEvents.push({ furnitureId: fu.id, kind: applianceEventKind(fu), at: now });
        continue;
      }
      const running = APPLIANCE_RUNNING_STATES.has(cur);
      if (running && this._jobRunStart[fu.id] == null) this._jobRunStart[fu.id] = now;
      if (prev === undefined || prev === cur) continue;          // seed / no change
      const wasRunning = APPLIANCE_RUNNING_STATES.has(prev);
      if (!wasRunning || running) continue;                       // only the running → non-running edge
      if (APPLIANCE_PAUSE_STATES.has(cur)) continue;              // pause keeps the run alive (don't clear)
      // A real terminal (finished / off / cancelled). Fire only when it matches
      // the done value (defaulted for jobStateEntity mode; any terminal in auto).
      // Done-value default follows the bound entity's DOMAIN: a `running`
      // binary_sensor ends 'off' (the old blanket 'finished' default meant it
      // could never fire); an operation_state sensor ends 'finished'. The auto
      // mode (own entity) accepts any non-running terminal.
      const doneVal = fu.jobDoneValue
        ?? (fu.jobStateEntity ? (eid.startsWith('binary_sensor.') ? 'off' : 'finished') : null);
      const started = this._jobRunStart[fu.id];
      delete this._jobRunStart[fu.id];                            // run over (finished or cancelled)
      if (doneVal != null && cur !== doneVal) continue;           // stopped, but not the "done" state
      if (started == null || now - started < Planner.APPLIANCE_RUN_MIN_MS) continue;  // too short to be a cycle
      this.householdEvents.push({ furnitureId: fu.id, kind: applianceEventKind(fu), at: now });
    }
    this._pruneEvents(now);
  }

  // The entity a job-capable appliance auto-watches when no jobStateEntity is
  // bound — its own on/off binding. Restricted to dishwasher/washer/dryer so a
  // TV / media piece turning off never reads as "a job finished".
  private _autoJobEntity(fu: Furniture): string | null {
    if (!fu.entity_id) return null;
    const k = furnitureKind(fu);
    return (k === 'dishwasher' || k === 'washer' || k === 'dryer') ? fu.entity_id : null;
  }

  // Weather "moment" detection (LIVE path). Diffs weatherNow.condition + the worst
  // active alert severity against the seeded prev values and fires a house-wide
  // (furnitureId null) household event on a real transition. Idempotent — safe to
  // call from every weather recompute site (entity/sensors in _onStates,
  // Open-Meteo poll); prev == cur is a no-op. Never persists.
  private _detectWeatherEvents(): void {
    const now = Date.now();
    const wn = this.weatherNow;
    if (wn) {
      const prev = this._prevWeatherCondition;
      this._prevWeatherCondition = wn.condition;
      if (prev !== undefined && prev !== wn.condition) {
        const PRECIP = new Set(['rainy', 'pouring', 'snowy', 'snowy-rainy', 'lightning-rainy', 'hail']);
        if (!PRECIP.has(prev) && PRECIP.has(wn.condition))
          this.householdEvents.push({ furnitureId: null, kind: 'rain_start', at: now });
        else if (conditionIntensity(prev) < 0.6 && conditionIntensity(wn.condition) >= 0.6)
          this.householdEvents.push({ furnitureId: null, kind: 'severe_weather', at: now });
      }
    }
    // Weather alert appearing / escalating (empty→non-empty or worst-severity up).
    const rank = this.weatherAlerts.length
      ? alertSeverityRank(worstAlertSeverity(this.weatherAlerts) ?? 'advisory') : 0;
    if (rank > this._prevAlertRank) this.householdEvents.push({ furnitureId: null, kind: 'severe_alert', at: now });
    this._prevAlertRank = rank;
    this._pruneEvents(now);
  }

  // Prune household events past the retention window, then cap at 8 (drop oldest).
  private _pruneEvents(now: number): void {
    if (!this.householdEvents.length) return;
    this.householdEvents = this.householdEvents.filter(e => now - e.at < Planner.EVENT_WINDOW_MS);
    if (this.householdEvents.length > 8)
      this.householdEvents.splice(0, this.householdEvents.length - 8);
  }

  // Whether an appliance is showing a "done" badge right now — within the event
  // retention window of its most recent finished event. Read live by both
  // canvases (2D LED pulse + 3D emissive badge). Cheap no-op with no events.
  applianceJustFinished(fu: { id: string }): boolean {
    if (!this.householdEvents.length) return false;
    const now = Date.now();
    for (const e of this.householdEvents)
      if (e.furnitureId === fu.id && now - e.at < Planner.EVENT_WINDOW_MS) return true;
    return false;
  }

  // Whether a camera is currently alerting — its alertEntity is 'on', or within
  // CAMERA_ALERT_LINGER_MS of the last observed 'on'. Read live by both canvases
  // (2D RAF + 3D tick). No-op false with no binding.
  cameraAlerting(cam: CameraFixture): boolean {
    if (!cam.alertEntity) return false;
    if (this.hass?.states?.[cam.alertEntity]?.state === 'on') return true;
    const last = this._camAlertLastOn[cam.id];
    return last != null && Date.now() - last < CAMERA_ALERT_LINGER_MS;
  }

  ensureLiveState(sensorId: string): void {
    if (!this.zonesBy[sensorId]) {
      this.zonesBy[sensorId] = {
        inclusion: [
          { name: 'Zone A', vertices: [], enabled: false, occupied: false },
          { name: 'Zone B', vertices: [], enabled: false, occupied: false },
          { name: 'Zone C', vertices: [], enabled: false, occupied: false },
        ],
        filter: [
          { name: 'Filter 1', vertices: [], enabled: false, occupied: false },
          { name: 'Filter 2', vertices: [], enabled: false, occupied: false },
          { name: 'Filter 3', vertices: [], enabled: false, occupied: false },
        ],
      };
      // Restore last-known-good polygons from the persisted cache so a fresh
      // page load shows zones immediately, before HA's first state push
      // arrives — and so a partial / zeroed firmware push during reconnect
      // doesn't visually wipe them.
      const sensor = this.floor().sensors.find(s => s.id === sensorId);
      const cache = sensor?.zoneCache;
      if (cache) {
        for (let i = 0; i < this.zonesBy[sensorId].inclusion.length; i++) {
          const cached = cache.inclusion?.[i];
          if (cached && cached.length >= 3) {
            this.zonesBy[sensorId].inclusion[i].vertices = cached.map(v => ({ x: v.x, y: v.y }));
          }
        }
        for (let i = 0; i < this.zonesBy[sensorId].filter.length; i++) {
          const cached = cache.filter?.[i];
          if (cached && cached.length >= 3) {
            this.zonesBy[sensorId].filter[i].vertices = cached.map(v => ({ x: v.x, y: v.y }));
          }
        }
      }
    }
    if (!this.objectsBy[sensorId]) this.objectsBy[sensorId] = [
      { name: 'Object A', x: 0, y: 0, radius: 500, icon: '📍', enabled: false, occupied: false },
      { name: 'Object B', x: 0, y: 0, radius: 500, icon: '📍', enabled: false, occupied: false },
      { name: 'Object C', x: 0, y: 0, radius: 500, icon: '📍', enabled: false, occupied: false },
    ];
    if (!this.lerpBy[sensorId]) this.lerpBy[sensorId] = [
      { cx: 0, cy: 0, tx: 0, ty: 0, vx: 0, vy: 0, active: false },
      { cx: 0, cy: 0, tx: 0, ty: 0, vx: 0, vy: 0, active: false },
      { cx: 0, cy: 0, tx: 0, ty: 0, vx: 0, vy: 0, active: false },
    ];
    if (!this.objWritePending[sensorId]) this.objWritePending[sensorId] = [false, false, false];
    if (!this.objWriteTimer[sensorId])   this.objWriteTimer[sensorId]   = [null, null, null];
    // 6 zone slots: 0..2 inclusion, 3..5 filter (see zoneFenceSlot).
    if (!this.zoneWritePending[sensorId]) this.zoneWritePending[sensorId] = [false, false, false, false, false, false];
    if (!this.zoneWriteTimer[sensorId])   this.zoneWriteTimer[sensorId]   = [null, null, null, null, null, null];
    if (!this.izExpanded[sensorId]) this.izExpanded[sensorId] = new Set();
    if (!this.fzExpanded[sensorId]) this.fzExpanded[sensorId] = new Set();
    if (!this.pzExpanded[sensorId]) this.pzExpanded[sensorId] = new Set();
    if (this.editObject[sensorId] === undefined) this.editObject[sensorId] = -1;
  }

  // ── HA sync (slow path) ─────────────────────────────────────────────────
  private _readCoord(entityId: string | null): number | null {
    if (!entityId || !this.hass) return null;
    const s = this.hass.states[entityId];
    if (!s) return null;
    const v = parseFloat(s.state);
    return isNaN(v) ? null : v;
  }

  writeCoord(entityId: string | null, value: number): void {
    if (!entityId || !this.hass) return;
    this.hass.callService('number', 'set_value', { entity_id: entityId, value });
  }

  // Length unit normalization for HA-published distances.
  stateMm(entityId: string | null, nativeToMM: number): number {
    if (!entityId || !this.hass) return NaN;
    const s = this.hass.states[entityId];
    if (!s) return NaN;
    const v = parseFloat(s.state);
    if (isNaN(v)) return NaN;
    const u = String((s.attributes as Record<string, unknown>)?.unit_of_measurement ?? '').toLowerCase().trim();
    switch (u) {
      case 'in': case 'inch': case 'inches': case '"': return v * 25.4;
      case 'ft': case 'feet':                          return v * 304.8;
      case 'yd': case 'yard': case 'yards':            return v * 914.4;
      case 'mm': return v;
      case 'cm': return v * 10;
      case 'm':  return v * 1000;
      case 'km': return v * 1_000_000;
    }
    return v * (nativeToMM || 1);
  }

  zoneExpanded(sensorId: string, prefix: ZonePrefix): Set<number> {
    const by = prefix === 'iz' ? this.izExpanded : prefix === 'fz' ? this.fzExpanded : this.pzExpanded;
    return (by[sensorId] ??= new Set());
  }

  // ── ESPHome's built-in ld2450 (see ld2450-native.ts) ──────────────────────
  private _discover(s: Sensor, states: Record<string, HassState>): DiscoveredDevice {
    return this.disc.discoverForDevice(states, s.deviceSlug!, undefined, this._soleRadarEntities(s));
  }
  // The registry's entities for this sensor's device — [] when that device hosts
  // several radars, where a name off the slug can't be told apart.
  private _soleRadarEntities(s: Sensor): string[] {
    const ids = this._mmwaveRegistryEntities(s);
    const radars = new Set<string>();
    for (const id of ids) {
      const m = /^sensor\.(.+)_target_1_xy?$/.exec(id);
      if (m) radars.add(m[1]);
    }
    return radars.size > 1 ? [] : ids;
  }

  // A polygon write the device has not confirmed, by text entity id. ESPHome
  // rejects a bad polygon SILENTLY (it republishes the old one, which HA sees as
  // no change), so the deadline is the only way to notice.
  private _polyPending: Record<string, { text: string; timer: ReturnType<typeof setTimeout> }> = {};
  private _polySeen: Record<string, string> = {};     // text id → state last adopted
  polygonZoneError: Record<string, string> = {};      // text id → why the last write failed

  // Adopt polygon-zone state. Runs on every state event, so an unchanged zone
  // costs a string compare; `text.*` therefore needs no config-path rule.
  private _syncPolygonZones(s: Sensor, states: Record<string, HassState>): void {
    const refs = this.discBy[s.id]?.polygonZones ?? [];
    const zl = this.zonesBy[s.id];
    if (!zl || (!refs.length && !zl.polygon?.length)) return;
    const arr = (zl.polygon ??= []);
    if (arr.length > refs.length) arr.length = refs.length;
    let changed = false;
    for (let i = 0; i < refs.length; i++) {
      const { textId, presenceId, name } = refs[i];
      const fresh = !arr[i] || arr[i].name !== name;
      if (fresh) arr[i] = { name, vertices: [], enabled: false, occupied: false };
      const z = arr[i];
      const occ = presenceId ? states[presenceId]?.state === 'on' : false;
      if (occ !== z.occupied) { z.occupied = occ; changed = true; }
      const text = states[textId]?.state;
      const seenKey = `${s.id}|${textId}|${s.mirrorRaw ? 1 : 0}`;
      const pend = this._polyPending[textId];
      if (!fresh && !pend && this._polySeen[seenKey] === text) continue;
      if (pend) {
        if (text !== pend.text) continue;                 // still the pre-write value
        clearTimeout(pend.timer); delete this._polyPending[textId];
        delete this.polygonZoneError[textId];
      }
      if (!fresh && this.mmwaveSyncBlocked()) continue;   // retried on the next event
      const raw = parsePolygonText(text);
      const cached = s.zoneCache?.polygon?.[textId];
      if (raw === null) {
        // Not a polygon (offline / starting up): show the last known shape.
        if (fresh && cached?.length) { z.vertices = mirrorX(cached, !!s.mirrorRaw); z.enabled = true; }
        continue;
      }
      this._polySeen[seenKey] = text!;
      z.enabled = raw.length > 0;
      z.vertices = mirrorX(raw.length ? raw : cached ?? [], !!s.mirrorRaw);
      if (raw.length && formatPolygonText(cached ?? []) !== formatPolygonText(raw)) this._cachePolygon(s, textId, raw);
      changed = true;
    }
    if (changed) this.emitConfig();
  }

  private _cachePolygon(s: Sensor, textId: string, raw: Vec2[]): void {
    const c = (s.zoneCache ??= { inclusion: [], filter: [] });
    const by = (c.polygon ??= {});
    if (raw.length) by[textId] = raw; else delete by[textId];
    this.save({ undo: false });   // mirrors the device; undo could not push it back
  }

  // Store a polygon (sensor-local display frame) on the device. [] clears it.
  savePolygonZone(s: Sensor, zi: number, verts: readonly Vec2[]): void {
    const ref = this.discBy[s.id]?.polygonZones?.[zi];
    const z = this.zonesBy[s.id]?.polygon?.[zi];
    if (!ref || !z) return;
    const raw = fitPolygonToDevice(mirrorX(verts, !!s.mirrorRaw));
    if (raw.length && raw.length < POLYGON_MIN_POINTS) {
      this.polygonZoneError[ref.textId] = `A zone needs at least ${POLYGON_MIN_POINTS} different points in front of the sensor.`;
      this._readoptPolygon(s, ref.textId);
      return;
    }
    z.vertices = mirrorX(raw, !!s.mirrorRaw);
    z.enabled = raw.length > 0;
    this._cachePolygon(s, ref.textId, raw);
    this._writePolygonText(s, ref.textId, formatPolygonText(raw));
    this.emitConfig();
  }

  // ESPHome has no per-zone switch: an empty polygon is "off". The shape stays in
  // the cache so switching back on restores it.
  private _setPolygonEnabled(s: Sensor, zi: number, on: boolean): void {
    const ref = this.discBy[s.id]?.polygonZones?.[zi];
    const z = this.zonesBy[s.id]?.polygon?.[zi];
    if (!ref || !z) return;
    const raw = s.zoneCache?.polygon?.[ref.textId] ?? [];
    if (on && raw.length < POLYGON_MIN_POINTS) { this.emitConfig(); return; }   // nothing drawn yet
    if (!on) this._cachePolygon(s, ref.textId, fitPolygonToDevice(mirrorX(z.vertices, !!s.mirrorRaw)));
    z.enabled = on;
    this._writePolygonText(s, ref.textId, on ? formatPolygonText(raw) : '');
    this.emitConfig();
  }

  // After a `mirrorRaw` change: re-read every polygon into the new frame.
  refreshPolygonZones(s: Sensor): void {
    for (const r of this.discBy[s.id]?.polygonZones ?? []) this._readoptPolygon(s, r.textId);
  }

  // Is a target inside this polygon zone? Judged from the drawn dots, like the
  // other zones, so the glow never disagrees with them; the device's own answer
  // is used when it publishes no target positions at all.
  polygonZoneLit(s: Sensor, z: Zone): boolean {
    const t = this.discBy[s.id]?.targets[0];
    if (t && !t.xy_id && !t.x_id) return z.occupied;
    return (this.lerpBy[s.id] ?? []).some(l => l.active && pointInPolygon(l.cx, l.cy, z.vertices));
  }

  private _readoptPolygon(s: Sensor, textId: string): void {
    for (const k of Object.keys(this._polySeen)) if (k.startsWith(`${s.id}|${textId}|`)) delete this._polySeen[k];
    if (this.hass) this._syncPolygonZones(s, this.hass.states);
    this.emitConfig();
  }

  private _writePolygonText(s: Sensor, textId: string, text: string): void {
    const old = this._polyPending[textId];
    if (old) clearTimeout(old.timer);
    delete this._polyPending[textId];
    delete this.polygonZoneError[textId];
    if (!this.hass) return;
    const fail = (why: string): void => {
      if (this._disposed || this._polyPending[textId] !== mine) return;   // confirmed or superseded
      clearTimeout(mine.timer);
      delete this._polyPending[textId];
      this.polygonZoneError[textId] = why;
      this._readoptPolygon(s, textId);
    };
    const mine = { text, timer: setTimeout(() => fail('The sensor did not accept this shape, so its previous one is shown.'), 5000) };
    this._polyPending[textId] = mine;
    if (!old && this.hass.states[textId]?.state === text) {   // already so: HA will send no event
      clearTimeout(mine.timer);
      delete this._polyPending[textId];
      return;
    }
    void this.hass.callService('text', 'set_value', { entity_id: textId, value: text }).then(r => {
      if (r && r.success === false) fail('Home Assistant could not send this shape to the sensor.');
    });
  }

  // ── Full-rate `xy` ─────────────────────────────────────────────────────────
  // ESPHome throttles `xy` to 1/s; pressing `xy_unfiltered` lifts that for 10 s
  // and it lapses by itself. Pressed only while someone is looking: the technical
  // editor is open, or the sensor opted in and its floor is being drawn.
  private _fastXyTimer: ReturnType<typeof setInterval> | null = null;
  private _fastXyHeld = new Set<string>();
  private _fastXyBtn: Record<string, { seen?: string; retryAt: number }> = {};
  private _lastFrameAt = 0;                      // wall clock of the last drawn frame

  holdFastXy(sensorId: string): void {
    this._fastXyHeld.add(sensorId);
    const btn = this.discBy[sensorId]?.fastXyButton;
    if (btn && this._fastXyBtn[btn]) this._fastXyBtn[btn].retryAt = 0;   // opening the editor is a fresh try
    this._fastXyTick();
  }
  releaseFastXy(sensorId: string): void { this._fastXyHeld.delete(sensorId); }

  private _fastXyTick(): void {
    if (!this.hass || this._disposed || this.isOffline || this.conn !== 'connected') return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const now = Date.now();
    const drawn = now - this._lastFrameAt < 3000;
    const done = new Set<string>();
    for (const s of this.floor().sensors) {
      const btn = this.discBy[s.id]?.fastXyButton;
      if (!s.deviceSlug || !btn || done.has(btn)) continue;
      if (!this._fastXyHeld.has(s.id) && !(s.fastUpdates && drawn)) continue;
      done.add(btn);
      const rec = (this._fastXyBtn[btn] ??= { retryAt: 0 });
      // A button's state is the time of its last press. If it moved since OUR last
      // press, another screen is keeping this sensor fast — sit this one out.
      const cur = this.hass.states[btn]?.state;
      const others = rec.seen !== undefined && cur !== rec.seen;
      rec.seen = cur;
      if (others || now < rec.retryAt || cur === 'unavailable') continue;
      const hass = this.hass;
      void hass.callService('button', 'press', { entity_id: btn }).then(r => {
        if (r && r.success === false) rec.retryAt = Date.now() + 60_000;
        else rec.seen = hass.states[btn]?.state;
      });
    }
  }

  zoneEntityId(s: Sensor, prefix: ZonePrefix, zi: number, vi: number, axis: 'x' | 'y'): string | null {
    const d = this.discBy[s.id]; if (!d) return null;
    const slug = (prefix === 'iz' ? d.inclusionZoneSlugs : d.filterZoneSlugs)[zi];
    if (!slug) return null;
    return `number.${s.deviceSlug}_${slug}_v${vi + 1}_${axis}`;
  }

  objEntityId(s: Sensor, oi: number, field: 'x' | 'y' | 'radius'): string | null {
    const d = this.discBy[s.id]; if (!d) return null;
    const slug = d.objectSlugs[oi]; if (!slug) return null;
    const suffix = field === 'radius' ? 'halo_radius' : field;
    return `number.${s.deviceSlug}_${slug}_${suffix}`;
  }

  private _syncZonesObjects(s: Sensor, states: Record<string, HassState>): void {
    const d = this.discBy[s.id]; if (!d) return;
    const dp = s.deviceSlug;
    const slugGroups = [d.inclusionZoneSlugs, d.filterZoneSlugs];
    const zoneArrays = [this.zonesBy[s.id].inclusion, this.zonesBy[s.id].filter];
    const prefixes = ['iz', 'fz'] as const;
    let cacheChanged = false;
    for (let gi = 0; gi < 2; gi++) {
      for (let z = 0; z < slugGroups[gi].length; z++) {
        const slug = slugGroups[gi][z];
        const zone = zoneArrays[gi][z];
        zone.name = slugToName(slug);
        const enId = `switch.${dp}_${slug}_enable`;
        if (states[enId]) zone.enabled = states[enId].state === 'on';
        const verts: Vec2[] = [];
        for (let vi = 0; vi < 8; vi++) {
          const x = this._readCoord(this.zoneEntityId(s, prefixes[gi], z, vi, 'x'));
          const y = this._readCoord(this.zoneEntityId(s, prefixes[gi], z, vi, 'y'));
          if (x === null || y === null) break;
          if (vi > 0 && x === 0 && y === 0) break;
          verts.push({ x, y });
        }
        // Only adopt firmware values when they form a coherent polygon. Keep
        // existing runtime vertices otherwise — protects user-configured
        // shapes from being wiped during partial state pushes / reconnects.
        // Fenced: we just wrote this polygon and HA is echoing a mix of new
        // and old vertices back. Adopting it would visibly revert the edit.
        if (this.zoneWriteFenced(s.id, prefixes[gi], z)) continue;
        if (verts.length >= 3) {
          zone.vertices = verts;
          // Persist to the sensor's zoneCache so the next page reload paints
          // the last-known-good polygon immediately instead of waiting for
          // (or losing data to) the firmware re-publish cycle.
          if (!s.zoneCache) s.zoneCache = { inclusion: [], filter: [] };
          const cacheArr = gi === 0 ? s.zoneCache.inclusion : s.zoneCache.filter;
          const prev = cacheArr[z];
          const same = prev && prev.length === verts.length &&
            prev.every((v, i) => v.x === verts[i].x && v.y === verts[i].y);
          if (!same) {
            cacheArr[z] = verts.map(v => ({ x: v.x, y: v.y }));
            cacheChanged = true;
          }
        }
      }
    }
    if (cacheChanged) this.save();
    this._syncPolygonZones(s, states);
    for (let i = 0; i < d.inclusionZoneSlugs.length && i < 3; i++) {
      const tcId = d.zoneTargetCount[i];
      const tc = tcId ? parseInt(states[tcId]?.state ?? '') : NaN;
      this.zonesBy[s.id].inclusion[i].occupied = !isNaN(tc) && tc > 0;
      this.zonesBy[s.id].inclusion[i].targetCount = !isNaN(tc) ? tc : 0;
    }
    for (let i = 0; i < d.objectSlugs.length && i < 3; i++) {
      const slug = d.objectSlugs[i];
      const obj = this.objectsBy[s.id][i];
      obj.name = slugToName(slug);
      const x = this._readCoord(this.objEntityId(s, i, 'x'));
      const y = this._readCoord(this.objEntityId(s, i, 'y'));
      const rv = this._readCoord(this.objEntityId(s, i, 'radius'));
      const en = states[`switch.${dp}_${slug}_halo_enable`];
      const oc = d.haloOccupied[i] ? states[d.haloOccupied[i]!] : null;
      if (!this.objWritePending[s.id][i]) {
        if (x !== null) obj.x = x;
        if (y !== null) obj.y = y;
        if (rv !== null) obj.radius = rv;
      }
      if (en) obj.enabled = en.state === 'on';
      obj.occupied = oc?.state === 'on';
    }
  }

  // ── HA writes ───────────────────────────────────────────────────────────
  setZoneEnabled(s: Sensor, prefix: ZonePrefix, zi: number, enabled: boolean, enId: string | null): void {
    if (prefix === 'pz') { this._setPolygonEnabled(s, zi, enabled); return; }
    const arr = zoneGroup(this.zonesBy[s.id], prefix);
    arr[zi].enabled = enabled;
    if (this.hass && enId && this.hass.states[enId]) {
      this.hass.callService('switch', enabled ? 'turn_on' : 'turn_off', { entity_id: enId });
    }
    this.emitConfig();
  }

  setObjectEnabled(s: Sensor, oi: number, enabled: boolean, enId: string | null): void {
    this.objectsBy[s.id][oi].enabled = enabled;
    if (this.hass && enId && this.hass.states[enId]) {
      this.hass.callService('switch', enabled ? 'turn_on' : 'turn_off', { entity_id: enId });
    }
    this.emitConfig();
  }

  saveAllZoneVertices(s: Sensor, prefix: ZonePrefix, zi: number, verts: Vec2[]): void {
    if (prefix === 'pz') { this.savePolygonZone(s, zi, verts); return; }
    const arr = zoneGroup(this.zonesBy[s.id], prefix);
    arr[zi].vertices = verts.filter(v => v.x !== 0 || v.y !== 0);
    for (let vi = 0; vi < 8; vi++) {
      const v = verts[vi] || { x: 0, y: 0 };
      this.writeCoord(this.zoneEntityId(s, prefix, zi, vi, 'x'), v.x);
      this.writeCoord(this.zoneEntityId(s, prefix, zi, vi, 'y'), v.y);
    }
    // A cleared zone never re-reaches the sync's >=3-vertex cache write, so the
    // deleted polygon would come back from the cache on the next load.
    const cache = prefix === 'iz' ? s.zoneCache?.inclusion : s.zoneCache?.filter;
    if (arr[zi].vertices.length < 3 && cache?.[zi]?.length) { cache[zi] = []; this.save(); }
    this.emitConfig();
  }

  saveZoneVertex(s: Sensor, prefix: ZonePrefix, zi: number, vi: number, x: number, y: number): void {
    const arr = zoneGroup(this.zonesBy[s.id], prefix);
    if (prefix === 'pz') {   // one text entity holds the whole polygon
      const next = arr[zi].vertices.map(v => ({ ...v }));
      next[vi] = { x, y };
      this.savePolygonZone(s, zi, next);
      return;
    }
    while (arr[zi].vertices.length <= vi) arr[zi].vertices.push({ x: 0, y: 0 });
    arr[zi].vertices[vi] = { x, y };
    this.writeCoord(this.zoneEntityId(s, prefix, zi, vi, 'x'), x);
    this.writeCoord(this.zoneEntityId(s, prefix, zi, vi, 'y'), y);
  }

  saveObjectField(s: Sensor, oi: number, field: 'x' | 'y' | 'radius', val: number): void {
    this.objectsBy[s.id][oi][field] = val;
    this.writeCoord(this.objEntityId(s, oi, field), val);
  }

  // ── Active sensor / tool ────────────────────────────────────────────────
  // Bind / re-bind a sensor to an HA device, running discovery + sync
  // immediately (and a few retries) so zones and objects load without the
  // user having to wait for the next slow-path state event.
  bindSensor(sensorId: string, deviceSlug: string | null): void {
    const f = this.floor();
    const s = f.sensors.find(x => x.id === sensorId);
    if (!s) return;
    // The cached polygons are the OLD device's; ensureLiveState would restore them,
    // and a new device with fewer zones never overwrites them.
    if (s.deviceSlug !== deviceSlug) delete s.zoneCache;
    s.deviceSlug = deviceSlug;
    this._storeRev++;   // new device slug → new number./switch. prefix rule
    // Wipe stale per-sensor live state from the previous binding so old
    // zones/objects from another device don't bleed across.
    delete this.discBy[sensorId];
    delete this.zonesBy[sensorId];
    delete this.objectsBy[sensorId];
    delete this.lerpBy[sensorId];
    delete this.objWritePending[sensorId];
    delete this.objWriteTimer[sensorId];
    delete this.zoneWritePending[sensorId];
    delete this.zoneWriteTimer[sensorId];
    delete this.targetPushBy[sensorId];
    delete this.izExpanded[sensorId];
    delete this.fzExpanded[sensorId];
    delete this.pzExpanded[sensorId];
    delete this.editObject[sensorId];
    this.ensureLiveState(sensorId);
    this.save();

    if (deviceSlug && this.hass) {
      // Force the discovery cache to re-scan in case entities just appeared.
      this.disc.invalidate();
      this._runFullSyncForSensor(s, this.hass.states);
      // Retries cover the case where the device is still publishing entities.
      for (const ms of [500, 2000, 5000]) {
        this._retrySyncTimers.push(setTimeout(() => {
          if (!this.hass || this._disposed) return;
          const cur = this.floor().sensors.find(x => x.id === sensorId);
          if (!cur || cur.deviceSlug !== deviceSlug) return;  // user re-bound elsewhere
          this.disc.invalidate();
          this._runFullSyncForSensor(cur, this.hass.states);
        }, ms));
      }
    }
    this.emitConfig();
  }

  private _runFullSyncForSensor(s: Sensor, states: Record<string, HassState>): void {
    if (!s.deviceSlug || this.mmwaveSyncBlocked()) return;
    this.discBy[s.id] = this._discover(s, states);
    this.ensureLiveState(s.id);
    this._syncZonesObjects(s, states);
    this.emitConfig();
  }

  // Mark that a genuine interactive selection happened this session (see
  // selectionHot). Called from every selection path — the setActive setters
  // (sidebar rows), the canvas selection sites, and fresh placements.
  markSelectionHot(): void { this.selectionHot = true; }

  // Record a freshly-placed named fixture so the sidebar autofocuses its Label
  // input, and mark the selection hot (a placement IS an interactive selection).
  markNewlyPlaced(kind: string, id: string): void {
    this.newlyPlacedFocus = { kind, id };
    this.selectionHot = true;
  }

  // ── Alt+click IDENTIFY ────────────────────────────────────────────────────
  // "If something is locked it is hard to find what needs unlocking." Alt+click
  // (2D canvas or 3D raycast, EDIT mode only) selects the item under the cursor
  // WITHOUT any of its normal click behaviour, drops a runtime latch the 2D
  // canvas paints as a callout, and the sidebar uses to expand + scroll to the
  // item's row. Runtime only — never persisted, never an undo step (no save()).
  // `identifyItem` is the ONE entry point both views call, so their labels /
  // selection semantics can't diverge; it SETS the active id (never toggles it
  // like the setActive* setters do — a second Alt+click must re-identify, not
  // deselect).
  identifyFx: IdentifyFx | null = null;

  // The live latch, or null once its TTL has elapsed. Cheap; safe per frame.
  identifyActive(now = (typeof performance !== 'undefined' ? performance.now() : Date.now())):
      IdentifyFx | null {
    const fx = this.identifyFx;
    if (!fx) return null;
    return (now - fx.at) < IDENTIFY_TTL_MS ? fx : null;
  }

  clearIdentify(): void {
    if (!this.identifyFx) return;
    this.identifyFx = null;
    this.emitConfig();
  }

  identifyItem(kind: IdentifyKind, id: string): boolean {
    if (this.uiMode !== 'edit') return false;
    const f = this.floor();
    const find = <T extends { id: string }>(arr: T[] | undefined): T | undefined =>
      (arr ?? []).find(x => x.id === id);
    const poly = (pts: Vec2[] | undefined): Vec2 => {
      const list = pts ?? [];
      if (!list.length) return { x: 0, y: 0 };
      let sx = 0, sy = 0;
      for (const pt of list) { sx += pt.x; sy += pt.y; }
      return { x: sx / list.length, y: sy / list.length };
    };
    let label = '', locked = false, at: Vec2 | null = null;

    switch (kind) {
      case 'wall': {
        const w = find(f.walls); if (!w) return false;
        label = 'Wall'; locked = !!w.locked; at = poly(w.points);
        break;
      }
      case 'furniture': {
        const fu = find(f.furniture); if (!fu) return false;
        label = fu.label?.trim() || resolveFurnitureDef(fu, this.store.customObjects).label;
        locked = !!fu.locked; at = { x: fu.x, y: fu.y };
        this.activeFurnitureId = fu.id;
        break;
      }
      case 'light': case 'switch': {
        const it = find(kind === 'light' ? f.lights : f.switches); if (!it) return false;
        label = it.label?.trim() || (kind === 'light' ? 'Light' : 'Switch');
        locked = !!it.locked; at = { x: it.x, y: it.y };
        break;
      }
      case 'sensor': {
        const s = find(f.sensors); if (!s) return false;
        label = s.label?.trim() || 'mmWave sensor';
        locked = !!s.locked; at = { x: s.x, y: s.y };
        this.store.activeSensorId = s.id;
        break;
      }
      case 'motion': {
        const m = find(f.motionSensors); if (!m) return false;
        label = m.label?.trim() || 'Motion sensor';
        locked = !!m.locked; at = { x: m.x, y: m.y }; this.activeMotionId = m.id;
        break;
      }
      case 'env': {
        const en = find(f.envSensors); if (!en) return false;
        label = en.label?.trim() || 'Env sensor';
        locked = !!en.locked; at = { x: en.x, y: en.y }; this.activeEnvId = en.id;
        break;
      }
      case 'info': {
        const ic = find(f.infoCards); if (!ic) return false;
        label = ic.label?.trim() || 'Info card';
        locked = !!ic.locked; at = { x: ic.x, y: ic.y }; this.activeInfoId = ic.id;
        break;
      }
      case 'action': {
        const b = find(f.actionButtons); if (!b) return false;
        label = b.label?.trim() || 'Action button';
        locked = !!b.locked; at = { x: b.x, y: b.y }; this.activeActionId = b.id;
        break;
      }
      case 'ble': {
        const b = find(f.bleProxies); if (!b) return false;
        label = b.name?.trim() || 'BLE proxy';
        locked = !!b.locked; at = { x: b.x, y: b.y }; this.activeBleId = b.id;
        break;
      }
      case 'alarm': {
        const a = find(f.alarmPanels); if (!a) return false;
        label = a.label?.trim() || 'Alarm keypad';
        locked = !!a.locked; at = { x: a.x, y: a.y }; this.activeAlarmId = a.id;
        break;
      }
      case 'calendar': {
        const c = find(f.calendarPanels); if (!c) return false;
        label = c.label?.trim() || 'Wall calendar';
        locked = !!c.locked; at = { x: c.x, y: c.y }; this.activeCalendarId = c.id;
        break;
      }
      case 'thermostat': {
        const t = find(f.thermostats); if (!t) return false;
        label = t.label?.trim() || 'Thermostat';
        locked = !!t.locked; at = { x: t.x, y: t.y }; this.activeThermoId = t.id;
        break;
      }
      case 'safety': {
        const s = find(f.safetySensors); if (!s) return false;
        label = s.label?.trim() || 'Safety sensor';
        locked = !!s.locked; at = { x: s.x, y: s.y }; this.activeSafetyId = s.id;
        break;
      }
      case 'alert': {
        const b = find(f.alertBeacons); if (!b) return false;
        label = b.label?.trim() || 'Alert beacon';
        locked = !!b.locked; at = { x: b.x, y: b.y }; this.activeAlertBeaconId = b.id;
        break;
      }
      case 'robot': {
        const r = find(f.robots); if (!r) return false;
        label = r.label?.trim() || 'Robot';
        locked = !!r.locked; at = { x: r.x, y: r.y }; this.activeRobotId = r.id;
        break;
      }
      case 'camera': {
        const c = find(f.cameras); if (!c) return false;
        label = c.label?.trim() || 'Camera';
        locked = !!c.locked; at = { x: c.x, y: c.y }; this.activeCameraId = c.id;
        break;
      }
      case 'projector': {
        const pr = find(f.projectors); if (!pr) return false;
        label = pr.label?.trim() || 'Projector';
        locked = !!pr.locked; at = { x: pr.x, y: pr.y }; this.activeProjectorId = pr.id;
        break;
      }
      case 'valve': {
        const v = find(f.valves); if (!v) return false;
        label = v.label?.trim() || 'Water valve';
        locked = !!v.locked; at = { x: v.x, y: v.y }; this.activeValveId = v.id;
        break;
      }
      case 'plug': {
        const pg = find(f.plugs); if (!pg) return false;
        label = pg.label?.trim() || 'Smart plug';
        locked = !!pg.locked; at = { x: pg.x, y: pg.y }; this.activePlugId = pg.id;
        break;
      }
      case 'sprinkler': {
        const sz = find(f.sprinklerZones); if (!sz) return false;
        label = sz.label?.trim() || 'Sprinkler zone';
        locked = !!sz.locked; at = { x: sz.x, y: sz.y }; this.activeSprinklerId = sz.id;
        break;
      }
      case 'flagpole': {
        const fp = find(f.flagpoles); if (!fp) return false;
        label = fp.label?.trim() || 'Flagpole';
        locked = !!fp.locked; at = { x: fp.x, y: fp.y }; this.activeFlagpoleId = fp.id;
        break;
      }
      case 'solar': {
        const sp = find(f.solarPanels); if (!sp) return false;
        label = sp.label?.trim() || 'Solar panel';
        locked = !!sp.locked; at = { x: sp.x, y: sp.y }; this.activeSolarId = sp.id;
        break;
      }
      case 'door': {
        const d = find(f.doors); if (!d) return false;
        label = d.label?.trim() || 'Door';
        locked = !!d.locked; at = { x: d.x, y: d.y };
        break;
      }
      case 'window': {
        const w = find(f.windows); if (!w) return false;
        label = w.label?.trim() || 'Window';
        locked = !!w.locked; at = { x: w.x, y: w.y };
        break;
      }
      case 'ruler': {
        const r = find(f.rulers); if (!r) return false;
        label = 'Ruler';
        locked = !!r.locked; this.activeRulerId = r.id;
        const ends = [r.a, r.b].filter((e): e is { kind: 'point'; x: number; y: number } =>
          e.kind === 'point');
        at = ends.length ? poly(ends) : { x: 0, y: 0 };
        break;
      }
      case 'pzone': {
        const z = find(f.presenceZones); if (!z) return false;
        label = z.name?.trim() || 'Presence zone';
        locked = !!z.locked; at = poly(z.points); this.activePZoneId = z.id;
        break;
      }
      case 'ground': {
        const g = find(f.groundAreas); if (!g) return false;
        label = g.name?.trim() || `Ground area (${g.kind})`;
        locked = !!g.locked; at = poly(g.points); this.activeGroundAreaId = g.id;
        break;
      }
      case 'pool': {
        const pl = find(f.pools); if (!pl) return false;
        label = pl.name?.trim() || 'Pool';
        locked = !!pl.locked; at = poly(pl.points); this.activePoolId = pl.id;
        break;
      }
      case 'void': {
        const vd = find(f.voidAreas); if (!vd) return false;
        label = 'Floor void';
        locked = !!vd.locked; at = poly(vd.points); this.activeVoidAreaId = vd.id;
        break;
      }
      case 'room': {
        const rm = find(f.rooms); if (!rm) return false;
        label = rm.name?.trim() || this.roomAreaName(rm) || 'Unnamed room';
        at = { x: rm.anchor.x, y: rm.anchor.y };
        break;
      }
      case 'landmark': {
        const lm = (this.store.geo?.landmarks ?? []).find(l => l.id === id);
        if (!lm) return false;
        label = lm.name?.trim() || 'Landmark';
        at = { x: lm.x, y: lm.y };
        break;
      }
      default: return false;
    }

    this.markSelectionHot();
    this.identifyFx = {
      kind, id, label, locked,
      x: at?.x ?? 0, y: at?.y ?? 0,
      at: (typeof performance !== 'undefined' ? performance.now() : Date.now()),
    };
    this.emitConfig();
    return true;
  }

  setActiveSensor(id: string | null): void {
    this.markSelectionHot();
    this.store.activeSensorId = (this.store.activeSensorId === id) ? null : id;
    // Unbound sensors have no discovery-driven init path — make sure the
    // live-state slots exist the moment one becomes active so hit tests and
    // renderers can rely on them.
    if (this.store.activeSensorId) this.ensureLiveState(this.store.activeSensorId);
    this.save({ undo: false });   // selection only — persisted, but never an undo step
    if (this.store.activeSensorId) {
      const s = this.activeSensor();
      if (s && s.deviceSlug && this.hass) {
        this.discBy[s.id] = this._discover(s, this.hass.states);
        this.ensureLiveState(s.id);
        this._syncZonesObjects(s, this.hass.states);
      }
    }
    this.emitConfig();
  }

  setTool(t: Tool): void {
    this.tool = t;
    if (t !== 'wall') this.drawingWall = null;
    if (t !== 'pzone') this.drawingPresenceZone = null;
    if (t !== 'ground') this.drawingGroundArea = null;
    if (t !== 'path') this.drawingPath = null;
    if (t !== 'pool') this.drawingPoolArea = null;
    if (t !== 'void') this.drawingVoidArea = null;
    if (t !== 'nbhd_excl') this.drawingExclusion = null;
    if (t !== 'ruler') this.drawingRuler = null;   // drop the half-placed ruler
    this.pickingDimWalls = false;  // any tool pick disarms the dimension wall-pick latch
    this.placingRoomId = null;  // picking any tool cancels a pending room placement
    this.placingLandmarkId = null;
    this.placingCamCalibId = null; this.pendingCamCalibUV = null;
    this.selectedVertex = null;  // switching tools drops the vertex-delete latch
    this.emitConfig();
  }

  setActiveMotion(id: string | null): void {
    this.markSelectionHot();
    this.activeMotionId = (this.activeMotionId === id) ? null : id;
    this.emitConfig();
  }

  // ── Roaming avatars (Batch A) ─────────────────────────────────────────────
  setActiveRoamer(id: string | null): void {
    this.activeRoamerId = (this.activeRoamerId === id) ? null : id;
    this.emitConfig();
  }

  addRoamer(): string {
    const f = this.floor();
    if (!f.roamers) f.roamers = [];
    const id = newId('roam');
    f.roamers.push({ id, name: `Roamer ${f.roamers.length + 1}` });
    this.activeRoamerId = id;
    this.save();
    this.emitConfig();
    return id;
  }

  updateRoamer(id: string, mut: (r: import('./types.js').Roamer) => void): void {
    const r = this.floor().roamers?.find(x => x.id === id);
    if (!r) return;
    mut(r);
    this.save();
    this.emitConfig();
  }

  deleteRoamer(id: string): void {
    const f = this.floor();
    if (!f.roamers) return;
    f.roamers = f.roamers.filter(x => x.id !== id);
    if (this.activeRoamerId === id) this.activeRoamerId = null;
    this.save();
    this.emitConfig();
  }

  setActiveEnv(id: string | null): void {
    this.markSelectionHot();
    this.activeEnvId = (this.activeEnvId === id) ? null : id;
    this.emitConfig();
  }

  setActiveBle(id: string | null): void {
    this.markSelectionHot();
    this.activeBleId = (this.activeBleId === id) ? null : id;
    this.emitConfig();
  }

  setActiveAlarm(id: string | null): void {
    this.markSelectionHot();
    this.activeAlarmId = (this.activeAlarmId === id) ? null : id;
    this.emitConfig();
  }

  setActiveCalendar(id: string | null): void {
    this.markSelectionHot();
    this.activeCalendarId = (this.activeCalendarId === id) ? null : id;
    this.emitConfig();
  }

  setActiveThermo(id: string | null): void {
    this.markSelectionHot();
    this.activeThermoId = (this.activeThermoId === id) ? null : id;
    this.emitConfig();
  }

  setActiveSafety(id: string | null): void {
    this.markSelectionHot();
    this.activeSafetyId = (this.activeSafetyId === id) ? null : id;
    this.emitConfig();
  }

  // Siren fixtures (SafetySensor kind 'siren') are CONTROLLABLE, unlike the
  // passive smoke/co/gas/leak detectors.
  //
  // A bound `siren.*` is dispatched BY STATE — `siren.turn_on` (carrying the
  // fixture's configured tone / volume_level / duration, each sent ONLY when the
  // entity advertises the matching SirenEntityFeature) when it is not already
  // sounding, else `siren.turn_off`. That is the valve open_valve/close_valve
  // precedent: where a domain ships explicit services, never fire a blind
  // toggle — a re-tap while sounding must silence it, not race the device.
  // A relay-driven `switch.*` (the common DIY siren, §2.4) has no tone/volume/
  // duration semantics, so it keeps the generic domain toggle; a bound
  // binary_sensor is display-only (read-only, no-op); unbound → flip localState
  // (demo/test, like the Test button).
  //
  // Refuses in view mode; kiosk allowed. `allowControl === false` refuses in
  // EVERY mode (the Door.lockControl 'display' precedent) — this is the one
  // choke point every call site (2D click, kiosk branch, 3D raycast, sidebar
  // Sound/Silence button) routes through. Detectors never call this.
  triggerSiren(s: SafetySensor): void {
    if (this.uiMode === 'view') return;
    if (s.allowControl === false) return;
    if (s.entity_id) {
      const dom = s.entity_id.split('.')[0];
      if (dom === 'siren') {
        const st = this.effectiveState(s);
        if (!this.hass) return;
        // Fire-and-forget, like every other service call here: a firmware that
        // rejects a param (tuya-local #2980) must not break the click handler.
        try {
          if (st?.state === 'on') {
            this.hass.callService('siren', 'turn_off', { entity_id: s.entity_id });
          } else {
            this.hass.callService('siren', 'turn_on',
              { entity_id: s.entity_id, ...sirenTurnOnData(s, st) });
          }
        } catch { /* ignore */ }
      } else if (dom === 'switch') {
        this.toggleEntity(s.entity_id);
      }
      // binary_sensor bound → display-only (nothing to toggle).
    } else {
      this.toggleItem(s);
    }
  }

  // ── Alert Beacon fixture (Alert Center, Track B) ──────────────────────────
  setActiveAlertBeacon(id: string | null): void {
    this.markSelectionHot();
    this.activeAlertBeaconId = (this.activeAlertBeaconId === id) ? null : id;
    this.emitConfig();
  }

  // Clicking a beacon (2D/3D) or the sidebar Test/Acknowledge button. Bound to an
  // alert.* → alert.turn_off is the ACKNOWLEDGE action (§2.5) when currently
  // active; a bound binary_sensor is display-only (nothing to control); unbound →
  // flip localState (demo). Refuses in view mode; kiosk allowed (safety-relevant,
  // like the alarm keypad + siren precedents).
  acknowledgeAlertBeacon(b: AlertBeacon): void {
    if (this.uiMode === 'view') return;
    if (b.entity_id) {
      if (isAlertDomain(b.entity_id)) {
        // alert.turn_off = acknowledge. Only meaningful while active ('on').
        if (this.hass && this.effectiveState(b)?.state === 'on') {
          this.hass.callService('alert', 'turn_off', { entity_id: b.entity_id });
        }
      }
      // binary_sensor / other bound entity → display-only (nothing to control).
    } else {
      this.toggleItem(b);   // unbound demo flip
    }
  }

  // ── Alert Center (Track A) ────────────────────────────────────────────────
  // Derived, sorted, filtered feed of everything that needs attention. Runtime-
  // only getter (mirrors weatherNow / blePeople). Empty when the center is
  // disabled.
  get alertFeed(): PanelAlert[] {
    const cfg = this.store.alerts;
    if (!alertCenterEnabled(cfg)) return [];
    // Flight/ISS notices are client-local and already built — they ride the
    // `extra` channel (no HA source toggle / severity floor applies) and are
    // filtered against the session's dismissed-id set.
    return buildAlertFeed(this.notifications, this.repairIssues, cfg,
      this.flightAlerts.filter(a => !this._flightAlertDismissed.has(a.id)));
  }

  // Mutate the alert config (creating a sensible default the first time), persist,
  // re-apply the collectors, and repaint (mirrors setWeather).
  setAlertsConfig(mut: (a: AlertsConfig) => void): void {
    if (!this.store.alerts) this.store.alerts = {};
    mut(this.store.alerts);
    this.save();
    this._reconfigureAlertCenter();
    this.emitConfig();
  }

  // (Re)start or stop the collectors to match the current config. Idempotent.
  // Only starts once a connection exists (guarded by _alertInited at the call
  // sites). A disabled center tears the subscription + poll down.
  private _reconfigureAlertCenter(): void {
    if (this._disposed) return;   // torn down — never restart timers / polls
    this._stopAlertCenter();
    if (!this.hass || !alertCenterEnabled(this.store.alerts)) {
      this.notifications = []; this.repairIssues = []; this._repairsKey = '';
      return;
    }
    this._startAlertCenter();
  }

  // Generation token for the notification subscription: a reconfigure landing
  // before subscribePersistentNotifications resolves used to leak the earlier
  // subscription (its late unsub overwrote nothing useful). A late resolution
  // whose generation is stale now unsubscribes itself.
  private _alertGen = 0;

  private _stopAlertCenter(): void {
    this._alertGen++;
    if (this._alertNotifUnsub) { try { this._alertNotifUnsub(); } catch { /* ignore */ } this._alertNotifUnsub = null; }
    if (this._alertRepairsTimer) { clearInterval(this._alertRepairsTimer); this._alertRepairsTimer = null; }
  }

  private _startAlertCenter(): void {
    const hass = this.hass;
    if (!hass) return;
    // Defensive against a partial HaApi (older test stubs / a stale adapter):
    // skip cleanly if the Alert Center surface isn't present.
    if (typeof hass.subscribePersistentNotifications !== 'function') return;
    // Persistent notifications: live WS subscription (non-admin-safe). Maintain a
    // dict from the current/added/updated/removed deltas; repaint on each change.
    const map = new Map<string, HaNotification>();
    const gen = ++this._alertGen;
    hass.subscribePersistentNotifications(u => {
      if (gen !== this._alertGen) return;   // a superseded subscription — ignore its deltas
      if (u.type === 'current') {
        map.clear();
        for (const [id, n] of Object.entries(u.notifications)) map.set(id, this._normNotif(id, n));
      } else if (u.type === 'removed') {
        for (const id of Object.keys(u.notifications)) map.delete(id);
      } else {
        // added / updated
        for (const [id, n] of Object.entries(u.notifications)) map.set(id, this._normNotif(id, n));
      }
      this.notifications = [...map.values()];
      this.emitConfig();   // repaints the bell badge + drawer; new alert pulses the bell
    }).then(unsub => {
      if (gen !== this._alertGen) { try { unsub(); } catch { /* ignore */ } return; }
      this._alertNotifUnsub = unsub;
    })
      .catch(() => { /* never throws (clients swallow); belt-and-braces */ });
    // Repairs: no WS push exists — poll on a modest interval (minutes). A non-
    // admin user's list_issues errors → the client returns [], clearing the list.
    void this._pollRepairs();
    this._alertRepairsTimer = setInterval(() => void this._pollRepairs(), Planner.ALERT_REPAIRS_POLL_MS);
  }

  private _normNotif(id: string, n: Partial<HaNotification>): HaNotification {
    return {
      notification_id: id,
      title: n.title ?? null,
      message: typeof n.message === 'string' ? n.message : String(n.message ?? ''),
      created_at: n.created_at,
    };
  }

  private async _pollRepairs(): Promise<void> {
    if (!this.hass || typeof this.hass.listRepairsIssues !== 'function'
        || this.store.alerts?.showRepairs === false) {
      this._repairsKey = '';   // re-enabling must re-apply an unchanged list
      if (this.repairIssues.length) { this.repairIssues = []; this.emitConfig(); }
      return;
    }
    const issues = await this.hass.listRepairsIssues();
    // Cheap change check — avoid churn when nothing changed.
    const key = issues.map(i => `${i.domain}/${i.issue_id}:${i.severity}:${i.ignored ? 1 : 0}`).join(',');
    if (key !== this._repairsKey) {
      this._repairsKey = key;
      this.repairIssues = issues;
      this.emitConfig();
    }
  }
  private _repairsKey = '';

  // Dismiss / acknowledge one alert, routed by source. Notifications →
  // persistent_notification.dismiss; Repairs → repairs/ignore_issue (hides it
  // from the feed, keeps it in the registry). View mode refuses. The optimistic
  // local removal keeps the drawer snappy; the next push / poll reconciles.
  dismissAlert(a: PanelAlert): void {
    if (this.uiMode === 'view') return;
    // Flight/ISS notices are client-local — dismissing one is a purely local
    // mute (no service call), so it works with or without a live connection.
    if (a.source === 'flight') {
      this._flightAlertDismissed.add(a.id);
      this.flightAlerts = this.flightAlerts.filter(x => x.id !== a.id);
      this.emitConfig();
      return;
    }
    if (!this.hass) return;
    if (a.source === 'notification' && a.notificationId) {
      this.hass.callService('persistent_notification', 'dismiss', { notification_id: a.notificationId });
      this.notifications = this.notifications.filter(n => n.notification_id !== a.notificationId);
      this.emitConfig();
    } else if (a.source === 'repair' && a.domain && a.issueId) {
      void this.hass.ignoreRepairsIssue(a.domain, a.issueId, true);
      this.repairIssues = this.repairIssues.map(i =>
        (i.domain === a.domain && i.issue_id === a.issueId) ? { ...i, ignored: true } : i);
      this._repairsKey = '';   // a refused ignore leaves HA's list as it was — let the poll restore it
      this.emitConfig();
    }
  }

  setActiveRobot(id: string | null): void {
    this.markSelectionHot();
    this.activeRobotId = (this.activeRobotId === id) ? null : id;
    this.emitConfig();
  }

  setActiveCamera(id: string | null): void {
    this.markSelectionHot();
    this.activeCameraId = (this.activeCameraId === id) ? null : id;
    this.emitConfig();
  }

  setActiveProjector(id: string | null): void {
    this.markSelectionHot();
    this.activeProjectorId = (this.activeProjectorId === id) ? null : id;
    this.emitConfig();
  }

  setActiveValve(id: string | null): void {
    this.markSelectionHot();
    this.activeValveId = (this.activeValveId === id) ? null : id;
    this.emitConfig();
  }

  setActivePlug(id: string | null): void {
    this.markSelectionHot();
    this.activePlugId = (this.activePlugId === id) ? null : id;
    this.emitConfig();
  }

  setActiveSprinkler(id: string | null): void {
    this.markSelectionHot();
    this.activeSprinklerId = (this.activeSprinklerId === id) ? null : id;
    this.emitConfig();
  }

  setActiveFlagpole(id: string | null): void {
    this.markSelectionHot();
    this.activeFlagpoleId = (this.activeFlagpoleId === id) ? null : id;
    this.emitConfig();
  }

  setActiveSolar(id: string | null): void {
    this.markSelectionHot();
    this.activeSolarId = (this.activeSolarId === id) ? null : id;
    this.emitConfig();
  }

  // ── Water valve open/close ──────────────────────────────────────────────
  // Click routing for a valve fixture. Gated by allowControl (default on) +
  // uiMode (view refuses; kiosk allowed — the flip is session-only because
  // save() no-ops outside edit). Dispatch by the bound entity's DOMAIN:
  //   valve.*         → NEVER a blind toggle — pick open_valve / close_valve by
  //                     the current resolved state (valveIsOpen).
  //   switch.*        → switch.toggle (irrigation-zone pattern).
  //   binary_sensor.* → display-only, no-op.
  //   unbound         → flip localState ('on'↔'off') + save + emitConfig.
  toggleValve(v: ValveFixture): void {
    if (this.uiMode === 'view') return;
    if (v.allowControl === false) return;
    if (v.entity_id) {
      const dom = v.entity_id.split('.')[0];
      if (dom === 'valve') {
        const openNow = valveIsOpen(this.effectiveState(v));
        try {
          this.hass?.callService('valve', openNow ? 'close_valve' : 'open_valve',
            { entity_id: v.entity_id });
        } catch { /* fire-and-forget */ }
        return;
      }
      if (dom === 'switch') { this.toggleEntity(v.entity_id); return; }
      // binary_sensor (or any read-only domain) → display-only.
      return;
    }
    // Unbound → local demo control.
    const on = v.localState === 'on';
    v.localState = on ? 'off' : 'on';
    this.save();        // no-op outside edit → kiosk flips are session-only
    this.emitConfig();
  }

  setActiveInfo(id: string | null): void {
    this.markSelectionHot();
    this.activeInfoId = (this.activeInfoId === id) ? null : id;
    this.emitConfig();
  }

  setActiveAction(id: string | null): void {
    this.markSelectionHot();
    this.activeActionId = (this.activeActionId === id) ? null : id;
    this.emitConfig();
  }

  setActivePZone(id: string | null): void {
    this.markSelectionHot();
    this.activePZoneId = (this.activePZoneId === id) ? null : id;
    this.emitConfig();
  }

  // Commit the in-progress presence-zone polygon (≥3 pts). Replaces an existing
  // zone's points when re-drawing (drawingPresenceZone.id set), else creates one.
  finishPresenceZone(): void {
    const d = this.drawingPresenceZone;
    this.drawingPresenceZone = null;
    if (!d || d.points.length < 3) { this.emitConfig(); return; }
    const f = this.floor();
    if (!f.presenceZones) f.presenceZones = [];
    const pts = d.points.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    if (d.id) {
      const z = f.presenceZones.find(x => x.id === d.id);
      if (z) z.points = pts;
    } else {
      const id = newId('pz');
      f.presenceZones.push({ id, name: `Zone ${f.presenceZones.length + 1}`, points: pts, entity_id: null });
      this.activePZoneId = id;
    }
    this.save();
    this.emitConfig();
  }

  setActiveGroundArea(id: string | null): void {
    this.markSelectionHot();
    this.activeGroundAreaId = (this.activeGroundAreaId === id) ? null : id;
    this.emitConfig();
  }

  // Commit the in-progress ground-area polygon (≥3 pts). Mirrors finishPresenceZone.
  // Replaces an existing area's points when re-drawing (drawingGroundArea.id set),
  // else creates a new grass area.
  finishGroundArea(): void {
    const d = this.drawingGroundArea;
    this.drawingGroundArea = null;
    if (!d || d.points.length < 3) { this.emitConfig(); return; }
    const f = this.floor();
    if (!f.groundAreas) f.groundAreas = [];
    const pts = d.points.slice(0, 20).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    if (d.id) {
      const g = f.groundAreas.find(x => x.id === d.id);
      if (g) g.points = pts;
    } else {
      const id = newId('ga');
      f.groundAreas.push({ id, name: `Area ${f.groundAreas.length + 1}`, points: pts, kind: this.pendingGroundKind });
      this.activeGroundAreaId = id;
    }
    this.save();
    this.emitConfig();
  }

  // ── Path / driveway ribbon (T4) ─────────────────────────────────────────
  // Regenerate a path-backed GroundArea's derived `points` from its centerline +
  // width via bufferPolyline. Called after every centerline / width edit — the
  // stored polygon is a CACHE, not authoritative. No-op if `path` is absent or
  // degenerate (leaves the last valid polygon in place).
  regenGroundAreaPath(g: GroundArea): void {
    if (!g.path || g.path.centerline.length < 2) return;
    const pts = bufferPolyline(g.path.centerline, g.path.width);
    if (pts.length >= 3) g.points = pts;
  }

  // Commit the in-progress path centerline (≥2 pts) → a path-backed GroundArea
  // (kind defaults to concrete, user-editable). Replaces an existing path-backed
  // area's centerline/points when re-drawing (drawingPath.id set).
  finishPath(): void {
    const d = this.drawingPath;
    this.drawingPath = null;
    if (!d || d.points.length < 2) { this.emitConfig(); return; }
    const f = this.floor();
    if (!f.groundAreas) f.groundAreas = [];
    const width = d.width ?? PATH_DEFAULT_WIDTH;
    const centerline = d.points.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    const pts = bufferPolyline(centerline, width);
    if (pts.length < 3) { this.emitConfig(); return; }
    if (d.id) {
      const g = f.groundAreas.find(x => x.id === d.id);
      if (g) { g.path = { centerline, width }; g.points = pts; this.activeGroundAreaId = g.id; }
    } else {
      const id = newId('ga');
      f.groundAreas.push({ id, name: `Path ${f.groundAreas.length + 1}`, points: pts, kind: 'concrete', path: { centerline, width } });
      this.activeGroundAreaId = id;
    }
    this.save();
    this.emitConfig();
  }

  // "Detach shape" — drop the path metadata, keeping the current polygon. Converts
  // a path-backed area into a plain editable GroundArea (pinned decision 3).
  detachGroundAreaPath(g: GroundArea): void {
    if (!g.path) return;
    delete g.path;
    this.save();
    this.emitConfig();
  }

  // ── Pool / spa (T4) ─────────────────────────────────────────────────────
  setActivePool(id: string | null): void {
    this.markSelectionHot();
    this.activePoolId = (this.activePoolId === id) ? null : id;
    this.emitConfig();
  }

  // Commit the in-progress pool polygon (≥3 pts). Mirrors finishGroundArea.
  finishPoolArea(): void {
    const d = this.drawingPoolArea;
    this.drawingPoolArea = null;
    if (!d || d.points.length < 3) { this.emitConfig(); return; }
    const f = this.floor();
    if (!f.pools) f.pools = [];
    const pts = d.points.slice(0, 20).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    const kind = d.kind ?? 'pool';
    if (d.id) {
      const pl = f.pools.find(x => x.id === d.id);
      if (pl) pl.points = pts;
    } else {
      const id = newId('pool');
      f.pools.push({ id, name: kind === 'spa' ? `Spa ${f.pools.length + 1}` : `Pool ${f.pools.length + 1}`, kind, points: pts });
      this.activePoolId = id;
    }
    this.save();
    this.emitConfig();
  }

  // Resolved HA state for a pool sub-binding (heater/pump), folding the localState
  // MAP first (a Pool has several independently-toggleable sub-things, so the flat
  // effectiveState path doesn't apply). Bound → hass.states; unbound → synthetic
  // {state: localState.<sub>}; else null.
  private _poolSubState(entity: string | undefined, local: string | undefined): HassState | null {
    if (entity) return this.hass?.states?.[entity] ?? null;
    if (local) return { state: local, attributes: {} } as HassState;
    return null;
  }
  poolHeaterStateOf(pl: Pool): import('./geometry.js').PoolHeaterState {
    return poolHeaterState(this._poolSubState(pl.heaterEntity, pl.localState?.heater));
  }
  poolPumpOnOf(pl: Pool): boolean {
    return poolPumpOn(this._poolSubState(pl.pumpEntity, pl.localState?.pump));
  }

  // Click routing for a pool sub-control. Gated by uiMode (view refuses; kiosk
  // fires session-only since save() no-ops outside edit). Bound → domain-aware
  // toggleEntity (climate/water_heater/switch); unbound → flip the localState
  // sub-field ('on'↔'off') + save + emitConfig.
  togglePoolHeater(pl: Pool): void {
    if (this.uiMode === 'view') return;
    if (pl.heaterEntity) { this.toggleEntity(pl.heaterEntity); return; }
    if (!pl.localState) pl.localState = {};
    pl.localState.heater = pl.localState.heater === 'on' ? 'off' : 'on';
    this.save(); this.emitConfig();
  }
  togglePoolPump(pl: Pool): void {
    if (this.uiMode === 'view') return;
    if (pl.pumpEntity) { this.toggleEntity(pl.pumpEntity); return; }
    if (!pl.localState) pl.localState = {};
    pl.localState.pump = pl.localState.pump === 'on' ? 'off' : 'on';
    this.save(); this.emitConfig();
  }

  setActiveVoidArea(id: string | null): void {
    this.markSelectionHot();
    this.activeVoidAreaId = (this.activeVoidAreaId === id) ? null : id;
    this.emitConfig();
  }

  // Commit the in-progress void-area polygon (≥3 pts). Mirrors finishGroundArea.
  // Replaces an existing void's points when re-drawing (drawingVoidArea.id set),
  // else creates a new void.
  finishVoidArea(): void {
    const d = this.drawingVoidArea;
    this.drawingVoidArea = null;
    if (!d || d.points.length < 3) { this.emitConfig(); return; }
    const f = this.floor();
    if (!f.voidAreas) f.voidAreas = [];
    const pts = d.points.slice(0, 12).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    if (d.id) {
      const v = f.voidAreas.find(x => x.id === d.id);
      if (v) v.points = pts;
    } else {
      const id = newId('vd');
      f.voidAreas.push({ id, points: pts });
      this.activeVoidAreaId = id;
    }
    this.save();
    this.emitConfig();
  }

  // ── Neighborhood-overlay exclusion masks ──────────────────────────────────
  // Arm the exclusion draw tool (sidebar "+ Add exclusion"). Mirrors the
  // presence-zone/void arming: sets the tool + an empty latch.
  armExclusionDraw(): void {
    this.setTool('nbhd_excl');
    this.drawingExclusion = { points: [] };
    this.emitConfig();
  }

  // Commit the in-progress exclusion polygon (3–12 pts) into the store-level
  // neighborhood config and re-extract (setNeighborhood saves + reconfigures).
  finishExclusion(): void {
    const d = this.drawingExclusion;
    this.drawingExclusion = null;
    if (!d || d.points.length < 3) { this.emitConfig(); return; }
    const pts = d.points.slice(0, 12).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    this.setNeighborhood(n => { (n.exclusions ??= []).push(pts); });
  }

  // Delete the exclusion at `index` (sidebar list ✕). Re-extracts.
  deleteExclusion(index: number): void {
    const ex = this.store.neighborhood?.exclusions;
    if (!ex || index < 0 || index >= ex.length) return;
    this.setNeighborhood(n => { n.exclusions?.splice(index, 1); });
  }

  // ── Rulers (measure tool) + wall/structure dimensions ─────────────────────
  setActiveRuler(id: string | null): void {
    this.markSelectionHot();
    this.activeRulerId = (this.activeRulerId === id) ? null : id;
    this.emitConfig();
  }

  // Create a ruler from two resolved ends (called by the placement latch).
  addRuler(a: RulerEnd, b: RulerEnd): string | null {
    if (this.uiMode !== 'edit') return null;
    const f = this.floor();
    if (!f.rulers) f.rulers = [];
    const id = newId('rl');
    f.rulers.push({ id, a, b });
    this.activeRulerId = id;
    this.save();
    this.emitConfig();
    return id;
  }

  updateRuler(id: string, mut: (r: Ruler) => void): void {
    if (this.uiMode !== 'edit') return;
    const r = (this.floor().rulers ?? []).find(x => x.id === id);
    if (!r) return;
    mut(r);
    this.save();
    this.emitConfig();
  }

  deleteRuler(id: string): void {
    if (this.uiMode !== 'edit') return;
    const f = this.floor();
    f.rulers = (f.rulers ?? []).filter(x => x.id !== id);
    if (this.activeRulerId === id) this.activeRulerId = null;
    this.save();
    this.emitConfig();
  }

  // Move a ruler's end `b` to the given length (mm) along the current a→b
  // bearing. No-ops when `b` is object-anchored (rulerSetLength returns null).
  setRulerLength(id: string, mm: number): void {
    if (this.uiMode !== 'edit') return;
    const f = this.floor();
    const r = (f.rulers ?? []).find(x => x.id === id);
    if (!r) return;
    if (!rulerSetLength(r, f, mm)) return;   // object-anchored b: refuse
    this.save();
    this.emitConfig();
  }

  // Set the wall/structure dimension display mode for the current floor.
  setDimensionMode(mode: DimensionMode): void {
    if (this.uiMode !== 'edit') return;
    this.floor().dimensionMode = mode === 'off' ? undefined : mode;
    // Leaving custom mode disarms the wall-pick latch.
    if (mode !== 'custom') this.pickingDimWalls = false;
    this.save();
    this.emitConfig();
  }

  // Toggle a wall's custom dimension-selection flag (Feature B `custom` mode).
  toggleWallDimension(wallId: string): void {
    if (this.uiMode !== 'edit') return;
    const w = this.floor().walls.find(x => x.id === wallId);
    if (!w) return;
    w.dimension = !w.dimension;
    this.save();
    this.emitConfig();
  }

  // Arm / disarm the custom-dimension wall-pick latch (parallel-latch idiom).
  setPickingDimWalls(on: boolean): void {
    this.pickingDimWalls = on;
    this.emitConfig();
  }

  // Set an unbound alarm keypad's local (demo) state and repaint. Bound panels
  // ignore this (effectiveState prefers the entity). save() no-ops outside edit,
  // so a kiosk demo flip is session-only.
  setAlarmLocalState(id: string, state: string): void {
    const a = (this.floor().alarmPanels ?? []).find(x => x.id === id);
    if (!a) return;
    a.localState = state;
    this.save();
    this.emitConfig();
  }

  // ── Thermostat / climate control ────────────────────────────────────────
  // These mirror the alarm/local-control idiom. Bound + allowControl → real
  // climate.* service calls (fire-and-forget, try/catch). Unbound → flip the
  // demo localState / localTemp + save (no-op outside edit → kiosk flips are
  // session-only) + emitConfig. View mode refuses everything.
  private _thermostat(id: string): ThermostatFixture | null {
    return (this.floor().thermostats ?? []).find(x => x.id === id) ?? null;
  }
  setThermostatMode(id: string, mode: string): void {
    if (this.uiMode === 'view') return;
    const t = this._thermostat(id);
    if (!t) return;
    if (t.entity_id) {
      if (t.allowControl === false) return;
      try { this.hass?.callService('climate', 'set_hvac_mode', { entity_id: t.entity_id, hvac_mode: mode }); }
      catch { /* fire-and-forget */ }
      return;
    }
    t.localState = mode;   // unbound demo
    this.save();
    this.emitConfig();
  }
  // Single setpoint OR a low/high range (heat_cool). Bound → set_temperature;
  // unbound → store the single value in localTemp (demo is single-setpoint only).
  setThermostatTemp(id: string, temp: number, low?: number, high?: number): void {
    if (this.uiMode === 'view') return;
    const t = this._thermostat(id);
    if (!t) return;
    if (t.entity_id) {
      if (t.allowControl === false) return;
      const data: Record<string, unknown> = { entity_id: t.entity_id };
      if (low != null && high != null) { data.target_temp_low = low; data.target_temp_high = high; }
      else data.temperature = temp;
      try { this.hass?.callService('climate', 'set_temperature', data); }
      catch { /* fire-and-forget */ }
      return;
    }
    t.localTemp = temp;   // unbound demo (single setpoint)
    this.save();
    this.emitConfig();
  }
  setThermostatFanMode(id: string, mode: string): void {
    if (this.uiMode === 'view') return;
    const t = this._thermostat(id);
    if (!t || !t.entity_id || t.allowControl === false) return;
    try { this.hass?.callService('climate', 'set_fan_mode', { entity_id: t.entity_id, fan_mode: mode }); }
    catch { /* fire-and-forget */ }
  }
  setThermostatPresetMode(id: string, mode: string): void {
    if (this.uiMode === 'view') return;
    const t = this._thermostat(id);
    if (!t || !t.entity_id || t.allowControl === false) return;
    try { this.hass?.callService('climate', 'set_preset_mode', { entity_id: t.entity_id, preset_mode: mode }); }
    catch { /* fire-and-forget */ }
  }

  setActivePerson(id: string | null): void {
    this.activePersonId = (this.activePersonId === id) ? null : id;
    this.emitConfig();
  }

  // ── People registry ───────────────────────────────────────────────────
  addPerson(): string {
    if (!this.store.people) this.store.people = [];
    const id = newId('pe');
    this.store.people.push({ id, name: `Person ${this.store.people.length + 1}` });
    this.activePersonId = id;
    this.save();
    this.emitConfig();
    return id;
  }

  updatePerson(id: string, mut: (p: import('./types.js').DioramaPerson) => void): void {
    const person = this.store.people?.find(x => x.id === id);
    if (!person) return;
    mut(person);
    this.save();
    this.emitConfig();
  }

  deletePerson(id: string): void {
    if (!this.store.people) return;
    this.store.people = this.store.people.filter(x => x.id !== id);
    if (this.activePersonId === id) this.activePersonId = null;
    this.save();
    this.emitConfig();
  }

  // ── Geo reference (landmarks + lat/lon↔plan calibration, Feature G) ────────
  private _ensureGeo(): GeoConfig {
    if (!this.store.geo) this.store.geo = { landmarks: [], boundaryM: 30, accuracyGateM: 30 };
    if (!this.store.geo.landmarks) this.store.geo.landmarks = [];
    return this.store.geo;
  }

  geoLandmarks(): GeoLandmark[] { return this.store.geo?.landmarks ?? []; }
  geoAccuracyGate(): number { return this.store.geo?.accuracyGateM ?? 30; }
  geoBoundaryM(): number { return this.store.geo?.boundaryM ?? 30; }

  setGeo(mut: (g: GeoConfig) => void): void {
    mut(this._ensureGeo());
    this.save();
    this.emitConfig();
  }

  // Place a landmark at world-mm (x, y). Returns the new id.
  addGeoLandmark(x: number, y: number): string {
    const g = this._ensureGeo();
    const id = newId('lm');
    g.landmarks.push({ id, name: `Landmark ${g.landmarks.length + 1}`, x: Math.round(x), y: Math.round(y) });
    this.save();
    this.emitConfig();
    return id;
  }

  updateLandmark(id: string, mut: (l: GeoLandmark) => void): void {
    const lm = this.store.geo?.landmarks.find(l => l.id === id);
    if (!lm) return;
    mut(lm);
    this.save();
    this.emitConfig();
  }

  // Where the CURRENT fit says landmark `id` should sit on the plan: its stored
  // lat/lon projected back through the transform. That is exactly the endpoint
  // the per-landmark residual ("off by N m") measures against, so the ghost pin
  // and the residual readout can never disagree.
  //
  // Consistency rule: this uses the FULL current fit — the same one every other
  // consumer sees — never a leave-one-out refit. For a landmark that FEEDS the
  // fit the suggestion is therefore its own least-squares reprojection (moving
  // there removes its residual and nudges the transform); for an EXCLUDED (or
  // otherwise non-contributing) landmark the fit is genuinely independent of it,
  // which is what makes exclude → inspect → apply → re-include the recommended
  // repair flow for one mis-sampled pin.
  //
  // Fails soft to null: no fit / unknown id / uncalibrated / still awaiting
  // placement / a non-finite projection.
  private _landmarkSuggestionFor(id: string): {
    id: string; x: number; y: number; curX: number; curY: number; distMm: number;
  } | null {
    const lm = this.geoLandmarks().find(l => l.id === id);
    if (!lm || lm.lat == null || lm.lon == null || lm.pendingPlace) return null;
    const fitR = this.geoFit();
    if (!fitR || fitR.transform.quality === 'none') return null;
    const plan = latLonToPlan(fitR.transform, lm.lat, lm.lon);
    if (!plan || !isFinite(plan.x) || !isFinite(plan.y)) return null;
    return {
      id, x: plan.x, y: plan.y, curX: lm.x, curY: lm.y,
      distMm: Math.hypot(plan.x - lm.x, plan.y - lm.y),
    };
  }

  // The live suggestion for the latched landmark (null when nothing is latched
  // or it can't be resolved). Cheap — safe to call from the 2D RAF each frame.
  landmarkSuggestion(): {
    id: string; x: number; y: number; curX: number; curY: number; distMm: number;
  } | null {
    return this.landmarkSuggestId ? this._landmarkSuggestionFor(this.landmarkSuggestId) : null;
  }

  // Move a landmark's pin onto its suggested position. Recomputes the projection
  // fresh (never trusts a stale latch snapshot), then rides updateLandmark — so
  // it is ONE undo step + save + emitConfig, like every other landmark edit.
  // Edit-mode only. Returns false (and changes nothing) when unresolvable.
  applyLandmarkSuggestion(id: string): boolean {
    if (this.uiMode !== 'edit') return false;
    const s = this._landmarkSuggestionFor(id);
    if (!s) return false;
    if (this.landmarkSuggestId === id) this.landmarkSuggestId = null;
    this.updateLandmark(id, l => { l.x = Math.round(s.x); l.y = Math.round(s.y); });
    return true;
  }

  deleteLandmark(id: string): void {
    if (!this.store.geo) return;
    this.store.geo.landmarks = this.store.geo.landmarks.filter(l => l.id !== id);
    if (this.placingLandmarkId === id) this.placingLandmarkId = null;
    if (this.landmarkSuggestId === id) this.landmarkSuggestId = null;
    if (this.geoCalib?.landmarkId === id) void this.cancelGeoCalibration();
    this.save();
    this.emitConfig();
  }

  // Bulk-import landmarks from CSV text (columns label, latitude, longitude —
  // header optional; see parseLandmarkCsv). Edit-only; ONE save()+emitConfig()
  // for the whole import, so it is ONE undo step.
  //
  // The fit-poisoning problem: an imported row has a REAL lat/lon but no plan
  // position, and geoFit() treats every lat/lon-bearing landmark as a calibrated
  // pair. Dropping rows at a dummy x/y would wreck the transform. So:
  //   • A usable fit already exists → project each row through it. The landmark
  //     lands at its CORRECT plan position, contributing a zero-residual pair
  //     (fit-neutral). The fit is computed ONCE up front and never recomputed
  //     mid-import, so earlier rows can't shift where later rows project.
  //   • No fit → the row imports with `pendingPlace: true` (EXCLUDED from
  //     geoFit) at a spaced row near the current floor's centre so it is visible
  //     and grabbable. Placing the pin clears the flag and it becomes a real
  //     calibrated pair.
  // A row whose label matches an existing landmark (case-insensitive, trimmed)
  // UPDATES that landmark's lat/lon in place, keeping its plan position and
  // following the manual-entry sentinel exactly (sampledAt set, accuracy +
  // sampleCount cleared — no sampling run happened).
  importLandmarksCsv(text: string): { added: number; updated: number; pending: number; errors: string[] } {
    if (this.uiMode !== 'edit') return { added: 0, updated: 0, pending: 0, errors: ['Import is available in edit mode only.'] };
    const parsed = parseLandmarkCsv(text);
    const errors = [...parsed.errors];
    if (parsed.rows.length === 0) {
      if (errors.length === 0) errors.push('No landmark rows found in the file.');
      return { added: 0, updated: 0, pending: 0, errors };
    }
    const g = this._ensureGeo();
    // Resolve the fit ONCE (before any row lands) — see the note above.
    const fitR = this.geoFit();
    const fit = fitR && fitR.transform.quality !== 'none' ? fitR.transform : null;
    const f = this.floor();
    const key = (s: string) => s.trim().toLowerCase();
    const byName = new Map<string, GeoLandmark>();
    for (const lm of g.landmarks) { const k = key(lm.name || ''); if (k && !byName.has(k)) byName.set(k, lm); }
    // Spaced-row fallback index continues past landmarks already awaiting placement.
    let slot = g.landmarks.filter(l => l.pendingPlace).length;
    const now = new Date().toISOString();
    let added = 0, updated = 0, pending = 0;

    for (const row of parsed.rows) {
      const existing = byName.get(key(row.label));
      if (existing) {
        existing.lat = row.lat; existing.lon = row.lon;
        existing.sampledAt = now;
        delete existing.accuracy; delete existing.sampleCount;
        // A landmark still awaiting placement STAYS pending (it has no real plan
        // position yet); one already placed keeps its position and stays live.
        updated++;
        continue;
      }
      const lm: GeoLandmark = { id: newId('lm'), name: row.label, x: 0, y: 0,
                                lat: row.lat, lon: row.lon, sampledAt: now };
      const plan = fit ? latLonToPlan(fit, row.lat, row.lon) : null;
      if (plan) {
        lm.x = Math.round(plan.x); lm.y = Math.round(plan.y);
      } else {
        lm.x = Math.round(f.w / 2 + slot * 600); lm.y = Math.round(f.d / 2);
        lm.pendingPlace = true;
        slot++; pending++;
      }
      g.landmarks.push(lm);
      byName.set(key(lm.name), lm);
      added++;
    }

    this.save();
    this.emitConfig();
    return { added, updated, pending, errors };
  }

  // Fit the current geo transform from calibrated landmarks. Returns the fit
  // plus the calibrated-landmark list aligned to `transform.residualsMm`, so the
  // sidebar can flag the worst outlier by name. Null when nothing is calibrated.
  // Landmarks awaiting placement (CSV-imported, `pendingPlace`) are EXCLUDED —
  // they carry a real lat/lon but only a placeholder plan position, which would
  // poison the fit. So are landmarks the user has switched OFF (`excluded`) —
  // the manual escape hatch for one mis-sampled pin skewing θ. This is the ONE
  // site that gathers calibrated pairs; importLandmarksCsv's snapshot fit and
  // every consumer (compass, GPS pins, neighborhood, recorded pins, flights)
  // route through it, so both exclusions apply everywhere by construction.
  geoFit(): { transform: GeoTransform; landmarks: GeoLandmark[] } | null {
    const cal = this.geoLandmarks().filter(
      l => l.lat != null && l.lon != null && !l.pendingPlace && !l.excluded);
    if (cal.length === 0) { this._geoFitMemo = null; return null; }
    // Memoized on the exact fit inputs (the calibrated landmark identities +
    // positions + northDeg) — NOT configRev: the 2D frame alone asks for the
    // fit 5+ times (GPS pins, geo events, recorded pins, compass, …). The
    // landmark ARRAY is part of the result, so its object identities are keyed
    // too (a replaced landmark object re-fits even if its numbers match).
    let sig = String(this.store.geo?.northDeg ?? '');
    for (const l of cal) sig += `|${l.id}:${l.x}:${l.y}:${l.lat}:${l.lon}`;
    const m = this._geoFitMemo;
    if (m && m.sig === sig && m.result.landmarks.length === cal.length
        && m.result.landmarks.every((l, i) => l === cal[i])) return m.result;
    const pairs: GeoPair[] = cal.map(l => ({ x: l.x, y: l.y, lat: l.lat!, lon: l.lon! }));
    const result = { transform: fitGeoTransform(pairs, this.store.geo?.northDeg), landmarks: cal };
    this._geoFitMemo = { sig, result };
    return result;
  }
  private _geoFitMemo: { sig: string; result: { transform: GeoTransform; landmarks: GeoLandmark[] } } | null = null;

  // Resolve the GPS device pins for rendering (Feature G, phase G2). For each
  // Store.people entry with a GPS source (person.* entity preferred, else the
  // device_tracker.* override) read latitude/longitude/gps_accuracy off the
  // entity, project via the fitted geo transform, and classify the pin against
  // the CURRENT floor rect:
  //   • indoor  — inside 0..fw × 0..fd (GPS indoors is tens of metres off, so
  //               the pin is a "find my phone" hint, not a placement).
  //   • yard    — within that rect inflated by geo.boundaryM; drawn at true pos.
  //   • beyond  — outside the boundary; clamped to the boundary edge along the
  //               true bearing (kept as bearingDeg/distanceM for the label).
  // Cheap (a handful of people) — safe to call each frame from 2D/3D. Recompute
  // lives on the config path (bound GPS source ids are slow-classified) so the
  // sidebar re-renders; the 2D canvas RAF reads this getter every frame anyway.
  // Read the RAW GPS fix for a person's bound GPS source, INDEPENDENT of geo
  // calibration. Returns null when the person has no GPS source; `found:false`
  // when the entity isn't in hass.states; lat/lon null when the attributes are
  // missing/non-numeric. Shares the exact attribute reads, last_updated parse,
  // and GPS_STALE_MS staleness rule with `gpsPins`, so the sidebar can report a
  // fix even with no fitted transform.
  gpsFixFor(pe: DioramaPerson): {
    entityId: string; found: boolean; lat: number | null; lon: number | null;
    accuracyM: number | null; lastUpdated: number; stale: boolean;
  } | null {
    const eid = pe.haPersonId || pe.gpsTrackerId;
    if (!eid) return null;
    const st = this.hass?.states?.[eid];
    if (!st) {
      return { entityId: eid, found: false, lat: null, lon: null, accuracyM: null, lastUpdated: 0, stale: false };
    }
    const a = st.attributes as Record<string, unknown>;
    const lat = typeof a.latitude === 'number' ? a.latitude : null;
    const lon = typeof a.longitude === 'number' ? a.longitude : null;
    const accuracyM = typeof a.gps_accuracy === 'number' ? a.gps_accuracy : null;
    const lu = st.last_updated ? Date.parse(st.last_updated) : NaN;
    const lastUpdated = isFinite(lu) ? lu : 0;
    const stale = lastUpdated > 0 && (Date.now() - lastUpdated) > Planner.GPS_STALE_MS;
    return { entityId: eid, found: true, lat, lon, accuracyM, lastUpdated, stale };
  }

  // Per-room temperature heat-map data (Store.heatmap comfort band): the mean of
  // the temperature EnvSensors — plus each bound thermostat's current_temperature
  // when the fixture sits inside a room's wall loop — that resolve into each
  // room. Reads LIVE states; cheap + safe to call per frame (the 2D RAF draws
  // from it and the 3D dirty key hashes it). Returns [] when the heatmap layer is
  // off, there are no rooms, or no closed wall loops exist. Aggregation is the
  // pure geometry.aggregateRoomTemps; this getter only gathers samples from live
  // state (research §4.5: EnvSensor-driven, a thermostat counts only as one more
  // in-room sample — never a whole-house bleed).
  roomHeatmap(): RoomTemp[] {
    if ((this.store.layers2d?.heatmap ?? false) !== true) return [];
    const f = this.floor();
    const rooms = f.rooms ?? [];
    if (!rooms.length) return [];
    const loops = this.wallLoops(f);
    if (!loops.length) return [];
    const states = this.hass?.states;
    const samples: TempSample[] = [];
    for (const e of f.envSensors ?? []) {
      if (!e.entity_id) continue;
      const st = states?.[e.entity_id];
      if (!st) continue;
      if (envKindOf(e, st) !== 'temperature') continue;
      const v = parseFloat(st.state);
      if (!isFinite(v)) continue;
      const c = tempToCelsius(v, st.attributes?.unit_of_measurement as string | undefined);
      if (isFinite(c)) samples.push({ x: e.x, y: e.y, tempC: c });
    }
    for (const t of f.thermostats ?? []) {
      if (!t.entity_id) continue;
      const st = states?.[t.entity_id];
      const ct = st?.attributes?.current_temperature;
      const v = typeof ct === 'number' ? ct : parseFloat(String(ct));
      if (!isFinite(v)) continue;
      const unit = (st!.attributes?.temperature_unit as string | undefined)
        ?? (st!.attributes?.unit_of_measurement as string | undefined);
      const c = tempToCelsius(v, unit);
      if (isFinite(c)) samples.push({ x: t.x, y: t.y, tempC: c });
    }
    return aggregateRoomTemps(rooms, loops, samples);
  }

  get gpsPins(): GpsPin[] {
    const fitR = this.geoFit();
    if (!fitR || fitR.transform.quality === 'none') return [];
    const states = this.hass?.states;
    if (!states) return [];
    const t = fitR.transform;
    const f = this.floor();
    const fw = f.w, fd = f.d;
    const boundaryMm = this.geoBoundaryM() * 1000;
    const cx = fw / 2, cy = fd / 2;
    const out: GpsPin[] = [];
    for (const pe of this.store.people ?? []) {
      const fix = this.gpsFixFor(pe);
      if (!fix || !fix.found || fix.lat == null || fix.lon == null) continue;
      const lat = fix.lat, lon = fix.lon;
      const plan = latLonToPlan(t, lat, lon);
      if (!plan) continue;
      const accM = fix.accuracyM;
      const lastUpdated = fix.lastUpdated;
      const stale = fix.stale;
      const indoor = plan.x >= 0 && plan.x <= fw && plan.y >= 0 && plan.y <= fd;
      const inYard = plan.x >= -boundaryMm && plan.x <= fw + boundaryMm
                  && plan.y >= -boundaryMm && plan.y <= fd + boundaryMm;
      let zone: GpsZone; let clampedX: number; let clampedY: number;
      if (indoor) { zone = 'indoor'; clampedX = plan.x; clampedY = plan.y; }
      else if (inYard) { zone = 'yard'; clampedX = plan.x; clampedY = plan.y; }
      else {
        zone = 'beyond';
        const cl = clampToBoundary(fw, fd, boundaryMm, plan.x, plan.y);
        clampedX = cl.x; clampedY = cl.y;
      }
      const dx = plan.x - cx, dy = plan.y - cy;
      out.push({
        key: `gps_${pe.id}`, personId: pe.id, name: pe.name || 'Person',
        color: pe.color || '#90caf9', isPet: !!pe.isPet,
        x: plan.x, y: plan.y,
        accuracyMm: accM != null ? accM * 1000 : 0,
        lastUpdated, stale, zone, clampedX, clampedY,
        bearingDeg: planBearingDeg(t.thetaRad, dx, dy),
        distanceM: Math.hypot(dx, dy) / 1000,
      });
    }
    return out;
  }

  // geo_location event pins (roadmap #9). Scans hass.states for `geo_location.*`
  // entities with numeric lat/lon, projects each via the fitted geo transform,
  // and classifies/clamps against the current floor boundary EXACTLY like gpsPins.
  // Requires geoFit() quality !== 'none' and geo.showEvents !== false. Caps at 20
  // (nearest by distance km). Cached per config-rev + a 60 s TTL so the RAF stays
  // cheap (geo_location churn is low). Returns [] when disabled/unfitted.
  get geoEventPins(): GeoEventPin[] {
    if (this.store.geo?.showEvents === false) return [];
    const now = Date.now();
    const c = this._geoEvCache;
    if (c && c.rev === this.configRev && (now - c.at) < 60000) return c.pins;
    const pins = this._computeGeoEventPins();
    this._geoEvCache = { at: now, rev: this.configRev, pins };
    return pins;
  }
  private _geoEvCache: { at: number; rev: number; pins: GeoEventPin[] } | null = null;

  private _computeGeoEventPins(): GeoEventPin[] {
    const fitR = this.geoFit();
    if (!fitR || fitR.transform.quality === 'none') return [];
    const states = this.hass?.states;
    if (!states) return [];
    const t = fitR.transform;
    const f = this.floor();
    const fw = f.w, fd = f.d;
    const boundaryMm = this.geoBoundaryM() * 1000;
    const cx = fw / 2, cy = fd / 2;
    const out: GeoEventPin[] = [];
    for (const id in states) {
      if (!id.startsWith('geo_location.')) continue;
      const st = states[id];
      const a = (st.attributes ?? {}) as Record<string, unknown>;
      const lat = typeof a.latitude === 'number' ? a.latitude : null;
      const lon = typeof a.longitude === 'number' ? a.longitude : null;
      if (lat == null || lon == null) continue;
      const plan = latLonToPlan(t, lat, lon);
      if (!plan) continue;
      const source = typeof a.source === 'string' ? a.source : '';
      const src = source.toLowerCase();
      const name = (typeof a.friendly_name === 'string' && a.friendly_name) || id.slice('geo_location.'.length);
      const category: GeoEventPin['category'] =
        /quake|earthquake|seismic|usgs|geonet/.test(src) ? 'quake'
        : /fire|burn|nsw|qfes|incident/.test(src) ? 'fire' : 'other';
      const indoor = plan.x >= 0 && plan.x <= fw && plan.y >= 0 && plan.y <= fd;
      const inYard = plan.x >= -boundaryMm && plan.x <= fw + boundaryMm
                  && plan.y >= -boundaryMm && plan.y <= fd + boundaryMm;
      let zone: GpsZone; let clampedX: number; let clampedY: number;
      if (indoor) { zone = 'indoor'; clampedX = plan.x; clampedY = plan.y; }
      else if (inYard) { zone = 'yard'; clampedX = plan.x; clampedY = plan.y; }
      else { zone = 'beyond'; const cl = clampToBoundary(fw, fd, boundaryMm, plan.x, plan.y); clampedX = cl.x; clampedY = cl.y; }
      const dx = plan.x - cx, dy = plan.y - cy;
      const stateKm = parseFloat(st.state);
      const distanceKm = isFinite(stateKm) ? stateKm : Math.hypot(dx, dy) / 1000 / 1000; // state is km; fallback plan m→km
      const mag = typeof a.magnitude === 'number' ? a.magnitude : null;
      const bearingDeg = planBearingDeg(t.thetaRad, dx, dy);
      const magStr = mag != null ? `M${mag.toFixed(1)} · ` : '';
      out.push({
        key: id, name, source, category,
        x: plan.x, y: plan.y, clampedX, clampedY, zone, bearingDeg,
        distanceKm, magnitude: mag,
        label: `${magStr}${fmtDistanceM(distanceKm * 1000, this.store.imperial)} ${compass8(bearingDeg)}`,
      });
    }
    out.sort((p, q) => p.distanceKm - q.distanceKm);
    return out.slice(0, 20);
  }

  geoShowEvents(): boolean { return this.store.geo?.showEvents !== false; }

  // HTTP base URL of the HA instance, for building absolute camera-snapshot URLs
  // (roadmap #10). Panel mode + iframe mode are BOTH served from the HA origin,
  // so a relative `/api/camera_proxy/...` (entity_picture) resolves same-origin —
  // return '' there. Only the standalone/token mode (a different origin) needs a
  // prefix, which lives in localStorage['diorama:url']. Trailing slash stripped.
  // True when connected via the offline LocalApi (no Home Assistant). Reads the
  // `offline` marker off the active HaApi so the UI (topbar pill, Settings exit
  // button) can branch without a duplicate storage lookup.
  get isOffline(): boolean {
    return (this.hass as unknown as { offline?: boolean } | null)?.offline === true;
  }

  get haBaseUrl(): string {
    try {
      const u = localStorage.getItem('diorama:url') || '';
      // Same-origin (panel/iframe): the stored url equals our own origin, or is
      // absent → return '' so the browser resolves relative to the page.
      if (!u) return '';
      const base = u.replace(/\/$/, '');
      if (base === window.location.origin) return '';
      return base;
    } catch { return ''; }
  }

  // Derive the companion-app notify service slug from a device_tracker entity id
  // (device_tracker.eric_phone → mobile_app_eric_phone). Best-effort default the
  // calibration card pre-fills; the user can override it.
  notifySlugFor(trackerId: string): string {
    const local = trackerId.split('.')[1] ?? '';
    return local ? `mobile_app_${local}` : '';
  }

  // Fire-and-forget a companion-app high-accuracy notify command. NEVER blocks
  // the UI or throws — Android acts on it, iOS ignores the payload harmlessly.
  private _sendHighAccuracy(slug: string, data: Record<string, unknown>): void {
    if (!slug || !this.hass) return;
    try {
      void Promise.resolve(this.hass.callService('notify', slug, {
        message: 'command_high_accuracy_mode', data,
      })).catch(() => { /* ignore */ });
    } catch { /* ignore */ }
  }

  // Fire-and-forget the officially-documented `request_location_update` companion
  // notify command. Works on BOTH iOS and Android (iOS has no high-accuracy
  // command but does answer this, subject to OS throttling). Never blocks/throws.
  private _requestLocationUpdate(slug: string): void {
    if (!slug || !this.hass) return;
    try {
      void Promise.resolve(this.hass.callService('notify', slug, {
        message: 'request_location_update',
      })).catch(() => { /* ignore */ });
    } catch { /* ignore */ }
  }

  // Clear the active session's `request_location_update` interval, if any.
  private _clearGeoCalibTimer(): void {
    if (this.geoCalib?.reqTimer) {
      clearInterval(this.geoCalib.reqTimer);
      this.geoCalib.reqTimer = null;
    }
  }

  // Start sampling a device_tracker at a landmark. Records the window start,
  // (Android) forces high-accuracy mode + a 5 s update interval, and pumps a
  // `request_location_update` every 25 s (both platforms).
  startGeoCalibration(landmarkId: string, trackerId: string, notifySlug?: string): void {
    this._clearGeoCalibTimer(); // never leak a prior session's pump
    const slug = notifySlug ?? this.notifySlugFor(trackerId);
    this.geoCalib = {
      landmarkId, trackerId, startedAt: new Date().toISOString(),
      notifySlug: slug, seen: 0, used: 0, exclAccuracy: 0, exclSource: 0,
      lastSeenAt: null, reqTimer: null,
    };
    this._sendHighAccuracy(slug, { command: 'force_on' });
    this._sendHighAccuracy(slug, { command: 'high_accuracy_set_update_interval', high_accuracy_update_interval: 5 });
    if (slug) {
      this._requestLocationUpdate(slug); // one immediately, then every 25 s
      this.geoCalib.reqTimer = setInterval(() => this._requestLocationUpdate(slug), 25000);
    }
    this.emitConfig();
  }

  // Classify a device_tracker attribute set against the calibration filter.
  // Returns null when there's no usable lat/lon (not counted as a "seen" fix);
  // otherwise 'source' / 'accuracy' (exclusion buckets) or 'used' (passes).
  // Buckets are exclusive and checked in the same order as the pass test.
  private _geoSampleClass(attrs: Record<string, unknown>): 'used' | 'accuracy' | 'source' | null {
    const lat = attrs.latitude, lon = attrs.longitude;
    if (typeof lat !== 'number' || typeof lon !== 'number') return null;
    const src = attrs.source_type;
    if (src != null && src !== 'gps') return 'source';
    const acc = attrs.gps_accuracy;
    if (typeof acc === 'number' && acc > this.geoAccuracyGate()) return 'accuracy';
    return 'used';
  }

  // Does a device_tracker attribute set pass the calibration filter?
  // source_type must be 'gps' (missing tolerated), gps_accuracy within the gate.
  private _geoSamplePasses(attrs: Record<string, unknown>): boolean {
    return this._geoSampleClass(attrs) === 'used';
  }

  // Live sample accounting — bumps while the panel is open. Called from _onStates
  // on the live path when the calibrated tracker changes.
  private _geoCalibSample(states: Record<string, HassState>, changedId?: string): void {
    const gc = this.geoCalib;
    if (!gc) return;
    if (changedId !== undefined && changedId !== gc.trackerId) return;
    const st = states[gc.trackerId];
    if (!st) return;
    const cls = this._geoSampleClass(st.attributes as Record<string, unknown>);
    if (cls === null) return; // no lat/lon → not a fix
    gc.seen++;
    gc.lastSeenAt = new Date().toISOString();
    if (cls === 'used') gc.used++;
    else if (cls === 'accuracy') gc.exclAccuracy++;
    else gc.exclSource++;
    this.emitConfig();
  }

  // Finish: pull the sampling window from recorder history, filter to usable GPS
  // fixes, and store the independent median lat/lon on the landmark. Keeps old
  // values (with an explanation) if fewer than 5 usable samples. Always sends
  // force_off and clears the session.
  async finishGeoCalibration(): Promise<GeoCalibResult> {
    const gc = this.geoCalib;
    if (!gc) return { ok: false, message: 'No calibration in progress.', count: 0 };
    const { landmarkId, trackerId, startedAt, notifySlug } = gc;
    this._clearGeoCalibTimer();
    this._sendHighAccuracy(notifySlug, { command: 'force_off' });
    this.geoCalib = null;
    const lm = this.store.geo?.landmarks.find(l => l.id === landmarkId);
    if (!lm) { this.emitConfig(); return { ok: false, message: 'Landmark gone.', count: 0 }; }

    let samples: LatLonSample[] = [];
    let exclAccuracy = 0, exclSource = 0;
    try {
      const hist = this.hass ? await this.hass.getHistory([trackerId], startedAt, new Date().toISOString()) : {};
      const rows = hist[trackerId] ?? [];
      for (const r of rows) {
        const cls = this._geoSampleClass(r.attrs);
        if (cls === null) continue; // no lat/lon → not a fix
        if (cls === 'accuracy') { exclAccuracy++; continue; }
        if (cls === 'source') { exclSource++; continue; }
        samples.push({
          lat: r.attrs.latitude as number,
          lon: r.attrs.longitude as number,
          accuracy: typeof r.attrs.gps_accuracy === 'number' ? r.attrs.gps_accuracy as number : undefined,
        });
      }
    } catch { samples = []; exclAccuracy = 0; exclSource = 0; }

    // "N used / M excluded (accuracy: k, source: j)" — makes a failure explainable.
    const excluded = exclAccuracy + exclSource;
    const tally = `${samples.length} used / ${excluded} excluded (accuracy: ${exclAccuracy}, source: ${exclSource})`;

    if (samples.length < 5) {
      this.emitConfig();
      return {
        ok: false, count: samples.length,
        message: `${tally} — need ≥5 used. Try an open-sky spot away from walls and sample longer.`,
      };
    }
    const m = medianLatLon(samples)!;
    this.updateLandmark(landmarkId, l => {
      l.lat = m.lat; l.lon = m.lon;
      l.accuracy = m.accuracy ?? undefined;
      l.sampleCount = m.count;
      l.sampledAt = new Date().toISOString();
    });
    return {
      ok: true, count: m.count,
      message: `Calibrated: ${tally}${m.accuracy != null ? ` · ${fmtAccuracyM(m.accuracy, this.store.imperial)}` : ''}.`,
    };
  }

  cancelGeoCalibration(): void {
    const gc = this.geoCalib;
    if (!gc) return;
    this._clearGeoCalibTimer();
    this._sendHighAccuracy(gc.notifySlug, { command: 'force_off' });
    this.geoCalib = null;
    this.emitConfig();
  }

  // ── Recorded-position pins (roadmap P2 — the REVERSE of landmark placement) ─
  // Capture the CURRENT GPS fix (or type lat/lon) → a pin drops onto the plan
  // wherever the landmark fit projects it. lat/lon are the SOURCE OF TRUTH; the
  // plan position is DERIVED at read time via projectRecordedPins(geoFit), so a
  // later landmark recalibration corrects every recorded pin. Primary use:
  // walk the property line, tap "Record point" at each corner → a boundary
  // chain, convertible into an editable ground-area polygon.
  recordedPins(): RecordedPin[] { return this.store.geo?.recorded ?? []; }

  // The recorded pins projected through the current geo fit. `ok:false` when the
  // transform is unusable (no calibrated landmark). Cheap; safe per frame.
  projectedRecordedPins(): ProjectedRecordedPin[] {
    const fit = this.geoFit();
    return projectRecordedPins(this.recordedPins(), fit?.transform ?? null);
  }

  // Resolve the device_tracker "Record point" reads from: explicit arg →
  // persisted geo.calibTracker → the first Person's GPS tracker (the same
  // default the calibrate card uses).
  recordTrackerId(explicit?: string): string {
    return explicit
      || this.store.geo?.calibTracker
      || (this.store.people ?? []).map(pe => pe.gpsTrackerId).find(Boolean)
      || '';
  }

  // Persist the tracker "Record point" uses (mirrors the calibration selection).
  setRecordTracker(id: string): void {
    this.setGeo(g => { g.calibTracker = id || undefined; });
  }

  // Record the CURRENT fix from the resolved device_tracker as a new pin. Reads
  // the raw lat/lon/gps_accuracy off the entity (gpsFixFor-style). A fix worse
  // than the accuracy gate is RECORDED ANYWAY (walking a boundary shouldn't
  // fight the user) but keeps `accuracy` so the UI can warn — reported via the
  // `warn` field. Edit-mode only; returns a clear error string otherwise.
  async recordPositionPin(trackerId?: string): Promise<{ ok: boolean; error?: string; warn?: string; id?: string }> {
    if (this.uiMode !== 'edit') return { ok: false, error: 'Recording is only available in edit mode.' };
    const eid = this.recordTrackerId(trackerId);
    if (!eid) return { ok: false, error: 'No device_tracker selected. Pick one under Record point.' };
    const st = this.hass?.states?.[eid];
    if (!st) return { ok: false, error: `Tracker ${eid} not found.` };
    const a = st.attributes as Record<string, unknown>;
    const lat = typeof a.latitude === 'number' ? a.latitude : null;
    const lon = typeof a.longitude === 'number' ? a.longitude : null;
    if (lat == null || lon == null) return { ok: false, error: `No GPS fix from ${eid} yet.` };
    const accuracy = typeof a.gps_accuracy === 'number' ? a.gps_accuracy : undefined;
    const g = this._ensureGeo();
    if (!g.recorded) g.recorded = [];
    const id = newId('rp');
    g.recorded.push({ id, name: `Point ${g.recorded.length + 1}`, lat, lon, accuracy, recordedAt: new Date().toISOString() });
    g.calibTracker = eid; // remember the selection for next time
    this.save();
    this.emitConfig();
    const gate = this.geoAccuracyGate();
    const warn = (accuracy != null && accuracy > gate)
      ? `Recorded, but fix accuracy ${fmtAccuracyM(accuracy, this.store.imperial)} exceeds the ${gate} m gate.`
      : undefined;
    return { ok: true, id, warn };
  }

  // Add a manually-typed pin. lat/lon are validated ({parseLatLon} range rules);
  // no accuracy (the manual sentinel). Returns the id, or null on bad input.
  addManualRecordedPin(lat: number, lon: number, name?: string): string | null {
    if (this.uiMode !== 'edit') return null;
    const ok = parseLatLon(`${lat}, ${lon}`); // reuse the range validation
    if (!ok) return null;
    const g = this._ensureGeo();
    if (!g.recorded) g.recorded = [];
    const id = newId('rp');
    g.recorded.push({ id, name: name || `Point ${g.recorded.length + 1}`, lat: ok.lat, lon: ok.lon, recordedAt: new Date().toISOString() });
    this.save();
    this.emitConfig();
    return id;
  }

  updateRecordedPin(id: string, mut: (r: RecordedPin) => void): void {
    const r = this.store.geo?.recorded?.find(x => x.id === id);
    if (!r) return;
    mut(r);
    this.save();
    this.emitConfig();
  }

  deleteRecordedPin(id: string): void {
    if (!this.store.geo?.recorded) return;
    this.store.geo.recorded = this.store.geo.recorded.filter(r => r.id !== id);
    this.save();
    this.emitConfig();
  }

  // Reorder a recorded pin (chain ORDER is the boundary). dir −1 = earlier, +1 = later.
  moveRecordedPin(id: string, dir: number): void {
    const arr = this.store.geo?.recorded;
    if (!arr) return;
    const i = arr.findIndex(r => r.id === id);
    if (i < 0) return;
    const j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    this.save();
    this.emitConfig();
  }

  setRecordedClosed(b: boolean): void {
    this.setGeo(g => { g.recordedClosed = b || undefined; });
  }

  clearRecordedPins(): void {
    if (!this.store.geo?.recorded?.length) return;
    this.store.geo.recorded = [];
    this.save();
    this.emitConfig();
  }

  // Convert the recorded chain → a GroundArea polygon on the CURRENT floor.
  // Needs a usable fit (quality ≠ 'none') and ≥3 projectable pins. Coords are
  // kept EXACT (boundaries aren't grid objects). The recorded chain is left in
  // place (the user may delete it afterward). Returns a clear error otherwise.
  recordedChainToGroundArea(kind: GroundKind = 'grass'): { ok: boolean; error?: string; id?: string } {
    if (this.uiMode !== 'edit') return { ok: false, error: 'Only available in edit mode.' };
    const projected = this.projectedRecordedPins().filter(p => p.ok);
    if (projected.length < 3) {
      return { ok: false, error: 'Need ≥3 recorded points that project (calibrate a landmark first).' };
    }
    const pts = projected.slice(0, 20).map(p => ({ x: p.x, y: p.y }));
    const f = this.floor();
    if (!f.groundAreas) f.groundAreas = [];
    const id = newId('ga');
    f.groundAreas.push({ id, name: `Boundary ${f.groundAreas.length + 1}`, points: pts, kind });
    this.activeGroundAreaId = id;
    this.save();
    this.emitConfig();
    return { ok: true, id };
  }

  setBleShowUnknown(v: boolean): void {
    this.store.bleShowUnknown = v;
    this.save();
    this.emitConfig();
  }

  // Free-text notes describing the active configuration (Settings ▸ Data).
  // Rides export/import via the store. save() no-ops outside edit mode.
  setNotes(v: string): void {
    this.store.notes = v.trim() ? v : undefined;
    this.save();
    this.emitConfig();
  }

  // ── Bermuda BLE discovery ─────────────────────────────────────────────
  // Scans the HA entity registry for platform === 'bermuda', groups per-scanner
  // distance entities by tracked device, and matches scanner MACs to placed BLE
  // proxy fixtures through each proxy's bound device's registry `connections`.
  // Runtime-only; call from the sidebar (on demand / refresh button).
  // Build the entity→device + device→sensors maps from the entity registry so
  // batteryFor() can resolve a fixture's low-battery sibling. Called once on
  // connect and again on a manual full refresh (registry could have changed).
  // Fire-and-forget; never throws into the caller.
  async scanBatteryRegistry(): Promise<void> {
    if (!this.hass) return;
    const api = this.hass;
    let ents: Awaited<ReturnType<HaApi['getEntityRegistry']>>;
    let devs: HaDevice[];
    try {
      [ents, devs] = await Promise.all([
        api.getEntityRegistry(),
        (async () => api.getDevices())().catch(() => [] as HaDevice[]),   // only adds parent links
      ]);
    } catch (err) {
      console.warn('battery registry scan failed:', err);
      return;
    }
    const e2d: Record<string, string> = {};
    const devSensors: Record<string, string[]> = {};
    const devClass: Record<string, string> = {};
    const devAll: Record<string, string[]> = {};
    const regName: Record<string, string> = {};
    for (const e of ents) {
      if (e.device_id) e2d[e.entity_id] = e.device_id;
      if (e.original_device_class) devClass[e.entity_id] = e.original_device_class;
      if (e.device_id && e.entity_id.startsWith('sensor.')) {
        (devSensors[e.device_id] ??= []).push(e.entity_id);
      }
      // Generic enumeration: group EVERY entity by device, whatever its domain
      // and whatever its name — that is the whole point (a `select.*` mode the
      // regexes never predicted must still surface). Disabled entities are
      // skipped: HA publishes no state for them, so a row would be a dead end.
      if (e.device_id && !e.disabled_by) (devAll[e.device_id] ??= []).push(e.entity_id);
      const nm = e.name || e.original_name;
      if (nm) regName[e.entity_id] = nm;
    }
    this._setDeviceParents(devs);
    this._entityToDevice = e2d;
    this._deviceSensors = devSensors;
    this._entityDeviceClass = devClass;
    this._deviceEntities = devAll;
    this._entityRegName = regName;
    this._batteryResolve = {};        // invalidate cached resolutions
    this._batteryRegLoaded = true;
    // Entities renamed off the device slug are only findable through the registry.
    if (this.floor().sensors.some(s => s.deviceSlug)) {
      this.disc.invalidate();
      this._runFullSync(api.states);
    }
    this.emitConfig();                // sidebar battery text + 2D badges re-render
  }

  private _setDeviceParents(devs: HaDevice[]): void {
    if (!devs.length) return;   // failed fetch — keep what we had
    const m: Record<string, string> = {};
    const kids: Record<string, string[]> = {};
    for (const d of devs) {
      if (!d.parent_device_id || d.parent_device_id === d.id) continue;
      m[d.id] = d.parent_device_id;
      (kids[d.parent_device_id] ??= []).push(d.id);
    }
    this._deviceParent = m;
    this._deviceKids = kids;
  }
  // The device, then its parent(s), nearest first. Cycle-safe.
  private _deviceChain(deviceId: string): string[] {
    const out = [deviceId];
    for (let p = this._deviceParent[deviceId]; p && !out.includes(p); p = this._deviceParent[p]) out.push(p);
    return out;
  }
  private _deviceChildren(deviceId: string): string[] {
    return this._deviceKids[deviceId] ?? [];
  }

  // ── HA floor / area registries ────────────────────────────────────────────
  // Load the floor + area registries plus the entity/device → area maps.
  // Idempotent: concurrent callers share the one in-flight promise, and a
  // completed load is a no-op until invalidateHaAreaRegistry() runs. NEVER
  // throws — every failure path leaves the caches empty. Emits config on
  // completion so sidebar dropdowns / room labels repaint once data lands.
  ensureHaAreaRegistry(): Promise<void> {
    if (this._areaRegLoaded) return Promise.resolve();
    if (this._areaRegPromise) return this._areaRegPromise;
    if (!this.hass) return Promise.resolve();
    const api = this.hass;
    this._areaRegPromise = (async () => {
      let floors: HaFloorReg[] = [], areas: HaAreaReg[] = [];
      let ents: Awaited<ReturnType<HaApi['getEntityRegistry']>> = [];
      let devs: Awaited<ReturnType<HaApi['getDevices']>> = [];
      try {
        [floors, areas, ents, devs] = await Promise.all([
          api.getFloorRegistry(), api.getAreaRegistry(),
          api.getEntityRegistry(), api.getDevices(),
        ]);
      } catch (err) {
        console.warn('HA area registry scan failed:', err);
      }
      const areaName: Record<string, string> = {};
      for (const a of areas) areaName[a.area_id] = a.name;
      const entArea: Record<string, string> = {};
      for (const e of ents) if (e.area_id) entArea[e.entity_id] = e.area_id;
      const devArea: Record<string, string> = {};
      for (const d of devs) if (d.area_id) devArea[d.id] = d.area_id;
      // The entity→device map also backs entityAreaId's device fallback. Only
      // fill it when the battery scan hasn't already (it owns the same map).
      if (!this._batteryRegLoaded) {
        const e2d: Record<string, string> = {};
        for (const e of ents) if (e.device_id) e2d[e.entity_id] = e.device_id;
        this._entityToDevice = e2d;
      }
      this._haFloorsCache = floors.slice().sort((a, b) =>
        (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name));
      this._haAreasCache = areas.slice().sort((a, b) => a.name.localeCompare(b.name));
      this._areaNameById = areaName;
      this._entityAreaDirect = entArea;
      this._deviceArea = devArea;
      this._setDeviceParents(devs);
      this._areaRegLoaded = true;
      this._areaRegPromise = null;
      this.emitConfig();
    })();
    return this._areaRegPromise;
  }

  // Drop the cached registries so the next read re-fetches (manual refresh /
  // reconnect — HA areas can be renamed or reassigned while the panel is open).
  invalidateHaAreaRegistry(): void {
    this._areaRegLoaded = false;
    this._areaRegPromise = null;
  }

  // HA floor-registry rows, sorted by `level` then name. Cheap + synchronous —
  // kicks the one-time fetch on first call and returns [] until it lands.
  haFloors(): HaFloorReg[] {
    if (!this._areaRegLoaded) void this.ensureHaAreaRegistry();
    return this._haFloorsCache;
  }

  // HA area-registry rows (name-sorted). Same lazy-fetch contract as haFloors.
  haAreas(): HaAreaReg[] {
    if (!this._areaRegLoaded) void this.ensureHaAreaRegistry();
    return this._haAreasCache;
  }

  // True once the registries have actually been fetched (lets the UI show a
  // "loading" vs "no areas" distinction instead of a misleading empty list).
  get haAreaRegistryLoaded(): boolean { return this._areaRegLoaded; }

  // The HA area an entity belongs to: its own registry area_id if set,
  // otherwise its device's (or that device's parent's). null when neither (or the registry isn't loaded).
  entityAreaId(entityId: string | null | undefined): string | null {
    if (!entityId) return null;
    if (!this._areaRegLoaded) { void this.ensureHaAreaRegistry(); return null; }
    const direct = this._entityAreaDirect[entityId];
    if (direct) return direct;
    const dev = this._entityToDevice[entityId];
    if (!dev) return null;
    for (const d of this._deviceChain(dev)) if (this._deviceArea[d]) return this._deviceArea[d];
    return null;
  }

  // Display name of an area id (null when unknown / not loaded).
  areaName(areaId: string | null | undefined): string | null {
    if (!areaId) return null;
    if (!this._areaRegLoaded) { void this.ensureHaAreaRegistry(); return null; }
    return this._areaNameById[areaId] ?? null;
  }

  // Display name of the HA area a room is bound to — the middle rung of
  // roomLabel's resolution ladder. null when unbound / unknown.
  roomAreaName(rm: { haAreaId?: string | null } | null | undefined): string | null {
    return this.areaName(rm?.haAreaId);
  }

  // Battery % (0..100) for the HA device that owns `entityId`, from a sibling
  // sensor whose device_class is 'battery'. Returns null when: the registry
  // isn't loaded yet, the entity has no device, no battery sibling exists, or
  // the reading isn't numeric. Cheap — caches the entity→battery-sensor lookup.
  batteryFor(entityId: string | null | undefined): number | null {
    if (!entityId || !this._batteryRegLoaded || !this.hass) return null;
    let battId = this._batteryResolve[entityId];
    if (battId === undefined) {
      battId = this._resolveBatterySibling(entityId);
      // Only cache a definitive result: a positive hit, or a device that simply
      // has no sensor siblings (stable until the registry reloads). Leave the
      // "candidates exist but none identified yet" case unresolved so a sibling
      // whose state loads later still gets picked up.
      const dev = this._entityToDevice[entityId];
      const hasCands = !!dev && [...this._deviceChain(dev), ...this._deviceChildren(dev)]
        .some(d => this._deviceSensors[d]?.length);
      if (battId !== null || !hasCands) this._batteryResolve[entityId] = battId;
    }
    if (!battId) return null;
    const st = this.hass.states[battId];
    if (!st) return null;
    const v = parseFloat(st.state);
    return isFinite(v) ? v : null;
  }

  // Battery % for an HA device directly (used for device-bound fixtures like BLE
  // proxies, which bind a device id rather than an entity id).
  batteryForDevice(deviceId: string | null | undefined): number | null {
    if (!deviceId || !this._batteryRegLoaded || !this.hass) return null;
    const battId = this._resolveDeviceBattery(deviceId);
    if (!battId) return null;
    const v = parseFloat(this.hass.states[battId]?.state ?? '');
    return isFinite(v) ? v : null;
  }

  private _batterySensorsOf(deviceId: string): string[] {
    return (this._deviceSensors[deviceId] ?? []).filter(sib =>
      this._entityDeviceClass[sib] === 'battery'
      || String(this.hass?.states[sib]?.attributes?.device_class ?? '') === 'battery');
  }

  // Own device first, then its parent(s), then its children — but children only
  // when they hold exactly ONE battery between them: a hub must not wear the
  // charge of an arbitrary one of its several battery-powered children.
  private _resolveDeviceBattery(deviceId: string): string | null {
    const live = (sib: string): boolean => isFinite(parseFloat(this.hass?.states[sib]?.state ?? ''));
    for (const d of this._deviceChain(deviceId)) {
      const hit = this._batterySensorsOf(d).find(live);
      if (hit) return hit;
    }
    const kids = this._deviceChildren(deviceId).flatMap(d => this._batterySensorsOf(d));
    return kids.length === 1 && live(kids[0]) ? kids[0] : null;
  }

  private _resolveBatterySibling(entityId: string): string | null {
    const dev = this._entityToDevice[entityId];
    return dev ? this._resolveDeviceBattery(dev) : null;
  }

  async scanBermuda(): Promise<void> {
    if (!this.hass) return;
    if (this.store.bermudaEnabled === false) return;   // integration disabled in Settings
    let ents: Awaited<ReturnType<HaApi['getEntityRegistry']>>;
    let devs: Awaited<ReturnType<HaApi['getDevices']>>;
    try {
      [ents, devs] = await Promise.all([
        this.hass.getEntityRegistry(),
        this.hass.getDevices(),
      ]);
    } catch (err) {
      console.warn('Bermuda scan failed:', err);
      return;
    }

    // Device registry: id → friendly name, plus normalized connection MACs.
    const devName: Record<string, string> = {};
    const devMacs: Record<string, string[]> = {};
    for (const d of devs) {
      devName[d.id] = d.name_by_user || d.name || d.id;
      const macs: string[] = [];
      for (const [, val] of d.connections ?? []) {
        const m = normMac(val);
        if (m.length >= 12) macs.push(m);
      }
      devMacs[d.id] = macs;
    }
    this._setDeviceParents(devs);

    // Placed BLE proxies (across all floors) → their bound device MACs, so a
    // scanner MAC parsed from a unique_id can resolve to a proxy fixture.
    const proxyByMac: Record<string, string> = {};
    for (const fl of this.store.floors) {
      if (fl.disabled) continue;   // a disabled test floor's proxies must not claim scanner MACs
      for (const bp of fl.bleProxies ?? []) {
        if (!bp.haDeviceId) continue;
        const [own, ...parents] = this._deviceChain(bp.haDeviceId);
        for (const m of devMacs[own] ?? []) proxyByMac[m] = bp.id;
        // A child device has no connections of its own — use its parent's, but
        // never over a proxy that owns the MAC directly (a later one overwrites).
        for (const d of parents) for (const m of devMacs[d] ?? []) proxyByMac[m] ??= bp.id;
      }
    }

    // Group bermuda entities by tracked device_id. The per-scanner range
    // entities carry unique_id `{device_token}_{scanner_mac}_range[_raw]`.
    // The SCANNER token is always a colon-MAC (wifi or BLE address of the
    // proxy), but the DEVICE token is a colon-MAC only for plain BLE devices —
    // iBeacon / Private-BLE metadevices (iPhones, rotating-MAC tags, Bermuda's
    // "preferred" bucket) use uuid-ish tokens, so it must stay permissive.
    const MAC = '[0-9a-f]{2}(?::[0-9a-f]{2}){5}';
    const macOnlyRe = new RegExp(`^${MAC}$`, 'i');
    const rangeRe = new RegExp(`^(.+)_(${MAC})_range(_raw)?$`, 'i');
    interface Acc { deviceId: string | null; mac: string;
                    links: Record<string, BermudaScannerLink>; }
    const byDevice: Record<string, Acc> = {};
    // Entities HA moved onto a CHILD device still group under the parent when
    // that is the tracked device: it has range entities too, or a person is
    // bound to it. (Not any parent — a hub over many trackers must not merge them.)
    const tracked = new Set<string>();
    for (const pe of this.store.people ?? []) if (pe.bermudaDeviceId) tracked.add(pe.bermudaDeviceId);
    const boundIds = new Set(tracked);
    for (const e of ents) if (e.platform === 'bermuda' && e.device_id && rangeRe.test(e.unique_id ?? '')) tracked.add(e.device_id);
    const ownerOf = (id: string): string => boundIds.has(id) ? id
      : this._deviceChain(id).slice(1).find(d => tracked.has(d)) ?? id;

    for (const e of ents) {
      if (e.platform !== 'bermuda') continue;
      const uid = e.unique_id ?? '';
      const devId = e.device_id ? ownerOf(e.device_id) : null;
      const k = devId ?? `uid:${uid}`;
      if (!byDevice[k]) byDevice[k] = { deviceId: devId, mac: '', links: {} };
      const acc = byDevice[k];
      const m = rangeRe.exec(uid);
      if (m) {
        // Metadevice tokens (iBeacon uuid_major_minor etc.) aren't MACs —
        // keep them verbatim for display instead of hex-stripping them.
        const devMac = macOnlyRe.test(m[1]) ? normMac(m[1]) : m[1];
        const scannerMac = normMac(m[2]);
        const raw = !!m[3];
        if (devMac) acc.mac = devMac;
        if (!acc.links[scannerMac]) {
          acc.links[scannerMac] = {
            scannerMac, rangeEntityId: null, rangeRawEntityId: null,
            disabled: false, proxyId: proxyByMac[scannerMac] ?? null,
          };
        }
        const link = acc.links[scannerMac];
        if (raw) link.rangeRawEntityId = e.entity_id;
        else { link.rangeEntityId = e.entity_id; link.disabled = !!e.disabled_by; }
      } else if (!acc.mac) {
        // Device-level sensor (Area/Distance/Floor): unique_id is the device
        // MAC (optionally with a suffix). Grab the leading MAC token if present.
        const dm = new RegExp(`^(${MAC})`, 'i').exec(uid);
        if (dm) acc.mac = normMac(dm[1]);
      }
    }

    const devicesOut: BermudaDevice[] = [];
    for (const k of Object.keys(byDevice)) {
      const acc = byDevice[k];
      const scanners = Object.values(acc.links);
      // Skip groups with no per-scanner range entities at all (pure noise).
      if (scanners.length === 0 && !acc.deviceId) continue;
      const disabledCount = scanners.filter(s => s.rangeEntityId && s.disabled).length;
      const name = (acc.deviceId && devName[acc.deviceId])
        ? devName[acc.deviceId]
        : (acc.mac || 'Bermuda device');
      devicesOut.push({
        deviceId: acc.deviceId, mac: acc.mac, name, scanners, disabledCount,
      });
    }
    devicesOut.sort((a, b) => a.name.localeCompare(b.name));
    this.bermuda = { devices: devicesOut, scannedAt: Date.now() };
    this._rebuildBleEntityMap();
    this.emitConfig();
  }

  // A stable per-device key for the trilateration pipeline (sample buckets,
  // solve results, lerp slots). The HA device id when present (survives MAC
  // rotation for iPhone/Private-BLE metadevices), else the MAC.
  private bleDeviceKey(dev: BermudaDevice): string {
    return dev.deviceId ?? `mac:${dev.mac}`;
  }

  // Rebuild the entityId → {deviceKey, scannerMac} reverse map from the current
  // Bermuda discovery so the live state_changed path can attribute each range
  // sample to a (device × scanner) bucket. Uses the SMOOTHED range entity only
  // (the raw/unfiltered sensor is noisier and both would double-count).
  private _rebuildBleEntityMap(): void {
    const map: Record<string, { deviceKey: string; scannerMac: string }> = {};
    const info: Record<string, { name: string; deviceId: string | null }> = {};
    for (const dev of this.bermuda?.devices ?? []) {
      const deviceKey = this.bleDeviceKey(dev);
      info[deviceKey] = { name: dev.name, deviceId: dev.deviceId };
      for (const s of dev.scanners) {
        if (s.rangeEntityId) map[s.rangeEntityId] = { deviceKey, scannerMac: s.scannerMac };
      }
    }
    this.bleEntityMap = map;
    this.bleDeviceInfo = info;
  }

  // Record a live BLE range sample (called from _onStates for mapped entities).
  // Bermuda reports meters (with unit attrs) → mm via stateMm. Live-path only —
  // never routed through the config channel (would churn the sidebar).
  private _recordBleSample(entityId: string, lastUpdated?: string): void {
    const link = this.bleEntityMap[entityId];
    if (!link) return;
    const mm = this.stateMm(entityId, 1000);   // default native→mm = meters
    if (!isFinite(mm) || mm < 0) return;
    let bucket = this.bleSamples[link.deviceKey];
    if (!bucket) bucket = this.bleSamples[link.deviceKey] = {};
    const now = Date.now();
    const lu = lastUpdated ? Date.parse(lastUpdated) : NaN;
    bucket[link.scannerMac] = { mm, at: isFinite(lu) && lu <= now ? lu : now };
  }

  // Per-device BLE solve throttle (~1 Hz, leading + trailing edge).
  private static readonly BLE_SOLVE_MIN_MS = 1000;
  private _bleSolveAt: Record<string, number> = {};
  private _bleSolveTimers: Record<string, ReturnType<typeof setTimeout>> = {};

  private _scheduleBleSolve(deviceKey: string): void {
    if (this._bleSolveTimers[deviceKey]) return;   // a trailing solve is already queued
    const wait = (this._bleSolveAt[deviceKey] ?? -Infinity) + Planner.BLE_SOLVE_MIN_MS - Date.now();
    const run = (): void => {
      delete this._bleSolveTimers[deviceKey];
      if (this._disposed) return;
      this._bleSolveAt[deviceKey] = Date.now();
      this._solveBle(deviceKey);
      this._fuseIdentities();
    };
    if (wait <= 0) run();
    else this._bleSolveTimers[deviceKey] = setTimeout(run, wait);
  }

  // Solve every tracked device's position from its fresh per-scanner distances.
  // Per device: on EACH floor, gather the proxies with a fresh distance (scanner
  // link proxyId → placed BleProxy fixture position), solve, and keep the floor
  // with the best (lowest weighted RMS) fix. Event-driven (~0.1 Hz, on new
  // samples), never per frame. Feeds a per-device lerp slot so the 2D dot and
  // 3D rig read one smoothed source.
  // `onlyKey` limits the solve to ONE device (the live per-sample path);
  // omitted = every device (full refresh / scan).
  private _solveBle(onlyKey?: string): void {
    if (!this.bermuda) return;
    const now = Date.now();
    const STALE = Planner.BLE_STALE_MS;
    // scannerMac → proxy fixture {x,y} per floor, so a device's scanner samples
    // map to plan positions. Built once per solve (cheap: few proxies).
    const solved = new Set<string>();
    for (const dev of this.bermuda.devices) {
      const deviceKey = this.bleDeviceKey(dev);
      if (onlyKey !== undefined && deviceKey !== onlyKey) continue;
      solved.add(deviceKey);
      if (onlyKey === undefined) this._bleSolveAt[deviceKey] = now;
      const samples = this.bleSamples[deviceKey];
      if (!samples) continue;
      // scannerMac → proxyId from this device's links.
      const proxyIdOf: Record<string, string> = {};
      for (const s of dev.scanners) if (s.proxyId) proxyIdOf[s.scannerMac] = s.proxyId;

      let best: { x: number | null; y: number; floorId: string; conf: number; rms: number; multi: boolean } | null = null;
      const warm = this.bleSolves[deviceKey];
      for (const fl of this.store.floors) {
        if (fl.disabled) continue;   // disabled floors don't participate in the BLE floor solve
        const byId: Record<string, { x: number; y: number }> = {};
        for (const bp of fl.bleProxies ?? []) byId[bp.id] = { x: bp.x, y: bp.y };
        const obs: ProxyObs[] = [];
        for (const mac of Object.keys(samples)) {
          const smp = samples[mac];
          const age = now - smp.at;
          if (age > STALE) continue;
          const pid = proxyIdOf[mac];
          if (!pid) continue;
          const pos = byId[pid];
          if (!pos) continue;   // proxy lives on a different floor
          const w = Math.max(0.02, 1 - age / STALE);   // linear staleness decay
          obs.push({ x: pos.x, y: pos.y, d: smp.mm, w });
        }
        if (obs.length === 0) continue;
        const warmSame = warm && warm.floorId === fl.id ? { x: warm.x, y: warm.y } : undefined;
        const sol = solvePosition(obs, warmSame);
        if (!sol) continue;
        let x: number | null, y = 0, conf: number, rms: number, multi = false;
        if (sol.kind === 'single') {
          // Hold last position on THIS floor if we had one; confidence = ring.
          if (!warm || warm.floorId !== fl.id) continue;   // nothing to hold
          x = warm.x; y = warm.y; conf = sol.constraint!.d; rms = sol.constraint!.d;
        } else {
          x = sol.x!; y = sol.y!; multi = sol.kind === 'gn';
          rms = sol.rms;
          conf = sol.kind === 'gn'
            ? Math.min(8000, Math.max(400, rms * 1.5))
            : Math.min(8000, Math.max(800, obs.reduce((m, o) => Math.min(m, o.d), Infinity)));
        }
        // Rank: multi-proxy (gn) beats segment beats single; tie-break by rms.
        const better = !best
          || (multi && !best.multi)
          || (multi === best.multi && rms < best.rms);
        if (better && x !== null) best = { x, y, floorId: fl.id, conf, rms, multi };
      }
      if (best && best.x !== null) {
        this.bleSolves[deviceKey] = {
          x: best.x, y: best.y, floorId: best.floorId, confidenceMm: best.conf, updatedAt: now,
        };
        // Feed the per-device lerp slot (snap on first activation).
        const lk = `ble_${deviceKey}`;
        let slot = this.lerpBy[lk]?.[0];
        if (!slot) {
          slot = { cx: best.x, cy: best.y, tx: best.x, ty: best.y, vx: 0, vy: 0, active: true };
          this.lerpBy[lk] = [slot];
        } else if (!slot.active) {
          slot.cx = best.x; slot.cy = best.y; slot.vx = 0; slot.vy = 0; slot.active = true;
        }
        slot.tx = best.x; slot.ty = best.y; slot.active = true;
      }
    }
    // Tier 2: watch for identified people changing floors → commit transits.
    // Only the devices solved THIS call advance their hysteresis counters (a
    // per-device solve must not count as a "solve" for everyone else).
    this._watchFloorTransits(now, onlyKey === undefined ? undefined : solved);
  }

  // ── Cross-floor transits (Tier 2) ─────────────────────────────────────────
  // Track each identified BLE person's solved floor; commit a transit record
  // when it changes (with hysteresis) so the renderer can hand a rig off at a
  // linked stair. Allocation-light (runs on the LIVE solve path): a handful of
  // people, no per-call arrays beyond a couple of small maps. Cheap no-op when
  // no person carries a Bermuda device.
  private _watchFloorTransits(now = Date.now(), onlyKeys?: Set<string>): void {
    const people = this.store.people;
    if (!people || !people.some(pe => pe.bermudaDeviceId)) return;
    // deviceId → deviceKey (so a person's bermudaDeviceId finds its solve).
    const keyOfDevice: Record<string, string> = {};
    for (const deviceKey of Object.keys(this.bleDeviceInfo)) {
      const id = this.bleDeviceInfo[deviceKey].deviceId;
      if (id) keyOfDevice[id] = deviceKey;
    }
    let changed = false;
    for (const pe of people) {
      if (!pe.bermudaDeviceId) continue;
      const deviceKey = keyOfDevice[pe.bermudaDeviceId];
      if (onlyKeys && (!deviceKey || !onlyKeys.has(deviceKey))) continue;   // not re-solved this call
      const sol = deviceKey ? this.bleSolves[deviceKey] : undefined;
      if (!sol) continue;                         // no live solve — nothing to track
      const newFloor = sol.floorId;
      let tk = this._transitTrack[pe.id];
      if (!tk) { this._transitTrack[pe.id] = { floorId: newFloor, candFloorId: null, candSince: 0, candCount: 0 }; continue; }
      if (newFloor === tk.floorId) {              // stable on the established floor
        tk.candFloorId = null; tk.candCount = 0; continue;
      }
      // A candidate flip to a different floor — hold it before committing.
      if (tk.candFloorId === newFloor) tk.candCount++;
      else { tk.candFloorId = newFloor; tk.candSince = now; tk.candCount = 1; }
      if (tk.candCount >= Planner.TRANSIT_MIN_SOLVES && (now - tk.candSince) >= Planner.TRANSIT_HOLD_MS) {
        const viaLinkId = this._resolveStairLink(tk.floorId, newFloor);
        this.floorTransits[pe.id] = { fromFloorId: tk.floorId, toFloorId: newFloor, viaLinkId, at: now };
        tk.floorId = newFloor; tk.candFloorId = null; tk.candCount = 0;
        changed = true;
      }
    }
    // Prune stale committed transits.
    for (const pid of Object.keys(this.floorTransits)) {
      if (now - this.floorTransits[pid].at > Planner.TRANSIT_PRUNE_MS) { delete this.floorTransits[pid]; changed = true; }
    }
    // Repaint (sidebar "on <floor>" suffix / 2D chip) only when the set changed.
    if (changed) this.emitConfig();
  }

  // Find a stairLinkId carried by a stairs-family piece on BOTH floors (the same
  // opaque id on each), i.e. a stair portal linking them. undefined = no link.
  private _resolveStairLink(floorAId: string, floorBId: string): string | undefined {
    const linksOn = (fid: string): Set<string> => {
      const out = new Set<string>();
      const fl = this.store.floors.find(f => f.id === fid);
      if (fl) for (const fu of fl.furniture)
        if (fu.stairLinkId && isStairsKind(fu.kind)) out.add(fu.stairLinkId);
      return out;
    };
    const a = linksOn(floorAId), b = linksOn(floorBId);
    for (const id of a) if (b.has(id)) return id;
    return undefined;
  }

  // Latest committed transit for a person id (Store.people id), or null. Cheap
  // map hit — safe per frame. Records prune after TRANSIT_PRUNE_MS.
  transitFor(personId: string): FloorTransit | null {
    return this.floorTransits[personId] ?? null;
  }

  // The floor a person's BLE device is currently solved on, or null. Cheap
  // (a couple of map hits) — used by the People sidebar "on <floor>" suffix.
  solvedFloorIdFor(personId: string): string | null {
    const pe = this.store.people?.find(p => p.id === personId);
    if (!pe?.bermudaDeviceId) return null;
    for (const deviceKey of Object.keys(this.bleDeviceInfo)) {
      if (this.bleDeviceInfo[deviceKey].deviceId === pe.bermudaDeviceId)
        return this.bleSolves[deviceKey]?.floorId ?? null;
    }
    return null;
  }

  // ── Stair-link editing (Tier 2, sidebar) ──────────────────────────────────
  // Link a stairs-family piece on the current floor to a stairs-family partner
  // on ANOTHER floor under one opaque id. Planner owns store.floors so it mutates
  // BOTH pieces (the partner lives on a different floor). A link is a 1:1 pairing,
  // so any prior link on either endpoint is cleared first. One save + emitConfig.
  linkStairs(primaryId: string, partnerFloorId: string, partnerId: string): void {
    const a = this.floor().furniture.find(f => f.id === primaryId);
    const pf = this.store.floors.find(f => f.id === partnerFloorId);
    const b = pf?.furniture.find(f => f.id === partnerId);
    if (!a || !b || a === b) return;
    this._unlinkStairPartners(a.stairLinkId);
    this._unlinkStairPartners(b.stairLinkId);
    const id = newId('sl');
    a.stairLinkId = id; b.stairLinkId = id;
    this.save(); this.emitConfig();
  }

  // Clear a piece's stair link from BOTH sides (also heals a broken link whose
  // partner was deleted — the id is simply cleared off this piece).
  clearStairLink(primaryId: string): void {
    const a = this.floor().furniture.find(f => f.id === primaryId);
    if (!a?.stairLinkId) return;
    this._unlinkStairPartners(a.stairLinkId);
    this.save(); this.emitConfig();
  }

  // ── Fit a stairs-family piece between two ground levels ────────────────────
  // Reads the GROUND at each end of the flight/ramp and sizes it to bridge them
  // in ONE edit (one save → one undo step).
  //
  //   • Steps rise toward local +Z, so the FOOT is sampled just beyond the −Z
  //     edge and the HEAD just beyond +Z — both at (depth/2 + AUTOFIT_PROBE_MM)
  //     along the piece's rotated local Z, i.e. on the landings the flight
  //     actually meets, not under its own footprint (which is its own terrain).
  //   • Ground comes from the pure resolveItemGroundMm — the app-side mirror of
  //     the renderer's _itemGroundY — so terraces, the surroundings grade and
  //     the floor's own elevation above the world ground plane all compose
  //     exactly as they do in the scene.
  //   • elevation = the LOWER end's ground. Stairs are exempt from automatic
  //     ground-following (HOUSE_MOUNTED_FURNITURE_KINDS), so `elevation` IS the
  //     base height and must carry the grade itself.
  //   • ht = the rise. A NEGATIVE difference means the piece is aimed downhill:
  //     it is rotated 180° so it still rises from the true lower end.
  //   • Ends closer than STAIRS_MIN_RISE_MM are refused (returns a reason)
  //     rather than producing a degenerate near-zero-rise piece.
  //
  // Returns null on success, a human-readable reason when it refuses.
  static readonly AUTOFIT_PROBE_MM = 150;
  autofitStairs(piece: { id: string }): string | null {
    if (this.uiMode !== 'edit') return 'editing is disabled in this mode';
    const f = this.floor();
    const fu = f.furniture.find(o => o.id === piece.id);
    if (!fu) return 'piece not found';
    if (!isStairsKind(fu.kind)) return 'not a stairs or ramp piece';
    if (fu.locked) return 'piece is locked';
    const reach = fu.h / 2 + Planner.AUTOFIT_PROBE_MM;
    const gAt = (ly: number) => {
      const d = furnitureLocalToWorld(fu.rotation, 0, ly);
      return resolveItemGroundMm(f, this.store.floors, this.store.scene3d?.groundLevelMm,
                                 fu.x + d.x, fu.y + d.y);
    };
    const footG = gAt(-reach), headG = gAt(reach);
    const diff = headG - footG;
    if (!isFinite(diff)) return 'could not read the ground at both ends';
    if (Math.abs(diff) < STAIRS_MIN_RISE_MM) {
      return `ends are level (${Math.round(footG)} mm at both ends)`;
    }
    const base = diff > 0 ? footG : headG;
    fu.elevation = base !== 0 ? Math.round(base) : undefined;
    const rise = Math.round(Math.abs(diff));
    const defHt = furnitureDef(fu).ht;
    fu.ht = rise === defHt ? undefined : rise;
    if (diff < 0) fu.rotation = (((fu.rotation ?? 0) + 180) % 360 + 360) % 360;
    this.save(); this.emitConfig();
    return null;
  }

  // Strip a stairLinkId off EVERY piece across ALL floors carrying it.
  private _unlinkStairPartners(linkId?: string): void {
    if (!linkId) return;
    for (const fl of this.store.floors)
      for (const fu of fl.furniture)
        if (fu.stairLinkId === linkId) fu.stairLinkId = undefined;
  }

  // Find the partner piece of a linked stairs piece (same stairLinkId, different
  // piece), plus its floor. null = unlinked OR a broken link (partner deleted).
  stairLinkPartner(piece: { id: string; stairLinkId?: string }): { floor: Floor; piece: import('./types.js').Furniture } | null {
    if (!piece.stairLinkId) return null;
    for (const fl of this.store.floors)
      for (const fu of fl.furniture)
        if (fu.id !== piece.id && fu.stairLinkId === piece.stairLinkId) return { floor: fl, piece: fu };
    return null;
  }

  // Resolve the runtime BLE people list for rendering. Reads the latest solves,
  // maps each to a Store.people identity (else "unknown", gated by
  // bleShowUnknown), and returns the LERPED position so 2D and 3D agree. Retires
  // devices unheard-from past BLE_RETIRE_MS (drops their lerp slot too). Cheap
  // (a handful of devices) — safe to call each frame.
  get blePeople(): BlePerson[] {
    if (this.store.bermudaEnabled === false) return [];   // integration disabled: hide all BLE targets/dots/fusion
    const now = Date.now();
    const showUnknown = this.store.bleShowUnknown !== false;
    const out: BlePerson[] = [];
    for (const deviceKey of Object.keys(this.bleSolves)) {
      const sol = this.bleSolves[deviceKey];
      const age = now - sol.updatedAt;
      if (age > Planner.BLE_RETIRE_MS) {
        delete this.bleSolves[deviceKey];
        delete this.bleSamples[deviceKey];
        delete this.lerpBy[`ble_${deviceKey}`];
        continue;
      }
      const info = this.bleDeviceInfo[deviceKey];
      const devId = info?.deviceId ?? null;
      const person = devId ? this.store.people?.find(p => p.bermudaDeviceId === devId) : undefined;
      if (!person && !showUnknown) continue;
      const slot = this.lerpBy[`ble_${deviceKey}`]?.[0];
      const x = slot ? slot.cx : sol.x;
      const y = slot ? slot.cy : sol.y;
      out.push({
        key: `ble_${deviceKey}`,
        personId: person?.id,
        name: person?.name ?? info?.name ?? 'Unknown',
        color: person?.color ?? '#9e9e9e',
        avatarKind: person?.avatarKind,
        isPet: person?.isPet,
        x, y,
        floorId: sol.floorId,
        confidenceMm: sol.confidenceMm,
        updatedAt: sol.updatedAt,
        stale: age > Planner.BLE_STALE_MS,
      });
    }
    return out;
  }

  // BLE people whose identity has NOT been fused onto a radar target. Renderers
  // draw ghost rigs only for these — a fused person's ghost hides (the radar
  // target now carries their avatar/label), so a physical person never renders
  // twice. Reads the last _fuseIdentities result (fusedPersonIds).
  get bleUnfused(): BlePerson[] {
    return this.blePeople.filter(bp => !this.fusedPersonIds.has(bp.key));
  }

  // ── Identity fusion (Feature B, phase B3) ─────────────────────────────────
  // Match each live BLE person to at most one live mmWave radar target on the
  // SAME floor, with hysteresis both ways (see src/fusion.ts). Candidates use the
  // LERPED radar positions — the same source the renderer/2D draw — so the gate
  // is judged against what the user sees. Runs on each BLE solve and a ~2 s timer;
  // both are no-ops when no BLE people exist. Deterministic core; this method only
  // gathers candidates, times the tick, and decorates the output.
  private _fuseIdentities(): void {
    const people = this.blePeople;
    const now = Date.now();
    const dtMs = this._lastFuseAt ? Math.max(0, now - this._lastFuseAt) : 0;
    this._lastFuseAt = now;

    if (people.length === 0) {
      // Nothing to match — clear any residual fusion output/state cheaply.
      if (this.fusedPersonIds.size || Object.keys(this.fusions).length) {
        this._fusionState = newFusionState();
        this.fusions = {}; this.fusedPersonIds = new Set(); this._fusionSince = {};
        this.emitConfig();
      }
      return;
    }

    // Live radar targets (lerped world positions) grouped by floor, mirroring
    // three-view / canvas-render: per bound sensor, up to 3 active lerp slots.
    interface RTarget { key: string; x: number; y: number; floorId: string }
    const radar: RTarget[] = [];
    for (const fl of this.store.floors) {
      if (fl.disabled) continue;   // don't fuse identities onto a disabled test floor's radar targets
      for (const s of fl.sensors) {
        if (!s.deviceSlug || !this.discBy[s.id]) continue;
        const lerp = this.lerpBy[s.id];
        if (!lerp) continue;
        for (let i = 0; i < 3; i++) {
          const sl = lerp[i];
          if (!sl || !sl.active) continue;
          const wp = localToWorld(s, sl.cx, sl.cy);
          radar.push({ key: `${s.id}_${i}`, x: wp.x, y: wp.y, floorId: fl.id });
        }
      }
    }
    // Frigate ground-truth camera targets join the SAME candidate pool as radar
    // (Phase 5) — a person walking from the yard (camera-only) through the door
    // (BLE) carries one identity. Cars never fuse (not a person). Already floor-
    // scoped + lerped by camPeople.
    for (const ct of this.camPeople) {
      if (ct.label === 'car') continue;
      radar.push({ key: ct.key, x: ct.x, y: ct.y, floorId: ct.floorId });
    }

    // Candidate proximities: every (person, target) pair on a shared floor. N is
    // tiny (a few people × ≤3 targets/sensor). All pairs are supplied — even
    // beyond the gate — so the release logic can measure a fused pair separating.
    const cands: FusionCand[] = [];
    const presentPersons = new Set<string>();
    const stalePersons = new Set<string>();
    const presentTargets = new Set<string>();
    for (const rt of radar) presentTargets.add(rt.key);
    for (const bp of people) {
      presentPersons.add(bp.key);
      if (bp.stale) stalePersons.add(bp.key);
      const gate = Math.max(DEFAULT_FUSION_CFG.baseGateMm, bp.confidenceMm);
      for (const rt of radar) {
        if (rt.floorId !== bp.floorId) continue;
        cands.push({
          personId: bp.key, targetKey: rt.key,
          distMm: Math.hypot(rt.x - bp.x, rt.y - bp.y), gateMm: gate,
        });
      }
    }

    stepFusion(this._fusionState, { cands, presentPersons, stalePersons, presentTargets }, dtMs);

    // Decorate the committed pairs into the render-ready `fusions` map. `since`
    // is stamped once per targetKey and cleared when the pair releases.
    const byKey: Record<string, BlePerson> = {};
    for (const bp of people) byKey[bp.key] = bp;
    const nextFusions: Record<string, Fusion> = {};
    const nextFused = new Set<string>();
    const nextSince: Record<string, number> = {};
    for (const targetKey of Object.keys(this._fusionState.fused)) {
      const pid = this._fusionState.fused[targetKey].personId;
      const bp = byKey[pid];
      if (!bp) continue;   // person vanished between step + decorate (guard)
      const since = this._fusionSince[targetKey] ?? now;
      nextSince[targetKey] = since;
      nextFusions[targetKey] = {
        personId: bp.personId, name: bp.name, color: bp.color,
        avatarKind: bp.avatarKind, isPet: bp.isPet, since,
      };
      nextFused.add(bp.key);
    }
    this._fusionSince = nextSince;

    // Repaint only when the fusion set actually changed (targetKey↔person pairs),
    // so the ~2 s timer doesn't churn the sidebar/config every tick.
    const changed = this._fusionSetChanged(nextFusions);
    this.fusions = nextFusions;
    this.fusedPersonIds = nextFused;
    if (changed) this.emitConfig();
  }

  private _fusionSetChanged(next: Record<string, Fusion>): boolean {
    const a = Object.keys(this.fusions), b = Object.keys(next);
    if (a.length !== b.length) return true;
    for (const k of b) if (!this.fusions[k] || this.fusions[k].personId !== next[k].personId) return true;
    return false;
  }

  // Consent-gated enable: flip disabled_by to null on every disabled per-scanner
  // smoothed range entity of a tracked device. HA reloads those entities (may
  // take ~30 s / an integration reload before they report).
  async enableBermudaDevice(dev: BermudaDevice): Promise<void> {
    if (!this.hass) return;
    const targets = dev.scanners.filter(s => s.rangeEntityId && s.disabled);
    for (const s of targets) {
      try {
        await this.hass.updateEntityRegistry(s.rangeEntityId!, { disabled_by: null });
        s.disabled = false;
      } catch (err) {
        console.warn('Bermuda enable failed for', s.rangeEntityId, err);
      }
    }
    dev.disabledCount = dev.scanners.filter(s => s.rangeEntityId && s.disabled).length;
    this.emitConfig();
  }

  // ── Weather ───────────────────────────────────────────────────────────────
  // Mutate the weather config (creating a sensible default the first time),
  // persist, re-apply the source, and repaint. The sidebar edits go through
  // here so switching sources restarts / stops the Open-Meteo poll cleanly.
  setWeather(mut: (w: WeatherConfig) => void): void {
    if (!this.store.weather) {
      this.store.weather = { source: 'openmeteo', chip: true, effects3d: true, affectLighting: true };
    }
    mut(this.store.weather);
    this.save();
    this._reconfigureWeather();
    this.emitConfig();
  }

  // Mutate the on-screen compass config (creating it on first use), persist and
  // repaint — the setWeather pattern. No collectors to restart: the compass is
  // pure display (widget + north marker) reading resolveNorth each frame.
  setCompass(mut: (c: CompassConfig) => void): void {
    if (!this.store.compass) this.store.compass = {};
    mut(this.store.compass);
    this.save();
    this.emitConfig();
  }

  // Force a fresh geocode of the configured zip (clears the cached lat/lon) and
  // re-poll. Sidebar "Search" button.
  async refreshWeatherLocation(): Promise<void> {
    const w = this.store.weather;
    if (!w) return;
    w.lat = undefined; w.lon = undefined; w.placeLabel = undefined;
    this.save();
    this.emitConfig();
    await this._pollOpenMeteo();
  }

  // (Re)start the wall-calendar poll: an immediate fetch + a ~10 min timer.
  // Idempotent — clears any existing timer first. No-op'd naturally when the
  // floor has no calendar panels (the fetch loops over an empty set).
  private _startCalendarPoll(): void {
    if (this._disposed) return;   // torn down — never restart timers / polls
    if (this._calendarTimer) { clearInterval(this._calendarTimer); this._calendarTimer = null; }
    void this._refreshCalendars();
    this._calendarTimer = setInterval(() => void this._refreshCalendars(), Planner.CALENDAR_POLL_MS);
  }

  // Poll calendar.get_events for every bound calendar across ALL floors' panels
  // (a panel on another floor still wants fresh data when you switch to it),
  // caching the merged event list per panel id in this.calendarEvents. Repaints
  // (emitConfig) only when a panel's list actually changed. All failures are
  // swallowed (getCalendarEvents returns []); never throws into the tick path.
  private async _refreshCalendars(): Promise<void> {
    if (!this.hass) return;
    const panels = this.store.floors.flatMap(f => f.calendarPanels ?? []);
    if (!panels.length) { this.calendarEvents = {}; return; }
    const now = new Date();
    const startISO = now.toISOString();
    const endISO = new Date(now.getTime() + Planner.CALENDAR_WINDOW_H * 3600 * 1000).toISOString();
    let changed = false;
    try {
      for (const cp of panels) {
        const ids = (cp.calendarIds ?? []).filter(Boolean);
        if (!ids.length) {
          if (this.calendarEvents[cp.id]?.length) { delete this.calendarEvents[cp.id]; changed = true; }
          continue;
        }
        const events = await this.hass.getCalendarEvents(ids, startISO, endISO);
        const prev = this.calendarEvents[cp.id];
        if (JSON.stringify(prev) !== JSON.stringify(events)) {
          this.calendarEvents[cp.id] = events; changed = true;
        }
      }
    } catch { /* never throw into the tick/RAF path */ }
    if (changed) this.emitConfig();
  }

  // Defensive headline list for a TV's bound news entity (surfaces.parseHeadlines
  // over the live entity state). [] when unbound / no usable payload.
  headlinesFor(newsEntity: string | null | undefined): string[] {
    if (!newsEntity || !this.hass) return [];
    return parseHeadlines(this.hass.states[newsEntity] ?? null);
  }

  // (Re)apply the current weather source: (re)start or stop the Open-Meteo
  // timer, or recompute a local source from current states. Idempotent.
  private _reconfigureWeather(): void {
    if (this._disposed) return;   // torn down — never restart timers / polls
    if (this._weatherTimer) { clearInterval(this._weatherTimer); this._weatherTimer = null; }
    if (this._weatherFcTimer) { clearInterval(this._weatherFcTimer); this._weatherFcTimer = null; }
    // Forecast state is source-specific — drop it so a source switch can't leak
    // the previous entity's forecast onto a new one.
    this._fcCond = undefined; this._fcRainSoon = undefined;
    this.forecastDaily = null; this.forecastHourly = null;
    // A different source's condition is not a weather CHANGE — re-seed the
    // moment detector silently (else a source switch fired a spurious
    // rain_start / severe_weather bubble).
    this._prevWeatherCondition = undefined;
    const w = this.store.weather;
    if (!w) { this.weatherNow = null; this.weatherAlerts = []; return; }
    if (w.source === 'openmeteo') {
      void this._pollOpenMeteo();
      this._weatherTimer = setInterval(() => void this._pollOpenMeteo(), Planner.WEATHER_POLL_MS);
    } else {
      // 'demo' lands here too — _recomputeLocalWeather owns the synthesis (one
      // home) so a later full-state refresh re-derives the identical value.
      // No network, no timer, no connection requirement: demo works offline.
      this._recomputeLocalWeather(this.hass?.states ?? {});
    }
    // Entity source: pull the forecast via the modern service call (30 min poll).
    if (w.source === 'entity' && w.entityId) {
      void this._refreshEntityForecasts();
      this._weatherFcTimer = setInterval(
        () => void this._refreshEntityForecasts(), Planner.WEATHER_FC_MS);
    }
    // Alerts (independent of the source) — recompute so a settings-tab entity
    // change (which routes through setWeather → here) repaints immediately.
    this._recomputeWeatherAlerts(this.hass?.states ?? {});
  }

  // Fetch the bound weather entity's daily + hourly forecast (HA 2024.4+ service
  // path) and fold the derived bits over weatherNow. All failures are swallowed
  // (getWeatherForecasts returns null); never throws into the tick path.
  private async _refreshEntityForecasts(): Promise<void> {
    const w = this.store.weather;
    if (!w || w.source !== 'entity' || !w.entityId || !this.hass) return;
    const eid = w.entityId;
    // Forecast record temps come in the ENTITY's own temperature_unit; normalize
    // to °C so the chip's tempText (°C in, imperial-aware out) stays correct like
    // Open-Meteo (which is fetched in °C). Mutates in place — safe, nothing reads
    // forecast temperature raw.
    const tUnit = String((this.hass.states[eid]?.attributes as Record<string, unknown>)?.temperature_unit ?? '');
    const normTemps = (recs: ForecastRecord[] | null): void => {
      if (!recs || !tUnit) return;
      for (const r of recs) {
        if (typeof r.temperature === 'number') r.temperature = toCelsius(r.temperature, tUnit);
        if (typeof r.templow === 'number') r.templow = toCelsius(r.templow, tUnit);
      }
    };
    try {
      let arraysChanged = false;
      const daily = await this.hass.getWeatherForecasts(eid, 'daily');
      if (daily) {
        normTemps(daily);
        this.forecastDaily = daily; arraysChanged = true;
        if (daily.length && typeof daily[0].condition === 'string') {
          this._fcCond = daily[0].condition as HaCondition;
        }
      }
      const hourly = await this.hass.getWeatherForecasts(eid, 'hourly');
      // null → entity exposes no hourly forecast; leave rainSoon undefined.
      if (hourly) {
        normTemps(hourly);
        this.forecastHourly = hourly; arraysChanged = true;
        this._fcRainSoon = forecastRainSoon(hourly, Date.now());
      }
      // Repaint when the derived bits change OR the raw arrays refreshed (so the
      // chip's forecast strip updates on every 30-min poll, not only on a
      // condition flip).
      if (this._applyForecastToNow() || arraysChanged) this.emitConfig();
    } catch { /* never throw into the tick/RAF path */ }
  }

  // Overlay the service-fetched forecast (condition + rainSoon) onto the current
  // weatherNow (entity source only — the local recompute rebuilds weatherNow
  // from scratch, so this re-applies each time). The service condition wins over
  // the legacy `forecast` attribute; when unfetched, the attribute value stands.
  // Returns true when it changed something (so the caller can repaint).
  private _applyForecastToNow(): boolean {
    const w = this.store.weather;
    if (!w || w.source !== 'entity' || !this.weatherNow) return false;
    let changed = false;
    if (this._fcCond !== undefined && this.weatherNow.forecastCondition !== this._fcCond) {
      this.weatherNow.forecastCondition = this._fcCond; changed = true;
    }
    if (this._fcRainSoon !== undefined && this.weatherNow.rainSoon !== this._fcRainSoon) {
      this.weatherNow.rainSoon = this._fcRainSoon; changed = true;
    }
    return changed;
  }

  // ── MQTT bridge (Phase 5) ──────────────────────────────────────────────────
  // Live status the Settings ▸ Integrations pill reads. 'idle' when off/absent.
  get mqttStatus(): BridgeStatus { return this._mqttStatus; }

  // Edit the bridge config, persist, and (re)start the transport. Mirrors
  // setWeather. Secrets are NOT touched here — they live in localStorage.
  setMqttBridge(mut: (m: MqttBridgeConfig) => void): void {
    if (!this.store.mqttBridge) this.store.mqttBridge = { mode: 'off' };
    mut(this.store.mqttBridge);
    this.save();
    void this._reconfigureMqtt();
    this.emitConfig();
  }

  // Restart the bridge without a config change (Settings "Test connection").
  restartMqtt(): void { void this._reconfigureMqtt(); }

  // Register a topic-filter subscription. Consumers (Batches B/C) call this; it
  // QUEUES until the bridge is up and is replayed on every restart. Cheap no-op
  // storage when the bridge is off — the consumer never has to know the mode.
  mqttSubscribe(filter: string, cb: (m: { topic: string; payloadString: string }) => void): void {
    this._mqttSubs.push({ filter, cb });
    if (this._mqttBridge) this._mqttBridge.subscribe(filter, cb);
  }

  private _mqttGen = 0;
  // The consumer subscription entries Diorama itself registered (Frigate events,
  // Valetudo map/status), tracked so a topic/namespace change can retire them.
  private _frigateSubEntry: { filter: string; cb: (m: { topic: string; payloadString: string }) => void } | null = null;
  private _vacSubEntries: Array<{ filter: string; cb: (m: { topic: string; payloadString: string }) => void }> = [];

  private _frigateTopic(): string {
    return (this.store.mqttBridge?.frigateTopic || 'frigate') + '/events';
  }
  private _valetudoNs(): string {
    return (this.store.mqttBridge?.valetudoNs || 'valetudo').replace(/\/+$/, '');
  }

  // Drop Frigate / Valetudo subscription entries whose topic no longer matches
  // the config (the bridge only ever REPLAYS _mqttSubs, so removing them from
  // the list is enough once the bridge restarts — which every config change
  // does via setMqttBridge → _reconfigureMqtt).
  private _pruneStaleConsumerSubs(): void {
    const drop = new Set<unknown>();
    if (this._frigateSubEntry && this._frigateSubEntry.filter !== this._frigateTopic()) {
      drop.add(this._frigateSubEntry);
      this._frigateSubEntry = null;
      this._frigateSubscribed = false;
    }
    if (this._vacSubNs !== null && this._vacSubNs !== this._valetudoNs()) {
      for (const e of this._vacSubEntries) drop.add(e);
      this._vacSubEntries = [];
      this._vacSubNs = null;
    }
    if (drop.size) this._mqttSubs = this._mqttSubs.filter(s => !drop.has(s));
  }

  // Publish a payload on a topic through the active bridge. Fire-and-forget +
  // no-op when the bridge is down (write side of tap-to-clean etc.).
  mqttPublish(topic: string, payload: string, retain = false): void {
    if (this._mqttBridge) this._mqttBridge.publish(topic, payload, retain);
  }

  // (Re)start or stop the bridge to match the current config + connection.
  // Inert when mode off/absent or offline. Dynamic-imports mqtt-bridge.js so the
  // transport stays out of the startup chunk. Idempotent (stop then start).
  private async _reconfigureMqtt(): Promise<void> {
    if (this._disposed) return;
    // Generation token: two overlapping calls both passed the stop step while
    // awaiting the dynamic import and each started a bridge (two live WS / MQTT
    // sessions, double-delivered messages). Only the LATEST call may start one.
    const gen = ++this._mqttGen;
    if (this._mqttBridge) { try { this._mqttBridge.stop(); } catch { /* ignore */ } this._mqttBridge = null; }
    this._mqttStatus = 'idle';
    const cfg = this.store.mqttBridge;
    const mode = cfg?.mode ?? 'off';
    if (mode === 'off' || this.isOffline || !this.hass) { this.emitConfig(); return; }
    try {
      const { startBridge } = await import('./mqtt-bridge.js');
      if (gen !== this._mqttGen || this._disposed) return;   // superseded while importing
      // The config may have changed (or the bridge been torn down) during the
      // async import — re-check before wiring anything up.
      if ((this.store.mqttBridge?.mode ?? 'off') !== mode || this.isOffline || !this.hass) {
        this.emitConfig(); return;
      }
      if (this._mqttBridge) { try { (this._mqttBridge as BridgeHandle).stop(); } catch { /* ignore */ } this._mqttBridge = null; }
      const bridge = startBridge(
        { mode, brokerHost: cfg!.brokerHost, brokerPort: cfg!.brokerPort, useTls: cfg!.useTls },
        this.hass,
        { onStatus: (s) => { if (gen === this._mqttGen) { this._mqttStatus = s; this.emitConfig(); } } },
      );
      this._mqttBridge = bridge;
      // A changed frigateTopic / valetudoNs leaves the OLD consumer filters in
      // the replay list — drop them before replaying (ensure* below re-adds the
      // current ones).
      this._pruneStaleConsumerSubs();
      // Replay every registered subscription onto the fresh bridge.
      for (const s of this._mqttSubs) bridge.subscribe(s.filter, s.cb);
      this.ensureFrigateSub();
      this.ensureVacuumSubs();
    } catch (err) {
      console.warn('mqtt bridge failed to start:', err);
      this._mqttStatus = 'error';
      this.emitConfig();
    }
  }

  // ══ mmWave presence history (design §E/§F) ═══════════════════════════════
  // A recorder + an overlay reader. See the runtime-state block above for the
  // privacy contract; the storage/aggregation rules live in mmwave-history.ts.

  /** Recording is OPT-IN: absent config / absent flag = OFF (design §F). */
  presenceHistoryEnabled(): boolean {
    return this.store.presenceHistory?.enabled === true;
  }

  /**
   * Retention window in days, clamped ONCE here so the sweep, the settings UI
   * and the range query can never disagree (the neighborhoodRadiusM idiom).
   */
  presenceRetentionDays(): number {
    const v = this.store.presenceHistory?.retentionDays;
    if (typeof v !== 'number' || !isFinite(v)) return PRESENCE_RETENTION_DAYS_DEFAULT;
    return Math.max(1, Math.min(365, Math.round(v)));
  }

  /**
   * True while the recorder is armed — what the persistent on-screen indicator
   * reads. Deliberately keyed on the SETTING, not on "a target is currently
   * visible": the point of the indicator (design §F) is that anyone glancing at
   * a shared wall tablet can tell the log is being built, and an indicator that
   * blinks out between detections would not answer that question.
   */
  get presenceRecording(): boolean { return this.presenceHistoryEnabled(); }

  /**
   * Mutate the recording settings (creating the config on first use), persist,
   * and restart the recorder. Mirrors setWeather / setNeighborhood.
   */
  setPresenceHistory(mut: (c: PresenceHistoryConfig) => void): void {
    if (!this.store.presenceHistory) this.store.presenceHistory = {};
    mut(this.store.presenceHistory);
    this.save();
    this._reconfigurePresenceHistory();
    this.emitConfig();
  }

  /**
   * Which window the overlay sums. Runtime-only (a view control, never plan
   * data) so it never touches save() / undo — but it IS a "scrub-range change",
   * which is one of the two things allowed to bump the dirty key.
   */
  setPresenceRange(range: PresenceRangeKey): void {
    if (this.presenceRange === range) return;
    this.presenceRange = range;
    this.presenceHeat = null;
    this._presHeatKey = '';
    this.presenceHistoryRev++;
    void this.refreshPresenceHeat();
    this.emitConfig();
  }

  /** [fromMs, toMs] for the active preset. `today` is LOCAL midnight → now. */
  presenceRangeMs(nowMs: number): { from: number; to: number } {
    const now = isFinite(nowMs) ? nowMs : 0;
    switch (this.presenceRange) {
      case 'hour': return { from: now - HOUR_MS, to: now };
      case '7d':   return { from: now - 7 * 24 * HOUR_MS, to: now };
      case '30d':  return { from: now - 30 * 24 * HOUR_MS, to: now };
      case 'today':
      default: {
        // Local midnight. NB buckets are UTC hours (DST-proof by construction),
        // so the bucket CONTAINING local midnight is read whole — "today" can
        // include up to 59 minutes of last night. Sub-hour precision would need
        // sub-hour records; hiding it would be worse than saying so.
        const d = new Date(now);
        d.setHours(0, 0, 0, 0);
        return { from: d.getTime(), to: now };
      }
    }
  }

  /**
   * THE ERASE CONTROL (design §F): one call, immediate, complete. Also drops the
   * un-flushed in-memory accumulator, so "delete everything" cannot be quietly
   * undone by the next flush writing the last minute back out.
   */
  async clearPresenceHistoryData(): Promise<boolean> {
    this._presAccum.clear();
    this._presLastSampleAt = 0;
    // Erase wins over any pending plan-move remap of that same history — and over
    // one (or a flush) already RUNNING: bumping the epoch stops it before its next
    // write, and waiting for it means a write in flight lands before the clear.
    this._presEpoch++;
    this._presXf.clear(); this._presHeld = [];
    if (this._presRemapTimer) { clearTimeout(this._presRemapTimer); this._presRemapTimer = null; }
    await Promise.allSettled([this._presRemapRun, this._presFlushRun]);
    const ok = await clearPresenceHistory();
    this.presenceHeat = null;
    this._presHeatKey = '';
    this.presenceHistoryRev++;
    this.emitConfig();
    return ok;
  }

  // ── Presence history vs plan moves ────────────────────────────────────────
  // Stored records are in ABSOLUTE floor mm (cell = floor(x/200), floor(y/200)).
  // translateFloorContent / rotateFloorContent move the sensors, so without a
  // remap the heat-map would drift off the rooms it was recorded in. Each move
  // QUEUES a point transform for that floor (a floor-edge drag translates on
  // every mousemove, so the IndexedDB rewrite is debounced) and HOLDS the
  // floor's un-flushed samples (they are in the pre-move frame; samples taken
  // after the move are already in the new frame). The remap then rewrites every
  // stored record of that floor through the composed transforms onto the floor's
  // CURRENT grid (a rotation lands each cell centre in its nearest cell), merges
  // the held samples back through the transforms that post-date them, and only
  // then lets flushes resume. Cells mapped off the rect are dropped (the
  // recorder drops out-of-rect samples for the same reason).
  private _presXf = new Map<string, Array<(x: number, y: number) => { x: number; y: number }>>();
  private _presHeld: Array<{
    entry: { floorId: string; bucket: number; cols: number; rows: number; map: PresenceCellMap };
    from: number;
  }> = [];
  private _presRemapTimer: ReturnType<typeof setTimeout> | null = null;
  private _presRemapBusy = false;
  private _presEpoch = 0;                              // bumped by an erase
  private _presRemapRun: Promise<unknown> = Promise.resolve();
  private _presFlushRun: Promise<unknown> = Promise.resolve();
  private static readonly PRESENCE_REMAP_DEBOUNCE_MS = 1500;

  private _queuePresenceRemap(floorId: string, fn: (x: number, y: number) => { x: number; y: number }): void {
    if (!this.presenceHistoryEnabled()) return;
    const q = this._presXf.get(floorId) ?? [];
    for (const [k, e] of this._presAccum) {
      if (e.floorId !== floorId) continue;
      if (e.map.size) this._presHeld.push({ entry: e, from: q.length });
      this._presAccum.delete(k);
    }
    q.push(fn);
    this._presXf.set(floorId, q);
    if (this._presRemapTimer) clearTimeout(this._presRemapTimer);
    this._presRemapTimer = setTimeout(() => {
      this._presRemapTimer = null;
      void this._runPresenceRemap();
    }, Planner.PRESENCE_REMAP_DEBOUNCE_MS);
  }

  /** Apply every queued plan-move transform to the stored presence history. */
  async _runPresenceRemap(): Promise<void> {
    if (this._presRemapBusy) {
      if (!this._presRemapTimer) {
        this._presRemapTimer = setTimeout(() => { this._presRemapTimer = null; void this._runPresenceRemap(); }, 250);
      }
      return;
    }
    if (!this._presXf.size) return;
    const run = this._remapPresence();
    this._presRemapRun = run;
    await run;
  }

  private async _remapPresence(): Promise<void> {
    this._presRemapBusy = true;
    const epoch = this._presEpoch;
    const xf = this._presXf; this._presXf = new Map();
    const held = this._presHeld; this._presHeld = [];
    try {
      const keys = await listPresenceKeys();
      for (const [floorId, q] of xf) {
        const fl = this.store.floors.find(x => x.id === floorId);
        if (!fl) continue;
        const cols = presenceGridCols(fl.w), rows = presenceGridRows(fl.d);
        const remap = (map: PresenceCellMap, fromCols: number, fromRows: number, from: number): PresenceCellMap => {
          const out: PresenceCellMap = new Map();
          for (const [i, s] of map) {
            const c = presenceCellCenter(i, fromCols, fromRows);
            if (!c) continue;
            let p = c;
            for (let k = from; k < q.length; k++) p = q[k](p.x, p.y);
            const idx = presenceCellIndex(p.x, p.y, fl.w, fl.d);
            if (idx >= 0) accumulateDwell(out, idx, s);
          }
          return out;
        };
        const fkeys = keys.filter(k => parseHistoryKey(k)?.floorId === floorId);
        const recs = await getPresenceRecords(fkeys);
        for (const r of recs) {
          if (this._presEpoch !== epoch) return;
          const m = remap(decodePresenceCells(r), r.cols, r.rows, 0);
          await putPresenceRecord(makePresenceRecord(floorId, r.bucket, m, cols, rows, r.updatedAt));
        }
        for (const h of held) {
          if (h.entry.floorId !== floorId) continue;
          if (this._presEpoch !== epoch) return;
          if (!this.presenceHistoryEnabled()) continue;   // switched off: samples drop
          const m = remap(h.entry.map, h.entry.cols, h.entry.rows, h.from);
          if (m.size) await mergePresenceRecord(makePresenceRecord(floorId, h.entry.bucket, m, cols, rows, Date.now()));
        }
      }
    } catch {
      /* IDB unavailable — the history simply stays in the old frame */
    } finally {
      this._presRemapBusy = false;
    }
    this.presenceHistoryRev++;
    this._presHeatKey = '';
    if (!this._disposed) void this.refreshPresenceHeat();
  }

  /**
   * ONE ~1 Hz sample of every active radar target on the current floor.
   *
   * Reads the RAW spring goal (`LerpSlot.tx/ty`) through localToWorld — never
   * the eased `cx/cy`. Recording the renderer's own smoothing as if it were an
   * observation is a lie, and it is also the thing `showRealPositions` exists to
   * expose, so the two must agree about which number is the truth.
   *
   * Dwell is credited as (time since the previous sample), NOT one unit per
   * sample: that is what makes storage a function of cells touched rather than
   * of sample rate, and what makes "standing still" read hotter than "walking
   * through". `nowMs` is caller-supplied (the no-clock-inside rule that makes
   * the whole data layer testable).
   */
  presenceSampleTick(nowMs: number): void {
    if (!this.presenceHistoryEnabled()) { this._presLastSampleAt = 0; return; }
    // MULTI-TAB / BACKGROUND GUARD. A hidden tab's RAF is throttled or stopped,
    // so `tx/ty` would be stale and the elapsed time would credit dwell to a
    // position nobody is at any more. Skipping also means a background tab
    // contributes nothing at all, which halves (but does NOT eliminate — see
    // the note on the flush path) the double-count risk of two open tabs.
    if (typeof document !== 'undefined' && document.hidden) { this._presLastSampleAt = 0; return; }
    const prev = this._presLastSampleAt;
    this._presLastSampleAt = nowMs;
    if (!prev || !(nowMs > prev)) return;         // first tick only establishes the baseline
    // Clamp the credited interval so a resumed tab / GC stall cannot dump a
    // huge block of dwell onto one cell (the stepLerp dt-clamp discipline).
    const dtS = Math.min((nowMs - prev) / 1000, (PRESENCE_SAMPLE_MS * 2) / 1000);
    if (!(dtS > 0)) return;
    const f = this.floor();
    const cols = presenceGridCols(f.w), rows = presenceGridRows(f.d);
    const bucket = hourBucket(nowMs);
    const key = historyKey(f.id, bucket);
    let slot = this._presAccum.get(key);
    if (!slot) { slot = { floorId: f.id, bucket, cols, rows, map: new Map() }; this._presAccum.set(key, slot); }
    // A floor resize mid-hour re-stamps the grid; mergePresenceRecords remaps a
    // stored record onto the DELTA's grid, so the newest grid winning is right.
    slot.cols = cols; slot.rows = rows;
    for (const s of f.sensors) {
      if (s.recordHistory === false) continue;    // per-sensor contribution opt-out
      const slots = this.lerpBy[s.id];
      if (!slots) continue;
      for (const sl of slots) {
        if (!sl.active) continue;
        const w = localToWorld(s, sl.tx, sl.ty);  // RAW goal — never cx/cy
        accumulateSample(slot.map, w.x, w.y, f.w, f.d, dtS);
        this.presenceSamples++;
      }
    }
  }

  /**
   * Total dwell seconds accumulated but NOT yet flushed. Surfaced in the
   * settings status line so "is it actually recording?" is answerable, and used
   * by the tests to assert the sampling RATE without reaching into IndexedDB.
   */
  presencePendingSeconds(): number {
    let t = 0;
    for (const e of this._presAccum.values()) for (const v of e.map.values()) if (v > 0) t += v;
    return t;
  }

  /**
   * Flush the in-memory delta into IndexedDB, merged ADDITIVELY into each
   * (floorId, hourBucket) record. The accumulator is taken and cleared FIRST so
   * a sample landing mid-await is credited to the next flush rather than being
   * written twice or dropped.
   *
   * KNOWN, ACCEPTED: two SIMULTANEOUSLY VISIBLE tabs each run their own
   * recorder and both merge additively, so shared dwell is counted twice. The
   * merge is a read-modify-write inside one transaction, so nothing is lost or
   * corrupted — the number is just inflated. Since the overlay is normalized
   * against its own max, a uniform doubling is invisible; a tab opened for only
   * part of the window skews the relative heat. Fixing it properly wants a
   * cross-tab leader election (BroadcastChannel / Web Locks), which is deferred.
   */
  async flushPresenceHistory(nowMs: number): Promise<number> {
    // A plan-move remap is pending / running: new-frame deltas must not merge
    // into records that are still in the old frame. Keep the accumulator —
    // the next flush (the remap itself does not flush) writes it.
    if (this._presRemapBusy || this._presXf.size) return 0;
    const entries = [...this._presAccum.values()].filter(e => e.map.size > 0);
    this._presAccum.clear();
    if (entries.length === 0) return 0;
    const epoch = this._presEpoch;
    const run = (async () => {
      let n = 0;
      for (const e of entries) {
        if (this._presEpoch !== epoch) break;   // erased meanwhile
        const rec = makePresenceRecord(e.floorId, e.bucket, e.map, e.cols, e.rows, nowMs);
        if (await mergePresenceRecord(rec)) n++;
      }
      return n;
    })();
    this._presFlushRun = run;
    const written = await run;
    this.presenceFlushes++;
    // The dirty-key bump — a FLUSH, exactly one of the two permitted triggers.
    // No emitConfig(): see the runtime-state comment (routine work never bumps
    // configRev).
    this.presenceHistoryRev++;
    this._presHeatKey = '';
    await this.refreshPresenceHeat();
    return written;
  }

  /**
   * Re-read + re-sum the visible window for the current floor. Cheap by design:
   * hour bucketing lives in the KEY, so this is a handful of direct get()s in
   * one readonly transaction, and every record is remapped onto TODAY's grid.
   */
  async refreshPresenceHeat(nowMs: number = Date.now()): Promise<void> {
    if (this._presHeatBusy) return;
    this._presHeatBusy = true;
    try {
      const f = this.floor();
      const { from, to } = this.presenceRangeMs(nowMs);
      const keys = historyKeysForRange(f.id, from, to);
      const recs = await getPresenceRecords(keys);
      const cols = presenceGridCols(f.w), rows = presenceGridRows(f.d);
      const cells = sumPresenceRecords(recs, cols, rows);
      this.presenceHeat = { floorId: f.id, cols, rows, max: presenceMaxSeconds(cells), cells };
      this._presHeatKey = `${f.id}|${this.presenceRange}|${this.presenceHistoryRev}`;
      this.presenceHistoryRev++;   // data changed → rebuild the baked texture
    } catch {
      /* IDB unavailable — leave whatever was loaded; never throw into a tick */
    } finally {
      this._presHeatBusy = false;
    }
  }

  /**
   * LAZY read kick for the render paths (the haFloors() idiom): both renderers
   * call this while the layer is visible, so flipping the layer on — or
   * switching floors — loads the overlay without the layer toggle needing to
   * know about presence history. Cheap + synchronous: one string compare.
   */
  ensurePresenceHeat(): void {
    if (this._presHeatBusy) return;
    const want = `${this.store.currentFloorId}|${this.presenceRange}|${this.presenceHistoryRev}`;
    if (this._presHeatKey === want) return;
    if (this.presenceHeat && this.presenceHeat.floorId === this.store.currentFloorId
        && this._presHeatKey.startsWith(`${this.store.currentFloorId}|${this.presenceRange}|`)) return;
    void this.refreshPresenceHeat();
  }

  /**
   * Start / stop the recorder to match the config. Idempotent (stop-then-start,
   * the _reconfigureMqtt idiom). Timers are the sampling clock deliberately —
   * NOT the 2D RAF, which fires ~60× per HA push and would multiply-count dwell
   * for a target that has not moved.
   */
  private _reconfigurePresenceHistory(): void {
    if (this._disposed) return;   // torn down — never restart timers / polls
    this._stopPresenceHistory();
    if (!this.presenceHistoryEnabled()) {
      // Un-flushed samples are DROPPED, not written: a user switching recording
      // off should not have the next minute of movement land in the store
      // anyway. Up to one sample interval of already-observed dwell is lost,
      // which is the privacy-preferring side of the trade.
      this._presAccum.clear();
      this._presLastSampleAt = 0;
      this._presXf.clear(); this._presHeld = [];
      if (this._presRemapTimer) { clearTimeout(this._presRemapTimer); this._presRemapTimer = null; }
      return;
    }
    this._presSampleTimer = setInterval(() => this.presenceSampleTick(Date.now()), PRESENCE_SAMPLE_MS);
    this._presFlushTimer = setInterval(() => { void this.flushPresenceHistory(Date.now()); }, PRESENCE_FLUSH_MS);
    // ACTIVE retention sweep (§F) — now, then every 6 h while recording.
    void sweepPresenceHistory(Date.now(), this.presenceRetentionDays());
    this._presSweepTimer = setInterval(
      () => { void sweepPresenceHistory(Date.now(), this.presenceRetentionDays()); },
      Planner.PRESENCE_SWEEP_MS,
    );
    if (typeof document !== 'undefined' && !this._presVisHandler) {
      // Flush on hide / unload so a closed tab does not discard its last minute.
      // `visibilitychange` + `pagehide` is the pair that actually fires on
      // mobile Safari (where `beforeunload` frequently does not).
      const h = () => { if (document.hidden) void this.flushPresenceHistory(Date.now()); };
      this._presVisHandler = h;
      document.addEventListener('visibilitychange', h);
      window.addEventListener('pagehide', h);
    }
  }

  private static readonly PRESENCE_SWEEP_MS = 6 * 60 * 60 * 1000;

  private _stopPresenceHistory(): void {
    if (this._presSampleTimer) { clearInterval(this._presSampleTimer); this._presSampleTimer = null; }
    if (this._presFlushTimer) { clearInterval(this._presFlushTimer); this._presFlushTimer = null; }
    if (this._presSweepTimer) { clearInterval(this._presSweepTimer); this._presSweepTimer = null; }
    if (this._presVisHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._presVisHandler);
      window.removeEventListener('pagehide', this._presVisHandler);
    }
    this._presVisHandler = null;
  }

  // ── Neighborhood overlay (OpenFreeMap — Wave 1) ─────────────────────────────
  // Mutate the neighborhood config (creating it on first use), persist and
  // re-resolve. Mirrors setWeather / setMqttBridge. `_reconfigureNeighborhood`
  // only fetches tiles NOT already in the warm decoded cache, so an align /
  // verticalScale / exclusion change re-extracts with ZERO new fetches.
  setNeighborhood(mut: (n: NeighborhoodConfig) => void): void {
    if (!this.store.neighborhood) this.store.neighborhood = { source: 'openfreemap' };
    mut(this.store.neighborhood);
    this.save();
    void this._reconfigureNeighborhood();
    this.emitConfig();
  }

  // The neighborhood fetch radius (m), clamped ONCE here so the fetch, the
  // radius-derived render caps and the settings UI can never disagree. 3 km is
  // the ceiling: at z14 that is a handful of tiles (cached 30 days), and the
  // renderer widens its camera frustum to match (see _applyFrustumForRange).
  neighborhoodRadiusM(): number {
    return Math.max(100, Math.min(3000, this.store.neighborhood?.radiusM ?? 350));
  }

  // Clear the persistent tile cache (future Settings "reset cache" button) and
  // re-fetch. Also drops the warm decoded cache so the next reconfigure refetches.
  async clearNeighborhoodCache(): Promise<void> {
    await clearNeighborhoodTiles();
    this._nbhdDecoded.clear();
    this._nbhdTemplate = null;
    await this._reconfigureNeighborhood();
  }

  // (Re)resolve the neighborhood overlay to match the current config + geo fit.
  // Inert (data null) when disabled / offline / no calibrated landmark. Network
  // is fully isolated in try/catch — a fetch failure never throws into the tick
  // path, it just leaves that tile's data absent (weather.ts fetchOpenMeteo idiom).
  private async _reconfigureNeighborhood(): Promise<void> {
    if (this._disposed) return;   // torn down — never restart timers / polls
    const runId = ++this._nbhdRunId;
    this._nbhdGeoKey = this._geoFitKey();
    const cfg = this.store.neighborhood;
    if (!cfg?.enabled || this.isOffline) { this.neighborhoodData = null; this.emitConfig(); return; }
    const fit = this.geoFit();
    if (!fit || fit.transform.quality === 'none') { this.neighborhoodData = null; this.emitConfig(); return; }

    const source = cfg.source ?? 'openfreemap';
    // A source (or custom-template) change invalidates every warm/template cache
    // so we never serve the wrong endpoint's tiles.
    const srcKey = source === 'custom' ? `custom:${cfg.tileUrlTemplate ?? ''}` : 'openfreemap';
    if (srcKey !== this._nbhdSourceKey) {
      this._nbhdDecoded.clear();
      this._nbhdTemplate = null;
      this._nbhdSourceKey = srcKey;
    }

    const t = fit.transform;
    const radiusM = this.neighborhoodRadiusM();
    const addrs = tilesForRadius(t.originLat, t.originLon, radiusM, DEFAULT_TILE_ZOOM);

    // Resolve the tile-URL template (openfreemap: fetch TileJSON once + cache;
    // custom: the user template after a scheme check). A bad-scheme custom URL or
    // a failed TileJSON leaves data null.
    let template: string | null;
    try { template = await this._resolveTileTemplate(source, cfg.tileUrlTemplate); }
    catch {
      if (runId === this._nbhdRunId) { this.neighborhoodData = null; this.emitConfig(); }
      return;
    }
    if (runId !== this._nbhdRunId) return;   // a newer reconfigure superseded us
    if (!template) { this.neighborhoodData = null; this.emitConfig(); return; }

    // Ensure every needed tile is decoded (warm cache → IDB → network), fetching
    // only misses. All I/O per-tile try/caught.
    for (const a of addrs) {
      const key = tileCacheKey(source, a.z, a.x, a.y);
      if (this._nbhdDecoded.has(key)) continue;
      let bytes: ArrayBuffer | null = null;
      try {
        const cached = await getTile(key, TILE_TTL_MS);
        if (cached) bytes = cached.bytes;
        else {
          const res = await fetch(tileUrl(template, a));
          if (res.ok) {
            bytes = await res.arrayBuffer();
            void putTile(key, { bytes, fetchedAt: Date.now() });
          }
        }
      } catch { bytes = null; }
      if (runId !== this._nbhdRunId) return;   // superseded mid-fetch
      if (bytes) {
        try {
          const decoded = decodeTile(new Uint8Array(bytes));
          this._nbhdDecoded.set(key, { addr: a, layers: decoded.layers });
        } catch { /* skip a bad tile — decoder never throws anyway */ }
      }
    }
    if (runId !== this._nbhdRunId) return;
    this._extractNeighborhood(source, addrs, t);
  }

  // ── Flights & ISS (roadmap P4) ──────────────────────────────────────────────
  // Mutate the flight config (creating it on first use), persist, re-apply the
  // source and repaint — the setWeather / setNeighborhood pattern, so switching
  // source or cadence restarts / stops the polls cleanly.
  setFlights(mut: (f: FlightsConfig) => void): void {
    // Creation default is the CURRENT default source (OpenSky) — an existing
    // store's explicit `source` is never touched here.
    if (!this.store.flights) this.store.flights = { source: FLIGHTS_DEFAULT_SOURCE };
    mut(this.store.flights);
    // The rest_command name is normalized HERE (pure helper in flights.ts) so a
    // pasted `rest_command.diorama_opensky` or stray spacing still resolves,
    // and a blank field clears back to the "not configured" sentinel.
    if (this.store.flights.proxyCommand !== undefined) {
      this.store.flights.proxyCommand =
        sanitizeFlightProxyCommand(this.store.flights.proxyCommand);
    }
    // Normalize the watch list HERE (not only in the settings UI) so every entry
    // point — settings edit, import, hand-edited config — stores the same
    // uppercase, trimmed, blank-free shape the matcher expects.
    const al = this.store.flights.alerts;
    if (al && al.watch) {
      const w = al.watch.map(s => String(s).trim().toUpperCase()).filter(s => s !== '');
      al.watch = w.length ? w : undefined;
    }
    // Same discipline for the label-plate field list: unknown keys, duplicates
    // and casing are normalized HERE (pure helper in flights.ts), so an import
    // or a hand-edited config lands in the shape the renderer expects. Empty →
    // undefined = "use the default plate".
    if (this.store.flights.labelFields !== undefined) {
      this.store.flights.labelFields = sanitizeLabelFields(this.store.flights.labelFields);
    }
    // Model-size preference: clamp 0.5..4 HERE (not only in the settings UI) so
    // an import or a hand-edited config can never hand the renderer a NaN or a
    // 1000× plate. Exactly 1 (or anything unusable) clears back to "default".
    const ms = this.store.flights.modelScale;
    if (ms !== undefined) {
      const n = typeof ms === 'number' && isFinite(ms) && ms > 0
        ? Math.min(4, Math.max(0.5, ms)) : 1;
      this.store.flights.modelScale = n === 1 ? undefined : n;
    }
    // Display-shell radius (metres): same discipline as modelScale — clamp
    // 60..1000 HERE so an import or hand-edited config can never hand the
    // renderer a NaN or a 50 km shell, and exactly the default (300) clears
    // back to undefined so the stored config stays minimal.
    const sr = this.store.flights.shellRadiusM;
    if (sr !== undefined) {
      const n = typeof sr === 'number' && isFinite(sr) && sr > 0
        ? Math.min(FLIGHT_SHELL_MAX_RADIUS_M, Math.max(FLIGHT_SHELL_MIN_RADIUS_M, sr))
        : FLIGHT_SHELL_DEFAULT_RADIUS_M;
      this.store.flights.shellRadiusM =
        n === FLIGHT_SHELL_DEFAULT_RADIUS_M ? undefined : n;
    }
    // Vertical (height) scale: the SAME discipline again — clamp 0.2..2 through
    // the pure resolver both renderers use, and normalize exactly 1 (or anything
    // unusable) back to undefined so the stored config stays minimal and the
    // default path is byte-identical.
    const vs = this.store.flights.verticalScale;
    if (vs !== undefined) {
      const n = flightVerticalScale(vs);
      this.store.flights.verticalScale = n === FLIGHT_VSCALE_DEFAULT ? undefined : n;
    }
    // Military skins (vehicle library V3): absent = ON, so storing an explicit
    // `true` is redundant — normalize it away and keep the stored config minimal
    // (the modelScale / shellRadiusM "exactly the default clears" idiom, applied
    // to a boolean). `false` is meaningful and stays.
    if (this.store.flights.militarySkins === true) {
      this.store.flights.militarySkins = undefined;
    }
    // Airline livery tint (docs/research/airline-reference.md): the SAME
    // absent-is-on boolean discipline — an explicit `true` is redundant, `false`
    // is meaningful and stays.
    if (this.store.flights.airlineColors === true) {
      this.store.flights.airlineColors = undefined;
    }
    // Fuselage + banner text mode. The pure sanitizers own the vocabulary AND
    // collapse the default ('auto') plus any unknown value back to undefined,
    // so an import, a hand-edited config and a settings edit all land in the
    // shape both renderers read.
    if (this.store.flights.sideText !== undefined) {
      this.store.flights.sideText = sanitizeSideText(this.store.flights.sideText);
    }
    if (this.store.flights.bannerText !== undefined) {
      this.store.flights.bannerText = sanitizeBannerText(this.store.flights.bannerText);
    }
    // Same discipline for the user glow rules (docs/research/flight-glow-rules.md
    // §6.3): unknown patterns / unusable colours drop the rule, numeric criteria
    // clamp and swap-if-inverted, ids de-duplicate, the cap is enforced, and —
    // the trap worth naming — a BLANK text criterion collapses to `undefined`
    // rather than compiling to `**` and matching every aircraft on that field.
    if (this.store.flights.glowRules !== undefined) {
      this.store.flights.glowRules = sanitizeFlightGlowRules(this.store.flights.glowRules);
    }
    // Synthetic-source block: clamp the fleet size to the roster, drop a half
    // coordinate pair, normalize the seed, and collapse an all-defaults block
    // back to undefined — the same "exactly the default clears" discipline
    // every other knob above uses, applied HERE (not in the settings UI) so an
    // import or a hand-edited config lands in the same shape.
    if (this.store.flights.demo !== undefined) {
      this.store.flights.demo = sanitizeDemoFlights(this.store.flights.demo);
    }
    this.save();
    void this._reconfigureFlights();
    this.emitConfig();
  }

  // Where the house is, in the real world — the observer point every bearing /
  // distance / satellite-altitude calculation needs. The SAME fallback chain the
  // sky-astro observer already uses (three-view will reuse this helper), so
  // there is only one "where is the house" resolution path: a calibrated
  // landmark fit first, then the weather config's lat/lon, then nothing. Cheap
  // enough to call per frame.
  flightsOrigin(): { lat: number; lon: number } | null {
    const fit = this.geoFit();
    if (fit && fit.transform.quality !== 'none') {
      return { lat: fit.transform.originLat, lon: fit.transform.originLon };
    }
    const w = this.store.weather;
    if (w && typeof w.lat === 'number' && isFinite(w.lat)
      && typeof w.lon === 'number' && isFinite(w.lon)) {
      return { lat: w.lat, lon: w.lon };
    }
    // LAST resort, and ONLY for the synthetic source: the demo supplies its own
    // observer so it is never blocked at 'no-origin'. This is load-bearing —
    // every committed demo floorplan ships with zero calibrated landmarks and no
    // weather location, so without this the one source built for the hosted demo
    // would be dead in exactly the environment it exists to serve. It is safe
    // because every rendered position is RELATIVE to the origin (a bearing plus
    // a compressed radius), so any origin yields an identical-looking sky.
    //
    // Deliberately BELOW both real sources: someone with a calibrated home who
    // selects synthetic traffic sees it centred on their actual house.
    if (resolveFlightSource(this.store.flights?.source) === 'demo') {
      return demoFlightsOrigin(this.store.flights?.demo);
    }
    return null;
  }

  // One aircraft out of the LIVE feed by ICAO hex — what the flight detail card
  // reads (opened by a 3D/2D click, kept fresh on the live channel). Case-
  // insensitive because a click can carry either casing; null once the aircraft
  // drops out of the feed, which the card renders as "signal lost".
  flightByHex(hex: string | null | undefined): FlightPoint | null {
    if (!hex) return null;
    const h = String(hex).toLowerCase();
    return (this.flightsNow ?? []).find(fp => fp.hex.toLowerCase() === h) ?? null;
  }

  // Configured search/display radius (nm) and poll cadence (s), clamped.
  private _flightsRadiusNm(): number {
    const r = this.store.flights?.radiusNm;
    return Math.max(5, Math.min(100,
      typeof r === 'number' && isFinite(r) ? r : Planner.FLIGHTS_DEFAULT_RADIUS_NM));
  }

  private _flightsPollMs(): number {
    const p = this.store.flights?.pollSeconds;
    // The DEFAULT is source-aware (OpenSky meters in credits — see
    // flightDefaultPollSeconds); the 5..60 clamp is not.
    const def = flightDefaultPollSeconds(this.store.flights?.source);
    return Math.max(5, Math.min(60, typeof p === 'number' && isFinite(p) ? p : def)) * 1000;
  }

  // (Re)apply the flight config: stop both timers, then start whatever the
  // current source needs. Idempotent. Inert (no fetch, no timer, data nulled)
  // when the feature is disabled or no observer origin resolves — the display
  // math needs a real lat/lon for EVERY source, not just the cloud one. Offline
  // mode is deliberately NOT a gate: "offline" means no HA backend, not no
  // internet (the Open-Meteo precedent).
  private async _reconfigureFlights(): Promise<void> {
    if (this._disposed) return;   // torn down — never restart timers / polls
    if (this._flightsTimer) { clearInterval(this._flightsTimer); this._flightsTimer = null; }
    if (this._issTimer) { clearInterval(this._issTimer); this._issTimer = null; }
    // A fetch still in flight belongs to the previous config: drop its answer and
    // don't let it swallow the new source's first poll.
    this._flightsRun++;
    this._flightsFetching = false;

    const cfg = this.store.flights;
    if (!cfg?.enabled) {
      this.flightsNow = null; this.issNow = null;
      this.flightsStatus = 'off'; this.flightsRev++;
      this.emitConfig();
      return;
    }
    if (!this.flightsOrigin()) {
      this.flightsNow = null; this.issNow = null;
      this.flightsStatus = 'no-origin'; this.flightsRev++;
      this.emitConfig();
      return;
    }

    const source = resolveFlightSource(cfg.source);
    // A server-side source with no rest_command configured must SAY SO, not
    // silently poll a service that does not exist (and certainly not attempt a
    // browser fetch we have proven cannot work). The settings drawer renders
    // the YAML to paste plus a one-click name fill next to this status.
    const needsProxy = flightSourceNeedsProxy(source)
      && !sanitizeFlightProxyCommand(cfg.proxyCommand);
    // Offline (the gh-pages demo / standalone offline mode) there is no Home
    // Assistant to fetch for us and no entity states to read, so a source that
    // depends on either is dead — and must SAY so rather than start a timer
    // that can only ever fail. Checked BEFORE needsProxy: offline, a missing
    // rest_command name is not the problem and pasting YAML is not the fix.
    if (this.isOffline && flightSourceNeedsHa(source)) {
      // Deliberately NOT an early return, for the same reason as the branch
      // below: the ISS keeps flying. Offline it is the ONLY flight visual that
      // still works, so taking it down here would empty the demo sky.
      this.flightsNow = null;
      this.flightsStatus = 'needs-ha'; this.flightsRev++;
      this.emitConfig();
    } else if (needsProxy) {
      // Deliberately NOT an early return: the ISS is a separate, CORS-open feed
      // on its own cadence, so an unconfigured aircraft proxy must not take the
      // satellite down with it.
      this.flightsNow = null;
      this.flightsStatus = 'needs-proxy'; this.flightsRev++;
      this.emitConfig();
    } else if (source === 'entity') {
      // No timer: the bound entity pushes over state_changed (config-path, see
      // _isSlowEntity). Recompute now from whatever state is already loaded.
      this._recomputeFlightsFromEntity();
    } else {
      // Every remaining source — cloud, local, and the SYNTHETIC demo — runs on
      // the poll timer. The demo deliberately shares it rather than getting a
      // path of its own: its "poll" is just a clock read, and reusing the timer
      // means the cadence knob, the in-flight status and `_applyFlights` behave
      // identically to a fetched feed.
      void this._pollFlights();
      this._flightsTimer = setInterval(() => void this._pollFlights(), this._flightsPollMs());
    }

    // The ISS runs on its own cadence, independent of the aircraft source.
    if (cfg.iss !== false) {
      void this._pollIss();
      this._issTimer = setInterval(() => void this._pollIss(), Planner.ISS_POLL_MS);
    } else if (this.issNow) {
      this.issNow = null; this.flightsRev++; this.emitConfig();
    }
  }

  // Fetch + apply one aircraft poll (cloud / local sources). Guarded against
  // overlapping fetches. A failed fetch KEEPS the last data (stale-tolerant like
  // weather) and only reports 'error' when there is nothing to show.
  private async _pollFlights(): Promise<void> {
    const cfg = this.store.flights;
    if (!cfg?.enabled) return;
    const source = resolveFlightSource(cfg.source);
    if (source === 'entity') return;
    // An unconfigured server-side proxy makes no call at all — and must not
    // downgrade its honest 'needs-proxy' status into a generic 'error'.
    if (flightSourceNeedsProxy(source) && !sanitizeFlightProxyCommand(cfg.proxyCommand)) return;
    // Same contract for the offline case: no HA to call, so calling nothing is
    // correct, and an explicit poll must not turn 'needs-ha' into 'error'.
    if (this.isOffline && flightSourceNeedsHa(source)) return;
    const origin = this.flightsOrigin();
    if (!origin) return;
    // SYNTHETIC: no fetch at all, so this runs entirely before the in-flight
    // guard and never touches `_flightsFetching`. It still goes through
    // `_applyFlights`, so the radius / altitude / cap filtering, the nearest-
    // first sort and the alert triggers are IDENTICAL to every fetched source —
    // which is the whole point of routing it here rather than assigning
    // `flightsNow` directly. Two roster members sit deliberately outside the
    // configured radius so that filter is visibly, provably live.
    if (source === 'demo') {
      this._applyFlights(
        demoFlightPoints(Date.now(), origin, this._flightsRadiusNm(), cfg.demo),
        origin);
      return;
    }
    if (this._flightsFetching) return;
    this._flightsFetching = true;
    const run = this._flightsRun;
    try {
      const radiusNm = this._flightsRadiusNm();
      // `local` may go EITHER way, and the presence of a rest_command name is
      // the switch: with one, HA fetches the receiver (no CORS header needed on
      // it, and an https panel can reach an http receiver); without one, the
      // browser fetches `localUrl` directly, which is still valid for anyone on
      // an http panel who added the header. Both hand the SAME receiver payload
      // to the same normalizer + `_applyFlights`.
      // Offline, `local` DEMOTES to the direct fetch rather than reporting a
      // failure: HA definitionally cannot fetch for us, and the receiver URL is
      // sitting right there and is reachable from the browser. Refusing to try
      // it would be over-suppressing the one source that can genuinely serve a
      // Home-Assistant-less panel. The settings copy states the demotion; if
      // there is no localUrl either, the existing `cfg.localUrl ? … : null`
      // below already makes this a no-op poll.
      const localProxy = source === 'local' && !this.isOffline
        && !!sanitizeFlightProxyCommand(cfg.proxyCommand);
      const json = flightSourceNeedsProxy(source) || localProxy
        // Server-side: HA fetches the CORS-locked provider (or the LAN
        // receiver) for us through the user's rest_command and hands back the
        // body.
        ? await fetchProxiedAircraft(this.hass, source, cfg.proxyCommand,
                                     origin.lat, origin.lon, radiusNm)
        : source === 'local'
          ? (cfg.localUrl ? await fetchLocalAircraft(cfg.localUrl) : null)
          : await fetchAirplanesLive(origin.lat, origin.lon, radiusNm);
      if (run !== this._flightsRun || this._disposed) return;
      if (json) {
        this._applyFlights(normalizeFlightPayload(source, json), origin);
      } else if (!this.flightsNow && this.flightsStatus !== 'error') {
        // Nothing to fall back on — report once, don't spam on every retry.
        this.flightsStatus = 'error';
        this.emitConfig();
      }
    } finally {
      if (run === this._flightsRun) this._flightsFetching = false;
    }
  }
  private _flightsRun = 0;

  // Recompute from the bound HA entity's attributes ('entity' source — an HA
  // rest/template sensor that did the fetching SERVER-side, so no CORS applies).
  // Accepts the array under `aircraft` / `ac` / `flights` (the fr24 HACS shape),
  // or an attributes object that is itself an array — normalizeAircraftList
  // unwraps all of them.
  //
  // NB: this runs off the bound entity's `state_changed`, and that entity id is
  // config-path in `_isSlowEntity` — so HA's own state event has ALREADY emitted
  // config by the time we get here. Do NOT add a second emit: `_applyFlights`
  // stays conditional. That single emit is acceptable because the entity source's
  // cadence is the HA rest sensor's own `scan_interval` (user-controlled, usually
  // minutes), not our few-second poll.
  private _recomputeFlightsFromEntity(): void {
    const cfg = this.store.flights;
    if (!cfg?.enabled || resolveFlightSource(cfg.source) !== 'entity' || !cfg.entityId) return;
    const origin = this.flightsOrigin();
    if (!origin) return;
    const attrs = this.hass?.states?.[cfg.entityId]?.attributes;
    if (!attrs) {
      if (!this.flightsNow && this.flightsStatus !== 'error') {
        this.flightsStatus = 'error'; this.emitConfig();
      }
      return;
    }
    this._applyFlights(normalizeFlightPayload('entity', attrs), origin);
  }

  // Shared post-processing for every source: fill distNm from the observer
  // origin (recomputed even when the cloud supplied `dst`, so one consistent
  // number feeds both the filter and the display shell), drop anything outside
  // the radius / altitude band, sort nearest-first and cap the render count.
  private _applyFlights(list: FlightPoint[], origin: { lat: number; lon: number }): void {
    const cfg = this.store.flights;
    const radiusNm = this._flightsRadiusNm();
    const minAlt = typeof cfg?.minAltFt === 'number' && isFinite(cfg.minAltFt) ? cfg.minAltFt : null;
    const maxAlt = typeof cfg?.maxAltFt === 'number' && isFinite(cfg.maxAltFt) ? cfg.maxAltFt : null;
    const kept: FlightPoint[] = [];
    for (const fp of list) {
      const { distNm } = flightBearingDistance(origin.lat, origin.lon, fp.lat, fp.lon);
      if (distNm > radiusNm) continue;
      if (minAlt !== null && fp.altFt < minAlt) continue;
      if (maxAlt !== null && fp.altFt > maxAlt) continue;
      fp.distNm = distNm;
      kept.push(fp);
    }
    kept.sort((a, b) => (a.distNm ?? 0) - (b.distNm ?? 0));

    // Routine polls are LIVE-path — configRev must NOT bump every few seconds or
    // every configRev-keyed 3D group (weather particles, bg-text aircraft)
    // rebuilds and visibly resets (user-reported). `flightsRev` alone is enough:
    // three-view recomputes `_keyFlights = configRev|flightsRev|layers.flights`
    // EVERY tick, and the 2D canvas RAF reads `flightsNow` per frame. This
    // mirrors the `_solveBle` precedent (~0.1 Hz solves never emitConfig).
    const prevStatus = this.flightsStatus;
    const hadData = this.flightsNow !== null;

    this.flightsNow = kept.slice(0, MAX_AIRCRAFT);
    this.flightsAt = Date.now();
    this.flightsStatus = 'ok';
    this.flightsRev++;
    // Evaluate the alert triggers over the FILTERED list. Repaint ONLY on a
    // genuinely structural transition (all rare): a status change, the first
    // data after nothing (the app.ts attribution chip appears), or a flight
    // alert appearing/being pruned (the alert bell subscribes to config).
    const alertsChanged = this._computeFlightAlerts();
    if (alertsChanged || prevStatus !== 'ok' || !hadData) this.emitConfig();
  }

  // ── Flight / ISS alert triggers (research §6.3) ─────────────────────────────
  // Cheap: it only walks the already-polled, already-capped aircraft list plus a
  // single ISS altitude — no fetch, no allocation beyond the alerts themselves.
  // Called at the end of every successful aircraft poll AND every advanced ISS
  // fix. Returns whether `flightAlerts` changed; it deliberately does NOT emit —
  // both call sites emit CONDITIONALLY on that return value (plus their own
  // structural transitions), because a routine poll must stay LIVE-path.
  private _computeFlightAlerts(): boolean {
    const cfg = this.store.flights;
    const now = Date.now();
    const before = this.flightAlerts.length ? this.flightAlerts.map(a => a.id).join('|') : '';

    // An ACTIVE emergency is exempt from the retention prune: a squawk-7700
    // aircraft still overhead 20 minutes later is not a stale notice (research
    // §2 — `emergency` outranks everything else in this feature). Ids are
    // collected from the current list BEFORE pruning, and refreshed in place
    // below so the alert keeps its original createdAt.
    const emergIds = new Set<string>();
    if (cfg?.enabled) {
      for (const fp of this.flightsNow ?? []) {
        if (isEmergency(fp)) emergIds.add(`flight:emerg:${fp.hex}`);
      }
    }

    // Prune the retention window first so a stale notice can't linger behind the
    // cap and starve a fresh one.
    this.flightAlerts = this.flightAlerts.filter(
      a => emergIds.has(a.id)
        || now - (a.createdAt ? Date.parse(a.createdAt) : 0) < Planner.FLIGHT_ALERT_TTL_MS);

    if (cfg?.enabled) {
      // Returns true when the alert actually FIRED (past its cooldown).
      const push = (a: PanelAlert, cooldownMs: number): boolean => {
        const last = this._flightAlertAt.get(a.id) ?? 0;
        if (now - last < cooldownMs) return false;
        this._flightAlertAt.set(a.id, now);
        // A push past the cooldown is a genuinely NEW event, so re-arm an id the
        // user dismissed earlier (ids are stable per hex — without this, one
        // dismissal would mute that aircraft for the whole session).
        this._flightAlertDismissed.delete(a.id);
        this.flightAlerts = this.flightAlerts.filter(x => x.id !== a.id);
        this.flightAlerts.push(a);
        return true;
      };

      const lowAlt = cfg.alerts?.lowAltFt;
      const watch = cfg.alerts?.watch;
      const list = this.flightsNow ?? [];

      for (const fp of list) {
        const who = fp.callsign ?? fp.hex.toUpperCase();

        // EMERGENCY (research §2 / §5.5) — the loudest trigger in the feature,
        // and the only one that deliberately IGNORES the 3 nm overhead gate: a
        // squawk 7700 anywhere in the configured radius matters. Severity
        // 'error', above the low-overflight 'warning'. It does NOT go through
        // `push()`: an active emergency must persist (refreshed in place, so
        // the id order — and therefore the `changed` signal — stays stable),
        // not re-fire on a cooldown.
        if (isEmergency(fp)) {
          const id = `flight:emerg:${fp.hex}`;
          const dismissed = this._flightAlertDismissed.has(id);
          const last = this._flightAlertAt.get(id) ?? 0;
          if (!dismissed || now - last >= Planner.FLIGHT_EMERG_COOLDOWN_MS) {
            if (dismissed) {
              // Past the cooldown a still-live emergency re-arms (the same
              // re-arm semantics `push()` gives the other triggers).
              this._flightAlertDismissed.delete(id);
              this._flightAlertAt.set(id, now);
            }
            const code = emergencySquawk(fp) ?? fp.emergency ?? fp.squawk ?? 'emergency';
            const title = `EMERGENCY: ${who} squawking ${code}`;
            const message = `${Math.round(fp.altFt).toLocaleString()} ft · ${(fp.distNm ?? 0).toFixed(1)} nm from home`;
            const existing = this.flightAlerts.find(a => a.id === id);
            if (existing) {
              // Refresh IN PLACE — keeps the original createdAt and the array
              // order, so a routine poll over a persisting emergency reports
              // "nothing changed" and stays LIVE-path (no configRev bump).
              existing.title = title;
              existing.message = message;
            } else {
              this._flightAlertAt.set(id, now);
              this.flightAlerts.push({
                id,
                source: 'flight',
                severity: 'error',
                title,
                message,
                createdAt: new Date(now).toISOString(),
                dismissible: true,
              });
            }
          }
        }

        // Low overflight: below the threshold AND genuinely overhead (the radius
        // filter alone would fire for anything low anywhere in a 30 nm circle).
        if (typeof lowAlt === 'number' && isFinite(lowAlt)
          && fp.altFt < lowAlt && (fp.distNm ?? 99) <= Planner.FLIGHT_LOW_DIST_NM) {
          const fired = push({
            id: `flight:low:${fp.hex}`,
            source: 'flight',
            severity: 'warning',
            title: `Low overflight: ${who} at ${Math.round(fp.altFt).toLocaleString()} ft`,
            message: `${(fp.distNm ?? 0).toFixed(1)} nm from home`,
            createdAt: new Date(now).toISOString(),
            dismissible: true,
          }, Planner.FLIGHT_LOW_COOLDOWN_MS);
          // A low flyover is also a house-wide "moment" — avatars glance up
          // (the weather-event precedent: no fixture anchor, x/y null). Only
          // when the alert genuinely FIRED: pushing on every poll re-added a
          // flyover every 8 s per low aircraft and evicted real appliance /
          // weather moments from the 8-entry event list.
          if (fired) {
            this.householdEvents.push({ furnitureId: null, kind: 'flyover', at: now });
            this._pruneEvents(now);
          }
        }
        // Watch list: uppercase callsign PREFIX or an exact hex match. Entries
        // are normalized to uppercase on save, but re-upper here so a
        // hand-edited config still matches.
        if (watch && watch.length) {
          const cs = (fp.callsign ?? '').toUpperCase();
          const hex = fp.hex.toUpperCase();
          const hit = watch.some(w => {
            const t = w.trim().toUpperCase();
            return t !== '' && ((cs !== '' && cs.startsWith(t)) || hex === t);
          });
          if (hit) {
            push({
              id: `flight:watch:${fp.hex}`,
              source: 'flight',
              severity: 'info',
              title: `Watched flight: ${who}`,
              message: `${Math.round(fp.altFt).toLocaleString()} ft · ${(fp.distNm ?? 0).toFixed(1)} nm`,
              createdAt: new Date(now).toISOString(),
              dismissible: true,
            }, Planner.FLIGHT_WATCH_COOLDOWN_MS);
          }
        }
      }

      // ISS pass: a live EDGE DETECTOR, not a prediction (§6.3 — the v1 ISS
      // source reports position only, it cannot propagate). Fires once on the
      // below→above transition of the horizon threshold.
      const iss = this.issNow;
      const origin = this.flightsOrigin();
      if (cfg.alerts?.issPass !== false && iss && origin) {
        const { altRad } = satAltAz(origin.lat, origin.lon, iss.lat, iss.lon, iss.altKm);
        const altDeg = altRad * 180 / Math.PI;
        const up = altDeg > Planner.ISS_UP_ALT_DEG;
        if (up && !this._issWasUp) {
          // Hour-bucketed id: an ISS pass is a one-off moment, and the bucket
          // keeps a re-entry within the same hour from stacking duplicates.
          push({
            id: `flight:iss:${Math.floor(now / 3600000)}`,
            source: 'flight',
            severity: 'info',
            title: `ISS pass — above the horizon now (alt ${Math.round(altDeg)}°)`,
            message: 'The International Space Station is up.',
            createdAt: new Date(now).toISOString(),
            dismissible: true,
          }, 0);
        }
        this._issWasUp = up;
      }
    }

    // Cap: oldest-out, but an ACTIVE emergency is never the one dropped (it
    // would be silently muted exactly when it matters most). Only emergencies
    // alone exceeding the cap can push the list past it.
    if (this.flightAlerts.length > Planner.FLIGHT_ALERT_CAP) {
      let excess = this.flightAlerts.length - Planner.FLIGHT_ALERT_CAP;
      this.flightAlerts = this.flightAlerts.filter(a => {
        if (excess > 0 && !emergIds.has(a.id)) { excess--; return false; }
        return true;
      });
    }
    return this.flightAlerts.map(a => a.id).join('|') !== before;
  }

  // Poll the live ISS sub-point. Advances only when the fix actually moved (the
  // feed's own timestamp changed), so the 10 s timer doesn't churn. Like the
  // aircraft poll this is LIVE-path: `flightsRev` is what the renderer reads —
  // bumping configRev every 10 s would rebuild every configRev-keyed 3D group
  // (weather particles, bg-text aircraft) and visibly reset them.
  private async _pollIss(): Promise<void> {
    const cfg = this.store.flights;
    if (!cfg?.enabled || cfg.iss === false) return;
    const iss = await fetchIssNow();
    if (!iss) return;                                   // keep the last fix
    if (this._disposed || !this.store.flights?.enabled || this.store.flights.iss === false) return;   // switched off meanwhile
    if (this.issNow && this.issNow.tsMs === iss.tsMs) return;
    const hadIss = this.issNow !== null;
    this.issNow = iss;
    this.flightsRev++;
    // ISS-above-horizon edge. Repaint only on a structural transition: the first
    // fix (null → non-null, the attribution chip) or a new/pruned alert.
    const alertsChanged = this._computeFlightAlerts();
    if (alertsChanged || !hadIss) this.emitConfig();
  }

  // Resolve (and cache) the OpenFreeMap tile-URL template, or validate a custom
  // one. Throws on a non-http(s) custom scheme so the caller can null the data.
  private async _resolveTileTemplate(source: string, custom: string | undefined): Promise<string | null> {
    if (source === 'custom') {
      if (!tileTemplateSchemeOk(custom)) throw new Error('custom tile URL must be http(s)');
      return custom!.trim();
    }
    if (this._nbhdTemplate?.source === 'openfreemap') return this._nbhdTemplate.template;
    // The version-stamped path segment changes weekly — always read the TileJSON
    // rather than hardcoding it (research §2).
    const res = await fetch('https://tiles.openfreemap.org/planet');
    if (!res.ok) return null;
    const j = await res.json() as { tiles?: unknown };
    const tmpl = Array.isArray(j.tiles) && typeof j.tiles[0] === 'string' ? j.tiles[0] as string : null;
    if (!tmpl) return null;
    this._nbhdTemplate = { source: 'openfreemap', template: tmpl };
    return tmpl;
  }

  // Re-run the PURE feature build over the warm decoded cache — the separable
  // "extraction" half (no fetch/decode). Called at the end of every reconfigure
  // and cheap enough that an align-slider nudge feels live.
  private _extractNeighborhood(source: string, addrs: TileAddr[], t: GeoTransform): void {
    const cfg = this.store.neighborhood;
    if (!cfg) { this.neighborhoodData = null; this.neighborhoodRev++; this.emitConfig(); return; }
    const tiles: Array<{ addr: TileAddr; layers: Record<string, MvtLayer> }> = [];
    for (const a of addrs) {
      const d = this._nbhdDecoded.get(tileCacheKey(source, a.z, a.x, a.y));
      if (d) tiles.push({ addr: a, layers: d.layers });
    }
    this.neighborhoodData = buildNeighborhoodFeatures(tiles, t, {
      align: cfg.align,
      exclusions: cfg.exclusions,
      // 2026-10-22: keep OSM off the plan itself (absent = ON).
      propertyRect: cfg.excludeProperty === false ? undefined : (this.neighborhoodPropertyRect() ?? undefined),
      verticalScale: Math.max(0.2, Math.min(3, cfg.verticalScale ?? 1)),
      defaultLevelHeightM: Math.max(2, Math.min(5, cfg.defaultLevelHeightM ?? 3)),
      layers: cfg.layers,
      fetchedAt: Date.now(),
      // Nearest-N cap scales with the fetch radius — a 400-building cap tuned
      // for 500 m would silently eat everything a 3 km radius fetched.
      maxBuildings: buildingCapForRadius(this.neighborhoodRadiusM()),
    });
    this._nbhdPropKey = this._nbhdPropertyKey();
    this.neighborhoodRev++;
    this.emitConfig();
  }

  // The property footprint the neighborhood overlay keeps clear: every floor is
  // origin-anchored 0..w × 0..d in ONE shared world frame, so the union is the
  // single rect 0..max(w) × 0..max(d) over ALL floors (not just enabled — a
  // disabled test copy must not shrink the clear zone; floorElevationMm's rule).
  neighborhoodPropertyRect(): { x0: number; y0: number; x1: number; y1: number } | null {
    let w = 0, d = 0;
    for (const f of this.store.floors ?? []) {
      if (Number.isFinite(f.w) && f.w > w) w = f.w;
      if (Number.isFinite(f.d) && f.d > d) d = f.d;
    }
    return w > 0 && d > 0 ? { x0: 0, y0: 0, x1: w, y1: d } : null;
  }
  private _nbhdPropertyKey(): string {
    const r = this.neighborhoodPropertyRect();
    return r ? `${r.x1}x${r.y1}` : '';
  }
  private _nbhdGeoKey = '';
  private _geoFitKey(): string {
    const t = this.geoFit()?.transform;
    return t && t.quality !== 'none' ? `${t.originLat}|${t.originLon}|${t.thetaRad}|${t.tx}|${t.ty}` : '';
  }
  // Called from save(): the overlay is placed by the landmark fit, and flights
  // idle at 'no-origin' without one — so calibrating / moving a landmark (or
  // turning the plan) must re-run them; nothing else does before a reload.
  private _reapplyGeoConsumers(): void {
    if (this.store.neighborhood?.enabled && this._geoFitKey() !== this._nbhdGeoKey) void this._reconfigureNeighborhood();
    if (this.store.flights?.enabled && this.flightsStatus === 'no-origin' && this.flightsOrigin()) void this._reconfigureFlights();
  }
  // Called from save(): a floor resize moves the clear zone — re-extract (pure,
  // warm cache, no refetch) only when the footprint actually changed.
  private _maybeReextractNeighborhoodForFootprint(): void {
    const cfg = this.store.neighborhood;
    if (!cfg?.enabled || cfg.excludeProperty === false || !this.neighborhoodData) return;
    if (this._nbhdPropertyKey() === this._nbhdPropKey) return;
    void this._reconfigureNeighborhood();
  }

  // ── Valetudo room-map overlay (Phase 5, batch M-C) ──────────────────────────
  // Register the wildcard subscriptions for Valetudo map + status once the bridge
  // is up. We subscribe by NAMESPACE with `+` wildcards (not per robot id) so
  // adding a robot / editing its valetudoId needs no re-subscribe (the M-A queue
  // never unsubscribes) — inbound topics are matched to a RobotFixture at message
  // time. Re-runs only register a fresh set when the namespace itself changes.
  ensureVacuumSubs(): void {
    const cfg = this.store.mqttBridge;
    if (!cfg || (cfg.mode ?? 'off') === 'off') return;
    const ns = this._valetudoNs();
    if (this._vacSubNs === ns) return;   // already registered for this namespace
    // Namespace changed without a bridge restart in between: retire the old
    // filters from the replay list first (the running bridge still carries
    // them until its next restart — harmless: their topics no longer resolve).
    if (this._vacSubNs !== null) this._pruneStaleConsumerSubs();
    this._vacSubNs = ns;
    const n0 = this._mqttSubs.length;
    this.mqttSubscribe(`${ns}/+/MapData/map-data`, m => { void this._onVacMapData(m.topic, m.payloadString); });
    this.mqttSubscribe(`${ns}/+/StatusStateAttribute/value`, m => this._onVacStatus(m.topic, 'value', m.payloadString));
    this.mqttSubscribe(`${ns}/+/StatusStateAttribute/flag`, m => this._onVacStatus(m.topic, 'flag', m.payloadString));
    this._vacSubEntries = this._mqttSubs.slice(n0);
  }

  // Resolve a `<ns>/<id>/…` topic's identifier segment → the RobotFixture (across
  // ALL floors) whose valetudoId matches. Null when no robot claims it.
  private _robotForVacTopic(topic: string): RobotFixture | null {
    const parts = topic.split('/');
    if (parts.length < 3) return null;
    const id = parts[1];
    for (const f of this.store.floors) {
      const ro = (f.robots ?? []).find(r => r.kind === 'vacuum' && r.valetudoId && r.valetudoId === id);
      if (ro) return ro;
    }
    return null;
  }

  // MapData/map-data → decode (async) + store per robot, bump the revision (dirty
  // key + 3D texture disposal), repaint. Guarded end-to-end.
  private async _onVacMapData(topic: string, payload: string): Promise<void> {
    try {
      const ro = this._robotForVacTopic(topic);
      if (!ro) return;
      const parsed = await decodeMapDataPayload(payload);
      if (!parsed) return;
      const prev = this.vacuumMaps[ro.id];
      // Skip a no-op republish (same nonce) so the revision doesn't churn.
      if (prev && prev.nonce === parsed.nonce) return;
      this.vacuumMaps[ro.id] = parsed;
      this.vacuumMapRev[ro.id] = (this.vacuumMapRev[ro.id] ?? 0) + 1;
      this.emitConfig();
    } catch { /* never throw out of a bridge callback */ }
  }

  // StatusStateAttribute value/flag → cache; repaint only on a real change (the
  // 2D glow reads live from RAF, but 3D needs the dirty key to re-fold).
  private _onVacStatus(topic: string, field: 'value' | 'flag', payload: string): void {
    try {
      const ro = this._robotForVacTopic(topic);
      if (!ro) return;
      const v = payload.trim();
      const cur = this.vacuumStatus[ro.id] ?? (this.vacuumStatus[ro.id] = {});
      if (cur[field] === v) return;
      cur[field] = v;
      this.emitConfig();
    } catch { /* ignore */ }
  }

  // The segment ids that should GLOW for a robot right now: when the robot is
  // cleaning a segment job, the ids Diorama itself last commanded (if any); when
  // cleaning with no known target, ALL segments (soft glow); else none.
  vacuumGlowSegments(robotId: string): Set<string> | null {
    const st = this.vacuumStatus[robotId];
    if (!st || st.value !== 'cleaning') return null;
    if (st.flag === 'segment') {
      const cmd = this.lastCommandedSegments[robotId];
      if (cmd && cmd.length) return new Set(cmd);
    }
    // cleaning (zone/spot/mapping/started-elsewhere) → glow everything softly.
    const map = this.vacuumMaps[robotId];
    return map ? new Set(map.segments.map(s => s.id)) : new Set();
  }

  // Tap-to-clean: publish `MapSegmentationCapability/clean/set` for one segment on
  // a robot and record it so the glow tracks. Edit + kiosk (view refuses upstream).
  cleanVacuumSegment(robot: RobotFixture, segId: string): void {
    if (this.uiMode === 'view' || !robot.valetudoId) return;
    const ns = (this.store.mqttBridge?.valetudoNs || 'valetudo').replace(/\/+$/, '');
    const topic = `${ns}/${robot.valetudoId}/MapSegmentationCapability/clean/set`;
    this.mqttPublish(topic, cleanSegmentPayload(segId));
    this.lastCommandedSegments[robot.id] = [segId];
    this.emitConfig();
  }

  // ── Frigate ground-truth targets (Phase 5) ─────────────────────────────────
  // Subscribe to `<frigateTopic>/events` ONCE, the first time the bridge is
  // configured AND some enabled floor has a camera with a solvable ground
  // homography. Idempotent (guarded by _frigateSubscribed); the subscription
  // queues in mqttSubscribe until the bridge is up and is replayed on restart.
  // Called from _reconfigureMqtt (bridge start), the full-state load, and the
  // sidebar after a calibration edit — cheap no-op once subscribed.
  ensureFrigateSub(): void {
    // A changed frigateTopic retires the old filter so the new one registers.
    if (this._frigateSubscribed && this._frigateSubEntry
        && this._frigateSubEntry.filter !== this._frigateTopic()) this._pruneStaleConsumerSubs();
    if (this._frigateSubscribed) return;
    if ((this.store.mqttBridge?.mode ?? 'off') === 'off' || this.isOffline) return;
    // Any enabled-floor camera with ≥4 calibration points that actually solve?
    let ready = false;
    for (const fl of this.store.floors) {
      if (fl.disabled) continue;
      for (const cam of fl.cameras ?? []) if (this._camHomography(cam)) { ready = true; break; }
      if (ready) break;
    }
    if (!ready) return;
    const topic = this._frigateTopic();
    this._frigateSubscribed = true;
    this.mqttSubscribe(topic, m => this._onFrigateEvent(m.payloadString));
    this._frigateSubEntry = this._mqttSubs[this._mqttSubs.length - 1];
  }

  // Memoized ground-plane homography for a camera. Re-solves only when the
  // calibration points change (hashed). null when uncalibrated / degenerate.
  private _camHomography(cam: CameraFixture): number[] | null {
    const pts = cam.camCalib?.points;
    if (!pts || pts.length < 4) return null;
    const key = JSON.stringify(pts);
    const cached = this._camHgCache[cam.id];
    if (cached && cached.key === key) return cached.h;
    const h = solveHomography(pts);
    this._camHgCache[cam.id] = { key, h };
    return h;
  }

  // Handle one `frigate/events` payload. LIVE-path semantics: mutate camTargets +
  // feed lerp slots, NEVER emitConfig per detection (~radar cadence). All parsing
  // is try/caught so a malformed message can't break the stream.
  private _onFrigateEvent(payloadString: string): void {
    let msg: { type?: string; before?: FrigateObj; after?: FrigateObj } | null = null;
    try { msg = JSON.parse(payloadString); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const type = msg.type;
    const obj = msg.after ?? msg.before;
    if (!obj || typeof obj !== 'object') return;
    if (obj.false_positive === true) return;
    const label = obj.label;
    if (!label || !Planner.CAM_LABELS.includes(label)) return;
    const camName = obj.camera;
    if (!camName || typeof camName !== 'string') return;

    // Match the Frigate camera name to a fixture on an enabled floor (frigateName
    // override, else slugified label). Unmatched cameras are ignored (never guessed).
    let cam: CameraFixture | null = null, floorId = '';
    for (const fl of this.store.floors) {
      if (fl.disabled) continue;
      for (const c of fl.cameras ?? []) {
        const fn = (c.frigateName && c.frigateName.trim()) || slugifyFrigateName(c.label || '');
        if (fn && fn === camName) { cam = c; floorId = fl.id; break; }
      }
      if (cam) break;
    }
    if (!cam) return;
    const h = this._camHomography(cam);
    if (!h) return;

    const eventId = typeof obj.id === 'string' ? obj.id : null;
    const prefix = `cam_${cam.id}_${label}`;

    // `end` releases the slot holding this event id (existing despawn fade).
    if (type === 'end') { if (eventId) this._releaseCamSlot(prefix, eventId); return; }
    if (type !== 'new' && type !== 'update') return;

    const box = obj.box;
    if (!Array.isArray(box) || box.length < 4 || !box.every(n => typeof n === 'number' && isFinite(n))) return;
    // Bottom-center of the box = the subject's foot-contact point on the ground
    // plane (coords are at the camera's DETECT resolution — same frame the
    // homography was calibrated against).
    const u = (box[0] + box[2]) / 2, v = box[3];
    const proj = applyHomography(h, u, v);
    if (!proj) return;

    // ── Slot assignment (max CAM_SLOTS per camera/label) ────────────────────
    const now = Date.now();
    const idxFor = (): number | null => {
      // 1) exact event-id match — keep the same slot for this tracked object.
      // 2) nearest existing slot within CAM_MATCH_MM — successor match across the
      //    event-id churn of Frigate's new/update/end lifecycle — but ONLY a slot
      //    whose (different) event has gone quiet for CAM_SUCCESSOR_STALE_MS: a
      //    slot still being updated by another LIVE event is a second person
      //    standing nearby, not a predecessor (two people used to collapse into
      //    one slot and flicker between their positions).
      // 3) first free slot.
      // 4) full + no near match → drop (leave existing tracks intact).
      let free = -1, nearest = -1, nearestD = Planner.CAM_MATCH_MM;
      for (let i = 0; i < Planner.CAM_SLOTS; i++) {
        const t = this.camTargets[`${prefix}_${i}`];
        if (!t) { if (free < 0) free = i; continue; }
        if (eventId && t.eventId === eventId) return i;
        const liveOther = eventId != null && t.eventId != null && t.eventId !== eventId
          && now - t.updatedAt < Planner.CAM_SUCCESSOR_STALE_MS;
        if (liveOther) continue;
        const d = Math.hypot(t.x - proj.x, t.y - proj.y);
        if (d < nearestD) { nearestD = d; nearest = i; }
      }
      if (nearest >= 0) return nearest;
      if (free >= 0) return free;
      return null;
    };
    const slot = idxFor();
    if (slot === null) return;

    const key = `${prefix}_${slot}`;
    const idx = this._cameraIndex(cam.id);
    this.camTargets[key] = {
      key, cameraId: cam.id, label, color: cameraColor(cam, idx),
      x: proj.x, y: proj.y, floorId, eventId, updatedAt: now,
    };
    // Feed the per-key lerp slot (snap on first activation), mirroring BLE.
    let sl = this.lerpBy[key]?.[0];
    if (!sl) { sl = { cx: proj.x, cy: proj.y, tx: proj.x, ty: proj.y, vx: 0, vy: 0, active: true }; this.lerpBy[key] = [sl]; }
    else if (!sl.active) { sl.cx = proj.x; sl.cy = proj.y; sl.vx = 0; sl.vy = 0; sl.active = true; }
    sl.tx = proj.x; sl.ty = proj.y; sl.active = true;
  }

  // Release the cam slot (for a camera/label prefix) currently holding eventId.
  private _releaseCamSlot(prefix: string, eventId: string): void {
    for (let i = 0; i < Planner.CAM_SLOTS; i++) {
      const key = `${prefix}_${i}`;
      const t = this.camTargets[key];
      if (t && t.eventId === eventId) {
        delete this.camTargets[key];
        delete this.lerpBy[key];
        return;
      }
    }
  }

  // Flat index of a camera across all floors (stable per camera id) — the palette
  // index behind cameraColor so different cameras tint differently by default.
  private _cameraIndex(cameraId: string): number {
    let idx = 0;
    for (const fl of this.store.floors) for (const c of fl.cameras ?? []) {
      if (c.id === cameraId) return idx;
      idx++;
    }
    return 0;
  }

  // Runtime cam targets for rendering (2D dots + 3D rigs). Retires slots
  // unheard-from past CAM_RETIRE_MS (drops the lerp slot too — the renderer then
  // fades the rig), and returns the LERPED position so 2D and 3D agree. Cheap
  // (a handful of tracks) — safe to call each frame.
  get camPeople(): CamTarget[] {
    const now = Date.now();
    const out: CamTarget[] = [];
    for (const key of Object.keys(this.camTargets)) {
      const t = this.camTargets[key];
      if (now - t.updatedAt > Planner.CAM_RETIRE_MS) {
        delete this.camTargets[key];
        delete this.lerpBy[key];
        continue;
      }
      const sl = this.lerpBy[key]?.[0];
      out.push({ ...t, x: sl ? sl.cx : t.x, y: sl ? sl.cy : t.y });
    }
    return out;
  }

  // Recompute the normalized active alert list from the bound alert entity.
  // Pure read of `states` + weather.ts parser; [] when unconfigured / absent.
  private _recomputeWeatherAlerts(states: Record<string, HassState>): void {
    const w = this.store.weather;
    // Demo source: the alert is AUTHORED, so the bound-entity path is bypassed
    // entirely (a stale alert entity from a previous source can't leak through).
    if (w?.source === 'demo') { this.weatherAlerts = demoWeatherAlerts(w); return; }
    const id = w?.alerts?.entityId;
    if (!id) { if (this.weatherAlerts.length) this.weatherAlerts = []; return; }
    this.weatherAlerts = parseWeatherAlerts(states[id] ?? null);
  }

  // Recompute WeatherNow from a weather.* entity or the local station sensors.
  // Pure read of `states` + weather.ts helpers; never touches the network.
  private _recomputeLocalWeather(states: Record<string, HassState>): void {
    const w = this.store.weather;
    if (!w) { this.weatherNow = null; return; }
    if (w.source === 'demo') {
      // Hand-authored: a pure, deterministic synthesis of the stored config.
      // Ignores `states` entirely (nothing is bound) and is never stale, so it
      // works offline and re-derives identically on every refresh / edit.
      this.weatherNow = demoWeatherNow(w.demo);
    } else if (w.source === 'entity') {
      const st = w.entityId ? states[w.entityId] : null;
      if (!st) {
        this.weatherNow = w.entityId
          ? { condition: 'exceptional', tempC: null, windKmh: null, windBearing: null, isDay: isDay(states), stale: true }
          : null;
        return;
      }
      this.weatherNow = resolveWeatherEntity(st.state, st.attributes, states);
      // Re-apply the service-fetched forecast (recompute rebuilt weatherNow).
      this._applyForecastToNow();
    } else if (w.source === 'sensors') {
      const s = w.sensors ?? {};
      const read = (id?: string): { v: number; unit: string } | null => {
        if (!id) return null;
        const e = states[id];
        if (!e) return null;
        const v = parseFloat(e.state);
        if (isNaN(v)) return null;
        return { v, unit: String((e.attributes as Record<string, unknown>)?.unit_of_measurement ?? '') };
      };
      const p = read(s.precip), t = read(s.temp), wd = read(s.windSpeed);
      const lightE = s.lightning ? states[s.lightning] : null;
      this.weatherNow = deriveFromSensors({
        precipMmH: p ? toMmPerH(p.v, p.unit) : null,
        tempC: t ? toCelsius(t.v, t.unit) : null,
        windKmh: wd ? toKmh(wd.v, wd.unit) : null,
        lightning: lightE ? lightE.state === 'on' : false,
        isDay: isDay(states),
      });
    }
  }

  // Poll Open-Meteo: resolve a location (cached lat/lon → geocode the zip →
  // zone.home), fetch, and hold the last value on failure (marking it stale
  // after WEATHER_STALE_MS). All network work is inside weather.ts try/catch —
  // this never throws into the tick/RAF path.
  private async _pollOpenMeteo(): Promise<void> {
    const w = this.store.weather;
    if (!w || w.source !== 'openmeteo') return;
    // Every await below can outlive this source (switched to demo / an entity,
    // another config loaded): a late answer must not replace the new weather.
    const loc = (): string => `${w.zip}|${w.lat}|${w.lon}`;
    let at = loc();
    const current = (): boolean => !this._disposed && this.store.weather === w
      && w.source === 'openmeteo' && loc() === at;
    // …and the poll it blocked (only one runs at a time) still has to happen.
    const repoll = (): void => {
      if (!this._disposed && this.store.weather?.source === 'openmeteo') void this._pollOpenMeteo();
    };
    let lat = w.lat, lon = w.lon;
    // Geocode the zip once, then cache lat/lon/label via save() (no-op in kiosk).
    if ((lat == null || lon == null) && w.zip && !this._weatherGeocoding) {
      this._weatherGeocoding = true;
      try {
        const g = await geocodeZip(w.zip);
        if (g && current()) {
          w.lat = lat = g.lat;
          w.lon = lon = g.lon;
          w.placeLabel = g.label;
          at = loc();
          this.save();
          this.emitConfig();
        }
      } catch { /* geocode failure — try zone.home below */ }
      finally { this._weatherGeocoding = false; }
      if (!current()) { repoll(); return; }
    }
    // Fall back to HA's zone.home coordinates when no zip / geocode result.
    if (lat == null || lon == null) {
      const home = this.hass?.states?.['zone.home'];
      const a = (home?.attributes ?? {}) as Record<string, unknown>;
      const hlat = parseFloat(String(a.latitude)), hlon = parseFloat(String(a.longitude));
      if (isFinite(hlat) && isFinite(hlon)) { lat = hlat; lon = hlon; }
    }
    if (lat == null || lon == null) return;   // no location resolvable yet
    if (this._weatherFetching) return;
    this._weatherFetching = true;
    try {
      const now = await fetchOpenMeteo(lat, lon);
      if (!current()) return;
      if (now) {
        now.label = w.placeLabel ?? now.label;
        this.weatherNow = now;
        this._weatherOkAt = Date.now();
        this.emitConfig();
      } else if (this.weatherNow && Date.now() - this._weatherOkAt > Planner.WEATHER_STALE_MS && !this.weatherNow.stale) {
        // Offline / failing past the freshness window — keep the last value but mark it stale.
        this.weatherNow = { ...this.weatherNow, stale: true };
        this.emitConfig();
      }
      // DC-C: pull the wide forecast (hourly + daily strips) on the same poll.
      // Null-on-failure leaves the last arrays in place (never clobbered to null).
      const fc = await fetchOpenMeteoForecast(lat, lon);
      if (!current()) return;
      if (fc) {
        this.forecastHourly = fc.hourly.length ? fc.hourly : null;
        this.forecastDaily = fc.daily.length ? fc.daily : null;
        this.emitConfig();
      }
    } finally {
      this._weatherFetching = false;
      if (!current()) repoll();
    }
    // Fire any rain/severe onset from the freshly-polled condition (house-wide
    // event bubbles). Idempotent — no-op when the condition didn't transition.
    this._detectWeatherEvents();
  }

  // ── View ────────────────────────────────────────────────────────────────
  setView(v: '2d' | '3d'): void {
    this.view = v;
    // Persist per-device so re-entering the panel restores the last view.
    try { localStorage.setItem('diorama:view', v); } catch { /* private-mode Safari throws */ }
    this.emitConfig();
  }

  // ── Wall-editing preferences ───────────────────────────────────────────
  // Persist device-local + emitConfig so the sidebar checkbox re-renders.
  // Deliberately NO save(): these are not store state, so they must never
  // dirty the config, sync to HA, or push an undo snapshot.
  setWallAngleSnap(on: boolean): void {
    this.wallAngleSnap = on; writeWallPref(WALL_PREF_ANGLE, on); this.emitConfig();
  }
  setWallGridSnap(on: boolean): void {
    this.wallGridSnap = on; writeWallPref(WALL_PREF_GRID, on); this.emitConfig();
  }
  setWallWeld(on: boolean): void {
    this.wallWeld = on; writeWallPref(WALL_PREF_WELD, on); this.emitConfig();
  }

  // Keyboard-shortcut master switch (same device-local, no-save discipline).
  // OFF disables every PLAIN-key binding in canvas-2d._onKey — the ones that can
  // fire when focus quietly falls back to <body> in the middle of a typing
  // session (user-reported: "tool selection still keeps inadvertently happening
  // when typing"). Modifier combos, Escape, Enter and the Space pan-hold live on.
  setHotkeysEnabled(on: boolean): void {
    this.hotkeysEnabled = on; writeWallPref(HOTKEY_PREF, on); this.emitConfig();
  }

  // Per-action key overrides for the plain-key bindings (device-local, same
  // no-save discipline as the master switch — never the Store, so rebinding
  // costs nothing in HA sync / undo). Absent action = shipped default; an
  // explicit null = that binding is DISABLED. See src/keybinds.ts for the
  // catalog and for why undo/redo/Escape/Enter/Space stay hard-coded.
  setKeybind(action: KeybindAction, key: string | null): void {
    this.keybinds = { ...this.keybinds, [action]: key };
    saveKeybinds(this.keybinds);
    this.emitConfig();
  }

  resetKeybinds(): void {
    this.keybinds = {};
    saveKeybinds(this.keybinds);
    this.emitConfig();
  }

  // Toggle whatever entity is bound — chooses the correct domain service
  // based on the entity_id, so a "switch" fixture wired to a light entity
  // calls light.toggle (not switch.toggle, which would 404).
  toggleEntity(entity_id: string | null | undefined): void {
    if (this.uiMode === 'view') return;  // visualization only — no control
    if (!this.hass || !entity_id) return;
    const call = toggleServiceFor(entity_id, this.hass.states?.[entity_id]?.state ?? null);
    if (!call) return;   // read-only domain (binary_sensor / sensor / event / …) — nothing to toggle
    // Fire-and-forget; a rejected service call (entity gone, service missing)
    // must never surface as an unhandled rejection.
    try {
      const pr = this.hass.callService(call.domain, call.service, { entity_id }) as unknown;
      if (pr && typeof (pr as Promise<unknown>).catch === 'function') {
        (pr as Promise<unknown>).catch(err => console.warn(`${call.domain}.${call.service} failed:`, err));
      }
    } catch (err) { console.warn(`${call.domain}.${call.service} failed:`, err); }
  }

  // Effective state for an interactive item (light / switch / door / window /
  // furniture): the SINGLE resolver every render + interaction consumer routes
  // through. Bound → the live HA state (exactly today's semantics). Unbound but
  // carrying a `localState` → a synthetic envelope so the panel renders the
  // locally-set state without any HA entity. Unbound + no localState → null
  // (unconfigured, renders inert). Once an entity is bound the localState is
  // inert (bound wins) but is kept, so unbinding returns to the last local state.
  effectiveState(item: { entity_id?: string | null; localState?: string; logic?: Light['logic'] }): HassState | null {
    // Logical-state light (batch DC-B): derive a synthetic on/color/flash from a
    // rule over ANY entity's raw state. Takes precedence over entity_id/localState
    // (a logic light is derived by definition). Same synthetic-envelope idiom the
    // renderer's itemState mirrors, so both views resolve identically.
    if (item.logic?.entityId) {
      const raw = this.hass?.states?.[item.logic.entityId]?.state ?? null;
      return logicLightState(item.logic, raw) as HassState;
    }
    if (item.entity_id) return this.hass?.states?.[item.entity_id] ?? null;
    if (item.localState) return { state: item.localState, attributes: {}, entity_id: '' } as HassState;
    return null;
  }

  // Toggle an interactive item. Bound → toggle the HA entity (correct domain,
  // as toggleEntity). Unbound → flip the item's local control state ('on'↔'off';
  // 'playing' counts as on) so an object without an HA binding can still be
  // controlled from the panel. Local toggles emitConfig (so 3D dirty keys that
  // hash configRev rebuild) and save() — but save() no-ops outside edit mode, so
  // a kiosk device's local toggles are SESSION-ONLY (never written back to HA or
  // even localStorage). View mode makes no changes at all.
  toggleItem(item: { entity_id?: string | null; localState?: string; logic?: Light['logic'];
                     kind?: string; id?: string }): void {
    if (this.uiMode === 'view') return;  // visualization only — no control
    // Logical-state lights are READ-ONLY computed displays — clicking one must not
    // toggle anything (its state is derived; see effectiveState). No-op here so
    // every click path (2D, 3D, kiosk) inherits the guard.
    if (item.logic?.entityId) return;
    // USER-TOGGLE IMMUNITY. toggleItem is reached ONLY from user paths (2D
    // click-vs-drag + kiosk click, 3D raycast, and the sidebar/fixture helpers
    // triggerSiren / acknowledgeAlertBeacon — audited), so any flip landing here
    // is a deliberate human action: an avatar must never undo a deliberate user
    // action while the user is still around to notice — the hour rule resumes
    // after the immunity window (user-reported 2026-08-09: firepit relit by a
    // roamer). Deliberately NOT stamped in avatarToggleItem (an avatar flip must
    // not self-immunize; the per-item/per-rig cooldowns own avatar pacing).
    // Runtime-only, never persisted; pruned opportunistically below.
    if (item.id) this._stampUserToggle(item.id);
    if (item.entity_id) { this.toggleEntity(item.entity_id); return; }
    // A TOILET is not a sustained state — it is a ~4 s FLUSH ONE-SHOT. An unbound
    // click sets localState 'on' (the rising edge the renderer's _advanceToilets
    // detects) and a timer clears it back to 'off'. Deliberately session-only:
    // NEITHER write calls save(), so the store never records a half-flushed
    // toilet, no undo snapshot is pushed, and nothing syncs to HA — emitConfig
    // alone drives the 3D rebuild + 2D repaint. Re-clicking mid-flush is a no-op
    // (the timer owns the window) rather than an early cancel.
    if (item.kind === 'toilet') {
      const key = item.id ?? '';
      // In-flight is tracked by the RUNTIME timer, never by the (persistable)
      // localState: a save() landing mid-flush can write 'on' into the store,
      // and gating on localState then left a reloaded toilet un-flushable
      // forever. A stored 'on' with no timer is stale → flushable.
      if (this._toiletFlushTimers[key]) return;   // re-click mid-flush: no-op
      const startFlush = (): void => {
        item.localState = 'on';
        this.emitConfig();
        this._toiletFlushTimers[key] = setTimeout(() => {
          delete this._toiletFlushTimers[key];
          item.localState = 'off';
          this.emitConfig();
        }, TOILET_FLUSH_MS);
      };
      if (item.localState === 'on') {
        // Stale persisted 'on': drop to 'off' first so the renderer sees a real
        // RISING edge, then start the flush a few frames later.
        item.localState = 'off';
        this.emitConfig();
        this._toiletFlushTimers[key] = setTimeout(() => {
          delete this._toiletFlushTimers[key];
          startFlush();
        }, 80);
        return;
      }
      startFlush();
      return;
    }
    const on = item.localState === 'on' || item.localState === 'playing';
    item.localState = on ? 'off' : 'on';
    this.save();        // no-op outside edit → kiosk local toggles are session-only
    this.emitConfig();  // bumps configRev → 3D dirty keys rebuild; sidebar re-renders
  }
  // Pending unbound-toilet flush resets (runtime-only, keyed by fixture id).
  private _toiletFlushTimers: Record<string, ReturnType<typeof setTimeout>> = {};

  // Last USER toggle per item id (performance.now() ms). Runtime-only, NEVER
  // persisted (it must not ride the store, undo, or export) and pruned
  // opportunistically here — the map only ever holds items the user touched, so
  // it stays tiny, and a stale entry is harmless once past the window.
  private _userToggleAt: Record<string, number> = {};

  private _stampUserToggle(id: string): void {
    const now = performance.now();
    for (const k in this._userToggleAt) {
      if (now - this._userToggleAt[k] >= USER_TOGGLE_IMMUNITY_MS) delete this._userToggleAt[k];
    }
    this._userToggleAt[id] = now;
  }

  // THE one place the user-toggle-immunity rule lives: may the avatar-interaction
  // system act on this item right now? False while the item is inside the
  // USER_TOGGLE_IMMUNITY_MS window after a user flipped it. three-view calls this
  // when building ActivityContext.interactive, so an immune item simply is not
  // offered to the goal picker; the list is rebuilt every tick, so the item
  // returns on its own once the window lapses (no event, no invalidation).
  avatarMayActuate(itemId: string): boolean {
    const at = this._userToggleAt[itemId];
    if (at == null) return true;
    return (performance.now() - at) >= USER_TOGGLE_IMMUNITY_MS;
  }

  // Session-only actuation by a SYNTHETIC avatar (an `ai` presence/demo rig or a
  // `roam` roamer) that walked up to an UNBOUND interactive device and "used" it.
  // Flips localState IN MEMORY (same on↔off semantics as toggleItem's unbound
  // branch; 'playing' counts as on) + emitConfig so the 2D/3D scene reacts, but
  // deliberately NEVER save(): avatar antics must not dirty the store, sync to
  // HA, or push an undo snapshot (undo/redo snapshots on real edits + save(),
  // never on emitConfig). Two HARD rules: (1) refuses BOUND items — a device
  // wired to an entity mirrors reality, so avatars only THINK about it (see the
  // status-contemplation bubble tier); (2) refuses computed logic lights
  // (read-only displays). Gated off entirely when avatarInteractions === false.
  // Runs in every UI mode (kiosk/view display avatars too) — it's harmless
  // because it never persists.
  avatarToggleItem(item: { entity_id?: string | null; localState?: string; logic?: Light['logic'] }): void {
    if (this.store.avatarInteractions === false) return;   // feature disabled in settings
    if (item.entity_id) return;                            // bound → avatars never actuate a real device
    if (item.logic?.entityId) return;                      // computed display → read-only
    const on = item.localState === 'on' || item.localState === 'playing';
    item.localState = on ? 'off' : 'on';
    this.emitConfig();  // configRev → dirty-key rebuild + sidebar re-render. NO save() — antics never persist.
  }

  // Resolve a door's lock glyph state: bound lock.* entity wins (normalized to
  // the full HA vocabulary — locked/unlocked/jammed/locking/unlocking/opening/
  // open/unavailable, else undefined); else the unbound local flag.
  doorLockState(door: { lockEntity?: string | null; lockLocalState?: 'locked' | 'unlocked' }): LockGlyphState {
    if (door.lockEntity) {
      return normalizeLockState(this.hass?.states?.[door.lockEntity]?.state);
    }
    return door.lockLocalState;
  }

  // Toggle a door's lock. Bound → lock.lock / lock.unlock (fire-and-forget).
  // Unbound → flip lockLocalState (session-only in kiosk, like toggleItem).
  // View mode refuses. Display-only doors refuse (single enforcement point —
  // covers the 2D padlock, 3D deadbolt, and sidebar-badge click paths at once,
  // in EVERY ui mode incl. kiosk/edit). Currently-locked → unlock; else → lock.
  toggleDoorLock(door: { lockEntity?: string | null; lockLocalState?: 'locked' | 'unlocked'; lockControl?: 'full' | 'display' }): void {
    if (this.uiMode === 'view' || door.lockControl === 'display') return;
    const locked = this.doorLockState(door) === 'locked';
    if (door.lockEntity) {
      if (!this.hass) return;
      try {
        void Promise.resolve(
          this.hass.callService('lock', locked ? 'unlock' : 'lock', { entity_id: door.lockEntity }),
        ).catch(() => { /* ignore */ });
      } catch { /* ignore */ }
      return;
    }
    door.lockLocalState = locked ? 'unlocked' : 'locked';
    this.save();        // no-op outside edit → kiosk lock toggles are session-only
    this.emitConfig();  // configRev → _keyDoors rebuild (unbound state) + sidebar re-render
  }

  // Resolve a window's curtain openness the same way both renderers do:
  // 0 = CLOSED (fabric covering the glass), 1 = OPEN (gathered aside). Bound
  // entity → doorOpenFraction (a cover.* position interpolates; binary_sensor /
  // switch 'on' → 1); unbound → the curtainPos slider. Mirrors the renderer's
  // private `_resolveCurtainFrac` — the ONE openness rule, so the 2D tick, the
  // 3D drape and this toggle can never disagree about which way "open" is.
  curtainFraction(w: WindowType): number {
    const c = w.curtain;
    if (!c) return 1;
    if (c.entityId) return doorOpenFraction(this.hass?.states?.[c.entityId] ?? null);
    return Math.max(0, Math.min(1, (w.curtainPos ?? 0) / 100));
  }

  // Open / close a window's curtains. View mode refuses (kiosk fires — save()
  // already no-ops outside edit, so a kiosk flip is session-only, exactly like
  // toggleDoorLock). Bound cover.* is STATE-PICKED, never a blind toggle (the
  // valve / siren precedent): a mostly-open drape closes, otherwise it opens —
  // so a half-position cover always resolves to the intent the user can see.
  // A bound switch.* is an ordinary domain toggle; a bound binary_sensor is a
  // read-only sensor of somebody else's curtain, so it is display-only.
  // Unbound → flip curtainPos between the two extremes (configRev already
  // reaches _keyDoors, and the renderer's _curtainBlend eases the change).
  toggleCurtain(w: WindowType): void {
    if (this.uiMode === 'view') return;
    const c = w.curtain;
    if (!c) return;
    const frac = this.curtainFraction(w);
    const id = c.entityId;
    if (id) {
      const domain = id.split('.')[0];
      if (domain === 'binary_sensor') return;   // display-only reading
      if (!this.hass) return;
      try {
        if (domain === 'cover') {
          void Promise.resolve(
            this.hass.callService('cover', frac >= 0.5 ? 'close_cover' : 'open_cover',
                                  { entity_id: id }),
          ).catch(() => { /* ignore */ });
        } else {
          this.toggleEntity(id);                // switch.* (and anything else toggleable)
        }
      } catch { /* ignore */ }
      return;
    }
    w.curtainPos = frac >= 0.5 ? 0 : 100;
    this.save();        // no-op outside edit → kiosk curtain flips are session-only
    this.emitConfig();  // configRev → _keyDoors rebuild + sidebar slider re-render
  }

  // ── Generic action buttons (batch DC-B) ────────────────────────────────
  // Record a press transient (drives the 2D + 3D tactile animation). Pruned to
  // a small recent window. Runtime-only — mirrors doorbellRings.
  private _pushActionPress(id: string): void {
    const now = performance.now();
    this.actionPressFx.push({ id, at: now });
    this.actionPressFx = this.actionPressFx.filter(r => now - r.at < 900);
    if (this.actionPressFx.length > 12) this.actionPressFx.splice(0, this.actionPressFx.length - 12);
  }

  // Fire an action button's configured HA service (research §2.1 dispatch table).
  // Fire-and-forget, try/catch — a bad service_data errors at call time in HA, it
  // never throws into the RAF/click path. View mode refuses (matches every
  // interactive fixture); kiosk fires (the whole point of a control kiosk — like
  // alarm/lock/robot, "no write-back" refers to Diorama's OWN store, not HA
  // services). `confirm` → a browser confirm() before firing. Unbound / no target
  // → still animate (the actionPressFx transient) so a standalone button reacts.
  // No save()/emitConfig — pressing mutates no persisted fixture state.
  fireAction(btn: ActionButton, skipConfirm = false): void {
    if (this.uiMode === 'view') return;
    if (btn.confirm && !skipConfirm) {
      try { if (!confirm(`Fire "${btn.label || 'action'}"?`)) return; } catch { /* no window.confirm → proceed */ }
    }
    // Per-button double-fire cooldown (~500 ms). The 700 ms synthetic-click
    // de-dupe (touch→click gotcha) only covers the 2D canvas click layer; the
    // 3D raycast, the sidebar Test button, and 2D clicks are SEPARATE paths that
    // can each dispatch the same button in quick succession. This is the single
    // choke point that makes one physical press = one service call regardless of
    // path. Set only once we're committed to firing (a cancelled confirm never
    // arms it). skipConfirm (Test-fire) still respects it — a rapid double Test
    // shouldn't double-dispatch either.
    const t = performance.now();
    if (t - (this._actionCooldownAt[btn.id] ?? -Infinity) < 500) return;
    this._actionCooldownAt[btn.id] = t;
    this._pushActionPress(btn.id);
    const kind = actionButtonKind(btn);
    const data = this._parseActionData(btn.serviceData);
    const svc = (domain: string, service: string, d?: Record<string, unknown>) => {
      if (!this.hass) return;
      try { void Promise.resolve(this.hass.callService(domain, service, d ?? {})).catch(() => { /* ignore */ }); }
      catch { /* ignore */ }
    };
    switch (kind) {
      case 'button_press':
        if (!btn.entity_id) break;
        svc(btn.entity_id.split('.')[0], 'press', { entity_id: btn.entity_id });
        break;
      case 'scene':
        if (!btn.entity_id) break;
        svc('scene', 'turn_on', { entity_id: btn.entity_id, ...data });
        break;
      case 'script':
        if (!btn.entity_id) break;
        svc('script', 'turn_on', { entity_id: btn.entity_id, ...data });
        break;
      case 'automation_trigger':
        if (!btn.entity_id) break;
        svc('automation', 'trigger', { entity_id: btn.entity_id, ...data });
        break;
      case 'toggle':
        if (!btn.entity_id) break;
        this.toggleEntity(btn.entity_id);   // domain-aware toggle + homeassistant.toggle fallback
        break;
      case 'custom':
        if (!btn.domain || !btn.service) break;
        svc(btn.domain, btn.service, { ...(btn.entity_id ? { entity_id: btn.entity_id } : {}), ...data });
        break;
    }
    // Unbound / no dispatch target: the standalone tactile pulse is the
    // actionPressFx transient pushed above. (This used to ALSO write
    // `btn.localState = 'on'` — a permanent, persisted flag nothing read.)
  }

  // Parse an ActionButton.serviceData JSON string into a flat data object.
  // Returns {} on empty/invalid (the fireAction paths tolerate that).
  private _parseActionData(raw?: string): Record<string, unknown> {
    if (!raw || !raw.trim()) return {};
    try { const o = JSON.parse(raw); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; }
    catch { return {}; }
  }

  // Whether the bound entity is something the LightConfig modal can handle.
  isLightEntity(entity_id: string | null | undefined): boolean {
    return !!entity_id && entity_id.startsWith('light.');
  }

  resetView(): void {
    this.viewCenter = null;
    this.zoom = 1;
    // Reset means RESET: drop the device-local saved 2D viewport too, so the
    // next reload starts from fit-to-canvas rather than resurrecting the pan
    // the user just discarded. Scoped to 2D on purpose — this only ever resets
    // `viewCenter`/`zoom`, the 3D camera is untouched, and the 3D writer would
    // re-save the (unchanged) live pose within its throttle window anyway. The
    // 3D "reset" affordance is the view bar's Iso button.
    if (this.viewPersist) saveView2d(browserViewStorage(), null);
    this.emitConfig();
  }

  // Translate ALL content on the current floor by (dx, dy) world mm. Used by the
  // floor-edge drag when the left / bottom boundary moves (so the plan stays
  // glued to the opposite edge). This is a FRAME change, not an individual item
  // edit, so LOCKED items translate too. Covers every placeable + bg / model3d
  // offsets + room anchors. Sensor zoneCaches are sensor-local so they ride
  // along for free. Geo landmarks are world-frame + shared across floors, so
  // they only translate for single-floor plans (a shared frame must not be
  // silently shifted by a per-floor origin edit on multi-floor plans).
  translateFloorContent(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    const f = this.floor();
    // Stored presence history is in absolute floor mm — move it with the plan.
    this._queuePresenceRemap(f.id, (x, y) => ({ x: x + dx, y: y + dy }));
    for (const w of f.walls) w.points = w.points.map(p => ({ x: p.x + dx, y: p.y + dy }));
    for (const it of f.furniture) { it.x += dx; it.y += dy; }
    for (const it of f.lights) { it.x += dx; it.y += dy; }
    for (const it of f.switches) { it.x += dx; it.y += dy; }
    for (const it of f.sensors) { it.x += dx; it.y += dy; }
    for (const it of f.motionSensors) { it.x += dx; it.y += dy; }
    for (const it of f.envSensors ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.bleProxies ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.alarmPanels ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.calendarPanels ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.thermostats ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.safetySensors ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.alertBeacons ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.robots ?? []) {
      it.x += dx; it.y += dy;
      // Vacuum map→plan calibration offset is a WORLD point (world = R·S·raw +
      // offset) — it must ride the frame change exactly as rotateFloorContent
      // rotates it. The mower's posOffset is a GPS trim DELTA (the fix moves
      // with the translated landmarks), so it stays put.
      if (it.kind !== 'mower' && (it.posOffsetX != null || it.posOffsetY != null
          || it.posRotDeg != null || it.posScale != null)) {
        it.posOffsetX = (it.posOffsetX ?? 0) + dx;
        it.posOffsetY = (it.posOffsetY ?? 0) + dy;
      }
    }
    for (const it of f.cameras ?? []) {
      it.x += dx; it.y += dy;
      // Ground-plane homography correspondences: the PLAN side moves with the
      // frame; the image-pixel side (u,v) is untouched.
      if (it.camCalib?.points) for (const pt of it.camCalib.points) { pt.x += dx; pt.y += dy; }
    }
    for (const it of f.projectors ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.valves ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.sprinklerZones ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.flagpoles ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.solarPanels ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.plugs ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.infoCards ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.actionButtons ?? []) { it.x += dx; it.y += dy; }
    for (const z of f.presenceZones ?? []) z.points = z.points.map(p => ({ x: p.x + dx, y: p.y + dy }));
    for (const g of f.groundAreas ?? []) {
      g.points = g.points.map(p => ({ x: p.x + dx, y: p.y + dy }));
      if (g.path) g.path.centerline = g.path.centerline.map(p => ({ x: p.x + dx, y: p.y + dy }));
    }
    for (const pl of f.pools ?? []) pl.points = pl.points.map(p => ({ x: p.x + dx, y: p.y + dy }));
    for (const vd of f.voidAreas ?? []) vd.points = vd.points.map(p => ({ x: p.x + dx, y: p.y + dy }));
    // Rulers: translate free-point ends only (object-anchored ends track their
    // item, which just moved by the same delta).
    for (const rl of f.rulers ?? []) {
      if (rl.a.kind === 'point') { rl.a.x += dx; rl.a.y += dy; }
      if (rl.b.kind === 'point') { rl.b.x += dx; rl.b.y += dy; }
    }
    for (const it of f.doors ?? []) { it.x += dx; it.y += dy; }
    for (const it of f.windows ?? []) { it.x += dx; it.y += dy; }
    for (const rm of f.rooms ?? []) { rm.anchor.x += dx; rm.anchor.y += dy; }
    if (f.bg) { f.bg.x += dx; f.bg.y += dy; }
    if (f.model3d) { f.model3d.x += dx; f.model3d.y += dy; }
    if (this.store.floors.length === 1 && this.store.geo?.landmarks) {
      for (const lm of this.store.geo.landmarks) { lm.x += dx; lm.y += dy; }
    }
  }

  // Rotate the ENTIRE current floor's content by `phiDeg` degrees screen-CW
  // about the floor centre (f.w/2, f.d/2) — a one-shot DATA mutation (exactly
  // like translateFloorContent, and it MUST mirror that method's item coverage)
  // so the new orientation is permanent in both 2D and 3D with zero rendering
  // changes, and each call is ONE undo step (save() snapshots the prior JSON).
  // This is how "set a new default top" works: pick the increment, click, done.
  //
  // Conventions (locked in test-pages/plan-rotate-test.html):
  //  • Positions rotate through rotPointDeg (screen-CW). Heading/rotation fields
  //    all use the screen-CW "0 = +Y world" convention, so they get += phiDeg.
  //  • mmWave Sensor.heading is NOT touched — it lives in HA firmware numbers
  //    (number.<slug>_mount_angle), which Diorama syncs but does not own; only
  //    the sensor POSITION rotates. MotionSensor.heading IS Diorama-owned → +=.
  //  • LOCKED items rotate too (a frame change, like translateFloorContent).
  //  • Per-sensor zone/object caches are sensor-LOCAL coords → untouched.
  //  • The vacuum map calibration (world = R(posRotDeg)·S·raw + offset, where
  //    posRotDeg is a STANDARD CCW rotation) is re-derived so a projected raw
  //    point lands at its rotated image: posRotDeg −= phiDeg and the offset
  //    (a world point) rotates through rotPointDeg.
  //  • Compass/geo north bearings (° CW from true north that plan +Y faces)
  //    get −= phiDeg so the needle keeps pointing at true north as the content
  //    turns under it; single-floor geo landmarks also rotate (multi-floor
  //    leaves the shared world-frame geo alone, per the translateFloorContent
  //    precedent, bumping only the manual bearing).
  //  • After rotating, the floor rect only ever GROWS (grid-rounded) to keep the
  //    rotated bbox inside — never shrinks, so +φ then −φ can't ratchet growth.
  rotateFloorContent(phiDeg: number): void {
    if (this.uiMode !== 'edit') return;              // edit-only, like translateFloorContent's callers
    const phi = ((phiDeg % 360) + 360) % 360;
    if (phi === 0) return;
    const f = this.floor();
    const cx = f.w / 2, cy = f.d / 2;
    const rot = (it: { x: number; y: number }) => {
      const p = rotPointDeg(it.x, it.y, cx, cy, phi);
      it.x = p.x; it.y = p.y;
    };
    // Bump a screen-CW heading/rotation field (0 = +Y world) by +phi, normalized.
    const norm = (d: number) => ((d % 360) + 360) % 360;
    const bump = (it: { rotation?: number }) => { it.rotation = norm((it.rotation ?? 0) + phi); };
    // Stored presence history is in absolute floor mm — rotate it with the plan
    // (queued BEFORE the grow-translate below so the transforms compose in order).
    this._queuePresenceRemap(f.id, (x, y) => rotPointDeg(x, y, cx, cy, phi));

    for (const w of f.walls) w.points = w.points.map(p => rotPointDeg(p.x, p.y, cx, cy, phi));
    for (const it of f.furniture) { rot(it); bump(it); }
    for (const it of f.lights) { rot(it); bump(it); }   // Light.tilt (elevation) is unaffected by a yaw
    for (const it of f.switches) { rot(it); bump(it); }
    for (const it of f.sensors) rot(it);                // mmWave heading owned by firmware — position only
    for (const it of f.motionSensors) { rot(it); it.heading = norm((it.heading ?? 0) + phi); }
    for (const it of f.envSensors ?? []) rot(it);       // env chips carry no heading
    for (const it of f.bleProxies ?? []) rot(it);       // omnidirectional antenna
    for (const it of f.alarmPanels ?? []) { rot(it); bump(it); }
    for (const it of f.calendarPanels ?? []) { rot(it); bump(it); }
    for (const it of f.thermostats ?? []) { rot(it); bump(it); }
    for (const it of f.safetySensors ?? []) rot(it);    // ceiling puck, no heading
    for (const it of f.alertBeacons ?? []) rot(it);     // ceiling puck, no heading
    for (const it of f.robots ?? []) {
      rot(it);                                          // dock position
      bump(it);                                         // dock orientation (screen-CW, 0 = +Y)
      if (it.kind === 'mower') {
        // Mower GPS trim is a world-mm DELTA added to the projected fix, not a
        // world point — rotate it as a VECTOR (about the origin): with landmarks
        // rotated (single-floor), plan' = Rφ(plan−c)+c, so the trimmed target
        // Rφ(plan+trim−c)+c = plan' + Rφ·trim. Multi-floor no static trim can
        // be exact (the fix itself doesn't rotate) — this is the best effort.
        // posRotDeg/posScale are vacuum-only fields, untouched here.
        if (it.posOffsetX != null || it.posOffsetY != null) {
          const off = rotPointDeg(it.posOffsetX ?? 0, it.posOffsetY ?? 0, 0, 0, phi);
          it.posOffsetX = off.x; it.posOffsetY = off.y;
        }
      } else if (it.posOffsetX != null || it.posOffsetY != null || it.posRotDeg != null || it.posScale != null) {
        // Vacuum map→plan calibration: keep a projected raw point on its rotated
        // image. offset is a world point → rotate it; posRotDeg is CCW → subtract.
        const off = rotPointDeg(it.posOffsetX ?? 0, it.posOffsetY ?? 0, cx, cy, phi);
        it.posOffsetX = off.x; it.posOffsetY = off.y;
        it.posRotDeg = norm((it.posRotDeg ?? 0) - phi);
      }
    }
    for (const it of f.cameras ?? []) {
      rot(it); bump(it);
      // Ground-plane homography correspondences: rotate the PLAN side (x,y);
      // the image-pixel side (u,v) is untouched.
      if (it.camCalib?.points) for (const pt of it.camCalib.points) { const p = rotPointDeg(pt.x, pt.y, cx, cy, phi); pt.x = p.x; pt.y = p.y; }
    }
    for (const it of f.projectors ?? []) { rot(it); bump(it); }
    for (const it of f.valves ?? []) { rot(it); bump(it); }
    for (const it of f.sprinklerZones ?? []) { rot(it); bump(it); }
    for (const it of f.flagpoles ?? []) rot(it);        // symmetric pole, no heading
    for (const it of f.solarPanels ?? []) { rot(it); bump(it); }   // base yaw is a repo-convention heading
    for (const it of f.plugs ?? []) { rot(it); bump(it); }
    for (const it of f.infoCards ?? []) { rot(it); bump(it); }
    for (const it of f.actionButtons ?? []) { rot(it); bump(it); }
    for (const z of f.presenceZones ?? []) z.points = z.points.map(p => rotPointDeg(p.x, p.y, cx, cy, phi));
    for (const g of f.groundAreas ?? []) {
      g.points = g.points.map(p => rotPointDeg(p.x, p.y, cx, cy, phi));
      if (g.path) { g.path.centerline = g.path.centerline.map(p => rotPointDeg(p.x, p.y, cx, cy, phi)); this.regenGroundAreaPath(g); }
    }
    for (const pl of f.pools ?? []) pl.points = pl.points.map(p => rotPointDeg(p.x, p.y, cx, cy, phi));
    for (const vd of f.voidAreas ?? []) vd.points = vd.points.map(p => rotPointDeg(p.x, p.y, cx, cy, phi));
    // Rulers: rotate free-point ends only (object ends track their item).
    for (const rl of f.rulers ?? []) {
      if (rl.a.kind === 'point') { const q = rotPointDeg(rl.a.x, rl.a.y, cx, cy, phi); rl.a.x = q.x; rl.a.y = q.y; }
      if (rl.b.kind === 'point') { const q = rotPointDeg(rl.b.x, rl.b.y, cx, cy, phi); rl.b.x = q.x; rl.b.y = q.y; }
    }
    for (const it of f.doors ?? []) { rot(it); it.rotation = norm((it.rotation ?? 0) + phi); }
    for (const it of f.windows ?? []) { rot(it); it.rotation = norm((it.rotation ?? 0) + phi); }
    for (const rm of f.rooms ?? []) { const p = rotPointDeg(rm.anchor.x, rm.anchor.y, cx, cy, phi); rm.anchor.x = p.x; rm.anchor.y = p.y; }
    if (f.bg) { rot(f.bg); f.bg.rotation = norm((f.bg.rotation ?? 0) + phi); }
    if (f.model3d) { rot(f.model3d); f.model3d.rotation = norm((f.model3d.rotation ?? 0) + phi); }

    // North bearings track true north through the turn (−= phi). geo landmarks
    // are a shared world-frame concept: rotate them only on a single-floor home
    // (translateFloorContent precedent); multi-floor bumps the bearing only.
    if (this.store.geo) {
      if (this.store.geo.northDeg != null) this.store.geo.northDeg = norm(this.store.geo.northDeg - phi);
      if (this.store.floors.length === 1 && this.store.geo.landmarks) {
        for (const lm of this.store.geo.landmarks) { const p = rotPointDeg(lm.x, lm.y, cx, cy, phi); lm.x = p.x; lm.y = p.y; }
      }
    }
    if (this.store.compass?.manualNorthDeg != null) {
      this.store.compass.manualNorthDeg = norm(this.store.compass.manualNorthDeg - phi);
    }

    // Grow the floor rect (never shrink) so the rotated content stays inside,
    // translating via the same delta math the floor-edge drag uses. When the
    // rotation doesn't overflow (the common case for a well-centred plan) this
    // is a no-op, so +φ then −φ round-trips positions exactly.
    const bbox = floorContentBbox(f);
    if (bbox) {
      const m = GRID_MM;
      const tx = Math.max(0, m - bbox.minX);
      const ty = Math.max(0, m - bbox.minY);
      if (tx > 0 || ty > 0) this.translateFloorContent(tx, ty);
      const b2 = floorContentBbox(f) ?? bbox;
      const needW = Math.ceil((b2.maxX + m) / GRID_MM) * GRID_MM;
      const needD = Math.ceil((b2.maxY + m) / GRID_MM) * GRID_MM;
      if (needW > f.w) f.w = needW;
      if (needD > f.d) f.d = needD;
    }

    this.save();          // one undo step; configRev bump drives every 3D dirty key
    this.emitConfig();
  }

  // ── Floor management ────────────────────────────────────────────────────
  switchFloor(id: string): void {
    this.store.currentFloorId = id;
    this.store.activeSensorId = null;
    this.activeMotionId = null;
    this.activeRoamerId = null;
    this.activeEnvId = null;
    this.activeBleId = null;
    this.activeAlarmId = null;
    this.activeCalendarId = null;
    this.activeThermoId = null;
    this.activeSafetyId = null;
    this.activeRobotId = null;
    this.activeCameraId = null;
    this.activeProjectorId = null;
    this.activeValveId = null;
    this.activeSprinklerId = null;
    this.activeFlagpoleId = null;
    this.activeSolarId = null;
    this.activePlugId = null;
    this.activeInfoId = null;
    this.activeActionId = null;
    this.activePZoneId = null;
    this.drawingPresenceZone = null;
    this.activeGroundAreaId = null;
    this.drawingGroundArea = null;
    this.activePoolId = null;
    this.drawingPath = null;
    this.drawingPoolArea = null;
    this.activeVoidAreaId = null;
    this.drawingVoidArea = null;
    this.activeRulerId = null;
    this.drawingRuler = null;
    this.pickingDimWalls = false;
    this.robotStates = {};   // positions are per-floor; recomputed on the new floor
    this.activeFurnitureId = null;
    // RETAIN pan/zoom across a same-config floor switch. Stacked stories share
    // one world-mm frame (the ghost-floor + 2D peek underlay both rely on
    // identical world coords landing at identical positions) — floors differ
    // only in rect SIZE — so the viewport stays meaningful and throwing it away
    // used to yank the user back to fit-to-canvas on every story change.
    // `viewCenter === null` (never panned) stays null: the fit-to-canvas default
    // self-adapts to the new rect. Safety guard: a centre far outside the NEW
    // floor's rect (a wildly different plan) falls back to the fit so the user
    // is never left staring at blank canvas. A different CONFIG genuinely is a
    // different plan — those paths (_applyLoadedStore) still reset.
    const nf = this.store.floors.find(x => x.id === id);
    if (this.viewCenter && (!nf || !_viewCenterFitsFloor(nf.w, nf.d, this.viewCenter.x, this.viewCenter.y))) {
      this.viewCenter = null;
      this.zoom = 1;
    }
    // Clear in-flight interactions + every per-floor transient latch (these
    // all reference ids / points on the OLD floor).
    this.drag = null;
    this.editZone = null;
    this.drawingWall = null;
    this.drawingExclusion = null;
    this.activeAlertBeaconId = null;
    this.selectedVertex = null;
    this.identifyFx = null;
    this.alignGuides = [];
    this.alignPool = null;
    this.placingRoomId = null;   // rooms are per-floor (geo landmarks are store-level — that latch stays)
    this.placingCamCalibId = null;
    this.pendingCamCalibUV = null;
    // Radar lerp slots of sensors on OTHER floors are no longer refreshed by
    // updateLerpGoals (current-floor only) — deactivate them so identity fusion
    // (which gathers every floor's radar targets) can't match a frozen phantom.
    this._deactivateOffFloorLerps();
    this.save({ undo: false });   // view state only — persisted, never an undo step
    this.emitConfig();
  }

  // Deactivate every mmWave lerp slot whose sensor is not on the current floor.
  private _deactivateOffFloorLerps(): void {
    const cur = new Set(this.floor().sensors.map(s => s.id));
    for (const f of this.store.floors) {
      if (f.id === this.store.currentFloorId) continue;
      for (const s of f.sensors) {
        if (cur.has(s.id)) continue;
        const lerp = this.lerpBy[s.id];
        if (lerp) for (const sl of lerp) sl.active = false;
      }
    }
  }

  saveFloorEdit(editingId: string | null, name: string, w: number, d: number): void {
    if (editingId) {
      const f = this.store.floors.find(x => x.id === editingId);
      if (f) { f.name = name; f.w = w; f.d = d; }
    } else {
      const id = newId('f');
      this.store.floors.push(repairFloor({ id, name, w, d }));
      this.switchFloor(id);   // clears the old floor's latches / selections
    }
    this.save();
    this.emitConfig();
  }

  // Move a floor up/down in the canonical Store.floors order (which every
  // consumer — sidebar list, topbar select, glass-house ghost stacking —
  // renders in). No-op at the array ends.
  moveFloor(id: string, dir: -1 | 1): void {
    const floors = this.store.floors;
    const i = floors.findIndex(f => f.id === id);
    if (i < 0) return;
    const j = i + dir;
    if (j < 0 || j >= floors.length) return;
    [floors[i], floors[j]] = [floors[j], floors[i]];
    this.save();
    this.emitConfig();
  }

  // Floors visible to the kiosk/view floor picker (and glass-house / BLE). A
  // disabled floor stays editable but drops out of the live views. Robust
  // fallback: if EVERY floor is disabled, return all — never an empty picker.
  enabledFloors(): Floor[] {
    const enabled = this.store.floors.filter(f => !f.disabled);
    return enabled.length ? enabled : this.store.floors;
  }

  // Toggle a floor's disabled flag. `disabled || undefined` so a cleared flag
  // doesn't persist. Does NOT auto-switch away from a disabled current floor in
  // edit mode — editing a disabled floor is the whole point.
  setFloorDisabled(id: string, disabled: boolean): void {
    const f = this.store.floors.find(x => x.id === id);
    if (!f) return;
    f.disabled = disabled || undefined;
    this.save();
    this.emitConfig();
  }

  // Cycle a floor's tri-state visibility: show → peek → hide → show.
  //  • show : neither flag (enabled, but not drawn when viewing other floors)
  //  • peek : peek2d=true, disabled cleared (enabled + 2D onion-skin underlay)
  //  • hide : disabled=true, peek2d cleared (today's fully-disabled behavior)
  // Invariant: peek2d and disabled are never both set. One undo step.
  cycleFloorVisibility(id: string): void {
    const f = this.store.floors.find(x => x.id === id);
    if (!f) return;
    if (f.disabled) {                 // hide → show
      f.disabled = undefined; f.peek2d = undefined;
    } else if (f.peek2d) {            // peek → hide
      f.peek2d = undefined; f.disabled = true;
    } else {                          // show → peek
      f.peek2d = true; f.disabled = undefined;
    }
    this.save();
    this.emitConfig();
  }

  deleteFloor(id: string): boolean {
    if (this.store.floors.length <= 1) return false;
    this.store.floors = this.store.floors.filter(f => f.id !== id);
    // Only when the deleted floor was on screen — and then as a real switch, or a
    // half-drawn wall / selection of the old floor lands on the new one.
    if (this.store.currentFloorId === id) this.switchFloor(this.store.floors[0].id);
    this.save();
    this.emitConfig();
    return true;
  }

  // ── Lerp tick (called from canvas RAF) ──────────────────────────────────
  updateLerpGoals(): void {
    if (!this.hass) return;
    const states = this.hass.states;
    const f = this.floor();
    for (const s of f.sensors) {
      if (!s.deviceSlug) continue;
      const d = this.discBy[s.id]; if (!d) continue;
      const lerp = this.lerpBy[s.id]; if (!lerp) continue;
      const push = (this.targetPushBy[s.id] ??= [0, 1, 2].map(() => ({
        lastAt: 0, prevX: 0, prevY: 0, seen: false, stamps: [] as number[],
      })));
      for (let i = 0; i < 3; i++) {
        const useAvg = !this.useRawTargets && !!d.avgX[i];
        const xId = useAvg ? d.avgX[i] : d.targets[i]?.x_id;
        const yId = useAvg ? d.avgY[i] : d.targets[i]?.y_id;
        const toMM = useAvg ? 1 : 10;
        const xyId = d.targets[i]?.xy_id;
        let x: number, y: number;
        if (xyId && !useAvg && !(s.separateXY && xId && yId)) {
          // One state = one radar frame, so X and Y always belong together.
          const v = parseTargetXY(states[xyId]?.state);
          if (!v) {
            lerp[i].active = false;
            push[i].seen = false; push[i].stamps.length = 0; push[i].lastAt = 0;
            continue;
          }
          x = s.mirrorRaw ? -v.x : v.x; y = v.y;
        } else {
          if (!xId || !yId) { lerp[i].active = false; continue; }
          x = this.stateMm(xId, toMM);
          y = this.stateMm(yId, toMM);
          if (isNaN(x) || isNaN(y)) { lerp[i].active = false; continue; }
        }
        let active: boolean;
        if (d.targetActive[i]) active = states[d.targetActive[i]!]?.state === 'on';
        else                   active = (x !== 0 || y !== 0);
        if (active) {
          if (!lerp[i].active) { lerp[i].cx = x; lerp[i].cy = y; lerp[i].vx = 0; lerp[i].vy = 0; }
          lerp[i].tx = x; lerp[i].ty = y; lerp[i].active = true;
          // Cadence observation: a raw pair distinct from the previous one is
          // one report from the device. Same-value repeats are NOT counted —
          // HA re-publishes unchanged states and counting those would report
          // the RAF rate, not the radar's.
          const st = push[i];
          if (!st.seen) { st.seen = true; st.prevX = x; st.prevY = y; st.lastAt = Date.now(); }
          else if (x !== st.prevX || y !== st.prevY) {
            st.prevX = x; st.prevY = y;
            const now = Date.now();
            st.lastAt = now;
            st.stamps.push(now);
            if (st.stamps.length > PUSH_STAMP_CAP) st.stamps.shift();
          }
        } else {
          lerp[i].active = false;
          const st = push[i];
          st.seen = false; st.stamps.length = 0; st.lastAt = 0;
        }
      }
    }
  }

  // THE per-frame simulation step. Every mounted view (each <diorama-canvas-2d>
  // RAF AND each <diorama-three-view> tick) calls this with its frame
  // timestamp; the planner computes dt from ITS OWN last-advanced time and
  // no-ops a repeat of the same timestamp. So a 3D-only Lovelace card still
  // steps radar targets + robots, and two 2D cards (or 2D + 3D) sharing one
  // planner no longer step the springs/robots twice per frame. dt is clamped
  // ≤ 0.1 s (tab resume / GC stall); the first call uses one 60 fps frame.
  // stepLerp / stepRobots stay public (tests drive them directly).
  private _lastAdvanceMs: number | null = null;
  // How many mounted 2D canvases are driving the simulation from their RAF.
  // <diorama-canvas-2d> increments this in connectedCallback and decrements it
  // in disconnectedCallback (clamped ≥ 0). While ≥ 1 the 2D RAF OWNS the
  // per-frame step and <diorama-three-view> does NOT call advanceFrame — so
  // there is exactly one stepper per planner. A 3D-only Lovelace card (0 2D
  // canvases) steps from its own tick. Runtime-only. Test harnesses that seed
  // `lerpBy` directly (no fake hass target entities) set this to 1 to stand in
  // for the always-mounted 2D canvas of the real app, so the 3D tick doesn't
  // re-derive (and deactivate) their hand-seeded slots via updateLerpGoals.
  stepperViews = 0;
  advanceFrame(nowMs: number): void {
    if (!isFinite(nowMs)) return;
    const last = this._lastAdvanceMs;
    if (last !== null && nowMs === last) return;          // same frame, another view
    // Two views on the same RAF frame get the SAME timestamp (the no-op above);
    // a view calling with an OLDER stamp than the last advance (a different
    // clock origin or a late callback) must not step backwards.
    if (last !== null && nowMs < last) return;
    const dt = last === null ? 0.016 : Math.min(0.1, (nowMs - last) / 1000);
    this._lastAdvanceMs = nowMs;
    this._lastFrameAt = Date.now();
    this.stepLerp(dt);
    this.stepRobots(dt);
  }

  stepLerp(dt: number): void {
    this.updateLerpGoals();
    // Critically damped spring toward the latest HA goal. HA pushes LD2450
    // coordinates at only a few Hz; the previous exponential ease made the
    // position surge right after every push and stall before the next, so
    // velocity pulsed at the HA update rate — the 3D walk cycle inherited
    // the lurch. The spring keeps velocity continuous across goal updates.
    // ω = 9 rad/s: ~0.6 s settle, trails a walking target by ~0.3 m.
    // Substep big frames (tab-switch resume, GC hiccup): one semi-implicit
    // Euler step at the caller's 0.1 s dt clamp puts ω·dt at 0.9, where the
    // velocity update coefficient (1 − 2ω·dt) goes negative and the spring
    // rings before settling. ω·h ≤ ~0.36 keeps it monotone.
    const w = 9;
    const steps = Math.max(1, Math.ceil(dt / 0.04));
    const h = dt / steps;
    for (const id of Object.keys(this.lerpBy)) {
      for (const sl of this.lerpBy[id]) {
        if (!sl.active) continue;
        for (let k = 0; k < steps; k++) {
          sl.vx += ((sl.tx - sl.cx) * w * w - 2 * w * sl.vx) * h;
          sl.vy += ((sl.ty - sl.cy) * w * w - 2 * w * sl.vy) * h;
          sl.cx += sl.vx * h;
          sl.cy += sl.vy * h;
        }
      }
    }
  }

  // ── Robot controller (vacuum / mower) ──────────────────────────────────────
  // MOVEMENT ARCHITECTURE: the controller lives HERE in the Planner (runtime-
  // only) and is advanced from the 2D RAF via stepRobots(dt), exactly like
  // stepLerp. `robotStates` is the single source of truth read by BOTH the 2D
  // canvas and the 3D renderer, so a robot moves consistently whether or not the
  // 3D view was ever opened. Steering is STRAIGHT-LINE with wall avoidance
  // (segment-vs-solid-wall-run intersection tests + goal re-pick on block), NOT
  // the renderer's full A* nav grid — a pragmatic single-source-of-truth choice
  // that keeps 2D and 3D consistent without duplicating the nav system. Visually
  // fine for a puck; documented shortcut.

  // Resolve the current activity string for a robot (used by the controller, the
  // 2D/3D LED visuals, and the sidebar badge). Bound → normalize the entity's
  // VacuumActivity / LawnMowerActivity state. Unbound → localState 'paused'
  // freezes; else the runtime demo phase (see stepRobots).
  robotActivity(r: RobotFixture): string {
    if (r.entity_id) {
      const s = this.hass?.states?.[r.entity_id]?.state ?? '';
      if (s === 'cleaning' || s === 'mowing') return s;
      if (s === 'on') return r.kind === 'mower' ? 'mowing' : 'cleaning';
      if (s === 'returning') return 'returning';
      if (s === 'docked') return 'docked';
      if (s === 'paused') return 'paused';
      if (s === 'error') return 'error';
      return 'idle';   // idle / off / unknown / unavailable
    }
    if (r.localState === 'paused') return 'paused';
    const dp = this.robotStates[r.id]?.demoPhase ?? 'dock';
    if (dp === 'run') return r.kind === 'mower' ? 'mowing' : 'cleaning';
    if (dp === 'return') return 'returning';
    return 'docked';
  }

  // Click handler. Bound → run/dock via the domain service (cleaning/mowing →
  // return/dock; else start). Unbound → flip the demo between running and
  // returning-to-dock (runtime). View mode: no-op.
  toggleRobot(r: RobotFixture): void {
    if (this.uiMode === 'view') return;
    if (r.entity_id) {
      const act = this.robotActivity(r);
      const working = act === 'cleaning' || act === 'mowing';
      try {
        if (r.kind === 'mower') {
          this.hass?.callService('lawn_mower', working ? 'dock' : 'start_mowing', { entity_id: r.entity_id });
        } else {
          this.hass?.callService('vacuum', working ? 'return_to_base' : 'start', { entity_id: r.entity_id });
        }
      } catch { /* fire-and-forget */ }
      return;
    }
    const rs = this.robotStates[r.id];
    if (!rs) return;
    if (rs.demoPhase === 'run') { rs.demoPhase = 'return'; }
    else { rs.demoPhase = 'run'; rs.demoTimer = 90 + Math.random() * 90; rs.goalTimer = 0; }
    this.emitConfig();
  }

  private _spawnRobot(r: RobotFixture): RobotState {
    // Desync multiple robots' demo cycles by hashing the id.
    let h = 0;
    for (let i = 0; i < r.id.length; i++) h = (h * 31 + r.id.charCodeAt(i)) & 0xffff;
    // A mower spawns PARKED IN its dock: seated `MOWER_DOCK_PARK_OFFSET_MM`
    // forward of the dock origin with its nose OUT of the opening (see
    // dockParkedHeading / dockParkedPoint — 2026-08-09). The vacuum keeps the
    // dock origin and heading 0 (its puck is round and the controller's golden
    // probes are pinned to that seed).
    const park = dockParkedPoint(r);
    return {
      x: park.x, y: park.y,
      heading: r.kind === 'mower' ? dockParkedHeading(r.rotation) : 0,
      phase: h % 100,
      activity: 'docked', led: robotLedColor('docked'),
      goalX: r.x, goalY: r.y,
      demoPhase: 'dock', demoTimer: 15 + (h % 60),   // start parked, then run
      wpIdx: 0, wpDir: 1, ellipseAng: (h % 628) / 100, goalTimer: 0, speed: 0,
    };
  }

  // Does the segment (x0,y0)→(x1,y1) cross a wall run this robot cannot drive
  // through on the current floor? Invisible walls (planning boundaries) are
  // passable; DOOR spans are gaps (so a robot drives through openings, and a
  // gate is how a mower leaves a fenced yard) but WINDOWS are solid — a sill is
  // not a doorway (see segCrossesSolidWall's `navSolids` note). Fences, hedges
  // and railings block exactly like house walls, matching the avatar nav
  // rasterizer.
  private _segCrossesWall(f: Floor, x0: number, y0: number, x1: number, y1: number): boolean {
    // Same semantics as geometry.segCrossesSolidWall, but the nav-solid runs
    // (wallCutsForSegment per segment — the expensive part) are precomputed
    // once per wall + opening geometry instead of on every probe.
    const solids = this._navSolidRuns(f);
    const p1 = { x: x0, y: y0 }, p2 = { x: x1, y: y1 };
    for (const s of solids) if (segmentsIntersect(p1, p2, s.a, s.b)) return true;
    return false;
  }

  private _navSolidCache = new Map<string, { key: string; runs: { a: Vec2; b: Vec2 }[] }>();
  private _navSolidRuns(f: Floor): { a: Vec2; b: Vec2 }[] {
    const doors = f.doors ?? [], windows = f.windows ?? [];
    const key = `${f.walls.length}|${wallsHash(f.walls)}|${doors.length}|${windows.length}|${openingsHash(doors, windows)}`;
    const hit = this._navSolidCache.get(f.id);
    if (hit && hit.key === key) return hit.runs;
    const runs: { a: Vec2; b: Vec2 }[] = [];
    for (const w of f.walls) {
      if (wallKind(w) === 'invisible') continue;
      const pts = w.points;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1) continue;
        const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
        const { navSolids } = wallCutsForSegment(a, b, doors, windows);
        for (const s of navSolids) {
          runs.push({
            a: { x: a.x + ux * s.t0, y: a.y + uy * s.t0 },
            b: { x: a.x + ux * s.t1, y: a.y + uy * s.t1 },
          });
        }
      }
    }
    this._navSolidCache.set(f.id, { key, runs });
    return runs;
  }

  // Closed wall loops (all loops, and the BUILDING subset that excludes fence /
  // hedge / railing loops) per floor, keyed on the wall-geometry hash — NOT
  // configRev (every emitConfig bumps that, and a live vertex drag mutates the
  // walls without one). Shared by roomHeatmap (every 2D frame while the layer is
  // on) and the mower containment / sweep code.
  private _wallLoopCache = new Map<string, { key: string; loops?: Vec2[][]; building?: Vec2[][]; wps?: Vec2[] }>();
  private _wallLoopEntry(f: Floor): { key: string; loops?: Vec2[][]; building?: Vec2[][]; wps?: Vec2[] } {
    const walls = f.walls ?? [];
    const key = `${walls.length}|${wallsHash(walls)}|${f.w}x${f.d}`;
    let e = this._wallLoopCache.get(f.id);
    if (!e || e.key !== key) { e = { key }; this._wallLoopCache.set(f.id, e); }
    return e;
  }
  wallLoops(f: Floor): Vec2[][] {
    const e = this._wallLoopEntry(f);
    return e.loops ??= closedWallLoops(f.walls ?? []);
  }

  // ── Mower outdoor containment ─────────────────────────────────────────────
  // BUILDING interiors on this floor — where a mower must never drive. Fence /
  // hedge / railing loops are deliberately NOT interiors (a fenced yard is lawn);
  // they still block as solid runs through _segCrossesWall, so the fence contains
  // the mower and a GATE is the only way across. Cached per (floor, configRev).
  private _buildingLoops(f: Floor): Vec2[][] {
    const e = this._wallLoopEntry(f);
    return e.building ??= buildingWallLoops(f.walls);
  }

  // Would moving from `prev` to `next` put the mower somewhere it may not be?
  // Two independent tests, because they catch different failures:
  //   • the END POINT inside a building loop — catches a walk-in through an
  //     INVISIBLE wall (passable to the segment test by design) or a rig that
  //     drifts in around a wall end;
  //   • the STEP SEGMENT crossing a nav-solid run — catches driving through the
  //     wall itself, including at speeds where one step spans it.
  // `wasInside` forgives a mower that already IS indoors (dock placed inside the
  // house, or a plan edited under it): it may keep moving — the escape bearing
  // aims it out — but still may not cross a wall, so it leaves through a door.
  private _mowerStepLegal(f: Floor, loops: Vec2[][], wasInside: boolean,
                          px: number, py: number, nx: number, ny: number): boolean {
    if (!wasInside && pointInAnyLoop(loops, nx, ny)) return false;
    return !this._segCrossesWall(f, px, py, nx, ny);
  }

  // Is the straight probe of `lookaheadMm` along `heading` clear? The PREDICTIVE
  // half of the guard: a violation seen this far ahead starts the escape arc
  // while the mower still has room to turn (a bounded-yaw vehicle that waits
  // until the step itself is illegal can only stop, not steer).
  private _mowerHeadingClear(f: Floor, loops: Vec2[][], wasInside: boolean,
                             x: number, y: number, heading: number): boolean {
    const R = MOWER_CONTAINMENT.lookaheadMm;
    const ex = x + Math.cos(heading) * R, ey = y + Math.sin(heading) * R;
    return this._mowerStepLegal(f, loops, wasInside, x, y, ex, ey);
  }

  // Smallest deflection from the current heading whose forward probe is open.
  // The fan is ordered by |offset| (left before right on a tie), so the mower
  // grazes ALONG an obstacle rather than veering off it, and it is a fixed table
  // — deterministic, no Math.random in a per-frame path. Nothing open anywhere →
  // reverse bearing, which the caller can only ever approach at the bounded yaw
  // rate (it never teleports the mower around).
  private _mowerEscapeHeading(f: Floor, loops: Vec2[][], wasInside: boolean,
                              x: number, y: number, heading: number): number {
    for (const deg of MOWER_CONTAINMENT.escapeFanDeg) {
      const h = wrapAngle(heading + deg * Math.PI / 180);
      if (this._mowerHeadingClear(f, loops, wasInside, x, y, h)) return h;
    }
    return wrapAngle(heading + Math.PI);
  }

  // ONE guarded bicycle step. Every mower advance goes through this — sweep,
  // ellipse, dock return and the GPS carrot chase alike — so there is a single
  // place the containment invariant is enforced.
  //   1. take the ordinary step toward the target; commit it when the step is
  //      legal AND the road ahead stays clear;
  //   2. else re-take the step from the SAME start toward the escape bearing —
  //      the mower keeps rolling, it just turns (bounded yaw, so the path stays
  //      continuous: no jump, no pivot-in-place);
  //   3. else hold position, brake, and keep turning the wheel toward the escape
  //      bearing. Yaw rate uses the min-speed turn rate, the same discipline the
  //      shipped GPS station-keeping and dock-parking branches already use, so a
  //      mower nosed into a corner works its way back out instead of deadlocking.
  private _mowerAdvance(bs: BicycleState, tx: number, ty: number, dt: number,
                        f: Floor, loops: Vec2[][],
                        opts?: { maxSpeed?: number; stop?: boolean }): void {
    const K = MOWER_KINEMATICS;
    const px = bs.x, py = bs.y, ph = bs.heading, pv = bs.speed;
    const wasInside = pointInAnyLoop(loops, px, py);
    stepBicycle(bs, tx, ty, dt, opts);
    if (this._mowerStepLegal(f, loops, wasInside, px, py, bs.x, bs.y) &&
        this._mowerHeadingClear(f, loops, wasInside, bs.x, bs.y, bs.heading)) return;

    const esc = this._mowerEscapeHeading(f, loops, wasInside, px, py, ph);
    const probe = Math.max(MOWER_CONTAINMENT.lookaheadMm, 2 * K.turnRadiusMm + 1);
    bs.x = px; bs.y = py; bs.heading = ph; bs.speed = pv;
    stepBicycle(bs, px + Math.cos(esc) * probe, py + Math.sin(esc) * probe, dt,
                { maxSpeed: opts?.maxSpeed });
    if (this._mowerStepLegal(f, loops, wasInside, px, py, bs.x, bs.y)) return;

    const h = Math.max(0, Math.min(0.2, dt));
    const wMax = Math.max(K.minSpeedMm, pv) / K.turnRadiusMm;
    const e = wrapAngle(esc - ph);
    bs.x = px; bs.y = py;
    bs.speed = Math.max(0, pv - K.accelMm * h);
    bs.heading = wrapAngle(ph + Math.max(-wMax * h, Math.min(wMax * h, K.steerGain * e * h)));
  }

  // Is this mower's DOCK UNREACHABLE — inside a room with no way in?
  //
  // Since the 2026-08-08 "garage exception" a dock INSIDE a building loop is no
  // longer user error: real mowers dock in garages, sheds and sunrooms, and
  // _stepMower makes the dock's own loop(s) mower-legal so it drives in through
  // the doorway (the wall-crossing check is separate and unchanged, so it can
  // only enter through a real opening). This predicate is the single place that
  // decides "the exception does not apply": a containing loop with NO door on
  // its boundary. It drives BOTH the sidebar warning and _stepMower's fallback
  // to the shipped park-outside behaviour, so the warning can never disagree
  // with what the controller does.
  //
  // Reachability heuristic: a door counts as a loop's entry when its SPAN CENTRE
  // (never the raw x/y — that is the HINGE) lies within
  // MOWER_CONTAINMENT.dockDoorReachMm of the loop's boundary. Gates are Doors,
  // so a fenced enclosure's gate counts too. KNOWN LIMITATION (accepted v1): an
  // interior door connecting the dock room only to ANOTHER forbidden room
  // false-passes this test — the mower still cannot reach the dock, but no
  // warning shows. A true answer needs door-graph reachability from outdoors.
  //
  // The scan itself lives in `_mowerDockDoors` so the warning and the DOORWAY
  // ROUTER (_mowerDoorWaypoint) share one definition of "this room's doors" by
  // construction — a door the router would steer through must be a door the
  // warning counts, and vice versa.
  private _mowerDockDoors(f: Floor, dockContainLoops: Vec2[][]): Door[] {
    if (!dockContainLoops.length) return [];
    return (f.doors ?? []).filter(d => {
      const c = doorSpanCenter(d);
      return dockContainLoops.some(lp => this._pointNearLoop(lp, c.x, c.y));
    });
  }

  // Loops of this floor that CONTAIN the point (the dock's own room(s)).
  private _dockContainLoops(f: Floor, x: number, y: number): Vec2[][] {
    return this._buildingLoops(f).filter(lp => pointInPolygon(x, y, lp));
  }

  private _mowerDockUnreachable(f: Floor, r: RobotFixture): boolean {
    const containing = this._dockContainLoops(f, r.x, r.y);
    if (!containing.length) return false;                 // outdoor dock: fine
    return this._mowerDockDoors(f, containing).length === 0;
  }

  // ── Doorway routing (2026-08-08) ──────────────────────────────────────────
  // Making the dock's room legal is not enough on its own: _mowerAdvance is a
  // GREEDY deflection steerer, so whenever the straight line from the mower to
  // the dock crosses the room boundary FAR from the door it grazes along the
  // outside wall and settles into a stable stall pocket — measured on an
  // adversarial fixture (door at the south end of the west run, dock in the far
  // NE corner, mower approaching from the NW) as a byte-identical deadlock at
  // 20000 steps for EVERY door width tried. Width was never the problem;
  // ALIGNMENT was. So the crossing is made explicit: when the mower and its
  // target are on opposite sides of the dock room, steer at a point just off the
  // doorway first, and only then at the target.
  //
  // Returns null when both points are on the SAME side — which is exactly the
  // phase transition: the moment the mower gets through the opening, its side
  // matches the target's and the caller's ordinary final leg takes over. No
  // extra controller state, no hysteresis, no latch to reset (a mower pushed
  // back out of the doorway simply re-acquires the waypoint).
  //
  // The door is picked NEAREST THE ANCHOR, which defaults to the DOCK and
  // deliberately not to the mower for the APPROACH-FROM-OUTSIDE case: a dock
  // sits by its own access door anyway, and a mower-relative pick would swap
  // between two doors as the mower rounds the building, oscillating the carrot.
  // Stable target > locally optimal target. The EXIT case — the mower is inside
  // the room this call is routing across — passes the MOWER's own position
  // instead (2026-08-09): you are in the room, so nearest-exit is the stable
  // pick, and a dock-anchored choice could aim at a far door, or at a door of a
  // different room entirely when the trapping room is not the dock's.
  private _mowerDoorWaypoint(f: Floor, containLoops: Vec2[][], doors: Door[],
                             dock: RobotFixture,
                             fromX: number, fromY: number,
                             toX: number, toY: number,
                             anchorX = dock.x, anchorY = dock.y): Vec2 | null {
    if (!doors.length) return null;
    const fromIn = pointInAnyLoop(containLoops, fromX, fromY);
    const toIn = pointInAnyLoop(containLoops, toX, toY);
    if (fromIn === toIn) return null;                     // same side: no crossing
    let door = doors[0], bd = Infinity;
    for (const d of doors) {
      const c = doorSpanCenter(d);
      const dist = Math.hypot(c.x - anchorX, c.y - anchorY);
      if (dist < bd) { bd = dist; door = d; }
    }
    const c = doorSpanCenter(door);
    // The span runs along the door's rotation; the two candidate stand-off
    // directions are its ±perpendicular. Pick the sign whose point lands on the
    // TO side (the bayProjectSign probe idiom — resolve by asking, never by
    // assuming which way "outside" is).
    const t = (door.rotation || 0) * Math.PI / 180;
    const nx = Math.sin(t), ny = Math.cos(t);             // ⟂ to (cos t, −sin t)
    for (const reach of [MOWER_CONTAINMENT.dockDoorWaypointMm, 300]) {
      for (const s of [1, -1]) {
        const px = c.x + nx * reach * s, py = c.y + ny * reach * s;
        if (px < 0 || py < 0 || px > f.w || py > f.d) continue;
        if (pointInAnyLoop(containLoops, px, py) === toIn) return { x: px, y: py };
      }
    }
    return { x: c.x, y: c.y };                            // tiny room: aim at the span itself
  }

  // Public API (sidebar warning + tests) — kept under its shipped name.
  mowerDockIndoors(r: RobotFixture): boolean {
    if (!r || r.kind !== 'mower') return false;
    const f = this.floor();
    if (!(f.robots ?? []).some(x => x.id === r.id)) return false;
    return this._mowerDockUnreachable(f, r);
  }

  // Min distance from (x, y) to a closed loop's boundary ≤ reach? Same edge walk
  // as nearestPointOutsideLoops (project onto each segment, clamp t).
  private _pointNearLoop(lp: Vec2[], x: number, y: number,
                         reach = MOWER_CONTAINMENT.dockDoorReachMm): boolean {
    for (let i = 0, n = lp.length; i < n; i++) {
      const a = lp[i], b = lp[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
      if (len2 < 1) continue;
      let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(a.x + t * dx - x, a.y + t * dy - y) <= reach) return true;
    }
    return false;
  }

  // Pick a random reachable goal inside the floor rect (straight line-of-sight
  // from the current position — no wall crossing). Falls back to the dock.
  private _pickVacuumGoal(r: RobotFixture, rs: RobotState, f: Floor): void {
    const m = 250;
    const w = Math.max(2 * m + 1, f.w), d = Math.max(2 * m + 1, f.d);
    for (let k = 0; k < 14; k++) {
      const gx = m + Math.random() * (w - 2 * m);
      const gy = m + Math.random() * (d - 2 * m);
      if (!this._segCrossesWall(f, rs.x, rs.y, gx, gy)) {
        rs.goalX = gx; rs.goalY = gy; rs.goalTimer = 4 + Math.random() * 4;
        return;
      }
    }
    rs.goalX = r.x; rs.goalY = r.y; rs.goalTimer = 4;
  }

  // Coarse outdoor sweep waypoints for a simulated mower: grid cells inside the
  // floor rect but OUTSIDE every closed wall loop, ordered boustrophedon. Cached
  // per (floor, configRev). Empty → the caller orbits an ellipse ring.
  private _mowerWaypoints(f: Floor): Vec2[] {
    // Row pitch = MOWER_ROW_MM (≥ 2·turn radius) so the car-like row-end U-turn
    // fits as one continuous arc; the along-row cell pitch keeps its default.
    // Cached on the wall-geometry hash + floor rect (see _wallLoopEntry).
    const e = this._wallLoopEntry(f);
    return e.wps ??= mowerSweepWaypoints(f.walls, f.w, f.d, 800, 300, MOWER_ROW_MM);
  }

  // GPS position for a bound mower (tracker attrs or a lat/lon sensor pair),
  // projected to plan mm via the fitted geo transform + a MANUAL trim
  // (posOffsetX/Y — the same two fields the vacuum's map calibration uses; the
  // sidebar "Align position" nudges write them) + boundary clamp. Null when no
  // GPS source, no calibration, or no numeric fix. `headingRad` from a tracker
  // `direction` attribute (compass °) mapped into the plan frame. `lat`/`lon` are
  // the raw fix, carried for the calibration readout (robotPosInfo).
  private _mowerGps(r: RobotFixture):
    { x: number; y: number; headingRad: number | null; lat: number; lon: number } | null {
    if (r.kind !== 'mower') return null;
    const fit = this.geoFit();
    if (!fit || fit.transform.quality === 'none') return null;
    let lat: number | null = null, lon: number | null = null, dirDeg: number | null = null;
    if (r.trackerEntity) {
      const a = this.hass?.states?.[r.trackerEntity]?.attributes as Record<string, unknown> | undefined;
      if (a && typeof a.latitude === 'number' && typeof a.longitude === 'number') {
        lat = a.latitude; lon = a.longitude;
        if (typeof a.direction === 'number') dirDeg = a.direction;
      }
    } else if (r.latEntity && r.lonEntity) {
      const la = parseFloat(this.hass?.states?.[r.latEntity]?.state ?? '');
      const lo = parseFloat(this.hass?.states?.[r.lonEntity]?.state ?? '');
      if (isFinite(la) && isFinite(lo)) { lat = la; lon = lo; }
    }
    if (lat == null || lon == null) return null;
    const t = fit.transform;
    const proj = latLonToPlan(t, lat, lon);
    if (!proj) return null;
    // Manual trim FIRST, so the trimmed point is what the yard test + clamp see
    // (a nudge can push a fix past the boundary, and it should clamp like any
    // other out-of-yard position rather than escape the ring).
    const plan = { x: proj.x + (r.posOffsetX ?? 0), y: proj.y + (r.posOffsetY ?? 0) };
    const f = this.floor();
    const boundaryMm = this.geoBoundaryM() * 1000;
    const inYard = plan.x >= -boundaryMm && plan.x <= f.w + boundaryMm
                && plan.y >= -boundaryMm && plan.y <= f.d + boundaryMm;
    const pos = inYard ? plan : clampToBoundary(f.w, f.d, boundaryMm, plan.x, plan.y);
    let headingRad: number | null = null;
    if (dirDeg != null) {
      const B = dirDeg * Math.PI / 180;                  // compass ° of travel
      const east = Math.sin(B), north = Math.cos(B);
      const c = Math.cos(t.thetaRad), s = Math.sin(t.thetaRad);
      headingRad = Math.atan2(s * east + c * north, c * east - s * north);  // geo→plan, then atan2(dy,dx)
    }
    return { x: pos.x, y: pos.y, headingRad, lat, lon };
  }

  // One-click GPS trim solve — the mower twin of the vacuum's "Set dock as
  // reference". With the mower physically parked on its dock, the fix it reports
  // IS the dock, so the trim that makes the projection land on the placed dock is
  // simply (dock − raw projection). Deliberately re-projects the RAW lat/lon
  // (never `_mowerGps().x/y`, which already carries the old trim AND a boundary
  // clamp — solving against a clamped point would bake the clamp in). Refuses
  // (false, no mutation) outside edit mode, for a vacuum, without a geo fit, or
  // with no numeric fix. Owns its own save() + emitConfig() = ONE undo step.
  calibrateMowerToDock(r: RobotFixture): boolean {
    if (this.uiMode !== 'edit') return false;
    if (!r || r.kind !== 'mower') return false;
    const gps = this._mowerGps(r);        // also gates fit-quality + fix presence
    if (!gps) return false;
    const fit = this.geoFit();
    if (!fit || fit.transform.quality === 'none') return false;
    const proj = latLonToPlan(fit.transform, gps.lat, gps.lon);
    if (!proj || !isFinite(proj.x) || !isFinite(proj.y)) return false;
    r.posOffsetX = r.x - proj.x;
    r.posOffsetY = r.y - proj.y;
    this.save(); this.emitConfig();
    return true;
  }

  // LIVE vacuum position (#6): when a `posEntity` is bound and its
  // `vacuum_position` attribute parses, project the raw map units into plan world
  // mm via the calibration transform. `headingRad` comes from the raw map angle
  // when present (best-effort, same flip/rotation as the position); else null so
  // the controller derives heading from the motion vector. Null when unbound / no
  // entity / unparseable → the controller falls back to the simulated roam.
  private _vacuumLive(r: RobotFixture): { x: number; y: number; headingRad: number | null } | null {
    if (r.kind !== 'vacuum' || !r.posEntity) return null;
    const attrs = this.hass?.states?.[r.posEntity]?.attributes as Record<string, unknown> | undefined;
    const raw = parseVacuumPosition(attrs);
    if (!raw) return null;
    const w = vacuumRawToWorld(raw, r);
    const headingRad = raw.a != null && isFinite(raw.a) ? vacuumRawHeadingRad(raw.a, r) : null;
    return { x: w.x, y: w.y, headingRad };
  }

  // Calibration diagnostic: what the SOURCE reports for this robot and where
  // that lands on the plan. Runtime-only + cheap (one attribute read + the same
  // pure projection the controller uses), so the 2D RAF may call it per frame
  // for every robot with `showPosInfo`. Never throws: an unbound robot, a dead
  // entity or garbage attributes all fall through to the 'sim' branch, which
  // reports the controller's own pose (dock position when it has not spawned).
  robotPosInfo(r: RobotFixture): RobotPosInfo | null {
    if (!r) return null;
    if (r.kind !== 'mower') {
      const live = this._vacuumLive(r);
      if (live) {
        const raw = parseVacuumPosition(
          this.hass?.states?.[r.posEntity!]?.attributes as Record<string, unknown> | undefined);
        const rawText = raw
          ? `x=${raw.x.toFixed(0)} y=${raw.y.toFixed(0)}${raw.a != null ? ` a=${raw.a.toFixed(0)}°` : ''}`
          : '—';
        return {
          mode: 'live-map', rawText, worldX: live.x, worldY: live.y,
          headingDeg: live.headingRad != null ? live.headingRad * 180 / Math.PI : null,
        };
      }
    } else {
      const gps = this._mowerGps(r);
      if (gps) {
        return {
          mode: 'gps', rawText: `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}`,
          worldX: gps.x, worldY: gps.y,
          headingDeg: gps.headingRad != null ? gps.headingRad * 180 / Math.PI : null,
        };
      }
    }
    const rs = this.robotStates[r.id];
    return {
      mode: 'sim', rawText: '—',
      worldX: rs ? rs.x : r.x, worldY: rs ? rs.y : r.y,
      headingDeg: null,
    };
  }

  // Advance all robots on the current floor (called from the 2D RAF).
  stepRobots(dt: number): void {
    const f = this.floor();
    const robots = f.robots ?? [];
    if (robots.length === 0) {
      if (Object.keys(this.robotStates).length) this.robotStates = {};
      return;
    }
    const ids = new Set(robots.map(r => r.id));
    for (const k of Object.keys(this.robotStates)) if (!ids.has(k)) delete this.robotStates[k];

    for (const r of robots) {
      let rs = this.robotStates[r.id];
      if (!rs) { rs = this._spawnRobot(r); this.robotStates[r.id] = rs; }
      rs.phase += dt;   // always advance (LED breathing / blink)

      // Demo cycle for unbound robots (paused freezes it).
      if (!r.entity_id && r.localState !== 'paused') {
        rs.demoTimer -= dt;
        if (rs.demoPhase === 'run' && rs.demoTimer <= 0) rs.demoPhase = 'return';
        else if (rs.demoPhase === 'dock' && rs.demoTimer <= 0) {
          rs.demoPhase = 'run'; rs.demoTimer = 90 + Math.random() * 90; rs.goalTimer = 0;
        }
      }

      const act = this.robotActivity(r);
      rs.activity = act;
      rs.led = robotLedColor(act);

      // A live vacuum position tracks even while idle/paused (the real robot may
      // be paused mid-room); the sim freeze-gate only applies without a live fix.
      const liveVac = r.kind === 'vacuum' ? this._vacuumLive(r) : null;
      if (!liveVac && (act === 'idle' || act === 'paused' || act === 'error')) continue;   // freeze in place

      if (r.kind === 'mower') this._stepMower(r, rs, f, act, dt);
      else this._stepVacuum(r, rs, f, act, dt, liveVac);
    }
  }

  private _stepVacuum(r: RobotFixture, rs: RobotState, f: Floor, act: string, dt: number,
                      live?: { x: number; y: number; headingRad: number | null } | null): void {
    const spd = ROBOT_DEFAULTS.vacuum.speed;
    // LIVE mode: ease toward the real position (never snap-park on docked — the
    // live fix already sits on the dock). Heading from the map angle when present,
    // else the on-screen motion vector. Overrides all simulated goal-picking.
    if (live) {
      const px = rs.x, py = rs.y;
      const dx = live.x - rs.x, dy = live.y - rs.y, d = Math.hypot(dx, dy);
      if (d > 1) { const step = Math.min(spd * 3 * dt, d); rs.x += dx / d * step; rs.y += dy / d * step; }
      if (live.headingRad != null) rs.heading = live.headingRad;
      else { const vx = rs.x - px, vy = rs.y - py; if (Math.hypot(vx, vy) > 1) rs.heading = Math.atan2(vy, vx); }
      return;
    }
    // Returning with a wall in between: keep roaming until the dock is in sight
    // (tested to just short of it — a dock may sit in the wall band). Aiming at it
    // regardless would hold against that wall for good.
    const dd = Math.hypot(r.x - rs.x, r.y - rs.y);
    const k = dd > 0 ? Math.max(0, dd - 140) / dd : 0;
    if (act === 'docked' || (act === 'returning'
        && !this._segCrossesWall(f, rs.x, rs.y, rs.x + (r.x - rs.x) * k, rs.y + (r.y - rs.y) * k))) {
      rs.goalX = r.x; rs.goalY = r.y;   // head to / hold the dock
    } else {
      rs.goalTimer -= dt;
      const dg = Math.hypot(rs.goalX - rs.x, rs.goalY - rs.y);
      if (dg < 200 || rs.goalTimer <= 0) this._pickVacuumGoal(r, rs, f);
    }
    const dx = rs.goalX - rs.x, dy = rs.goalY - rs.y;
    const d = Math.hypot(dx, dy);
    if (d > 1) {
      let ux = dx / d, uy = dy / d;
      if (act === 'cleaning') {   // serpentine wiggle on the carrot (vacuum-y)
        const perp = 0.35 * Math.sin(rs.phase * 3);
        const wx = ux - uy * perp, wy = uy + ux * perp;   // perpendicular offset
        const nn = Math.hypot(wx, wy) || 1; ux = wx / nn; uy = wy / nn;
      }
      const step = Math.min(spd * dt, d);
      const nx = rs.x + ux * step, ny = rs.y + uy * step;
      if (act !== 'docked' && this._segCrossesWall(f, rs.x, rs.y, nx, ny)) {
        this._pickVacuumGoal(r, rs, f);   // blocked → re-pick, hold position this frame
      } else {
        rs.x = nx; rs.y = ny;
        rs.heading = Math.atan2(dy, dx);   // face the raw goal (not the wiggle)
      }
    }
    if (act === 'returning' && !r.entity_id && Math.hypot(r.x - rs.x, r.y - rs.y) < 150) {
      rs.demoPhase = 'dock'; rs.demoTimer = 60 + Math.random() * 60;
    }
  }

  // MOWER = a CAR, not a puck (user-reported: "needs to move more like a car and
  // not the vacuum"). Every branch below — GPS chase, dock return, boustrophedon
  // sweep, ellipse fallback — routes through the SAME pure bicycle integrator
  // (geometry.stepBicycle): position advances strictly along `rs.heading`, which
  // itself only ever turns at a bounded yaw rate (min turning circle
  // MOWER_KINEMATICS.turnRadiusMm). Nothing here may write rs.x/rs.y directly or
  // snap rs.heading from a motion vector — that would reintroduce strafing.
  // `rs.speed` carries the kinematic velocity across frames (seeded 0 on spawn).
  //
  // CONTAINMENT: a mower is an OUTDOOR machine. Every branch that MOVES it goes
  // through _mowerAdvance (never stepBicycle directly), which refuses any step
  // that would enter a building loop or cross a nav-solid wall and re-steers
  // along the nearest open bearing. The two branches that only turn/brake in
  // place (GPS station-keeping, dock parking) need no guard — they never write
  // x/y — and are left calling the raw integrator maths.
  private _stepMower(r: RobotFixture, rs: RobotState, f: Floor, act: string, dt: number): void {
    const K = MOWER_KINEMATICS;
    const loops = this._buildingLoops(f);
    // Garage exception (2026-08-08, user-reported "mower parked past the wall
    // instead of inside the dock"): the loop CONTAINING the dock is mower-legal
    // — a real mower docks in a garage/shed/sunroom, and the wall-crossing check
    // (_segCrossesWall, door spans excised) still forces entry through the
    // doorway. Every OTHER room stays hard-forbidden. Used by the branches that
    // drive TO the dock (return/park) and by the GPS carrot (a fix inside the
    // dock's own room is honest — the mower really is in the shed); the MOWING
    // branches keep the unfiltered `loops`: mowing stays strictly outdoors, and
    // _mowerAdvance's `wasInside` forgiveness is what lets a mower parked in the
    // shed drive back out. When the dock's room has NO doorway the exception
    // cannot help (the mower could never get in), so `dockLoops` collapses back
    // to `loops` and the shipped park-at-the-nearest-outdoor-point behaviour is
    // byte-identical — the same predicate the sidebar warning reads, so the two
    // can never disagree. An OUTDOOR dock filters nothing out, also identical.
    const dockRoom = this._dockContainLoops(f, r.x, r.y);
    const dockDoors = this._mowerDockDoors(f, dockRoom);   // [] for an outdoor dock
    const excepted = dockRoom.length > 0 && dockDoors.length > 0;
    const dockLoops = excepted ? loops.filter(lp => !pointInPolygon(r.x, r.y, lp)) : loops;
    // The room the MOWER is standing in right now (2026-08-09, user-reported
    // "the mower has shown as going inside the house and stopped inside").
    // Routing across the DOCK's room alone was not enough: a mower can end up
    // inside ANY room — walls drawn/closed around it while it stands there (the
    // `wasInside` forgiveness legitimately keeps it moving) or a fast GPS chase
    // crossing a line a wall is being dragged onto (the loop cache used to be one drag
    // gesture stale by design). Once in, with no doorway routing, it has only
    // the greedy escape fan, which deadlocks against walls — the exact failure
    // class the dock router was built for. Measured on a real 19-room plan:
    // 13 of 19 in-room starts deadlocked, some still indoors, some wedged in a
    // concave pocket between wings. So route across whichever room it is in.
    const mowerRoom = loops.filter(lp => pointInPolygon(rs.x, rs.y, lp));
    const mowerDoors = mowerRoom.length ? this._mowerDockDoors(f, mowerRoom) : [];
    // Loop objects come from the same cached array, so identity IS room
    // identity: standing in the dock's own room keeps the shipped dock-anchored
    // door pick (that case is already pinned by the garage-exception matrix).
    const inDockRoom = mowerRoom.some(lp => dockRoom.includes(lp));
    // Doorway router — see _mowerDoorWaypoint. Costs nothing for an outdoor dock
    // with the mower outdoors (no doors collected ⇒ every call short-circuits on
    // the empty list). A trapped room with NO door yields no waypoint and the
    // old grind stands; under GPS the Prong-B relocation below heals it, and a
    // SIM mower deliberately stays put — a synthetic body must never teleport
    // across a wall it could not have crossed (the humanoid synthetic-rig rule).
    const doorWp = (fx: number, fy: number, tx: number, ty: number): Vec2 | null => {
      if (mowerDoors.length) {
        const wp = this._mowerDoorWaypoint(f, mowerRoom, mowerDoors, r, fx, fy, tx, ty,
                                           inDockRoom ? r.x : rs.x,
                                           inDockRoom ? r.y : rs.y);
        if (wp) return wp;
      }
      return excepted ? this._mowerDoorWaypoint(f, dockRoom, dockDoors, r, fx, fy, tx, ty) : null;
    };
    const bs: BicycleState = { x: rs.x, y: rs.y, heading: rs.heading, speed: rs.speed ?? 0 };
    const commit = () => { rs.x = bs.x; rs.y = bs.y; rs.heading = bs.heading; rs.speed = bs.speed; };
    // GPS reality (when calibrated + a fix exists) overrides the sim while
    // working. The projected fix is the CARROT — the mower drives to it under the
    // same kinematics (faster cap so it can close a stale gap), so heading still
    // turns at the bounded rate rather than snapping. When it is essentially ON
    // the fix, a tracker-reported travel direction (if any) becomes the steering
    // target instead of a meaningless sub-mm bearing.
    const gps = (act === 'mowing' || act === 'returning') ? this._mowerGps(r) : null;
    if (gps) {
      // A real mower cannot be in the living room: a fix that projects INSIDE the
      // house is GPS error, so the CARROT is pulled to the nearest outdoor point
      // (the same spirit as the yard `clampToBoundary` _mowerGps already applies,
      // one scale down). Deliberately clamped HERE and not inside _mowerGps:
      // robotPosInfo must keep reporting the projected fix, so the position
      // overlay's crosshair-vs-body delta stays the honest "your GPS says this,
      // the mower is drawn there" readout. The manual GPS TRIM (posOffsetX/Y)
      // composes first — it is already folded into gps.x/y upstream.
      // `dockLoops`, not `loops`: a fix projecting into the DOCK's own room is
      // honest (the mower really is in the shed) and is chased; a fix in any
      // OTHER room is still clamped outside.
      const cx = nearestPointOutsideLoops(dockLoops, gps.x, gps.y, MOWER_CONTAINMENT.clampMarginMm);
      const d = Math.hypot(cx.x - rs.x, cx.y - rs.y);
      // Crossing the dock room's threshold under GPS — in EITHER direction (a
      // real fix in the shed must be reachable; a mower parked in the shed must
      // be able to leave). Cruise through the opening: no `stop` at the
      // waypoint, or the mower brakes straddling the span.
      const gwp = doorWp(rs.x, rs.y, cx.x, cx.y);
      if (gwp) {
        this._mowerAdvance(bs, gwp.x, gwp.y, dt, f, dockLoops,
                           { maxSpeed: K.maxSpeedMm * 2.5 });
      } else if (d > K.arriveMm || gps.headingRad == null) {
        this._mowerAdvance(bs, cx.x, cx.y, dt, f, dockLoops,
                           { maxSpeed: K.maxSpeedMm * 2.5, stop: true });
      } else {
        // Hold station on the fix, easing the yaw toward the reported heading.
        const wMax = Math.max(K.minSpeedMm, bs.speed) / K.turnRadiusMm;
        const e = wrapAngle(gps.headingRad - bs.heading);
        const h = Math.max(0, Math.min(0.2, dt));
        bs.heading = wrapAngle(bs.heading + Math.max(-wMax * h, Math.min(wMax * h, K.steerGain * e * h)));
        bs.speed = Math.max(0, bs.speed - K.accelMm * h);
      }
      commit();
      // ── Prong B: GPS ground-truth relocation (2026-08-09) ──────────────────
      // The doorway router heals every trap that HAS a way out; this is the
      // backstop for the ones that do not (a doorless room, a concave pocket
      // between wings the greedy steerer cannot round). Under GPS the REAL mower
      // is at the fix — a drawn body that cannot make progress toward it is a
      // DISPLAY error, so the correction SNAPS. Same reasoning as the humanoid
      // rule that respawns a ground-truth rig at a goal unreachable for >3 s:
      // gliding there would redraw the drive-through-walls artifact the whole
      // containment guard exists to prevent.
      const C = MOWER_CONTAINMENT;
      if (rs.stuckRefX == null || rs.stuckRefY == null) {
        rs.stuckRefX = rs.x; rs.stuckRefY = rs.y; rs.stuckT = 0;
      }
      const dNow = Math.hypot(cx.x - rs.x, cx.y - rs.y);
      if (dNow <= K.arriveMm ||
          Math.hypot(rs.x - rs.stuckRefX, rs.y - rs.stuckRefY) > C.stuckMoveMm) {
        rs.stuckRefX = rs.x; rs.stuckRefY = rs.y; rs.stuckT = 0;
      } else {
        rs.stuckT = (rs.stuckT ?? 0) + dt;
        // Only ever relocate onto a LEGAL carrot. nearestPointOutsideLoops has a
        // two-sided fallback that returns the boundary point ITSELF when both
        // margin candidates are inside loops (an interior room's shared wall),
        // so a fix deep in the footprint can clamp to a point ON an interior
        // wall — unreachable, and no place to put the body. There the mower
        // HOLDS: the honest read is "GPS says something impossible".
        if (rs.stuckT > C.stuckRelocateS && !pointInAnyLoop(dockLoops, cx.x, cx.y)) {
          rs.x = cx.x; rs.y = cx.y; rs.speed = 0;
          if (gps.headingRad != null) rs.heading = gps.headingRad;
          rs.stuckRefX = rs.x; rs.stuckRefY = rs.y; rs.stuckT = 0;
        }
      }
      return;
    }
    // A BOUND mower reporting `docked` is the one non-GPS branch that also has
    // GROUND TRUTH, so it keeps its own stuck accounting (the relocation block
    // at the end of the docked/returning branch below). `returning` is
    // deliberately EXCLUDED even when bound: a returning mower is mid-journey
    // with no fixed truth point — the only thing its state asserts is "heading
    // home", which says nothing about where it is, so there is nowhere honest
    // to snap it to. Unbound stays out for the synthetic-body rule.
    const dockTruth = act === 'docked' && !!r.entity_id;
    // Every OTHER non-GPS step (sim mowing, unbound docked/returning, bound
    // returning, GPS configured but no fix) drops the accounting, so a stale
    // timer from one mode can never fire in another: each mode has to earn its
    // own full stuckRelocateS window from scratch.
    if (!dockTruth) { rs.stuckRefX = undefined; rs.stuckRefY = undefined; rs.stuckT = 0; }
    if (act === 'docked' || act === 'returning') {
      // Drive to the dock itself. Under the garage exception the dock's own
      // room is not in `dockLoops`, so the clamp is a NO-OP for the common
      // garage/shed/sunroom case and `home` IS the dock — the mower rounds the
      // building and threads the doorway (the wall check still forbids driving
      // through the wall). The clamp survives for the pathological placement
      // that lands a dock inside a DIFFERENT room's sliver: there it still
      // parks at the nearest legal point instead of grinding on the wall.
      // Sidebar: mowerDockIndoors warns only when no doorway exists at all.
      // The steering target is the PARKED POINT, not the dock origin: a mower is
      // longer than its dock is deep, so resting on the origin buries ~40 mm of
      // the body in the back wall (2026-08-09 — see MOWER_DOCK_PARK_OFFSET_MM).
      // The offset (60 mm) is far inside `arriveMm` (420), so "has it arrived at
      // its dock?" is unchanged everywhere; only where it comes to rest moves.
      // Clamped from the parked point so containment semantics are unchanged.
      const park = dockParkedPoint(r);
      const home = nearestPointOutsideLoops(dockLoops, park.x, park.y, MOWER_CONTAINMENT.clampMarginMm);
      // Outside the dock's room? Steer at the doorway first — the greedy
      // deflection steerer cannot find an opening that is not roughly on the
      // straight line, and stalls against the wall instead. Deliberately WITHOUT
      // `stop: true`: braking at the threshold leaves it straddling the span.
      // The moment it is through, both points are on the same side, the waypoint
      // goes null and the ordinary stop-at-the-dock leg below takes over — the
      // side flip IS the phase transition, so there is no state to carry.
      const hwp = doorWp(rs.x, rs.y, home.x, home.y);
      if (hwp) this._mowerAdvance(bs, hwp.x, hwp.y, dt, f, dockLoops);
      else this._mowerAdvance(bs, home.x, home.y, dt, f, dockLoops, { stop: true });
      // Parked IN the dock: settle the nose toward the dock's own facing so a
      // rotated dock holds a rotated mower. Same bounded-yaw discipline as the
      // GPS station-keeping branch — a car cannot spin on the spot, so the rate
      // ceiling is the min-speed turn rate (never a snap).
      if (act === 'docked' && Math.hypot(home.x - bs.x, home.y - bs.y) < K.arriveMm) {
        const wMax = Math.max(K.minSpeedMm, bs.speed) / K.turnRadiusMm;
        const e = wrapAngle(dockParkedHeading(r.rotation) - bs.heading);
        const h = Math.max(0, Math.min(0.2, dt));
        bs.heading = wrapAngle(bs.heading + Math.max(-wMax * h, Math.min(wMax * h, K.steerGain * e * h)));
      }
      commit();
      // ── Prong B, docked branch: entity-state ground truth (2026-08-09) ─────
      // User-reported "the mower docking still is not aligned": the body stopped
      // askew at a wall corner ~1.5 m short of the dock while the entity read
      // `docked`. The dock sat just OUTSIDE a long wall and the mower approached
      // from the far side, so the straight line met that wall far from its end —
      // the greedy deflection steerer's known deadlock class, and one the doorway
      // router cannot heal (no room, no door: the dock is outdoors).
      //
      // The GPS relocation above was the backstop for exactly this, but it lives
      // in the GPS branch, which `docked` never takes (a fix is only fetched for
      // mowing/returning) — so a docked mower had none. It does now, and it needs
      // no fix: a BOUND mower whose entity says `docked` is PHYSICALLY ON ITS
      // DOCK. The state itself is the ground truth, so a drawn body that stops
      // moving while short of the dock is a DISPLAY error and SNAPS — the same
      // humanoid rule that respawns a ground-truth rig at an unreachable goal
      // rather than gliding it through the geometry. Landing on `home` is also
      // what finally ALIGNS the body: the parked heading is applied outright.
      //
      // Legality needs no extra guard here (unlike the GPS carrot, which is an
      // external number that can land anywhere and is therefore checked): `home`
      // is this branch's OWN steering target, derived from the user-placed dock
      // by the same nearestPointOutsideLoops clamp the drive uses — the mower is
      // put exactly where it has been trying to go. And in the one case where
      // that clamp can still return an indoor point (a dock buried in a nested
      // interior room), drawing the mower on its dock is precisely what `docked`
      // asserts, so indoors is the truthful render, not a bug.
      if (dockTruth) {
        const C = MOWER_CONTAINMENT;
        if (rs.stuckRefX == null || rs.stuckRefY == null) {
          rs.stuckRefX = rs.x; rs.stuckRefY = rs.y; rs.stuckT = 0;
        }
        // MOVEMENT, not progress — same metric as the GPS block: a mower taking a
        // long legitimate detour around the building keeps moving and can never
        // trip this; arriving parks it and resets the reference anyway.
        if (Math.hypot(home.x - rs.x, home.y - rs.y) <= K.arriveMm ||
            Math.hypot(rs.x - rs.stuckRefX, rs.y - rs.stuckRefY) > C.stuckMoveMm) {
          rs.stuckRefX = rs.x; rs.stuckRefY = rs.y; rs.stuckT = 0;
        } else {
          rs.stuckT = (rs.stuckT ?? 0) + dt;
          if (rs.stuckT > C.stuckRelocateS) {
            rs.x = home.x; rs.y = home.y; rs.speed = 0;
            rs.heading = dockParkedHeading(r.rotation);
            rs.stuckRefX = rs.x; rs.stuckRefY = rs.y; rs.stuckT = 0;
          }
        }
      }
      if (act === 'returning' && !r.entity_id && Math.hypot(r.x - rs.x, r.y - rs.y) < K.arriveMm) {
        rs.demoPhase = 'dock'; rs.demoTimer = 60 + Math.random() * 60;
      }
      return;
    }
    // Simulated mowing: sweep outdoor waypoints (boustrophedon at MOWER_ROW_MM
    // row pitch so a row-end U-turn fits one arc), else orbit a ring. The
    // waypoint cursor advances on capture OR on pass-by (mowerWaypointReached),
    // so a clipped corner never makes the mower loop back on itself.
    const wps = this._mowerWaypoints(f);
    if (wps.length >= 2) {
      let g = wps[Math.max(0, Math.min(wps.length - 1, rs.wpIdx))];
      if (mowerWaypointReached(rs, g.x, g.y)) {
        rs.wpIdx += rs.wpDir;
        if (rs.wpIdx >= wps.length) { rs.wpIdx = wps.length - 1; rs.wpDir = -1; }
        else if (rs.wpIdx < 0) { rs.wpIdx = 0; rs.wpDir = 1; }
        g = wps[rs.wpIdx];
      }
      // Route the EXIT too: a mower parked in an awkward-door shed must not be
      // trapped there when mowing starts. `loops` stays UNFILTERED for the
      // advance (mowing is strictly outdoors; `wasInside` forgiveness is what
      // lets it move while still in the shed) — only the STEERING TARGET is
      // redirected at the doorway until it is out.
      const ewp = doorWp(rs.x, rs.y, g.x, g.y);
      if (ewp) this._mowerAdvance(bs, ewp.x, ewp.y, dt, f, loops);
      else this._mowerAdvance(bs, g.x, g.y, dt, f, loops);
    } else {
      rs.ellipseAng += (K.maxSpeedMm / Math.max(1, Math.max(f.w, f.d))) * dt;
      const a = f.w / 2 + 900, b = f.d / 2 + 900;
      const gx = f.w / 2 + a * Math.cos(rs.ellipseAng), gy = f.d / 2 + b * Math.sin(rs.ellipseAng);
      const ewp = doorWp(rs.x, rs.y, gx, gy);              // same exit routing
      if (ewp) this._mowerAdvance(bs, ewp.x, ewp.y, dt, f, loops);
      else this._mowerAdvance(bs, gx, gy, dt, f, loops);
    }
    commit();
  }

  // ── Observed radar cadence ────────────────────────────────────────────────
  // The honest answer to "how fast is this sensor actually reporting?".
  // `hz` is (n − 1) / elapsed over the retained window and is null until two
  // distinct reports have been seen; `ageMs` is time since the last one.
  // Deliberately NOT a promise of any refresh improvement — Diorama never
  // throttled these values; this only makes the device's own rate legible.
  targetPushStat(sensorId: string, i: number): { hz: number | null; ageMs: number | null; count: number } {
    const st = this.targetPushBy[sensorId]?.[i];
    if (!st) return { hz: null, ageMs: null, count: 0 };
    const n = st.stamps.length;
    let hz: number | null = null;
    if (n >= 2) {
      const span = (st.stamps[n - 1] - st.stamps[0]) / 1000;
      if (span > 0) hz = (n - 1) / span;
    }
    return { hz, ageMs: st.lastAt ? Date.now() - st.lastAt : null, count: n };
  }

  // ── Generic device enumeration (the COMPLETENESS layer) ───────────────────
  // sensor-discovery.ts's regexes are the SEMANTIC layer — they say what an id
  // MEANS. They are also a fixed list, so a firmware `select.*` mode or a
  // `button.*` restart is invisible to the whole panel. This resolves the bound
  // device's HA device_id from any entity discovery DID find, then returns
  // every registry entity sharing that device_id — the scanBatteryRegistry
  // grouping pattern, which needs no new HaApi capability.
  //
  // Falls back to a `<domain>.<slug>_` prefix sweep of live states ONLY when
  // the registry knows nothing about this device (offline / LocalApi / a
  // registry fetch that failed) — the registry is authoritative whenever it
  // has an answer, because a prefix sweep would also catch a DIFFERENT device
  // whose slug happens to start with the same text.
  // Idempotent kick for the entity registry the enumeration above reads. The
  // battery scan owns that fetch and already runs on connect; this only covers
  // the case where the editor opens before it landed (or after a failure).
  ensureDeviceRegistry(): void {
    if (this._batteryRegLoaded || !this.hass) return;
    void this.scanBatteryRegistry();
  }

  mmwaveDeviceEntities(s: Sensor): string[] {
    if (!s.deviceSlug) return [];
    const ids = this._mmwaveRegistryEntities(s);
    if (ids.length) return ids;
    // Registry-less fallback.
    const pfx = `_${s.deviceSlug}_`;
    return Object.keys(this.hass?.states ?? {})
      .filter(id => (`_${id.replace('.', '_')}_`).includes(pfx))
      .sort();
  }

  private _mmwaveRegistryEntities(s: Sensor): string[] {
    const d = this.discBy[s.id];
    // Anchors: any id discovery resolved, plus the two canonical ones, so a
    // device whose presence entity is renamed still resolves via a target id.
    const anchors: string[] = [];
    if (d) {
      anchors.push(d.hasTarget ?? '', d.targetCount ?? '', d.sensorHeight ?? '',
                   d.mountAngle ?? '', d.procTime ?? '',
                   d.targets[0]?.x_id ?? '', d.targets[0]?.y_id ?? '', d.targets[0]?.xy_id ?? '');
    }
    anchors.push(`binary_sensor.${s.deviceSlug}_presence`,
                 `sensor.${s.deviceSlug}_target_1_x`, `sensor.${s.deviceSlug}_target_1_xy`);
    // HA may split one radar across a parent and child devices, so take every
    // anchor's device plus its parent(s) and children (siblings only if anchored
    // — another child of the same node can be a different radar).
    const devIds = new Set<string>();
    for (const a of anchors) {
      const dev = a ? this._entityToDevice[a] : undefined;
      if (dev) for (const d of [...this._deviceChain(dev), ...this._deviceChildren(dev)]) devIds.add(d);
    }
    const ids = new Set<string>();
    for (const d of devIds) for (const id of this._deviceEntities[d] ?? []) ids.add(id);
    return [...ids].sort();
  }

  // Friendly label for a generically-enumerated entity: HA's friendly_name if
  // present, else the registry name, else the id with the device slug stripped.
  entityLabel(entityId: string, deviceSlug?: string | null): string {
    const fn = this.hass?.states?.[entityId]?.attributes?.friendly_name;
    if (typeof fn === 'string' && fn.trim()) return fn.trim();
    const reg = this._entityRegName[entityId];
    if (reg) return reg;
    let tail = entityId.slice(entityId.indexOf('.') + 1);
    if (deviceSlug && tail.startsWith(deviceSlug + '_')) tail = tail.slice(deviceSlug.length + 1);
    return tail.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  // ── Generic control dispatch ──────────────────────────────────────────────
  // `callService` was already generic; these two just had NO call site in the
  // whole codebase, which is exactly why `select.*` / `button.*` entities were
  // unreachable. Domain is taken from the entity id so `input_select` /
  // `input_button` work through the same path. Fire-and-forget; refuse in view
  // mode like every other write path.
  selectOption(entityId: string, option: string): void {
    if (this.uiMode === 'view') return;
    if (!this.hass || !entityId) return;
    const domain = entityId.slice(0, entityId.indexOf('.')) || 'select';
    try {
      this.hass.callService(domain, 'select_option', { entity_id: entityId, option });
    } catch (err) { console.warn('select_option failed:', err); }
  }

  pressButton(entityId: string): void {
    if (this.uiMode === 'view') return;
    if (!this.hass || !entityId) return;
    const domain = entityId.slice(0, entityId.indexOf('.')) || 'button';
    try {
      this.hass.callService(domain, 'press', { entity_id: entityId });
    } catch (err) { console.warn('button press failed:', err); }
  }

  setSwitchState(entityId: string, on: boolean): void {
    if (this.uiMode === 'view') return;
    if (!this.hass || !entityId) return;
    const domain = entityId.slice(0, entityId.indexOf('.')) || 'switch';
    try {
      this.hass.callService(domain, on ? 'turn_on' : 'turn_off', { entity_id: entityId });
    } catch (err) { console.warn('switch write failed:', err); }
  }

  // ── mmWave sync gate ──────────────────────────────────────────────────────
  // The single predicate every slow-path zone/object resync consults. Three
  // independent things can be mid-edit: a canvas drag, the 2D zone-draw latch,
  // and the technical editor's overlay. Any of them means "the user's in-flight
  // shape is the truth right now; do not let a firmware echo overwrite it".
  mmwaveSyncBlocked(): boolean {
    return !!this.drag || !!this.editZone || this.mmwaveEditing;
  }

  // ── Zone write fence ──────────────────────────────────────────────────────
  // The polygon twin of fenceObjectWrite. After the editor writes a polygon,
  // HA echoes the numbers back over several state pushes — and until the
  // firmware has applied ALL 16 writes, the echo is a MIX of new and old
  // vertices which still satisfies `verts.length >= 3` and would therefore be
  // adopted, visibly reverting the edit. The fence suppresses vertex adoption
  // for that zone for 3 s (the objWritePending window), exactly as object
  // halos already do for x/y.
  // Slot layout: 0..2 inclusion, 3..5 filter (see zoneFenceSlot).
  zoneFenceSlot(prefix: ZonePrefix, zi: number): number {
    return (prefix === 'iz' ? 0 : 3) + zi;
  }

  fenceZoneWrite(sensorId: string, prefix: ZonePrefix, zi: number): void {
    this.ensureLiveState(sensorId);
    const slot = this.zoneFenceSlot(prefix, zi);
    if (slot < 0 || slot > 5) return;
    this.zoneWritePending[sensorId][slot] = true;
    const t = this.zoneWriteTimer[sensorId][slot];
    if (t) clearTimeout(t);
    this.zoneWriteTimer[sensorId][slot] = setTimeout(() => {
      const arr = this.zoneWritePending[sensorId];
      if (arr) arr[slot] = false;
    }, 3000);
  }

  zoneWriteFenced(sensorId: string, prefix: ZonePrefix, zi: number): boolean {
    return this.zoneWritePending[sensorId]?.[this.zoneFenceSlot(prefix, zi)] === true;
  }

  // ── Object write fence (ack window: HA echoes back our value, suppress overwrite) ─
  fenceObjectWrite(sensorId: string, oi: number): void {
    this.objWritePending[sensorId][oi] = true;
    const t = this.objWriteTimer[sensorId][oi];
    if (t) clearTimeout(t);
    this.objWriteTimer[sensorId][oi] = setTimeout(() => {
      this.objWritePending[sensorId][oi] = false;
    }, 3000);
  }
}
