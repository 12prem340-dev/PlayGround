/* ============================================================
   APEX STREET — input
   Keyboard + touch with smoothed analog axes.
   ============================================================ */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Input {
  constructor(opts = {}) {
    this.onAction = opts.onAction || (() => {});
    this.touchEnabled = false;
    this.usingTouch = false;

    this.keys = Object.create(null);
    this.state = {
      steer: 0, throttle: 0, brake: 0, handbrake: false, lookBack: false,
    };
    this.rawSteer = 0;
    this.rawThrottle = 0;
    this.rawBrake = 0;
    this.rawHand = 0;
    this.lookBack = false;
    this.enabled = true;
    this._bindKeyboard();
    this._bindTouch();
  }

  _action(a) { this.onAction(a); }

  _bindKeyboard() {
    const down = (e) => {
      if (e.repeat) return;
      const code = e.code;
      this.keys[code] = true;
      this.usingTouch = false;
      switch (code) {
        case 'KeyW': case 'ArrowUp': e.preventDefault(); break;
        case 'KeyS': case 'ArrowDown': e.preventDefault(); break;
        case 'Space': e.preventDefault(); this._action('handbrake-down'); break;
        case 'KeyC': this._action('camera'); break;
        case 'KeyG': this._action('garage'); break;
        case 'KeyN': this._action('time'); break;
        case 'Escape': this._action('pause'); break;
        case 'KeyR': this._action('reset'); break;
        case 'KeyM': this._action('mute'); break;
        case 'KeyB': this._action('lookback'); break;
        case 'Tab': e.preventDefault(); this._action('lookback'); break;
      }
    };
    const up = (e) => {
      const code = e.code;
      this.keys[code] = false;
      if (code === 'Space') this._action('handbrake-up');
    };
    window.addEventListener('keydown', down, { passive: false });
    window.addEventListener('keyup', up);
    window.addEventListener('blur', () => { this.keys = Object.create(null); });
  }

  _bindTouch() {
    const press = (el, onDown, onUp) => {
      let active = false;
      const down = (e) => {
        if (active) return;
        active = true;
        this.usingTouch = true;
        el.classList.add('pressed');
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        onDown && onDown();
        e.preventDefault();
      };
      const up = (e) => {
        if (!active) return;
        active = false;
        el.classList.remove('pressed');
        onUp && onUp();
        e && e.preventDefault();
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };

    this._steerL = 0; this._steerR = 0;
    document.querySelectorAll('[data-steer]').forEach((el) => {
      const dir = el.dataset.steer === 'left' ? -1 : 1;
      press(el,
        () => { if (dir < 0) this._steerL = 1; else this._steerR = 1; },
        () => { if (dir < 0) this._steerL = 0; else this._steerR = 0; });
    });

    this._gas = 0; this._brake = 0; this._hand = 0;
    document.querySelectorAll('[data-pedal]').forEach((el) => {
      const kind = el.dataset.pedal;
      press(el,
        () => {
          if (kind === 'gas') this._gas = 1;
          else if (kind === 'brake') this._brake = 1;
          else if (kind === 'hand') { this._hand = 1; this._action('handbrake-down'); }
        },
        () => {
          if (kind === 'gas') this._gas = 0;
          else if (kind === 'brake') this._brake = 0;
          else if (kind === 'hand') { this._hand = 0; this._action('handbrake-up'); }
        });
    });
  }

  setTouchVisible(v) {
    this.touchEnabled = v;
  }

  update(dt) {
    if (!this.enabled) {
      this.state.steer = 0; this.state.throttle = 0; this.state.brake = 0; this.state.handbrake = false;
      return this.state;
    }
    const k = this.keys;
    // keyboard axes
    let kbSteer = 0;
    if (k['KeyA'] || k['ArrowLeft']) kbSteer -= 1;
    if (k['KeyD'] || k['ArrowRight']) kbSteer += 1;
    let kbThrottle = (k['KeyW'] || k['ArrowUp']) ? 1 : 0;
    let kbBrake = (k['KeyS'] || k['ArrowDown']) ? 1 : 0;
    const kbHand = !!k['Space'];
    this.lookBack = !!(k['KeyB'] || k['Tab']) || this._lookbackHold;

    // blend touch
    const tSteer = (this._steerR || 0) - (this._steerL || 0);
    const tGas = this._gas || 0;
    const tBrake = this._brake || 0;
    const tHand = (this._hand || 0) > 0;

    const steerTarget = clamp((this.usingTouch ? tSteer : kbSteer) || tSteer || kbSteer, -1, 1);
    const gasTarget = Math.max(kbThrottle, tGas);
    const brakeTarget = Math.max(kbBrake, tBrake);
    const hand = kbHand || tHand;

    this.rawSteer = steerTarget;
    this.rawThrottle = gasTarget;
    this.rawBrake = brakeTarget;
    this.rawHand = hand ? 1 : 0;

    // smooth analog: steering ramps in and recenters quickly
    const steerRate = Math.abs(steerTarget) > .01 ? 6.5 : 9;
    this.state.steer += clamp(steerTarget - this.state.steer, -steerRate * dt, steerRate * dt);
    this.state.throttle += clamp(gasTarget - this.state.throttle, -8 * dt, 8 * dt);
    this.state.brake += clamp(brakeTarget - this.state.brake, -10 * dt, 10 * dt);
    this.state.handbrake = hand;
    this.state.lookBack = this.lookBack;
    return this.state;
  }
}
