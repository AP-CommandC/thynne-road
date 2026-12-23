// 6A and 6B Thynne Road: model viewer.
// Loads the exterior first, then each floor of each home only when it is opened.
// Reads config.json (models, rooms, panoramas, the "baked" flag). three.js comes from a pinned CDN copy.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bareRooms, loadAir, loadRooms, loadSurfaces, makeMaterial, sunDirection, sunSettings } from './surfaces.js?v=20261222d';
import { V } from './surfaces.js?v=20261222d';

const $ = (q) => document.querySelector(q);
const TEST = new URLSearchParams(location.search).has('test');   // tests draw single frames by hand
const canvas = $('#view'), veil = $('#veil'), veilText = $('#veiltext'), hint = $('#hint'), bar = $('#bar');

// Model coordinates are metres with z up and y running from the road to the rear gardens.
// The .glb files are y up, so (x, y, z) in the model is (x, z, -y) here.
const B = (x, y, z) => new THREE.Vector3(x, z, -y);
const FFL = { L0: 0.15, L1: 2.85, L2: 5.55 };
const CEILING = { L0: 2.48, L1: 2.49, L2: 2.40 };
const LEVEL_WORD = { L0: 'Ground floor', L1: 'First floor', L2: 'Second floor' };
const CENTRE = { '6A': [-5.8, 17.4], '6B': [0.4, 18.0], both: [-2.9, 17.6] };
const OUT = [                                        // name, label, camera, looking at, lens, light that suits it
  ['street', 'Street', [6.8, -5.2, 2.2], [-3.6, 13, 3.1], 46],
  ['front', 'Front', [-3.6, -4.6, 1.75], [-3.0, 12, 3.5], 52],
  ['entrance', 'Entrance', [-2.9, 2.6, 1.7], [-2.9, 12, 2.1], 50],
  ['aerial', 'Aerial', [-23, -13, 21], [-3, 17, 2], 45],
  ['rear', 'Rear', [-3, 43, 4.5], [-3, 25, 3], 45],
  ['gardens', 'Gardens', [-0.4, 41.5, 12.5], [-2.4, 22, 2.6], 52],
];

const state = { mode: 'exterior', out: 'street', plot: '6A', level: 'L0', room: null, fplot: 'both', flevel: 'whole', pano: null, light: 'morning', when: 'approved', walls: 'half', stuff: true, names: true };
let cfg = { models: [], rooms: [], panoramas: [], baked: false };
const models = new Map();          // name -> { entry, status, group, promise }
let hash = '';

// ---------------------------------------------------------------- renderer, scene, camera
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  veil.classList.add('done');
  veilText.textContent = 'This browser cannot show the 3D model. The gallery and the 360° room views are on the home page.';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xccd8e2);
const camera = new THREE.PerspectiveCamera(45, 1, 0.08, 600);
const sun = new THREE.DirectionalLight(0xffefd9, 4.3);
const hemi = new THREE.HemisphereLight(0xffffff, 0x8d8a78, 0);     // only used while a floor is open
scene.add(hemi, sun, sun.target);
scene.fog = new THREE.FogExp2(0xccd6de, 0.0028);
// Sun shadows. The model does not move, so the shadow picture is drawn again only when a model is loaded or
// shown, or when the light changes (shadowsDirty), not on every frame.
const SHADOW_ASK = new URLSearchParams(location.search).get('shadows');     // ?shadows=off, or a size such as 2048
const SHADOWS = SHADOW_ASK !== 'off' && SHADOW_ASK !== '0';
const SHADOW_SIZE = Math.min(renderer.capabilities.maxTextureSize, 8192, Math.max(512, parseInt(SHADOW_ASK, 10) || (innerWidth < 800 ? 2048 : 4096)));
renderer.localClippingEnabled = true;          // floor views lift the roof off the two homes only
renderer.shadowMap.enabled = SHADOWS;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
sun.castShadow = SHADOWS;
sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 1.6;
const shadowsDirty = () => { renderer.shadowMap.needsUpdate = true; };
let kit = null;                     // surface pictures, sky and air grid, once fetched
const SKY_SUN = 214;                // where the sun stands in the sky picture, degrees across it
function setLight(name) {
  state.light = name;
  const s = sunSettings(name), d = sunDirection(name), centre = B(-3, 16, 2);
  sun.color.set(s.colour); sun.intensity = s.power;
  sun.target.position.copy(centre); sun.position.copy(centre).addScaledVector(d, 120);
  const c = sun.shadow.camera;
  c.left = -46; c.right = 46; c.top = 34; c.bottom = -34; c.near = 20; c.far = 240;
  c.updateProjectionMatrix(); sun.target.updateMatrixWorld();
  // turn the sky so its bright side stands where the sun is
  const turn = Math.atan2(d.z, d.x) - (SKY_SUN / 360 - 0.5) * Math.PI * 2;
  scene.backgroundRotation.set(0, turn, 0); scene.environmentRotation.set(0, turn, 0);
  shadowsDirty(); paintLight(); invalidate();
}
function paintLight() { document.querySelectorAll('#light11 button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.light === state.light))); }
const world = new THREE.Group();
scene.add(world);
const markers = new THREE.Group();
scene.add(markers);
const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100), clipStuff = clip.clone();      // where the walls are cut; furniture stands taller than half-height walls

const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = false;
orbit.maxPolarAngle = Math.PI * 0.497;
orbit.minDistance = 3;
orbit.maxDistance = 160;
orbit.addEventListener('change', () => invalidate());

// panorama scene: a sphere seen from inside
const panoScene = new THREE.Scene();
const panoCam = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
const panoGeo = new THREE.SphereGeometry(50, 64, 40);
panoGeo.scale(-1, 1, 1);
const panoMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const panoBall = new THREE.Mesh(panoGeo, panoMat);
panoScene.add(panoBall);
const panoLook = { yaw: Math.PI / 2, pitch: 0 };    // start facing the middle of the picture

let frames = 0, pending = false;
// On a busy or slower machine the picture is drawn a little less sharply while it moves, and in full as soon as it is still.
const SHARP = renderer.getPixelRatio();
let moving = SHARP, asked = 0, last = 0, slow = 0, still = 0;
function pace() {
  if (TEST) return;
  const now = performance.now(), wait = now - asked;   // how long the browser took to give us this frame: about 16 ms when all is well
  if (now - last < 1000) {
    slow = wait > 26 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 5 && moving > 1) { moving = Math.max(1, moving * 0.75); slow = 0; }
    if (renderer.getPixelRatio() !== moving) renderer.setPixelRatio(moving);
  } else slow = 0;
  last = now;
  clearTimeout(still);
  if (moving < SHARP) still = setTimeout(() => { if (renderer.getPixelRatio() !== SHARP) { renderer.setPixelRatio(SHARP); last = 0; pending = true; draw(true); } }, 420);
}
function draw(rest) {
  pending = false;
  if (rest !== true) pace();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (w && h && (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio()))) {
    renderer.setSize(w, h, false);
    camera.aspect = panoCam.aspect = w / h;
    camera.updateProjectionMatrix();
    panoCam.updateProjectionMatrix();
  }
  if (state.pano && panoMat.map) {
    panoCam.rotation.set(panoLook.pitch, panoLook.yaw, 0, 'YXZ');
    renderer.render(panoScene, panoCam);
  } else {
    renderer.render(scene, camera);
    if (names.length) placeNames(w, h);
  }
  frames++;
}
function invalidate() {
  if (TEST || pending) return;
  pending = true;
  asked = performance.now();
  requestAnimationFrame(() => draw());
}
addEventListener('resize', invalidate);

// ---------------------------------------------------------------- loading models
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

// Every part gets its finished surface; copies of trees and tiles are drawn together.
const finished = new Map(), loose = [], firm = [];       // loose: furniture, and what hangs on walls and ceilings
function dress(group, inside) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material.name, home = inside || (o.name || o.parent.name || '').startsWith('home'), part = inside ? (/^(furn|decor)\|/.exec(o.name) || /^(furn|decor)\|/.exec(o.parent.name || '') || [])[1] : '', key = (inside ? 'in ' : home ? 'home ' : '') + (part || '') + name;
    if (!finished.has(key)) { const m = makeMaterial(name, kit, inside); if (home) { m.clippingPlanes = [part ? clipStuff : clip]; m.clipShadows = true; } finished.set(key, m); }
    o.material = finished.get(key);
    if (part) loose.push([o, part]); else if (home && !o.isInstancedMesh && !/Light_|RoofTile|Gutter/.test(name)) firm.push(o);
    const clear = o.material.transparent;
    o.castShadow = !clear && !o.material.isMeshBasicMaterial; o.receiveShadow = !clear;
    if (clear) o.renderOrder = 2;
    if (o.isInstancedMesh) o.frustumCulled = false;
  });
  shadowsDirty();
}

function loadModel(name) {
  const rec = models.get(name);
  if (!rec) return Promise.resolve(null);
  if (rec.promise) return rec.promise;
  rec.status = 'loading';
  rec.promise = new Promise((resolve) => {
    loader.load(rec.entry.file + V, async (gltf) => {
      rec.group = gltf.scene;
      rec.group.name = name;
      if (name === firstLoadName()) {
        kit = await kitReady; kit.approvedAir = kit.approvedAir || kit.air.tex.value;                       // nothing is shown until its surfaces are here: no black walls
        scene.background = kit.sky; scene.environment = kit.env; scene.environmentIntensity = 0.95; scene.backgroundIntensity = 1.0;
        dress(rec.group, false);
      } else { await roomsReady(); dress(rec.group, true); }
      rec.group.visible = false;
      world.add(rec.group);
      rec.status = 'ready';
      resolve(rec);
    }, (ev) => {
      if (name === firstLoadName() && ev.total) progress(ev.loaded / ev.total);
    }, () => {
      rec.status = 'error';
      resolve(rec);
    });
  });
  return rec.promise;
}
let roomKit = null;
const roomsReady = () => (roomKit = roomKit || kitReady.then((k) => loadRooms(renderer, k)));
let modelPart = 0, pictures = 0;
function progress(part) { if (part !== undefined) modelPart = part; veilText.textContent = 'Loading the model: ' + Math.min(99, Math.round(60 * modelPart + 40 * Math.min(1, pictures / 38))) + '%'; }
const kitReady = loadSurfaces(renderer, () => { pictures++; progress(); });
const firstLoadName = () => (cfg.models.find((m) => m.first_load) || cfg.models[0] || {}).name;
const levelModel = (plot, level) => cfg.models.find((m) => m.plot === plot && m.level === level);

// Show the right models for the current view, fetching a floor the first time it is opened.
async function sync() {
  const want = new Set();
  const first = firstLoadName();
  if (first) want.add(first);
  if (state.mode === 'interior') {
    const m = levelModel(state.plot, state.level);
    if (m) want.add(m.name);
  } else if (state.mode === 'floors' && state.flevel !== 'whole') {
    for (const p of state.fplot === 'both' ? ['6A', '6B'] : [state.fplot]) {
      const m = levelModel(p, state.flevel);
      if (m) want.add(m.name);
    }
  }
  if ([...want].some((n) => /_L2$/.test(n))) for (const p of ['6A', '6B']) { const m = levelModel(p, 'L2'); if (m) want.add(m.name); }   // the two lofts share one set of ceilings
  const token = (sync.token = (sync.token || 0) + 1);
  const waiting = [...want].filter((n) => models.get(n) && models.get(n).status !== 'ready' && models.get(n).status !== 'error');
  if (waiting.length && models.get(first) && models.get(first).status === 'ready') note('Loading ' + (state.mode === 'floors' ? 'the floor' : 'this floor'));
  await Promise.all([...want].map(loadModel));
  if (token !== sync.token) return;
  showLoaded();
  buildMarkers();
  const failed = [...want].filter((n) => models.get(n) && models.get(n).status === 'error');
  if (!cfg.models.length) done('The 3D model is being prepared. The gallery and planning drawings are on the home page.');
  else if (failed.includes(first)) done('The model could not be loaded. Please check the connection and reload the page.');
  else if (failed.length) note('This floor is not available yet');
  else if (state.mode === 'interior' && !levelModel(state.plot, state.level)) note('This floor is not available yet');
  else clearNote();
  invalidate();
}
function done(text) { veil.hidden = false; veil.className = 'done'; veilText.textContent = text; }
function note(text) { veil.hidden = false; veil.className = 'soft'; veilText.textContent = text; }
function clearNote() { veil.hidden = true; veil.className = ''; }

// Whatever has arrived is shown: from outside the rooms are seen through the windows.
function showLoaded() {
  const today = state.when === 'existing' && state.mode === 'exterior' && existing.group;       // the site as it stands now
  const first = firstLoadName();
  for (const [name, rec] of models) {
    if (!rec.group) continue;
    rec.group.visible = name === first || !today;
    if (name === first) for (const part of rec.group.children) if (/^(home|new)/.test(part.name)) part.visible = !today;
  }
  if (existing.group) existing.group.visible = !!today;
  const cut = state.mode === 'floors' && state.flevel !== 'whole';
  for (const [o, part] of loose) o.visible = state.mode !== 'floors' || (state.stuff && !(cut && part === 'decor' && state.walls === 'half'));
  showCaps(cut ? state.flevel + '_' + state.walls : '');
  buildNames(cut && state.names);
  if (roomKit) roomKit.then(() => bareRooms(kit, state.mode === 'floors' && !state.stuff)).then(invalidate);
  if (kit) kit.air.tex.value = today ? existing.air : kit.approvedAir;
  const within = state.mode === 'interior', glass = finished.get('home M_Glass_Clear');
  if (glass) { glass.opacity = within ? 0.06 : 0.24; glass.envMapIntensity = within ? 0.4 : 1.8; }
  renderer.toneMappingExposure = within ? 1.15 : 1;
  if (kit) kit.push.value = state.mode === 'exterior' ? 0.05 : 0;
  shadowsDirty(); invalidate();
}
// The garage, pool house, summer house and hedges on the plots today. Fetched the first time Existing is chosen.
const existing = { group: null, air: null, promise: null };
function loadExisting() {
  existing.promise = existing.promise || Promise.all([kitReady, loadAir('models/air_existing'), loader.loadAsync('models/existing.glb' + V)]).then(([, air, gltf]) => {
    existing.air = air.tex.value; dress(gltf.scene, false); existing.group = gltf.scene; world.add(gltf.scene);
  }).catch(() => { existing.promise = null; });
  return existing.promise;
}
async function setWhen(when) {
  state.when = when; paint(); address(false);
  if (when === 'existing' && !existing.group) { note('Loading the site as it is today'); await loadExisting(); if (existing.group) clearNote(); else { state.when = 'approved'; paint(); note('The existing site could not be loaded'); } }
  showLoaded();
}

// Once the first view is up, fetch the rooms quietly so they are there behind the glass and open at once.
async function fetchRest() {
  if (navigator.connection && navigator.connection.saveData) return;
  for (const level of ['L0', 'L1', 'L2']) { await Promise.all(['6A', '6B'].map((p) => { const m = levelModel(p, level); return m && loadModel(m.name); })); showLoaded(); }
}

// ---------------------------------------------------------------- rooms and markers
const roomsFor = (plot, level) => cfg.rooms.filter((r) => r.plot === plot && (level === undefined || r.level === level));
const outside = (r) => r.plot === 'SITE';
// Open the 360° view of a room, moving the model view to match first.
function showPano(room, push = true) { go(outside(room) ? 'exterior' : 'interior', outside(room) ? {} : { room }, false); return openPano(room.key, push); }
const hasPano = (room) => { const p = room && panoEntry(room.key); return !!(p && p.available); };
const roomByKey = (key) => cfg.rooms.find((r) => r.key === key);
const STAIRS = { '6A': [-7.65, 15.98], '6B': [2.13, 15.66] }, LEVELS = ['L0', 'L1', 'L2'];
const dots = {};
function dot(sign = '') {
  if (dots[sign]) return dots[sign];
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#173f36'; g.beginPath(); g.arc(32, 32, 26, 0, 7); g.fill();
  g.fillStyle = '#fffdf5';
  if (sign) { g.font = 'bold 38px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sign, 32, 33); }
  else { g.beginPath(); g.arc(32, 32, 11, 0, 7); g.fill(); }
  const t = dots[sign] = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// ---------------------------------------------------------------- Floors: solid wall tops, and room names to click
const caps = { group: new THREE.Group(), data: null };
scene.add(caps.group);
async function showCaps(key) {
  caps.want = key;
  if (key && !caps.data) caps.data = fetch('models/caps.json' + V).then((r) => r.json());
  const data = key && await caps.data;
  if (caps.want !== key) return;
  if (key && !caps.group.children.some((g) => g.name === key)) {
    const ink = caps.ink = caps.ink || new THREE.MeshStandardMaterial({ color: 0x6d736c, roughness: 0.95, metalness: 0, envMapIntensity: 0.6 }), g = new THREE.Group();
    g.name = key;
    for (const part of ['shell', '6A', '6B']) {
      const { v, t } = data[key][part], n = v.length / 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), geo = new THREE.BufferGeometry();
      for (let i = 0; i < n; i++) { pos[i * 3] = v[i * 2] / 1000; pos[i * 3 + 2] = -v[i * 2 + 1] / 1000; nor[i * 3 + 1] = 1; }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(t);
      const m = new THREE.Mesh(geo, ink);
      m.position.y = data[key].z - 0.001; m.receiveShadow = true; m.castShadow = true;
      g.add(m);
    }
    ink.side = THREE.DoubleSide;
    caps.group.add(g);
  }
  for (const g of caps.group.children) g.visible = g.name === key;
  shadowsDirty(); invalidate();
}
const namesBox = $('#names'), SMALL = { '6A_L0': [['Store', -7.34, 14.38], ['WC', -4.36, 15.68]], '6B_L0': [['Pantry', 2, 17.27], ['WC', -1.96, 16.62]], '6B_L1': [['Store', 1.75, 17.29]], '6A_L2': [['Walk-in wardrobe', -4.75, 18.96]] };
let names = [];
function buildNames(on) {
  const key = on ? state.flevel + state.fplot : '';
  namesBox.hidden = !on;
  if (namesBox.dataset.key === key) return;
  namesBox.dataset.key = key; names = [];
  for (const p of on ? (state.fplot === 'both' ? ['6A', '6B'] : [state.fplot]) : []) {
    for (const r of roomsFor(p, state.flevel)) {
      const b = document.createElement('button');
      b.textContent = r.label; b.title = 'Go into ' + p + ' ' + r.label.toLowerCase(); b.setAttribute('aria-label', b.title);
      b.onclick = () => go('interior', { room: r });
      names.push({ el: b, at: B(r.position[0], r.position[1], FFL[state.flevel] + 0.9), big: 1 });
    }
    for (const [label, x, y] of SMALL[p + '_' + state.flevel] || []) {
      const b = document.createElement('span');
      b.textContent = label;
      names.push({ el: b, at: B(x, y, FFL[state.flevel] + 0.9), big: 0 });
    }
  }
  namesBox.replaceChildren(...names.map((n) => n.el));
  for (const n of names) { n.w = n.el.offsetWidth; n.h = n.el.offsetHeight; }
}
const spot = new THREE.Vector3();
function placeNames(w, h) {
  const used = [];
  for (const n of names) {
    spot.copy(n.at).project(camera);
    const x = (spot.x + 1) * w / 2, y = (1 - spot.y) * h / 2;
    const ok = spot.z < 1 && x > n.w / 2 && x < w - n.w / 2 && y > n.h / 2 && y < h - n.h / 2 && !used.some((u) => Math.abs(u[0] - x) < (u[2] + n.w) / 2 + 2 && Math.abs(u[1] - y) < (u[3] + n.h) / 2 + 1);
    n.el.style.visibility = ok ? 'visible' : 'hidden';
    if (ok) { used.push([x, y, n.w, n.h]); n.el.style.transform = `translate(${(x - n.w / 2).toFixed(1)}px,${(y - n.h / 2).toFixed(1)}px)`; }
  }
}

function buildMarkers() {
  markers.clear();
  if (state.mode !== 'interior') return;
  for (const r of roomsFor(state.plot, state.level)) {
    if (!r.position || (state.room && r.key === state.room.key)) continue;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), depthTest: false, transparent: true, opacity: 0.9, toneMapped: false }));
    s.position.copy(B(r.position[0], r.position[1], r.position[2] - 0.55));
    s.scale.setScalar(0.28);
    s.renderOrder = 5;
    s.userData.room = r;
    markers.add(s);
  }
  const at = STAIRS[state.plot], i = LEVELS.indexOf(state.level);
  for (const [step, sign, z] of [[1, '\u2191', 1.75], [-1, '\u2193', 0.75]]) {
    const next = LEVELS[i + step], room = next && roomsFor(state.plot, next).find((r) => /landing|hall/i.test(r.label));
    if (!room) continue;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(sign), depthTest: false, transparent: true, opacity: 0.95, toneMapped: false }));
    s.position.copy(B(at[0], at[1], FFL[state.level] + z)); s.scale.setScalar(0.36); s.renderOrder = 5; s.userData.room = room;
    markers.add(s);
  }
}

// ---------------------------------------------------------------- cameras
const TESTCAM = (p, t, f) => { setOrbit(B(...p), B(...t), f); };
const look = { yaw: 0, pitch: 0 };
function applyLook() { camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ'); }
function faceTowards(target) {
  const d = target.clone().sub(camera.position);
  look.yaw = Math.atan2(-d.x, -d.z);
  look.pitch = -0.07;
  applyLook();
}
function setOrbit(pos, target, fov = 45, back = 1.7) {
  camera.fov = fov; camera.near = 0.3; camera.updateProjectionMatrix();
  orbit.enabled = true;
  // on a tall phone screen stand further back so both homes still fit across the view
  const aspect = (canvas.clientWidth || 16) / (canvas.clientHeight || 9);
  if (aspect < 1.25) {                                // a tall screen: a wider lens; only the high views step back, because a step back at eye level ends in a hedge
    const near = pos.y < 6;
    camera.fov = Math.min(near ? 74 : 62, fov * 1.25 / aspect); camera.updateProjectionMatrix();
    pos = target.clone().add(pos.clone().sub(target).multiplyScalar(Math.min(near ? 1 : back, 1.25 / aspect)));
  }
  camera.position.copy(pos);
  orbit.target.copy(target);
  orbit.update();
}
function enterRoom(room) {
  orbit.enabled = false;
  camera.fov = canvas.clientWidth < canvas.clientHeight ? 84 : 66; camera.near = 0.06; camera.updateProjectionMatrix();
  const c = CENTRE[state.plot];
  const z = FFL[state.level] + 1.55;
  const s = room && room.view, p = s || (room && room.position) || [c[0], c[1]];       // view: where to stand, and which way to face
  camera.position.copy(B(p[0], p[1], z));
  const a = s ? THREE.MathUtils.degToRad(s[2]) : 0;
  const target = s ? B(p[0] + Math.cos(a), p[1] + Math.sin(a), z) : B(c[0], c[1], z);
  if (!s && target.distanceTo(camera.position) < 1.2) target.copy(B(p[0], p[1] + 5, z));
  faceTowards(target);
}

// ---------------------------------------------------------------- the menu
function press(sel, test) { document.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', String(!!test(b)))); }
function paint() {
  bar.dataset.mode = state.mode;
  document.querySelectorAll('#bar .modes button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.m === state.mode)));
  press('#out11 button', (b) => b.dataset.v === state.out);
  press('#when11 button', (b) => b.dataset.w === state.when);
  press('#home11 button', (b) => b.dataset.p === state.plot);
  press('#level11 button', (b) => b.dataset.l === state.level);
  press('#plots11 button', (b) => b.dataset.p === state.fplot);
  press('#floor11 button', (b) => b.dataset.l === state.flevel);
  press('#walls11 button', (b) => b.dataset.h === state.walls);
  press('#stuff11', () => state.stuff); press('#names11', () => state.names);
  for (const id of ['#walls11', '#names11']) $(id).hidden = state.flevel === 'whole';
  $('#stuff11').hidden = state.flevel === 'whole';
  const box = $('#rooms11'), key = state.plot + '.' + state.level;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren(...roomsFor(state.plot, state.level).map((r) => {
      const b = document.createElement('button');
      b.textContent = r.label; b.dataset.k = r.key;
      b.onclick = () => go('interior', { room: r });
      return b;
    }));
  }
  press('#rooms11 button', (b) => state.room && b.dataset.k === state.room.key);
  const on = $('#rooms11 [aria-pressed=true]');
  if (on && on.scrollIntoView && !TEST) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  $('#pad').hidden = state.mode !== 'interior' || !!state.pano;
  $('#pano11').hidden = !hasPano(state.room);
  hint.textContent = state.pano ? '' : state.mode === 'interior' ? 'Drag to look around. Arrow keys or the buttons move you. Dots are other rooms.'
    : state.mode === 'floors' && state.flevel !== 'whole' && state.names ? 'Drag to turn. Scroll or pinch to zoom. Click a room name to go in.' : 'Drag to turn the model. Scroll or pinch to zoom.';
}
function address(push) {
  let h = state.mode;
  if (state.pano) h = 'pano-' + state.pano;
  else if (state.mode === 'exterior') h = state.out === 'street' ? 'exterior' : 'exterior-' + state.out;
  else if (state.mode === 'interior') h = 'interior-' + state.plot + '-' + state.level + (state.room ? '-' + state.room.key.split('_').slice(2).join('_') : '');
  else h = 'floors' + (state.flevel !== 'whole' ? '-' + state.flevel : '') + (state.fplot !== 'both' ? '-' + state.fplot : '');
  if (h === hash) return;
  hash = h;
  try { history[push ? 'pushState' : 'replaceState'](null, '', '#' + h); } catch (e) { /* file: pages */ }
}

function cutWalls() {
  const whole = state.flevel === 'whole';
  clip.constant = whole ? 100 : FFL[state.flevel] + (state.walls === 'half' ? 1.2 : 2.3);
  clipStuff.constant = whole ? 100 : FFL[state.flevel] + 2.62;      // clear of the tops of wardrobes, below the next floor
}
function floorOption(change) { Object.assign(state, change); cutWalls(); paint(); showLoaded(); }

// Change the view. `change` holds only what differs.
function go(mode, change = {}, push = true) {
  if (state.pano && !change.pano) closePano(false);
  state.mode = mode;
  clip.constant = clipStuff.constant = 100;
  if (mode === 'exterior') {
    if (change.out) state.out = change.out;
    const v = OUT.find((o) => o[0] === state.out) || OUT[0];
    setOrbit(B(...v[2]), B(...v[3]), v[4]);
  } else if (mode === 'interior') {
    if (change.plot) state.plot = change.plot;
    if (change.level) state.level = change.level;
    let room = change.room || null;
    if (room) { state.plot = room.plot; state.level = room.level; }
    if (!room) {
      const list = roomsFor(state.plot, state.level);
      room = list.find((r) => /hall|landing/i.test(r.label)) || list[0] || null;
    }
    state.room = room;
    enterRoom(room);
  } else {
    if (change.fplot) state.fplot = change.fplot;
    if (change.flevel) state.flevel = change.flevel;
    const c = CENTRE[state.fplot];
    const whole = state.flevel === 'whole';
    const base = whole ? 3 : FFL[state.flevel];
    cutWalls();
    const span = state.fplot === 'both' ? 1.35 : 1;
    setOrbit(whole ? B(c[0] - 6 * span, c[1] - 17 * span, base + 15 * span) : B(c[0] - 4.2 * span, c[1] - 12 * span, base + 15 * span), B(c[0], c[1], base), 40, whole ? 1.7 : 1.12);
  }
  paint();
  address(push);
  invalidate();
  return sync();
}

function route(h, push = false) {
  h = (h || '').replace(/^#/, '');
  let m;
  if ((m = /^pano-(.+)$/.exec(h))) {
    const r = roomByKey(m[1]);
    if (r) return showPano(r, push);
  }
  if ((m = /^interior(?:-(6A|6B))?(?:-(L[0-2]))?(?:-(.+))?$/i.exec(h))) {
    const plot = (m[1] || state.plot).toUpperCase(), level = (m[2] || 'L0').toUpperCase();
    const room = m[3] ? roomByKey(plot + '_' + level + '_' + m[3]) : null;
    return go('interior', room ? { room } : { plot, level }, push);
  }
  if ((m = /^floors(?:-(L[0-2]|whole))?(?:-(6A|6B|both))?$/i.exec(h))) {
    return go('floors', { flevel: m[1] ? (m[1].toLowerCase() === 'whole' ? 'whole' : m[1].toUpperCase()) : 'L0', fplot: m[2] ? (m[2].toLowerCase() === 'both' ? 'both' : m[2].toUpperCase()) : 'both' }, push);
  }
  if ((m = /^exterior(?:-(.+))?$/.exec(h)) && (!m[1] || OUT.some((o) => o[0] === m[1]))) return go('exterior', { out: m[1] || 'street' }, push);
  return go('exterior', { out: 'street' }, push);
}

// ---------------------------------------------------------------- panoramas
const panoLoader = new THREE.TextureLoader();
const panoEntry = (key) => cfg.panoramas.find((p) => p.name === key);
function fillPanoList() {
  const sel = $('#panolist');
  sel.replaceChildren();
  for (const plot of ['6A', '6B']) for (const level of ['L0', 'L1', 'L2']) {
    const rooms = roomsFor(plot, level).filter(hasPano);
    if (!rooms.length) continue;
    const g = document.createElement('optgroup');
    g.label = plot + ' · ' + LEVEL_WORD[level];
    for (const r of rooms) {
      g.append(new Option(r.label, r.key));
    }
    sel.append(g);
  }
  const out = roomsFor('SITE').filter(hasPano);
  if (out.length) {
    const g = document.createElement('optgroup');
    g.label = 'Outside';
    for (const r of out) g.append(new Option(r.label, r.key));
    sel.append(g);
  }
  const box = $('#out360');
  box.replaceChildren(new Option('360° views outside', ''), ...out.map((r) => new Option(r.label, r.key)));
  box.hidden = !out.length;
}
function showWaiting(room) {
  if (panoMat.map) { panoMat.map.dispose(); panoMat.map = null; panoMat.needsUpdate = true; }
  $('#panowaittext').textContent = 'The 360° view of ' + (outside(room) ? room.label : 'the ' + room.plot + ' ' + room.label.toLowerCase()) + ' has not been added yet.';
  $('#panowait').hidden = false;
  $('#panohint').hidden = true;
  $('#pano').dataset.state = 'waiting';
  invalidate();
}
function openPano(key, push = true) {
  const room = roomByKey(key);
  if (!room) return Promise.resolve();
  state.pano = key;
  $('#pano').hidden = false;
  $('#pano').dataset.room = key;
  $('#pano').dataset.state = 'loading';
  $('#panotitle').textContent = (outside(room) ? 'Outside' : room.plot) + ' · ' + room.label;
  $('#panolist').value = key;
  $('#pano11').setAttribute('aria-expanded', 'true');
  paint();
  address(push);
  const p = panoEntry(key);
  if (!p || !p.available) { showWaiting(room); return Promise.resolve(); }
  $('#panowait').hidden = true;
  $('#panohint').hidden = false;
  const small = Math.min(innerWidth, innerHeight) < 700 || renderer.capabilities.maxTextureSize < 4096;
  return new Promise((resolve) => {
    panoLoader.load((small ? p.small : p.file) + V, (tex) => {
      if (state.pano !== key) { tex.dispose(); return resolve(); }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      if (panoMat.map) panoMat.map.dispose();
      panoMat.map = tex;
      panoMat.needsUpdate = true;
      panoLook.yaw = Math.PI / 2; panoLook.pitch = 0; panoCam.fov = 75; panoCam.updateProjectionMatrix();
      $('#pano').dataset.state = 'shown';
      invalidate();
      resolve();
    }, undefined, () => { if (state.pano === key) showWaiting(room); resolve(); });
  });
}
function closePano(push = true) {
  state.pano = null;
  $('#pano').hidden = true;
  $('#pano').dataset.state = 'closed';
  $('#pano11').setAttribute('aria-expanded', 'false');
  if (panoMat.map) { panoMat.map.dispose(); panoMat.map = null; panoMat.needsUpdate = true; }
  paint();
  address(push);
  invalidate();
}
function stepPano(d) {
  const all = cfg.rooms.filter((r) => hasPano(r) || r.key === state.pano);
  const i = all.findIndex((r) => r.key === state.pano);
  const r = all[(i + d + all.length) % all.length];
  if (r) showPano(r);
}

// ---------------------------------------------------------------- pointer and keys
let dragging = null;
const ray = new THREE.Raycaster();
canvas.addEventListener('pointerdown', (e) => {
  dragging = { x: e.clientX, y: e.clientY, moved: 0 };
  if (state.pano || state.mode === 'interior') canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
  dragging.x = e.clientX; dragging.y = e.clientY; dragging.moved += Math.abs(dx) + Math.abs(dy);
  if (state.pano) {
    const k = 0.0032 * panoCam.fov / 75;
    panoLook.yaw += dx * k; panoLook.pitch = Math.max(-1.45, Math.min(1.45, panoLook.pitch + dy * k));
    invalidate();
  } else if (state.mode === 'interior') {
    look.yaw += dx * 0.0042; look.pitch = Math.max(-1.3, Math.min(1.3, look.pitch + dy * 0.0042));
    applyLook(); invalidate();
  }
});
const endDrag = (e) => {
  const d = dragging; dragging = null;
  if (!d || d.moved > 6 || state.pano || state.mode !== 'interior') return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObjects(markers.children)[0];
  if (hit) go('interior', { room: hit.object.userData.room });
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => { dragging = null; });
canvas.addEventListener('wheel', (e) => {
  if (state.pano) { e.preventDefault(); panoCam.fov = Math.max(35, Math.min(95, panoCam.fov + e.deltaY * 0.04)); panoCam.updateProjectionMatrix(); invalidate(); }
  else if (state.mode === 'interior') { e.preventDefault(); move(e.deltaY < 0 ? 0.35 : -0.35, 0); }
}, { passive: false });
// Walking: walls, windows and closed doors stop you; stairs carry you up and down.
const feel = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), EYE = 1.55;
function firstHit(from, dir, far) { feel.set(from, dir); feel.near = 0; feel.far = far; return feel.intersectObjects(firm, false)[0]; }
function blocked(from, dir, step) {
  for (const drop of [0.1, 0.65]) { const h = firstHit(new THREE.Vector3(from.x, from.y - drop, from.z), dir, step + 0.24); if (h) return h; }
  return null;
}
function walk(dir, step) {
  const from = camera.position, way = dir.clone();
  let hit = blocked(from, way, step);
  if (hit) {                                         // slide along the wall instead of stopping dead
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).setY(0).normalize();
    way.addScaledVector(n, -way.dot(n)); step *= way.length();
    if (step < 0.05) return; way.normalize();
    if (blocked(from, way, step)) return;
  }
  const to = from.clone().addScaledVector(way, step), ground = firstHit(new THREE.Vector3(to.x, to.y - 0.7, to.z), DOWN, 1.6);
  if (!ground) return;                               // nothing underfoot: stay put
  to.y = ground.point.y + EYE;
  camera.position.copy(to);
  const floor = LEVELS.filter((l) => FFL[l] < ground.point.y + 0.6).pop() || 'L0';
  if (floor !== state.level) {
    state.level = floor;
    state.room = roomsFor(state.plot, floor).find((r) => /hall|landing/i.test(r.label)) || null;
    paint(); address(false); sync();
  }
}
function move(forward, turn) {
  if (state.mode !== 'interior' || state.pano) return;
  look.yaw += turn;
  const dir = new THREE.Vector3(-Math.sin(look.yaw), 0, -Math.cos(look.yaw));
  for (let left = Math.abs(forward); left > 0.01; left -= 0.2) walk(dir.clone().multiplyScalar(Math.sign(forward)), Math.min(0.2, left));
  applyLook(); invalidate();
}
function key(k) {
  if (k === 'ArrowUp' || k === 'w') move(0.4, 0);
  else if (k === 'ArrowDown' || k === 's') move(-0.4, 0);
  else if (k === 'ArrowLeft' || k === 'a') move(0, 0.2);
  else if (k === 'ArrowRight' || k === 'd') move(0, -0.2);
  else return false;
  return true;
}
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('select,input,textarea')) return;
  if (e.key === 'Escape' && state.pano) { closePano(); return; }
  if (state.pano) {
    if (e.key === 'ArrowLeft') { panoLook.yaw += 0.15; invalidate(); e.preventDefault(); }
    if (e.key === 'ArrowRight') { panoLook.yaw -= 0.15; invalidate(); e.preventDefault(); }
    return;
  }
  if (state.mode === 'interior' && key(e.key)) e.preventDefault();
});
document.querySelectorAll('#pad button').forEach((b) => { b.onclick = () => key(b.dataset.k); });

// ---------------------------------------------------------------- wiring
OUT.forEach(([id, label]) => { const b = document.createElement('button'); b.textContent = label; b.dataset.v = id; b.onclick = () => go('exterior', { out: id }); $('#out11').append(b); });
document.querySelectorAll('#bar .modes button').forEach((b) => { b.onclick = () => go(b.dataset.m, b.dataset.m === 'floors' && state.flevel === 'whole' ? { flevel: 'L0' } : {}); });
document.querySelectorAll('#home11 button').forEach((b) => { b.onclick = () => go('interior', { plot: b.dataset.p }); });
document.querySelectorAll('#level11 button').forEach((b) => { b.onclick = () => go('interior', { level: b.dataset.l }); });
document.querySelectorAll('#plots11 button').forEach((b) => { b.onclick = () => go('floors', { fplot: b.dataset.p }); });
document.querySelectorAll('#floor11 button').forEach((b) => { b.onclick = () => go('floors', { flevel: b.dataset.l }); });
document.querySelectorAll('#walls11 button').forEach((b) => { b.onclick = () => floorOption({ walls: b.dataset.h }); });
$('#stuff11').onclick = () => floorOption({ stuff: !state.stuff });
$('#names11').onclick = () => floorOption({ names: !state.names });
$('#pano11').onclick = () => { if (state.room) openPano(state.room.key); };
$('#panoclose').onclick = () => closePano();
$('#panoback').onclick = () => closePano();
$('#panoprev').onclick = () => stepPano(-1);
$('#panonext').onclick = () => stepPano(1);
$('#panolist').onchange = (e) => { const r = roomByKey(e.target.value); if (r) showPano(r); };
$('#out360').onchange = (e) => { const r = roomByKey(e.target.value); e.target.value = ''; if (r) showPano(r); };
$('#more10').onclick = () => { const p = $('#morepop'); p.hidden = !p.hidden; $('#more10').setAttribute('aria-expanded', String(!p.hidden)); };
addEventListener('click', (e) => { if (!e.target.closest('#more10')) $('#morepop').hidden = true; });
addEventListener('hashchange', () => { const h = location.hash.replace(/^#/, ''); if (h !== hash) { hash = h; route(h); } });

document.querySelectorAll('#when11 button').forEach((b) => { b.onclick = () => setWhen(b.dataset.w); });
document.querySelectorAll('#light11 button').forEach((b) => { b.onclick = () => setLight(b.dataset.light); });
setLight('morning');
let rest = null;
const ready = (async () => {
  try {
    const r = await fetch('config.json', { cache: 'no-cache' });
    if (r.ok) cfg = Object.assign(cfg, await r.json());
  } catch (e) { /* no config yet: the page still opens */ }
  cfg.models = cfg.models || []; cfg.rooms = (cfg.rooms || []).filter((r) => r.plot && r.level); cfg.panoramas = cfg.panoramas || [];
  for (const m of cfg.models) models.set(m.name, { entry: Object.assign({ baked: !!cfg.baked && m.baked !== false }, m), status: 'idle', group: null, promise: null });
  fillPanoList();
  if (new URLSearchParams(location.search).get('site') === 'existing') setWhen('existing');
  hash = location.hash.replace(/^#/, '');
  await route(hash, false);
  if (!TEST) rest = fetchRest();
  return true;
})();

// For the site test: single frames on demand, and a look at what is loaded.
window.v11 = {
  ready, go, route, openPano, closePano, key,
  frame() { draw(); return frames; }, look(p, a) { look.yaw = THREE.MathUtils.degToRad(a - 90); camera.position.copy(B(...p)); applyLook(); }, rest: () => (rest = rest || fetchRest()), light: setLight, when: setWhen, floors: floorOption, cam: TESTCAM, renderer, scene,
  info() {
    return { at: [camera.position.x, -camera.position.z, camera.position.y - EYE].map((v) => +v.toFixed(2)), walls: state.walls, stuff: state.stuff, names: names.filter((n) => n.el.style.visibility === 'visible').map((n) => n.el.textContent), caps: caps.group.children.filter((g) => g.visible).map((g) => g.name), when: state.when, light: state.light, existing: !!(existing.group && existing.group.visible), mode: state.mode, plot: state.plot, level: state.level, room: state.room && state.room.key, pano: state.pano,
      panoState: $('#pano').dataset.state || 'closed', frames,
      models: [...models].map(([name, r]) => ({ name, status: r.status, visible: !!(r.group && r.group.visible), baked: !!r.entry.baked })),
      triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
  },
};
