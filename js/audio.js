/* ============================================================
   APEX STREET — procedural audio
   Everything is synthesized in WebAudio: no external assets.
   ============================================================ */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.volume = .7;
    this.ready = false;
    this.rpm = 1000;
    this.load = 0;
    this.speed = 0;
    this.gear = 1;
    this.drift = 0;
    this.rain = 0;
    this.night = 0;
    this._nodes = [];
    this._engineOn = false;
  }

  init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx({ latencyHint: 'interactive' });
    } catch (e) { return; }
    this.buildEngine();
    this.buildWind();
    this.buildRain();
    this.buildTire();
    this.buildAmbient();
    this.ready = true;
  }

  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    this.started = true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, .05);
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master && !this.muted) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, .05);
  }

  /* -------------------------------------------------------------- */
  buildEngine() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(c.destination);

    // engine bus with soft saturation
    this.engineBus = c.createGain();
    this.engineBus.gain.value = 0;
    this.engineBus.connect(this.master);

    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.4) * .82;
    }
    shaper.curve = curve;
    shaper.connect(this.engineBus);

    // main oscillators (sub + harmonic stack)
    this.oscs = [];
    const mk = (type, freq, gain, detune = 0) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      const g = c.createGain();
      g.gain.value = gain;
      o.connect(g); g.connect(shaper);
      o.start();
      this.oscs.push({ o, g, base: freq, type });
      return o;
    };
    mk('sawtooth', 48, .11);
    mk('sawtooth', 96, .075, 6);
    mk('square', 24, .1);
    mk('triangle', 192, .04);

    // combustion noise
    const noise = c.createBufferSource();
    noise.buffer = this.noiseBuffer(2, 'engine');
    noise.loop = true;
    this.engineNoiseGain = c.createGain();
    this.engineNoiseGain.gain.value = .06;
    const nf = c.createBiquadFilter();
    nf.type = 'bandpass'; nf.frequency.value = 240; nf.Q.value = .9;
    noise.connect(nf); nf.connect(this.engineNoiseGain); this.engineNoiseGain.connect(shaper);
    noise.start();
    this.engineFilter = nf;

    // lowpass output stage for warmth
    this.engineLP = c.createBiquadFilter();
    this.engineLP.type = 'lowpass';
    this.engineLP.frequency.value = 2600;
    this.engineLP.Q.value = .4;
    // rewire: engineBus -> lp -> master is already through bus; add lp inline
    this.engineBus.disconnect();
    this.engineBus.connect(this.engineLP);
    this.engineLP.connect(this.master);

    this.engineOn = true;
  }

  noiseBuffer(seconds = 2, kind = 'white') {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    if (kind === 'brown') {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + .02 * white) / 1.02;
        data[i] = last * 3.2;
      }
    } else {
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  buildWind() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(3, 'white');
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = .5;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0;
    src.connect(f); f.connect(this.windGain); this.windGain.connect(this.master);
    src.start();
    this.windFilter = f;
  }

  buildRain() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(4, 'white');
    src.loop = true;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 1400;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 8000;
    this.rainGain = c.createGain();
    this.rainGain.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(this.rainGain); this.rainGain.connect(this.master);
    src.start();
  }

  buildTire() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(3, 'white');
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2300; bp.Q.value = 3.5;
    const bp2 = c.createBiquadFilter();
    bp2.type = 'bandpass'; bp2.frequency.value = 3800; bp2.Q.value = 5;
    this.tireGain = c.createGain();
    this.tireGain.gain.value = 0;
    src.connect(bp); src.connect(bp2); bp.connect(this.tireGain); bp2.connect(this.tireGain);
    this.tireGain.connect(this.master);
    src.start();
    this.tireFilter = bp;
  }

  buildAmbient() {
    const c = this.ctx;
    // city hum
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(4, 'brown');
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 220;
    this.ambientGain = c.createGain();
    this.ambientGain.gain.value = .05;
    src.connect(lp); lp.connect(this.ambientGain); this.ambientGain.connect(this.master);
    src.start();
  }

  /* -------------------------------------------------------------- */
  update(state) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.rpm = state.rpm;
    this.load = state.throttle;
    this.speed = state.speedKmh;
    this.gear = state.gear;
    this.drift = state.drift;
    this.rain = state.rain;
    this.night = state.night;

    // engine pitch: base sweep with rpm
    const r = clamp(this.rpm / 9000, 0, 1.1);
    const base = 34 + r * 120 + this.load * 16;
    const gearMul = 1 - (this.gear - 1) * .028;
    this.oscs.forEach((entry, i) => {
      const mul = i === 0 ? 1 : i === 1 ? 2.02 : i === 2 ? .5 : 4.01;
      const target = base * mul * gearMul;
      entry.o.frequency.setTargetAtTime(target, t, .02);
    });
    this.engineFilter.frequency.setTargetAtTime(180 + r * 900 + this.load * 240, t, .03);
    this.engineLP.frequency.setTargetAtTime(1400 + r * 3600 + this.load * 1200, t, .04);
    const eg = .05 + this.load * .075 + r * .02;
    this.engineBus.gain.setTargetAtTime(eg, t, .04);
    this.engineNoiseGain.gain.setTargetAtTime(.03 + r * .05 + this.load * .04, t, .04);

    // wind by speed
    const sp = clamp(this.speed / 300, 0, 1);
    this.windGain.gain.setTargetAtTime(sp * sp * .26, t, .12);
    this.windFilter.frequency.setTargetAtTime(600 + sp * 1400, t, .1);

    // tires
    this.tireGain.gain.setTargetAtTime(clamp(this.drift * .19 + sp * .012, 0, .22), t, .05);
    this.tireFilter.frequency.setTargetAtTime(1900 + this.drift * 900, t, .06);

    // rain
    this.rainGain.gain.setTargetAtTime(this.rain * .16, t, .2);
    this.ambientGain.gain.setTargetAtTime(.03 + this.night * .04, t, .3);
  }

  /* -------------------------------------------------------------- */
  blip(freq = 440, dur = .12, type = 'square', gain = .12, slide = 0) {
    if (!this.ready || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + .006);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + .02);
  }

  click() { this.blip(760, .05, 'square', .06, -160); }
  confirm() { this.blip(520, .09, 'triangle', .1, 220); this.blip(780, .12, 'triangle', .07, 240); }
  deny() { this.blip(180, .16, 'sawtooth', .09, -60); }
  collect() {
    this.blip(880, .1, 'triangle', .12, 200);
    setTimeout(() => this.blip(1320, .14, 'triangle', .1, 180), 70);
  }
  cashRegister() {
    this.blip(1046, .08, 'square', .07);
    setTimeout(() => this.blip(1318, .1, 'square', .06), 60);
    setTimeout(() => this.blip(1568, .16, 'triangle', .05), 120);
  }

  crash(strength = 1) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const s = clamp(strength / 8, .2, 1.4);
    // metallic crunch
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(.35, 'white');
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 900; bp.Q.value = .7;
    const g = c.createGain();
    g.gain.setValueAtTime(.32 * s, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .3);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + .34);
    // low thump
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(36, t + .22);
    const og = c.createGain();
    og.gain.setValueAtTime(.4 * s, t);
    og.gain.exponentialRampToValueAtTime(.001, t + .28);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + .3);
  }

  backfire() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(.2, 'white');
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620;
    const g = c.createGain();
    g.gain.setValueAtTime(.3, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .18);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + .2);
    const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(40, t + .14);
    const og = c.createGain(); og.gain.setValueAtTime(.16, t);
    og.gain.exponentialRampToValueAtTime(.001, t + .15);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + .16);
  }

  thunder() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(3.5, 'brown');
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(400, t);
    lp.frequency.exponentialRampToValueAtTime(80, t + 3);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.55, t + .12);
    g.gain.setTargetAtTime(.18, t + .3, .5);
    g.gain.setTargetAtTime(0, t + 1.4, .8);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 3.6);
  }

  shift() {
    if (!this.ready) return;
    this.backfire();
  }

  dispose() {
    if (this.ctx) { try { this.ctx.close(); } catch (e) {} }
    this.ctx = null; this.ready = false;
  }
}
