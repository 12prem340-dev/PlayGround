import * as THREE from 'three';

/* ---------- deterministic random ---------- */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return function () {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function canvasTex(w, h, draw, { repeat = null, aniso = 8, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.needsUpdate = true;
  return t;
}

function noiseFill(ctx, w, h, base, rand, count = 5000, alpha = 0.08) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = rand();
    ctx.fillStyle = `rgba(${v > .5 ? 255 : 0},${v > .5 ? 255 : 0},${v > .5 ? 255 : 0},${alpha * rand()})`;
    const s = 1 + rand() * 3;
    ctx.fillRect(rand() * w, rand() * h, s, s);
  }
}

/* ---------- asphalt ---------- */
export const asphaltTex = canvasTex(512, 512, (ctx, w, h) => {
  const rand = rng(42);
  noiseFill(ctx, w, h, '#191b1e', rand, 16000, .11);
  // patchy areas
  for (let i = 0; i < 9; i++) {
    const x = rand() * w, y = rand() * h, r = 30 + rand() * 110;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(8,9,11,${.1 + rand() * .18})`);
    g.addColorStop(1, 'rgba(8,9,11,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // cracks
  ctx.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    ctx.strokeStyle = `rgba(0,0,0,${.2 + rand() * .2})`;
    ctx.beginPath();
    let x = rand() * w, y = rand() * h;
    ctx.moveTo(x, y);
    for (let j = 0; j < 7; j++) { x += (rand() - .5) * 44; y += 12 + rand() * 26; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // faint tar lines
  ctx.strokeStyle = 'rgba(9,10,12,.5)'; ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); const y = rand() * h; ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * .3, y + 10, w * .6, y - 12, w, y + 4); ctx.stroke();
  }
}, { repeat: [1, 1] });

/* ---------- sidewalk ---------- */
export const sidewalkTex = canvasTex(512, 512, (ctx, w, h) => {
  const rand = rng(9);
  noiseFill(ctx, w, h, '#6c6f70', rand, 9000, .08);
  const cell = 128;
  ctx.strokeStyle = 'rgba(20,22,24,.55)'; ctx.lineWidth = 3;
  for (let x = 0; x <= w; x += cell) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y <= h; y += cell) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${rand() > .5 ? 90 : 40},${rand() > .5 ? 90 : 40},${rand() > .5 ? 92 : 42},.1)`;
    ctx.fillRect(rand() * w, rand() * h, 10 + rand() * 80, 6 + rand() * 40);
  }
}, { repeat: [1, 1] });

/* ---------- building facades ---------- */
function facadeCanvases(seed) {
  const rand = rng(seed);
  const S = 512, cols = 4, rows = 4;
  const albedo = document.createElement('canvas'); albedo.width = albedo.height = S;
  const emissive = document.createElement('canvas'); emissive.width = emissive.height = S;
  const a = albedo.getContext('2d'), e = emissive.getContext('2d');
  // concrete
  const g = a.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#b9bcc0'); g.addColorStop(.6, '#a6aaae'); g.addColorStop(1, '#8f9499');
  a.fillStyle = g; a.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = 70 + rand() * 130;
    a.fillStyle = `rgba(${v},${v},${v},${.06 + rand() * .12})`;
    a.fillRect(rand() * S, rand() * S, 1 + rand() * 3, 1 + rand() * 3);
  }
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  const cw = S / cols, ch = S / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw + cw * .14, y = r * ch + ch * .16;
      const ww = cw * .72, wh = ch * .62;
      // frame
      a.fillStyle = 'rgba(35,39,44,.9)';
      a.fillRect(x - 3, y - 3, ww + 6, wh + 6);
      // glass
      const gl = a.createLinearGradient(x, y, x + ww, y + wh);
      const bright = rand();
      if (bright > .82) { gl.addColorStop(0, '#59687a'); gl.addColorStop(1, '#26313d'); }
      else if (bright > .5) { gl.addColorStop(0, '#394450'); gl.addColorStop(1, '#1d252e'); }
      else { gl.addColorStop(0, '#2a323c'); gl.addColorStop(1, '#141a20'); }
      a.fillStyle = gl; a.fillRect(x, y, ww, wh);
      // reflection streak
      a.fillStyle = 'rgba(180,205,225,.12)';
      a.beginPath(); a.moveTo(x + ww * .1, y + wh); a.lineTo(x + ww * .45, y); a.lineTo(x + ww * .62, y); a.lineTo(x + ww * .27, y + wh); a.closePath(); a.fill();
      // mullion
      a.fillStyle = 'rgba(24,27,31,.9)'; a.fillRect(x + ww / 2 - 2, y, 4, wh);
      if (rand() > .45) a.fillRect(x, y + wh * .45, ww, 3);
      // blinds
      if (rand() > .6) {
        a.fillStyle = 'rgba(210,205,188,.25)';
        for (let b = 0; b < 5; b++) a.fillRect(x + 2, y + 4 + b * 9, ww - 4, 3);
      }
      // lit window on emissive
      if (rand() > .5) {
        const warm = rand();
        const col = warm > .35 ? [255, 196, 120] : [186, 218, 255];
        const inten = .35 + rand() * .65;
        e.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${inten})`;
        e.fillRect(x + 1, y + 1, ww - 2, wh - 2);
        // curtain / dark stripe
        if (rand() > .55) { e.fillStyle = 'rgba(0,0,0,.5)'; e.fillRect(x + 2, y + 3, ww - 4, 8 + rand() * 22); }
      } else {
        e.fillStyle = 'rgba(40,55,80,.12)'; e.fillRect(x, y, ww, wh);
      }
    }
    // slab band
    a.fillStyle = 'rgba(58,62,67,.55)';
    a.fillRect(0, r * ch + ch - 5, S, 5);
    a.fillStyle = 'rgba(245,245,245,.16)';
    a.fillRect(0, r * ch + ch - 7, S, 2);
  }
  return { albedo, emissive };
}

const facadeSets = [facadeCanvases(11), facadeCanvases(29), facadeCanvases(71)];
export function getFacade(ix = 0) {
  const s = facadeSets[ix % facadeSets.length];
  if (!s.tex) {
    s.tex = new THREE.CanvasTexture(s.albedo);
    s.tex.colorSpace = THREE.SRGBColorSpace;
    s.tex.wrapS = s.tex.wrapT = THREE.RepeatWrapping;
    s.tex.anisotropy = 8;
    s.emi = new THREE.CanvasTexture(s.emissive);
    s.emi.colorSpace = THREE.SRGBColorSpace;
    s.emi.wrapS = s.emi.wrapT = THREE.RepeatWrapping;
    s.emi.anisotropy = 8;
  }
  return s;
}

/* ---------- grass ---------- */
export const grassTex = canvasTex(512, 512, (ctx, w, h) => {
  const rand = rng(33);
  noiseFill(ctx, w, h, '#24301f', rand, 12000, .13);
  for (let i = 0; i < 2600; i++) {
    const v = 30 + rand() * 55;
    ctx.strokeStyle = `rgba(${v * .55},${v},${v * .4},${.12 + rand() * .25})`;
    ctx.lineWidth = 1;
    const x = rand() * w, y = rand() * h;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - .5) * 4, y - 3 - rand() * 6); ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const x = rand() * w, y = rand() * h, r = 20 + rand() * 50;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(60,80,42,${.1 + rand() * .14})`); g.addColorStop(1, 'rgba(60,80,42,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}, { repeat: [1, 1] });

/* ---------- dirt ---------- */
export const dirtTex = canvasTex(512, 512, (ctx, w, h) => {
  const rand = rng(8);
  noiseFill(ctx, w, h, '#4a4034', rand, 11000, .12);
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = `rgba(${40 + rand() * 50},${34 + rand() * 40},${25 + rand() * 30},.25)`;
    ctx.beginPath(); ctx.arc(rand() * w, rand() * h, 2 + rand() * 9, 0, 7); ctx.fill();
  }
}, { repeat: [1, 1] });

/* ---------- roof metal ---------- */
export const roofTex = canvasTex(256, 256, (ctx, w, h) => {
  const rand = rng(5);
  noiseFill(ctx, w, h, '#3e4247', rand, 5000, .12);
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2;
  for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let i = 0; i < 30; i++) { ctx.fillStyle = `rgba(20,22,24,${.1 + rand() * .2})`; ctx.fillRect(rand() * w, rand() * h, 10 + rand() * 40, 8 + rand() * 30); }
}, { repeat: [1, 1] });

/* ---------- glow sprite ---------- */
export const glowTex = canvasTex(256, 256, (ctx, w, h) => {
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.16, 'rgba(255,255,255,.9)');
  g.addColorStop(.42, 'rgba(255,255,255,.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
}, { srgb: false });

/* ---------- ground light pool ---------- */
export const poolTex = canvasTex(256, 256, (ctx, w, h) => {
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
  g.addColorStop(0, 'rgba(255,255,255,.95)');
  g.addColorStop(.35, 'rgba(255,255,255,.32)');
  g.addColorStop(.75, 'rgba(255,255,255,.06)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
}, { srgb: false });

/* ---------- headlight projection ---------- */
export const beamTex = canvasTex(256, 512, (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,244,214,.95)');
  g.addColorStop(.25, 'rgba(255,240,205,.35)');
  g.addColorStop(.75, 'rgba(255,235,200,.06)');
  g.addColorStop(1, 'rgba(255,235,200,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(w * .36, 0); ctx.lineTo(w * .64, 0);
  ctx.lineTo(w * .98, h); ctx.lineTo(w * .02, h); ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const x = w * .3 + Math.random() * w * .4;
    const gg = ctx.createLinearGradient(x, 0, x, h);
    gg.addColorStop(0, 'rgba(255,250,230,.12)'); gg.addColorStop(1, 'rgba(255,250,230,0)');
    ctx.fillStyle = gg; ctx.fillRect(x, 0, 3, h);
  }
}, { srgb: false });

/* ---------- race / car skid ---------- */
export const skidTex = canvasTex(64, 64, (ctx) => {
  const g = ctx.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.35, 'rgba(0,0,0,.55)');
  g.addColorStop(.65, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
}, { srgb: false });

/* ---------- neon sign ---------- */
export function signTex(text, color = '#ff5b21', sub = '') {
  return canvasTex(512, 160, (ctx, w, h) => {
    ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = color; ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.font = '700 74px Rajdhani, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = color; ctx.shadowBlur = 26;
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, h / 2 - (sub ? 10 : 0));
    ctx.shadowBlur = 0;
    if (sub) {
      ctx.font = '600 22px Rajdhani, sans-serif';
      ctx.fillStyle = 'rgba(235,245,250,.8)';
      ctx.fillText(sub, w / 2, h / 2 + 40);
    }
  }, { srgb: true });
}

/* ---------- billboard ads ---------- */
export function adTex(kind = 0) {
  return canvasTex(768, 384, (ctx, w, h) => {
    if (kind === 0) {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#ff4d19'); g.addColorStop(.55, '#ff8a2c'); g.addColorStop(1, '#ffcf5c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(0,0,0,.16)';
      for (let i = 0; i < 9; i++) { ctx.save(); ctx.translate(i * 110 - 200, 0); ctx.rotate(-.4); ctx.fillRect(0, 0, 38, h * 2); ctx.restore(); }
      ctx.fillStyle = '#160d06'; ctx.font = '400 156px Bebas, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('APEX', 42, 180);
      ctx.font = '700 42px Rajdhani, sans-serif'; ctx.fillText('ENERGY // FOR THE NIGHT', 46, 240);
      ctx.font = '600 24px Rajdhani, sans-serif'; ctx.fillStyle = 'rgba(20,12,6,.7)'; ctx.fillText('ZERO SUGAR. FULL SEND.', 48, 300);
      // can
      ctx.fillStyle = '#101318'; ctx.fillRect(620, 60, 90, 250);
      ctx.fillStyle = '#ff5b21'; ctx.fillRect(620, 150, 90, 70);
      ctx.fillStyle = '#f4f6f7'; ctx.font = '700 26px Rajdhani'; ctx.textAlign = 'center'; ctx.fillText('A//E', 665, 196);
    } else if (kind === 1) {
      ctx.fillStyle = '#07090f'; ctx.fillRect(0, 0, w, h);
      const g2 = ctx.createRadialGradient(180, 160, 10, 180, 160, 300);
      g2.addColorStop(0, 'rgba(89,245,198,.6)'); g2.addColorStop(1, 'rgba(89,245,198,0)');
      ctx.fillStyle = g2; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d9fff6'; ctx.font = '400 142px Bebas, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('NIGHT', 52, 170);
      ctx.fillStyle = '#59f5c6'; ctx.fillText('FM 101.9', 52, 292);
      ctx.strokeStyle = 'rgba(89,245,198,.6)'; ctx.lineWidth = 3;
      for (let r = 30; r < 260; r += 26) { ctx.beginPath(); ctx.arc(620, 200, r * .7, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '600 22px Rajdhani'; ctx.fillText('THE SOUND OF THE CITY', 56, 340);
    } else {
      ctx.fillStyle = '#12141a'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,91,33,.16)' : 'rgba(255,255,255,.03)';
        ctx.fillRect(0, i * 18, w, 9);
      }
      ctx.fillStyle = '#ff5b21'; ctx.font = '400 190px Bebas, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('KOBRA', w / 2, 210);
      ctx.strokeStyle = '#f4f7f8'; ctx.lineWidth = 4; ctx.beginPath();
      ctx.moveTo(90, 260); ctx.lineTo(w - 90, 260); ctx.stroke();
      ctx.fillStyle = '#f4f7f8'; ctx.font = '700 32px Rajdhani, sans-serif';
      ctx.fillText('STREET LEGAL. NIGHT ILLEGAL.', w / 2, 312);
    }
  });
}

/* ---------- storefront strip ---------- */
export function storefrontTex(seed = 1) {
  const rand = rng(seed);
  return canvasTex(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#14171c'; ctx.fillRect(0, 0, w, h);
    const names = ['RAMEN', 'SUSHI', 'TURBO', 'MOTEL', '24H', 'NOODLE', 'PARTS', 'ARCADE', 'DINER', 'TATTOO'];
    const cols = ['#ff5b21', '#59f5c6', '#ffc24b', '#ff4d7a', '#8fa8ff'];
    let x = 0;
    while (x < w) {
      const sw = 120 + rand() * 90;
      // shop window
      const glow = cols[Math.floor(rand() * cols.length)];
      ctx.fillStyle = 'rgba(6,8,12,.9)'; ctx.fillRect(x + 6, 20, sw - 12, h - 40);
      const gg = ctx.createLinearGradient(x, 20, x, h - 20);
      gg.addColorStop(0, glow + '55'); gg.addColorStop(1, 'rgba(8,10,14,.8)');
      ctx.fillStyle = gg; ctx.fillRect(x + 12, 30, sw - 24, h - 60);
      // sign
      ctx.fillStyle = '#07090d'; ctx.fillRect(x + 10, 8, sw - 20, 34);
      ctx.strokeStyle = glow; ctx.lineWidth = 2; ctx.strokeRect(x + 12, 10, sw - 24, 30);
      ctx.fillStyle = glow; ctx.shadowColor = glow; ctx.shadowBlur = 14;
      ctx.font = '700 22px Rajdhani, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const nm = names[Math.floor(rand() * names.length)];
      ctx.fillText(nm, x + sw / 2, 26);
      ctx.shadowBlur = 0;
      // silhouettes inside
      ctx.fillStyle = 'rgba(0,0,0,.4)';
      for (let i = 0; i < 3; i++) {
        const bx = x + 30 + rand() * (sw - 60);
        ctx.fillRect(bx, h - 100 + rand() * 20, 8, 50);
        ctx.beginPath(); ctx.arc(bx + 4, h - 105 + rand() * 15, 7, 0, Math.PI * 2); ctx.fill();
      }
      // divider
      ctx.fillStyle = '#0a0d12'; ctx.fillRect(x + sw - 4, 0, 8, h);
      x += sw;
    }
  }, { srgb: true });
}

/* ---------- puddle mask ---------- */
export function puddleTex(seed = 4) {
  const rand = rng(seed);
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    const cx = 128, cy = 128;
    ctx.beginPath();
    const pts = 22;
    for (let i = 0; i <= pts; i++) {
      const a = i / pts * Math.PI * 2;
      const r = 65 + Math.sin(a * 3 + seed) * 22 + rand() * 28;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * .62;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.filter = 'blur(6px)'; ctx.fill();
  }, { srgb: false });
}

/* ---------- star sprite ---------- */
export const starTex = canvasTex(64, 64, (ctx) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.25, 'rgba(255,255,255,.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
}, { srgb: false });

/* ---------- distant skyline silhouette ---------- */
export const skylineTex = canvasTex(2048, 512, (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0a0f18';
  const rand = rng(3);
  let x = 0;
  while (x < w) {
    const bw = 20 + rand() * 90;
    const bh = 40 + Math.pow(rand(), 1.5) * 330;
    ctx.fillRect(x, h - bh, bw, bh);
    // antenna
    if (rand() > .7) ctx.fillRect(x + bw / 2 - 1, h - bh - 20 - rand() * 40, 2, 60);
    // few lit windows
    ctx.fillStyle = rand() > .5 ? 'rgba(255,200,120,.28)' : 'rgba(150,200,255,.2)';
    for (let i = 0; i < 8; i++) {
      if (rand() > .5) ctx.fillRect(x + 4 + rand() * (bw - 8), h - bh + 8 + rand() * (bh - 16), 2, 3);
    }
    ctx.fillStyle = '#0a0f18';
    x += bw + 2 + rand() * 10;
  }
}, { srgb: true });

/* ---------- subtle vignette for headlight cone ---------- */
export const coneTex = canvasTex(128, 256, (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,246,220,.8)');
  g.addColorStop(.5, 'rgba(255,246,220,.18)');
  g.addColorStop(1, 'rgba(255,246,220,0)');
  const lg = ctx.createLinearGradient(0, 0, w, 0);
  lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = lg; ctx.fillRect(0, 0, w, h);
}, { srgb: false });
