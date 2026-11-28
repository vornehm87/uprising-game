import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  THREE,
  loadBaseCharacter,
  assignRigidBoneWeight,
  assignCapsuleWeights,
  mergeRiggedGeometries,
  createBoundSkinnedMesh,
  createProceduralDataTexture,
  compileClipsFromJson,
} from '../../../../.agents/skills/uprising-character-3d/scripts/lib/rig-kit.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_MALE_GLB = path.resolve(
  __dirname,
  '../../../../.agents/skills/uprising-character-3d/resources/base_male.glb'
);

export const meta = {
  name: 'bonded_serf_reimagined',
  tier: 'enemy',
  expectedHeight: 1.8,
};

// ---------------------------------------------------------------------------
// 512x512 Single Gear Atlas (4x4 grid of 128x128 tiles)
// ---------------------------------------------------------------------------
// [0] Off-white Smock Cloth, [1] Charcoal Undersuit/Trim, [2] Gunmetal Steel, [3] Amber/Orange Insignia
// [4] Ceramic Mask (Eyes + Seam + Scar), [5] Tactical Pouches/Rig, [6] Shock-Pipe Steel, [7] Crimson Compliance Core
// [8] Boot Leather, [9] Inner Hood Shadow, [10] Grip Wrap Tape, [11] Shock-Pipe Hazard Tip
const ATLAS_SIZE = 512;

function setAtlasUVs(geo, tileIndex, pad = 0.09) {
  const col = tileIndex % 4;
  const row = Math.floor(tileIndex / 4);
  const u0 = col * 0.25 + pad * 0.25;
  const u1 = (col + 1) * 0.25 - pad * 0.25;
  const v0 = row * 0.25 + pad * 0.25;
  const v1 = (row + 1) * 0.25 - pad * 0.25;

  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    const u = Math.max(0, Math.min(1, uv.getX(i)));
    const v = Math.max(0, Math.min(1, uv.getY(i)));
    uv.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
  }
  uv.needsUpdate = true;
  return geo;
}

function hashNoise(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function buildAtlasTextures() {
  function sampleTile(tile, lu, lv, x, y) {
    const n = (hashNoise(x * 0.35, y * 0.35) - 0.5) * 12;
    let r = 24, g = 26, b = 31;
    let rough = 180;
    let metal = 20;
    let er = 0, eg = 0, eb = 0;

    if (tile === 0) {
      const grime = Math.max(0, 1 - lv * 1.35) * 24;
      const fold = Math.sin(lu * Math.PI * 4) * 4;
      r = 218 - grime + fold + n * 0.5;
      g = 222 - grime + fold + n * 0.5;
      b = 228 - grime + fold + n * 0.5;
      rough = 218;
      metal = 6;
    } else if (tile === 1) {
      const weave = (x + y) % 4 === 0 ? -4 : 3;
      r = 32 + weave + n * 0.35;
      g = 36 + weave + n * 0.35;
      b = 44 + weave + n * 0.35;
      rough = 198;
      metal = 15;
    } else if (tile === 2) {
      const brushed = Math.sin(lv * 36) * 5;
      r = 76 + brushed + n * 0.3;
      g = 84 + brushed + n * 0.3;
      b = 96 + brushed + n * 0.3;
      rough = 92;
      metal = 205;
    } else if (tile === 3) {
      const border = lu < 0.08 || lu > 0.92 || lv < 0.08 || lv > 0.92;
      if (border) {
        r = 24; g = 26; b = 32;
      } else if (Math.abs(lu - 0.5) < 0.13 && lv > 0.25 && lv < 0.75) {
        r = 26; g = 28; b = 34;
      } else {
        r = 235; g = 122; b = 22;
      }
      rough = 145;
      metal = 20;
    } else if (tile === 4) {
      r = 234 + n * 0.15;
      g = 236 + n * 0.15;
      b = 242 + n * 0.15;
      rough = 85;
      metal = 18;
      const dL = Math.hypot((lu - 0.34) * 1.1, (lv - 0.54) * 0.82);
      const dR = Math.hypot((lu - 0.66) * 1.1, (lv - 0.54) * 0.82);
      if (dL < 0.105 || dR < 0.105) {
        r = 14; g = 16; b = 20;
        rough = 225;
      } else if (Math.abs((lu - 0.64) * 1.5 - (lv - 0.54)) < 0.015 && lv > 0.34 && lv < 0.76) {
        r = 42; g = 45; b = 52;
      }
      if (lv > 0.78 && lv < 0.83 && lu > 0.36 && lu < 0.64) {
        r = 55; g = 60; b = 70;
      }
    } else if (tile === 5) {
      const seam = lv > 0.76 && lv < 0.84;
      r = seam ? 54 : 24 + n * 0.3;
      g = seam ? 58 : 27 + n * 0.3;
      b = seam ? 66 : 33 + n * 0.3;
      rough = 175;
      metal = 30;
    } else if (tile === 6) {
      r = 62 + n * 0.35;
      g = 68 + n * 0.35;
      b = 76 + n * 0.35;
      rough = 95;
      metal = 210;
    } else if (tile === 7) {
      r = 255; g = 34; b = 46;
      er = 255; eg = 24; eb = 38;
      rough = 55;
      metal = 30;
    } else if (tile === 8) {
      r = 24 + n * 0.3;
      g = 26 + n * 0.3;
      b = 31 + n * 0.3;
      rough = 165;
      metal = 28;
    } else if (tile === 9) {
      r = 12; g = 14; b = 18;
      rough = 242;
      metal = 0;
    } else if (tile === 10) {
      const stripe = Math.sin((lu + lv) * 40) > 0 ? 10 : -8;
      r = 54 + stripe; g = 50 + stripe; b = 46 + stripe;
      rough = 225;
      metal = 0;
    } else if (tile === 11) {
      r = 240; g = 88; b = 24;
      er = 235; eg = 68; eb = 18;
      rough = 75;
      metal = 120;
    }

    return { r, g, b, rough, metal, er, eg, eb };
  }

  const map = createProceduralDataTexture(ATLAS_SIZE, ATLAS_SIZE, (x, y, u, v) => {
    const tile = Math.min(3, Math.floor(v * 4)) * 4 + Math.min(3, Math.floor(u * 4));
    const s = sampleTile(tile, (u * 4) % 1, (v * 4) % 1, x, y);
    return [s.r, s.g, s.b, 255];
  }, { srgb: true });

  const emissiveMap = createProceduralDataTexture(ATLAS_SIZE, ATLAS_SIZE, (x, y, u, v) => {
    const tile = Math.min(3, Math.floor(v * 4)) * 4 + Math.min(3, Math.floor(u * 4));
    const s = sampleTile(tile, (u * 4) % 1, (v * 4) % 1, x, y);
    return [s.er, s.eg, s.eb, 255];
  }, { srgb: true });

  const mrMap = createProceduralDataTexture(ATLAS_SIZE, ATLAS_SIZE, (x, y, u, v) => {
    const tile = Math.min(3, Math.floor(v * 4)) * 4 + Math.min(3, Math.floor(u * 4));
    const s = sampleTile(tile, (u * 4) % 1, (v * 4) % 1, x, y);
    return [255, s.rough, s.metal, 255];
  }, { srgb: false });

  return { map, emissiveMap, mrMap };
}

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------
function flipWinding(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i += 3) {
    for (const attr of [pos, norm, uv]) {
      if (!attr) continue;
      if (attr.itemSize === 3) {
        const x = attr.getX(i + 1), y = attr.getY(i + 1), z = attr.getZ(i + 1);
        attr.setXYZ(i + 1, attr.getX(i + 2), attr.getY(i + 2), attr.getZ(i + 2));
        attr.setXYZ(i + 2, x, y, z);
      } else if (attr.itemSize === 2) {
        const x = attr.getX(i + 1), y = attr.getY(i + 1);
        attr.setXY(i + 1, attr.getX(i + 2), attr.getY(i + 2));
        attr.setXY(i + 2, x, y);
      }
    }
  }
  if (norm) {
    for (let i = 0; i < norm.count; i++) {
      norm.setXYZ(i, -norm.getX(i), -norm.getY(i), -norm.getZ(i));
    }
    norm.needsUpdate = true;
  }
  pos.needsUpdate = true;
  return g;
}

function makeBox(w, h, d, tx, ty, tz, tile, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(tx, ty, tz);
  return setAtlasUVs(g, tile);
}

function makeTaperedCyl(rTop, rBot, h, radialSegs, heightSegs, tx, ty, tz, tile, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, radialSegs, heightSegs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(tx, ty, tz);
  return setAtlasUVs(g, tile);
}

function orientAlongSegment(geo, start, end, offset = new THREE.Vector3()) {
  const dir = new THREE.Vector3().subVectors(end, start).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5).add(offset);
  geo.applyQuaternion(q);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

function buildHoodGeometry(headPos) {
  const outer = new THREE.SphereGeometry(0.162, 16, 12, Math.PI * 0.72, Math.PI * 1.56, 0, Math.PI * 0.85);
  const pos = outer.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    if (z < 0 && y > 0) {
      const bf = Math.max(0, -z / 0.162);
      const tf = Math.max(0, y / 0.162);
      z -= 0.065 * bf * (0.4 + 0.6 * tf);
      y += 0.032 * bf * tf;
    }
    if (z > 0.03) {
      x *= 1.07;
      z += 0.025;
    }
    if (y < -0.05) {
      x *= 1.15;
      z *= 1.12;
    }
    pos.setXYZ(i, x, y, z);
  }
  outer.computeVertexNormals();
  const innerRaw = outer.clone();
  innerRaw.scale(0.94, 0.94, 0.94);
  const inner = flipWinding(innerRaw);

  const combined = mergeRiggedGeometries([
    setAtlasUVs(outer, 0),
    setAtlasUVs(inner, 9),
  ]);
  combined.translate(headPos.x, headPos.y + 0.04, headPos.z - 0.01);
  return combined;
}

function buildCeramicMaskGeometry(headPos) {
  const g = new THREE.SphereGeometry(0.114, 16, 12, Math.PI * 0.15, Math.PI * 0.70, Math.PI * 0.14, Math.PI * 0.76);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    y *= 1.22;
    z *= 0.68;
    if (y < 0) x *= 1.0 - Math.min(0.32, (-y / 0.13) * 0.32);
    pos.setXYZ(i, x, y, z);
    uv.setXY(
      i,
      Math.max(0.02, Math.min(0.98, 0.5 + x / 0.21)),
      Math.max(0.02, Math.min(0.98, 0.5 + y / 0.26))
    );
  }
  uv.needsUpdate = true;
  g.computeVertexNormals();
  const mz = headPos.z + 0.070;
  const my = headPos.y + 0.022;
  g.translate(headPos.x, my, mz);
  setAtlasUVs(g, 4, 0.06);

  const eyeL = makeTaperedCyl(0.016, 0.014, 0.014, 8, 1, headPos.x + 0.036, my + 0.016, mz + 0.062, 9, Math.PI / 2, 0.18, 0);
  const eyeR = makeTaperedCyl(0.016, 0.014, 0.014, 8, 1, headPos.x - 0.036, my + 0.016, mz + 0.062, 9, Math.PI / 2, -0.18, 0);
  return mergeRiggedGeometries([g, eyeL, eyeR]);
}

function buildSmockSkirtPanel(widthTop, widthBot, height, curveZ, tx, ty, tz, rotY, tiltX) {
  const front = new THREE.PlaneGeometry(1, height, 5, 5);
  const pos = front.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const t = 0.5 - py / height;
    const w = THREE.MathUtils.lerp(widthTop, widthBot, t);
    const arch = Math.cos(px * Math.PI) * curveZ * (0.4 + 0.6 * t);
    pos.setXYZ(i, px * w, py, arch);
  }
  front.computeVertexNormals();
  const back = flipWinding(front);
  back.translate(0, 0, -0.008);

  const combined = mergeRiggedGeometries([
    setAtlasUVs(front, 0),
    setAtlasUVs(back, 9),
  ]);
  combined.rotateX(tiltX);
  combined.rotateY(rotY);
  combined.translate(tx, ty, tz);
  return combined;
}

function buildShockPipeGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.12, 0),
    new THREE.Vector3(0, 0.22, 0),
    new THREE.Vector3(0, 0.54, 0.01),
    new THREE.Vector3(0, 0.61, 0.08),
    new THREE.Vector3(0, 0.61, 0.19),
  ]);
  const shaft = setAtlasUVs(new THREE.TubeGeometry(curve, 16, 0.020, 8, false), 6);
  const grip = makeTaperedCyl(0.025, 0.025, 0.22, 8, 1, 0, 0.02, 0, 10);
  const flange = makeTaperedCyl(0.034, 0.034, 0.05, 8, 1, 0, 0.49, 0.005, 2);
  const tipRing = makeTaperedCyl(0.027, 0.027, 0.07, 8, 1, 0, 0.61, 0.165, 11, Math.PI / 2, 0, 0);
  return mergeRiggedGeometries([shaft, grip, flange, tipRing]);
}

// ---------------------------------------------------------------------------
// Build Reimagined Bonded Serf on MakeHuman CC0 Realistic Base
// ---------------------------------------------------------------------------
export async function buildCharacter() {
  const base = await loadBaseCharacter(BASE_MALE_GLB, { targetHeight: 1.8 });
  const { root, baseMeshes, bones, boneMap, skeleton, restPos, idx } = base;

  // Style the MakeHuman base mesh as a matte dark tactical undersuit
  const undersuitMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x1b1f27),
    roughness: 0.78,
    metalness: 0.10,
  });
  for (const m of baseMeshes) {
    m.name = 'BondedSerfBody';
    m.material = undersuitMat;
    m.castShadow = true;
    m.receiveShadow = true;
  }

  // Gear PBR Atlas Material (1 material for all clothing, mask, collar, pouches, boots, weapon)
  const { map, emissiveMap, mrMap } = buildAtlasTextures();
  const gearMat = new THREE.MeshStandardMaterial({
    map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap,
    emissiveIntensity: 2.4,
    roughnessMap: mrMap,
    metalnessMap: mrMap,
    roughness: 1.0,
    metalness: 1.0,
  });

  const gearParts = [];
  const addRigid = (geo, boneName) => {
    gearParts.push(assignRigidBoneWeight(geo, idx(boneName)));
  };

  const hipsP = restPos.get('Hips');
  const spineP = restPos.get('Spine');
  const spine2P = restPos.get('spine_02') || spineP;
  const chestP = restPos.get('Chest');
  const neckP = restPos.get('Neck');
  const headP = restPos.get('Head');

  const spineSegments = [
    { boneIndex: idx('Hips'), start: hipsP, end: spineP, radius: 0.12 },
    { boneIndex: idx('Spine'), start: spineP, end: spine2P, radius: 0.13 },
    { boneIndex: idx('spine_02'), start: spine2P, end: chestP, radius: 0.13 },
    { boneIndex: idx('Chest'), start: chestP, end: neckP, radius: 0.14 },
  ];

  // 1. HOOD, CERAMIC MASK & CRIMSON BIOMETRIC COMPLIANCE COLLAR (fitted to real Head & Neck!)
  addRigid(buildCeramicMaskGeometry(headP), 'Head');
  addRigid(buildHoodGeometry(headP), 'Head');

  addRigid(makeTaperedCyl(0.088, 0.102, 0.056, 14, 1, neckP.x, neckP.y - 0.015, neckP.z + 0.012, 2), 'Neck');
  addRigid(makeBox(0.095, 0.046, 0.052, neckP.x, neckP.y - 0.015, neckP.z + 0.092, 2), 'Neck');
  addRigid(makeBox(0.072, 0.022, 0.022, neckP.x, neckP.y - 0.015, neckP.z + 0.118, 7), 'Neck'); // crimson beacon front
  addRigid(makeBox(0.074, 0.024, 0.032, neckP.x, neckP.y - 0.010, neckP.z - 0.092, 7), 'Neck'); // crimson nape node

  // 2. CORPORATE OFF-WHITE SMOCK TORSO & TACTICAL CHEST RIG (matched to MakeHuman 4-bone spine + shoulders!)
  const smockTorso = makeTaperedCyl(0.184, 0.160, 0.45, 14, 8, 0, (chestP.y + spineP.y) * 0.5 + 0.12, 0.012, 0);
  smockTorso.scale(1.25, 1.0, 0.90);
  gearParts.push(assignCapsuleWeights(smockTorso, spineSegments, 0.10));

  // Shoulder cowl yoke weighted to Chest + Shoulder.L/R so clavicles never poke through during twists
  const mantle = makeTaperedCyl(0.136, 0.252, 0.11, 14, 4, 0, neckP.y - 0.068, 0.006, 0);
  mantle.scale(1.24, 1.0, 0.66);
  gearParts.push(assignCapsuleWeights(mantle, [
    { boneIndex: idx('Chest'), start: chestP, end: neckP, radius: 0.11 },
    { boneIndex: idx('Shoulder.L'), start: restPos.get('Shoulder.L'), end: restPos.get('UpperArm.L'), radius: 0.08 },
    { boneIndex: idx('Shoulder.R'), start: restPos.get('Shoulder.R'), end: restPos.get('UpperArm.R'), radius: 0.08 },
  ], 0.09));

  // Tactical Chest Rig + Straps + Back Pack (deep enough to fully cover pectoral contours)
  const chestRig = mergeRiggedGeometries([
    makeBox(0.28, 0.22, 0.285, 0, chestP.y + 0.10, 0.028, 5),
    makeBox(0.22, 0.042, 0.032, 0, chestP.y + 0.185, 0.165, 2),
    makeBox(0.095, 0.022, 0.016, 0.055, chestP.y + 0.187, 0.178, 3), // orange corporate ID tag
    makeBox(0.050, 0.12, 0.21, -0.105, chestP.y + 0.212, 0.018, 5, 0.12, 0, 0),
    makeBox(0.050, 0.12, 0.21, 0.105, chestP.y + 0.212, 0.018, 5, 0.12, 0, 0),
    makeBox(0.19, 0.21, 0.095, 0, chestP.y + 0.10, -0.145, 5),
    makeBox(0.044, 0.088, 0.024, 0, chestP.y + 0.12, -0.192, 7),
  ]);
  gearParts.push(assignCapsuleWeights(chestRig, spineSegments, 0.10));

  // Waist Belt + 4 Front Utility Pouches
  addRigid(makeBox(0.32, 0.072, 0.255, 0, spineP.y - 0.01, 0.005, 5), 'Spine');
  for (const px of [-0.102, -0.034, 0.034, 0.102]) {
    addRigid(makeBox(0.056, 0.088, 0.060, px, spineP.y - 0.02, 0.145, 5), 'Spine');
  }

  // Split Smock Skirt Panels around MakeHuman pelvis/thighs
  const ulL = restPos.get('UpperLeg.L'), llL = restPos.get('LowerLeg.L');
  const ulR = restPos.get('UpperLeg.R'), llR = restPos.get('LowerLeg.R');
  const skirtBackSegs = [{ boneIndex: idx('Hips'), start: hipsP, end: spineP, radius: 0.18 }];
  const skirtLSegs = [
    { boneIndex: idx('Hips'), start: hipsP, end: spineP, radius: 0.12 },
    { boneIndex: idx('UpperLeg.L'), start: ulL, end: llL, radius: 0.10 },
  ];
  const skirtRSegs = [
    { boneIndex: idx('Hips'), start: hipsP, end: spineP, radius: 0.12 },
    { boneIndex: idx('UpperLeg.R'), start: ulR, end: llR, radius: 0.10 },
  ];
  gearParts.push(
    assignCapsuleWeights(buildSmockSkirtPanel(0.28, 0.36, 0.34, 0.06, 0, hipsP.y - 0.09, -0.145, Math.PI, -0.20), skirtBackSegs, 0.12),
    assignCapsuleWeights(buildSmockSkirtPanel(0.18, 0.24, 0.31, 0.045, 0.180, hipsP.y - 0.08, 0.005, Math.PI / 2, -0.18), skirtLSegs, 0.10),
    assignCapsuleWeights(buildSmockSkirtPanel(0.18, 0.24, 0.31, 0.045, -0.180, hipsP.y - 0.08, 0.005, -Math.PI / 2, -0.18), skirtRSegs, 0.10),
    assignCapsuleWeights(buildSmockSkirtPanel(0.18, 0.24, 0.22, 0.04, 0, hipsP.y - 0.05, 0.142, 0, -0.18), skirtBackSegs, 0.12)
  );

  // 3. SHORT PONCHO SLEEVES + ORANGE ARMBAND + WRIST WRAPS (aligned to MakeHuman A-pose arms!)
  for (const side of ['L', 'R']) {
    const sh = restPos.get(`Shoulder.${side}`);
    const ua = restPos.get(`UpperArm.${side}`);
    const la = restPos.get(`LowerArm.${side}`);
    const ha = restPos.get(`Hand.${side}`);

    const sleeveLen = ua.distanceTo(la) * 0.78;
    const sleeveEnd = new THREE.Vector3().lerpVectors(ua, la, 0.78);
    const sleeveGeo = makeTaperedCyl(0.068, 0.108, sleeveLen, 12, 4, 0, 0, 0, 0);
    orientAlongSegment(sleeveGeo, ua, sleeveEnd);
    gearParts.push(assignCapsuleWeights(sleeveGeo, [
      { boneIndex: idx(`Shoulder.${side}`), start: sh, end: ua, radius: 0.05 },
      { boneIndex: idx(`UpperArm.${side}`), start: ua, end: la, radius: 0.06 },
    ], 0.07));

    if (side === 'L') {
      const patchMid = new THREE.Vector3().lerpVectors(ua, la, 0.45);
      const dir = new THREE.Vector3().subVectors(la, ua).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      const patch = makeBox(0.022, 0.070, 0.070, 0, 0, 0, 3);
      patch.translate(0.102, 0, 0);
      patch.applyQuaternion(q);
      patch.translate(patchMid.x, patchMid.y, patchMid.z);
      addRigid(patch, 'UpperArm.L');
    }

    // Wrist wrap cuff near hand
    const cuffGeo = makeTaperedCyl(0.044, 0.042, 0.065, 8, 1, 0, 0, 0, 10);
    const cuffStart = new THREE.Vector3().lerpVectors(la, ha, 0.76);
    orientAlongSegment(cuffGeo, cuffStart, ha);
    addRigid(cuffGeo, `LowerArm.${side}`);
  }

  // 4. SHOCK-PIPE WEAPON IN RIGHT HAND (aligned squarely at palm/knuckles center!)
  const handR = restPos.get('Hand.R');
  const idxR = restPos.get('index_01_r');
  const palmCenter = new THREE.Vector3().lerpVectors(handR, idxR, 0.85);
  const pipeGeo = buildShockPipeGeometry();
  pipeGeo.rotateX(Math.PI * 0.44);
  pipeGeo.rotateZ(-0.18);
  pipeGeo.translate(palmCenter.x + 0.015, palmCenter.y - 0.012, palmCenter.z);
  addRigid(pipeGeo, 'Hand.R');

  // 5. KNEEPADS & SCULPTED COMBAT BOOTS (fully enclosing MakeHuman toes, grounded at y = 0.00)
  for (const side of ['L', 'R']) {
    const ll = restPos.get(`LowerLeg.${side}`);
    const ft = restPos.get(`Foot.${side}`);
    const toe = restPos.get(`Toe.${side}`);

    addRigid(makeBox(0.095, 0.098, 0.052, ll.x, ll.y, ll.z + 0.056, 2), `LowerLeg.${side}`);
    addRigid(makeBox(0.072, 0.022, 0.018, ll.x, ll.y + 0.035, ll.z + 0.078, 3), `LowerLeg.${side}`);

    const cx = (ft.x + toe.x) * 0.5;
    const bootShaft = makeTaperedCyl(0.064, 0.060, 0.15, 10, 1, ft.x, ft.y + 0.055, ft.z, 8);
    const shinGuard = makeBox(0.082, 0.10, 0.036, ft.x, ft.y + 0.07, ft.z + 0.050, 2, -0.1, 0, 0);
    const bootSole = makeBox(0.118, 0.048, 0.275, cx, 0.024, (ft.z + toe.z) * 0.5 + 0.025, 8);
    const bootUpper = makeBox(0.112, 0.062, 0.235, cx, 0.058, (ft.z + toe.z) * 0.5 + 0.020, 8, 0.08, 0, 0);
    const bootToe = makeBox(0.112, 0.060, 0.115, toe.x, 0.036, toe.z + 0.048, 6, 0.10, 0, 0);
    addRigid(mergeRiggedGeometries([bootShaft, shinGuard, bootSole, bootUpper, bootToe]), `Foot.${side}`);
  }

  const mergedGear = mergeRiggedGeometries(gearParts);
  const gearMesh = createBoundSkinnedMesh('BondedSerfGear', mergedGear, gearMat, skeleton);
  baseMeshes[0].parent.add(gearMesh);

  // -------------------------------------------------------------------------
  // 30 FPS Pose-to-Pose Stitched Anime Animations (from bonded_serf.anims.json)
  // -------------------------------------------------------------------------
  const animsPath = path.resolve(__dirname, './bonded_serf.anims.json');
  const animJson = JSON.parse(fs.readFileSync(animsPath, 'utf8'));
  const animations = compileClipsFromJson(animJson, boneMap);

  return {
    scene: root,
    animations,
  };
}
