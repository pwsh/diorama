import{Fs as e,Is as t,Ls as n,M as u,N as i,O as a,j as o,js as s,k as c}from"./compass.js?v=mycedfs6";import{n as l,r,t as d}from"../diorama-card.js?v=mycedfs6";var f={glassHouse:`Glass house`,wallCutaway:`Wall cutaway`,autoFollow:`Auto-follow camera`,cinematicOrbit:`Cinematic orbit`,simsCam:`Sims cam (45° snap)`,plumbobs:`Plumbobs`,skyBackdrop:`Sky backdrop`},p=class extends e{constructor(...e){super(...e),this._config={},this._planner=null,this._onCfg=()=>this.requestUpdate()}createRenderRoot(){return this}setConfig(e){try{this._config=l(e)}catch{this._config=e??{}}this.requestUpdate()}set hass(e){e&&!this._planner&&(this._planner=r(e),this._planner.addEventListener(`config`,this._onCfg),this.requestUpdate())}connectedCallback(){super.connectedCallback(),i(this),this._planner?.addEventListener(`config`,this._onCfg)}disconnectedCallback(){super.disconnectedCallback(),this._planner?.removeEventListener(`config`,this._onCfg)}_emit(e){let t={type:`custom:diorama-card`,...this._config,...e};for(let e of Object.keys(t))(t[e]===``||t[e]===void 0)&&delete t[e];if(t.scene){let e={...t.scene};for(let t of Object.keys(e))(e[t]===void 0||e[t]===``)&&delete e[t];Object.keys(e).length?t.scene=e:delete t.scene}this._config=t,this.dispatchEvent(new CustomEvent(`config-changed`,{bubbles:!0,composed:!0,detail:{config:t}})),this.requestUpdate()}render(){let e=this._config,u=this._planner?.store.floors??[],i=`display:flex;justify-content:space-between;align-items:center;gap:10px;margin:8px 0`,a=`flex:1;min-width:0`;return n`
      <div style="padding:10px 4px;font-size:13px">
        <div style=${i}>
          <label>View</label>
          <select style=${a} @change=${e=>this._emit({view:e.target.value})}>
            <option value="2d" ?selected=${(e.view??`2d`)===`2d`}>2D floor plan</option>
            <option value="3d" ?selected=${e.view===`3d`}>3D room view</option>
          </select>
        </div>

        <div style=${i}>
          <label>Mode</label>
          <select style=${a} @change=${e=>this._emit({mode:e.target.value})}>
            <option value="kiosk" ?selected=${(e.mode??`kiosk`)===`kiosk`}>Kiosk (tap to control)</option>
            <option value="view" ?selected=${e.mode===`view`}>View only (no interaction)</option>
          </select>
        </div>

        <div style=${i}>
          <label>Floor</label>
          ${u.length?n`
            <select style=${a} @change=${e=>this._emit({floor:e.target.value})}>
              <option value="" ?selected=${!e.floor}>(current / first)</option>
              ${u.map(t=>n`<option value=${t.id} ?selected=${e.floor===t.id||e.floor===t.name}>${t.name}</option>`)}
            </select>
          `:n`
            <input style=${a} type="text" placeholder="floor name or id (loads once connected)"
                   .value=${e.floor??``}
                   @change=${e=>this._emit({floor:e.target.value})}>`}
        </div>

        ${this._layersBlock(i,a)}

        <div style=${i}>
          <label>Compact</label>
          <input type="checkbox" .checked=${e.compact===!0}
                 @change=${e=>this._emit({compact:e.target.checked})}>
        </div>

        ${(e.view??`2d`)===`3d`?this._sceneBlock(i,a):t}

        ${this._planner?t:n`<div style="color:var(--text-dim,#8aa);font-size:11px;margin-top:6px">
          Connect to Home Assistant to pick a floor by name.</div>`}
      </div>
    `}_layersBlock(e,i){let a=this._config,s=!!a.layers&&typeof a.layers==`object`,c=this._planner?.store.layerPresets2d??[],l=s?`__custom`:typeof a.layers==`string`?a.layers:``,r=s?a.layers:{};return n`
      <div style=${e}>
        <label>Layers</label>
        <select style=${i} @change=${e=>{let t=e.target.value;t===`__custom`?this._emit({layers:this._explicitLayers(this._planner?.store.layers2d)}):this._emit({layers:t||void 0})}}>
          <option value="" ?selected=${l===``}>(unchanged)</option>
          <option value="full" ?selected=${l===`full`}>Full detail</option>
          <option value="simple" ?selected=${l===`simple`}>Simple floorplan</option>
          ${c.map(e=>n`
            <option value=${e.name} ?selected=${l===e.name||l===e.id}>${e.name}</option>`)}
          <option value="__custom" ?selected=${s}>Custom…</option>
        </select>
      </div>
      ${s?n`
        <div style="margin:2px 0 10px 0;padding:6px 8px;
                    border:1px solid var(--border,#2a3a4c);border-radius:5px">
          ${o().map(e=>n`
            <div class="layer-cat" style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;
                        color:var(--text-dim,#8aa);opacity:0.65;margin:6px 0 2px 0">${e.cat.label}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 10px">
              ${e.defs.map(e=>n`
                <label style="display:flex;align-items:center;gap:6px;font-size:11px;
                              color:var(--text-dim,#8aa);cursor:pointer">
                  <input type="checkbox" .checked=${u(r,e.key)}
                         @change=${t=>{let n=this._explicitLayers(r);n[e.key]=t.target.checked,this._emit({layers:n})}}>
                  <span>${e.label}</span>
                </label>`)}
            </div>`)}
        </div>`:t}
    `}_explicitLayers(e){let t={};for(let n of c)t[n.key]=u(e,n.key);return t}_sceneBlock(e,t){let u=this._config.scene??{},i=(e,t)=>this._emit({scene:{...u,[e]:t}}),a=t+`;max-width:120px`,o=(a,o,s,c)=>n`
      <div style=${e}>
        <label>${o}</label>
        <input style=${t} type="number" min=${s} max=${c} placeholder="(inherit)"
               .value=${u[a]==null?``:String(u[a])}
               @change=${e=>{let t=e.target.value.trim();if(!t){i(a,void 0);return}let n=Number(t);i(a,isFinite(n)?Math.min(c,Math.max(s,n)):void 0)}}>
      </div>`;return n`
      <div style="margin-top:12px;border-top:1px solid var(--border,#2a3a4c);padding-top:8px">
        <div style="font-size:11px;color:var(--text-dim,#8aa);margin-bottom:4px">
          Scene (3D) — blank inherits the panel's own setting.
        </div>
        ${d.map(t=>n`
          <div style=${e}>
            <label>${f[t]}</label>
            <select style=${a} @change=${e=>{let n=e.target.value;i(t,n===``?void 0:n===`on`)}}>
              <option value="" ?selected=${u[t]===void 0}>(inherit)</option>
              <option value="on" ?selected=${u[t]===!0}>On</option>
              <option value="off" ?selected=${u[t]===!1}>Off</option>
            </select>
          </div>`)}
        ${o(`fovV`,`Vertical FOV`,10,120)}
        ${o(`fovH`,`Horizontal FOV`,10,150)}
      </div>
    `}};p=a([s(`diorama-card-editor`)],p);export{p as DioramaCardEditor};
//# sourceMappingURL=card-editor.js.map