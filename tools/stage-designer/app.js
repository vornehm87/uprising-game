import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const MAX_HISTORY = 60;

const FLOOR_COLORS = {
  parquet: 0x3b281c,
  marble: 0x5c5349,
  stone: 0x2f3439,
  cistern: 0x1e242c,
};

const MARKER_COLORS = {
  player_spawn: 0x38d9ff,
  enemy_spawn: 0xe84545,
  boss_spawn: 0xf5b942,
  gate: 0xff8c2b,
  trigger: 0x2ee6a6,
  interactable: 0x64e364,
};

const state = {
  assets: [],
  assetByResPath: new Map(),
  gltfCache: new Map(),
  activeKit: "all",
  searchQuery: "",
  layout: createBlankLayout("versailles_hall_sample"),
  selected: null, // { type: "prop" | "marker" | "collider", id: string }
  placement: null, // { type: "prop" | "marker" | "collider", ... }
  ghostObj: null,
  ghostRotationY: 0,
  snapEnabled: true,
  gridStep: 1.0,
  angleStepDeg: 45,
  undoStack: [],
  redoStack: [],
  showGrid: true,
  showColliders: true,
  showMarkers: true,
};

const objectMap = new Map(); // id -> { type, data, root, colliderHelper }
const pickables = []; // meshes tagged with userData.itemId & userData.itemType

// --- Three.js Scene Setup ---
const viewportEl = document.getElementById("viewport");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
viewportEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0a10);
scene.fog = new THREE.FogExp2(0x0b0a10, 0.008);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 450);
camera.position.set(0, 24, 28);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.08;
orbitControls.maxPolarAngle = Math.PI * 0.49;

const transformControls = new TransformControls(camera, renderer.domElement);
const gizmoHelper =
  typeof transformControls.getHelper === "function"
    ? transformControls.getHelper()
    : transformControls;
scene.add(gizmoHelper);

// Lighting
const hemiLight = new THREE.HemisphereLight(0xc8d4ee, 0x30261e, 0.9);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffe0b8, 1.5);
sunLight.position.set(18, 32, 16);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 140;
const shadowBounds = 45;
sunLight.shadow.camera.left = -shadowBounds;
sunLight.shadow.camera.right = shadowBounds;
sunLight.shadow.camera.top = shadowBounds;
sunLight.shadow.camera.bottom = -shadowBounds;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x6488c8, 0.45);
fillLight.position.set(-20, 14, -22);
scene.add(fillLight);

// Scene Layers
const arenaGroup = new THREE.Group();
const propsGroup = new THREE.Group();
const markersGroup = new THREE.Group();
const collidersGroup = new THREE.Group();
const ghostGroup = new THREE.Group();
const gridHelper = new THREE.GridHelper(160, 160, 0x614e2a, 0x25212c);
scene.add(arenaGroup, gridHelper, propsGroup, markersGroup, collidersGroup, ghostGroup);

const gltfLoader = new GLTFLoader();
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

// --- DOM Refs ---
const layoutNameInput = document.getElementById("layout-name");
const layoutSelect = document.getElementById("layout-select");
const statusMsgEl = document.getElementById("status-msg");
const statusCoordsEl = document.getElementById("status-coords");
const placementBanner = document.getElementById("placement-banner");
const placementText = document.getElementById("placement-text");
const outlinerList = document.getElementById("outliner-list");
const outlinerCount = document.getElementById("outliner-count");
const inspectorKind = document.getElementById("inspector-kind");
const inspectorBody = document.getElementById("inspector-body");
const assetListEl = document.getElementById("asset-list");
const kitFiltersEl = document.getElementById("kit-filters");
const assetSearchEl = document.getElementById("asset-search");

// --- Helpers ---
function createBlankLayout(name = "new_stage") {
  return {
    version: 1,
    name,
    arena: {
      width: 32,
      depth: 40,
      floorY: 0,
      floorStyle: "parquet",
      wallHeight: 4.5,
      autoPerimeterWalls: true,
    },
    props: [],
    markers: [
      {
        id: makeId("marker"),
        kind: "player_spawn",
        name: "Player Spawn",
        position: [0, 0, 15],
        rotationY: 0,
        size: [1.5, 2, 1.5],
        wave: 0,
        tag: "start",
      },
    ],
    colliders: [],
  };
}

function makeId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36).slice(-4)}`;
}

function cloneJson(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function snapValue(val, step) {
  if (!state.snapEnabled || step <= 0) return round3(val);
  return round3(Math.round(val / step) * step);
}

function setStatus(msg) {
  statusMsgEl.textContent = msg;
}

function pushUndoSnapshot() {
  state.undoStack.push(cloneJson(state.layout));
  if (state.undoStack.length > MAX_HISTORY) {
    state.undoStack.shift();
  }
  state.redoStack = [];
  updateUndoRedoButtons();
}

function updateUndoRedoButtons() {
  document.getElementById("btn-undo").disabled = state.undoStack.length === 0;
  document.getElementById("btn-redo").disabled = state.redoStack.length === 0;
}

function undo() {
  if (state.undoStack.length === 0) return;
  state.redoStack.push(cloneJson(state.layout));
  state.layout = state.undoStack.pop();
  updateUndoRedoButtons();
  rebuildSceneFromLayout();
  setStatus("Undid last change");
}

function redo() {
  if (state.redoStack.length === 0) return;
  state.undoStack.push(cloneJson(state.layout));
  state.layout = state.redoStack.pop();
  updateUndoRedoButtons();
  rebuildSceneFromLayout();
  setStatus("Redid change");
}

function updateSnapSettings() {
  if (state.snapEnabled) {
    transformControls.setTranslationSnap(state.gridStep);
    transformControls.setRotationSnap(state.angleStepDeg * DEG2RAD);
    transformControls.setScaleSnap(0.1);
  } else {
    transformControls.setTranslationSnap(null);
    transformControls.setRotationSnap(null);
    transformControls.setScaleSnap(null);
  }
}

// --- GLTF Asset Cache ---
async function loadGltfTemplate(url) {
  if (state.gltfCache.has(url)) {
    return state.gltfCache.get(url);
  }
  const gltf = await gltfLoader.loadAsync(url);
  gltf.scene.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  state.gltfCache.set(url, gltf.scene);
  return gltf.scene;
}

function tagPickable(root, id, type) {
  root.userData.itemId = id;
  root.userData.itemType = type;
  root.traverse((child) => {
    child.userData.itemId = id;
    child.userData.itemType = type;
    if (child.isMesh) {
      pickables.push(child);
    }
  });
}

// --- Arena Building ---
function rebuildArenaVisuals() {
  while (arenaGroup.children.length > 0) {
    arenaGroup.remove(arenaGroup.children[0]);
  }
  const arena = state.layout.arena;
  const w = Math.max(4, Number(arena.width) || 32);
  const d = Math.max(4, Number(arena.depth) || 40);
  const y = Number(arena.floorY) || 0;
  const wallH = Math.max(0.5, Number(arena.wallHeight) || 4.5);
  const floorColor = FLOOR_COLORS[arena.floorStyle] ?? FLOOR_COLORS.parquet;

  floorPlane.constant = -y;
  gridHelper.position.y = y + 0.005;

  const floorGeo = new THREE.BoxGeometry(w, 0.4, d);
  const floorMat = new THREE.MeshStandardMaterial({
    color: floorColor,
    roughness: 0.72,
    metalness: 0.12,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(0, y - 0.2, 0);
  floorMesh.receiveShadow = true;
  arenaGroup.add(floorMesh);

  // Border outline
  const borderEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.04, d));
  const borderLine = new THREE.LineSegments(
    borderEdges,
    new THREE.LineBasicMaterial({ color: 0xe2b857 })
  );
  borderLine.position.set(0, y + 0.02, 0);
  arenaGroup.add(borderLine);

  if (arena.autoPerimeterWalls) {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x26242c,
      roughness: 0.75,
      metalness: 0.2,
      transparent: true,
      opacity: 0.72,
    });
    const t = 0.8;
    const walls = [
      { pos: [0, y + wallH * 0.5, -d * 0.5 - t * 0.5], size: [w + t * 2, wallH, t] },
      { pos: [0, y + wallH * 0.5, d * 0.5 + t * 0.5], size: [w + t * 2, wallH, t] },
      { pos: [-w * 0.5 - t * 0.5, y + wallH * 0.5, 0], size: [t, wallH, d] },
      { pos: [w * 0.5 + t * 0.5, y + wallH * 0.5, 0], size: [t, wallH, d] },
    ];
    for (const wall of walls) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...wall.size), wallMat);
      mesh.position.set(...wall.pos);
      mesh.receiveShadow = true;
      arenaGroup.add(mesh);
    }
  }

  syncArenaInputs();
}

function syncArenaInputs() {
  const a = state.layout.arena;
  document.getElementById("arena-width").value = a.width;
  document.getElementById("arena-depth").value = a.depth;
  document.getElementById("arena-floor-y").value = a.floorY;
  document.getElementById("arena-wall-height").value = a.wallHeight;
  document.getElementById("arena-floor-style").value = a.floorStyle;
  document.getElementById("arena-auto-walls").checked = Boolean(a.autoPerimeterWalls);
}

// --- Marker & Collider Meshes ---
function createMarkerMesh(marker) {
  const group = new THREE.Group();
  const color = MARKER_COLORS[marker.kind] ?? 0xffffff;
  const w = Math.max(0.4, marker.size?.[0] ?? 1.5);
  const h = Math.max(0.4, marker.size?.[1] ?? 2.0);
  const d = Math.max(0.4, marker.size?.[2] ?? 1.5);

  if (marker.kind === "player_spawn" || marker.kind === "enemy_spawn" || marker.kind === "boss_spawn") {
    const radius = Math.max(w, d) * 0.5;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.08, 10, 28),
      new THREE.MeshBasicMaterial({ color })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.08;
    group.add(ring);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.45, radius * 0.55, h, 16),
      new THREE.MeshStandardMaterial({
        color,
        transparent: true,
        opacity: 0.45,
        emissive: color,
        emissiveIntensity: 0.35,
      })
    );
    body.position.y = h * 0.5;
    group.add(body);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.55, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    arrow.rotation.x = -Math.PI * 0.5;
    arrow.position.set(0, 0.25, -radius - 0.2);
    group.add(arrow);

    if (marker.kind === "boss_spawn") {
      const outer = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 1.25, 0.06, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0xe84545 })
      );
      outer.rotation.x = Math.PI * 0.5;
      outer.position.y = 0.06;
      group.add(outer);
    }
  } else if (marker.kind === "gate") {
    const gateBox = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color,
        transparent: true,
        opacity: 0.42,
        emissive: color,
        emissiveIntensity: 0.35,
      })
    );
    gateBox.position.y = h * 0.5;
    group.add(gateBox);

    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
      new THREE.LineBasicMaterial({ color: 0xffd29d })
    );
    wire.position.y = h * 0.5;
    group.add(wire);
  } else if (marker.kind === "trigger") {
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
      new THREE.LineBasicMaterial({ color })
    );
    wire.position.y = h * 0.5;
    group.add(wire);

    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14 })
    );
    fill.position.y = h * 0.5;
    group.add(fill);
  } else {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(Math.max(0.45, w * 0.45), 0),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.4,
      })
    );
    gem.position.y = h * 0.5;
    group.add(gem);
  }

  group.position.set(...marker.position);
  group.rotation.set(0, marker.rotationY || 0, 0);
  return group;
}

function createColliderMesh(collider) {
  const group = new THREE.Group();
  const w = Math.max(0.2, collider.size?.[0] ?? 2);
  const h = Math.max(0.2, collider.size?.[1] ?? 2);
  const d = Math.max(0.2, collider.size?.[2] ?? 2);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({
      color: 0xff7722,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  box.position.y = h * 0.5;
  group.add(box);

  const wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
    new THREE.LineBasicMaterial({ color: 0xff9d52 })
  );
  wire.position.y = h * 0.5;
  group.add(wire);

  group.position.set(...collider.position);
  group.rotation.set(0, collider.rotationY || 0, 0);
  return group;
}

function updatePropColliderHelper(entry) {
  const { data, root } = entry;
  if (entry.colliderHelper) {
    root.remove(entry.colliderHelper);
    entry.colliderHelper = null;
  }
  if (data.collider === "none") return;

  let size = [1, 1, 1];
  let center = [0, 0.5, 0];

  if (data.collider === "custom_box") {
    size = data.colliderSize || [2, 2, 2];
    center = data.colliderOffset || [0, size[1] * 0.5, 0];
  } else {
    // auto_box in local space
    const localBox = new THREE.Box3();
    root.updateMatrixWorld(true);
    const invRoot = root.matrixWorld.clone().invert();
    let hasMesh = false;
    root.traverse((child) => {
      if (child.isMesh && !child.userData.isHelper) {
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        const box = child.geometry.boundingBox.clone();
        box.applyMatrix4(child.matrixWorld);
        box.applyMatrix4(invRoot);
        localBox.union(box);
        hasMesh = true;
      }
    });
    if (hasMesh && !localBox.isEmpty()) {
      const sz = new THREE.Vector3();
      const ct = new THREE.Vector3();
      localBox.getSize(sz);
      localBox.getCenter(ct);
      size = [Math.max(0.1, sz.x), Math.max(0.1, sz.y), Math.max(0.1, sz.z)];
      center = [ct.x, ct.y, ct.z];
    }
  }

  const wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2])),
    new THREE.LineBasicMaterial({ color: 0xff9d52 })
  );
  wire.position.set(center[0], center[1], center[2]);
  wire.userData.isHelper = true;
  wire.visible = state.showColliders;
  root.add(wire);
  entry.colliderHelper = wire;
}

async function spawnPropObject(propData) {
  const asset = state.assetByResPath.get(propData.asset);
  const root = new THREE.Group();
  root.position.set(...propData.position);
  root.rotation.set(...(propData.rotation || [0, 0, 0]));
  root.scale.set(...(propData.scale || [1, 1, 1]));

  if (asset) {
    try {
      const template = await loadGltfTemplate(asset.url);
      const clone = template.clone(true);
      root.add(clone);
    } catch (err) {
      console.error("Failed loading GLB:", asset.url, err);
      const fallback = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 1.5, 1.5),
        new THREE.MeshBasicMaterial({ color: 0xff3366, wireframe: true })
      );
      fallback.position.y = 0.75;
      root.add(fallback);
    }
  } else {
    const missing = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.5, 1.5),
      new THREE.MeshBasicMaterial({ color: 0xff3366, wireframe: true })
    );
    missing.position.y = 0.75;
    root.add(missing);
  }

  tagPickable(root, propData.id, "prop");
  propsGroup.add(root);

  const entry = { type: "prop", data: propData, root, colliderHelper: null };
  objectMap.set(propData.id, entry);
  updatePropColliderHelper(entry);
  return entry;
}

function spawnMarkerObject(markerData) {
  const root = createMarkerMesh(markerData);
  tagPickable(root, markerData.id, "marker");
  markersGroup.add(root);
  const entry = { type: "marker", data: markerData, root, colliderHelper: null };
  objectMap.set(markerData.id, entry);
  return entry;
}

function spawnColliderObject(colliderData) {
  const root = createColliderMesh(colliderData);
  tagPickable(root, colliderData.id, "collider");
  collidersGroup.add(root);
  const entry = { type: "collider", data: colliderData, root, colliderHelper: null };
  objectMap.set(colliderData.id, entry);
  return entry;
}

function clearPlacedSceneObjects() {
  transformControls.detach();
  objectMap.clear();
  pickables.length = 0;
  while (propsGroup.children.length > 0) propsGroup.remove(propsGroup.children[0]);
  while (markersGroup.children.length > 0) markersGroup.remove(markersGroup.children[0]);
  while (collidersGroup.children.length > 0) collidersGroup.remove(collidersGroup.children[0]);
}

async function rebuildSceneFromLayout() {
  const previousSelectedId = state.selected?.id ?? null;
  clearPlacedSceneObjects();
  layoutNameInput.value = state.layout.name || "unnamed_stage";
  rebuildArenaVisuals();

  const propPromises = (state.layout.props || []).map((p) => spawnPropObject(p));
  for (const m of state.layout.markers || []) {
    spawnMarkerObject(m);
  }
  for (const c of state.layout.colliders || []) {
    spawnColliderObject(c);
  }
  await Promise.all(propPromises);

  applyVisibility();
  if (previousSelectedId && objectMap.has(previousSelectedId)) {
    const entry = objectMap.get(previousSelectedId);
    selectItem(entry.type, entry.data.id);
  } else {
    selectItem(null, null);
  }
  renderOutliner();
}

function applyVisibility() {
  gridHelper.visible = state.showGrid;
  markersGroup.visible = state.showMarkers;
  collidersGroup.visible = state.showColliders;
  for (const entry of objectMap.values()) {
    if (entry.colliderHelper) {
      entry.colliderHelper.visible = state.showColliders;
    }
  }
}

// --- Selection & Inspector ---
function selectItem(type, id) {
  if (!type || !id || !objectMap.has(id)) {
    state.selected = null;
    transformControls.detach();
    renderOutliner();
    renderInspector();
    return;
  }
  state.selected = { type, id };
  const entry = objectMap.get(id);
  transformControls.attach(entry.root);
  renderOutliner();
  renderInspector();
}

function syncDataFromRoot(entry) {
  const { type, data, root } = entry;
  data.position = [round3(root.position.x), round3(root.position.y), round3(root.position.z)];
  if (type === "prop") {
    data.rotation = [round3(root.rotation.x), round3(root.rotation.y), round3(root.rotation.z)];
    data.scale = [round3(root.scale.x), round3(root.scale.y), round3(root.scale.z)];
  } else {
    data.rotationY = round3(root.rotation.y);
    if (root.scale.x !== 1 || root.scale.y !== 1 || root.scale.z !== 1) {
      data.size = [
        Math.max(0.2, round3((data.size?.[0] ?? 1.5) * root.scale.x)),
        Math.max(0.2, round3((data.size?.[1] ?? 2.0) * root.scale.y)),
        Math.max(0.2, round3((data.size?.[2] ?? 1.5) * root.scale.z)),
      ];
      root.scale.set(1, 1, 1);
      rebuildEntryMesh(entry);
    }
  }
}

function rebuildEntryMesh(entry) {
  const { type, data, root } = entry;
  const wasSelected = state.selected?.id === data.id;
  if (wasSelected) transformControls.detach();

  if (type === "marker") {
    markersGroup.remove(root);
    const fresh = spawnMarkerObject(data);
    if (wasSelected) transformControls.attach(fresh.root);
  } else if (type === "collider") {
    collidersGroup.remove(root);
    const fresh = spawnColliderObject(data);
    if (wasSelected) transformControls.attach(fresh.root);
  }
}

function deleteItem(type, id) {
  pushUndoSnapshot();
  if (type === "prop") {
    state.layout.props = state.layout.props.filter((p) => p.id !== id);
  } else if (type === "marker") {
    state.layout.markers = state.layout.markers.filter((m) => m.id !== id);
  } else if (type === "collider") {
    state.layout.colliders = state.layout.colliders.filter((c) => c.id !== id);
  }
  const entry = objectMap.get(id);
  if (entry) {
    if (state.selected?.id === id) {
      transformControls.detach();
      state.selected = null;
    }
    entry.root.parent?.remove(entry.root);
    objectMap.delete(id);
    for (let i = pickables.length - 1; i >= 0; i--) {
      if (pickables[i].userData.itemId === id) {
        pickables.splice(i, 1);
      }
    }
  }
  renderOutliner();
  renderInspector();
  setStatus(`Deleted ${type}`);
}

async function duplicateSelected() {
  if (!state.selected) return;
  const entry = objectMap.get(state.selected.id);
  if (!entry) return;

  pushUndoSnapshot();
  const copy = cloneJson(entry.data);
  copy.id = makeId(entry.type);
  copy.name = `${copy.name} Copy`;
  copy.position = [
    round3(copy.position[0] + state.gridStep),
    copy.position[1],
    round3(copy.position[2]),
  ];

  if (entry.type === "prop") {
    state.layout.props.push(copy);
    await spawnPropObject(copy);
  } else if (entry.type === "marker") {
    state.layout.markers.push(copy);
    spawnMarkerObject(copy);
  } else if (entry.type === "collider") {
    state.layout.colliders.push(copy);
    spawnColliderObject(copy);
  }
  selectItem(entry.type, copy.id);
  setStatus(`Duplicated ${copy.name}`);
}

function focusSelected() {
  if (!state.selected) return;
  const entry = objectMap.get(state.selected.id);
  if (!entry) return;
  const pos = entry.root.position;
  orbitControls.target.copy(pos);
  camera.position.set(pos.x + 8, pos.y + 8, pos.z + 10);
  orbitControls.update();
}

// --- Outliner & Inspector Rendering ---
function renderOutliner() {
  const props = state.layout.props || [];
  const markers = state.layout.markers || [];
  const colliders = state.layout.colliders || [];
  outlinerCount.textContent = String(props.length + markers.length + colliders.length);

  outlinerList.innerHTML = "";

  const appendGroup = (label, type, items) => {
    if (items.length === 0) return;
    const hdr = document.createElement("div");
    hdr.className = "outliner-group-label";
    hdr.textContent = `${label} (${items.length})`;
    outlinerList.appendChild(hdr);

    for (const item of items) {
      const row = document.createElement("div");
      row.className =
        "outliner-row" + (state.selected?.id === item.id ? " selected" : "");
      const title = document.createElement("span");
      title.className = "outliner-row-title";
      title.textContent = item.name || item.kind || item.id;
      row.appendChild(title);

      const delBtn = document.createElement("button");
      delBtn.className = "outliner-del";
      delBtn.textContent = "x";
      delBtn.title = "Delete";
      delBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        deleteItem(type, item.id);
      });
      row.appendChild(delBtn);

      row.addEventListener("click", () => selectItem(type, item.id));
      outlinerList.appendChild(row);
    }
  };

  appendGroup("Props", "prop", props);
  appendGroup("Markers", "marker", markers);
  appendGroup("Colliders", "collider", colliders);
}

function makeVec3Row(labelText, values, step, onCommit) {
  const wrap = document.createElement("div");
  wrap.className = "inspector-field";
  const lbl = document.createElement("span");
  lbl.textContent = labelText;
  wrap.appendChild(lbl);

  const grid = document.createElement("div");
  grid.className = "form-grid-3";
  const axes = ["X", "Y", "Z"];
  axes.forEach((axis, idx) => {
    const axisLbl = document.createElement("label");
    axisLbl.textContent = axis;
    const inp = document.createElement("input");
    inp.type = "number";
    inp.step = String(step);
    inp.value = String(round3(values[idx] ?? 0));
    inp.addEventListener("change", () => {
      const next = [...values];
      next[idx] = Number(inp.value) || 0;
      onCommit(next);
    });
    axisLbl.appendChild(inp);
    grid.appendChild(axisLbl);
  });
  wrap.appendChild(grid);
  return wrap;
}

function renderInspector() {
  if (!state.selected || !objectMap.has(state.selected.id)) {
    inspectorKind.textContent = "None";
    inspectorBody.innerHTML =
      '<p class="hint">Select a prop, marker, or collider in the viewport or outliner.</p>';
    return;
  }

  const entry = objectMap.get(state.selected.id);
  const { type, data, root } = entry;
  inspectorKind.textContent = type.toUpperCase();
  inspectorBody.innerHTML = "";

  // Name
  const nameField = document.createElement("label");
  nameField.className = "inspector-field";
  nameField.textContent = "Name";
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.value = data.name || "";
  nameInput.addEventListener("change", () => {
    pushUndoSnapshot();
    data.name = nameInput.value.trim() || data.id;
    renderOutliner();
  });
  nameField.appendChild(nameInput);
  inspectorBody.appendChild(nameField);

  // Position
  inspectorBody.appendChild(
    makeVec3Row("Position (m)", data.position, 0.25, (next) => {
      pushUndoSnapshot();
      data.position = next.map(round3);
      root.position.set(...data.position);
      renderInspector();
    })
  );

  if (type === "prop") {
    const degRot = (data.rotation || [0, 0, 0]).map((r) => round3(r * RAD2DEG));
    inspectorBody.appendChild(
      makeVec3Row("Rotation (deg)", degRot, 15, (nextDeg) => {
        pushUndoSnapshot();
        data.rotation = nextDeg.map((d) => round3(d * DEG2RAD));
        root.rotation.set(...data.rotation);
        renderInspector();
      })
    );

    inspectorBody.appendChild(
      makeVec3Row("Scale", data.scale || [1, 1, 1], 0.1, (next) => {
        pushUndoSnapshot();
        data.scale = next.map((v) => Math.max(0.05, round3(v)));
        root.scale.set(...data.scale);
        renderInspector();
      })
    );

    // Collider Mode
    const colField = document.createElement("label");
    colField.className = "inspector-field";
    colField.textContent = "Collider Mode";
    const colSelect = document.createElement("select");
    for (const optVal of ["auto_box", "none", "custom_box"]) {
      const opt = document.createElement("option");
      opt.value = optVal;
      opt.textContent = optVal;
      if ((data.collider || "auto_box") === optVal) opt.selected = true;
      colSelect.appendChild(opt);
    }
    colSelect.addEventListener("change", () => {
      pushUndoSnapshot();
      data.collider = colSelect.value;
      if (data.collider === "custom_box") {
        data.colliderSize = data.colliderSize || [2, 2, 2];
        data.colliderOffset = data.colliderOffset || [0, 1, 0];
      }
      updatePropColliderHelper(entry);
      renderInspector();
    });
    colField.appendChild(colSelect);
    inspectorBody.appendChild(colField);

    if (data.collider === "custom_box") {
      inspectorBody.appendChild(
        makeVec3Row("Collider Size (W/H/D)", data.colliderSize || [2, 2, 2], 0.25, (next) => {
          pushUndoSnapshot();
          data.colliderSize = next.map((v) => Math.max(0.1, round3(v)));
          updatePropColliderHelper(entry);
        })
      );
      inspectorBody.appendChild(
        makeVec3Row("Collider Offset", data.colliderOffset || [0, 1, 0], 0.25, (next) => {
          pushUndoSnapshot();
          data.colliderOffset = next.map(round3);
          updatePropColliderHelper(entry);
        })
      );
    }
  } else {
    // Marker or Collider
    const rotField = document.createElement("label");
    rotField.className = "inspector-field";
    rotField.textContent = "Rotation Y (deg)";
    const rotInput = document.createElement("input");
    rotInput.type = "number";
    rotInput.step = "15";
    rotInput.value = String(round3((data.rotationY || 0) * RAD2DEG));
    rotInput.addEventListener("change", () => {
      pushUndoSnapshot();
      data.rotationY = round3((Number(rotInput.value) || 0) * DEG2RAD);
      root.rotation.set(0, data.rotationY, 0);
    });
    rotField.appendChild(rotInput);
    inspectorBody.appendChild(rotField);

    inspectorBody.appendChild(
      makeVec3Row("Size (W/H/D)", data.size || [1.5, 2, 1.5], 0.25, (next) => {
        pushUndoSnapshot();
        data.size = next.map((v) => Math.max(0.2, round3(v)));
        rebuildEntryMesh(entry);
      })
    );

    if (type === "marker") {
      const waveField = document.createElement("label");
      waveField.className = "inspector-field";
      waveField.textContent = "Wave";
      const waveInput = document.createElement("input");
      waveInput.type = "number";
      waveInput.min = "0";
      waveInput.step = "1";
      waveInput.value = String(data.wave ?? 1);
      waveInput.addEventListener("change", () => {
        pushUndoSnapshot();
        data.wave = Math.max(0, Math.round(Number(waveInput.value) || 0));
      });
      waveField.appendChild(waveInput);
      inspectorBody.appendChild(waveField);

      const tagField = document.createElement("label");
      tagField.className = "inspector-field";
      tagField.textContent = "Tag";
      const tagInput = document.createElement("input");
      tagInput.type = "text";
      tagInput.value = data.tag || "";
      tagInput.addEventListener("change", () => {
        pushUndoSnapshot();
        data.tag = tagInput.value.trim();
      });
      tagField.appendChild(tagInput);
      inspectorBody.appendChild(tagField);
    }
  }

  // Action buttons
  const actions = document.createElement("div");
  actions.className = "inspector-actions";

  const dupBtn = document.createElement("button");
  dupBtn.textContent = "Duplicate (Ctrl+D)";
  dupBtn.addEventListener("click", duplicateSelected);
  actions.appendChild(dupBtn);

  if (type === "prop") {
    const resetBtn = document.createElement("button");
    resetBtn.textContent = "Reset Rot/Scale";
    resetBtn.addEventListener("click", () => {
      pushUndoSnapshot();
      data.rotation = [0, 0, 0];
      data.scale = [1, 1, 1];
      root.rotation.set(0, 0, 0);
      root.scale.set(1, 1, 1);
      renderInspector();
    });
    actions.appendChild(resetBtn);
  }

  const delBtn = document.createElement("button");
  delBtn.className = "danger-btn";
  delBtn.textContent = "Delete";
  delBtn.addEventListener("click", () => deleteItem(type, data.id));
  actions.appendChild(delBtn);

  inspectorBody.appendChild(actions);
}

// --- Ghost Placement Mode ---
function clearGhost() {
  if (state.ghostObj) {
    ghostGroup.remove(state.ghostObj);
    state.ghostObj = null;
  }
  state.placement = null;
  placementBanner.classList.add("hidden");
  document
    .querySelectorAll(".asset-card.placing, .palette-action.placing")
    .forEach((el) => el.classList.remove("placing"));
}

async function startPropPlacement(asset) {
  clearGhost();
  state.placement = { type: "prop", asset };
  state.ghostRotationY = 0;
  placementText.textContent = `Placing Prop: ${asset.label}`;
  placementBanner.classList.remove("hidden");

  document
    .querySelectorAll(`.asset-card[data-res="${CSS.escape(asset.resPath)}"]`)
    .forEach((el) => el.classList.add("placing"));

  try {
    const template = await loadGltfTemplate(asset.url);
    if (!state.placement || state.placement.asset?.resPath !== asset.resPath) return;
    const ghost = template.clone(true);
    ghost.traverse((child) => {
      if (child.isMesh && child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const cloned = mats.map((m) => {
          const nm = m.clone();
          nm.transparent = true;
          nm.opacity = 0.58;
          return nm;
        });
        child.material = Array.isArray(child.material) ? cloned : cloned[0];
      }
    });
    ghost.position.set(0, state.layout.arena.floorY || 0, 0);
    state.ghostObj = ghost;
    ghostGroup.add(ghost);
    setStatus(`Ghost placement active: ${asset.label}`);
  } catch (err) {
    console.error(err);
    setStatus(`Error loading ${asset.label}`);
  }
}

function startMarkerPlacement(kind, btnEl) {
  clearGhost();
  state.placement = { type: "marker", kind };
  state.ghostRotationY = 0;
  placementText.textContent = `Placing Marker: ${kind}`;
  placementBanner.classList.remove("hidden");
  btnEl?.classList.add("placing");

  const defaultSize =
    kind === "gate" ? [6, 3.5, 0.8] : kind === "trigger" ? [6, 3, 4] : [1.5, 2, 1.5];
  const ghost = createMarkerMesh({
    kind,
    position: [0, state.layout.arena.floorY || 0, 0],
    rotationY: 0,
    size: defaultSize,
  });
  state.ghostObj = ghost;
  ghostGroup.add(ghost);
}

function startColliderPlacement(btnEl) {
  clearGhost();
  state.placement = { type: "collider" };
  state.ghostRotationY = 0;
  placementText.textContent = "Placing Blocking Collider";
  placementBanner.classList.remove("hidden");
  btnEl?.classList.add("placing");

  const ghost = createColliderMesh({
    position: [0, state.layout.arena.floorY || 0, 0],
    rotationY: 0,
    size: [3, 3, 1.5],
  });
  state.ghostObj = ghost;
  ghostGroup.add(ghost);
}

async function commitGhostAt(pos) {
  if (!state.placement) return;
  pushUndoSnapshot();
  const floorY = Number(state.layout.arena.floorY) || 0;
  const p = [snapValue(pos.x, state.gridStep), floorY, snapValue(pos.z, state.gridStep)];

  if (state.placement.type === "prop") {
    const asset = state.placement.asset;
    const prop = {
      id: makeId("prop"),
      asset: asset.resPath,
      name: asset.label,
      position: p,
      rotation: [0, round3(state.ghostRotationY), 0],
      scale: [1, 1, 1],
      collider: "auto_box",
    };
    state.layout.props.push(prop);
    await spawnPropObject(prop);
    selectItem("prop", prop.id);
    setStatus(`Placed ${prop.name}`);
  } else if (state.placement.type === "marker") {
    const kind = state.placement.kind;
    const size =
      kind === "gate" ? [6, 3.5, 0.8] : kind === "trigger" ? [6, 3, 4] : [1.5, 2, 1.5];
    const marker = {
      id: makeId("marker"),
      kind,
      name: kind.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      position: p,
      rotationY: round3(state.ghostRotationY),
      size,
      wave: kind === "enemy_spawn" ? 1 : 0,
      tag: kind,
    };
    state.layout.markers.push(marker);
    spawnMarkerObject(marker);
    selectItem("marker", marker.id);
    setStatus(`Placed marker: ${marker.name}`);
  } else if (state.placement.type === "collider") {
    const collider = {
      id: makeId("col"),
      name: "Blocking Box",
      position: p,
      rotationY: round3(state.ghostRotationY),
      size: [3, 3, 1.5],
    };
    state.layout.colliders.push(collider);
    spawnColliderObject(collider);
    selectItem("collider", collider.id);
    setStatus("Placed blocking collider");
  }
}

// --- Asset Palette Rendering ---
function renderKitFilters() {
  const kits = ["all", ...new Set(state.assets.map((a) => a.kit))];
  kitFiltersEl.innerHTML = "";
  for (const kit of kits) {
    const btn = document.createElement("button");
    btn.className = "pill-btn" + (state.activeKit === kit ? " active" : "");
    btn.textContent = kit.replace("_", " ");
    btn.addEventListener("click", () => {
      state.activeKit = kit;
      renderKitFilters();
      renderAssetList();
    });
    kitFiltersEl.appendChild(btn);
  }
}

function renderAssetList() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.assets.filter((a) => {
    if (state.activeKit !== "all" && a.kit !== state.activeKit) return false;
    if (q && !a.label.toLowerCase().includes(q) && !a.kit.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  assetListEl.innerHTML = "";
  if (filtered.length === 0) {
    assetListEl.innerHTML = '<p class="hint">No matching .glb assets found.</p>';
    return;
  }

  for (const asset of filtered) {
    const btn = document.createElement("button");
    btn.className = "asset-card";
    btn.dataset.res = asset.resPath;
    if (state.placement?.asset?.resPath === asset.resPath) {
      btn.classList.add("placing");
    }

    const nameSpan = document.createElement("span");
    nameSpan.className = "asset-name";
    nameSpan.textContent = asset.label;
    btn.appendChild(nameSpan);

    const kitSpan = document.createElement("span");
    kitSpan.className = "asset-kit";
    kitSpan.textContent = asset.kit.replace("_", " ");
    btn.appendChild(kitSpan);

    btn.addEventListener("click", () => startPropPlacement(asset));
    assetListEl.appendChild(btn);
  }
}

// --- Server API ---
async function fetchAssets() {
  const res = await fetch("/api/assets");
  const data = await res.json();
  state.assets = data.assets || [];
  state.assetByResPath.clear();
  for (const asset of state.assets) {
    state.assetByResPath.set(asset.resPath, asset);
  }
  renderKitFilters();
  renderAssetList();
}

async function refreshLayoutList(selectName = null) {
  const res = await fetch("/api/layouts");
  const data = await res.json();
  const layouts = data.layouts || [];
  layoutSelect.innerHTML = "";
  for (const l of layouts) {
    const opt = document.createElement("option");
    opt.value = l.name;
    opt.textContent = l.name;
    if (selectName && l.name === selectName) opt.selected = true;
    layoutSelect.appendChild(opt);
  }
  return layouts;
}

async function loadLayoutFromServer(name) {
  const res = await fetch(`/api/layouts/${encodeURIComponent(name)}`);
  if (!res.ok) {
    setStatus(`Failed to load '${name}'`);
    return;
  }
  const parsed = await res.json();
  state.layout = parsed;
  state.undoStack = [];
  state.redoStack = [];
  updateUndoRedoButtons();
  await rebuildSceneFromLayout();
  setStatus(`Loaded ${name}.json`);
}

async function saveLayoutToServer() {
  const cleanName = layoutNameInput.value.trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanName)) {
    setStatus("Invalid layout name: use letters, numbers, '_' or '-'");
    return;
  }
  state.layout.name = cleanName;
  const res = await fetch(`/api/layouts/${encodeURIComponent(cleanName)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state.layout),
  });
  const body = await res.json();
  if (!res.ok) {
    setStatus(`Save error: ${body.error || res.statusText}`);
    return;
  }
  await refreshLayoutList(cleanName);
  setStatus(`Saved to ${body.resPath}`);
}

async function applyStageToGame() {
  const cleanName = layoutNameInput.value.trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanName)) {
    setStatus("Invalid layout name: use letters, numbers, '_' or '-'");
    return;
  }
  state.layout.name = cleanName;
  const res = await fetch("/api/apply-stage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mission: "chapter_01_river_road",
      layoutName: cleanName,
      layout: state.layout,
    }),
  });
  const body = await res.json();
  if (!res.ok) {
    setStatus(`Apply error: ${body.error || res.statusText}`);
    return;
  }
  await refreshLayoutList(cleanName);
  setStatus(`Applied '${cleanName}' to Chapter 1 in-game (${body.layoutPath})`);
}

// --- Viewport Pointer & Gizmo Events ---
let pointerDownPos = { x: 0, y: 0 };

function updatePointerNDC(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
}

renderer.domElement.addEventListener("pointermove", (ev) => {
  updatePointerNDC(ev);
  raycaster.setFromCamera(pointerNDC, camera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(floorPlane, hit)) {
    const sx = snapValue(hit.x, state.gridStep);
    const sy = state.layout.arena.floorY || 0;
    const sz = snapValue(hit.z, state.gridStep);
    statusCoordsEl.textContent = `X: ${sx.toFixed(2)}  Y: ${sy.toFixed(2)}  Z: ${sz.toFixed(2)}`;
    if (state.ghostObj) {
      state.ghostObj.position.set(sx, sy, sz);
      state.ghostObj.rotation.y = state.ghostRotationY;
    }
  }
});

renderer.domElement.addEventListener("pointerdown", (ev) => {
  pointerDownPos = { x: ev.clientX, y: ev.clientY };
  if (ev.button === 2 && state.placement) {
    clearGhost();
    setStatus("Placement cancelled");
  }
});

renderer.domElement.addEventListener("contextmenu", (ev) => {
  if (state.placement) ev.preventDefault();
});

renderer.domElement.addEventListener("pointerup", (ev) => {
  if (ev.button !== 0) return;
  const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
  if (dist > 5) return;
  if (transformControls.dragging) return;

  updatePointerNDC(ev);
  raycaster.setFromCamera(pointerNDC, camera);

  if (state.placement) {
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(floorPlane, hit)) {
      commitGhostAt(hit);
    }
    return;
  }

  const hits = raycaster.intersectObjects(pickables, false);
  if (hits.length > 0) {
    const first = hits[0].object;
    selectItem(first.userData.itemType, first.userData.itemId);
  } else {
    selectItem(null, null);
  }
});

transformControls.addEventListener("dragging-changed", (ev) => {
  orbitControls.enabled = !ev.value;
  if (ev.value) {
    pushUndoSnapshot();
  } else if (state.selected && objectMap.has(state.selected.id)) {
    const entry = objectMap.get(state.selected.id);
    syncDataFromRoot(entry);
    renderInspector();
  }
});

transformControls.addEventListener("objectChange", () => {
  if (!state.selected || !objectMap.has(state.selected.id)) return;
  const entry = objectMap.get(state.selected.id);
  syncDataFromRoot(entry);
});

// --- UI Event Bindings ---
function setTransformMode(mode) {
  transformControls.setMode(mode);
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  });
}

function setCameraPreset(preset) {
  document.querySelectorAll(".cam-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.cam === preset);
  });
  const target = state.selected && objectMap.has(state.selected.id)
    ? objectMap.get(state.selected.id).root.position.clone()
    : new THREE.Vector3(0, state.layout.arena.floorY || 0, 0);

  if (preset === "iso") {
    orbitControls.target.set(target.x, target.y + 0.5, target.z - 2.7);
    camera.position.set(target.x, target.y + 14.4, target.z + 7.6);
  } else if (preset === "top") {
    orbitControls.target.set(0, state.layout.arena.floorY || 0, 0);
    camera.position.set(0, 48, 0.01);
  } else {
    orbitControls.target.set(0, state.layout.arena.floorY || 0, 0);
    camera.position.set(0, 24, 28);
  }
  orbitControls.update();
}

document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => setTransformMode(btn.dataset.mode));
});

document.querySelectorAll(".cam-btn").forEach((btn) => {
  btn.addEventListener("click", () => setCameraPreset(btn.dataset.cam));
});

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

document.querySelectorAll("[data-place-marker]").forEach((btn) => {
  btn.addEventListener("click", () => startMarkerPlacement(btn.dataset.placeMarker, btn));
});

document.getElementById("btn-add-collider").addEventListener("click", (ev) => {
  startColliderPlacement(ev.currentTarget);
});

assetSearchEl.addEventListener("input", () => {
  state.searchQuery = assetSearchEl.value;
  renderAssetList();
});

document.getElementById("snap-enabled").addEventListener("change", (ev) => {
  state.snapEnabled = ev.target.checked;
  updateSnapSettings();
});
document.getElementById("grid-step").addEventListener("change", (ev) => {
  state.gridStep = Number(ev.target.value) || 1;
  updateSnapSettings();
});
document.getElementById("angle-step").addEventListener("change", (ev) => {
  state.angleStepDeg = Number(ev.target.value) || 45;
  updateSnapSettings();
});

document.getElementById("vis-grid").addEventListener("change", (ev) => {
  state.showGrid = ev.target.checked;
  applyVisibility();
});
document.getElementById("vis-colliders").addEventListener("change", (ev) => {
  state.showColliders = ev.target.checked;
  applyVisibility();
});
document.getElementById("vis-markers").addEventListener("change", (ev) => {
  state.showMarkers = ev.target.checked;
  applyVisibility();
});

document.getElementById("btn-undo").addEventListener("click", undo);
document.getElementById("btn-redo").addEventListener("click", redo);
document.getElementById("btn-save").addEventListener("click", saveLayoutToServer);
document.getElementById("btn-apply-game").addEventListener("click", applyStageToGame);
document.getElementById("btn-load").addEventListener("click", () => {
  if (layoutSelect.value) loadLayoutFromServer(layoutSelect.value);
});
document.getElementById("btn-new").addEventListener("click", async () => {
  pushUndoSnapshot();
  const nextName = `stage_${Date.now().toString(36).slice(-4)}`;
  state.layout = createBlankLayout(nextName);
  await rebuildSceneFromLayout();
  setStatus("Created blank stage layout");
});

document.getElementById("btn-export").addEventListener("click", () => {
  const name = layoutNameInput.value.trim() || "stage_layout";
  state.layout.name = name;
  const blob = new Blob([JSON.stringify(state.layout, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.json`;
  a.click();
  URL.revokeObjectURL(url);
  setStatus(`Exported ${name}.json`);
});

document.getElementById("file-import").addEventListener("change", async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (parsed.version !== 1) throw new Error("Expected layout version 1");
    pushUndoSnapshot();
    state.layout = parsed;
    await rebuildSceneFromLayout();
    setStatus(`Imported ${file.name}`);
  } catch (err) {
    setStatus(`Import failed: ${err.message}`);
  }
  ev.target.value = "";
});

// Arena inputs
function bindArenaInput(id, key, parser = (v) => v) {
  document.getElementById(id).addEventListener("change", (ev) => {
    pushUndoSnapshot();
    const val = ev.target.type === "checkbox" ? ev.target.checked : parser(ev.target.value);
    state.layout.arena[key] = val;
    rebuildArenaVisuals();
  });
}
bindArenaInput("arena-width", "width", (v) => Math.max(8, Number(v) || 32));
bindArenaInput("arena-depth", "depth", (v) => Math.max(8, Number(v) || 40));
bindArenaInput("arena-floor-y", "floorY", (v) => Number(v) || 0);
bindArenaInput("arena-wall-height", "wallHeight", (v) => Math.max(0.5, Number(v) || 4.5));
bindArenaInput("arena-floor-style", "floorStyle");
bindArenaInput("arena-auto-walls", "autoPerimeterWalls");

// Keyboard shortcuts
window.addEventListener("keydown", (ev) => {
  const tag = document.activeElement?.tagName;
  const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
    ev.preventDefault();
    saveLayoutToServer();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
    if (isTyping) return;
    ev.preventDefault();
    if (ev.shiftKey) redo();
    else undo();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") {
    if (isTyping) return;
    ev.preventDefault();
    redo();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "d") {
    if (isTyping) return;
    ev.preventDefault();
    duplicateSelected();
    return;
  }

  if (isTyping) return;

  const key = ev.key.toLowerCase();
  if (key === "escape") {
    if (state.placement) {
      clearGhost();
      setStatus("Placement cancelled");
    } else {
      selectItem(null, null);
    }
  } else if (state.placement && (key === "q" || key === "]")) {
    state.ghostRotationY += state.angleStepDeg * DEG2RAD;
    if (state.ghostObj) state.ghostObj.rotation.y = state.ghostRotationY;
  } else if (key === "w") {
    setTransformMode("translate");
  } else if (key === "e") {
    setTransformMode("rotate");
  } else if (key === "r") {
    setTransformMode("scale");
  } else if (key === "f") {
    focusSelected();
  } else if (key === "delete" || key === "backspace") {
    if (state.selected) {
      deleteItem(state.selected.type, state.selected.id);
    }
  }
});

// --- Resize & Render Loop ---
function handleResize() {
  const width = viewportEl.clientWidth || 800;
  const height = viewportEl.clientHeight || 600;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}
window.addEventListener("resize", handleResize);

function animate() {
  requestAnimationFrame(animate);
  orbitControls.update();
  renderer.render(scene, camera);
}

// --- Boot ---
async function init() {
  handleResize();
  updateSnapSettings();
  updateUndoRedoButtons();
  await fetchAssets();
  const requestedLayout = new URLSearchParams(window.location.search).get("layout")?.trim() || "";
  const preferredLayout = requestedLayout || "versailles_hall_sample";
  const layouts = await refreshLayoutList(preferredLayout);
  const preferredExists = layouts.some((l) => l.name === preferredLayout);
  const sampleExists = layouts.some((l) => l.name === "versailles_hall_sample");
  if (preferredExists) {
    await loadLayoutFromServer(preferredLayout);
  } else if (sampleExists) {
    await loadLayoutFromServer("versailles_hall_sample");
  } else if (layouts.length > 0) {
    await loadLayoutFromServer(layouts[0].name);
  } else {
    await rebuildSceneFromLayout();
  }
  animate();
  setStatus(`Ready — ${state.assets.length} GLB assets loaded`);
}

init();
