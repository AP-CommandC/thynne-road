// 6A and 6B Thynne Road: surfaces, sky and daylight for the outside of the model.
// The model carries no picture coordinates. Each surface picture is placed from where the surface stands:
// along the wall and up it, along the eaves and up the slope, or across the ground in line with the homes.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// what each named material looks like: s = picture set, c = colour, r = roughness, m = metal
const LOOK = {
  M_Brick_Grey_6A: { s: 'brick_grey' }, M_Brick_Soldier_Grey: { s: 'brick_grey', turn: 1 },
  M_Brick_Buff_6B: { s: 'brick_buff', gain: [1.1, 1.14, 1.18] }, M_Brick_Soldier_Buff: { s: 'brick_buff', turn: 1, gain: [1.1, 1.14, 1.18] },
  M_Brick_Yellow_Stock: { s: 'brick_yellow' }, M_Nbr_Brick_Buff: { s: 'nbr_buff' }, M_Nbr_Brick_Red: { s: 'nbr_red' },
  M_Nbr_RoofTile: { s: 'nbr_roof' }, M_RoofTile_ClayBrown: { c: 0x4a372d, r: 0.85 }, M_RoofTile_Single: { c: 0x745a49, r: 0.8, tile: 1 },
  M_RoofTile_Ridge: { c: 0x6a5142, r: 0.8 }, M_Render_White: { s: 'render' }, M_Nbr_Render: { s: 'nbr_render' },
  M_Asphalt_Road: { s: 'road', wide: 0.16 }, M_Asphalt_Pavement: { s: 'pavement', wide: 0.14 }, M_Paving_Block: { s: 'paving_block', wide: 0.1 },
  M_Paving_Patio: { s: 'patio', wide: 0.08 }, M_Gravel: { s: 'gravel', wide: 0.12 }, M_Grass_Lawn: { s: 'grass', wide: 0.3, lawn: 1, gain: [1.75, 1.6, 1.5] },
  P_Blade: { c: 0x6f8a3c, r: 0.7, blade: 1 }, M_Nbr_Door: { c: 0x4c3325, r: 0.55 },
  M_Fence_Timber: { s: 'fence', wide: 0.12 }, M_Concrete_Post: { s: 'concrete' }, M_Kerb_Concrete: { s: 'concrete', c: 0xd9d6cf },
  M_Stone_Sill: { s: 'concrete' }, M_Soil: { s: 'soil' }, M_Bark: { s: 'bark' },
  M_Fascia_White: { c: 0xf0eee8, r: 0.4 }, M_Joinery_White: { c: 0xf0eee8, r: 0.35 }, M_Wall_Paint: { c: 0xf3efe7, r: 0.9, room: 1 },
  M_Window_Frame: { c: 0x2b2d2f, r: 0.4 }, M_Door_Front_Light: { c: 0xc5cbc7, r: 0.42 }, M_Door_Front_Groove: { c: 0x7f8582, r: 0.5 },
  M_Lead: { c: 0x64686c, r: 0.55, m: 0.25 }, M_Rooflight_Frame: { c: 0x3b3d40, r: 0.4 }, M_SolarPV: { c: 0x10182a, r: 0.12, e: 1.5 },
  M_Gutter_Anthracite: { c: 0x34373a, r: 0.4 }, M_Nbr_Window: { c: 0xf1eee5, r: 0.35 }, M_Nbr_Glass: { c: 0x1d272e, r: 0.05, e: 1.6 },
  M_Brick_Coping_Blue: { c: 0x47444a, r: 0.5 }, M_Paint_Yellow: { c: 0xd9b04a, r: 0.75 }, M_Paint_White: { c: 0xe6e4dc, r: 0.65 },
  M_Metal_Lamp_Grey: { c: 0x8d9394, r: 0.5, m: 0.5 }, M_Metal_Gate_Black: { c: 0x1b1c1d, r: 0.42 }, M_Terracotta: { c: 0xb06f4c, r: 0.8 },
  M_Timber_Pole: { c: 0x5a4636, r: 0.92 }, M_Metal_Brass: { c: 0xb08d4f, r: 0.3, m: 0.9 }, M_Metal_Steel_Brushed: { c: 0xb9bbbd, r: 0.32, m: 0.9 },
  M_Glass_Shade: { c: 0xf1eee6, r: 0.35 },
  M_Glass_Clear: { c: 0x2b3a42, r: 0.02, glass: 0.42 }, M_Canopy_Glass: { c: 0xcfe6e0, r: 0.03, glass: 0.3 },
  P_Core: { c: 0x2f4420, r: 0.95 }, P_Core_Conifer: { c: 0x1f3524, r: 0.95 }, P_Core_Grass: { c: 0x5c7434, r: 0.85 }, P_Petal: { c: 0xf4efe6, r: 0.7 },
  P_Leaf: { leaf: 1, r: 0.72 },
};
// the same for the rooms; tri = woven or curved pieces, placed from three sides
Object.assign(LOOK, Object.fromEntries(Object.entries({
  M_Ceiling_Paint: { c: 0xf6f4ee, r: 0.95 }, R_Joinery_White: { c: 0xf1eee7, r: 0.35 }, M_Floor_Oak: { s: 'floor_oak' }, M_Carpet: { s: 'carpet' },
  M_Floor_Tile: { s: 'tile_floor' }, M_Tile_Wall: { s: 'tile_wall' }, M_Wood_Oak: { s: 'wood_oak', tri: 1 }, M_Wood_Walnut: { s: 'wood_walnut', tri: 1 },
  M_Fabric_Linen: { s: 'fabric_linen', tri: 1 }, M_Fabric_Sofa: { s: 'fabric_sofa', tri: 1 }, M_Rug: { s: 'rug' }, M_Leather_Tan: { s: 'leather', tri: 1 }, M_Worktop_Quartz: { s: 'quartz', tri: 1 },
  M_Fabric_Accent: { c: 0x6f8392, r: 0.95 }, M_Fabric_Bedding: { c: 0xf0ede6, r: 0.95 }, M_Fabric_Curtain: { c: 0xe9e3d6, r: 0.95 },
  M_Kitchen_Cabinet: { c: 0x7f8878, r: 0.45 }, M_Kitchen_Cabinet_Light: { c: 0xe6e2d8, r: 0.45 }, M_Appliance_Steel: { c: 0xa9abad, r: 0.28, m: 0.9 },
  R_Metal_Steel_Brushed: { c: 0xbabcbe, r: 0.32, m: 0.9 }, R_Metal_Brass: { c: 0xb08d4f, r: 0.3, m: 0.9 }, M_Chrome: { c: 0xe6e8ea, r: 0.08, m: 1 }, M_Metal_Black: { c: 0x1c1c1d, r: 0.45 },
  M_Ceramic_White: { c: 0xf5f4f0, r: 0.08 }, M_Screen_Black: { c: 0x060607, r: 0.06 }, M_Mirror: { c: 0xf2f3f4, r: 0.02, m: 1 }, R_Terracotta: { c: 0xb06f4c, r: 0.8 },
  R_Glass_Shade: { c: 0xf1eee6, r: 0.35 }, M_Art_Canvas: { c: 0xc8baa0, r: 0.75 }, M_Book_Mix: { c: 0x8a7a68, r: 0.6 }, M_Plant_Leaf: { c: 0x4d6b3d, r: 0.5 }, M_Light_Emissive: { lamp: 1, c: 0xffe2b8 },
  M_Shower_Glass: { c: 0xe6f0ee, r: 0.02, glass: 0.14 }, P_Asset: { sheet: 1, r: 0.6 }, R_Other: { c: 0xb9b4a8, r: 0.8 },
}).map(([k, v]) => [k, Object.assign(v, { room: 1 })])));

const SUN = {                                          // real sun positions for the site, in the model's own directions
  morning: { bearing: 110, up: 28, colour: 0xfff3e4, power: 3.7, sky: 1.0 },
  afternoon: { bearing: 272, up: 26, colour: 0xffecd4, power: 3.8, sky: 1.0 },
};
export function sunDirection(name) {
  const s = SUN[name], a = THREE.MathUtils.degToRad(43 + s.bearing), e = THREE.MathUtils.degToRad(s.up);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export const sunSettings = (name) => SUN[name];

const base = 'surfaces/';
export const V = '?v=20261224a';          // change with every release, here, in viewer.js and in model.html, so a browser never mixes old and new files
const picture = (url, srgb) => new Promise((ok, no) => new THREE.TextureLoader().load(url + V, (t) => {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; ok(t);
}, undefined, no));

// Everything the outside needs besides the model itself, fetched before the first picture is drawn.
export async function loadSurfaces(renderer, onStep = () => {}) {
  const info = await (await fetch(base + 'surfaces.json' + V)).json();
  const none = () => { const t = new THREE.Data3DTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1); t.format = THREE.RGBAFormat; t.needsUpdate = true; return { value: t }; };
  const kit = { info, maps: {}, sky: null, env: null, leaves: null, air: null, push: { value: 0.05 },
    room: { on: { value: 0 }, a: none(), d: none(), min: { value: new THREE.Vector3() }, size: { value: new THREE.Vector3(1, 1, 1) }, top: { value: 1 } } };
  const jobs = [];
  const add = (p) => jobs.push(p.then(() => onStep()));
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const k of Object.keys(info)) {
    const m = (kit.maps[k] = {});
    const tune = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; };
    add(picture(base + k + '.webp', true).then((t) => { m.col = tune(t); }));
    if (info[k].n) add(picture(base + k + '_n.webp', false).then((t) => { m.nor = tune(t); }));
  }
  add(picture(base + 'leaves.webp', true).then((t) => { t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; kit.leaves = t; }));
  add(picture(base + 'sky.webp', true).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; kit.sky = t; }));
  add(loadAir('models/air').then((a) => { kit.air = a; }));
  await Promise.all(jobs);
  const pm = new THREE.PMREMGenerator(renderer);
  kit.env = pm.fromEquirectangular(kit.sky).texture;
  const room = new RoomEnvironment(); kit.roomEnv = pm.fromScene(room, 0.04).texture; room.dispose();
  pm.dispose();
  return kit;
}
// The rooms: their surface pictures and the light that daylight and lamps leave in the air of each room.
export async function loadRooms(renderer, kit) {
  const info = await (await fetch(base + 'rooms.json' + V)).json(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), jobs = [];
  for (const k of Object.keys(info)) {
    const m = {};
    const tune = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; };
    jobs.push(picture(base + k + '.webp', true).then((t) => { m.col = tune(t); }));
    if (info[k].n) jobs.push(picture(base + k + '_n.webp', false).then((t) => { m.nor = tune(t); }));
    kit.info[k] = info[k]; kit.maps[k] = m;
  }
  jobs.push(picture(base + 'furnishings.webp', true).then((t) => { t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; kit.sheet = t; }));
  jobs.push((async () => {
    const [box, raw] = await Promise.all([fetch('models/rooms_light.json' + V).then((r) => r.json()), unpacked('models/rooms_light.bin')]);
    const r = kit.room; kit.box = box; kit.raw = raw;
    kit.lit = lightGrid(box, raw); [r.a.value, r.d.value] = kit.lit;
    r.min.value.set(...box.min); r.size.value.set(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]); r.top.value = box.top;
  })());
  await Promise.all(jobs);
  kit.room.on.value = 1;
}
function lightGrid(box, raw) {                       // two pictures in depth: how much light, and which way it comes
  const [x, y, z] = box.dim, n = x * y * z;
  return [0, 1].map((i) => {
    const out = new Uint8Array(n * 4).fill(255);
    for (let c = 0; c < 3; c++) for (let p = 0; p < n; p++) out[p * 4 + c] = raw[(i * 3 + c) * n + p];
    const t = new THREE.Data3DTexture(out, x, y, z);
    t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  });
}
// With the furniture switched off the rooms take the light of empty rooms, so no shadows are left on the floor.
export async function bareRooms(kit, bare) {
  kit.bare = bare;
  if (bare && !kit.unlit) kit.unlit = unpacked('models/rooms_light_empty.bin').then((raw) => { kit.rawBare = raw; return lightGrid(kit.box, raw); });
  const pair = bare ? await kit.unlit : kit.lit;
  if (kit.bare !== bare || !pair) return;
  const key = kit.optionKey || '';
  if (!key) { [kit.room.a.value, kit.room.d.value] = pair; return; }
  // Design options change the light of single floors: their slices are laid over the light of the approved design.
  const ask = key + bare; kit.optionAsk = ask;
  const file = 'models/opt_light' + (bare ? '_empty' : '') + '.bin', put = kit.optionLight = kit.optionLight || {};
  put[file] = put[file] || unpacked(file);
  const extra = await put[file];
  if (kit.optionAsk !== ask || kit.bare !== bare) return;
  if (!kit.mixed || kit.mixedKey !== ask) {
    if (kit.mixed) kit.mixed.forEach((t) => t.dispose());
    kit.mixed = lightGrid(kit.box, kit.mixLight(bare ? kit.rawBare : kit.raw, extra)); kit.mixedKey = ask;
  }
  [kit.room.a.value, kit.room.d.value] = kit.mixed;
}
async function unpacked(url) {
  const raw = new Uint8Array(await (await fetch(url + V)).arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
// A coarse grid of how open the air is at each point and from which side, used to shade corners, eaves and planting.
export async function loadAir(url) {
  const [box, raw] = await Promise.all([fetch(url + '.json' + V).then((r) => r.json()), unpacked(url + '.bin')]);
  const [x, y, z] = box.dim, n = x * y * z, out = new Uint8Array(n * 4);
  for (let c = 0; c < 4; c++) for (let i = 0; i < n; i++) out[i * 4 + c] = raw[c * n + i];
  const t = new THREE.Data3DTexture(out, x, y, z);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return { tex: { value: t }, min: { value: new THREE.Vector3(...box.min) }, size: { value: new THREE.Vector3(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) } };
}

const VERT_HEAD = 'varying vec3 vAt;\nvarying float vSeed;\n';
const VERT_POS = `
{ vec4 at = vec4(transformed, 1.0); vSeed = 0.0;
#ifdef USE_INSTANCING
  at = instanceMatrix * at; vSeed = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.98, 78.23, 37.71))) * 43758.5);
#endif
  vAt = (modelMatrix * at).xyz; }`;
const FRAG_HEAD = `
varying vec3 vAt;
varying float vSeed;
uniform highp sampler3D uAir; uniform vec3 uAirMin; uniform vec3 uAirSize;
float n21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(n21(i), n21(i + vec2(1, 0)), f.x), mix(n21(i + vec2(0, 1)), n21(i + vec2(1, 1)), f.x), f.y); }
uniform highp sampler3D uRoomA; uniform highp sampler3D uRoomD; uniform vec3 uRoomMin; uniform vec3 uRoomSize; uniform float uRoomTop; uniform float uRoomOn;
vec3 roomLight(vec3 at, vec3 n) {
  vec3 m = vec3(n.x, -n.z, n.y), q = (vec3(at.x, -at.z, at.y) + m * 0.2 - uRoomMin) / uRoomSize;
  vec3 a = texture(uRoomA, q).rgb; a *= a; vec3 d = texture(uRoomD, q).rgb * 2.0 - 1.0;
  return max(a + dot(d, m), a * 0.18) * uRoomTop;
}
float openAir(vec3 at, vec3 n) {
  vec3 p = vec3(at.x, -at.z, at.y) + vec3(n.x, -n.z, n.y) * 0.32;
  vec3 q = (p - uAirMin) / uAirSize;
  vec3 e = min(q, 1.0 - q); float inside = smoothstep(0.0, 0.06, min(e.x, e.y));
  vec4 a = texture(uAir, clamp(q, 0.001, 0.999));
  float v = a.r + dot(a.gba * 2.0 - 1.0, vec3(n.x, -n.z, n.y));
  return mix(1.0, clamp(v, 0.04, 1.0), inside);
}
`;
const PLACE = `
vec3 sF = inverseTransformDirection(normalize(vNormal), viewMatrix), sG = fwidth(vNormal);
vec3 sN = dot(sG, sG) < 1e-6 ? sF : normalize(cross(dFdx(vAt), dFdy(vAt))); vec3 sT, sB; vec2 sUV;
{ float h = length(sN.xz);
  if (h < 0.3) { sT = vec3(0.9955, 0.0, 0.0949); sB = vec3(0.0949, 0.0, -0.9955); }
  else { sT = vec3(sN.z, 0.0, -sN.x) / h; sB = normalize(cross(sN, sT)); if (sB.y < 0.0) sB = -sB; }
  sUV = vec2(dot(vAt, sT), h < 0.3 ? dot(vAt, sB) : vAt.y / max(0.2, sB.y));
#ifdef TURN
  sUV = vec2(sUV.y, sUV.x); vec3 sw = sT; sT = sB; sB = sw;
#endif
  sUV /= uSize; }`;

// Openings for the design options: a surface that is cut leaves out what lies inside the boxes of its groups while they are on.
const cutHead = (kit, cuts) => cuts.map((g) => `uniform mat4 uCut_${g}[${kit.cuts[g].m.length}]; uniform float uCutOn_${g};\n`).join('');
const cutBody = (kit, cuts) => cuts.map((g) => `if (uCutOn_${g} > 0.5) for (int i = 0; i < ${kit.cuts[g].m.length}; i++) { vec3 q = abs((uCut_${g}[i] * vec4(vAt, 1.0)).xyz); if (max(q.x, max(q.y, q.z)) < 1.0) discard; }\n`).join('');
const cutUniforms = (kit, cuts) => Object.fromEntries(cuts.flatMap((g) => [['uCut_' + g, { value: kit.cuts[g].m }], ['uCutOn_' + g, kit.cuts[g].on]]));
const START = 'void main() {';
const shades = new Map();
export function cutShadow(kit, cuts) {                 // the same openings let the sun through
  const key = cuts.join();
  if (!shades.has(key)) {
    class Shade extends THREE.MeshDepthMaterial {
      constructor() {
        super({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
        this.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, cutUniforms(kit, cuts));
          sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERT_POS);
          sh.fragmentShader = 'varying vec3 vAt;\n' + cutHead(kit, cuts) + sh.fragmentShader.replace(START, START + '\n' + cutBody(kit, cuts));
        };
        this.customProgramCacheKey = () => 'shade-' + key;
      }
    }
    shades.set(key, new Shade());
  }
  return shades.get(key);
}

export function makeMaterial(name, kit, inside, cuts = []) {
  const k = (inside && LOOK[name.replace(/^M_/, 'R_')]) || LOOK[name] || (inside && LOOK.R_Other) || { c: 0xb9b4a8, r: 0.8 };
  const set = k.s && kit.maps[k.s];
  const m = new THREE.MeshStandardMaterial({ color: k.c === undefined ? 0xffffff : k.c, roughness: set ? kit.info[k.s].rough : k.r || 0.8, metalness: k.m || 0, side: THREE.DoubleSide });
  if (k.lamp) { const b = new THREE.MeshBasicMaterial({ color: k.c }); b.color.multiplyScalar(1.6); b.name = name; return b; }
  m.name = name;
  if (k.room) { m.envMap = kit.roomEnv; }
  if (k.sheet) m.map = kit.sheet;
  if (k.gain) m.color.setRGB(...k.gain);
  m.envMapIntensity = k.e || 1;
  if (k.glass) { m.transparent = true; m.opacity = k.glass; m.depthWrite = false; m.envMapIntensity = 2.0; }
  if (k.leaf) { m.map = kit.leaves; m.alphaTest = 0.42; m.alphaToCoverage = true; }
  if (k.blade) m.envMapIntensity = 1.1;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uAir: kit.air.tex, uAirMin: kit.air.min, uAirSize: kit.air.size, uRoomA: kit.room.a, uRoomD: kit.room.d, uRoomMin: kit.room.min, uRoomSize: kit.room.size, uRoomTop: kit.room.top, uRoomOn: kit.room.on, uPush: kit.push });
    Object.assign(sh.uniforms, cutUniforms(kit, cuts));
    let head = FRAG_HEAD + cutHead(kit, cuts);
    if (set) {
      sh.uniforms.uCol = { value: set.col }; sh.uniforms.uNor = { value: set.nor || null };
      sh.uniforms.uSize = { value: new THREE.Vector2(...kit.info[k.s].size) }; sh.uniforms.uBump = { value: kit.info[k.s].n };
      head += (k.turn ? '#define TURN\n' : '') + 'uniform sampler2D uCol; uniform sampler2D uNor; uniform vec2 uSize; uniform float uBump;\n';
    }
    sh.vertexShader = VERT_HEAD + (inside || name === 'M_Wall_Paint' ? 'uniform float uPush;\n' : '') + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERT_POS
      // wall linings reach the outer face: tested as if a little further off, their edges stay hidden behind it
      + (inside || name === 'M_Wall_Paint' ? '\n{ vec4 far = projectionMatrix * (mvPosition + vec4(0.0, 0.0, uPush * (0.12 * mvPosition.z - 1.0), 0.0)); gl_Position.z = far.z / far.w * gl_Position.w; }' : ''));
    let f = head + sh.fragmentShader;
    if (set) {
      if (k.tri) f = f.replace('#include <map_fragment>', `
        { vec3 tn = pow(abs(inverseTransformDirection(normalize(vNormal), viewMatrix)), vec3(4.0)); tn /= tn.x + tn.y + tn.z;
          vec3 pic = texture2D(uCol, vAt.zy / uSize).rgb * tn.x + texture2D(uCol, vAt.xz / uSize).rgb * tn.y + texture2D(uCol, vAt.xy / uSize).rgb * tn.z;
          diffuseColor.rgb *= pic; }`);
      else f = f.replace('#include <map_fragment>', PLACE + `
        vec3 pic = texture2D(uCol, sUV).rgb;
        ${k.lawn ? 'pic = mix(pic, texture2D(uCol, mat2(0.8, 0.6, -0.6, 0.8) * sUV * 0.37).rgb, 0.45);' : ''}
        ${k.wide ? `float w1 = soft(vAt.xz * 0.35 + vAt.y) * 0.6 + soft(vAt.xz * 1.7) * 0.4; pic *= 1.0 + ${k.wide.toFixed(2)} * (w1 * 2.0 - 1.0);` : 'pic *= 0.95 + 0.1 * soft(vec2(vAt.x + vAt.z, vAt.y) * 0.6);'}
        diffuseColor.rgb *= pic;`);
      if (set.nor && !k.tri) f = f.replace('#include <normal_fragment_maps>', `
        { vec3 b = texture2D(uNor, sUV).xyz * 2.0 - 1.0; b.xy *= uBump;
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          normal = normalize((viewMatrix * vec4(normalize(sT * b.x + sB * b.y + wn * max(b.z, 0.2)), 0.0)).xyz); }`);
    }
    if (k.tile) f = f.replace('#include <map_fragment>', 'float vs = vSeed; diffuseColor.rgb *= (0.74 + 0.5 * vs) * vec3(1.0 + 0.10 * sin(vs * 41.0), 1.0, 1.0 - 0.10 * sin(vs * 67.0));');
    if (k.leaf) {
      f = f.replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 tx = vMapUv * vec2(textureSize(map, 0)); vec2 ax = dFdx(tx), ay = dFdy(tx);   // far leaves keep their cover
          diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(dot(ax, ax), dot(ay, ay)))) * 0.28; }
        diffuseColor.rgb *= (0.86 + 0.34 * vSeed) * vec3(1.0 + 0.12 * sin(vSeed * 31.0), 1.0, 0.95);`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { float through = pow(max(0.0, dot(-geometryViewDir, directionalLights[0].direction)), 3.0) * 0.5 + 0.12;
            reflectedLight.directDiffuse += through * diffuseColor.rgb * vec3(1.0, 1.05, 0.55) * directLight.color * 0.32; }
          #endif`);
    }
    if (k.blade) f = f.replace('#include <map_fragment>', 'diffuseColor.rgb *= (0.72 + 0.5 * vSeed) * vec3(1.0 + 0.16 * sin(vSeed * 31.0), 1.0, 0.9);')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    if (k.room) f = f.replace('#include <aomap_fragment>', `
      if (uRoomOn > 0.5) { vec3 lit = roomLight(vAt, inverseTransformDirection(normal, viewMatrix)); float l = dot(lit, vec3(0.3, 0.5, 0.2));
        reflectedLight.indirectDiffuse = diffuseColor.rgb * lit;
        reflectedLight.indirectSpecular *= min(1.2, l); }
      else { reflectedLight.indirectDiffuse *= 0.25; reflectedLight.indirectSpecular *= 0.25; }`);
    else f = f.replace('#include <aomap_fragment>', `
      { float air = openAir(vAt, inverseTransformDirection(normal, viewMatrix));
        reflectedLight.indirectDiffuse *= air * mix(vec3(1.0, 0.96, 0.9), vec3(1.0), air);
        reflectedLight.indirectSpecular *= ${k.glass ? '1.0' : 'mix(air * air, 1.0, 0.12)'}; }`);
    sh.fragmentShader = f.replace(START, START + '\n' + cutBody(kit, cuts));
  };
  m.customProgramCacheKey = () => 'v11-' + (inside ? 'in-' : '') + name + cuts.join('-');
  return m;
}
