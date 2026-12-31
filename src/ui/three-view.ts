import { LitElement, html, nothing } from 'lit';
import { property, query } from 'lit/decorators.js';
import { customElement } from './define.js';
// Type-only import — erased at build time. The actual module (which pulls in
// all of three.js, ~600 kB) is loaded lazily in firstUpdated so the 2D-only
// startup path never downloads it.
import type { ThreeDRenderer, ZoneWorld, HaloWorld, TargetWorld, ActivityContext,
  InteractiveItem, GpsPinWorld, GpsLandmarkWorld, GeoEventWorld, WeatherFxState, VacMapEntry,
  PresenceHeatEntry } from '../three-renderer.js';
import { localToWorld, transformVerts, pointInPolygon, sensorColor, hexToInt, motionColor, lightIconKind, furnitureKind, resolveFurnitureDef, furnitureCat, isBinKind, isSpeakerKind, isScreenKind, isWetBathKind, isVehicleKind, isClimateApplianceKind, isMechanicalApplianceKind, mechanicalBindDomains, isRackKind, rackHealth, isBladedFanKind, isStairsKind, alarmStateColor, valveOpenness, sprinklerRunning, sprinklerHeadKind, sprinklerArcDeg, sprinklerRadius, sprinklerRotation, flagpoleHoistFraction, doorSpanCenter, isDroopPlant, plantThirsty, PLANT_MOISTURE_DEFAULT_THRESHOLD, hasFunctionalFront, frontVectorPlan } from '../geometry.js';
import { compass8, fmtDistanceM } from '../geo.js';
import { resolveNorth, markerScaleOf } from '../compass.js';
import { parseNowPlaying, isMediaPlayerId } from '../geometry.js';
import { robotProgress, printerProgress } from '../geometry.js';
import { poolWaterColor } from '../geometry.js';
import { floorsUnionCenter, resolvePivotMode } from '../geometry.js';
import { floorElevationMm, voidDepthBelowMm, resolveGroundLevelMm, bgGroundInkKey,
         bgTextExtraKey } from '../geometry.js';
import { resolveScreenContent } from '../surfaces.js';
import { resolveScenePreset, resolveTimeBucket } from '../time-of-day.js';
import {
  conditionIntensity, weatherEffectEnabled, worstAlertSeverity, weatherRebuildKey,
  weatherWindBucket, uvBand, demoSunAltAz, demoMoonPhase, tempText,
} from '../weather.js';
import {
  sunAzimuthPlanDeg, sunElevationDeg as sunElevationDegOf, resolveSunPlan, compassToPlanDeg,
} from '../solar.js';
import { roadCapForRadius } from '../neighborhood.js';
import { FLIGHTS_DEFAULT_RADIUS_NM, flightShellMm } from '../flights.js';
import { vehicleRegistryRev } from '../vehicles.js';
import { loadModel } from '../model-store.js';
import { newId } from '../storage.js';
import type { Planner, IdentifyKind } from '../planner.js';
import { floorSwitchCameraDelta } from '../planner.js';
import { browserViewStorage, loadCam3d, saveCam3d, resolveBootPose } from '../view-persist.js';
import type { Scene3D } from '../types.js';

// 3D raycast fixture kind → the IdentifyKind the planner looks up. 'media' and
// 'appliance' are both furniture tags; 'lock' is a door's deadbolt, so it names
// the DOOR. 'flight' is deliberately absent — a live aircraft is not a placed
// item and has no sidebar row (its own detail card already covers inspection).
const IDENTIFY_KIND_FOR_CLICK: Record<string, IdentifyKind> = {
  light: 'light', switch: 'switch', media: 'furniture', appliance: 'furniture',
  alarm: 'alarm', thermostat: 'thermostat', safety: 'safety', alert: 'alert',
  robot: 'robot', action: 'action', projector: 'projector', valve: 'valve',
  plug: 'plug', sprinkler: 'sprinkler', lock: 'door',
  door: 'door', window: 'window',
  // A curtain drape belongs to its window (the 'lock' → door precedent):
  // Alt+clicking the fabric identifies + navigates to the window's row.
  curtain: 'window',
};

// Resolve the placed item a 3D raycast hit, by id.
//
// LOAD-BEARING STRINGIFICATION: `_raycastFixture` builds its FixtureClickInfo
// with `fixtureId: String(ud.fixtureId)`, so the id arriving here is ALWAYS a
// string. A plain `x.id === fixtureId` therefore compares a string against
// whatever the store happens to hold, and a store carrying a NON-STRING id
// (hand-edited or third-party JSON — `importConfig` validates no ids, and
// `newId()` is the only in-app generator, so well-formed stores are unaffected)
// silently resolves to `undefined`: the click is routed, the ray is correct,
// and NOTHING happens. It is invisible from the 3D side and it never
// self-heals. It is also ASYMMETRIC — the 2D path resolves fixtures by ARRAY
// INDEX (`canvas-hit.hitFixture` returns `{kind, idx}`), so the very same
// fixture keeps toggling in the plan view. That "works in 2D, dead in 3D" shape
// is exactly what a firepit-interaction report looks like. Comparing the
// stringified id costs nothing and is byte-identical for well-formed stores.
//
// Deliberately NOT solved here: DUPLICATE ids. First-match-wins would toggle
// the wrong fixture, but the id is the key for every id-keyed subsystem
// (dirty-key hashes, `_userToggleAt` immunity, sit-spot claims, `_plantBlend`,
// `_curtainBlend`), so papering over it at the click site would hide a store
// that is broken everywhere else.
function byFixtureId<T extends { id: unknown }>(
  arr: readonly T[] | undefined, id: string): T | undefined {
  return arr?.find(x => x.id != null && String(x.id) === id);
}

// FNV-1a (32-bit) over a string → 8 hex chars. Cheap full-content hash for
// dirty-key terms that would otherwise be truncated (and so blind to changes
// past the cut) or embedded whole (a long string rebuilt + compared per tick).
function fnvHex(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
// Integer-mm polygon hash (the `${x|0},${y|0}` resolution the point strings in
// the dirty keys always used), without building the string.
function pointsHash(pts: readonly { x: number; y: number }[] | undefined): string {
  if (!pts) return '-';
  let h = 2166136261;
  for (const v of pts) {
    h = Math.imul(h ^ (v.x | 0), 16777619);
    h = Math.imul(h ^ (v.y | 0), 16777619);
  }
  return `${pts.length}.${(h >>> 0).toString(16)}`;
}

@customElement('diorama-three-view')
export class ThreeView extends LitElement {
  @property({ attribute: false }) planner!: Planner;
  // Card-mode knobs (default preserve the panel/app behavior — the app never
  // sets them). `compact` hides the view-preset button bar (small card widths);
  // `interactive` false suppresses fixture click/dblclick routing (a 'view'-mode
  // card sharing the always-kiosk card Planner must not toggle devices).
  @property({ attribute: false }) compact = false;
  @property({ attribute: false }) interactive = true;
  // CARD-LOCAL 3D scene overrides (Lovelace `scene:` block). Merged OVER
  // store.scene3d by _sc3(); the panel app never sets this. Keys present here
  // PIN the effective value for this view — the 3D-bar toggle handlers still
  // mutate store.scene3d (shared, persisted), so with an override in place the
  // button flips the store but the pinned value keeps winning. Acceptable: a
  // card that hard-configures glass house is asking for exactly that.
  @property({ attribute: false }) scene3dOverride: Partial<Scene3D> | null = null;
  // Card-local Sims-cam force: true → snap on (+ frame the dimetric preset when
  // the card gave no explicit cam/view3d), false → snap off, null → user-driven.
  @property({ attribute: false }) simsCamOverride: boolean | null = null;
  @query('#three-area') private _area!: HTMLElement;
  private _renderer: ThreeDRenderer | null = null;
  private _ro: ResizeObserver | null = null;
  private _raf = 0;
  private _initialized = false;  // renderer set up at least once (reconnect guard)
  // Alt state of the pointerdown that started the pending click (identify gate).
  private _lastAltKey = false;
  private _simsCamOn = false;   // runtime-only Sims-cam azimuth-snap toggle

  protected override createRenderRoot() { return this; }

  // THE single read of the effective 3D scene config for this view: the shared
  // store's scene3d with any card-local override spread on top (override wins).
  // Returns undefined only when neither exists, so every `?.` call site keeps
  // its existing "absent → default" semantics.
  private _sc3(): Scene3D | undefined {
    const sc = this.planner?.store.scene3d;
    const ov = this.scene3dOverride;
    if (!ov || Object.keys(ov).length === 0) return sc;
    return { preset: 'night', ...(sc ?? {}), ...ov };
  }

  override render() {
    const p = this.planner;
    const sc3 = this._sc3();
    const saved = p?.store.views3d ?? [];
    const btn = (label: string, title: string, k: 'iso' | 'top' | 'front' | 'back' | 'left' | 'right') => html`
      <button title=${title}
              style="font-size:10px;padding:3px 7px;background:#1c2733;border:1px solid #33465a;
                     border-radius:3px;color:#cfd8dc;cursor:pointer"
              @click=${() => { this._markPosed(); this._renderer?.applyViewPreset(k); }}>${label}</button>`;
    return html`
      <div id="three-area" style="position:absolute;inset:0"></div>
      ${this.compact ? nothing : html`
      <div style="position:absolute;top:8px;left:8px;display:flex;gap:4px;align-items:center;
                  background:rgba(10,14,20,0.72);border:1px solid #2a3a4c;border-radius:5px;
                  padding:4px 6px;z-index:5;flex-wrap:wrap">
        ${btn('Iso', 'Isometric three-quarter view', 'iso')}
        ${btn('Top', 'Straight-down overhead', 'top')}
        ${btn('Front', 'Front elevation (bottom edge of 2D plan)', 'front')}
        ${btn('Back', 'Back elevation', 'back')}
        ${btn('Left', 'Left elevation', 'left')}
        ${btn('Right', 'Right elevation', 'right')}
        <button title="Sims cam — dimetric view with 45° azimuth snap on orbit"
                style="font-size:10px;padding:3px 7px;border-radius:3px;cursor:pointer;
                       ${this._simsCamOn
                         ? 'background:#2e7d32;border:1px solid #43a047;color:#e8f5e9'
                         : 'background:#1c2733;border:1px solid #33465a;color:#a5d6a7'}"
                @click=${() => this._toggleSimsCam()}>💎 Sims</button>
        <button title="Glass house — show every floor at once, other stories translucent"
                style="font-size:10px;padding:3px 7px;border-radius:3px;cursor:pointer;
                       ${sc3?.glassHouse
                         ? 'background:#2e7d32;border:1px solid #43a047;color:#e8f5e9'
                         : 'background:#1c2733;border:1px solid #33465a;color:#a5d6a7'}"
                @click=${() => this._toggleGlassHouse()}>🏠</button>
        <button title="Auto-follow — camera tracks and frames the active people"
                style="font-size:10px;padding:3px 7px;border-radius:3px;cursor:pointer;
                       ${sc3?.autoFollow
                         ? 'background:#2e7d32;border:1px solid #43a047;color:#e8f5e9'
                         : 'background:#1c2733;border:1px solid #33465a;color:#a5d6a7'}"
                @click=${() => this._toggleAutoFollow()}>🎥</button>
        <button title="Cinematic orbit — slowly circle the camera around the avatars"
                style="font-size:10px;padding:3px 7px;border-radius:3px;cursor:pointer;
                       ${sc3?.cinematicOrbit
                         ? 'background:#2e7d32;border:1px solid #43a047;color:#e8f5e9'
                         : 'background:#1c2733;border:1px solid #33465a;color:#a5d6a7'}"
                @click=${() => this._toggleCinematicOrbit()}>🎬</button>
        <button title="Free camera movement — pan the view side to side and forward/back. Off: panning is disabled."
                style="font-size:10px;padding:3px 7px;border-radius:3px;cursor:pointer;
                       ${resolvePivotMode(sc3).free
                         ? 'background:#2e7d32;border:1px solid #43a047;color:#e8f5e9'
                         : 'background:#1c2733;border:1px solid #33465a;color:#a5d6a7'}"
                @click=${() => this._toggleFreeMovement()}>✋</button>
        <button title="Pivot locked to the plan centre — rotation always spins around the floor plan. Off: rotation pivots wherever the view was panned."
                style="font-size:10px;padding:3px 7px;border-radius:3px;cursor:pointer;
                       ${resolvePivotMode(sc3).locked
                         ? 'background:#2e7d32;border:1px solid #43a047;color:#e8f5e9'
                         : 'background:#1c2733;border:1px solid #33465a;color:#a5d6a7'}"
                @click=${() => this._togglePivotLocked()}>📌</button>
        ${saved.length ? html`
          <select style="font-size:10px;background:#1c2733;border:1px solid #33465a;border-radius:3px;
                         color:#cfd8dc;max-width:110px"
                  @change=${(e: Event) => {
                    const id = (e.target as HTMLSelectElement).value;
                    const v = (p.store.views3d ?? []).find(x => x.id === id);
                    if (v) { this._markPosed(); this._renderer?.setCameraView(v.pos, v.target); }
                    (e.target as HTMLSelectElement).value = '';
                  }}>
            <option value="">Saved…</option>
            ${saved.map(v => html`<option value=${v.id}>${v.name}</option>`)}
          </select>
          ${p.uiMode === 'edit' ? html`
            <button title="Delete a saved view"
                    style="font-size:10px;padding:3px 5px;background:#1c2733;border:1px solid #33465a;
                           border-radius:3px;color:#cfd8dc;cursor:pointer"
                    @click=${() => this._deleteSavedView()}>🗑</button>
          ` : nothing}
        ` : nothing}
        ${p.uiMode === 'edit' ? html`
          <button title="Save the current camera as a named view"
                  style="font-size:10px;padding:3px 7px;background:#1c2733;border:1px solid #33465a;
                         border-radius:3px;color:#ffd54f;cursor:pointer"
                  @click=${() => this._saveCurrentView()}>💾 Save</button>
        ` : nothing}
      </div>`}
    `;
  }

  // Toggle Sims cam: first click frames the dimetric preset and enables the
  // 45°-azimuth snap; second click releases the snap (leaving the pose alone).
  private _toggleSimsCam(): void {
    this._simsCamOn = !this._simsCamOn;
    if (this._simsCamOn) { this._markPosed(); this._renderer?.applyViewPreset('sims'); }
    this._renderer?.setSimsCam(this._simsCamOn);
    this.requestUpdate();
  }

  // Glass-house toggle: flip scene3d.glassHouse (creating scene3d if absent),
  // persist, and emit config so the ghost-floor key flips and rebuilds.
  private _toggleGlassHouse(): void {
    const p = this.planner;
    if (!p.store.scene3d) p.store.scene3d = { preset: 'night' };
    p.store.scene3d.glassHouse = !p.store.scene3d.glassHouse;
    p.save(); p.emitConfig();
    this.requestUpdate();
  }

  // Auto-follow toggle: flip scene3d.autoFollow (creating scene3d if absent),
  // persist, and emit config. The renderer reads the flag each tick.
  private _toggleCinematicOrbit(): void {
    const p = this.planner;
    if (!p.store.scene3d) p.store.scene3d = { preset: 'night' };
    p.store.scene3d.cinematicOrbit = !p.store.scene3d.cinematicOrbit;
    p.save(); p.emitConfig();
    this.requestUpdate();
  }

  // Camera pivot / movement toggles. Both write the NEW independent booleans
  // (never the deprecated `cameraPivot` enum) and DELETE the key when it would
  // hold the default value — so a store that never touched these stays clean,
  // and the legacy enum stops being consulted the moment either is set.
  // Display state comes from the merged `_sc3()` via `resolvePivotMode`, so a
  // card `scene3dOverride` highlights correctly too.
  private _toggleFreeMovement(): void {
    const p = this.planner;
    if (!p.store.scene3d) p.store.scene3d = { preset: 'night' };
    const cur = resolvePivotMode(this._sc3());
    if (cur.free) delete p.store.scene3d.freeMovement;
    else p.store.scene3d.freeMovement = true;
    // Pin the other half explicitly the first time either is touched, so the
    // resolver stops falling through to the deprecated enum mid-way.
    if (p.store.scene3d.pivotLocked === undefined && !cur.locked) p.store.scene3d.pivotLocked = false;
    p.save(); p.emitConfig();
    this.requestUpdate();
  }

  private _togglePivotLocked(): void {
    const p = this.planner;
    if (!p.store.scene3d) p.store.scene3d = { preset: 'night' };
    const cur = resolvePivotMode(this._sc3());
    if (cur.locked) p.store.scene3d.pivotLocked = false;
    else delete p.store.scene3d.pivotLocked;
    if (p.store.scene3d.freeMovement === undefined && cur.free) p.store.scene3d.freeMovement = true;
    p.save(); p.emitConfig();
    this.requestUpdate();
  }

  private _toggleAutoFollow(): void {
    const p = this.planner;
    if (!p.store.scene3d) p.store.scene3d = { preset: 'night' };
    p.store.scene3d.autoFollow = !p.store.scene3d.autoFollow;
    p.save(); p.emitConfig();
    this.requestUpdate();
  }

  private _saveCurrentView(): void {
    const v = this._renderer?.cameraView();
    if (!v) return;
    const name = prompt('Name this view:', `View ${(this.planner.store.views3d?.length ?? 0) + 1}`);
    if (!name) return;
    const p = this.planner;
    if (!p.store.views3d) p.store.views3d = [];
    p.store.views3d.push({ id: newId('vw'), name, pos: v.pos, target: v.target });
    p.save(); p.emitConfig();
    this.requestUpdate();
  }

  private _deleteSavedView(): void {
    const p = this.planner;
    const views = p.store.views3d ?? [];
    if (!views.length) return;
    const name = prompt(`Delete which view?\n${views.map(v => v.name).join(', ')}`, views[views.length - 1].name);
    if (!name) return;
    const idx = views.findIndex(v => v.name === name);
    if (idx < 0) return;
    views.splice(idx, 1);
    p.save(); p.emitConfig();
    this.requestUpdate();
  }

  override firstUpdated(): void {
    void this._setup();
  }

  // Re-apply the card-local Sims-cam force when the card's config changes live
  // (the visual editor re-emits on every keystroke). scene3dOverride needs no
  // hook — _sc3() re-reads it every tick.
  override updated(changed: Map<string, unknown>): void {
    if (changed.has('simsCamOverride') && this._renderer) this._applySimsCamOverride();
  }

  // Card lifecycle: a dashboard may detach + re-attach the SAME element on a
  // view switch. firstUpdated runs only once, so re-run the renderer setup on
  // reconnect once it has been torn down. In the app this element is always
  // recreated fresh on a 2D↔3D switch, so `_initialized` is false at the first
  // connect and this is a no-op.
  override connectedCallback(): void {
    super.connectedCallback();
    if (this._initialized && !this._renderer) {
      void this.updateComplete.then(() => {
        if (this.isConnected && !this._renderer) void this._setup();
      });
    }
  }

  private async _setup(): Promise<void> {
    let mod: typeof import('../three-renderer.js');
    try {
      mod = await import('../three-renderer.js');
    } catch (err) {
      this._area.innerHTML =
        '<div style="padding:20px;color:#ef9a9a;font-size:13px">' +
        'Failed to load 3D renderer module.<br><pre style="font-size:11px;color:#aaa">' +
        ((err as Error).message || String(err)) + '</pre></div>';
      return;
    }
    // Detached during the download: mark initialized so a later re-attach of the
    // same element re-runs _setup (connectedCallback gates on it).
    if (!this.isConnected) { this._initialized = true; return; }
    if (this._renderer) return;     // a concurrent _setup (re-attach) won
    this._renderer = new mod.ThreeDRenderer(this._area);
    await this._renderer.load();
    this._ro = new ResizeObserver(() => {
      const w = this._area.clientWidth || 600, h = this._area.clientHeight || 400;
      this._renderer?.resize(w, h);
    });
    this._ro.observe(this._area);
    // Alt+click IDENTIFY needs the modifier, and the renderer's click callback
    // carries no event. Record it from a CAPTURE-phase pointerdown on the
    // container: pointerdown always precedes the click that fires the callback,
    // and capturing on the ancestor beats the renderer's own canvas listeners.
    this._area.addEventListener('pointerdown',
      (e: PointerEvent) => { this._lastAltKey = e.altKey; }, true);
    this._area.addEventListener('mousedown',
      (e: MouseEvent) => { this._lastAltKey = e.altKey; }, true);
    // Fixture click → toggle whatever entity is bound (uses entity's actual
    // domain so a "switch" fixture bound to a light entity does light.toggle).
    this._renderer.onFixtureClick(({ kind, entity_id, fixtureId, hex }) => {
      const p = this.planner;
      if (!this.interactive) return;   // view-mode card: no device interaction
      // Alt+click IDENTIFY (edit only): select + name the fixture instead of
      // actuating it, so the sidebar jumps to its row. Same planner entry point
      // the 2D sweep uses, so labels + selection can't diverge between views.
      // There is no 3D callout in v1 — the sidebar navigation IS the payoff.
      if (this._lastAltKey && p.uiMode === 'edit') {
        const k = IDENTIFY_KIND_FOR_CLICK[kind];
        if (k) p.identifyItem(k, fixtureId);
        return;   // never falls through to a toggle
      }
      // Live aircraft → open the flight detail card. Not a placed fixture and
      // nothing to actuate: the click is pure inspection, so it opens in edit
      // AND kiosk and refuses only in view (like the alarm/thermostat modals).
      if (kind === 'flight') {
        if (p.uiMode === 'view') return;
        this.dispatchEvent(new CustomEvent('open-flight-info', {
          bubbles: true, composed: true, detail: { hex: hex ?? fixtureId },
        }));
        return;
      }
      // Alarm keypad → open the control/status modal (view mode: no interaction).
      if (kind === 'alarm') {
        if (p.uiMode === 'view') return;
        this.dispatchEvent(new CustomEvent('open-alarm', {
          bubbles: true, composed: true, detail: { id: fixtureId },
        }));
        return;
      }
      // Thermostat → open the climate control modal (view mode: no interaction).
      if (kind === 'thermostat') {
        if (p.uiMode === 'view') return;
        this.dispatchEvent(new CustomEvent('open-thermostat', {
          bubbles: true, composed: true, detail: { id: fixtureId },
        }));
        return;
      }
      // Action button → fire its configured HA service (kiosk fires; view refuses
      // inside fireAction). Also stamps the 3D cap-press animation.
      if (kind === 'action') {
        const b = byFixtureId(p.floor().actionButtons, fixtureId);
        if (b) { p.fireAction(b); this._renderer?.pressActionButton(b.id); }
        return;
      }
      // Safety fixture. Siren → controllable: toggle the bound siren.*/switch.*
      // (or flip localState when unbound). Smoke/CO/gas/leak detector → unbound:
      // manual test trigger (flip localState); bound: display-only no-op.
      if (kind === 'safety') {
        const s = byFixtureId(p.floor().safetySensors, fixtureId);
        if (!s) return;
        if (s.kind === 'siren') { p.triggerSiren(s); return; }
        if (p.uiMode === 'view' || entity_id) return;
        p.toggleItem(s);
        return;
      }
      // Alert beacon → acknowledge (bound alert.*) or demo-flip (unbound).
      // acknowledgeAlertBeacon refuses in view mode; kiosk allowed.
      if (kind === 'alert') {
        const ab = byFixtureId(p.floor().alertBeacons, fixtureId);
        if (ab) p.acknowledgeAlertBeacon(ab);
        return;
      }
      // Robot → run/dock (bound) or demo toggle (unbound). Refuses in view mode.
      if (kind === 'robot') {
        const ro = byFixtureId(p.floor().robots, fixtureId);
        if (ro) p.toggleRobot(ro);
        return;
      }
      // Projector → toggle projecting (bound entity / unbound localState).
      // toggleItem refuses in view mode; kiosk flips are session-only.
      if (kind === 'projector') {
        const pr = byFixtureId(p.floor().projectors, fixtureId);
        if (pr) p.toggleItem(pr);
        return;
      }
      // Water valve → open/close (toggleValve gates allowControl + domain dispatch;
      // valve.* picks open_valve/close_valve by state, never a blind toggle).
      if (kind === 'valve') {
        const vv = byFixtureId(p.floor().valves, fixtureId);
        if (vv) p.toggleValve(vv);
        return;
      }
      // Smart plug → toggle the outlet (like a switch), gated by allowControl.
      if (kind === 'plug') {
        const pg = byFixtureId(p.floor().plugs, fixtureId);
        if (pg && pg.allowControl !== false) p.toggleItem(pg);
        return;
      }
      // Sprinkler head → toggle (bound switch/valve via toggleEntity, or unbound flip).
      if (kind === 'sprinkler') {
        const sz = byFixtureId(p.floor().sprinklerZones, fixtureId);
        if (sz) p.toggleItem(sz);
        return;
      }
      // Door lock deadbolt → toggle lock.lock/unlock (bound) or lockLocalState
      // (unbound). Refuses in view mode (handled inside toggleDoorLock).
      if (kind === 'lock') {
        const dr = byFixtureId(p.floor().doors, fixtureId);
        if (dr) p.toggleDoorLock(dr);
        return;
      }
      // Door panel (all eight kinds: swing / gate / garage / sliding / pocket /
      // double / french / sliding_glass) → open/close. Routed through the SAME
      // Planner.toggleItem the 2D `doorMove` click-vs-drag branch and the 2D
      // kiosk branch use, so bound covers (partial position) and unbound
      // localState flips can never diverge between the views. toggleItem refuses
      // in view mode; kiosk fires (session-only — save() no-ops outside edit).
      // The lock deadbolt keeps its own 'lock' tag and is resolved above.
      if (kind === 'door') {
        const dr = byFixtureId(p.floor().doors, fixtureId);
        if (dr) p.toggleItem(dr);
        return;
      }
      // Curtain drape → open/close the drapes on its window. Resolved BEFORE
      // 'window' both here and in the raycast walker, mirroring 2D, where
      // `hitWindowCurtain` outranks `hitWindow` (the door-lock precedent).
      // toggleCurtain owns the whole dispatch (state-picked cover service /
      // switch toggle / display-only binary_sensor / unbound curtainPos flip)
      // and refuses in view mode.
      if (kind === 'curtain') {
        const wn = byFixtureId(p.floor().windows, fixtureId);
        if (wn) p.toggleCurtain(wn);
        return;
      }
      // Window sash → open/close. Same reasoning as doors; 2D's `hitWindow` is
      // span-based, so any part of the window assembly (sash, mullion, bay
      // casework, roller shade) maps to the one window toggle.
      if (kind === 'window') {
        const wn = byFixtureId(p.floor().windows, fixtureId);
        if (wn) p.toggleItem(wn);
        return;
      }
      // Stove/oven body → toggle its persistent doorOpen flag (the oven door).
      // The on/off entity binding is reached via dblclick / sidebar, not here.
      if (kind === 'appliance') {
        if (p.uiMode === 'view') return;
        const fu = byFixtureId(p.floor().furniture, fixtureId);
        if (fu) { fu.doorOpen = !fu.doorOpen; p.save(); p.emitConfig(); }
        return;
      }
      // A logic light is a read-only computed display even when it also carries
      // an entity_id (toggleItem's guard; toggleEntity below would bypass it).
      if (kind === 'light' && byFixtureId(p.floor().lights, fixtureId)?.logic?.entityId) return;
      // toggleEntity/toggleItem refuse in view-only mode.
      if (entity_id) { p.toggleEntity(entity_id); return; }
      // Unbound fixture → local control: resolve the item by kind + id and flip
      // its localState (media = TV/wall_tv furniture).
      const f = p.floor();
      const item = kind === 'light' ? byFixtureId(f.lights, fixtureId)
        : kind === 'switch' ? byFixtureId(f.switches, fixtureId)
        : byFixtureId(f.furniture, fixtureId);
      if (item) p.toggleItem(item);
    });
    // Avatar device interaction: a synthetic rig finished its reach at an UNBOUND
    // device → flip its localState session-only (never persisted). Resolve the
    // namespaced id (L/S/F) back to the fixture and route through avatarToggleItem
    // (which enforces the gate + the bound-item refusal). Mirrors the
    // onFixtureClick → toggleItem flow so the renderer never imports the planner.
    this._renderer.onAvatarInteract((id) => {
      const p = this.planner;
      const f = p.floor();
      const prefix = id[0], raw = id.slice(1);
      const item = prefix === 'L' ? byFixtureId(f.lights, raw)
        : prefix === 'S' ? byFixtureId(f.switches, raw)
        : prefix === 'F' ? byFixtureId(f.furniture, raw)
        : undefined;
      if (item) p.avatarToggleItem(item);
    });
    // Valetudo room-map overlay: tap a segment → confirm + publish clean/set.
    // Edit + kiosk; view refuses inside cleanVacuumSegment.
    this._renderer.onVacSegClick(({ robotId, segId }) => {
      const p = this.planner;
      if (!this.interactive) return;   // view-mode card: no device interaction
      if (p.uiMode === 'view') return;
      if (this._lastAltKey && p.uiMode === 'edit') return;   // Alt = identify, not clean
      const ro = byFixtureId(p.floor().robots, robotId);
      if (!ro) return;
      const map = p.vacuumMaps[robotId];
      const seg = map?.segments.find(s => s.id === segId);
      const name = seg?.name?.trim() || `Room ${segId}`;
      if (typeof confirm === 'function' && !confirm(`Clean ${name}?`)) return;
      p.cleanVacuumSegment(ro, segId);
    });
    this._renderer.onFixtureDblClick(({ kind, entity_id, fixtureId }) => {
      const p = this.planner;
      if (!this.interactive) return;   // view-mode card: no device interaction
      if (p.uiMode === 'view') return;
      // Alt is the IDENTIFY modifier — never a binding modal (see onFixtureClick).
      if (this._lastAltKey && p.uiMode === 'edit') return;
      // Aircraft have no dblclick action — the first tap already opened the
      // detail card, and there is nothing to bind.
      if (kind === 'flight') return;
      // Doors + windows have NO 2D dblclick action either (the 2D dblclick chain
      // never tests hitDoor/hitWindow — binding lives in the sidebar editors), so
      // a second 3D tap must stay a no-op rather than inventing a picker here.
      if (kind === 'door' || kind === 'window' || kind === 'curtain') return;
      const f = p.floor();

      // Bound media furniture (TVs): open the media control modal. Unbound in
      // edit → pick a media_player entity (only reachable in 2D today since
      // unbound TVs aren't raycast targets, but kept for symmetry).
      if (kind === 'media') {
        const fu0 = byFixtureId(f.furniture, fixtureId);
        // Mailbox reuses the 'media' click tag (single click raises/lowers the
        // flag via toggleItem) but its REAL bindings (count + flag sensors)
        // live on mailCount in the sidebar's _mailboxRows, not entity_id — so
        // dblclick is a deliberate no-op, never a picker.
        if (fu0 && fu0.kind === 'mailbox') return;
        // Bins reuse the 'media' click tag but bind a binary_sensor ('on'/'full'
        // = full), not a media_player. Single click already toggles full/empty.
        if (fu0 && isBinKind(fu0.kind)) {
          if (p.uiMode === 'edit' && !entity_id) {
            this.dispatchEvent(new CustomEvent('open-entity-picker', {
              bubbles: true, composed: true,
              detail: {
                domain: 'binary_sensor',
                onPick: (id: string) => { fu0.entity_id = id; p.save(); p.emitConfig(); },
              },
            }));
          }
          return;
        }
        // Wet bathroom pieces (sinks / bathtub / shower / toilet) reuse the
        // 'media' click tag (single click runs/stops the water — for the toilet,
        // fires the flush one-shot). Dblclick binds a switch/binary_sensor
        // (in-use / occupancy state), never a media_player.
        if (fu0 && isWetBathKind(fu0.kind)) {
          if (p.uiMode === 'edit' && !entity_id) {
            this.dispatchEvent(new CustomEvent('open-entity-picker', {
              bubbles: true, composed: true,
              detail: {
                domain: ['switch', 'binary_sensor'],
                onPick: (id: string) => { fu0.entity_id = id; p.save(); p.emitConfig(); },
              },
            }));
          }
          return;
        }
        // Climate/airflow appliances reuse the 'media' click tag (single click
        // toggles). Dblclick binds a climate/fan/switch (AC/fans) or climate/switch
        // (heaters), NOT a media_player.
        if (fu0 && isClimateApplianceKind(fu0.kind)) {
          if (p.uiMode === 'edit' && !entity_id) {
            const heater = fu0.kind === 'space_heater' || fu0.kind === 'wall_heater' || fu0.kind === 'towel_warmer';
            this.dispatchEvent(new CustomEvent('open-entity-picker', {
              bubbles: true, composed: true,
              detail: {
                domain: heater ? ['climate', 'switch'] : ['climate', 'fan', 'switch'],
                onPick: (id: string) => { fu0.entity_id = id; p.save(); p.emitConfig(); },
              },
            }));
          }
          return;
        }
        // Mechanical/utility appliances likewise ride the 'media' click tag but
        // bind their own per-kind domains, never a media_player.
        if (fu0 && isMechanicalApplianceKind(fu0.kind)) {
          if (p.uiMode === 'edit' && !entity_id) {
            this.dispatchEvent(new CustomEvent('open-entity-picker', {
              bubbles: true, composed: true,
              detail: {
                domain: mechanicalBindDomains(fu0.kind),
                onPick: (id: string) => { fu0.entity_id = id; p.save(); p.emitConfig(); },
              },
            }));
          }
          return;
        }
        if (entity_id) {
          this.dispatchEvent(new CustomEvent('open-media-config', {
            bubbles: true, composed: true, detail: { entityId: entity_id },
          }));
        } else if (p.uiMode === 'edit') {
          const fu = byFixtureId(f.furniture, fixtureId);
          if (fu) this.dispatchEvent(new CustomEvent('open-entity-picker', {
            bubbles: true, composed: true,
            detail: {
              domain: 'media_player',
              onPick: (id: string) => { fu.entity_id = id; p.save(); p.emitConfig(); },
            },
          }));
        }
        return;
      }

      // Stove/oven: dblclick binds the on/off entity (single click toggles the
      // oven door). Bound → no config modal exists, so no-op.
      if (kind === 'appliance') {
        if (p.uiMode !== 'edit') return;
        const fu = byFixtureId(f.furniture, fixtureId);
        if (fu && !fu.entity_id) this.dispatchEvent(new CustomEvent('open-entity-picker', {
          bubbles: true, composed: true,
          detail: {
            domain: 'switch',
            onPick: (id: string) => { fu.entity_id = id; p.save(); p.emitConfig(); },
          },
        }));
        return;
      }

      // Fan / fan_light light-fixtures: open the combined light+fan control.
      if (kind === 'light') {
        const l = byFixtureId(f.lights, fixtureId);
        if (l && (l.iconKind === 'fan' || l.iconKind === 'fan_light')) {
          const lightEnt = p.isLightEntity(l.entity_id) ? l.entity_id : null;
          const fanEnt = l.fanEntity
            || (l.entity_id && l.entity_id.startsWith('fan.') ? l.entity_id : null);
          if (lightEnt || fanEnt) {
            this.dispatchEvent(new CustomEvent('open-light-config', {
              bubbles: true, composed: true,
              detail: { entityId: lightEnt, fanEntityId: fanEnt },
            }));
          } else if (p.uiMode === 'edit') {
            this.dispatchEvent(new CustomEvent('open-entity-picker', {
              bubbles: true, composed: true,
              detail: {
                domain: 'fan',
                onPick: (id: string) => { l.fanEntity = id; p.save(); p.emitConfig(); },
              },
            }));
          }
          return;
        }
      }

      if (p.isLightEntity(entity_id)) {
        this.dispatchEvent(new CustomEvent('open-light-config', {
          bubbles: true, composed: true, detail: { entityId: entity_id },
        }));
      } else if (p.uiMode !== 'edit') {
        return;  // kiosk: no binding pickers
      } else if (!entity_id) {
        const arr = kind === 'light' ? f.lights : f.switches;
        const it = byFixtureId(arr, fixtureId);
        if (!it) return;
        this.dispatchEvent(new CustomEvent('open-entity-picker', {
          bubbles: true, composed: true,
          detail: {
            domain: kind,
            onPick: (id: string) => { it.entity_id = id; p.save(); p.emitConfig(); },
          },
        }));
      }
    });
    this._initialized = true;
    this._applySimsCamOverride();
    this._startSync();
  }

  // Card-local Sims-cam force, applied once the renderer is ready. The dimetric
  // FRAMING is only applied when the card gave no explicit cam/view3d — an
  // explicit camera template must win over the preset pose — but the 45° azimuth
  // SNAP is enabled either way (it's a behavior, not a pose). The 3D-bar button
  // stays live afterwards so a kiosk user can still flip it for the session.
  private _applySimsCamOverride(): void {
    const ov = this.simsCamOverride;
    if (ov == null || !this._renderer) return;
    this._simsCamOn = ov;
    if (ov) {
      const tpl = this.planner?.urlTemplate;
      const hasCamTemplate = !!(tpl && (tpl.cam || tpl.view3d));
      if (!hasCamTemplate) this._renderer.applyViewPreset('sims');
    }
    this._renderer.setSimsCam(ov);
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    // Final (un-throttled) pose write before the renderer goes away, so a
    // 3D→2D switch or a card detach doesn't lose up to PERSIST_MS of framing.
    if (this._renderer?.loaded && this.planner) {
      try { this._persistCam3d(this._renderer, this.planner, this.planner.floor(), true); }
      catch { /* teardown must never throw */ }
    }
    this._ro?.disconnect();
    this._renderer?.destroy();
    this._renderer = null;
    this._resetForReconnect();
  }

  // Everything below describes what the (now destroyed) renderer ALREADY HAS.
  // A reattached card builds a FRESH renderer in connectedCallback → _setup, so
  // every one of these must return to its first-connect value or the new scene
  // stays empty: the dirty keys would still match and no update* would fire
  // (weather / bg-text keys carry no configRev, so nothing would ever re-run
  // them), and the camera would sit at the constructor's default pose because
  // the boot-pose latch and URL template are already "done".
  private _resetForReconnect(): void {
    // Every `_key*` dirty key (reflective, so a key added later can't be missed).
    const self = this as unknown as Record<string, unknown>;
    for (const k of Object.keys(self)) {
      if (k.startsWith('_key') && typeof self[k] === 'string') self[k] = '';
    }
    this._lastFloorId = null;          // re-runs the floor-switch hard reset
    this._lastFloorW = this._lastFloorD = this._lastFloorElev = 0;
    this._tplPending = true; this._tplStart = 0;
    this._bootPoseDone = false; this._bootStart = 0;
    this._bootFramedKey = ''; this._savedProbeKey = ''; this._userPosed = false;
    this._persistAt = 0; this._persistSig = '';
    this._simsCamOn = false;           // _setup re-applies the card override
    this._modelText = null; this._modelLoading = false; this._modelMiss = '';
    this._bgWindApplied = '';
    this._memoStore.clear();
    this._trigPrevOn.clear(); this._actionTrigAt.clear(); this._recentTrigs.length = 0;
  }

  private _lastFloorId: string | null = null;
  // Previous floor's rect, kept beside `_lastFloorId` so a switch can translate
  // the camera by the scene-frame delta (see floorSwitchCameraDelta).
  private _lastFloorW = 0;
  private _lastFloorD = 0;
  // …and its elevation above the world ground plane, for the switch delta's Y
  // term (the ground plane is fixed; the active slab is always at scene y=0).
  private _lastFloorElev = 0;
  // Recent-trigger tracking for thought bubbles: prev on/off per interactive
  // fixture (light / switch / TV) keyed by item id, and a rolling list of the
  // last few transitions (world mm + wall-clock). Fed into ActivityContext each
  // tick; pruned to 45 s / 8 entries; cleared on floor switch.
  private _trigPrevOn = new Map<string, boolean>();
  private _recentTrigs: { kind: 'light_on' | 'light_off' | 'fireplace' | 'tv' | 'doorbell' | 'action_button'; x: number; y: number; at: number }[] = [];
  // Per-button last press-time seen (de-dupes an actionPressFx entry into ONE
  // recent-trigger push). Cleared on floor switch with the other trigger state.
  private _actionTrigAt = new Map<string, number>();
  // ?view3d= / ?cam= template application. Saved views live in the HA store,
  // which loads async — retry each tick until found, then fall back to the
  // default iso framing if the named view never appears.
  private _tplPending = true;
  private _tplStart = 0;

  private _applyUrlTemplate(): void {
    if (!this._tplPending || !this._renderer?.loaded) return;
    const p = this.planner;
    const tpl = p.urlTemplate;
    if (!tpl.cam && !tpl.view3d) { this._tplPending = false; return; }
    if (!this._tplStart) this._tplStart = performance.now();
    if (tpl.cam && tpl.cam.length === 6) {
      const c = tpl.cam;
      this._renderer.setCameraView([c[0], c[1], c[2]], [c[3], c[4], c[5]]);
      this._tplPending = false;
      return;
    }
    const want = (tpl.view3d ?? '').toLowerCase();
    const v = (p.store.views3d ?? []).find(x =>
      x.id === tpl.view3d || x.name.toLowerCase() === want);
    if (v) {
      this._renderer.setCameraView(v.pos, v.target);
      this._tplPending = false;
    } else if (performance.now() - this._tplStart > 15000) {
      // Named view no longer exists — fail back to the default framing.
      this._renderer.applyViewPreset('iso');
      this._tplPending = false;
    }
  }

  // ── Boot camera pose + device-local retention ─────────────────────────────
  //
  // THE BUG this fixes: the renderer's constructor parks the camera at a FIXED
  // `(0, 9000, -6000)` looking at the origin, and nothing ever re-framed it —
  // `_applyUrlTemplate` bails immediately when there is no `cam=` / `view3d=`
  // (the `applyViewPreset('iso')` in it is only the fallback for a NAMED view
  // that never resolved). So every reload landed on a pose whose distance
  // (~10.8 m) is independent of the plan: on a 20 m house the Iso framing is
  // ~3× further out, which is exactly the reported "zoomed in a lot".
  //
  // PRECEDENCE (highest first):
  //   1. URL / card `cam=` or `view3d=`  — kiosk links must keep working, so
  //      the whole block below goes inert the moment a template exists.
  //   2. The device-local saved pose for THIS config + floor (`viewPersist`).
  //   3. The default framing (`iso`, or `sims` when a card forced Sims cam),
  //      computed against the REAL floor rect.
  //
  // (3) is a LATCH, not a one-shot: `Planner.store` is served from the
  // localStorage cache first and replaced when HA's authoritative body lands,
  // so the floor rect can change out from under the first framing. While the
  // user has not posed the camera and the boot window is open, a changed rect
  // re-frames. Any manual gesture (`cameraGestures()`) or a view-bar / saved-
  // view / Sims click (`_markPosed`) closes the latch immediately — the camera
  // is never yanked out from under someone's hands.
  private static readonly BOOT_REFRAME_MS = 20000;
  private _bootPoseDone = false;
  private _bootStart = 0;
  private _bootFramedKey = '';   // `${floorId}|${w}|${d}` the default framing used
  private _savedProbeKey = '';   // `${configId}|${floorKey}` already looked up in storage
  private _userPosed = false;

  /** Close the boot re-framing latch: the user has explicitly posed the view. */
  private _markPosed(): void { this._userPosed = true; this._bootPoseDone = true; }

  private _applyBootPose(r: ThreeDRenderer, p: Planner,
                         f: import('../types.js').Floor): void {
    if (this._bootPoseDone) return;
    if (!this._bootStart) this._bootStart = performance.now();
    // Stale-chunk safe: an older renderer chunk has no cameraGestures().
    if ((r.cameraGestures?.() ?? 0) > 0) this._userPosed = true;
    // The saved pose is only consulted once the config registry has loaded —
    // `activeConfigId` is a placeholder until then, and restoring against it
    // could hand one config's pose to another. Until it lands, the default
    // framing below keeps the view correct.
    const tpl = p.urlTemplate;
    // Probe storage at most ONCE per (config, floor rect) — a miss must not
    // re-parse localStorage on every frame of the boot window.
    const probeKey = `${p.activeConfigId}|${f.id}|${f.w}|${f.d}`;
    let saved: { pos: [number, number, number]; target: [number, number, number] } | null = null;
    if (p.viewPersist && p.configIndex && !tpl.cam && !tpl.view3d && probeKey !== this._savedProbeKey) {
      this._savedProbeKey = probeKey;
      saved = loadCam3d(browserViewStorage(), p.activeConfigId, f.id, f.w, f.d);
    }
    const dec = resolveBootPose({
      hasTemplate: !!(tpl.cam || tpl.view3d),
      userPosed: this._userPosed,
      saved,
      floorKey: `${f.id}|${f.w}|${f.d}`,
      framedKey: this._bootFramedKey,
      elapsedMs: performance.now() - this._bootStart,
      windowMs: ThreeView.BOOT_REFRAME_MS,
      simsDefault: this.simsCamOverride === true,
    });
    this._bootFramedKey = dec.framedKey;
    if (dec.restore) r.setCameraView(dec.restore.pos, dec.restore.target);
    // Framed AFTER every update* in the tick, so the renderer's `_fw`/`_fd` are
    // already this floor's and even the FIRST frame lands on the real rect.
    else if (dec.framePreset) r.applyViewPreset(dec.framePreset);
    if (dec.done) this._bootPoseDone = true;
  }

  // Throttled write of the current camera pose (device-local, `viewPersist`
  // only — see Planner.viewPersist for why cards opt out). Rides the existing
  // per-tick `cameraView()` read, writes at most every PERSIST_MS and only when
  // the rounded pose actually changed, so a still camera costs one comparison.
  // Skipped while auto-follow / cinematic orbit drive the camera: those are
  // machine poses that re-establish themselves on load, and persisting them
  // would mean a localStorage write every throttle window, forever.
  private static readonly PERSIST_MS = 1200;
  private _persistAt = 0;
  private _persistSig = '';

  private _persistCam3d(r: ThreeDRenderer, p: Planner,
                        f: import('../types.js').Floor, force = false): void {
    if (!p.viewPersist || !p.configIndex) return;
    const sc = this._sc3();
    if (sc?.autoFollow || sc?.cinematicOrbit) return;
    const now = performance.now();
    if (!force && now - this._persistAt < ThreeView.PERSIST_MS) return;
    this._persistAt = now;
    const v = r.cameraView();
    if (!v) return;
    const rd = (n: number): number => Math.round(n);
    const sig = `${p.activeConfigId}|${f.id}|${v.pos.map(rd).join(',')}|${v.target.map(rd).join(',')}`;
    if (sig === this._persistSig) return;
    this._persistSig = sig;
    saveCam3d(browserViewStorage(),
      { configId: p.activeConfigId, floorId: f.id, pos: v.pos, target: v.target });
  }

  // Thin wrapper over the shared resolver (src/time-of-day.ts) — kept so the
  // tick call site and the _keyFloor dependency stay put. Checked every tick;
  // the result feeds _keyFloor, so the scene only rebuilds when it changes.
  private _effectivePreset(
    sc: import('../types.js').Scene3D,
    states: Record<string, import('../types.js').HassState>,
  ): import('../types.js').ScenePreset {
    // W2 weather lighting modifier: when affectLighting is on, a live weather
    // condition can downgrade a bright day preset to dusk (see resolveScenePreset).
    const p = this.planner;
    const w = p.store.weather;
    const wnow = p.weatherNow;
    const weatherMod = wnow
      ? { condition: wnow.condition, affect: w?.affectLighting !== false }
      : undefined;
    // Demo weather source: an authored sun elevation REPLACES the `sun.sun` read
    // in clock mode, so a demo midnight really does light the scene as night.
    return resolveScenePreset(sc, states, weatherMod, demoSunAltAz(w)?.elevDeg ?? null);
  }

  // W2: derive the renderer WeatherFxState from planner.weatherNow, mapping the
  // meteorological wind bearing into the PLAN frame (geo θ when calibrated, else
  // plan-north-relative). Returns a no-effect 'sunny' state whenever the layer
  // is off, effects3d is disabled, or there's no live weather — updateWeather
  // then clears any active particles / fog.
  private _weatherFxState(layers: import('../types.js').Layers2D): WeatherFxState {
    const p = this.planner;
    const w = p.store.weather;
    const wnow = p.weatherNow;
    const states = p.hass?.states ?? {};
    // Effect-resolution flow (W3): the weatherFx LAYER + the effects3d MASTER +
    // the presence of live weather gate every effect-GROUP member; each member
    // ALSO honors its own per-key toggle (weatherEffectEnabled). `sunPosition`
    // (orients the sun light) and `sunDisc` (the sky backdrop's sun sprite) are
    // lighting/sky behaviors, not group members, so both are gated ONLY on their
    // own key + a live source — never on effects3d or the layer.
    const groupOn = layers.weatherFx !== false && w?.effects3d !== false && !!wnow;
    const mk = (k: import('../types.js').WeatherEffectKey) => groupOn && weatherEffectEnabled(w, k);
    const effects: Record<import('../types.js').WeatherEffectKey, boolean> = {
      precip: mk('precip'), fog: mk('fog'), lightning: mk('lightning'),
      wind: mk('wind'), clouds: mk('clouds'), frost: mk('frost'),
      puddles: mk('puddles'), precipForecast: mk('precipForecast'),
      sunPosition: !!wnow && weatherEffectEnabled(w, 'sunPosition'),
      sunDisc: !!wnow && weatherEffectEnabled(w, 'sunDisc'),
    };

    // DC-D alert beacon severity: gated by the weatherFx LAYER + effects3d MASTER
    // + the alerts.beacon toggle — but NOT on a live weather source (an active
    // alert must show even under "Clear"). Undefined when off / no alert.
    const beaconGate = layers.weatherFx !== false && w?.effects3d !== false
      && w?.alerts?.beacon !== false;
    const alertSeverity = beaconGate
      ? (worstAlertSeverity(p.weatherAlerts ?? []) ?? undefined)
      : undefined;

    // Phase 3: sky backdrop + moon prop. skyBackdrop defaults ON when a weather
    // source is configured (Scene3D.skyBackdrop overrides). moonPhase = the bound
    // moon.* entity's raw 8-state string (read opportunistically each tick, like
    // sun.sun below — no _isSlowEntity entry needed; the RAF re-reads states and
    // _keyWeather folds the phase so updateWeather rebuilds on a phase change).
    const sc3 = this._sc3();
    const skyBackdrop = sc3?.skyBackdrop ?? (w != null);
    // Demo source: an authored phase WINS over the bound entity; absent leaves
    // the real path (bound entity, else the renderer's full-moon default) alone.
    const moonPhase = demoMoonPhase(w)
      ?? (w?.moonEntity ? (states[w.moonEntity]?.state ?? null) : null);
    // "That's no moon" — a pure display flag; the phase machinery is unchanged
    // (see _moonTexture). Folded into weatherRebuildKey's skyBucket because the
    // face is picked when the texture is built.
    const moonStation = w?.moonStation === true;

    // Fitted geo θ recovers plan-north from calibration (else θ = 0 = plan-north).
    const fit = p.geoFit();
    const theta = fit && fit.transform.quality !== 'none' ? fit.transform.thetaRad : 0;
    const c = Math.cos(theta), s = Math.sin(theta);

    // Astronomically-correct sky observer: prefer the calibrated geo origin
    // (real lat/lon + real plan-north θ), else a bare weather lat/lon (θ = 0 =
    // plan +Y is north), else null → the renderer keeps the decorative sky.
    let observer: { lat: number; lon: number } | null = null;
    if (fit && fit.transform.quality !== 'none'
        && isFinite(fit.transform.originLat) && isFinite(fit.transform.originLon)) {
      observer = { lat: fit.transform.originLat, lon: fit.transform.originLon };
    } else if (w && w.lat != null && w.lon != null && isFinite(w.lat) && isFinite(w.lon)) {
      observer = { lat: w.lat, lon: w.lon };
    }

    if (!wnow) {
      return {
        condition: 'sunny', intensity01: 0, windKmh: 0, windBearingPlanRad: null,
        isDay: true, effects, alertSeverity, skyBackdrop, moonPhase, moonStation,
        observer, skyRotRad: theta,
      };
    }

    // Meteorological bearing = direction wind blows FROM (deg CW from geo north).
    // Wind blows TOWARD from+180. Map that geo direction into the plan frame.
    let planRad: number | null = null;
    if (wnow.windBearing != null && isFinite(wnow.windBearing)) {
      const b = ((wnow.windBearing + 180) * Math.PI) / 180;   // toward-direction, geo
      const east = Math.sin(b), north = Math.cos(b);
      const dx = c * east - s * north, dy = s * east + c * north;
      planRad = Math.atan2(dy, dx);
    }

    // Sun azimuth (compass ° CW from true north) → PLAN-frame azimuth degrees via
    // the same geo θ mapping used for wind; elevation passed raw. Absent → null.
    // Read through solar.ts — the SINGLE home for this math, shared with the
    // sun-tracking solar-panel fixture so the scene's sun light and the panel
    // can never disagree about where the sun is (each attribute still resolves
    // independently, so a half-populated sun entity degrades exactly as before).
    //
    // The demo weather source overrides BOTH here — this single stamp is what
    // the scene sun light, the sky sun disc, the star daylight gate and every
    // _keyWeather sun bucket read, so overriding at the stamp covers them all.
    // The authored azimuth is a COMPASS bearing (like sun.sun's own attribute),
    // so it goes through the SAME compassToPlanDeg mapping — never a fork.
    let sunAzimuthDeg: number | null = null;
    let sunElevationDeg: number | null = null;
    const demoSun = demoSunAltAz(w);
    if (demoSun) {
      sunAzimuthDeg = compassToPlanDeg(demoSun.azDeg, theta);
      sunElevationDeg = demoSun.elevDeg;
    } else {
      const sun = states['sun.sun'];
      if (sun) {
        const attrs = sun.attributes as Record<string, unknown> | undefined;
        sunAzimuthDeg = sunAzimuthPlanDeg(attrs?.azimuth, theta);
        sunElevationDeg = sunElevationDegOf(attrs?.elevation);
      }
    }

    return {
      condition: wnow.condition,
      intensity01: conditionIntensity(wnow.condition),
      windKmh: wnow.windKmh ?? 0,
      windBearingPlanRad: planRad,
      isDay: wnow.isDay,
      effects,
      cloudCoverage: wnow.cloudCoverage ?? null,
      visibilityKm: wnow.visibilityKm ?? null,
      windGustKmh: wnow.windGustKmh ?? null,
      apparentC: wnow.apparentC ?? null,
      rainSoon: wnow.rainSoon,
      sunAzimuthDeg,
      sunElevationDeg,
      alertSeverity,
      skyBackdrop,
      moonPhase,
      moonStation,
      observer,
      skyRotRad: theta,
    };
  }

  private _tickFails = 0;
  private _startSync(): void {
    const tick = () => {
      // Always reschedule first so a thrown exception below cannot leave the
      // sync loop dead with the previous floor's meshes still in the scene.
      this._raf = requestAnimationFrame(tick);
      try {
        this._tickOnce();
        if (this._tickFails) { this._tickFails = 0; this._hideTickError(); }
      } catch (err) {
        console.error('three-view sync tick failed:', err);
        // A one-off bad frame recovers silently, but a PERSISTENTLY failing
        // tick used to render as an inexplicable frozen/blank view (the iOS
        // app has no console). Surface the actual error on screen instead.
        if (++this._tickFails === 30) this._showTickError(err);
      }
    };
    this._raf = requestAnimationFrame(tick);
  }

  private _showTickError(err: unknown): void {
    this._hideTickError();
    const d = document.createElement('div');
    d.id = 'three-tick-error';
    d.style.cssText = 'position:absolute;left:8px;bottom:8px;right:8px;z-index:30;' +
      'background:rgba(120,20,20,0.92);color:#ffd7d7;font-size:11px;padding:8px 10px;' +
      'border-radius:6px;max-height:40%;overflow:auto;white-space:pre-wrap;word-break:break-all';
    d.textContent = '3D view is failing to render:\n' +
      ((err as Error)?.stack || (err as Error)?.message || String(err));
    this._area.appendChild(d);
  }
  private _hideTickError(): void {
    this._area.querySelector('#three-tick-error')?.remove();
  }

  // Dirty keys per scene group. Each update* call rebuilds geometry +
  // materials from scratch, so we gate them: rebuild only when the inputs
  // that feed that group actually changed. Key strings are cheap to build
  // (string concat of revision counters + relevant entity states) compared
  // to the geometry churn they prevent.
  private _keyFloor = '';
  private _keyDoors = '';
  private _keySensors = '';
  private _keyMotion = '';
  private _keyEnv = '';
  private _keyInfo = '';
  private _keyActions = '';
  private _keyBle = '';
  private _keyAlarm = '';
  private _keyCalendar = '';
  private _keyThermo = '';
  private _keySafety = '';
  private _keyAlert = '';
  private _keyRobots = '';
  private _keyNowPlaying = '';
  private _keyCameras = '';
  private _keyProjectors = '';
  private _keyValves = '';
  private _keyPlugs = '';
  private _keyCamAlerts = '';
  private _keyPzones = '';
  private _keyGround = '';
  private _keyPool = '';
  private _keySprinklers = '';
  private _keyFlagpoles = '';
  private _keySolar = '';
  private _keyHeatmap = '';
  private _keyVacMap = '';
  private _keyPresence = '';
  private _keyLights = '';
  private _keyZones = '';
  private _keyHalos = '';
  private _keyGhost = '';
  private _keyNeighborhood = '';
  private _keyGps = '';
  private _keyCompass = '';
  private _keyWeather = '';
  private _keyBgText = '';
  // Last wind pushed via setBgWind (`rad|kmh`), so an unchanged wind costs one
  // string compare per tick.
  private _bgWindApplied = '';
  private _keyFlights = '';
  // Per-tick STRUCTURAL key parts (point strings, wall hash, the appliance /
  // interactive furniture filter) memoized so an idle tick is string compares,
  // not a rebuild of every polygon string. Valid while configRev, the floor id
  // and the source array's identity + length all match — every edit path that
  // changes them bumps configRev (emitConfig); identity + length also catch a
  // list replaced / grown without one. Cleared on disconnect.
  private _memoStore = new Map<string, { rev: number; fid: string; arr: unknown; len: number; v: unknown }>();
  private _memo<T>(slot: string, arr: readonly unknown[] | undefined, build: () => T): T {
    const p = this.planner, fid = p.store.currentFloorId ?? '';
    const len = arr ? arr.length : -1;
    const m = this._memoStore.get(slot);
    if (m && m.rev === p.configRev && m.fid === fid && m.arr === arr && m.len === len) return m.v as T;
    const v = build();
    this._memoStore.set(slot, { rev: p.configRev, fid, arr, len, v });
    return v;
  }
  // Tier 2 glass-house transit puppets already triggered (`${personId}:${at}`) so
  // one transit spawns at most one puppet. Runtime-only; grows negligibly.
  private _spawnedPuppets = new Set<string>();

  private _tickOnce(): void {
      // Step targets/robots ONLY when no 2D canvas is mounted to do it (a
      // 3D-only Lovelace card). With a 2D canvas registered, its RAF is the
      // single stepper (Planner.stepperViews).
      if (!(this.planner.stepperViews > 0)) this.planner.advanceFrame(performance.now());
      const r = this._renderer; if (!r || !r.loaded) return;
      const p = this.planner;
      this._applyUrlTemplate();
      p.lastCam3d = r.cameraView();
      const f = p.floor();
      const states = p.hass?.states ?? {};
      const stOf = (id: string | null | undefined): string =>
        id ? `${states[id]?.state ?? '?'}` : '-';
      // Hard reset all per-floor groups when the floor changes — belt-and-
      // suspenders so a stale renderer state never bleeds across floors.
      // Also clear the dirty keys so everything rebuilds.
      if (this._lastFloorId !== f.id) {
        // Keep the camera on the SAME WORLD POINT across the switch. The scene
        // frame is floor-dim-derived (_w(wx, wy, h) = (fw/2 − wx, h, wy − fd/2)),
        // so a floor with different w/d shifts every piece of content in scene
        // coords and the untouched camera would appear to jump. Equal dims →
        // exact no-op. Auto-follow / cinematic orbit / sims-cam snap all ease
        // from the CURRENT pose, so they simply continue from the compensated
        // one. Skipped on the very first tick (no previous floor).
        // The frame is ALSO elevation-derived now: the active slab always builds
        // at scene y=0, so switching to a floor at a different elevation slides
        // the (fixed) world ground plane, the neighborhood overlay and the other
        // glass-house stories by the elevation difference. dy = prevElev −
        // nextElev keeps the camera at the same height ABOVE GROUND, which is
        // what makes the fixed ground plane actually read as fixed.
        if (this._lastFloorId !== null) {
          const { dx, dz, dy } = floorSwitchCameraDelta(
            this._lastFloorW, this._lastFloorD, f.w, f.d,
            this._lastFloorElev, floorElevationMm(p.store.floors, f.id));
          if (dx !== 0 || dz !== 0 || dy !== 0) {
            const cv = r.cameraView();
            if (cv) {
              r.setCameraView(
                [cv.pos[0] + dx, cv.pos[1] + dy, cv.pos[2] + dz],
                [cv.target[0] + dx, cv.target[1] + dy, cv.target[2] + dz],
              );
            }
          }
        }
        this._lastFloorId = f.id;
        r.clearTransientGroups();
        this._keyFloor = this._keyDoors = this._keySensors = '';
        this._keyMotion = this._keyEnv = this._keyInfo = this._keyActions = this._keyBle = this._keyAlarm = this._keyCalendar = this._keyThermo = this._keySafety = this._keyAlert = '';
        this._keyCameras = this._keyProjectors = this._keyValves = this._keyPlugs = this._keyCamAlerts = this._keyPzones = this._keyNowPlaying = '';
        this._keyGround = this._keyPool = this._keySprinklers = this._keyFlagpoles = this._keySolar = '';
        this._keyHeatmap = '';
        this._keyVacMap = '';
        this._keyPresence = '';
        this._keyLights = this._keyZones = this._keyHalos = '';
        this._keyGhost = this._keyNeighborhood = this._keyGps = this._keyCompass = this._keyWeather = this._keyBgText = '';
        // The flight shell is home-anchored (NOT floor-relative, like the sky) —
        // its rigs survive the floor switch, but the key must re-run so the
        // anchor re-resolves against the new floor rect.
        this._keyFlights = '';
        this._trigPrevOn.clear();
        this._actionTrigAt.clear();
        this._recentTrigs.length = 0;
      }
      // Track the rendered floor's rect + elevation every tick (not just on a
      // switch) so a floor-edge resize / an elevation edit / a reorder (which
      // moves an AUTO elevation) can't leave the switch delta reading stale.
      this._lastFloorW = f.w;
      this._lastFloorD = f.d;
      this._lastFloorElev = floorElevationMm(p.store.floors, f.id);

      // Layer visibility (shared with the 2D layer flags): group-scoped
      // layers are cheap per-tick visible flips; furniture + bg gate at
      // floor build time below (they live inside _floorGroup).
      const layers = p.store.layers2d ?? {};
      // Effective scene config: store.scene3d + this card's `scene:` override.
      const sc3o = this._sc3();
      r.setLayerVisibility(layers);
      r.setPlumbobs((sc3o?.plumbobs) !== false);

      // Auto-follow camera flag (cheap; the renderer does the per-frame easing).
      r.setAutoFollow(!!sc3o?.autoFollow);
      // Cinematic slow-orbit flag (renderer advances the azimuth per frame).
      r.setCinematicOrbit(!!sc3o?.cinematicOrbit);

      // Camera below-horizon + independent H/V FOV. Both setters self-guard
      // (no-op unless the value changed) so calling them every tick is free —
      // no dirty key needed; the values change only on a settings edit.
      r.setBelowHorizon(sc3o?.belowHorizon === true);
      r.setFov(sc3o?.fovV ?? 50, sc3o?.fovH ?? null);

      // Camera pivot policy (pivotLocked absent = true, freeMovement absent =
      // false): keep the orbit pivot pinned to the plan centre. Under glass house the
      // whole stack is on screen, so the pivot is the union centre of every
      // ENABLED floor; otherwise it's this floor's own rect centre. World mm →
      // scene coords through the SAME `_w()` mapping the renderer uses
      // (sceneX = fw/2 − wx, sceneZ = wy − fd/2) against the ACTIVE floor's
      // frame — exactly how ghost floors are mapped, so the union centre lands
      // where the stacked stories actually are. For the current-floor case this
      // reduces to (0, 0). Self-guarding setter → no dirty key needed.
      const pivotWorld = sc3o?.glassHouse
        ? floorsUnionCenter(p.enabledFloors())
        : { x: f.w / 2, y: f.d / 2 };
      const pv = resolvePivotMode(sc3o);
      // `pivotWorld` doubles as the plan rect's HALF-EXTENTS in both branches,
      // which is exact rather than a coincidence: the non-glass case is the
      // active floor's own centre (w/2, d/2) of the rect 0..w x 0..d, and
      // `floorsUnionCenter` returns (max(w)/2, max(d)/2) — the centre of the
      // union rect 0..max(w) x 0..max(d). Centre and half-extent are the same
      // number for any rect anchored at the origin. Consumed only by the
      // zoom-to-cursor containment (see `setCameraPivot`).
      r.setCameraPivot(pv.locked, pv.free,
                       f.w / 2 - pivotWorld.x, pivotWorld.y - f.d / 2,
                       { halfW: pivotWorld.x, halfD: pivotWorld.y,
                         zoomToCursor: sc3o?.zoomToCursor === true });

      // Floor / walls / furniture / bg: structural + effective lighting
      // preset (auto modes flip it as the sun/lux sensor moves) + per-floor
      // look overrides + build-time-gated layers.
      const scBase = sc3o ?? { preset: 'night' as const };
      const effPreset = this._effectivePreset(scBase, states);
      // ── FIXED WORLD GROUND PLANE (the single injection point) ──────────────
      // The active slab always builds at scene y=0, so the renderer's whole
      // "surroundings level" machinery (backdrop grid, _neighborhoodGroup,
      // yardFill, _groundYAt / _itemGroundY / _yardGroundY and every outdoor
      // item that rides them) is expressed RELATIVE TO THE ACTIVE SLAB. Feeding
      // it the raw user offset therefore made the ground implicitly ride
      // whichever story was selected. Composing the offset ONCE here —
      //     effGroundMm = clamped user offset − active floor's elevation
      // — pins the ground plane in the world and lets the floors sit relative to
      // it: viewing story 1 (auto elevation 3000) puts the grade 3000 mm below
      // the slab, a basement at −2800 puts it 2800 mm ABOVE, and a floor whose
      // elevation straddles the plane is bisected by it. Nothing downstream in
      // the renderer changes.
      //
      // The clamp order matters: resolveGroundLevelMm bounds the USER's stored
      // value at ±10 000, then the elevation is subtracted — the EFFECTIVE value
      // is deliberately unbounded (a 3rd story alone is −9000).
      //
      // The hole-punch rule ("yard-fill wall-loop holes only at level ≥ 0")
      // composes correctly: an elevated active floor has effGround < 0, so the
      // grade runs continuously UNDER the raised pad — exactly right.
      //
      // Because this is injected into scMerged, every consumer inherits it with
      // no further plumbing: updateFloor (grid y, _neighborhoodGroup y,
      // _groundLevel → _groundYAt and the flights anchor), updateGhostFloors,
      // and — via the `groundLevelMm` local below — updateGroundAreas and the
      // bg-text builders. Dirty keys: _keyFloor / _keyGhost / _keyNeighborhood
      // ride configRev (an elevation edit calls emitConfig), _keyGround and
      // _keyBgText fold the effective value explicitly (they consume it), and a
      // floor switch clears every key outright.
      const effGroundMm =
        resolveGroundLevelMm(scBase.groundLevelMm) - floorElevationMm(p.store.floors, f.id);
      const scMerged = { ...scBase, ...(f.look3d ?? {}), preset: effPreset,
                         groundLevelMm: effGroundMm };
      // The `geo` layer's 3D pins (landmarks + GPS devices) build in a dedicated
      // _gpsGroup under the _keyGps dirty key below (not part of keyFloor).
      // Appliance in-use indicators + fridge door swings build inside
      // updateFloor (furniture lives in _floorGroup), so their effective states
      // must be part of _keyFloor or the LED / open door wouldn't update on a
      // state change (configRev only bumps on structural edits). Compact hash of
      // each appliance's on/off + any bound fridge door sensor.
      // The QUALIFYING set (def resolution + the kind predicates below) is pure
      // config, so it is resolved once per configRev/floor (_memo) and only the
      // live state terms run per tick.
      const applQual = this._memo('applQual', f.furniture, () => f.furniture.filter(fu => {
        const def = resolveFurnitureDef(fu, p.store.customObjects);
        const hasEvMail = isVehicleKind(fu.kind) || fu.kind === 'ev_charger' ||
          fu.kind === 'mailbox' || !!fu.evCharger || !!fu.mailCount;
        const isPlant = isDroopPlant(fu, p.store.customObjects) &&
          (!!fu.moistureEntity || fu.plantDemoThirsty !== undefined);
        return !(furnitureCat(def) !== 'appliance' && !isBinKind(fu.kind) && !isSpeakerKind(fu.kind) && !isScreenKind(fu.kind) && !isWetBathKind(fu.kind) && !hasEvMail && !isPlant && !isClimateApplianceKind(fu.kind));
      }));
      const applianceKey = applQual.map(fu => {
        // Bins (outdoor cat) also carry a bound/local state (full/empty) that
        // drives the 3D lid pivot inside updateFloor — fold it in too. Home-theater
        // speakers fold their media_player state so the driver pulse (built inside
        // updateFloor, present only while 'playing') rebuilds on a playback change.
        // Vehicles (car ghost/solid + EV charge indicator), EV chargers (port LED
        // status + charging pulse), and mailboxes (count badge + flag/lid) also
        // carry bound state that drives their 3D build — fold them in too.
        // Plant droop (#soil moisture): a bound (or demo-toggled) plant folds its
        // thirsty flip so the 3D foliage rebuild re-seeds the droop target (the ease
        // itself is per-frame). Unbound plants with no demo toggle never qualify.
        const isPlant = isDroopPlant(fu, p.store.customObjects) &&
          (!!fu.moistureEntity || fu.plantDemoThirsty !== undefined);
        // Projection screens are cat 'theater', not appliance, but their bound
        // state DRIVES the 3D build (the ceiling panel's retract target), so
        // they fold into the hash exactly like speakers (isSpeakerKind precedent).
        // (Membership is decided by the memoized `applQual` filter above.)
        const on = p.effectiveState(fu)?.state ?? '-';
        const door = fu.doorEntity ? stOf(fu.doorEntity) : '';
        // Per-device power glow (#8): bucket the live power reading to 50 W so the
        // LED-intensity rebuild only fires on a meaningful step (power can be
        // chatty; the live-path RAF reads 2D directly, so bucketing suffices here).
        let pw = '';
        if (fu.powerEntity) {
          const w = parseFloat(states[fu.powerEntity]?.state ?? '');
          pw = isFinite(w) ? String(Math.round(w / 50)) : 'x';
        }
        // Rounded temperature (stove/oven/fridge) so the 3D temp sprite rebuilds
        // on a 1° step; doorOpen so the oven-door blend target is current.
        let tp = '';
        if (fu.tempEntity) {
          const t = parseFloat(states[fu.tempEntity]?.state ?? '');
          tp = isFinite(t) ? String(Math.round(t)) : 'x';
        }
        // Screen bias light (home-theater arc): tv/wall_tv glow behind the screen,
        // built inside updateFloor. Fold the config + bound-entity (or AUTO) on
        // state so the halo rebuilds on a flip. AUTO mode already tracks `on`.
        // Deliberately kept literal (NOT isScreenKind): projection screens have
        // no backlight to bias — see the note at SCREEN_SURFACE_KINDS.
        let bias = '';
        if ((fu.kind === 'tv' || fu.kind === 'wall_tv') && fu.biasLight) {
          const be = fu.biasLight.entityId;
          bias = `${be ? stOf(be) : 'auto'}:${fu.biasLight.color ?? ''}`;
        }
        // EV charging (car port / charger LED): status entity state + a 100 W
        // power bucket. Mailbox: count + lid-sensor state. When ANY charger's
        // status flips, its hash term changes → the whole floor rebuilds, which
        // also refreshes an adjacent car's charge indicator.
        let ev = '';
        if (fu.evCharger) {
          const s = fu.evCharger.statusEntity ? stOf(fu.evCharger.statusEntity) : '';
          const w = fu.evCharger.powerEntity ? parseFloat(states[fu.evCharger.powerEntity]?.state ?? '') : NaN;
          ev = `${s}:${isFinite(w) ? Math.round(w / 100) : ''}`;
        }
        let mail = '';
        if (fu.mailCount) {
          const c = fu.mailCount.countEntity ? stOf(fu.mailCount.countEntity) : '';
          const fl = fu.mailCount.flagEntity ? stOf(fu.mailCount.flagEntity) : '';
          mail = `${c}:${fl}`;
        }
        // Climate/airflow appliances (climate batch): the built-in `on` term
        // (effectiveState.state) already captures the climate MODE / fan on-off,
        // but the 3D build ALSO reads hvac_action (heating/cooling/idle → running
        // + vent color) and, for bladed fans, the fan percentage/direction (blade
        // rps seed). Fold those attributes in so a same-mode action/speed change
        // still rebuilds the floor (re-seeds the vent/rotor).
        let clim = '';
        if (isClimateApplianceKind(fu.kind) || isMechanicalApplianceKind(fu.kind)) {
          const cst = p.effectiveState(fu);
          const ca = (cst?.attributes ?? {}) as Record<string, unknown>;
          const pct = isBladedFanKind(fu.kind) && typeof ca.percentage === 'number'
            ? Math.round((ca.percentage as number) / 5) : '';
          clim = `${ca.hvac_action ?? ''}:${pct}:${ca.direction ?? ''}`;
          // A secondary print-progress sensor drives the growing print box —
          // fold its state in so the model tracks it live (powerEntity idiom:
          // _keyFloor recomputes per tick, no _isSlowEntity entry needed).
          // BUCKETED to 2% (the 50 W power-bucket idiom): a printer pushes a
          // fresh percentage every few seconds and the RAW string re-keyed the
          // WHOLE floor group each time. 2% is finer than the print box is
          // visibly resolvable, so nothing is lost. Non-numeric states (a
          // string status / unavailable) pass through verbatim.
          if (fu.printProgressEntity) {
            const raw = stOf(fu.printProgressEntity);
            const pp = parseFloat(raw);
            clim += `:${isFinite(pp) ? Math.round(pp / 2) : raw}`;
          } else if (fu.kind === 'printer_3d') {
            // Progress may instead be an ATTRIBUTE of the bound entity, which
            // moves while the state string stays 'printing'.
            const pp = printerProgress(cst);
            clim += `:${pp == null ? '' : Math.round(pp / 2)}`;
          }
        }
        // Network rack: the ONE derived value the 3D build consumes is the
        // aggregate health band, so hash THAT (not the raw member states) —
        // a flapping diagnostic sensor that doesn't change the band can't
        // thrash the floor rebuild. cpu/temp are cosmetic sidebar readouts and
        // deliberately stay out of the key.
        let rack = '';
        if (isRackKind(fu.kind) && fu.rack) {
          rack = rackHealth((fu.rack.problemEntities ?? []).map(id => ({ id, state: states[id]?.state ?? null })));
          rack += `:${fu.rack.shape ?? ''}`;
        }
        // "Job done" badge (event-focused thought bubbles): the appliance's
        // finished-window flag drives a blue emissive badge built inside
        // updateFloor, so fold it in — no new dirty key (research §D).
        const jd = p.applianceJustFinished(fu) ? 1 : 0;
        // Plant thirsty flag ('t' thirsty / 'h' healthy / 'x' no reading, or the
        // unbound demo toggle) — a boolean so it only flips on a threshold crossing.
        let moist = '';
        if (isPlant) {
          const rd = fu.moistureEntity ? parseFloat(states[fu.moistureEntity]?.state ?? '') : NaN;
          const thr = fu.moistureThreshold ?? PLANT_MOISTURE_DEFAULT_THRESHOLD;
          moist = isFinite(rd) ? (plantThirsty(rd, thr) ? 't' : 'h') : (fu.plantDemoThirsty ? 't' : 'h');
        }
        return `${fu.id}:${on}:${door}:${pw}:${tp}:${fu.doorOpen ? 1 : 0}:${bias}:${ev}:${mail}:${jd}:${moist}:${clim}:${rack}`;
      }).filter(Boolean).join(',');
      // Room occupancy glow (#1): fold each occupancy-bound room's on/off into
      // _keyFloor so the tinted floor patch rebuilds on an occupancy flip.
      const roomOccKey = (f.rooms ?? [])
        .filter(rm => rm.occupancyEntity)
        .map(rm => `${rm.id}:${stOf(rm.occupancyEntity!)}`).join(',');
      // Selected custom-recipe piece → its id drives the 3D front-arrow decal
      // built inside updateFloor. Selection (activeFurnitureId) is runtime-only
      // and does NOT bump configRev, so it must be folded into _keyFloor
      // explicitly. Scoped to CUSTOM pieces (they lack the 2D front chevron's 3D
      // equivalent) so selecting an ordinary furniture piece never churns the
      // floor rebuild.
      const selFu = f.furniture.find(x => x.id === p.activeFurnitureId);
      const selCustomId = (selFu && (selFu.customKindId || selFu.vehicleModelId)) ? selFu.id : '';
      // effGroundMm is folded in explicitly: updateFloor is what parks the
      // backdrop grid + _neighborhoodGroup at the grade and stores _groundLevel
      // for _groundYAt / the flights anchor. configRev already covers every path
      // that can change it (a scene3d edit, an elevationMm edit, a floor
      // reorder) and a floor switch clears the key outright — the term documents
      // the dependency and makes it immune to a future non-configRev path.
      // HA-area room naming: an unnamed room bound to an area displays that
      // area's name. The renderer's label builder takes rooms straight off the
      // floor, so the resolution happens HERE (the registry lives on the
      // Planner, not in the lazy 3D chunk) — a shallow copy carrying resolved
      // names. `areaRoomKey` folds the resolved text into _keyFloor because the
      // registry lands asynchronously; a rebind rides configRev anyway.
      const areaRoomKey = (f.rooms ?? [])
        .filter(rm => !rm.name.trim() && rm.haAreaId)
        .map(rm => `${rm.id}:${p.roomAreaName(rm) ?? ''}`).join(',');
      const keyFloor = `${p.configRev}|${effPreset}|${effGroundMm}|` +
        `${layers.furniture !== false}|${layers.appliances !== false}|` +
        `${layers.bg !== false}|${layers.walls !== false}|` +
        `${layers.grid !== false}|${layers.ground !== false}|` +
        `${layers.labels !== false}|${applianceKey}|${roomOccKey}|${selCustomId}|${areaRoomKey}|` +
        // POST-MERGE glassHouse / wallCutaway: a card's live `scene3dOverride`
        // edit changes them WITHOUT a configRev bump, and updateFloor bakes both
        // (slab/wall/stairs build opacity, cutaway tags).
        `${!!sc3o?.glassHouse}|${sc3o?.wallCutaway !== false}`;
      if (keyFloor !== this._keyFloor) {
        this._keyFloor = keyFloor;
        // Only copy when an area name actually supplies a label — the untouched
        // path stays byte-identical (same Floor object identity).
        let fBuild = f;
        if (areaRoomKey) {
          fBuild = { ...f, rooms: (f.rooms ?? []).map(rm => {
            const an = (!rm.name.trim() && rm.haAreaId) ? p.roomAreaName(rm) : null;
            return an ? { ...rm, name: an } : rm;
          }) };
        }
        // customObjects edits bump configRev (via emitConfig) → keyFloor flips
        // → the placed recipe instance rebuilds as its own live preview.
        // Floor-void shaft depth: the drop from this slab to the next ENABLED
        // storey below (a nominal storey when nothing is under it). Pure +
        // config-only — it moves only with floor elevations / enable flags /
        // ordering, all of which bump configRev, so _keyFloor already covers
        // it; no new dirty-key input is needed.
        const voidDepthMm = voidDepthBelowMm(p.store.floors, f.id);
        r.updateFloor(fBuild, scMerged, layers, p.store.customObjects,
                      id => states[id] || null, selCustomId || null,
                      fuId => p.applianceJustFinished({ id: fuId }), voidDepthMm);
      }

      // Glass-house ghost floors: every OTHER story as a translucent shell.
      // Cheap to rebuild; keyed on the glassHouse flag + active floor id.
      // Story offsets are now elevation-driven (see updateGhostFloors), so the
      // per-floor elevations join the key. configRev covers every write path
      // today (elevationMm edit, floor reorder, add/delete); the explicit term
      // documents it. Compact — one number per floor.
      const ghostElevKey = p.store.floors
        .map(fl => floorElevationMm(p.store.floors, fl.id)).join(',');
      const keyGhost = `${p.configRev}|${!!scBase.glassHouse}|${f.id}|${ghostElevKey}|` +
        `${layers.furniture !== false}|${layers.appliances !== false}`;
      if (keyGhost !== this._keyGhost) {
        this._keyGhost = keyGhost;
        // Elevations are resolved from the FULL floors array — the AUTO value is
        // index-derived, so building the map from the enabled-only list handed to
        // the renderer would re-stack every other story's auto elevation the
        // moment one floor was disabled. configRev (in keyGhost) covers an
        // elevationMm edit.
        const ghostElev: Record<string, number> = {};
        for (const fl of p.store.floors) ghostElev[fl.id] = floorElevationMm(p.store.floors, fl.id);
        r.updateGhostFloors(
          p.store.floors.filter(fl => !fl.disabled || fl.id === f.id),
          f.id, scMerged, p.store.customObjects, layers, ghostElev);
      }

      // Neighborhood overlay (OpenFreeMap — Wave 2: buildings). Floor-relative
      // (maps through the active frame like ghost floors), so it's cleared on a
      // floor switch above and rebuilt here. neighborhoodRev bumps on every
      // extraction (a completed async fetch / align nudge) so a fresh solve
      // triggers exactly one rebuild; opacity/color changes ride configRev.
      const nbCfg = p.store.neighborhood;
      const nbData = (nbCfg?.enabled && p.neighborhoodData) ? p.neighborhoodData : null;
      const nbL = nbCfg?.layers;
      // The road-ribbon cap scales with the fetch radius (the 600 default was
      // tuned at 500 m and would eat the far half of a 3 km overlay).
      const nbRoadCap = roadCapForRadius(p.neighborhoodRadiusM());
      const keyNeighborhood = `${p.configRev}|${p.neighborhoodRev}|${layers.neighborhood !== false}|` +
        `${nbCfg?.opacity ?? 1}|${nbCfg?.colorBuildings ?? ''}|${nbCfg?.colorRoads ?? ''}|${nbCfg?.colorWater ?? ''}|${nbCfg?.colorLanduse ?? ''}|` +
        `${nbL?.buildings !== false ? 1 : 0}${nbL?.roads !== false ? 1 : 0}${nbL?.water !== false ? 1 : 0}${nbL?.landuse === true ? 1 : 0}|${nbData ? '1' : '0'}|${nbRoadCap}`;
      if (keyNeighborhood !== this._keyNeighborhood) {
        this._keyNeighborhood = keyNeighborhood;
        r.updateNeighborhood(nbData,
          nbData ? { opacity: nbCfg?.opacity, colorBuildings: nbCfg?.colorBuildings, colorRoads: nbCfg?.colorRoads, colorWater: nbCfg?.colorWater, colorLanduse: nbCfg?.colorLanduse, maxRoads: nbRoadCap } : null);
      }

      // Glass-house transit puppet (Tier 2 stretch): when glass-house is on and a
      // FRESH viaLink transit touches the current floor, spawn one scripted rig
      // walking the source stair's run across STORY_H. Gated entirely on the
      // glassHouse flag (turn it off → never spawns). One puppet per transit.
      if (scBase.glassHouse) this._maybeSpawnTransitPuppet(p, f.id, r);

      // Imported 3D model: reload text from IDB when rev changes; rebuild
      // mesh when transform/opacity/visibility changes.
      this._syncModel(f);

      // Doors + windows: structural + bound entity states. Door lock entities
      // (display-only deadbolt) fold in too so a lock/unlock rebuilds the panel.
      // `openKey` also buckets a cover's current_position (5% steps) so a garage
      // door / window blind rebuilds as it partially opens (state alone stays
      // 'opening'/'open' while the position slides).
      const openKey = (id: string | null | undefined): string => {
        const s = id ? states[id] : null;
        if (!s) return '-';
        const pos = (s.attributes as Record<string, unknown> | undefined)?.current_position;
        return typeof pos === 'number' ? `${s.state}:${Math.round(pos / 5)}` : s.state;
      };
      // effGroundMm is folded in explicitly: door / window panels inherit their
      // host wall segment's vertical base, and a free-standing (yard) wall now
      // follows the surroundings grade. configRev + the floor-switch key clear
      // already cover every way the effective level can change today — this is
      // belt-and-braces so the two builders can never disagree about the grade.
      const keyDoors = `${p.configRev}|${effGroundMm}|` +
        f.doors.map(d => `${openKey(d.entity_id)}:${stOf(d.lockEntity)}:${d.lockControl === 'display' ? 'd' : 'f'}`).join(',') + '|' +
        f.windows.map(w => `${openKey(w.entity_id)}:${openKey(w.coverEntity)}:${openKey(w.curtain?.entityId)}`).join(',');
      if (keyDoors !== this._keyDoors) {
        this._keyDoors = keyDoors;
        r.updateDoorsWindows(f.doors, f.windows, id => states[id] || null);
      }

      // Doorbell transient pulses (generic flash-then-decay primitive). Resolve
      // each ring to its door's span centre; pass fresh pulses while any exist and
      // an empty list once to clear (the renderer no-ops when idle).
      const nowMs = Date.now();
      const pulses: import('../three-renderer.js').TransientPulse[] = [];
      for (const ring of p.doorbellRings) {
        const ageS = (nowMs - ring.at) / 1000;
        if (ageS > 4) continue;
        const dd = f.doors.find(x => x.id === ring.doorId);
        if (!dd) continue;
        const c = doorSpanCenter(dd);
        pulses.push({ x: c.x, y: c.y, ageS, kind: 'doorbell' });
      }
      r.updateDoorbellPulses(pulses);

      // Sensors: structural + pose entities (height / tilt numbers) +
      // coverage-wedge toggle.
      const keySensors = `${p.configRev}|${p.store.coverage}|` + f.sensors.map(s => {
        const d = p.discBy[s.id];
        return `${stOf(d?.sensorHeight)}:${stOf(d?.mountAngle)}`;
      }).join(',');
      if (keySensors !== this._keySensors) {
        this._keySensors = keySensors;
        r.updateSensors(f.sensors, s => {
          const d = p.discBy[s.id];
          if (!d) return null;
          const hRaw = d.sensorHeight ? states[d.sensorHeight]?.state : undefined;
          const aRaw = d.mountAngle   ? states[d.mountAngle]?.state   : undefined;
          const height = hRaw !== undefined ? parseFloat(hRaw) : NaN;
          const tilt   = aRaw !== undefined ? parseFloat(aRaw) : NaN;
          return {
            height: isFinite(height) ? height : 40,
            tilt:   isFinite(tilt)   ? tilt   : 0,
          };
        }, p.store.coverage);
      }

      // Motion sensors: structural + entity states + visibility toggle.
      const keyMotion = `${p.configRev}|${p.store.showMotionZones !== false}|` +
        f.motionSensors.map(m => stOf(m.entity_id)).join(',');
      if (keyMotion !== this._keyMotion) {
        this._keyMotion = keyMotion;
        r.updateMotionSensors(f.motionSensors, id => states[id] || null,
                              p.store.showMotionZones !== false);
      }

      // Environmental sensors: structural + bound entity readings.
      const keyEnv = `${p.configRev}|` +
        f.envSensors.map(en => stOf(en.entity_id)).join(',');
      if (keyEnv !== this._keyEnv) {
        this._keyEnv = keyEnv;
        r.updateEnvSensors(f.envSensors, id => states[id] || null);
      }

      // Info cards: structural + bound entity reading + color/layer. Clock/date
      // cards carry a static `clk` token (their text repaints per-frame inside
      // the renderer, no rebuild); entity cards fold their live state string.
      // A `relativeTime` entity card ("5 min ago") likewise re-formats inside
      // the renderer as the clock moves — only a NEW state rebuilds it here.
      const keyInfo = `${p.configRev}|${p.store.layers2d?.info !== false}|` +
        (f.infoCards ?? []).map(ic =>
          (ic.displayMode ?? 'entity') !== 'entity'
            ? `${ic.id}:clk`
            : `${ic.id}:${stOf(ic.entity_id)}`).join(',');
      if (keyInfo !== this._keyInfo) {
        this._keyInfo = keyInfo;
        r.updateInfoCards(f.infoCards ?? [], id => states[id] || null,
                          p.store.layers2d, { now: new Date(), imperial: p.store.imperial });
      }

      // Action buttons: structural + bound-script running state (a running script
      // holds a steady glow). The press animation is renderer-side (per-frame from
      // the synced press-time map), so it needs NO key. Rides the switches layer.
      const keyActions = `${p.configRev}|${p.store.layers2d?.switches !== false}|` +
        (f.actionButtons ?? []).map(b =>
          `${b.id}:${Math.round(b.x)}:${Math.round(b.y)}:${Math.round(b.rotation ?? 0)}:${b.wallMount === false ? 'f' : 'w'}:` +
          `${b.actionKind ?? 'toggle'}:${b.color ?? ''}:${b.hidden ? 'h' : ''}:` +
          `${b.entity_id?.startsWith('script.') ? (stOf(b.entity_id)) : ''}`).join(',');
      if (keyActions !== this._keyActions) {
        this._keyActions = keyActions;
        r.updateActionButtons(f.actionButtons ?? [], id => states[id] || null);
      }
      // Per-frame: keep the 3D cap-press animation fed from ALL fire paths.
      r.syncActionPresses(p.actionPressFx);

      // BLE proxies: purely structural (no bound live state) — key on config
      // rev + the fixture list so a placement / hide / delete rebuilds it.
      const keyBle = `${p.configRev}|` +
        (f.bleProxies ?? []).map(b => `${b.id}:${Math.round(b.x)}:${Math.round(b.y)}:${b.hidden ? 'h' : ''}`).join(',');
      if (keyBle !== this._keyBle) {
        this._keyBle = keyBle;
        r.updateBleProxies(f.bleProxies ?? []);
      }

      // Alarm keypads: structural + effective state (bound entity or unbound
      // localState). Rebuild on a placement / state change.
      const keyAlarm = `${p.configRev}|` +
        (f.alarmPanels ?? []).map(a =>
          `${a.id}:${Math.round(a.x)}:${Math.round(a.y)}:${Math.round(a.rotation ?? 0)}:${p.effectiveState(a)?.state ?? '-'}`).join(',');
      if (keyAlarm !== this._keyAlarm) {
        this._keyAlarm = keyAlarm;
        r.updateAlarmPanels(f.alarmPanels ?? [], id => states[id] || null);
      }

      // Wall calendars: structural (placement/rotation/binding) + a coarse event
      // hash (count + first-event start bucket) so a refreshed agenda rebuilds
      // the plaque texture. Events come from the Planner poll, not entity state.
      const calList = f.calendarPanels ?? [];
      // LOCAL calendar day: the plaque paints a "today" header + relative event
      // lines, so it must repaint at midnight even when no event changed.
      let calDay = 0;
      if (calList.length) { const d = new Date(); calDay = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); }
      const keyCalendar = `${p.configRev}|${calDay}|` + calList.map(cp => {
        const evs = p.calendarEvents[cp.id] ?? [];
        return `${cp.id}:${Math.round(cp.x)}:${Math.round(cp.y)}:${Math.round(cp.rotation ?? 0)}:` +
          `${(cp.calendarIds ?? []).join('+')}:${evs.length}:${evs[0]?.start ?? '-'}:${evs[0]?.summary ?? '-'}`;
      }).join(',');
      if (keyCalendar !== this._keyCalendar) {
        this._keyCalendar = keyCalendar;
        r.updateCalendarPanels(calList, p.calendarEvents);
      }

      // Thermostats: structural + climate state. mode + hvac_action drive the
      // plate/vent color; the setpoint + current temp feed the readout — bucket
      // temps to ~0.5° to avoid float-jitter rebuilds (the vent particles animate
      // per-frame via _advanceVents, so only mode/action/temp CHANGES rebuild).
      const b05 = (v: unknown) => { const n = Number(v); return isFinite(n) ? Math.round(n * 2) / 2 : '-'; };
      const keyThermo = `${p.configRev}|` +
        (f.thermostats ?? []).map(t => {
          const st = p.effectiveState(t);
          const a = (st?.attributes ?? {}) as Record<string, unknown>;
          return `${t.id}:${Math.round(t.x)}:${Math.round(t.y)}:${Math.round(t.rotation ?? 0)}:` +
            `${st?.state ?? '-'}:${a.hvac_action ?? '-'}:${b05(a.current_temperature)}:` +
            `${b05(a.temperature)}:${b05(a.target_temp_low)}:${b05(a.target_temp_high)}:${t.localTemp ?? '-'}`;
        }).join(',');
      if (keyThermo !== this._keyThermo) {
        this._keyThermo = keyThermo;
        r.updateThermostats(f.thermostats ?? [], id => states[id] || null);
      }

      // Smoke / CO detectors: structural + effective state. An ALARMING detector
      // pulses (rings animate via performance.now() inside the builder), so any
      // live alarm on the floor forces a per-frame rebuild — the fireplace idiom.
      const safetyList = f.safetySensors ?? [];
      const hasLiveAlarm = safetyList.some(s => p.effectiveState(s)?.state === 'on');
      const keySafety = hasLiveAlarm ? `${Math.random()}` :
        `${p.configRev}|` + safetyList.map(s =>
          `${s.id}:${Math.round(s.x)}:${Math.round(s.y)}:${s.kind}:${p.effectiveState(s)?.state ?? '-'}`).join(',');
      if (keySafety !== this._keySafety) {
        this._keySafety = keySafety;
        r.updateSafetySensors(safetyList, id => states[id] || null);
      }

      // Alert beacons: structural + resolved beacon state. An ACTIVE beacon
      // pulses (rings animate via performance.now() inside the builder), so any
      // active beacon on the floor forces a per-frame rebuild — the safety idiom.
      const beaconList = f.alertBeacons ?? [];
      const hasActiveBeacon = beaconList.some(b => p.effectiveState(b)?.state === 'on');
      const keyAlert = hasActiveBeacon ? `${Math.random()}` :
        `${p.configRev}|` + beaconList.map(b =>
          `${b.id}:${Math.round(b.x)}:${Math.round(b.y)}:${b.hidden ? 'h' : ''}:${p.effectiveState(b)?.state ?? '-'}`).join(',');
      if (keyAlert !== this._keyAlert) {
        this._keyAlert = keyAlert;
        r.updateAlertBeacons(beaconList, id => states[id] || null);
      }

      // Robot DOCKS are static (build-time): key on config rev + the fixture
      // list + kind/binding. The moving robot BODIES are updated every frame from
      // Planner.robotStates just below (persistent rigs — not dirty-keyed).
      const robotList = f.robots ?? [];
      const keyRobots = `${p.configRev}|` + robotList.map(ro =>
        `${ro.id}:${ro.kind}:${Math.round(ro.x)}:${Math.round(ro.y)}:${Math.round(ro.rotation ?? 0)}:${ro.entity_id ?? '-'}`).join(',');
      if (keyRobots !== this._keyRobots) {
        this._keyRobots = keyRobots;
        r.updateRobotDocks(robotList);
      }
      // Per-frame: position/animate the moving robot bodies from the planner's
      // controller state (the single source of truth shared with 2D). Task
      // progress is read live here (entity field wins; else a bound vacuum's own
      // attributes) and folded into the body progress strip/ring (no rebuild).
      const robotProgressMap: Record<string, number | null> = {};
      for (const ro of robotList) robotProgressMap[ro.id] = robotProgress(ro, id => states[id] || null);
      r.updateRobotRigs(robotList, p.robotStates, robotProgressMap);

      // Now-playing cards (#11): sprites above media_player-bound furniture that
      // is playing/paused. Own dirty key = configRev + per-media (state|title|
      // picture) hash + the furniture/appliance layer flags (per-piece skipping).
      // TV screen surfaces (calendar-tv feature): for each SCREEN piece with a
      // news/weather screenMode, resolve the content (now-playing precedence:
      // playing/paused media hides the surface) + gather its headlines. Built in
      // the SAME now-playing group/key (research doc §4.2). The ticker SCROLL is
      // per-frame (_advanceTvScreens), NOT keyed — only the headline SET is.
      const tvWn = p.weatherNow;
      const tvScreens: Array<{ id: string; content: 'news' | 'weather'; headlines?: string[] }> = [];
      for (const fu of f.furniture) {
        if (!isScreenKind(fu.kind)) continue;
        const mode = fu.screenMode ?? 'auto';
        if (mode !== 'news' && mode !== 'weather') continue;
        const media = isMediaPlayerId(fu.entity_id) ? parseNowPlaying(states[fu.entity_id!]) : null;
        const est = p.effectiveState(fu);
        const es = est?.state;
        const tvOn = !(es === 'off' || es === 'standby' || es === 'unavailable');
        const content = resolveScreenContent(mode, !!media, tvOn);
        if (content === 'news') tvScreens.push({ id: fu.id, content, headlines: p.headlinesFor(fu.newsEntity) });
        else if (content === 'weather') tvScreens.push({ id: fu.id, content });
      }
      const screenKey = tvScreens.map(s => s.content === 'news'
        // Hash the FULL headline list (a 120-char truncation left every change
        // past the first headline or two invisible — the ticker never rebuilt).
        ? `${s.id}:news:${(s.headlines ?? []).length}:${fnvHex((s.headlines ?? []).join('¦'))}`
        : `${s.id}:weather:${tvWn?.condition ?? '-'}:${typeof tvWn?.tempC === 'number' ? tempText(tvWn.tempC, p.store.imperial === true) : '-'}:${p.forecastDaily?.length ?? 0}:${p.forecastDaily?.[0]?.temperature ?? '-'}`).join('|');

      // Now-playing cards (#11): sprites above media_player-bound furniture that
      // is playing/paused. Own dirty key = configRev + per-media (state|title|
      // picture) hash + the furniture/appliance layer flags (per-piece skipping)
      // + the TV screen-surface hash above.
      const keyNP = `${p.configRev}|${layers.furniture !== false ? 1 : 0}${layers.appliances !== false ? 1 : 0}|` +
        f.furniture.filter(fu => fu.entity_id?.startsWith('media_player.')).map(fu => {
          const s = states[fu.entity_id!];
          const a = s?.attributes as Record<string, unknown> | undefined;
          return `${fu.id}:${s?.state ?? '-'}:${(a?.media_title as string) ?? ''}:${(a?.media_artist as string) ?? ''}:${(a?.entity_picture as string) ?? ''}`;
        }).join('|') + '||' + screenKey;
      if (keyNP !== this._keyNowPlaying) {
        this._keyNowPlaying = keyNP;
        r.updateNowPlaying(f.furniture, p.store.customObjects, id => states[id] || null, p.haBaseUrl, layers,
          { screens: tvScreens, weather: tvWn, forecast: p.forecastDaily, imperial: p.store.imperial === true, nowMs: performance.now() });
      }

      // Camera fixtures (#10): structural + entity state (recording tint). Rides
      // the sensors layer. Rebuild on placement / rotation / state change.
      const cameraList = f.cameras ?? [];
      const keyCameras = `${p.configRev}|` + cameraList.map(c =>
        `${c.id}:${Math.round(c.x)}:${Math.round(c.y)}:${Math.round(c.rotation ?? 0)}:${Math.round(c.fov ?? 0)}:${Math.round(c.range ?? 0)}:${c.hidden ? 'h' : ''}:${stOf(c.entity_id)}`).join(',');
      if (keyCameras !== this._keyCameras) {
        this._keyCameras = keyCameras;
        r.updateCameras(cameraList, id => states[id] || null);
      }

      // Projector fixtures (home-theater arc): structural + bound on/off state +
      // the aimed screen's plan geometry (the beam recomputes when the screen
      // moves/resizes). Rides the sensors layer; rebuild only on a real change.
      const projList = f.projectors ?? [];
      const keyProjectors = `${p.configRev}|` + projList.map(pr => {
        const sc = pr.screenId ? f.furniture.find(x => x.id === pr.screenId) : null;
        const scGeo = sc ? `${Math.round(sc.x)}:${Math.round(sc.y)}:${sc.kind ?? ''}` : '';
        return `${pr.id}:${Math.round(pr.x)}:${Math.round(pr.y)}:${Math.round(pr.height ?? 0)}:${Math.round(pr.rotation ?? 0)}:${(pr.throwRatio ?? 0)}:${pr.beamColor ?? ''}:${pr.screenId ?? ''}:${scGeo}:${pr.hidden ? 'h' : ''}:${stOf(pr.entity_id)}:${pr.localState ?? ''}`;
      }).join(',');
      if (keyProjectors !== this._keyProjectors) {
        this._keyProjectors = keyProjectors;
        r.updateProjectors(projList, f.furniture, id => states[id] || null);
      }

      // Water valves (Phase 2b): structural + resolved openness. Bucket the
      // position to 5% so a mid-travel valve doesn't thrash the rebuild (the flow
      // pulse animates per-frame via _advanceValves — only open/close transitions
      // rebuild). Rides the sensors layer.
      const valveList = f.valves ?? [];
      const keyValves = `${p.configRev}|` + valveList.map(v => {
        const st = p.effectiveState(v);
        return `${v.id}:${Math.round(v.x)}:${Math.round(v.y)}:${Math.round(v.rotation ?? 0)}:` +
          `${st?.state ?? '-'}:${Math.round(valveOpenness(st) * 20)}`;
      }).join(',');
      if (keyValves !== this._keyValves) {
        this._keyValves = keyValves;
        r.updateValves(valveList, id => states[id] || null);
      }

      // Smart plugs (Phase 2b): structural + on/off + a 50 W-bucketed power
      // reading (powerEntity stays LIVE-path; the key folds a bucketed value read
      // each tick, like Furniture.powerEntity). Rides the switches layer.
      const plugList = f.plugs ?? [];
      const keyPlugs = `${p.configRev}|` + plugList.map(pl => {
        const st = p.effectiveState(pl);
        const pw = pl.powerEntity ? parseFloat(states[pl.powerEntity]?.state ?? '') : NaN;
        return `${pl.id}:${Math.round(pl.x)}:${Math.round(pl.y)}:${Math.round(pl.rotation ?? 0)}:` +
          `${Math.round(pl.height ?? 0)}:${st?.state ?? '-'}:${isFinite(pw) ? Math.round(pw / 50) : '-'}`;
      }).join(',');
      if (keyPlugs !== this._keyPlugs) {
        this._keyPlugs = keyPlugs;
        r.updatePlugs(plugList, id => states[id] || null);
      }

      // Camera alert cards (#10 extension): snapshot sprites above ALERTING
      // cameras. Own dirty key = configRev + sensors-layer flag + per-alerting-
      // camera (picture + 3 s refresh bucket) hash. The refresh bucket rotates
      // the key every 3 s while an alert is live so the snapshot re-fetches; an
      // idle floor (no alerts) yields a stable key → no churn. cameraAlerting()
      // reads live (state 'on' OR within the linger window), so the set shrinks
      // and the group clears once the last alert lingers out.
      const camAlerting = cameraList.filter(c => !c.hidden && p.cameraAlerting(c));
      const camRefreshBucket = Math.floor(nowMs / 3000);
      const keyCamAlerts = `${p.configRev}|${layers.sensors !== false}|` +
        camAlerting.map(c => {
          const pic = c.entity_id ? ((states[c.entity_id]?.attributes as Record<string, unknown> | undefined)?.entity_picture ?? '') : '';
          return `${c.id}:${pic}:${camRefreshBucket}`;
        }).join(',');
      if (keyCamAlerts !== this._keyCamAlerts) {
        this._keyCamAlerts = keyCamAlerts;
        r.updateCameraAlerts(camAlerting, id => states[id] || null, p.haBaseUrl);
      }

      // Presence zones (#5): structural + bound occupancy state. Rides the zones
      // layer. Rebuild on shape edit / bind / occupancy flip.
      const pzoneList = f.presenceZones ?? [];
      const pzStruct = this._memo('pzones', pzoneList, () => pzoneList.map(z =>
        `${z.id}:${z.hidden ? 'h' : ''}:${z.points.map(v => `${v.x | 0},${v.y | 0}`).join(';')}`).join('|'));
      const keyPzones = `${p.configRev}|${pzStruct}|` + pzoneList.map(z => stOf(z.entity_id)).join('|');
      if (keyPzones !== this._keyPzones) {
        this._keyPzones = keyPzones;
        r.updatePresenceZones(pzoneList, id => states[id] || null);
      }

      // Ground / yard covering areas (the "yard" arc + T1 terrain): structural
      // only (no bound state). Rides the `ground` layer. Rebuild on shape / kind /
      // hidden / elevation edits, on the yard-fill kind, and on wall edits (the
      // yard-fill patch is the floor rect minus wall loops — configRev covers a
      // wall/size edit; the wall hash is folded for belt-and-braces).
      const groundList = f.groundAreas ?? [];
      const wallHash = this._memo('walls', f.walls, () => fnvHex((f.walls ?? []).map(w =>
        `${w.kind ?? ''}:${w.points.map(v => `${v.x | 0},${v.y | 0}`).join(',')}`).join(';')));
      // groundLevelMm shifts the yard-fill underlay (the surrounding grade).
      // This is the EFFECTIVE level (user offset − active floor elevation, see
      // the injection point at scMerged) so the yard grade stays welded to the
      // fixed world ground plane instead of following the selected story;
      // configRev covers a scene3d/elevation edit, the explicit key term
      // documents the dependency and covers a floor switch.
      const groundLevelMm = effGroundMm;
      const groundHash = this._memo('ground', groundList, () => fnvHex(groundList.map(g =>
        `${g.id}:${g.kind}:${g.elevationMm ?? 0}:${g.hidden ? 'h' : ''}:${g.points.map(v => `${v.x | 0},${v.y | 0}`).join(';')}`).join('|')));
      // glassHouse is the POST-MERGE value (a card override changes it with no
      // configRev bump; updateGroundAreas bakes the translucent build).
      // Surroundings ground plane (2026-10-22): its kind + a 200 m bucket of its
      // half-size (it grows with the recorded neighborhood/flights/bg-text
      // frustum reach, which the renderer records outside configRev).
      const groundPlane = scBase.groundPlane && scBase.groundPlane !== 'none' ? scBase.groundPlane : undefined;
      const gpBucket = groundPlane ? Math.round((r.groundPlaneHalfSizeMm?.() ?? 400000) / 200000) : 0;
      const keyGround = `${p.configRev}|${f.yardFill ?? ''}|${f.w | 0}x${f.d | 0}|${wallHash}|${groundLevelMm}|` +
        `${!!scBase.glassHouse}|${groundHash}|${groundPlane ?? ''}:${gpBucket}|${layers?.furniture !== false}`;
      if (keyGround !== this._keyGround) {
        this._keyGround = keyGround;
        r.updateGroundAreas(groundList, f.yardFill, f.w, f.d, f.walls ?? [], !!scBase.glassHouse, groundLevelMm, groundPlane, {
          // Dug below grade → the opaque sheets need holes there (all structural:
          // configRev covers them; the furniture layer flag is folded below).
          pools: f.pools ?? [], voidAreas: f.voidAreas ?? [], voidDepthMm: voidDepthBelowMm(p.store.floors, f.id),
          stairs: layers?.furniture !== false ? f.furniture : [],
        });
      }

      // Pools / spas (T4): structural geometry + a bound-entity state hash (heater
      // state, pump on/off, per-light on-bitmask) so the basin glow / underwater
      // light rebuild on a state change. Bound ids are config-path in
      // _isSlowEntity. Rides the `ground` layer; the per-frame shimmer drift is
      // NOT keyed (_advancePoolWater mutates the surface texture offset directly).
      // NB `waterTempEntity` is deliberately NOT in this key: updatePools never
      // reads it (the temp/pH/ORP/salt chip is 2D-only, and the 2D RAF reads live
      // state every frame), so folding its RAW state in re-keyed the whole basin
      // rebuild on 0.1° sensor chatter for no visual change at all.
      const poolList = f.pools ?? [];
      // Structural half (geometry / kind / colour) memoized per configRev; the
      // bound-state half below runs per tick. glassHouse is the POST-MERGE value
      // (a card override changes it with no configRev bump).
      const keyPool = `${p.configRev}|${!!scBase.glassHouse}|` + this._memo('pools', poolList, () => fnvHex(poolList.map(pl =>
        `${pl.id}:${pl.kind}:${pl.hidden ? 'h' : ''}:${pl.depthMm ?? 0}:${pl.raisedMm ?? 0}:${poolWaterColor(pl)}:${pl.points.map(v => `${v.x | 0},${v.y | 0}`).join(';')}`).join('|'))) +
        '|' + poolList.map(pl => {
        const hs = p.poolHeaterStateOf(pl);
        const pump = p.poolPumpOnOf(pl) ? 1 : 0;
        const litBits = (pl.lightEntities ?? []).map(id => states[id]?.state === 'on' ? 1 : 0).join('');
        return `${hs}:${pump}:${litBits}`;
      }).join('|');
      if (keyPool !== this._keyPool) {
        this._keyPool = keyPool;
        r.updatePools(poolList, id => states[id] || null, !!scBase.glassHouse);
      }

      // Sprinkler zones (T3): head geometry (position / kind / arc / radius /
      // rotation) + a bucketed RUNNING boolean. The spray plume animates per-frame
      // via _advanceSprinklers (NOT in the key — only on/off transitions rebuild).
      // Zone entity ids are LIVE-path in _isSlowEntity (a running sprinkler is a
      // transient fast state), so the running term flips the key promptly here.
      // Rides the `ground` layer. Also re-folds the ground/terrain hash so a head
      // on a terrace re-grounds when the terrace elevation changes.
      const sprList = f.sprinklerZones ?? [];
      const keySprinklers = `${p.configRev}|${groundLevelMm}|${groundHash}|` + sprList.map(z => {
        const running = sprinklerRunning(p.effectiveState(z));
        return `${z.id}:${Math.round(z.x)}:${Math.round(z.y)}:${sprinklerHeadKind(z)}:` +
          `${sprinklerArcDeg(z)}:${sprinklerRadius(z)}:${Math.round(sprinklerRotation(z))}:${running ? 1 : 0}`;
      }).join('|');
      if (keySprinklers !== this._keySprinklers) {
        this._keySprinklers = keySprinklers;
        r.updateSprinklerZones(sprList, id => states[id] || null);
      }

      // Per-room temperature heat-map (derived visual layer, opt-in). Rides its
      // OWN `heatmap` layer (default OFF). p.roomHeatmap() returns [] when the
      // layer is off, so the key collapses and the group stays empty (also hidden
      // via setLayerVisibility). Bucket temps to 0.5° so float jitter doesn't
      // rebuild the patches; the comfort band is in the key so a band edit
      // recolors. configRev covers room/wall/sensor edits.
      const hmRooms = p.roomHeatmap();
      const hmCfg = p.store.heatmap ?? {};
      const hmLo = hmCfg.comfortLo ?? 20, hmHi = hmCfg.comfortHi ?? 24;
      const keyHeatmap = `${p.configRev}|${hmLo}|${hmHi}|` +
        hmRooms.map(rt => `${rt.roomId}:${Math.round(rt.tempC * 2) / 2}`).join(',');
      if (keyHeatmap !== this._keyHeatmap) {
        this._keyHeatmap = keyHeatmap;
        r.updateRoomHeatmap(hmRooms, hmLo, hmHi);
      }

      // Valetudo room-map overlay (batch M-C): per-robot SLAM segmentation patches.
      // Rides its OWN `vacuumMap` layer (default OFF). Rebuild on map revision /
      // glow / calibration / layer flip. When the layer is off, feed nothing so
      // the group stays empty (also hidden via setLayerVisibility above).
      const vacOn = layers.vacuumMap === true;
      const vacRobots = vacOn ? (f.robots ?? []).filter(ro => ro.kind === 'vacuum' && ro.valetudoId && p.vacuumMaps[ro.id]) : [];
      const keyVacMap = `${p.configRev}|${vacOn}|` + vacRobots.map(ro => {
        const glow = p.vacuumGlowSegments(ro.id);
        return `${ro.id}:${p.vacuumMapRev[ro.id] ?? 0}:${ro.posScale ?? 1},${ro.posOffsetX ?? 0},${ro.posOffsetY ?? 0},${ro.posRotDeg ?? 0},${ro.posFlipY ? 1 : 0}:${glow ? [...glow].sort().join('.') : '-'}`;
      }).join('|');
      if (keyVacMap !== this._keyVacMap) {
        this._keyVacMap = keyVacMap;
        const entries: VacMapEntry[] = vacRobots.map(ro => {
          const map = p.vacuumMaps[ro.id];
          const glow = p.vacuumGlowSegments(ro.id);
          return {
            robotId: ro.id, pixelSize: map.pixelSize, segments: map.segments,
            cal: { posScale: ro.posScale, posOffsetX: ro.posOffsetX, posOffsetY: ro.posOffsetY, posFlipY: ro.posFlipY, posRotDeg: ro.posRotDeg },
            glow: glow ? [...glow] : null,
          };
        });
        r.updateVacuumMaps(entries);
      }

      // mmWave presence-history heat overlay (design §E). Rides its OWN
      // `presenceHistory` layer (default OFF) and its own revision counter.
      //
      // The key carries NO configRev, deliberately: presenceHistoryRev bumps on
      // a FLUSH or a range/erase change and on nothing else, so folding in
      // configRev would rebuild the baked texture on unrelated config traffic
      // (the _keyBgText / _keyWeather lesson). The floor rect is in the key via
      // cols×rows because the grid is derived from it.
      const presOn = layers.presenceHistory === true;
      if (presOn) p.ensurePresenceHeat();   // lazy read kick — a layer flip loads the data
      const presHeat = presOn ? p.presenceHeat : null;
      const presUse = presHeat && presHeat.floorId === f.id ? presHeat : null;
      const keyPresence = `${presOn}|${f.id}|${p.presenceHistoryRev}|${presUse ? `${presUse.cols}x${presUse.rows}` : '-'}`;
      if (keyPresence !== this._keyPresence) {
        this._keyPresence = keyPresence;
        const entry: PresenceHeatEntry | null = presUse
          ? { cols: presUse.cols, rows: presUse.rows, max: presUse.max, cells: presUse.cells }
          : null;
        r.updatePresenceHeat(entry);
      }

      // GPS device pins + 3D landmark pins (both ride the geo layer). Coarse
      // dirty key: positions rounded to 500 mm + zone + stale, so the sprites
      // rebuild on real movement but not every frame. When the layer is off the
      // inputs go empty (group also hidden via setLayerVisibility above).
      const geoOn = layers.geo !== false;
      const gpsPins = geoOn ? p.gpsPins : [];
      const gpsLandmarks = geoOn ? p.geoLandmarks().filter(l => !l.hidden) : [];
      const geoEvents = geoOn ? p.geoEventPins : [];
      // A `beyond` pin is CLAMPED to the boundary ring, so its position bucket
      // barely moves while the "· 3 km NE" label keeps changing — fold a 100 m
      // distance bucket + a 10° bearing bucket for those pins so the label
      // actually repaints. Geo events carry their planner-composed label (which
      // holds the same distance/direction text) for the same reason.
      const keyGps = `${p.configRev}|${geoOn}|` +
        gpsPins.map(pn => `${pn.personId}:${Math.round(pn.clampedX / 500)}:${Math.round(pn.clampedY / 500)}:${pn.zone}:${pn.stale ? 1 : 0}` +
          (pn.zone === 'beyond' ? `:${Math.round(pn.distanceM / 100)}:${Math.round(pn.bearingDeg / 10)}` : '')).join(',') + '|' +
        gpsLandmarks.map(l => `${l.id}:${Math.round(l.x / 500)}:${Math.round(l.y / 500)}`).join(',') + '|' +
        geoEvents.map(ev => `${ev.key}:${Math.round(ev.clampedX / 500)}:${Math.round(ev.clampedY / 500)}:${ev.label}`).join(',');
      if (keyGps !== this._keyGps) {
        this._keyGps = keyGps;
        const pinsW: GpsPinWorld[] = gpsPins.map(pn => ({
          x: pn.clampedX, y: pn.clampedY, color: pn.color, stale: pn.stale,
          label: pn.zone === 'beyond'
            ? `${pn.isPet ? '🐾' : '📍'} ${pn.name} · ${fmtDistanceM(pn.distanceM, p.store.imperial)} ${compass8(pn.bearingDeg)}`
            : `${pn.isPet ? '🐾' : '📍'} ${pn.name}`,
        }));
        const lmW: GpsLandmarkWorld[] = gpsLandmarks.map(l => ({ x: l.x, y: l.y, name: l.name || 'Landmark' }));
        const evW: GeoEventWorld[] = geoEvents.map(ev => ({
          x: ev.clampedX, y: ev.clampedY,
          color: ev.category === 'quake' ? '#ffb300' : ev.category === 'fire' ? '#ef5350' : '#b388ff',
          label: `${ev.category === 'fire' ? '🔥' : '⚠️'} ${ev.name} · ${ev.label}`,
        }));
        r.updateGpsPins(pinsW, lmW, evW);
      }

      // In-plan north marker (compass feature). North changes only via config
      // edits / landmark recalibration (both bump configRev); the rounded
      // north-vector bucket is belt-and-braces. Gated on its own config flag
      // (no 2D layer — renders in all UI modes, like the compass widget).
      const compassCfg = p.store.compass;
      const northShow = compassCfg?.showNorthMarker === true;
      const north = resolveNorth(compassCfg, northShow ? p.geoFit() : null);
      const markerScale = markerScaleOf(compassCfg);
      const keyCompass = `${p.configRev}|${northShow ? 1 : 0}|` +
        `${Math.round(north.nx * 1000)}:${Math.round(north.ny * 1000)}|${markerScale}`;
      if (keyCompass !== this._keyCompass) {
        this._keyCompass = keyCompass;
        r.updateNorthMarker(northShow, f.w, f.d, north.nx, north.ny, markerScale);
      }

      // Outdoor weather effects (W2). The renderer group is rebuilt only when the
      // condition / intensity bucket / layer flags change; per-frame particle,
      // fog, and lightning motion happens inside the renderer's _animate loop.
      // The effective lighting preset already folds the weather dim into
      // _keyFloor above, so no extra floor plumbing is needed here.
      const fx = this._weatherFxState(layers);
      // The key composition is the PURE weatherRebuildKey (weather.ts) so the
      // test page can pin it without mounting this component. It carries NO
      // configRev term — deliberately (user-reported 2026-08-01: "the weather
      // overlays also are redrawing at entity changes and those should be
      // separate"); see that function's header for the full reasoning and the
      // per-input rationale. Everything the builders consume is hashed there:
      // the resolved fx state (condition/intensity/wind/effects/W3 fields/sun/
      // alert/sky/observer) + the floor frame (id + dims) the spawn box, fog
      // planes, cloud-shadow box, storm-bank distance, frost perimeter and
      // puddle scatter all derive from, plus the effective lighting preset.
      const keyWeather = weatherRebuildKey(fx, f, effPreset);
      if (keyWeather !== this._keyWeather) {
        this._keyWeather = keyWeather;
        r.updateWeather(fx);
      }

      // Playful background text (skywriting / banner / grass). The displayed
      // string is the bound entity's formatted state (config-path, so a change
      // repaints) else the static text; rebuilt only when text/mode/storm/floor
      // change. sky + banner hide under pouring/lightning (they read wrong in a
      // downpour); grass (a ground decal) always shows. Per-frame motion runs in
      // the renderer's _advanceBgText.
      // Layer gate (`bgText`, absent = ON): hidden → feed an EMPTY entry list so
      // the existing rebuild path disposes every rig. The persistent
      // _bgTextPhase map survives by design, so re-enabling resumes the plane /
      // train mid-course exactly like any other legitimate rebuild.
      const bgTextOn = layers.bgText !== false;
      const bgEntries = bgTextOn ? p.bgTextsResolved() : [];
      const bgStorm = fx.condition === 'pouring' || fx.condition === 'lightning'
        || fx.condition === 'lightning-rainy';
      // NO configRev term — deliberately. The builder consumes only the RESOLVED
      // entry list + the floor's frame (dims + wall loops drive the grass margin
      // strip and the train loop) + storm + the surroundings grade, so hashing
      // exactly those keeps unrelated config churn (a weather poll, a thermostat
      // attribute, a GPS fix — anything that bumps configRev every ~25-30 s)
      // from rebuilding the rigs and snapping the plane/train back to their
      // build angle. Legit rebuilds still resume mid-course via the renderer's
      // persistent _bgTextPhase, but a rebuild is no longer free of cost.
      // Ground writing has no backdrop of its own — its ink is resolved from the
      // surface under the decal (containing GroundArea → yardFill → grass), so a
      // yard-paint edit must repaint it. Hash the ground COARSELY (kind + 100 mm
      // bbox per area + the yardFill kind) and fold it into the GRASS entries
      // only: the same term also covers an area-bound decal whose GroundArea
      // changed kind, which the grassAreaId + rect terms could never see. Skipped
      // entirely when no entry writes on the ground, so the per-tick cost is zero
      // for every other config — and still NO configRev, so unrelated churn keeps
      // leaving the rigs alone.
      const bgGroundKey = bgEntries.some(e => e.mode === 'grass') ? bgGroundInkKey(f) : '';
      // Ground-area ELEVATIONS too (grass entries only): a decal is built at the
      // terrace height under it (_groundYAt / the area's own elevation), so a
      // terrace raised or lowered beneath existing ground writing must re-base
      // it — the ink key above hashes kind + bbox, not height. (groundLevelMm is
      // already in the key prefix.)
      const bgGroundElevKey = bgGroundKey
        ? (f.groundAreas ?? []).map(a => a.elevationMm ?? 0).join(',') : '';
      // A banner entry may tow a VEHICLE-PACK model, whose geometry lives behind
      // the loaded/active pack config — so loading, unloading or deactivating a
      // pack must rebuild the rig. `vehicleRegistryRev()` is the narrow monotonic
      // counter for exactly that (bumped on every register / unregister / config
      // change); folding it in keeps this key's defining property intact — it
      // still carries NO configRev, so unrelated entity churn leaves the rigs
      // alone. Only paid when an entry actually names a craft.
      const bgVehRev = bgEntries.some(e => e.mode === 'banner' && e.aircraft)
        ? vehicleRegistryRev() : 0;
      const keyBgText = `${f.id}|${f.w | 0}x${f.d | 0}|${bgStorm ? 's' : '-'}|${groundLevelMm}|${wallHash}|`
        + `${bgTextOn ? 'v' : 'h'}|${bgVehRev}|`
        + bgEntries.map(e => {
            // Area-bound decal: the bbox fit rect AND the polygon itself (the
            // decal is a ShapeGeometry OF that polygon — a vertex drag that keeps
            // the bbox, e.g. moving an interior notch, must still rebuild) AND
            // the area's own elevation (the decal builds at that height).
            const ga = e.grassArea
              ? `${Math.round(e.grassArea.cx / 100)},${Math.round(e.grassArea.cy / 100)},`
                + `${Math.round(e.grassArea.w / 100)},${Math.round(e.grassArea.h / 100)},`
                + `${pointsHash(e.grassArea.points)},${e.grassArea.elevationMm ?? 0}`
              : '';
            // aircraft (the banner-plane silhouette) + scale are BUILD-time
            // inputs like maxCars — both must rebuild the rig when they change.
            // Ground-writing orientation is a BUILD-time input too (the static
            // yaw is stamped on the rig), so both fields must rebuild on change.
            // A follow row carries neither ⇒ this suffix is '::' exactly as the
            // pre-feature key already was for the fields it didn't have.
            // Per-entry colours are BUILD-time inputs too (materials + the
            // banner/plate CanvasTextures are baked at build), so an edit must
            // rebuild THIS entry's rig — and only this one: the hash is
            // per-entry, so recolouring one message leaves its neighbours'
            // terms byte-identical. bgTextsResolved only ever emits them for
            // banner/train/chopper, so sky/grass rows keep the pre-feature
            // all-empty suffix.
            return `${e.id}:${e.mode}:${e.text}:${e.maxCars ?? ''}:${e.aircraft ?? ''}`
              + `:${e.scale ?? ''}:${e.grassAreaId ?? ''}:${ga}`
              + `:${e.faceCamera === false ? 'f' : ''}:${e.rotationDeg ?? ''}`
              + `:${e.colorMain ?? ''}:${e.colorDetail ?? ''}`
              + `:${e.bannerBg ?? ''}:${e.bannerText ?? ''}:${e.bannerFrame ?? ''}`
              + (e.mode === 'grass' ? `:${bgGroundKey}:${bgGroundElevKey}` : '')
              // ONE extension point for every LATER bg-text build input (the
              // operating region + trackside scenery today, road vehicles next),
              // so this template stops having to grow. Returns '' for an entry
              // that uses none of them, which keeps its key term byte-identical
              // to the pre-region build — and the key still carries NO configRev.
              + bgTextExtraKey(e);
          }).join('|');
      if (keyBgText !== this._keyBgText) {
        this._keyBgText = keyBgText;
        r.updateBgTexts(bgEntries, bgStorm, fx.windBearingPlanRad ?? 0, fx.windKmh,
                        { areas: f.groundAreas, yardFill: f.yardFill });
      }
      // Wind is NOT a build input (only the per-frame sky drift reads it), so it
      // stays out of the key and is pushed straight to the renderer when it
      // moves. The build above also stores it, so the guard string is derived
      // from the same two values either way. Stale-chunk safe (optional call).
      {
        const wr = fx.windBearingPlanRad ?? 0, wk = fx.windKmh ?? 0;
        const wSig = `${wr.toFixed(3)}|${wk.toFixed(1)}`;
        if (wSig !== this._bgWindApplied) {
          this._bgWindApplied = wSig;
          r.setBgWind?.(wr, wk);
        }
      }

      // Live aircraft (ADS-B) + the ISS — roadmap P4. Poll data lives on the
      // planner (flightsRev bumps on EVERY data change, ISS included), so the key
      // is just configRev|flightsRev|layer. The geo fit is resolved HERE rather
      // than off the weather-fx state so the shell works with no weather source.
      //
      // ANCHOR: the flight shell centres on the HOME POINT, not the floor centre
      // — geoFit maps the origin lat/lon to plan (tx, ty). Uncalibrated (origin
      // came from weather.lat/lon) → the floor centre. Scene coords use the
      // standard _w mirror: (fw/2 − ax, 0, ay − fd/2).
      const flCfg = p.store.flights;
      const flOrigin = flCfg?.enabled ? p.flightsOrigin() : null;
      const keyFlights = `${p.configRev}|${p.flightsRev}|${layers.flights !== false ? 1 : 0}`;
      if (keyFlights !== this._keyFlights) {
        this._keyFlights = keyFlights;
        const gfit = p.geoFit();
        const calibrated = !!gfit && gfit.transform.quality !== 'none';
        const flTheta = calibrated ? gfit!.transform.thetaRad : 0;
        const ax = calibrated ? gfit!.transform.tx : f.w / 2;
        const ay = calibrated ? gfit!.transform.ty : f.d / 2;
        const anchorScene = { x: f.w / 2 - ax, z: ay - f.d / 2 };
        const radiusNm = flCfg?.radiusNm ?? FLIGHTS_DEFAULT_RADIUS_NM;
        const showLabels = flCfg?.showLabels !== false;
        // Feature off / no origin → an empty list + null ISS: the renderer fades
        // everything out and goes inert (no separate teardown path).
        // Wave-2 display options ride an OPTIONAL trailing arg (stale-chunk
        // safe: an older renderer chunk ignores it and keeps the shipped
        // two-line plate with beacons + privacy dimming on by default). All
        // three are config-path, so configRev — already in the key — covers
        // them; no new dirty-key input. The renderer resolves each aircraft's
        // ARCHETYPE itself from fp.typeCode/fp.category (aircraft-types.ts is
        // pure and shared by both graphs, like flights.ts).
        r.updateFlights(flOrigin ? (p.flightsNow ?? []) : [], flOrigin,
                        flTheta, radiusNm, showLabels, anchorScene, {
                          labelFields: flCfg?.labelFields,
                          beacons: flCfg?.beacons,
                          privacyDim: flCfg?.privacyDim,
                          banners: flCfg?.banners,
                          modelScale: flCfg?.modelScale,
                          // User draw radius → the display shell's rim in mm.
                          // Config-path like every other opt here, so configRev
                          // (already in _keyFlights) covers an edit; no new
                          // dirty-key input.
                          shellMm: flightShellMm(flCfg?.shellRadiusM),
                          // Display-HEIGHT multiplier + the banded speed
                          // visualisation. Both config-path, so configRev —
                          // already in _keyFlights — covers an edit; no new
                          // dirty-key input. A live rig EASES onto a changed
                          // height scale (the poll-correction path), and the
                          // speed bands are resolved renderer-side at POLL
                          // cadence, never per frame.
                          verticalScale: flCfg?.verticalScale,
                          speedViz: flCfg?.speedViz,
                          // Named military skins (vehicle library V3): the
                          // renderer borrows its own banner tow-craft geometry
                          // for aircraft that really are an F-16 / F-22 / A-10 /
                          // B-2 / B-52 / Apache. Config-path like the rest, so
                          // configRev — already in _keyFlights — covers an edit,
                          // and a live rig re-skins in place on the next poll.
                          militarySkins: flCfg?.militarySkins,
                          // Airline livery tint + fuselage / tow-banner text
                          // (docs/research/airline-reference.md). Config-path
                          // like the rest, so configRev — already in
                          // _keyFlights — covers an edit; a live rig repaints
                          // in place on the next poll.
                          airlineColors: flCfg?.airlineColors,
                          sideText: flCfg?.sideText,
                          bannerText: flCfg?.bannerText,
                          // User glow rules (docs/research/flight-glow-rules.md).
                          // Config-path like every other opt here, so configRev
                          // — already in the key — covers an edit; no new
                          // dirty-key input. Matching itself runs renderer-side
                          // at POLL cadence, never per frame.
                          glowRules: flCfg?.glowRules,
                        });
        r.updateIss(flOrigin && flCfg?.iss !== false ? p.issNow : null, flOrigin, flTheta);
      }

      // Yard flagpoles (furniture layer). Structural (flag / height / halfMast /
      // position) + the bucketed hoist fraction (bound entity is config-path);
      // the wind bucket rides in so a meaningful wind change re-stores the yaw.
      // Ripple + eased hoist + wind yaw all animate in the renderer's per-frame
      // _advanceFlagpoles — the key only gates the (re)build.
      const flagList = f.flagpoles ?? [];
      const keyFlagpoles = `${p.configRev}|${f.id}|${weatherWindBucket(fx)}|` + flagList.map(fp => {
        const frac = flagpoleHoistFraction(fp, fp.entityId ? states[fp.entityId] ?? null : null);
        return `${fp.id}:${Math.round(fp.x)}:${Math.round(fp.y)}:${fp.flag ?? 'usa'}:` +
          `${fp.height ?? 6000}:${fp.halfMast ? 1 : 0}:${fp.hidden ? 1 : 0}:${Math.round(frac * 20)}`;
      }).join(',');
      if (keyFlagpoles !== this._keyFlagpoles) {
        this._keyFlagpoles = keyFlagpoles;
        r.updateFlagpoles(flagList, id => states[id] || null,
          fx.windBearingPlanRad ?? 0, fx.windKmh);
      }

      // Sun-tracking solar panels (sensors layer). The array's aim is BUILT into
      // the mesh — no per-frame advance — because the sun moves <1°/4 min. The
      // key buckets azimuth + elevation to 3°, so a rebuild happens roughly every
      // ~12 minutes of sun travel and never per frame. Sun resolution goes through
      // solar.ts's resolveSunPlan: the SAME `sun.sun` attribute readers + geo-θ
      // mapping that feed WeatherFxState's sunAzimuthDeg/sunElevationDeg (and thus
      // the W3 `sunPosition` scene light), with a deterministic local-clock arc as
      // the fallback for installs with no sun entity. `powerEntity` stays LIVE-path
      // (chatty) — the key folds a 100 W-bucketed reading recomputed each tick, the
      // Furniture/Plug powerEntity precedent.
      const solarList = f.solarPanels ?? [];
      if (solarList.length || this._keySolar) {
        const solTheta = fx.skyRotRad ?? 0;
        // Demo weather source: the authored sun wins here exactly as it does in
        // the WeatherFxState stamp above, so the array and the scene's sun light
        // can never disagree (the 2D draw + the sidebar readout resolve it the
        // same way).
        const solSun = resolveSunPlan(states['sun.sun'] ?? null, solTheta, Date.now(),
          demoSunAltAz(p.store.weather)).sun;
        const solUvRaw = p.weatherNow?.uvIndex;
        const solUv = (typeof solUvRaw === 'number' && isFinite(solUvRaw)) ? solUvRaw : null;
        const solBand = solUv != null ? uvBand(Math.round(solUv)).label : '-';
        const keySolar = `${p.configRev}|${f.id}|${layers.sensors !== false ? 1 : 0}|` +
          `${Math.round(solSun.azDeg / 3)}:${Math.round(solSun.elevDeg / 3)}:${solBand}:` +
          `${Math.round(solTheta * 100)}|` +
          solarList.map(sp => {
            const pw = sp.powerEntity ? parseFloat(states[sp.powerEntity]?.state ?? '') : NaN;
            // Per-axis tracking switches + their frozen values + the sun-position
            // indicator are all BUILD-time inputs. configRev already covers a
            // settings edit, but the key names them so it stays honest about
            // everything the mesh actually consumes.
            return `${sp.id}:${Math.round(sp.x)}:${Math.round(sp.y)}:${Math.round(sp.rotation ?? 0)}:` +
              `${sp.hidden ? 1 : 0}:${isFinite(pw) ? Math.round(pw / 100) : '-'}:` +
              `${sp.trackAzimuth === false ? 0 : 1}${sp.trackTilt === false ? 0 : 1}` +
              `${sp.showSun ? 1 : 0}:${sp.fixedAzimuthDeg ?? '-'}:${sp.fixedTiltDeg ?? '-'}`;
          }).join(',');
        if (keySolar !== this._keySolar) {
          this._keySolar = keySolar;
          r.updateSolarPanels(solarList, id => states[id] || null,
            solSun.azDeg, solSun.elevDeg, solUv, solTheta);
        }
      }

      // Lights + switches: structural + state/brightness/color per entity.
      // NB there is NO per-frame force here any more. A lit fireplace / fire pit
      // / heat lamp and a `flash`-flagged logic light used to compute their
      // flicker inside the BUILDER, so this key was randomized to rebuild the
      // whole light group every frame — ~22 % of the frame on a modest plan, and
      // the source of the stale-matrixWorld pick hazard (a rebuilt object's
      // world matrix is identity until the next render). The renderer now
      // registers those channels at build and drives them from _animate
      // (_advanceLightFlickers), so the group rebuilds only on a REAL change.
      // `_flash` is therefore part of the key below: the flash starting or
      // stopping changes which channels exist, and nothing else in the key is
      // guaranteed to move with it.
      const keyLights =
        `${p.configRev}|` + f.lights.map(l => {
          // effectiveState folds logic (derived on/color/flash from ANY entity),
          // localState, and the bound entity into one envelope — so a logic light
          // rebuilds when its SOURCE entity's resolved color/state changes.
          const st = p.effectiveState(l);
          const a = (st?.attributes ?? {}) as Record<string, unknown>;
          // Fan spin speed (percentage) + reverse (direction) live on the fan
          // entity — part of the key so a rebuild re-seeds the rotor's SIGNED
          // nominal rps on change (the per-frame ease itself is not dirty-keyed).
          const fanSt = l.fanEntity ? states[l.fanEntity] : null;
          const fanA = (fanSt?.attributes ?? {}) as Record<string, unknown>;
          return `${st?.state ?? '-'}~${a.brightness ?? ''}~${a.rgb_color ?? ''}~${a.color_temp_kelvin ?? ''}` +
                 `~${a._flash ? 1 : ''}` +
                 `~${a.percentage ?? ''}~${a.direction ?? ''}~${fanSt?.state ?? ''}:${fanA.percentage ?? ''}:${fanA.direction ?? ''}`;
        }).join(',') + '|' + f.switches.map(s => stOf(s.entity_id)).join(',');
      if (keyLights !== this._keyLights) {
        this._keyLights = keyLights;
        r.updateLightsSwitches(f.lights, f.switches, id => states[id] || null);
      }

      const zones: ZoneWorld[] = [];
      const halos: HaloWorld[] = [];
      const targets: TargetWorld[] = [];
      // Per-person costume opt-out: an identified rig whose DioramaPerson set
      // allowCostumes === false suppresses the look swap (regardless of the global
      // gate). Resolved from the fused/BLE personId. undefined (not false) so the
      // stamped TargetWorld field stays absent when costumes are allowed.
      const noCostumesFor = (personId?: string | null): true | undefined =>
        personId != null && (p.store.people ?? []).some(pe => pe.id === personId && pe.allowCostumes === false)
          ? true : undefined;
      for (let si = 0; si < f.sensors.length; si++) {
        const s = f.sensors[si];
        if (!s.deviceSlug) continue;
        const z = p.zonesBy[s.id]; const o = p.objectsBy[s.id]; const lerp = p.lerpBy[s.id];
        const tColor = hexToInt(sensorColor(s, si));
        // Per-sensor plumbob color (attribution). An EXPLICIT Sensor.plumbobColor
        // always wins; otherwise leave it undefined so the renderer defaults the
        // plumbob to the target's identity color (the sensor tint `tColor`, or —
        // for a fused target below — the fused person's color). This is what lets
        // avatars be matched to the sensor that saw them without any extra config.
        const sPlumbob = s.plumbobColor ? hexToInt(s.plumbobColor) : undefined;
        // Local occupancy from lerped target positions — see canvas-render
        // for rationale. Same logic mirrored here so 3D and 2D agree.
        const inPoly = (verts: { x: number; y: number }[]): boolean => {
          if (!lerp) return false;
          for (const sl of lerp) {
            if (sl.active && pointInPolygon(sl.cx, sl.cy, verts)) return true;
          }
          return false;
        };
        const inHalo = (cx: number, cy: number, r: number): boolean => {
          if (!lerp) return false;
          for (const sl of lerp) {
            if (!sl.active) continue;
            const dx = sl.cx - cx, dy = sl.cy - cy;
            if (dx * dx + dy * dy <= r * r) return true;
          }
          return false;
        };
        // LD2450 inclusion / filter polys + halos always render. Motion
        // toggle only gates motion-sensor cones (handled in
        // updateMotionSensors). Keeping zones visible matches 2D behavior
        // and lets users edit them while the motion toggle is off.
        if (z) {
          for (const incl of z.inclusion)
            if (incl.enabled && incl.vertices.length >= 3)
              zones.push({ vertices: transformVerts(s, incl.vertices), color: 0x2196f3,
                           occupied: inPoly(incl.vertices) });
          for (const filt of z.filter)
            if (filt.enabled && filt.vertices.length >= 3)
              zones.push({ vertices: transformVerts(s, filt.vertices), color: 0xf44336,
                           occupied: inPoly(filt.vertices) });
          for (const poly of z.polygon ?? [])
            if (poly.enabled && poly.vertices.length >= 3)
              zones.push({ vertices: transformVerts(s, poly.vertices), color: 0x26a69a,
                           occupied: p.polygonZoneLit(s, poly) });
        }
        if (o) for (const obj of o) if (obj.enabled) {
          const wp = localToWorld(s, obj.x, obj.y);
          halos.push({ x: wp.x, y: wp.y, radius: obj.radius,
                       occupied: inHalo(obj.x, obj.y, obj.radius) });
        }
        if (lerp) {
          // Gait speed is derived in the renderer from the spring-eased
          // position deltas, not HA's speed entity (see updateTargets).
          for (let i = 0; i < 3; i++) {
            const sl = lerp[i];
            if (!sl.active) continue;
            const wp = localToWorld(s, sl.cx, sl.cy);
            // Edge-of-coverage flag (drives the despawn style — see updateTargets).
            // Sensor-local frame: cy = distance ahead, cx = lateral, so the
            // bearing off boresight is atan2(cx, cy) and range is hypot (matches
            // the 2D coverage-wedge convention in canvas-render).
            const dist = Math.hypot(sl.cx, sl.cy);
            const range = s.range ?? 6000;
            const halfFov = (s.fov ?? 120) / 2;
            const bearing = Math.abs(Math.atan2(sl.cx, sl.cy) * 180 / Math.PI);
            const edge = dist > range - 600 || Math.abs(bearing - halfFov) < 8;
            // Identity fusion (B3): if a BLE person is fused onto this radar
            // target, pass their identity so the renderer swaps in the person's
            // avatar/color + a name label. Undefined otherwise (per-sensor pool).
            const key = `${s.id}_${i}`;
            const fusion = p.fusions[key];
            // Sensor.showRealPositions: also hand the renderer the RAW radar
            // report (LerpSlot.tx/ty — the spring's GOAL, un-eased) so it can
            // park a marker ball there beside the nav-smoothed rig. x/y above
            // comes from the eased cx/cy; the divergence is the whole point.
            const rawW = s.showRealPositions ? localToWorld(s, sl.tx, sl.ty) : null;
            // Sensor.confineToRoom: hand the renderer the SENSOR's own world
            // position and let it resolve + cache the wall loop from `_wallLoops`
            // (it already owns them; shipping geometry per target would be a
            // second source of truth). Absent when off → unconfined, byte-identical.
            const confine = s.confineToRoom === true;
            // avatarKinds pool wins; legacy single avatarKind kept for
            // back-compat (incl. stale-chunk pairings that only read `avatar`).
            targets.push({ key, x: wp.x, y: wp.y, color: tColor, edge,
                           avatar: s.avatarKind, avatars: s.avatarKinds,
                           // Explicit sensor plumbob wins; else a fused target
                           // takes the person's color (coherent with its rig +
                           // name label); else undefined → renderer default =
                           // tColor (the sensor's identity color).
                           plumbobColor: sPlumbob ?? (fusion ? hexToInt(fusion.color) : undefined),
                           noCostumes: noCostumesFor(fusion?.personId),
                           showReal: rawW ? true : undefined,
                           rawX: rawW?.x, rawY: rawW?.y,
                           confine: confine ? true : undefined,
                           srcX: confine ? s.x : undefined,
                           srcY: confine ? s.y : undefined,
                           person: fusion ? { name: fusion.name, color: fusion.color,
                             avatarKind: fusion.avatarKind, isPet: fusion.isPet,
                             identified: fusion.personId != null } : undefined });
          }
        }
      }
      // mmWave DEMO avatars (`Sensor.demo`): the MotionSensor.demo contract on a
      // positional sensor — one synthetic wandering presence anchored at the
      // sensor, ALWAYS on, no device binding or live radar target needed. Its own
      // loop (not the radar loop above) because that one `continue`s on a missing
      // deviceSlug, and an unbound sensor is exactly the case demo mode exists
      // for. The key is `ais_<sensorId>`, distinct from BOTH the radar target keys
      // (`<sensorId>_<i>`) and the motion demo keys (`ai_<motionId>`), so a BOUND
      // sensor renders its real targets AND the demo rig side by side. No `roam`
      // flag ⇒ the renderer's AI controller home-room-confines it to the wall loop
      // containing the sensor, exactly like a motion demo avatar. Rendered in
      // kiosk/view modes too (display, not interaction).
      for (let si = 0; si < f.sensors.length; si++) {
        const s = f.sensors[si];
        if (s.demo !== true) continue;
        targets.push({ key: 'ais_' + s.id, x: s.x, y: s.y,
                       color: hexToInt(sensorColor(s, si)), ai: true,
                       avatar: s.avatarKind ?? 'random', avatars: s.avatarKinds,
                       plumbobColor: s.plumbobColor ? hexToInt(s.plumbobColor) : undefined });
      }
      // AI avatars: each motion sensor with `avatar` on whose bound entity is
      // firing projects a synthetic wandering target anchored at the sensor
      // position. The renderer's AI controller owns the actual movement (see
      // updateTargets); x/y here is only the spawn/wander anchor. Synthetic
      // targets never set `edge`, so presence-off runs the slow fade-out.
      //
      // Demo mode (`m.demo`): project the avatar ALWAYS — no entity binding or
      // ON state required. A pure display presence that uses the sensor's avatar
      // pool + room confinement exactly like a normal AI avatar. Rendered in
      // kiosk/view modes too (it is display, not interaction).
      for (const m of f.motionSensors) {
        const demo = m.demo === true;
        if (!demo) {
          if (!m.avatar || !m.entity_id) continue;
          if (states[m.entity_id]?.state !== 'on') continue;
        }
        targets.push({ key: 'ai_' + m.id, x: m.x, y: m.y, color: hexToInt(motionColor(m)), ai: true,
                       avatar: m.avatarKind ?? (demo ? 'random' : undefined), avatars: m.avatarKinds,
                       plumbobColor: m.plumbobColor ? hexToInt(m.plumbobColor) : undefined });
      }
      // Roaming avatars (Batch A): display-only AI presences that live in the
      // config (no sensor binding). Free-range wanderers with an interior-activity
      // goal bias (see _advanceAi / _aiPickGoal — `roam` skips home-loop
      // confinement). Rendered in ALL UI modes like demo avatars. Anchor at the
      // floor center; the renderer's seed snaps it into a free cell. Enabled unless
      // `enabled === false`. Never radar/BLE, so fusion never touches them.
      for (const rm of f.roamers ?? []) {
        if (rm.enabled === false) continue;
        targets.push({ key: 'roam_' + rm.id, x: f.w / 2, y: f.d / 2,
                       color: hexToInt(rm.color ?? '#ba68c8'), ai: true, roam: true,
                       avatar: rm.avatarKind ?? 'random', avatars: rm.avatarKinds,
                       plumbobColor: rm.plumbobColor ? hexToInt(rm.plumbobColor) : undefined });
      }
      // BLE people on the CURRENT floor: synthetic goal-walk targets. x/y is the
      // (lerped) solved position — the renderer's goal controller walks the rig
      // there at human speed (see _advanceAi goal mode). Identified people carry
      // their avatar; unknown devices fall through to a stable per-key pool pick
      // ('random'). Full rigs — no ghost style (user decision B, #2). Only
      // UNFUSED people render as BLE rigs: a person fused onto a radar target
      // hides here (that target carries their avatar/label) so nobody renders
      // twice (B3).
      const nowT = Date.now();
      // Tier 2: resolve a linked stairs-family piece's plan position on a floor
      // by its stairLinkId (cheap; a floor has few furniture pieces).
      const stairPosOnFloor = (fl: typeof f, linkId: string): { x: number; y: number } | null => {
        for (const fu of fl.furniture)
          if (fu.stairLinkId === linkId && isStairsKind(fu.kind)) return { x: fu.x, y: fu.y };
        return null;
      };
      for (const bp of p.bleUnfused) {
        if (bp.floorId !== f.id) continue;
        // Tier 2 ARRIVING handoff: a person who just transited ONTO this floor via
        // a linked stair fades their rig in AT the stair (not at the live solve).
        let spawnAt: { x: number; y: number } | undefined;
        if (bp.personId) {
          const tr = p.transitFor(bp.personId);
          if (tr && tr.toFloorId === f.id && tr.viaLinkId && nowT - tr.at < 12000)
            spawnAt = stairPosOnFloor(f, tr.viaLinkId) ?? undefined;
        }
        targets.push({
          // No plumbobColor: the renderer defaults it to the target's identity
          // color (here the person color `bp.color`), so a BLE person's plumbob
          // matches their rig + name label. Coherent with fused radar targets.
          key: bp.key, x: bp.x, y: bp.y, color: hexToInt(bp.color),
          // Pets with no explicit avatar default to the cat quadruped rig;
          // other unknown devices fall through to the stable human pool pick.
          ble: true, avatar: bp.avatarKind ?? (bp.isPet ? 'cat' : 'random'),
          spawnAt,
          noCostumes: noCostumesFor(bp.personId),
          // Identified BLE people (personId set) get a name label; unknown
          // devices do not (decision #4 — labels only when confident).
          person: bp.personId != null ? { name: bp.name, color: bp.color,
            avatarKind: bp.avatarKind, isPet: bp.isPet, identified: true } : undefined,
        });
      }
      // Tier 2 LEAVING handoff: a person who just transited OFF this floor via a
      // linked stair keeps their rig one more beat — the renderer walks it to the
      // stair on THIS floor, then fast-fades + disposes. Their live solve is now on
      // another floor, so they're absent from the bleUnfused loop above.
      for (const personId of Object.keys(p.floorTransits)) {
        const tr = p.floorTransits[personId];
        if (tr.fromFloorId !== f.id || !tr.viaLinkId) continue;
        if (nowT - tr.at > 9000) continue;                       // window > renderer cap + fade
        const sp = stairPosOnFloor(f, tr.viaLinkId);
        if (!sp) continue;
        const bp = p.blePeople.find(b => b.personId === personId);
        if (!bp || bp.floorId === f.id) continue;                // gone to another floor
        targets.push({
          key: bp.key, x: sp.x, y: sp.y, color: hexToInt(bp.color),
          ble: true, avatar: bp.avatarKind ?? (bp.isPet ? 'cat' : 'random'),
          leaveVia: sp,
          noCostumes: noCostumesFor(bp.personId),
          person: bp.personId != null ? { name: bp.name, color: bp.color,
            avatarKind: bp.avatarKind, isPet: bp.isPet, identified: true } : undefined,
        });
      }
      // Frigate ground-truth camera targets (Phase 5): synthetic goal-walk
      // targets from projected detection boxes, on the CURRENT floor. person →
      // humanoid, dog/cat → the matching quadruped default; car → NO rig (2D dot
      // only). Driven by the renderer's goal controller (cam flag → goal mode,
      // like BLE). A fused cam target (BLE identity adopted via _fuseIdentities)
      // takes the person's avatar/color + a name label.
      for (const ct of p.camPeople) {
        if (ct.floorId !== f.id) continue;
        if (ct.label === 'car') continue;   // cars render as 2D dots only
        const fusion = p.fusions[ct.key];
        targets.push({
          key: ct.key, x: ct.x, y: ct.y, color: hexToInt(ct.color), cam: true,
          avatar: ct.label === 'dog' ? 'dog' : ct.label === 'cat' ? 'cat' : 'random',
          plumbobColor: fusion ? hexToInt(fusion.color) : undefined,
          noCostumes: noCostumesFor(fusion?.personId),
          person: fusion ? { name: fusion.name, color: fusion.color,
            avatarKind: fusion.avatarKind, isPet: fusion.isPet,
            identified: fusion.personId != null } : undefined,
        });
      }
      // Zones / halos rebuild only when shape or occupancy changes — not on
      // every target movement frame.
      const keyZones = zones.map(z =>
        `${z.color}:${z.occupied ? 1 : 0}:${z.vertices.map(v => `${v.x | 0},${v.y | 0}`).join(';')}`).join('|');
      if (keyZones !== this._keyZones) {
        this._keyZones = keyZones;
        r.updateZonesWorld(zones);
      }
      const keyHalos = halos.map(h =>
        `${h.x | 0},${h.y | 0},${h.radius | 0},${h.occupied ? 1 : 0}`).join('|');
      if (keyHalos !== this._keyHalos) {
        this._keyHalos = keyHalos;
        r.updateHalos(halos);
      }
      // Per-frame activity context (cheap plain-JS; never dirty-keyed): which
      // bound appliance entities are on/playing, room names, and the coarse
      // time bucket. Drives the Sims-style solo activities in updateTargets.
      const entityOn: Record<string, boolean> = {};
      // Bound appliance door sensors (Furniture.doorEntity) → open flag, for the
      // per-frame appliance-door blend (bound fridge case).
      const doorSensorOpen: Record<string, boolean> = {};
      for (const fu of f.furniture) {
        // effectiveState folds in a locally-ON (unbound) piece so it gates
        // activities / watch_tv exactly like a bound, on entity.
        const st = p.effectiveState(fu);
        if (st) entityOn[fu.id] = st.state === 'on' || st.state === 'playing';
        if (fu.doorEntity && states[fu.doorEntity]?.state === 'on') doorSensorOpen[fu.id] = true;
      }
      const roomNames: Record<string, string> = {};
      for (const rm of f.rooms ?? []) roomNames[rm.id] = rm.name;
      // Weather for weather-flavored idle chatter (null when no source resolved)
      // + the class-3 weather garments: `condition` gates the umbrella, and
      // `uvIndex` (Open-Meteo current / a weather.* entity's uv_index attribute)
      // gates the parasol.
      const wn = p.weatherNow;
      const weather = wn
        ? { condition: wn.condition, tempC: wn.tempC, forecastCondition: wn.forecastCondition ?? null,
            uvIndex: wn.uvIndex ?? null }
        : null;
      // Recent-trigger scan: detect on/off transitions of interactive fixtures on
      // the CURRENT floor (lights, switches, TVs) against the prev-on map, and
      // push world-mm entries. Fireplaces map to the 'fireplace' kind on ON.
      const nowS = performance.now() / 1000;
      const note = (id: string, on: boolean,
                    kind: 'light_on' | 'light_off' | 'fireplace' | 'tv' | 'doorbell',
                    x: number, y: number): void => {
        const prev = this._trigPrevOn.get(id);
        if (prev === undefined) { this._trigPrevOn.set(id, on); return; }
        if (prev !== on) {
          this._trigPrevOn.set(id, on);
          if (on ? (kind !== 'light_off') : (kind === 'light_off'))
            this._recentTrigs.push({ kind, x, y, at: nowS });
        }
      };
      // Fireplace LIGHT on-states gate the warm_hands ambient anchor per frame.
      const fireplaceOn: Record<string, boolean> = {};
      for (const l of f.lights) {
        const st = p.effectiveState(l);
        const on = st?.state === 'on';
        const fire = lightIconKind(l) === 'fireplace';
        if (fire) fireplaceOn[l.id] = on;
        note('L' + l.id, on, on ? (fire ? 'fireplace' : 'light_on') : 'light_off', l.x, l.y);
      }
      for (const sw of f.switches) {
        const st = p.effectiveState(sw);
        const on = st?.state === 'on';
        note('S' + sw.id, on, on ? 'light_on' : 'light_off', sw.x, sw.y);
      }
      for (const fu of f.furniture) {
        if (furnitureKind(fu) !== 'tv') continue;
        note('F' + fu.id, entityOn[fu.id] === true, 'tv', fu.x, fu.y);
      }
      // Action-button presses feed the trigger tier (kind 'action_button', pool
      // ✨💡🎬👍). Sourced from Planner.actionPressFx (performance.now() ms) — a
      // press's fx entry is short-lived (~900 ms), so de-dup on its timestamp and
      // push ONE entry into the 45 s recent list per distinct press. Button x/y
      // are world mm, same frame as the rig raw positions.
      for (const b of f.actionButtons ?? []) {
        let at = 0;
        for (const r of p.actionPressFx) if (r.id === b.id && r.at > at) at = r.at;
        if (!at) continue;
        if (at > (this._actionTrigAt.get(b.id) ?? 0)) {
          this._actionTrigAt.set(b.id, at);
          this._recentTrigs.push({ kind: 'action_button', x: b.x, y: b.y, at: nowS });
        }
      }
      // Prune >45 s old, then cap at 8 (drop oldest).
      this._recentTrigs = this._recentTrigs.filter(g => nowS - g.at < 45);
      if (this._recentTrigs.length > 8) this._recentTrigs.splice(0, this._recentTrigs.length - 8);
      const recentTriggers = this._recentTrigs.map(g => ({ kind: g.kind, x: g.x, y: g.y, ageS: nowS - g.at }));
      // Doorbell rings feed the same trigger-tier bubble pool (🔔🚪👀). Sourced
      // from Planner.doorbellRings (Date.now() ms) rather than the prev-on map.
      for (const ring of p.doorbellRings) {
        const ageS = (Date.now() - ring.at) / 1000;
        if (ageS >= 8) continue;
        const dd = f.doors.find(x => x.id === ring.doorId);
        if (!dd) continue;
        const c = doorSpanCenter(dd);
        recentTriggers.push({ kind: 'doorbell', x: c.x, y: c.y, ageS });
      }
      // Household events (Phase 2a) → the top-priority event bubble tier. Weather
      // events (furnitureId null) are house-wide (x/y null); appliance events
      // resolve the fixture's world pos on the CURRENT floor (skip cross-floor).
      // `at` is Date.now() ms; prune >45 s (the renderer applies its own TTL).
      const eventTriggers: { kind: string; x: number | null; y: number | null; ageS: number }[] = [];
      for (const ev of p.householdEvents) {
        const ageS = (Date.now() - ev.at) / 1000;
        if (ageS >= 45) continue;
        if (ev.furnitureId == null) { eventTriggers.push({ kind: ev.kind, x: null, y: null, ageS }); continue; }
        const fu = f.furniture.find(x => x.id === ev.furnitureId);
        if (!fu) continue;   // anchored to a fixture not on this floor
        eventTriggers.push({ kind: ev.kind, x: fu.x, y: fu.y, ageS });
      }
      // Interactive-device list for the avatar-interaction system: unbound items
      // are the ones a synthetic rig may walk up to and toggle (session-only via
      // avatarToggleItem); bound items feed the status-contemplation bubble tier.
      // Same set toggleItem covers — lights (incl. fireplaces, minus read-only
      // logic lights), switches, and appliance-category / TV furniture (media).
      // USER-TOGGLE IMMUNITY: an item the user flipped in the last few minutes is
      // omitted entirely (p.avatarMayActuate, keyed by the RAW id — the L/S/F
      // prefix is a renderer-side namespace, not the fixture id), so a roamer can
      // never immediately undo a deliberate toggle. Accepted consequence: an
      // excluded BOUND item also skips the status-contemplation bubble tier for
      // the window — harmless (avatars just don't remark on it). Self-healing:
      // this list is rebuilt every tick, so the item returns when the window
      // lapses, with no event or invalidation needed.
      const interactive: InteractiveItem[] = [];
      for (const l of f.lights) {
        if (l.logic?.entityId) continue;   // computed display — read-only, never actuated
        if (!p.avatarMayActuate(l.id)) continue;
        const st = p.effectiveState(l);
        interactive.push({ id: 'L' + l.id, x: l.x, y: l.y, ctrl: 'light',
          fkind: lightIconKind(l) === 'fireplace' ? 'fireplace' : undefined,
          bound: l.entity_id != null, on: st?.state === 'on' });
      }
      for (const sw of f.switches) {
        if (!p.avatarMayActuate(sw.id)) continue;
        const st = p.effectiveState(sw);
        interactive.push({ id: 'S' + sw.id, x: sw.x, y: sw.y, ctrl: 'switch',
          bound: sw.entity_id != null, on: st?.state === 'on' });
      }
      // Appliance filter + front normal are config-only → memoized (_memo).
      const interFu = this._memo('interFu', f.furniture, () => {
        const out: { fu: typeof f.furniture[number]; front: { x: number; y: number } | null }[] = [];
        for (const fu of f.furniture) {
          const def = resolveFurnitureDef(fu, p.store.customObjects);
          if (furnitureCat(def) !== 'appliance') continue;   // fridge/stove/dishwasher/washer/dryer/microwave/tv
          // Oriented pieces carry their functional-front normal so the AI
          // controller walks up to the FRONT and only reaches from there (a
          // fridge must not be opened from behind). Symmetric kinds: null.
          out.push({ fu, front: hasFunctionalFront(def) ? frontVectorPlan(fu.rotation) : null });
        }
        return out;
      });
      for (const { fu, front } of interFu) {
        if (!p.avatarMayActuate(fu.id)) continue;
        interactive.push({ id: 'F' + fu.id, x: fu.x, y: fu.y, ctrl: 'media', fkind: furnitureKind(fu),
          bound: fu.entity_id != null, on: entityOn[fu.id] === true,
          ...(front ? { fnx: front.x, fny: front.y } : {}) });
      }
      // A demo-authored sun elevation drives the avatar time bucket too (the
      // kitchen morning/night bubble tiers), so demo night reads as night to
      // the characters, not just to the lighting rig.
      const tbSunElev = demoSunAltAz(p.store.weather)?.elevDeg ?? null;
      const ctx: ActivityContext = { entityOn, roomNames, timeBucket: resolveTimeBucket(states, tbSunElev), weather, recentTriggers, eventTriggers, doorSensorOpen, fireplaceOn,
        interactive, avatarInteract: p.store.avatarInteractions !== false,
        costumes: p.store.avatarCostumes !== false,
        props: p.store.avatarProps !== false };
      // Targets every frame — persistent rigs mutate in place (no rebuild).
      r.updateTargets(targets, ctx);

      // Camera LAST: the boot framing calls applyViewPreset, which frames off
      // the renderer's `_fw`/`_fd` — set by the updateFloor above, so running
      // here means even the very FIRST frame is framed on the real rect.
      this._applyBootPose(r, p, f);
      this._persistCam3d(r, p, f);
  }

  // ── Imported 3D model sync ────────────────────────────────────────────
  private _modelText: { floorId: string; rev: number; obj: string; mtl: string | null } | null = null;
  private _modelLoading = false;
  private _keyModel = '';
  // `${floorId}|${rev}` whose IndexedDB lookup came back EMPTY. The OBJ text is
  // per-browser (only the placement metadata syncs), so on every OTHER device
  // `model3d` exists with nothing stored — without this the next tick retried,
  // i.e. an IDB open/close at frame rate. A new import bumps `rev`, which
  // changes the key and retries once.
  private _modelMiss = '';

  // Tier 2 glass-house transit puppet trigger. For a FRESH viaLink transit that
  // touches the current floor (either direction), build the puppet spec from the
  // SOURCE floor's stair fixture and spawn one scripted rig (once per transit).
  // Skips if either linked fixture is missing. Isolated — only called when
  // glassHouse is on (see the caller).
  private _maybeSpawnTransitPuppet(p: Planner, curId: string,
                                   r: import('../three-renderer.js').ThreeDRenderer): void {
    const now = Date.now();
    const floors = p.store.floors;
    // Scene Y of a floor's slab: its elevation above the fixed world ground
    // plane, minus the active floor's (the active slab always builds at y=0).
    // With auto elevations this is exactly the old (idx − curIdx) · STORY_H;
    // with explicit elevations the puppet walks the REAL height difference.
    const curElev = floorElevationMm(floors, curId);
    const sceneY = (fid: string) => floorElevationMm(floors, fid) - curElev;
    const stairOn = (fid: string, linkId: string) => {
      const fl = floors.find(f => f.id === fid);
      if (!fl) return null;
      for (const fu of fl.furniture)
        if (fu.stairLinkId === linkId && isStairsKind(fu.kind)) return { fl, fu };
      return null;
    };
    for (const personId of Object.keys(p.floorTransits)) {
      const tr = p.floorTransits[personId];
      if (!tr.viaLinkId) continue;
      if (tr.fromFloorId !== curId && tr.toFloorId !== curId) continue;   // doesn't touch us
      if (now - tr.at > 2500) continue;                                    // only right after commit
      const sig = `${personId}:${tr.at}`;
      if (this._spawnedPuppets.has(sig)) continue;
      const src = stairOn(tr.fromFloorId, tr.viaLinkId);
      const dst = stairOn(tr.toFloorId, tr.viaLinkId);
      if (!src || !dst) continue;                                          // missing fixture → skip
      const person = p.store.people?.find(pe => pe.id === personId);
      this._spawnedPuppets.add(sig);
      r.spawnTransitPuppet({
        id: sig,
        colorInt: hexToInt(person?.color ?? '#9e9e9e'),
        x: src.fu.x, y: src.fu.y,
        rotationDeg: src.fu.rotation ?? 0,
        runLength: src.fu.h,
        yStart: sceneY(tr.fromFloorId),
        yEnd: sceneY(tr.toFloorId),
        durationS: 8,
      });
    }
  }

  private _syncModel(f: import('../types.js').Floor): void {
    const r = this._renderer!;
    const meta = f.model3d;
    if (!meta) {
      if (this._keyModel !== '') {
        this._keyModel = '';
        this._modelText = null;
        r.updateModel3D(null, null, null);
      }
      return;
    }
    // Text cache stale → kick off async IDB load (once).
    const haveText = this._modelText &&
      this._modelText.floorId === f.id && this._modelText.rev === meta.rev;
    if (!haveText) {
      const missKey = `${f.id}|${meta.rev}`;
      if (!this._modelLoading && this._modelMiss !== missKey) {
        this._modelLoading = true;
        loadModel(f.id).then(blob => {
          this._modelLoading = false;
          if (blob) {
            this._modelText = { floorId: f.id, rev: meta.rev, obj: blob.obj, mtl: blob.mtl };
            this._keyModel = '';  // force rebuild next tick
          } else {
            this._modelMiss = missKey;   // nothing stored on this device — stop asking
          }
        }).catch(() => { this._modelLoading = false; this._modelMiss = missKey; });
      }
      return;
    }
    const key = `${f.id}|${meta.rev}|${meta.scale}|${meta.x}|${meta.y}|${meta.rotation}|${meta.opacity}|${meta.visible}`;
    if (key !== this._keyModel) {
      this._keyModel = key;
      r.updateModel3D(meta, this._modelText!.obj, this._modelText!.mtl);
    }
  }
}
