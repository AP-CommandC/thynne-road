// 6A and 6B Thynne Road: model viewer.
// Loads the exterior first, then each floor of each home only when it is opened. The inside of the rooms is shown
// only as 360° pictures: the doorways and stairs in one picture lead to the next.
// Reads config.json (models, rooms, panoramas, the "baked" flag). three.js comes from a pinned CDN copy.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bareRooms, cutShadow, loadAir, loadRooms, loadSurfaces, makeMaterial, sunDirection, sunSettings } from './surfaces.js?v=20261224a';
import { V } from './surfaces.js?v=20261224a';
import { DOORS } from './rooms.js?v=20261224a';
import * as options from './options.js?v=20261224a';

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
const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100), clipStuff = clip.clone(), clipOption = { lanterns: clip.clone(), rooflights: clip.clone() };      // where the walls are cut; furniture stands taller than half-height walls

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
    camera.aspect = panoCam.aspect = w / h; if (state.pano) fitPano();
    camera.updateProjectionMatrix();
    panoCam.updateProjectionMatrix();
  }
  if (state.pano && panoMat.map) {
    panoCam.rotation.set(panoLook.pitch, panoLook.yaw, 0, 'YXZ');
    renderer.render(panoScene, panoCam);
    placeWays(w, h);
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
const finished = new Map(), loose = [];       // loose: furniture, and what hangs on walls and ceilings
function dress(group, floor, option) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    const called = o.name || o.parent.name || '', inside = floor || (option && /^in\|/.test(called));
    const name = o.material.name, home = inside || (o.name || o.parent.name || '').startsWith('home'), part = inside ? (/^(furn|decor)\|/.exec(o.name) || /^(furn|decor)\|/.exec(o.parent.name || '') || [])[1] : '', key = (inside ? 'in ' : home ? 'home ' : '') + (part || '') + name + (option ? ' ' + option : ''), cuts = option ? [] : options.cutsFor(name, home, part);
    if (!finished.has(key)) { const m = makeMaterial(name, kit, inside, cuts); if (home) { m.clippingPlanes = [part ? clipStuff : option && !inside && options.AIRBORNE[option].includes(name) ? clipOption[option] : clip]; m.clipShadows = true; } finished.set(key, m); }
    o.material = finished.get(key);
    if (cuts.length) o.customDepthMaterial = cutShadow(kit, cuts);
    if (part) loose.push([o, part]);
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
function progress(part) { if (part !== undefined) modelPart = part; if (veil.className || state.mode === 'interior') return; veilText.textContent = 'Loading the model: ' + Math.min(99, Math.round(60 * modelPart + 40 * Math.min(1, pictures / 38))) + '%'; }
const kitReady = Promise.all([loadSurfaces(renderer, () => { pictures++; progress(); }), options.loadCuts(THREE)]).then(([k, cuts]) => {
  k.cuts = cuts; k.mixLight = (raw, extra) => options.mixLight(k.box, raw, extra);
  return k;
});
const firstLoadName = () => (cfg.models.find((m) => m.first_load) || cfg.models[0] || {}).name;
const levelModel = (plot, level) => (level === 'L2' && options.swapped(plot) ? models.get(options.FLOORS[plot]).entry : cfg.models.find((m) => m.plot === plot && m.level === level));

// Show the right models for the current view, fetching a floor the first time it is opened.
async function sync() {
  const want = new Set();
  const first = firstLoadName();
  if (first) want.add(first);
  if (state.mode === 'floors' && state.flevel !== 'whole') {
    for (const p of state.fplot === 'both' ? ['6A', '6B'] : [state.fplot]) {
      const m = levelModel(p, state.flevel);
      if (m) want.add(m.name);
    }
  }
  if ([...want].some((n) => /_L2$/.test(n))) for (const p of ['6A', '6B']) { const m = levelModel(p, 'L2'); if (m) want.add(m.name); }   // the two lofts share one set of ceilings
  const token = (sync.token = (sync.token || 0) + 1);
  if (models.get(first) && models.get(first).status !== 'ready') { veil.hidden = false; veil.className = ''; progress(); }
  const waiting = [...want].filter((n) => models.get(n) && models.get(n).status !== 'ready' && models.get(n).status !== 'error');
  if (waiting.length && models.get(first) && models.get(first).status === 'ready') note('Loading ' + 'the floor');
  await Promise.all([...want].map(loadModel).concat(Object.keys(options.PARTS).filter((k) => options.on[k]).map(loadPart)));
  if (token !== sync.token) return;
  showLoaded();
  const failed = [...want].filter((n) => models.get(n) && models.get(n).status === 'error');
  if (!cfg.models.length) done('The 3D model is being prepared. The gallery and planning drawings are on the home page.');
  else if (failed.includes(first)) done('The model could not be loaded. Please check the connection and reload the page.');
  else if (failed.length) note('This floor is not available yet');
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
    rec.group.visible = name === first || (!today && !(rec.entry.level === 'L2' && levelModel(rec.entry.plot, 'L2').name !== name));
    if (name === first) for (const part of rec.group.children) if (/^(home|new)/.test(part.name)) part.visible = !today;
  }
  for (const k of Object.keys(options.PARTS)) if (parts[k] && parts[k].group) parts[k].group.visible = options.on[k] && !today;
  if (kit) { options.setCuts(kit.cuts); kit.optionKey = options.lightKey(); }
  if (existing.group) existing.group.visible = !!today;
  const cut = state.mode === 'floors' && state.flevel !== 'whole';
  for (const [o, part] of loose) o.visible = state.mode === 'exterior' || (state.stuff && !(cut && part === 'decor' && state.walls === 'half'));
  showCaps(cut ? state.flevel + '_' + state.walls + (state.flevel === 'L2' ? ['6A', '6B'].filter(options.swapped).map((p) => '_' + p).join('') : '') : '');
  buildNames(cut && state.names);
  if (roomKit) roomKit.then(() => bareRooms(kit, state.mode === 'floors' && !state.stuff)).then(invalidate);
  if (kit) kit.air.tex.value = today ? existing.air : kit.approvedAir;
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

// ---------------------------------------------------------------- design options
const parts = {};                     // the lanterns and the rooflights, once fetched
function loadPart(k) {
  const rec = parts[k] = parts[k] || { group: null, promise: null };
  rec.promise = rec.promise || Promise.all([kitReady, loader.loadAsync(options.PARTS[k] + V)]).then(async ([, gltf]) => {
    await roomsReady(); dress(gltf.scene, false, k); rec.group = gltf.scene; rec.group.visible = false; world.add(rec.group);
  }).catch(() => { rec.promise = null; options.on[k] = false; paintOptions(); note('This option could not be loaded'); });
  return rec.promise;
}
async function setOption(k, value, show = true) {
  const moves = /^swap/.test(k) && options.on[k] !== value;
  options.on[k] = value; paintOptions(); optionAddress();
  namesBox.dataset.key = ''; $('#rooms11').dataset.key = '';
  if (value && state.when === 'existing') { state.when = 'approved'; }
  if (state.pano) {                                    // stay in the room, facing the same way
    const key = state.pano, room = roomByKey(key);
    if (!room) return go('interior', { room: roomByKey('6A_L2_Bedroom2') });
    if (state.room) state.room = room;
    const again = !(moves && options.moved(key, k)), { yaw, pitch } = panoLook;
    await openPano(key, false, again ? yaw : undefined);
    if (again && state.pano === key) { panoLook.pitch = pitch; invalidate(); }
    if (value && !moves && options.changes(key, k) && state.pano === key) await lookUp(k, room);
    return;      // the en suite and the wardrobe are somewhere else now
  }
  const view = options.LIST.find((o) => o[0] === k)[3];
  if (value && show) return go(view[0], view[1]);
  paint(); return sync();
}
// Turn to the nearest lantern or rooflight that has just been switched on, so that the change is in view.
async function lookUp(k, room) {
  const { cuts } = await kitReady, [x, y, z] = room.position, to = new THREE.Vector3();
  let best = null;
  for (const m of cuts[k === 'lanterns' ? 'lantern' : 'roof'].m) {
    to.set(0, 0, 0).applyMatrix4(m.clone().invert());
    const dx = to.x - x, dy = -to.z - y, d = Math.hypot(dx, dy);
    if (!best || d < best.d) best = { d, face: 0.5 + Math.atan2(dx, dy) / (2 * Math.PI), pitch: Math.atan2(to.y - z, d) };
  }
  if (!best) return;
  panoLook.yaw = faceOf(best.face); panoLook.pitch = Math.max(0, Math.min(0.5, best.pitch)); invalidate();
}
async function approvedOnly() {
  const lost = state.pano && !cfg.rooms.some((r) => r.key === state.pano);
  for (const [k] of options.LIST) options.on[k] = false;
  if (lost) return setOption('swap6A', false);
  return setOption('lanterns', false);
}
function optionAddress() {
  if (TEST) return;
  const q = new URLSearchParams(location.search), v = options.LIST.filter(([k]) => options.on[k]).map(([k]) => k).join('.');
  if (v) q.set('options', v); else q.delete('options');
  const t = q.toString();
  try { history.replaceState(null, '', location.pathname + (t ? '?' + t : '') + location.hash); } catch (e) { /* file: pages */ }
}
function paintOptions() {
  document.querySelectorAll('#optionlist button').forEach((b) => b.setAttribute('aria-checked', String(options.on[b.dataset.o])));
  const n = options.LIST.filter(([k]) => options.on[k]);
  $('#options11').setAttribute('aria-pressed', String(!!n.length));
  $('#optionsoff').disabled = !n.length;
  paintTag();
}
// The switches stand on the screen itself wherever the thing they change can be seen.
function optionsHere() {
  if (state.pano) return options.LIST.map(([k]) => k).filter((k) => options.changes(state.pano, k));
  if (state.mode === 'floors') return options.onFloor(state.flevel, state.fplot);
  return state.mode === 'exterior' && state.when !== 'existing' && ['aerial', 'rear', 'gardens'].includes(state.out) ? options.onFloor('whole') : [];
}
function paintSwitches() {
  const shown = optionsHere();
  $('#swapbox').hidden = !shown.length;
  $('#swapbox h2').textContent = 'Design Amendment Option' + (shown.length > 1 ? 's' : '');
  document.querySelectorAll('#swapbox button').forEach((b) => { b.hidden = !shown.includes(b.dataset.o); b.setAttribute('aria-checked', String(options.on[b.dataset.o])); });
  $('#optiontag').hidden = !options.LIST.some(([k]) => options.on[k] && !shown.includes(k)) || shown.some((k) => options.on[k]);      // a switch that is on carries the notice
}
function paintTag() {
  paintSwitches();
  if (!options.any()) return;
  const wants = state.pano ? options.pictureFor(state.pano) : '', plain = state.pano && (!wants || !optionPicture(state.pano));
  $('#optiontag').textContent = !plain ? 'Design option, not part of the planning permission' : wants ? 'This room is shown as approved: its design option picture is to follow' : 'This room is as approved: no design option changes it';
}
const optionPicture = (key) => { const v = options.pictureFor(key); return v ? ((cfg.optionPanoramas || {})[key] || {})[v] : null; };

// Once the first view is up, fetch the rooms quietly so they are there behind the glass and open at once.
async function fetchRest() {
  if (navigator.connection && navigator.connection.saveData) return;
  await loadModel(firstLoadName());
  for (const level of ['L0', 'L1', 'L2']) { await Promise.all(['6A', '6B'].map((p) => { const m = levelModel(p, level); return m && loadModel(m.name); })); showLoaded(); }
}

// ---------------------------------------------------------------- rooms and markers
const roomList = () => options.rooms(cfg.rooms);
const roomsFor = (plot, level) => roomList().filter((r) => r.plot === plot && (level === undefined || r.level === level));
const outside = (r) => r.plot === 'SITE';
function showPano(room, push = true) {
  if (!outside(room)) return go('interior', { room }, push);
  state.mode = 'exterior'; cutWalls(); showLoaded();
  return openPano(room.key, push);
}
const hasPano = (room) => { const p = room && panoEntry(room.key); return !!(p && p.available); };
const roomByKey = (key) => roomList().find((r) => r.key === key);
// ---------------------------------------------------------------- Floors: solid wall tops, and room names to click
const caps = { group: new THREE.Group(), data: null };
scene.add(caps.group);
async function showCaps(key) {
  caps.want = key;
  if (key && !caps.data) caps.data = fetch('models/caps.json' + V).then((r) => r.json());
  const swap = /_6[AB]/.test(key);
  if (swap && !caps.swap) caps.swap = fetch('models/caps_swap.json' + V).then((r) => r.json());
  const data = key && await caps.data, other = swap && await caps.swap, floor = key.split('_').slice(0, 2).join('_');
  if (caps.want !== key) return;
  if (key && !caps.group.children.some((g) => g.name === key)) {
    const ink = caps.ink = caps.ink || new THREE.MeshStandardMaterial({ color: 0x6d736c, roughness: 0.95, metalness: 0, envMapIntensity: 0.6 }), g = new THREE.Group();
    g.name = key;
    for (const part of ['shell', '6A', '6B']) {
      const { v, t } = (key.includes('_' + part) ? other : data)[floor][part], n = v.length / 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), geo = new THREE.BufferGeometry();
      for (let i = 0; i < n; i++) { pos[i * 3] = v[i * 2] / 1000; pos[i * 3 + 2] = -v[i * 2 + 1] / 1000; nor[i * 3 + 1] = 1; }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(t);
      const m = new THREE.Mesh(geo, ink);
      m.position.y = data[floor].z + 0.003; m.receiveShadow = true; m.castShadow = true;
      g.add(m);
    }
    ink.side = THREE.DoubleSide;
    caps.group.add(g);
  }
  for (const g of caps.group.children) g.visible = g.name === key;
  shadowsDirty(); invalidate();
}
const namesBox = $('#names'), SMALL = { '6A_L0': [['Store', -7.34, 14.38], ['WC', -4.36, 15.68]], '6B_L0': [['Pantry', 2, 17.27], ['WC', -1.96, 16.62]], '6B_L1': [['Store', 1.75, 17.29]], '6A_L2': [['Walk-in wardrobe', -7.1, 18.1]] };
let names = [];
function buildNames(on) {
  const key = on ? state.flevel + state.fplot + options.lightKey() : '';
  namesBox.hidden = !on;
  if (namesBox.dataset.key === key) return;
  namesBox.dataset.key = key; names = [];
  for (const p of on ? (state.fplot === 'both' ? ['6A', '6B'] : [state.fplot]) : []) {
    for (const r of roomsFor(p, state.flevel)) {
      const b = document.createElement('button');
      b.textContent = r.label; b.title = 'Look inside ' + p + ' ' + r.label.toLowerCase(); b.setAttribute('aria-label', b.title);
      b.onclick = () => go('interior', { room: r });
      names.push({ el: b, at: B(r.position[0], r.position[1], FFL[state.flevel] + 0.9), big: 1 });
    }
    for (const [label, x, y] of (state.flevel === 'L2' && options.swapped(p) ? [] : SMALL[p + '_' + state.flevel]) || []) {
      const b = document.createElement('span');
      b.textContent = label;
      names.push({ el: b, at: B(x, y, FFL[state.flevel] + 0.9), big: 0 });
    }
  }
  if (state.flevel === 'L2') { const first = (n) => /^(En suite|Walk-in)/.test(n.el.textContent) ? 0 : 1; names.sort((p, q) => first(p) - first(q)); }      // where names would overlap, the rooms that can swap keep theirs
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

// ---------------------------------------------------------------- cameras
const TESTCAM = (p, t, f) => { setOrbit(B(...p), B(...t), f); };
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
// ---------------------------------------------------------------- the menu
function press(sel, test) { document.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', String(!!test(b)))); }
function paint() {
  bar.dataset.mode = state.mode; if (!state.pano) paintTag();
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
  hint.textContent = state.pano ? ''
    : state.mode === 'floors' && state.flevel !== 'whole' && state.names ? 'Drag to turn. Scroll or pinch to zoom. Click a room name to look inside.' : 'Drag to turn the model. Scroll or pinch to zoom.';
}
function address(push) {
  let h = state.mode;
  if (state.pano && state.mode === 'exterior') h = 'pano-' + state.pano;
  else if (state.mode === 'exterior') h = state.out === 'street' ? 'exterior' : 'exterior-' + state.out;
  else if (state.mode === 'interior') h = 'interior-' + state.plot + '-' + state.level + (state.room ? '-' + state.room.key.split('_').slice(2).join('_') : '');
  else h = 'floors' + (state.flevel !== 'whole' ? '-' + state.flevel : '') + (state.fplot !== 'both' ? '-' + state.fplot : '');
  if (h === hash) return;
  hash = h;
  try { history[push ? 'pushState' : 'replaceState'](null, '', '#' + h); } catch (e) { /* file: pages */ }
}

function cutWalls() {
  const whole = state.mode !== 'floors' || state.flevel === 'whole';
  clip.constant = whole ? 100 : FFL[state.flevel] + (state.walls === 'half' ? 1.2 : 2.3);
  for (const [k, level] of [['lanterns', 'L0'], ['rooflights', 'L2']]) clipOption[k].constant = state.flevel === level ? 100 : clip.constant;      // seen in place above the open floor below them
  clipStuff.constant = whole ? 100 : FFL[state.flevel] + 2.62;      // clear of the tops of wardrobes, below the next floor
}
function floorOption(change) { Object.assign(state, change); cutWalls(); paint(); showLoaded(); }

// Change the view. `change` holds only what differs.
function go(mode, change = {}, push = true) {
  if (state.pano && mode !== 'interior') closePano(false);
  state.mode = mode;
  clip.constant = clipStuff.constant = clipOption.lanterns.constant = clipOption.rooflights.constant = 100;
  if (mode === 'exterior') {
    if (change.out) state.out = change.out;
    const v = OUT.find((o) => o[0] === state.out) || OUT[0];
    setOrbit(B(...v[2]), B(...v[3]), v[4]);
  } else if (mode === 'interior') {
    let room = change.room;
    if (!room) {
      const was = state.room, plot = change.plot || state.plot, level = change.level || state.level, list = roomsFor(plot, level);
      room = (was && plot !== was.plot && level === was.level && list.find((r) => r.label === was.label)) || list.find((r) => /hall|landing/i.test(r.label)) || list[0];      // the same room in the other home, or the hall
    }
    if (!room) return Promise.resolve();
    state.plot = room.plot; state.level = room.level; state.room = room;
    sync.token = (sync.token || 0) + 1;
    namesBox.hidden = true; namesBox.dataset.key = '';
    return openPano(room.key, push, change.face);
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
const panoEntry = (key) => optionPicture(key) || cfg.panoramas.find((p) => p.name === key && !(options.swapped(key.slice(0, 2)) && /_L2_(Ensuite|EnsuiteB|Walkinwardrobe)$/.test(key)));
function fillPanoList() {
  const out = roomsFor('SITE').filter(hasPano), box = $('#out360');
  box.replaceChildren(new Option('360° views outside', ''), ...out.map((r) => new Option(r.label, r.key)));
  box.hidden = !out.length;
}
// The names in the picture: each stands in its doorway or on its stair, and leads to the next picture.
const waysBox = $('#ways'), ahead = new THREE.Vector3();
let ways = [];
const across = (room, to) => { const a = room.position, b = to.position; return 0.5 + Math.atan2(b[0] - a[0], b[1] - a[1]) / (2 * Math.PI); };
const faceOf = (u) => Math.PI / 2 - (u - 0.5) * 2 * Math.PI;      // a place across the picture, as the way the camera faces
function buildWays(room) {
  ways = (options.doors(DOORS, room.key).ways || []).map(([key, u, stair]) => ({ to: roomByKey(key), u, stair })).filter((x) => hasPano(x.to)).map(({ to, u, stair }) => {
    const b = document.createElement('button'), face = faceOf(u === 'to' ? across(room, to) : u);
    b.textContent = outside(to) ? (/garden/i.test(to.label) ? 'Garden' : 'Street') : stair ? (stair === 'up' ? '\u2191 ' : '\u2193 ') + LEVEL_WORD[to.level] : outside(room) ? 'Inside ' + to.plot : to.label;
    b.setAttribute('aria-label', 'Go to ' + (outside(to) ? to.label : to.plot + ' ' + to.label + ', ' + LEVEL_WORD[to.level].toLowerCase()));
    b.dataset.to = to.key;
    b.onclick = () => (outside(to) || outside(room) || stair || u === 'to' ? showPano(to) : go('interior', { room: to, face }));      // through a doorway you keep facing the way you were going
    const p = stair === 'up' ? 0.12 : stair === 'down' ? -0.42 : -0.1;
    return { el: b, at: new THREE.Vector3(-Math.sin(face) * Math.cos(p), Math.sin(p), -Math.cos(face) * Math.cos(p)) };
  });
  waysBox.replaceChildren(...ways.map((n) => n.el));
  for (const n of ways) { n.w = n.el.offsetWidth; n.h = n.el.offsetHeight; }
}
function placeWays(w, h) {
  panoCam.updateMatrixWorld();
  const used = [];
  for (const n of ways) {
    ahead.copy(n.at).applyMatrix4(panoCam.matrixWorldInverse);
    const front = ahead.z < -0.05;
    ahead.applyMatrix4(panoCam.projectionMatrix);
    const x = (ahead.x + 1) * w / 2;
    let y = (1 - ahead.y) * h / 2;
    const ok = front && x > n.w / 2 && x < w - n.w / 2 && y > n.h / 2 && y < h - n.h / 2;
    n.el.style.visibility = ok ? 'visible' : 'hidden';
    if (!ok) continue;
    for (const u of used) if (Math.abs(u[0] - x) < (u[2] + n.w) / 2 + 4 && Math.abs(u[1] - y) < (u[3] + n.h) / 2 + 4) y = u[1] + (u[3] + n.h) / 2 + 6;
    used.push([x, y, n.w, n.h]);
    n.el.style.transform = `translate(${(x - n.w / 2).toFixed(1)}px,${(y - n.h / 2).toFixed(1)}px)`;
  }
}
// Every picture opens zoomed right back: wide is the widest view that still looks natural, and zooming only goes in from there.
const zoom = { by: 1 };
function fitPano() {
  const a = panoCam.aspect, wide = a < 1 ? 118 : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(68)) / Math.max(a, 1.25)));
  panoCam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(wide / 2)) * zoom.by)); panoCam.updateProjectionMatrix();
}
function zoomPano(k) { zoom.by = Math.max(0.25, Math.min(1, zoom.by * k)); fitPano(); invalidate(); }
function showWaiting(room) {
  if (panoMat.map) { panoMat.map.dispose(); panoMat.map = null; panoMat.needsUpdate = true; }
  $('#panowaittext').textContent = 'The 360° view of ' + (outside(room) ? room.label : 'the ' + room.plot + ' ' + room.label.toLowerCase()) + ' has not been added yet.';
  $('#panowait').hidden = false;
  $('#panohint').hidden = true;
  ways = []; waysBox.replaceChildren(); clearNote(); began();
  $('#pano').dataset.state = 'waiting';
  invalidate();
}
let smallPano = false, started = false;
// The first picture is up: now fetch the model behind it, and the rooms next door.
function began() { if (started || TEST) return; started = true; rest = rest || fetchRest(); }
function fetchNextDoor() {
  if (TEST || (navigator.connection && navigator.connection.saveData)) return;
  for (const n of ways) { const p = panoEntry(n.el.dataset.to), i = new Image(); i.crossOrigin = 'anonymous'; i.src = (smallPano ? p.small : p.file) + V; }
}
function openPano(key, push = true, face) {
  const room = roomByKey(key);
  if (!room) return Promise.resolve();
  state.pano = key;
  $('#pano').hidden = false;
  $('#pano').dataset.room = key;
  $('#pano').dataset.state = 'loading';
  orbit.enabled = false; hint.textContent = '';
  const long = (t) => { const e = document.createElement('span'); e.textContent = t; return e; };      // left out on a phone
  $('#panotitle').replaceChildren(outside(room) ? long('Outside · ') : room.plot + ' · ', outside(room) ? '' : long(LEVEL_WORD[room.level] + ' · '), room.label);
  for (const id of ['#panoclose', '#panoback']) $(id).replaceChildren(long('Back to the '), outside(room) ? 'model' : 'floors');
  paint(); paintTag();
  address(push);
  const p = panoEntry(key);
  if (!p || !p.available) { showWaiting(room); return Promise.resolve(); }
  $('#panowait').hidden = true;
  $('#panohint').hidden = false;
  const slow = setTimeout(() => { if (state.pano === key) note('Loading ' + (outside(room) ? 'the view' : 'the room')); }, panoMat.map ? 350 : 0);
  const small = smallPano = Math.min(innerWidth, innerHeight) < 700 || renderer.capabilities.maxTextureSize < 4096;
  return new Promise((resolve) => {
    panoLoader.load((small ? p.small : p.file) + V, (tex) => {
      clearTimeout(slow);
      if (state.pano !== key) { tex.dispose(); return resolve(); }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      if (panoMat.map) panoMat.map.dispose();
      panoMat.map = tex;
      panoMat.needsUpdate = true;
      panoLook.yaw = face === undefined ? faceOf(options.doors(DOORS, key).first ?? 0.5) : face; panoLook.pitch = -0.06; zoom.by = 1; fitPano();
      $('#pano').dataset.state = 'shown'; clearNote();
      buildWays(room); fetchNextDoor(); began();
      invalidate();
      resolve();
    }, undefined, () => { clearTimeout(slow); if (state.pano === key) showWaiting(room); resolve(); });
  });
}
function closePano(push = true) {
  state.pano = null; orbit.enabled = true; ways = []; waysBox.replaceChildren(); if (veil.className === 'soft') clearNote();
  $('#pano').hidden = true;
  $('#pano').dataset.state = 'closed';
  if (panoMat.map) { panoMat.map.dispose(); panoMat.map = null; panoMat.needsUpdate = true; }
  paint();
  address(push);
  invalidate();
}
// Leaving a room goes to its floor seen from above; leaving a view outside goes back to the model.
function leavePano() {
  if (state.mode !== 'interior') { go('exterior'); return; }
  go('floors', { flevel: state.level, fplot: state.fplot === 'both' || state.fplot === state.plot ? state.fplot : 'both' });
}
function stepPano(d) {
  const here = roomByKey(state.pano), all = roomList().filter((r) => outside(r) === outside(here) && (outside(r) || r.plot === here.plot) && hasPano(r)).sort((a, b) => (a.level < b.level ? -1 : a.level > b.level ? 1 : 0));
  const r = all[(all.findIndex((q) => q.key === here.key) + d + all.length) % all.length];
  if (r) showPano(r);
}

// ---------------------------------------------------------------- pointer and keys
const fingers = new Map();
let apart = 0;
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
canvas.addEventListener('pointerdown', (e) => {
  if (!state.pano) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 2) apart = spread();
  canvas.setPointerCapture(e.pointerId);
  $('#panohint').hidden = true;
});
canvas.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId);
  if (!f || !state.pano) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  f.x = e.clientX; f.y = e.clientY;
  if (fingers.size === 2) { const d = spread(); if (apart > 0 && d > 0) zoomPano(apart / d); apart = d; return; }
  const k = THREE.MathUtils.degToRad(panoCam.fov) / canvas.clientHeight;      // the picture follows the pointer
  panoLook.yaw += dx * k; panoLook.pitch = Math.max(-1.45, Math.min(1.45, panoLook.pitch + dy * k));
  invalidate();
});
for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => { fingers.delete(e.pointerId); });
canvas.addEventListener('wheel', (e) => { if (state.pano) { e.preventDefault(); zoomPano(Math.exp(e.deltaY * 0.0008)); } }, { passive: false });
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('select,input,textarea')) return;
  if (e.key === 'Escape' && !$('#optionpop').hidden) { $('#optionsclose').onclick(); return; }
  if (e.key === 'Escape' && state.pano) { leavePano(); return; }
  if (state.pano) {
    if (e.key === 'ArrowLeft') { panoLook.yaw += 0.15; invalidate(); e.preventDefault(); }
    if (e.key === 'ArrowRight') { panoLook.yaw -= 0.15; invalidate(); e.preventDefault(); }
    return;
  }
});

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
$('#panoclose').onclick = $('#panoback').onclick = leavePano;
$('#panoprev').onclick = () => stepPano(-1);
$('#panonext').onclick = () => stepPano(1);
$('#out360').onchange = (e) => { const r = roomByKey(e.target.value); e.target.value = ''; if (r) showPano(r); };
$('#more10').onclick = () => { const p = $('#morepop'); p.hidden = !p.hidden; $('#more10').setAttribute('aria-expanded', String(!p.hidden)); };
addEventListener('click', (e) => { if (!e.target.closest('#more10')) $('#morepop').hidden = true; });
addEventListener('hashchange', () => { const h = location.hash.replace(/^#/, ''); if (h !== hash) { hash = h; route(h); } });

options.LIST.forEach(([k, label, text]) => {
  const b = document.createElement('button'), t = document.createElement('span'), s = document.createElement('small');
  t.textContent = label; s.textContent = text; t.append(s); b.append(t); b.dataset.o = k; b.setAttribute('role', 'switch');
  b.onclick = () => setOption(k, !options.on[k]); $('#optionlist').append(b);
});
for (const [k, label] of Object.entries(options.SHORT)) {
  const b = document.createElement('button');
  b.textContent = label; b.dataset.o = k; b.setAttribute('role', 'switch');
  b.onclick = () => setOption(k, !options.on[k], false); $('#swapbox').append(b);
}
const optionPanel = (open) => { $('#optionpop').hidden = !open; $('#options11').setAttribute('aria-expanded', String(open)); };
$('#options11').onclick = () => optionPanel($('#optionpop').hidden);
$('#optionsclose').onclick = () => { optionPanel(false); $('#options11').focus(); };
$('#optionsoff').onclick = approvedOnly;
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
  for (const [p, name] of Object.entries(options.FLOORS)) models.set(name, { entry: { name, file: 'models/' + name + '.glb', plot: p, level: 'L2', baked: false }, status: 'idle', group: null, promise: null });
  for (const k of (new URLSearchParams(location.search).get('options') || '').split('.')) if (k in options.on) options.on[k] = true;
  paintOptions();
  fillPanoList();
  if (new URLSearchParams(location.search).get('site') === 'existing') setWhen('existing');
  hash = location.hash.replace(/^#/, '');
  await route(hash, false);
  if (!TEST && !state.pano) rest = rest || fetchRest();
  return true;
})();

// For the site test: single frames on demand, and a look at what is loaded.
window.v11 = {
  ready, go, route, openPano, closePano, leavePano, face(u) { panoLook.yaw = faceOf(u); },
  frame() { draw(); return frames; }, rest: () => (rest = rest || fetchRest()), light: setLight, when: setWhen, option: setOption, approved: approvedOnly, floors: floorOption, cam: TESTCAM, renderer, scene,
  info() {
    return { fov: panoCam.fov, ways: ways.map((n) => n.el.dataset.to), waysSeen: ways.filter((n) => n.el.style.visibility === 'visible').map((n) => n.el.textContent), options: { ...options.on }, swapbox: $('#swapbox').hidden ? null : [...document.querySelectorAll('#swapbox button')].filter((b) => !b.hidden).map((b) => b.textContent + ' ' + b.getAttribute('aria-checked')), tag: $('#optiontag').hidden ? '' : $('#optiontag').textContent, walls: state.walls, stuff: state.stuff, names: names.filter((n) => n.el.style.visibility === 'visible').map((n) => n.el.textContent), caps: caps.group.children.filter((g) => g.visible).map((g) => g.name), when: state.when, light: state.light, existing: !!(existing.group && existing.group.visible), mode: state.mode, plot: state.plot, level: state.level, room: state.room && state.room.key, pano: state.pano,
      panoState: $('#pano').dataset.state || 'closed', frames,
      models: [...models].map(([name, r]) => ({ name, status: r.status, visible: !!(r.group && r.group.visible), baked: !!r.entry.baked })),
      triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
  },
};
