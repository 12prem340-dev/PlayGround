/* ============================================================
   APEX STREET — UI controller
   ============================================================ */
import {
  CARS, PAINTS, RIMS, CALIPERS, TINTS, SPOILERS, RIM_STYLES, NEONS,
  DEFAULT_SAVE, WORLD, districtAt,
} from './config.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SAVE_KEY = 'apex-street-save-v2';

function fmt(n) { return Math.round(n).toLocaleString('en-US'); }

function carSvg(def, colorHex) {
  return `<svg viewBox="0 0 120 56" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="g${def.id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${colorHex}" stop-opacity=".95"/>
      <stop offset="1" stop-color="${colorHex}" stop-opacity=".55"/>
    </linearGradient></defs>
    <ellipse cx="60" cy="47" rx="46" ry="3" fill="rgba(0,0,0,.35)"/>
    <path d="M8 36 Q10 27 26 25 L40 18 Q47 13 60 13 Q74 13 82 18 L96 25 Q110 27 112 36 Z" fill="url(#g${def.id})" stroke="rgba(255,255,255,.25)" stroke-width="1"/>
    <path d="M43 19 Q50 15 60 15 Q70 15 78 19 L71 23 L49 23 Z" fill="#0b1218" opacity=".85"/>
    <circle cx="31" cy="38" r="7" fill="#0a0b0d" stroke="#2a2e33" stroke-width="2"/>
    <circle cx="89" cy="38" r="7" fill="#0a0b0d" stroke="#2a2e33" stroke-width="2"/>
    <circle cx="31" cy="38" r="3" fill="#79838b"/>
    <circle cx="89" cy="38" r="3" fill="#79838b"/>
    <rect x="99" y="29" width="9" height="3" rx="1.5" fill="#fff3d6" opacity=".9"/>
    <rect x="12" y="31" width="8" height="2.5" rx="1.2" fill="#ff3a2a" opacity=".9"/>
  </svg>`;
}

export class GameUI {
  constructor(game) {
    this.game = game;
    this.save = this.loadSave();
    this.driftAmount = 0;
    this.lastMinimap = 0;
    this.toastTimer = 0;
    this.session = { cash: 0, topSpeed: 0, bestDrift: 0 };
    this._built = false;

    this.dom = {
      title: $('#title'), loader: $('#loader'),
      hud: $('#hud'), touch: $('#touch'),
      garage: $('#garage'), pause: $('#pause'), settings: $('#settings'),
      toasts: $('#toasts'), popups: $('#popups'),
      speedfx: $('#speedfx'), flashfx: $('#flashfx'),
      garageFade: $('#garage-fade'),
    };

    this.bindStatic();
    this.setupHudTicks();
    this.refreshWallet();
  }

  /* ---------------- save ---------------- */
  loadSave() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (e) {}
    let data = {};
    if (raw) { try { data = JSON.parse(raw); } catch (e) { data = {}; } }
    const save = { ...DEFAULT_SAVE, ...data };
    save.owned = Array.isArray(save.owned) && save.owned.length ? save.owned : [...DEFAULT_SAVE.owned];
    for (const k of ['paint', 'rim', 'rimStyle', 'caliper', 'spoiler', 'tint', 'neon', 'neonOn']) {
      save[k] = { ...DEFAULT_SAVE[k], ...(data[k] || {}) };
    }
    save.settings = { ...DEFAULT_SAVE.settings, ...(data.settings || {}) };
    save.creds = Array.isArray(save.creds) ? save.creds : [];
    if (!CARS.find(c => c.id === save.current)) save.current = DEFAULT_SAVE.current;
    return save;
  }

  persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) {}
  }

  /* ---------------- custom ---------------- */
  paintData(id) { return PAINTS.find(p => p.id === id) || PAINTS[0]; }
  rimData(id) { return RIMS.find(p => p.id === id) || RIMS[0]; }
  caliperData(id) { return CALIPERS.find(p => p.id === id) || CALIPERS[0]; }

  customFor(defId) {
    const s = this.save;
    const tintDef = TINTS.find(t => t.id === s.tint[defId]) || TINTS[1];
    const neonDef = NEONS.find(n => n.id === s.neon[defId]) || NEONS[5];
    return {
      paintData: this.paintData(s.paint[defId]),
      rimData: this.rimData(s.rim[defId]),
      caliperData: this.caliperData(s.caliper[defId]),
      spoiler: s.spoiler[defId] || 'duck',
      tint: tintDef.value,
      tintId: tintDef.id,
      rimStyle: s.rimStyle[defId] || 'mesh',
      neonHex: neonDef.hex,
      neonOn: !!s.neonOn[defId],
    };
  }

  /* ---------------- static bindings ---------------- */
  bindStatic() {
    $('#btn-start').addEventListener('click', () => this.game.startGame());
    $('#btn-garage-title').addEventListener('click', () => this.game.openGarage('garage-from-title'));
    $('#btn-title-audio').addEventListener('click', () => this.game.toggleMute());

    $('#btn-camera').addEventListener('click', () => this.game.toggleCamera());
    $('#btn-garage').addEventListener('click', () => this.game.openGarage());
    $('#btn-pause').addEventListener('click', () => this.openPause());
    $('#btn-look').addEventListener('click', () => this.game.toggleLookBack());
    $('#btn-touch-cam').addEventListener('click', () => this.game.toggleCamera());
    $('#btn-touch-garage').addEventListener('click', () => this.game.openGarage());

    $('#btn-resume').addEventListener('click', () => this.closePause());
    $('#btn-pause-garage').addEventListener('click', () => { this.closePause(); this.game.openGarage(); });
    $('#btn-settings').addEventListener('click', () => this.openSettings(true));
    $('#btn-restart').addEventListener('click', () => { this.closePause(); this.game.resetCar(); });
    $('#btn-title').addEventListener('click', () => { this.closePause(); this.game.goTitle(); });

    $('#btn-settings-close').addEventListener('click', () => this.closeSettings());
    $('#btn-garage-exit').addEventListener('click', () => this.game.exitGarage());
    $('#btn-garage-drive').addEventListener('click', () => this.game.exitGarage(true));

    // garage tabs
    $$('.gtab').forEach(tab => {
      tab.addEventListener('click', () => {
        $$('.gtab').forEach(t => t.classList.toggle('active', t === tab));
        $$('.tab-page').forEach(p => p.classList.toggle('active', p.dataset.page === tab.dataset.tab));
        this.game.audio.click();
      });
    });

    // settings groups
    this.bindSegment('#set-quality', v => this.game.setQuality(v), this.save.settings.quality);
    this.bindSegment('#set-shake', v => { this.save.settings.shake = v === '1'; this.persist(); this.game.setShake(this.save.settings.shake); }, this.save.settings.shake ? '1' : '0');
    this.bindSegment('#set-touch', v => { this.save.settings.touch = v; this.persist(); this.game.setTouchMode(v); }, this.save.settings.touch);
    this.bindSegment('#set-time', v => this.game.setTime(parseFloat(v)), null);
    this.bindSegment('#set-weather', v => this.game.setWeather(v), this.save.weather);

    const vol = $('#set-volume');
    vol.value = this.save.settings.volume;
    vol.addEventListener('input', () => {
      this.save.settings.volume = parseInt(vol.value, 10);
      this.persist();
      this.game.setVolume(this.save.settings.volume / 100);
    });

    // neon toggle
    $('#neon-toggle').addEventListener('click', () => {
      const id = this.save.current;
      this.save.neonOn[id] = !this.save.neonOn[id];
      this.persist();
      this.refreshStyleStates();
      this.game.onCustomChanged();
      this.game.audio.confirm();
    });
  }

  bindSegment(sel, cb, initial) {
    const root = $(sel);
    if (!root) return;
    $$('button', root).forEach(btn => {
      btn.addEventListener('click', () => {
        $$('button', root).forEach(b => b.classList.toggle('active', b === btn));
        cb(btn.dataset.v);
        this.game.audio.click();
      });
    });
    if (initial !== null && initial !== undefined) {
      $$('button', root).forEach(b => b.classList.toggle('active', String(b.dataset.v) === String(initial)));
    }
  }

  setSegment(sel, value) {
    const root = $(sel);
    if (!root) return;
    $$('button', root).forEach(b => b.classList.toggle('active', String(b.dataset.v) === String(value)));
  }

  /* ---------------- title / hud ---------------- */
  hideLoader() {
    const l = this.dom.loader;
    if (!l) return;
    l.classList.add('out');
    setTimeout(() => l.classList.add('hidden'), 800);
  }

  setLoad(pct, label) {
    const f = $('#loader-fill'), p = $('#loader-pct'), la = $('#loader-label');
    if (f) f.style.width = `${Math.round(pct * 100)}%`;
    if (p) p.textContent = `${Math.round(pct * 100)}%`;
    if (la && label) la.textContent = label;
  }

  showTitle() {
    this.dom.title.classList.remove('hidden', 'exiting');
    this.dom.hud.classList.add('hidden');
    this.dom.touch.classList.add('hidden');
    this.dom.garage.classList.add('hidden');
    this.dom.pause.classList.add('hidden');
  }

  hideTitle() {
    this.dom.title.classList.add('exiting');
    setTimeout(() => this.dom.title.classList.add('hidden'), 720);
  }

  showHUD() {
    this.dom.hud.classList.remove('hidden');
    this.dom.title.classList.add('hidden');
    this.refreshTouchVisibility();
  }

  refreshTouchVisibility() {
    const mode = this.save.settings.touch;
    const coarse = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
    let show = mode === 'on' || (mode === 'auto' && coarse);
    if (matchMedia('(hover:hover) and (pointer:fine)').matches && mode !== 'on') show = false;
    this.dom.touch.classList.toggle('hidden', !show);
    this.game.input.setTouchVisible(show);
  }

  /* ---------------- HUD update ---------------- */
  setupHudTicks() {
    const g = $('#speedo-ticks');
    if (!g) return;
    let html = '';
    const cx = 120, cy = 138, r = 96;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      const x1 = cx + Math.cos(a) * r, y1 = cy + Math.sin(a) * r;
      const x2 = cx + Math.cos(a) * (r - (i % 5 === 0 ? 11 : 6));
      const y2 = cy + Math.sin(a) * (r - (i % 5 === 0 ? 11 : 6));
      html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${i > 7 ? 'rgba(255,80,60,.6)' : 'rgba(255,255,255,.22)'}" stroke-width="${i % 5 === 0 ? 2 : 1}"/>`;
    }
    g.innerHTML = html;
  }

  updateHUD(s) {
    const d = this.dom;
    const cashEl = $('#hud-cash');
    if (cashEl) cashEl.textContent = fmt(this.save.cash);
    const sp = $('#hud-speed'); if (sp) sp.textContent = Math.round(s.speed);
    const rpmEl = $('#hud-rpm'); if (rpmEl) rpmEl.textContent = Math.round(s.rpm);
    const gearEl = $('#hud-gear'); if (gearEl) gearEl.textContent = s.gear;
    const arc = $('#rpm-arc');
    if (arc) {
      const t = clamp(s.rpm / 9000, 0, 1);
      arc.style.strokeDashoffset = String(302 - t * 302);
      arc.style.stroke = t > .88 ? '#ff4b2b' : '';
    }
    const dot = $('#rpm-dot');
    if (dot) dot.style.background = s.rpm > 7600 ? '#ff4b2b' : '#59f5c6';

    const distEl = $('#hud-district'); if (distEl) distEl.textContent = s.district;
    const timeEl = $('#hud-time');
    if (timeEl) timeEl.textContent = `${this.fmtTime(s.time)} · ${this.weatherLabel(s.weather)}`;
    const cred = $('#hud-cred'); if (cred) cred.textContent = `${s.cred}/${s.credTotal}`;
    const carEl = $('#hud-car'); if (carEl) carEl.textContent = s.carName;
    const modeEl = $('#hud-mode'); if (modeEl) modeEl.textContent = s.drive;
    const label = $('#minimap-label'); if (label) label.textContent = s.district;

    const tt = $('#title-time'); if (tt) tt.textContent = this.fmtTime(s.time);
    const tw = $('#title-weather'); if (tw) tw.textContent = this.weatherLong(s.weather);

    // drift
    const show = s.drift > .18 || s.driftScore > 60;
    const dr = $('#drift-readout');
    if (dr) {
      dr.classList.toggle('show', show);
      $('#drift-score').textContent = Math.round(s.driftScore || 0);
      $('#drift-mult').textContent = `x${(1 + Math.min(4, (s.driftScore || 0) / 900)).toFixed(1)}`;
      $('#drift-bar-fill').style.width = `${clamp(s.drift * 100, 0, 100)}%`;
      $('#drift-banked').textContent = `$${fmt(s.driftBank || 0)}`;
    }
    const speedfx = d.speedfx;
    if (speedfx) speedfx.style.opacity = String(clamp((s.speed - 130) / 190, 0, .8));

    // pause stats refresh live
    $('#pause-session').textContent = `$${fmt(this.session.cash)}`;
    $('#pause-topspeed').textContent = `${Math.round(this.session.topSpeed)} KM/H`;
    $('#pause-bestdrift').textContent = `$${fmt(this.save.bestDrift)}`;
    $('#pause-cred').textContent = `${s.cred}/${s.credTotal}`;

    if (s.time - (this.lastMinimap || 0) > 0.06) {
      this.lastMinimap = s.time;
      this.drawMinimap(s);
    }
  }

  fmtTime(h) {
    const hh = Math.floor(((h % 24) + 24) % 24);
    const mm = Math.floor((h - Math.floor(h)) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  weatherLabel(w) {
    return w === 'storm' ? 'STORM' : w === 'rain' ? 'RAIN' : 'CLEAR';
  }
  weatherLong(w) {
    return w === 'storm' ? 'THUNDERSTORM' : w === 'rain' ? 'LIGHT RAIN' : 'CLEAR SKIES';
  }

  /* ---------------- minimap ---------------- */
  drawMinimap(s) {
    const cv = $('#minimap');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const cx = W / 2, cy = H / 2;
    ctx.clearRect(0, 0, W, H);
    // circular clip
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(6,10,15,.82)'; ctx.fillRect(0, 0, W, H);

    const scale = W / 360;
    const px = s.x, pz = s.z;
    const toX = (x) => cx + (x - px) * scale;
    const toY = (z) => cy + (z - pz) * scale;

    // blocks fill
    const b = WORLD.block;
    const half = WORLD.half;
    ctx.fillStyle = 'rgba(255,255,255,.045)';
    for (let i = 0; i < WORLD.grid; i++) {
      for (let j = 0; j < WORLD.grid; j++) {
        const bx = -half + WORLD.spacing / 2 + i * WORLD.spacing;
        const bz = -half + WORLD.spacing / 2 + j * WORLD.spacing;
        const x0 = toX(bx - b / 2), y0 = toY(bz - b / 2);
        const w = b * scale, h = b * scale;
        if (x0 > W || y0 > H || x0 + w < 0 || y0 + h < 0) continue;
        ctx.fillRect(x0, y0, w, h);
      }
    }
    // roads
    ctx.strokeStyle = 'rgba(180,200,215,.28)';
    ctx.lineWidth = Math.max(1.5, WORLD.road * scale);
    for (const rx of s.roadCoords) {
      const x = toX(rx);
      if (x < -20 || x > W + 20) continue;
      ctx.beginPath(); ctx.moveTo(x, -10); ctx.lineTo(x, H + 10); ctx.stroke();
    }
    for (const rz of s.roadCoords) {
      const y = toY(rz);
      if (y < -20 || y > H + 20) continue;
      ctx.beginPath(); ctx.moveTo(-10, y); ctx.lineTo(W + 10, y); ctx.stroke();
    }
    // pickups
    if (s.pickups) {
      for (const p of s.pickups) {
        if (p.collected) continue;
        const x = toX(p.x), y = toY(p.z);
        if (x < 0 || x > W || y < 0 || y > H) continue;
        ctx.fillStyle = 'rgba(255,194,75,.95)';
        ctx.shadowColor = '#ffc24b'; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    // traffic
    if (s.traffic) {
      ctx.fillStyle = 'rgba(185,205,220,.55)';
      for (const c of s.traffic) {
        const [tx, tz] = c;
        const x = toX(tx), y = toY(tz);
        if (x < 0 || x > W || y < 0 || y > H) continue;
        ctx.beginPath(); ctx.arc(x, y, 1.7, 0, Math.PI * 2); ctx.fill();
      }
    }
    // player arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(s.heading + Math.PI);
    ctx.fillStyle = '#59f5c6';
    ctx.shadowColor = '#59f5c6'; ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(0, 4); ctx.lineTo(-9, 9); ctx.closePath();
    ctx.fill();
    ctx.restore();
    // scan line
    ctx.strokeStyle = 'rgba(89,245,198,.12)';
    ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 8, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // north marker
    ctx.fillStyle = 'rgba(255,91,33,.9)';
    ctx.font = '700 13px Rajdhani, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 18);
  }

  /* ---------------- garage ---------------- */
  refreshWallet() {
    const c = fmt(this.save.cash);
    $('#hud-cash').textContent = c;
    $('#garage-cash').textContent = c;
  }

  buildGarage() {
    if (this._built) { this.refreshGarage(); return; }
    this._built = true;
    this.buildCarList();
    this.buildPaint();
    this.buildRims();
    this.buildRimStyles();
    this.buildCalipers();
    this.buildSpoilers();
    this.buildTints();
    this.buildNeons();
    this.refreshGarage();
  }

  buildCarList() {
    const list = $('#car-list');
    list.innerHTML = '';
    for (const def of CARS) {
      const card = document.createElement('button');
      card.className = 'car-card';
      card.dataset.id = def.id;
      const p = this.paintData(this.save.paint[def.id] || def.paint);
      card.innerHTML = `
        <div class="car-thumb">${carSvg(def, p.hex)}</div>
        <div class="car-card-info">
          <b>${def.name}</b>
          <span>${def.cls} · ${def.drive}</span>
        </div>
        <div class="car-price" data-role="price"></div>`;
      card.addEventListener('click', () => this.selectCar(def.id));
      list.appendChild(card);
    }
  }

  refreshCarList() {
    const list = $('#car-list');
    if (!list) return;
    let ownedCount = 0;
    for (const def of CARS) {
      const card = list.querySelector(`[data-id="${def.id}"]`);
      if (!card) continue;
      const owned = this.save.owned.includes(def.id);
      if (owned) ownedCount++;
      const current = this.save.current === def.id;
      card.classList.toggle('selected', current);
      const pr = card.querySelector('[data-role="price"]');
      if (current) { pr.textContent = 'DRIVING'; pr.className = 'car-price selected-tag'; }
      else if (owned) { pr.textContent = 'OWNED'; pr.className = 'car-price owned'; }
      else { pr.textContent = '$' + fmt(def.price); pr.className = 'car-price'; }
    }
    $('#car-count').textContent = `${ownedCount} / ${CARS.length}`;
  }

  selectCar(id) {
    const def = CARS.find(c => c.id === id);
    if (!def) return;
    if (this.save.owned.includes(id)) {
      this.save.current = id;
      this.game.setCar(id);
      this.game.audio.confirm();
      this.persist();
      this.refreshGarage();
      this.toast(`<b>${def.name}</b> SELECTED`, 'good');
    } else {
      if (this.save.cash >= def.price) {
        this.save.cash -= def.price;
        this.save.owned.push(id);
        // seed default customisation
        this.save.paint[id] = this.save.paint[id] || def.paint;
        this.save.rim[id] = this.save.rim[id] || 'black';
        this.save.rimStyle[id] = this.save.rimStyle[id] || 'mesh';
        this.save.caliper[id] = this.save.caliper[id] || 'red';
        this.save.spoiler[id] = this.save.spoiler[id] || def.shape.spoiler;
        this.save.tint[id] = this.save.tint[id] || 'dark';
        this.save.neon[id] = this.save.neon[id] || 'off';
        this.save.neonOn[id] = false;
        this.save.current = id;
        this.persist();
        this.refreshWallet();
        this.game.setCar(id);
        this.game.audio.cashRegister();
        this.refreshGarage();
        this.popup(`-$${fmt(def.price)}`, 'small');
        this.toast(`<b>${def.name}</b> PURCHASED`, 'good');
      } else {
        this.game.audio.deny();
        this.toast(`NEED $${fmt(def.price - this.save.cash)} MORE`, 'bad');
      }
    }
  }

  buildPaint() {
    const grid = $('#paint-list');
    grid.innerHTML = '';
    PAINTS.forEach(p => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.id = p.id;
      b.style.background = `radial-gradient(circle at 34% 30%, ${p.hex}, ${p.hex} 40%, rgba(0,0,0,.55))`;
      b.title = p.name;
      b.innerHTML = '<i></i>';
      b.addEventListener('click', () => {
        this.save.paint[this.save.current] = p.id;
        this.persist(); this.refreshPaintStates(); this.game.onCustomChanged(); this.game.audio.click();
      });
      grid.appendChild(b);
    });
  }

  buildRims() {
    const grid = $('#rim-list');
    grid.innerHTML = '';
    RIMS.forEach(r => {
      const b = document.createElement('button');
      b.className = 'mini-sw'; b.dataset.id = r.id; b.title = r.name;
      b.style.background = `radial-gradient(circle at 34% 30%, #fff2, transparent 60%), ${r.hex}`;
      b.innerHTML = '<i></i>';
      b.addEventListener('click', () => {
        this.save.rim[this.save.current] = r.id;
        this.persist(); this.refreshPaintStates(); this.game.onCustomChanged(); this.game.audio.click();
      });
      grid.appendChild(b);
    });
  }

  buildCalipers() {
    const grid = $('#caliper-list');
    grid.innerHTML = '';
    CALIPERS.forEach(r => {
      const b = document.createElement('button');
      b.className = 'mini-sw'; b.dataset.id = r.id; b.title = r.name;
      b.style.background = r.hex;
      b.innerHTML = '<i></i>';
      b.addEventListener('click', () => {
        this.save.caliper[this.save.current] = r.id;
        this.persist(); this.refreshWheelStates(); this.game.onCustomChanged(); this.game.audio.click();
      });
      grid.appendChild(b);
    });
  }

  buildRimStyles() {
    const grid = $('#rim-style-list');
    grid.innerHTML = '';
    RIM_STYLES.forEach(r => {
      const b = document.createElement('button');
      b.className = 'option'; b.dataset.id = r.id;
      b.innerHTML = `<b>${r.name}</b><span>${r.desc}</span>`;
      b.addEventListener('click', () => {
        this.save.rimStyle[this.save.current] = r.id;
        this.persist(); this.refreshWheelStates(); this.game.onCustomChanged(); this.game.audio.click();
      });
      grid.appendChild(b);
    });
  }

  buildSpoilers() {
    const grid = $('#spoiler-list');
    grid.innerHTML = '';
    SPOILERS.forEach(r => {
      const b = document.createElement('button');
      b.className = 'option'; b.dataset.id = r.id;
      b.innerHTML = `<b>${r.name}</b><span>${r.desc}</span>${r.price ? `<em>$${fmt(r.price)}</em>` : '<em>FREE</em>'}`;
      b.addEventListener('click', () => {
        this.save.spoiler[this.save.current] = r.id;
        this.persist(); this.refreshStyleStates(); this.game.onCustomChanged(); this.game.audio.click();
      });
      grid.appendChild(b);
    });
  }

  buildTints() {
    const grid = $('#tint-list');
    grid.innerHTML = '';
    TINTS.forEach(r => {
      const b = document.createElement('button');
      b.dataset.v = r.id; b.textContent = r.name;
      b.addEventListener('click', () => {
        this.save.tint[this.save.current] = r.id;
        this.persist(); this.refreshStyleStates(); this.game.onCustomChanged(); this.game.audio.click();
      });
      grid.appendChild(b);
    });
  }

  buildNeons() {
    const grid = $('#neon-list');
    grid.innerHTML = '';
    NEONS.forEach(r => {
      if (r.id === 'off') return;
      const b = document.createElement('button');
      b.className = 'mini-sw'; b.dataset.id = r.id; b.title = r.name;
      b.style.background = r.hex;
      b.innerHTML = '<i></i>';
      b.addEventListener('click', () => {
        this.save.neon[this.save.current] = r.id;
        this.save.neonOn[this.save.current] = true;
        this.persist(); this.refreshStyleStates(); this.game.onCustomChanged(); this.game.audio.click();
      });
      grid.appendChild(b);
    });
  }

  refreshPaintStates() {
    const id = this.save.current;
    $$('#paint-list .swatch').forEach(b => b.classList.toggle('active', b.dataset.id === this.save.paint[id]));
    $$('#rim-list .mini-sw').forEach(b => b.classList.toggle('active', b.dataset.id === this.save.rim[id]));
  }
  refreshWheelStates() {
    const id = this.save.current;
    $$('#rim-style-list .option').forEach(b => b.classList.toggle('active', b.dataset.id === this.save.rimStyle[id]));
    $$('#caliper-list .mini-sw').forEach(b => b.classList.toggle('active', b.dataset.id === this.save.caliper[id]));
  }
  refreshStyleStates() {
    const id = this.save.current;
    $$('#spoiler-list .option').forEach(b => b.classList.toggle('active', b.dataset.id === this.save.spoiler[id]));
    $$('#tint-list button').forEach(b => b.classList.toggle('active', b.dataset.v === this.save.tint[id]));
    $$('#neon-list .mini-sw').forEach(b => b.classList.toggle('active', b.dataset.id === this.save.neon[id] && this.save.neonOn[id]));
    const toggle = $('#neon-toggle');
    toggle.classList.toggle('on', !!this.save.neonOn[id]);
    $('span', toggle).textContent = this.save.neonOn[id] ? 'UNDERGLOW ON' : 'UNDERGLOW OFF';
  }

  refreshGarage() {
    const def = CARS.find(c => c.id === this.save.current) || CARS[0];
    $('#garage-car-name').textContent = def.name;
    $('#garage-car-class').textContent = `${def.cls} · ${def.drive}`;
    const st = def.stats;
    $('#garage-stats').innerHTML = `
      <div class="stat"><span>POWER</span><i><b style="width:${clamp(st.power / 1200 * 100, 8, 100)}%"></b></i><em>${st.power}</em></div>
      <div class="stat"><span>GRIP</span><i><b style="width:${clamp(st.grip, 8, 100)}%"></b></i><em>${st.grip}</em></div>
      <div class="stat"><span>TOP SPEED</span><i><b style="width:${clamp(st.top / 400 * 100, 8, 100)}%"></b></i><em>${st.top}</em></div>`;
    this.refreshWallet();
    this.refreshCarList();
    this.refreshPaintStates();
    this.refreshWheelStates();
    this.refreshStyleStates();
  }

  garageTitleMode(mode) { this._garageTitleMode = mode; }

  /* ---------------- pause / settings ---------------- */
  openPause() {
    this.game.pause();
    this.dom.pause.classList.remove('hidden');
    this.game.audio.click();
  }
  closePause() {
    this.dom.pause.classList.add('hidden');
    this.game.resume();
    this.game.audio.click();
  }
  openSettings(fromPause) {
    this._settingsFromPause = !!fromPause;
    this.dom.settings.classList.remove('hidden');
    this.setSegment('#set-quality', this.save.settings.quality);
    this.setSegment('#set-weather', this.save.weather);
    this.setSegment('#set-time', this.save.time);
    this.game.audio.click();
  }
  closeSettings() {
    this.dom.settings.classList.add('hidden');
    this.game.audio.click();
  }

  /* ---------------- toast / popup ---------------- */
  toast(html, kind = '') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = html;
    this.dom.toasts.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 420);
    }, 2600);
    // cap
    while (this.dom.toasts.children.length > 3) this.dom.toasts.firstChild.remove();
  }

  popup(text, kind = '') {
    const el = document.createElement('div');
    el.className = `popup ${kind}`;
    el.textContent = text;
    this.dom.popups.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  flash(color = '#dbe7ff', strength = .5) {
    const f = this.dom.flashfx;
    if (!f) return;
    f.style.background = color;
    f.style.opacity = String(strength);
    setTimeout(() => { f.style.opacity = '0'; }, 90);
  }

  shakeScreen() {
    const app = $('#app');
    if (!this.save.settings.shake) return;
    app.animate([
      { transform: 'translate(0,0)' },
      { transform: 'translate(-3px,2px)' },
      { transform: 'translate(3px,-2px)' },
      { transform: 'translate(-2px,-1px)' },
      { transform: 'translate(0,0)' },
    ], { duration: 220, easing: 'ease-out' });
  }

  /* ---------------- mute icons ---------------- */
  setMuteIcon(muted) {
    const btn = $('#btn-title-audio');
    if (!btn) return;
    $('.ic-sound', btn).classList.toggle('hidden', muted);
    $('.ic-mute', btn).classList.toggle('hidden', !muted);
  }
}
