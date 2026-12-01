import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const OUT_FILE = path.join(REPO_ROOT, "src/levels/layouts/chapter_01_river_road.json");

// RiverRoadLayout.gd spans river Z in [-187, +13] (ground center at z = -87.0).
// Adding +87.0 centers the 28m x 200m corridor in [-100, +100] inside Stage Designer.
const Z_OFFSET = 87.0;

const round3 = (n) => Math.round(n * 1000) / 1000;
const zOf = (riverZ) => round3(riverZ + Z_OFFSET);

const props = [];
const markers = [];
const colliders = [];

let propIdx = 1;
let markerIdx = 1;
let colliderIdx = 1;

function addProp(assetFile, name, [x, y, riverZ], rotY = 0, scale = [1, 1, 1], collider = "auto_box") {
  props.push({
    id: `ch1_prop_${propIdx++}`,
    asset: `res://src/levels/river_road/assets/${assetFile}`,
    name,
    position: [round3(x), round3(y), zOf(riverZ)],
    rotation: [0, round3(rotY), 0],
    scale: scale.map(round3),
    collider,
  });
}

function addMarker(kind, name, [x, y, riverZ], size, { rotationY = 0, wave = 0, tag = "" } = {}) {
  markers.push({
    id: `ch1_marker_${markerIdx++}`,
    kind,
    name,
    position: [round3(x), round3(y), zOf(riverZ)],
    rotationY: round3(rotationY),
    size: size.map(round3),
    wave,
    tag,
  });
}

// RiverRoadLayout._add_box_collision stores centerY; Stage Designer colliders store bottomY.
function addCollider(name, x, centerY, riverZ, [w, h, d], rotationY = 0) {
  colliders.push({
    id: `ch1_col_${colliderIdx++}`,
    name,
    position: [round3(x), round3(centerY - h * 0.5), zOf(riverZ)],
    rotationY: round3(rotationY),
    size: [round3(w), round3(h), round3(d)],
  });
}

function addThresholdColliders(zoneLabel, riverZ, halfOpening) {
  const width = 13.6 - halfOpening;
  for (const side of [-1, 1]) {
    const sideLabel = side < 0 ? "W" : "E";
    addCollider(
      `${zoneLabel} Threshold ${sideLabel}`,
      side * (halfOpening + width * 0.5),
      0.72,
      riverZ,
      [width, 1.44, 0.6]
    );
  }
}

// --- Player Spawn (RiverRoad.tscn: Antoine at (0, 0, 7.5)) ---
addMarker("player_spawn", "Antoine Spawn (Banquet Hall)", [0, 0, 7.5], [1.5, 2, 1.5], {
  wave: 0,
  tag: "start",
});

// --- Stage 1: Banquet Hall ---
addProp("solterre_solar_arch.glb", "Banquet Solar Arch", [0, 0, -7.5], 0, [1, 1, 1], "none");
addCollider("Banquet Arch Pillar W", -4.55, 2.3, -7.5, [0.86, 3.5, 0.95]);
addCollider("Banquet Arch Pillar E", 4.55, 2.3, -7.5, [0.86, 3.5, 0.95]);

for (const side of [-1, 1]) {
  const sLabel = side < 0 ? "W" : "E";
  for (const rz of [-6.0, 0.0, 6.0]) {
    addCollider(`Banquet Pillar ${sLabel} (${zOf(rz)})`, side * 7.7, 1.55, rz, [0.98, 3.1, 0.98]);
  }
  addProp(
    "solterre_banquet_wreckage.glb",
    `Banquet Wreckage ${sLabel}`,
    [side * 5.7, 0, 4.0],
    Math.PI * 0.5,
    [1, 1, 1],
    "auto_box"
  );
}
addThresholdColliders("Hall Service", -9.5, 2.6);

// --- Stage 2: Shutters Gallery ---
for (const rz of [-15.0, -22.0, -29.0]) {
  for (const side of [-1, 1]) {
    const sLabel = side < 0 ? "W" : "E";
    addCollider(`Gallery Plinth ${sLabel} (${zOf(rz)})`, side * 10.0, 0.75, rz, [0.55, 1.5, 1.0]);
    addCollider(
      `Gallery Barrier ${sLabel} (${zOf(rz + 1.5)})`,
      side * 7.0,
      0.45,
      rz + 1.5,
      [2.4, 0.9, 1.2],
      side * 0.12
    );
  }
}
addProp("bormes_security_console.glb", "Gallery Shutter Console W", [-7.2, 0, -16.0], 0, [1, 1, 1], "auto_box");
addProp("bormes_security_console.glb", "Gallery Shutter Console E", [7.2, 0, -28.0], 0, [1, 1, 1], "auto_box");
addMarker("interactable", "Gallery Shutter W", [-7.2, 0, -16.0], [1.4, 2, 1.4], { wave: 2, tag: "gallery_shutter" });
addMarker("interactable", "Gallery Shutter E", [7.2, 0, -28.0], [1.4, 2, 1.4], { wave: 2, tag: "gallery_shutter" });
addThresholdColliders("Gallery Shutter", -33.0, 3.0);

// --- Stage 3: West Colonnade ---
for (const rz of [-36.0, -43.0, -50.0]) {
  for (const side of [-1, 1]) {
    const sLabel = side < 0 ? "W" : "E";
    addCollider(`Colonnade Pillar ${sLabel} (${zOf(rz)})`, side * 9.1, 1.7, rz, [1.22, 3.1, 1.22]);
  }
}
const ARTILLERY_Z = [-39.0, -45.0, -51.0];
ARTILLERY_Z.forEach((rz, idx) => {
  const debrisSide = idx % 2 === 0 ? -1 : 1;
  addProp(
    "solterre_artillery_rubble.glb",
    `Colonnade Artillery Rubble ${idx + 1}`,
    [debrisSide * 5.5, 0, rz + debrisSide * 1.4],
    debrisSide * 0.12,
    [0.85, 0.85, 0.85],
    "auto_box"
  );
  addMarker("trigger", `Artillery Strike Zone ${idx + 1}`, [0, 0, rz], [20, 2, 2.5], {
    wave: 3,
    tag: "artillery",
  });
});
addThresholdColliders("West Colonnade", -54.0, 4.0);

// --- Stage 4: Retainer Triage ---
addProp("solterre_field_stretcher.glb", "Triage Field Stretcher", [-8.0, 0, -60.0], -0.16, [1, 1, 1], "auto_box");
addMarker("interactable", "Retainer Triage", [-8.0, 0, -60.0], [1.4, 2, 1.4], { wave: 4, tag: "triage_choice" });
addCollider("Triage Cover E", 6.8, 0.48, -64.0, [3.2, 0.96, 1.4], 0.18);
addCollider("Triage Marble Cover W", -4.5, 0.3, -67.0, [2.5, 0.6, 1.0], -0.3);
addThresholdColliders("Triage Route", -70.0, 4.5);

// --- Stage 5: Spotter Courtyard ---
for (const side of [-1, 1]) {
  const sLabel = side < 0 ? "W" : "E";
  addCollider(`Courtyard Marble Cover ${sLabel}`, side * 9.7, 0.42, -75.5, [3.2, 0.84, 2.6], side * 0.18);
  addCollider(`Courtyard Steel Cover ${sLabel}`, side * 6.2, 0.35, -82.0, [2.5, 0.7, 1.1], side * -0.22);
}
addProp("bonalato_targeting_relay.glb", "Spotter Targeting Relay", [7.6, 0, -77.5], 0, [1, 1, 1], "none");
addCollider("Targeting Relay Base", 7.6, 0.17, -77.5, [2.8, 0.34, 2.5]);
addCollider("Targeting Relay Mast W", 7.6 - 0.76, 2.1, -77.5, [0.45, 2.9, 0.98]);
addCollider("Targeting Relay Mast E", 7.6 + 0.76, 2.1, -77.5, [0.45, 2.9, 0.98]);
addMarker("interactable", "Targeting Relay", [7.6, 0, -77.5], [1.4, 2, 1.4], { wave: 5, tag: "relay" });
addThresholdColliders("Courtyard Blast", -87.0, 3.4);

// --- Stage 6: Adrienne's Stand ---
addProp("bonalato_blast_door_frame.glb", "Adrienne Blast Door Frame", [0, 0, -100.7], 0, [1, 1, 1], "none");
addCollider("Blast Frame Pier W", -3.55, 2.09, -100.7, [0.92, 4.18, 1.35]);
addCollider("Blast Frame Pier E", 3.55, 2.09, -100.7, [0.92, 4.18, 1.35]);
addCollider("Blast Frame Lintel", 0.0, 4.0, -100.7, [8.2, 0.72, 1.55]);
for (const side of [-1, 1]) {
  const sLabel = side < 0 ? "W" : "E";
  addCollider(`Adrienne Side Bulwark ${sLabel}`, side * 8.0, 0.88, -96.0, [3.0, 1.76, 1.0]);
  addCollider(`Adrienne Angled Cover ${sLabel}`, side * 4.7, 0.48, -101.0, [2.8, 0.96, 1.2], side * 0.26);
}
addThresholdColliders("Adrienne Blast", -104.0, 3.5);

// --- Stage 7: Royal Wing ---
addProp("solterre_solar_arch.glb", "Royal Wing Solar Arch", [0, 0, -124.0], 0, [0.76, 0.76, 0.76], "none");
addCollider("Royal Wing Arch Pillar W", -3.458, 1.748, -124.0, [0.654, 2.66, 0.722]);
addCollider("Royal Wing Arch Pillar E", 3.458, 1.748, -124.0, [0.654, 2.66, 0.722]);
for (const side of [-1, 1]) {
  const sLabel = side < 0 ? "W" : "E";
  addCollider(`Royal Wing Bulkhead N ${sLabel}`, side * 10.7, 0.8, -111.0, [0.5, 1.6, 6.0]);
  addCollider(`Royal Wing Bulkhead S ${sLabel}`, side * 10.7, 0.8, -120.0, [0.5, 1.6, 6.0]);
}
addProp("bormes_security_console.glb", "Royal Wing Lock Console W", [-7.0, 0, -110.0], 0, [1, 1, 1], "auto_box");
addProp("bormes_security_console.glb", "Royal Wing Lock Console E", [7.0, 0, -119.0], 0, [1, 1, 1], "auto_box");
addMarker("interactable", "Royal Wing Lock W", [-7.0, 0, -110.0], [1.4, 2, 1.4], { wave: 7, tag: "wing_lock" });
addMarker("interactable", "Royal Wing Lock E", [7.0, 0, -119.0], [1.4, 2, 1.4], { wave: 7, tag: "wing_lock" });
addThresholdColliders("Royal Wing Security", -126.0, 3.0);

// --- Stage 8: Capture Room ---
addProp("solterre_shattered_rosette.glb", "Capture Room Shattered Rosette", [7.2, 0, -134.0], -Math.PI * 0.5, [1, 1, 1], "auto_box");
for (const side of [-1, 1]) {
  const sLabel = side < 0 ? "W" : "E";
  addCollider(`Capture Room Wall ${sLabel}`, side * 7.7, 1.2, -134.0, [0.7, 2.4, 12.0]);
  addCollider(`Capture Room Plinth ${sLabel}`, side * 7.1, 0.5, -132.0, [1.0, 1.0, 2.0]);
}
addThresholdColliders("Capture Route", -142.0, 4.0);

// --- Stage 9: Lower Passage ---
for (const side of [-1, 1]) {
  const sLabel = side < 0 ? "W" : "E";
  addCollider(`Lower Passage Wall ${sLabel}`, side * 7.6, 1.0, -152.0, [0.55, 2.0, 20.0]);
}
addCollider("Lower Passage Cover", 3.4, 0.45, -148.0, [2.4, 0.9, 1.2], 0.22);
addProp("seine_floodgate_handwheel.glb", "Floodgate Handwheel", [-5.6, 0, -151.0], 0, [1, 1, 1], "auto_box");
addMarker("interactable", "Floodgate Handwheel", [-5.6, 0, -151.0], [1.4, 2, 1.4], { wave: 9, tag: "floodgate" });
addThresholdColliders("Lower Floodgate", -162.0, 3.5);

// --- Stage 10: River Landing ---
for (const side of [-1, 1]) {
  const sLabel = side < 0 ? "W" : "E";
  addProp("seine_mooring_post.glb", `River Landing Mooring Post ${sLabel}`, [side * 8.8, 0, -179.5], 0, [1, 1, 1], "auto_box");
  addCollider(`River Landing Cover ${sLabel}`, side * 7.2, 0.44, -172.0, [2.2, 0.88, 1.5]);
  addCollider(`River Landing Parapet ${sLabel}`, side * 6.0, 0.46, -181.0, [7.5, 0.92, 0.65]);
}
addMarker("trigger", "Seine Extraction Point", [0, 0, -182.0], [4.8, 2.5, 4.0], { wave: 10, tag: "extraction" });

// --- 9 Sector Gates ---
const GATES = [
  ["HallServiceGate", -9.5, 5.2, "stage_1"],
  ["GalleryShutterGate", -33.0, 6.0, "stage_2"],
  ["WestColonnadeGate", -54.0, 8.0, "stage_3"],
  ["TriageRouteGate", -70.0, 9.0, "stage_4"],
  ["CourtyardBlastGate", -87.0, 6.8, "stage_5"],
  ["AdrienneBlastDoor", -104.0, 7.0, "stage_6"],
  ["RoyalWingSecurityGate", -126.0, 6.0, "stage_7"],
  ["CaptureRouteGate", -142.0, 8.0, "stage_8"],
  ["LowerFloodgate", -162.0, 7.0, "stage_9"],
];
for (const [name, rz, width, tag] of GATES) {
  addMarker("gate", name, [0, 0, rz], [width, 2.6, 0.5], { wave: 0, tag });
}

// --- 10 Stage Enemy Encounter Spawns (RiverRoad.gd STAGE_SPAWN_Z) ---
const STAGES = [
  [-2.0, 1, "Stage 01 — Banquet Breach"],
  [-22.0, 2, "Stage 02 — Shutters Gallery"],
  [-43.0, 3, "Stage 03 — West Colonnade"],
  [-61.0, 4, "Stage 04 — Retainer Triage"],
  [-78.0, 5, "Stage 05 — Spotter Courtyard"],
  [-96.0, 6, "Stage 06 — Adrienne Stand"],
  [-115.0, 7, "Stage 07 — Royal Wing"],
  [-134.0, 8, "Stage 08 — Capture Room"],
  [-152.0, 9, "Stage 09 — Lower Passage"],
  [-172.0, 10, "Stage 10 — River Landing"],
];
for (const [rz, wave, label] of STAGES) {
  addMarker("enemy_spawn", label, [0, 0, rz], [2, 2, 2], { wave, tag: `stage_${wave}` });
}

const layout = {
  version: 1,
  name: "chapter_01_river_road",
  arena: {
    width: 28,
    depth: 200,
    floorY: 0,
    floorStyle: "stone",
    wallHeight: 2.4,
    autoPerimeterWalls: true,
  },
  props,
  markers,
  colliders,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(layout, null, 2) + "\n", "utf8");

console.log(
  `Wrote ${OUT_FILE}: ${props.length} props, ${markers.length} markers, ${colliders.length} colliders.`
);
