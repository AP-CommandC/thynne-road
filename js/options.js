// Design options: changes a buyer may wish to explore. None of them is part of the planning permission.
// The approved design is always shown first; an option is fetched only when it is switched on.
import { V } from './surfaces.js?v=20261224a';

export const on = { lanterns: false, rooflights: false, swap6A: false, swap6B: false };
export const LIST = [                                 // key, label, what it does, the view that shows it
  ['lanterns', 'Roof lanterns', 'Over the family rooms of both homes', ['exterior', { out: 'gardens' }]],
  ['rooflights', 'Extra rooflights', 'Seven more on the side and rear roof slopes', ['exterior', { out: 'aerial' }]],
  ['swap6A', '6A en suite and wardrobe swap', 'Second floor, off Bedroom 2', ['floors', { flevel: 'L2', fplot: '6A' }]],
  ['swap6B', '6B en suite and wardrobe swap', 'Second floor, off Bedroom 2', ['floors', { flevel: 'L2', fplot: '6B' }]],
];
export const SHORT = { lanterns: 'Roof lanterns over the family rooms', rooflights: 'Extra rooflights in the loft rooms', swap6A: 'Swap 6A en suite and wardrobe', swap6B: 'Swap 6B en suite and wardrobe' };      // on the view itself
export const AIRBORNE = { lanterns: ['M_Lead', 'M_Rooflight_Frame', 'M_Glass_Clear'], rooflights: ['M_Lead', 'M_Joinery_White', 'M_Glass_Clear'] };      // what still shows in its place when the roof is lifted off
export const onFloor = (level, plot) => (level === 'whole' ? ['lanterns', 'rooflights'] : level === 'L0' ? ['lanterns'] : level === 'L2' ? ['rooflights', ...(plot === 'both' ? ['6A', '6B'] : [plot]).map((p) => 'swap' + p)] : []);
export const any = () => LIST.some(([k]) => on[k]);
export const PARTS = { lanterns: 'models/opt_LANTERN.glb', rooflights: 'models/opt_ROOFLIGHT.glb' };      // pieces added to the homes
export const FLOORS = { '6A': 'opt_6A_L2', '6B': 'opt_6B_L2' };                                           // second floors that take the place of the approved ones
export const swapped = (plot) => on['swap' + plot];

// ---- openings in roofs and ceilings
export async function loadCuts(THREE) {
  const { cuts } = await (await fetch('models/options.json' + V)).json();
  return Object.fromEntries(Object.entries(cuts).map(([k, m]) => [k, { m: m.map((a) => new THREE.Matrix4().fromArray(a)), on: { value: 0 } }]));
}
export function setCuts(cuts) { cuts.lantern.on.value = +on.lanterns; cuts.roof.on.value = cuts.tiles.on.value = cuts.pv.on.value = +on.rooflights; }
export function cutsFor(name, home, part) {
  if (!home || part) return [];
  const c = name === 'M_RoofTile_Single' ? ['tiles'] : name === 'M_RoofTile_ClayBrown' ? ['roof'] : name === 'M_SolarPV' || name === 'M_Rooflight_Frame' ? ['pv'] : ['lantern'];
  if (name === 'M_Ceiling_Paint') c.push('roof');
  return c;
}

// ---- the light in the rooms, floor by floor
export const lightKey = () => LIST.filter(([k]) => on[k]).map(([k]) => k).join('+');
const GROUND = 27, LOFT = 36;                          // slices of the light grid: up to the top of the lanterns; from the second floor up
export function mixLight(box, raw, extra) {
  const [x, y, z] = box.dim, page = x * y, n = page * z, out = raw.slice(), loft = z - LOFT, start = [0, GROUND, GROUND + loft, GROUND + 2 * loft];
  const total = GROUND + 3 * loft, h = (box.max[0] - box.min[0]) / x;
  const is6A = new Uint8Array(page);
  for (let j = 0; j < y; j++) for (let i = 0; i < x; i++) is6A[j * x + i] = box.min[0] + (i + 0.5) * h < -2.05 + (box.min[1] + (j + 0.5) * h - 13.6) * 0.0945 ? 1 : 0;
  const which = (plot) => (swapped(plot) ? (on.rooflights ? 3 : 2) : on.rooflights ? 1 : 0);
  const a = which('6A'), b = which('6B');
  for (let c = 0; c < 6; c++) {
    if (on.lanterns) out.set(extra.subarray(c * total * page, (c * total + GROUND) * page), c * n);
    if (a || b) for (let k = 0; k < loft; k++) for (let p = 0; p < page; p++) {
      const w = is6A[p] ? a : b;
      if (w) out[c * n + (LOFT + k) * page + p] = extra[(c * total + start[w] + k) * page + p];
    }
  }
  return out;
}

// ---- rooms, doorways and pictures while an option is on
const MOVED = {                                        // room: where to stand once the two rooms have changed places
  '6A': { '6A_L2_Bedroom2': [-5.0, 18.9, 7.15], '6A_L2_Ensuite': [-6.45, 18.0, 7.15] },
  '6B': { '6B_L2_EnsuiteB': [1.45, 18.25, 7.15], '6B_L2_Walkinwardrobe': [-1.15, 19.55, 7.1] },
};
const EXTRA = { key: '6A_L2_Walkinwardrobe', plot: '6A', level: 'L2', label: 'Walk-in wardrobe', position: [-4.3, 16.1, 7.15] };      // a room of its own only when swapped
const DOORS_MOVED = {
  '6A': {
    '6A_L2_Bedroom2': { first: 0.75, ways: [['6A_L2_Toplanding', 0.055], ['6A_L2_Ensuite', 0.13], ['6A_L2_Walkinwardrobe', 0.935]] },
    '6A_L2_Ensuite': { first: 0.15, ways: [['6A_L2_Bedroom2', 0.755]] },
    '6A_L2_Walkinwardrobe': { first: 0.36, ways: [['6A_L2_Bedroom2', 0.495]] },
  },
  '6B': {
    '6B_L2_Bedroom2': { first: 0.63, ways: [['6B_L2_Walkinwardrobe', 0.21], ['6B_L2_EnsuiteB', 0.92], ['6B_L2_Toplanding', 0.99]] },
    '6B_L2_EnsuiteB': { first: 0.5, ways: [['6B_L2_Bedroom2', 0.27]] },
    '6B_L2_Walkinwardrobe': { first: 0.12, ways: [['6B_L2_Bedroom2', 0.85]] },
  },
};
export function rooms(list) {
  const out = list.map((r) => { const p = swapped(r.plot) && MOVED[r.plot][r.key]; return p ? { ...r, position: p } : r; });
  if (on.swap6A) out.push(EXTRA);
  return out;
}
// The rooms that change place in a swap.
export const moved = (key, k) => key.slice(0, 2) === k.slice(4) && /_L2_(Ensuite|EnsuiteB|Walkinwardrobe)$/.test(key);
export const doors = (DOORS, key) => (swapped(key.slice(0, 2)) && DOORS_MOVED[key.slice(0, 2)][key]) || DOORS[key] || {};
const SEEN = {                                         // the options that can be seen from each room
  '6A_L0_Familyroom': ['lanterns'], '6A_L0_Dining': ['lanterns'], '6A_L0_Kitchen': ['lanterns'],
  '6B_L0_Familyroom': ['lanterns'], '6B_L0_Dining': ['lanterns'], '6B_L0_Kitchen': ['lanterns'],
  '6A_L2_Bedroom4': ['rooflights'], '6B_L2_Study': ['rooflights'],
  '6A_L2_Bedroom2': ['rooflights', 'swap6A'], '6A_L2_Ensuite': ['rooflights', 'swap6A'], '6A_L2_Walkinwardrobe': ['swap6A'],
  '6B_L2_Bedroom2': ['rooflights', 'swap6B'], '6B_L2_EnsuiteB': ['rooflights', 'swap6B'], '6B_L2_Walkinwardrobe': ['rooflights', 'swap6B'],
};
const SAME = {                                         // cases where a rooflight belongs to the room on the other side of the wall
  '6A_L2_Ensuite': (v) => (v === 'rooflights' ? '' : v), '6B_L2_EnsuiteB': (v) => (v === 'rooflights+swap6B' ? 'swap6B' : v), '6B_L2_Walkinwardrobe': (v) => (v === 'rooflights' ? '' : v),
};
// Which picture a room needs: '' is the approved design.
export function pictureFor(key) {
  const v = (SEEN[key] || []).filter((k) => on[k]).join('+');
  return SAME[key] ? SAME[key](v) : v;
}
// Whether switching option k would change what is seen from this room.
export function changes(key, k) {
  const now = pictureFor(key), was = on[k];
  on[k] = !was; const then = pictureFor(key); on[k] = was;
  return now !== then;
}
