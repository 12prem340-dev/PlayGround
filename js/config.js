/* ============================================================
   APEX STREET — config
   ============================================================ */

export const WORLD = {
  grid: 8,              // blocks per side
  spacing: 118,         // distance between road centre lines
  road: 18,             // asphalt width
  sidewalk: 4,          // block edge walkway
  block: 100,           // block footprint between road edges
  get half() { return this.grid * this.spacing / 2; },
  get size() { return this.grid * this.spacing; },
};

export const PAINTS = [
  { id: 'flare',    name: 'SOLAR FLARE',  hex: '#ff5b21', metal: .62, rough: .24 },
  { id: 'void',     name: 'VOID BLACK',   hex: '#0b0e13', metal: .7,  rough: .2  },
  { id: 'pearl',    name: 'GLACIER PEARL',hex: '#e7eaee', metal: .4,  rough: .22 },
  { id: 'cobalt',   name: 'COBALT RUSH',  hex: '#1557ff', metal: .68, rough: .23 },
  { id: 'kobra',    name: 'KOBRA GREEN',  hex: '#14664a', metal: .72, rough: .25 },
  { id: 'magenta',  name: 'NEON MAGENTA', hex: '#d41f74', metal: .58, rough: .24 },
  { id: 'gold',     name: 'SUNSET GOLD',  hex: '#b98633', metal: .85, rough: .2  },
  { id: 'blood',    name: 'BLOOD ORANGE', hex: '#87131b', metal: .66, rough: .24 },
  { id: 'storm',    name: 'STORM GREY',   hex: '#515960', metal: .55, rough: .3  },
  { id: 'violet',   name: 'ULTRA VIOLET', hex: '#5a2b9d', metal: .62, rough: .24 },
  { id: 'mint',     name: 'MINT FROST',   hex: '#7fe3c3', metal: .35, rough: .28 },
  { id: 'sand',     name: 'DUNE SATIN',   hex: '#a8906b', metal: .3,  rough: .42 },
];

export const RIMS = [
  { id: 'black', name: 'SATIN BLACK', hex: '#16181c', metal: .8, rough: .35 },
  { id: 'silver', name: 'MACHINED',   hex: '#b9c0c6', metal: .95, rough: .2 },
  { id: 'bronze', name: 'BRONZE',     hex: '#8a6534', metal: .9, rough: .26 },
  { id: 'gold', name: 'GOLD LEAF',    hex: '#c9a64a', metal: .95, rough: .22 },
  { id: 'white', name: 'WHITE TRACK', hex: '#d8dde0', metal: .5, rough: .35 },
  { id: 'gun', name: 'GUNMETAL',      hex: '#3a4046', metal: .85, rough: .3 },
];

export const CALIPERS = [
  { id: 'red', name: 'RED', hex: '#e01c1c' },
  { id: 'yellow', name: 'YELLOW', hex: '#ffcf3a' },
  { id: 'orange', name: 'ORANGE', hex: '#ff6a22' },
  { id: 'mint', name: 'MINT', hex: '#50f0bf' },
  { id: 'blue', name: 'BLUE', hex: '#2d6bff' },
];

export const NEONS = [
  { id: 'orange', name: 'ORANGE', hex: '#ff5b21' },
  { id: 'mint', name: 'MINT', hex: '#59f5c6' },
  { id: 'blue', name: 'ICE BLUE', hex: '#3b8cff' },
  { id: 'pink', name: 'PINK', hex: '#ff3ea5' },
  { id: 'purple', name: 'PURPLE', hex: '#9b4dff' },
  { id: 'off', name: 'OFF', hex: '#000000' },
];

export const TINTS = [
  { id: 'light', name: 'LIGHT', value: .28 },
  { id: 'dark', name: 'DARK', value: .58 },
  { id: 'limo', name: 'LIMO', value: .78 },
];

export const SPOILERS = [
  { id: 'none', name: 'CLEAN', desc: 'NO WING', price: 0 },
  { id: 'duck', name: 'DUCKTAIL', desc: 'OEM LIP', price: 350 },
  { id: 'gt', name: 'GT WING', desc: 'CARBON AERO', price: 1200 },
];

export const RIM_STYLES = [
  { id: 'mesh', name: 'MESH 10', desc: 'FORGED ALLOY' },
  { id: 'split', name: 'SPLIT 5', desc: 'TWIN SPOKE' },
  { id: 'aero', name: 'AERO DISC', desc: 'TRACK SPEC' },
];

/* ------------------------------------------------------------------
   CARS
   each car has visual shape params + arcade-sim physics params
   ------------------------------------------------------------------ */
export const CARS = [
  {
    id: 'vantage', name: 'VANTAGE GT', brand: 'VANTAGE', cls: 'SPORTS COUPE', drive: 'RWD',
    price: 0, own: true, paint: 'flare',
    stats: { power: 620, top: 318, grip: 80, weight: 1420, accel: 3.5 },
    shape: { len: 4.58, wid: 1.96, height: 1.24, roof: 1.3, wheelbase: 2.74, track: 1.66, wheelR: .37, frontOver: .92, rearOver: .9, wedge: .06, cabinW: .8, spoiler: 'duck' },
    phys: { mass: 1420, power: 470, grip: 1.06, gripRear: 1.0, steer: .58, top: 88, gearTop: 8600, lat: 1.05 },
  },
  {
    id: 'vega', name: 'VEGA RX', brand: 'VEGA', cls: 'STREET TUNER', drive: 'RWD',
    price: 0, own: true, paint: 'mint',
    stats: { power: 540, top: 296, grip: 84, weight: 1280, accel: 3.9 },
    shape: { len: 4.38, wid: 1.9, height: 1.2, roof: 1.28, wheelbase: 2.62, track: 1.6, wheelR: .355, frontOver: .84, rearOver: .92, wedge: .09, cabinW: .82, spoiler: 'gt' },
    phys: { mass: 1280, power: 405, grip: 1.15, gripRear: 1.02, steer: .62, top: 82, gearTop: 9000, lat: 1.12 },
  },
  {
    id: 'kobra', name: 'KOBRA RS', brand: 'KOBRA', cls: 'DRIFT SPECIAL', drive: 'RWD',
    price: 18000, own: false, paint: 'kobra',
    stats: { power: 740, top: 330, grip: 76, weight: 1380, accel: 3.2 },
    shape: { len: 4.7, wid: 2.02, height: 1.22, roof: 1.27, wheelbase: 2.78, track: 1.72, wheelR: .38, frontOver: .96, rearOver: .94, wedge: .07, cabinW: .78, spoiler: 'gt' },
    phys: { mass: 1380, power: 560, grip: 1.02, gripRear: .94, steer: .6, top: 92, gearTop: 8800, lat: 1.0 },
  },
  {
    id: 'onyx', name: 'ONYX GT-R', brand: 'ONYX', cls: 'MUSCLE SPORT', drive: 'RWD',
    price: 27000, own: false, paint: 'void',
    stats: { power: 810, top: 340, grip: 78, weight: 1560, accel: 3.1 },
    shape: { len: 4.82, wid: 2.04, height: 1.27, roof: 1.31, wheelbase: 2.86, track: 1.72, wheelR: .39, frontOver: 1.0, rearOver: .96, wedge: .04, cabinW: .78, spoiler: 'duck' },
    phys: { mass: 1560, power: 615, grip: 1.08, gripRear: 1.0, steer: .54, top: 94, gearTop: 8400, lat: 1.03 },
  },
  {
    id: 'helios', name: 'HELIOS S', brand: 'HELIOS', cls: 'HYPERCAR', drive: 'AWD',
    price: 46000, own: false, paint: 'cobalt',
    stats: { power: 940, top: 368, grip: 92, weight: 1490, accel: 2.5 },
    shape: { len: 4.66, wid: 2.08, height: 1.14, roof: 1.2, wheelbase: 2.8, track: 1.76, wheelR: .38, frontOver: .9, rearOver: .9, wedge: .13, cabinW: .74, spoiler: 'gt' },
    phys: { mass: 1490, power: 720, grip: 1.28, gripRear: 1.18, steer: .56, top: 104, gearTop: 9200, lat: 1.25 },
  },
  {
    id: 'phantom', name: 'PHANTOM X', brand: 'PHANTOM', cls: 'HYPERCAR PROTOTYPE', drive: 'AWD',
    price: 85000, own: false, paint: 'violet',
    stats: { power: 1120, top: 395, grip: 96, weight: 1520, accel: 2.2 },
    shape: { len: 4.74, wid: 2.12, height: 1.1, roof: 1.17, wheelbase: 2.84, track: 1.78, wheelR: .39, frontOver: .92, rearOver: .92, wedge: .15, cabinW: .7, spoiler: 'gt' },
    phys: { mass: 1520, power: 870, grip: 1.32, gripRear: 1.22, steer: .54, top: 112, gearTop: 9600, lat: 1.3 },
  },
];

export const DISTRICTS = [
  { name: 'DOWNTOWN', test: (x, z) => Math.abs(x) < 180 && Math.abs(z) < 180 },
  { name: 'NEON MILE', test: (x) => x >= 180 && x < 360 },
  { name: 'WEST END', test: (x) => x <= -180 },
  { name: 'OLD TOWN', test: (x, z) => z >= 180 && x > -180 && x < 180 },
  { name: 'THE YARD', test: (x, z) => z <= -180, },
  { name: 'CENTRAL PARK', test: () => false },
];

export function districtAt(x, z) {
  for (const d of DISTRICTS) if (d.test(x, z)) return d.name;
  return 'NIGHT CITY';
}

export const DEFAULT_SAVE = {
  cash: 14500,
  owned: ['vantage', 'vega'],
  current: 'vantage',
  paint: { vantage: 'flare', vega: 'mint' },
  rim: { vantage: 'silver', vega: 'gold' },
  rimStyle: { vantage: 'mesh', vega: 'split' },
  caliper: { vantage: 'red', vega: 'yellow' },
  spoiler: { vantage: 'duck', vega: 'gt' },
  tint: { vantage: 'dark', vega: 'limo' },
  neon: { vantage: 'off', vega: 'mint' },
  neonOn: { vantage: false, vega: true },
  creds: [],
  bestDrift: 0,
  settings: { quality: 'auto', volume: 70, shake: true, touch: 'auto', muted: false },
  time: 18.65,
  weather: 'rain',
};
