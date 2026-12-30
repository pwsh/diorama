// Diorama Lovelace card config — shared by the card element (src/card.ts) and
// its config editor (src/ui/card-editor.ts). Pure (no DOM / no Planner import)
// so both entries and the test harness can validate without pulling the whole
// app graph.
//
// Every field maps onto EXISTING Planner machinery (the same targets the
// standalone app's ?floor=/?view=/?layers=/?view3d=/?cam= URL params drive) —
// the card is, semantically, a kiosk URL expressed as YAML. No new store state.

export interface DioramaCardConfig {
  type?: string;                 // 'custom:diorama-card' (HA fills it in)
  floor?: string;                // floor name or id  (== ?floor=)
  view?: '2d' | '3d';            // == ?view=
  mode?: 'kiosk' | 'view';       // NEVER 'edit' — setConfig rejects it
  // Preset name/id, or 'simple' | 'full' (== ?layers=) — OR an explicit
  // {layerKey: boolean} object emitted by the editor's multi-select grid (no
  // name resolution needed, so it applies immediately).
  layers?: string | Record<string, boolean>;
  view3d?: string;               // saved 3D view name/id  (== ?view3d=)
  cam?: [number, number, number, number, number, number]; // == ?cam=
  compact?: boolean;             // hide overlay chrome (auto below ~360px if unset)
  panelPath?: string;            // href for the ⤢ expand-to-panel link (default '/diorama')
  // CARD-LOCAL 3D scene overrides. Each present key pins the effective value for
  // THIS card's <diorama-three-view> (merged over store.scene3d, override wins);
  // absent keys inherit the shared store. Nothing here is persisted — 2D cards
  // ignore the block entirely.
  scene?: CardSceneConfig;
}

export interface CardSceneConfig {
  glassHouse?: boolean;
  wallCutaway?: boolean;
  autoFollow?: boolean;
  cinematicOrbit?: boolean;
  simsCam?: boolean;      // NOT a Scene3D field — drives three-view's runtime azimuth-snap toggle
  plumbobs?: boolean;
  skyBackdrop?: boolean;
  fovV?: number;          // vertical FOV degrees, 10–120
  fovH?: number;          // horizontal FOV degrees, 10–150 (independent frustum)
}

// scene.* boolean keys, in editor display order.
export const CARD_SCENE_BOOLS = [
  'glassHouse', 'wallCutaway', 'autoFollow', 'cinematicOrbit',
  'simsCam', 'plumbobs', 'skyBackdrop',
] as const satisfies readonly (keyof CardSceneConfig)[];

// Validate + normalize a raw config object. THROWS (synchronously) on invalid
// input so HA renders its red error card from the message (custom-card contract).
// Tolerant of extra keys and of `hass` not being set yet.
export function validateCardConfig(raw: unknown): DioramaCardConfig {
  const c = (raw ?? {}) as Record<string, unknown>;
  const out: DioramaCardConfig = {};

  // `type` must SURVIVE validation: the visual editor round-trips its config
  // through here and re-emits it via config-changed — dropping the key made HA
  // reject every editor edit with "No type provided" (user-reported). HA owns
  // the value; we only carry it.
  if (typeof c.type === 'string' && c.type) out.type = c.type;

  if (c.view !== undefined) {
    if (c.view !== '2d' && c.view !== '3d') throw new Error(`diorama-card: view must be "2d" or "3d" (got ${JSON.stringify(c.view)})`);
    out.view = c.view;
  }
  if (c.mode !== undefined) {
    if (c.mode === 'edit') throw new Error('diorama-card: mode "edit" is not allowed in a card — use "kiosk" or "view"');
    if (c.mode !== 'kiosk' && c.mode !== 'view') throw new Error(`diorama-card: mode must be "kiosk" or "view" (got ${JSON.stringify(c.mode)})`);
    out.mode = c.mode;
  }
  if (c.floor !== undefined) {
    if (typeof c.floor !== 'string') throw new Error('diorama-card: floor must be a string (name or id)');
    if (c.floor) out.floor = c.floor;
  }
  if (c.layers !== undefined) {
    if (typeof c.layers === 'string') {
      if (c.layers) out.layers = c.layers;
    } else if (c.layers && typeof c.layers === 'object' && !Array.isArray(c.layers)) {
      const src = c.layers as Record<string, unknown>;
      for (const [k, v] of Object.entries(src)) {
        if (typeof v !== 'boolean') {
          throw new Error(`diorama-card: layers.${k} must be true or false (got ${JSON.stringify(v)})`);
        }
      }
      out.layers = { ...(src as Record<string, boolean>) };
    } else {
      throw new Error('diorama-card: layers must be a string (preset name/id, or "simple"/"full") or an object of layer→boolean');
    }
  }
  if (c.view3d !== undefined) {
    if (typeof c.view3d !== 'string') throw new Error('diorama-card: view3d must be a string (saved view name/id)');
    if (c.view3d) out.view3d = c.view3d;
  }
  if (c.cam !== undefined) {
    const cam = c.cam;
    if (!Array.isArray(cam) || cam.length !== 6 || !cam.every(n => typeof n === 'number' && isFinite(n))) {
      throw new Error('diorama-card: cam must be 6 finite numbers [x,y,z,tx,ty,tz]');
    }
    out.cam = [cam[0], cam[1], cam[2], cam[3], cam[4], cam[5]];
  }
  if (c.compact !== undefined) {
    if (typeof c.compact !== 'boolean') throw new Error('diorama-card: compact must be true or false');
    out.compact = c.compact;
  }
  if (c.panelPath !== undefined) {
    if (typeof c.panelPath !== 'string') throw new Error('diorama-card: panelPath must be a string');
    // It lands straight in an href: only a same-origin absolute PATH is allowed
    // (no scheme → no javascript:/data: URLs; no leading '//' → no
    // protocol-relative jump to another host — URL parsing strips tab/CR/LF, so
    // '/<tab>/host' counts too).
    if (c.panelPath && !/^\/(?![\t\r\n]*[\/\\])/.test(c.panelPath)) {
      throw new Error('diorama-card: panelPath must be a path starting with "/" (e.g. "/diorama")');
    }
    if (c.panelPath) out.panelPath = c.panelPath;
  }
  if (c.scene !== undefined) {
    if (!c.scene || typeof c.scene !== 'object' || Array.isArray(c.scene)) {
      throw new Error('diorama-card: scene must be an object');
    }
    const s = c.scene as Record<string, unknown>;
    const scene: CardSceneConfig = {};
    for (const k of CARD_SCENE_BOOLS) {
      if (s[k] === undefined) continue;
      if (typeof s[k] !== 'boolean') throw new Error(`diorama-card: scene.${k} must be true or false`);
      scene[k] = s[k] as boolean;
    }
    const num = (k: 'fovV' | 'fovH', lo: number, hi: number) => {
      if (s[k] === undefined) return;
      const v = s[k];
      if (typeof v !== 'number' || !isFinite(v) || v < lo || v > hi) {
        throw new Error(`diorama-card: scene.${k} must be a number ${lo}–${hi}`);
      }
      scene[k] = v;
    };
    num('fovV', 10, 120);
    num('fovH', 10, 150);
    // Unknown keys inside `scene` are tolerated (ignored) — forward compat.
    if (Object.keys(scene).length) out.scene = scene;
  }
  return out;
}

// Resolved effective view / mode / compact defaults (single source of truth).
export function resolvedView(cfg: DioramaCardConfig): '2d' | '3d' { return cfg.view ?? '2d'; }
export function resolvedMode(cfg: DioramaCardConfig): 'kiosk' | 'view' { return cfg.mode ?? 'kiosk'; }
export function resolvedPanelPath(cfg: DioramaCardConfig): string { return cfg.panelPath ?? '/diorama'; }

// getStubConfig result — includes `type` so the very first editor open already
// has a complete config even before HA merges its own.
export const STUB_CONFIG: DioramaCardConfig = { type: 'custom:diorama-card', view: '2d', mode: 'kiosk' };
