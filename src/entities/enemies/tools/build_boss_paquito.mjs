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
  spineArc,
  armPose,
  legPose,
  mergePoses,
  stitchPoseSequence,
} from '../../../../.agents/skills/uprising-character-3d/scripts/lib/rig-kit.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_MALE_GLB = path.resolve(
  __dirname,
  '../../../../.agents/skills/uprising-character-3d/resources/base_male.glb'
);

export const meta = {
  name: 'boss_paquito',
  tier: 'hero',
  expectedHeight: 1.8,
};

// ---------------------------------------------------------------------------
// 512x512 Single Gear Atlas (4x4 grid of 128x128 tiles)
// [0] Charcoal-Brown Vest Cloth   [1] Golden-Yellow Boxing Pants  [2] Dark Black Accent / Leather Belt
// [3] Bright Gold Piping / Trim   [4] Cream Boxing Hand Wraps     [5] Dark Leather Boxing Gloves
// [6] Brushed Brass Buckle        [7] Emissive Champ Knuckles     [8] Dark Cropped Hair
// [9] Boxing Boot Dark Leather    [10] Crimson Tribal Sash / Band
// ---------------------------------------------------------------------------
const ATLAS_SIZE = 512;

function setAtlasUVs(geo, tileIndex, pad = 0.08) {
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

function buildGearAtlasTextures() {
  function sampleTile(tile, lu, lv, x, y) {
    const n = (hashNoise(x * 0.4, y * 0.4) - 0.5) * 10;
    let r = 24, g = 24, b = 26;
    let rough = 180;
    let metal = 20;
    let er = 0, eg = 0, eb = 0;

    if (tile === 0) {
      const weave = (x + y) % 3 === 0 ? -5 : 4;
      r = 42 + weave + n * 0.4;
      g = 35 + weave + n * 0.4;
      b = 32 + weave + n * 0.4;
      rough = 205;
      metal = 10;
    } else if (tile === 1) {
      const fold = Math.sin(lu * Math.PI * 5) * 10;
      const shade = Math.max(0, 1 - lv * 1.1) * 18;
      r = 232 - shade + fold + n * 0.35;
      g = 178 - shade * 0.9 + fold * 0.8 + n * 0.35;
      b = 32 + fold * 0.2 + n * 0.2;
      rough = 186;
      metal = 6;
    } else if (tile === 2) {
      r = 20 + n * 0.3;
      g = 21 + n * 0.3;
      b = 25 + n * 0.3;
      rough = 135;
      metal = 22;
    } else if (tile === 3) {
      r = 246 + n * 0.2;
      g = 198 + n * 0.2;
      b = 52;
      rough = 92;
      metal = 160;
    } else if (tile === 4) {
      const band = Math.sin((lu * 3.0 + lv * 18.0) * Math.PI) > 0 ? 12 : -14;
      r = 228 + band + n * 0.25;
      g = 220 + band + n * 0.25;
      b = 198 + band + n * 0.25;
      rough = 222;
      metal = 0;
    } else if (tile === 5) {
      const grain = (hashNoise(x * 0.9, y * 0.9) - 0.5) * 12;
      r = 52 + grain;
      g = 30 + grain * 0.7;
      b = 22 + grain * 0.5;
      rough = 105;
      metal = 20;
    } else if (tile === 6) {
      const gleam = Math.sin(lu * 24) * 14;
      r = 214 + gleam;
      g = 168 + gleam * 0.8;
      b = 64;
      rough = 68;
      metal = 225;
    } else if (tile === 7) {
      r = 255; g = 140; b = 32;
      er = 255; eg = 92; eb = 24;
      rough = 48;
      metal = 40;
    } else if (tile === 8) {
      const strand = Math.sin(lu * 45 + lv * 12) * 8;
      r = 22 + strand;
      g = 20 + strand;
      b = 20 + strand;
      rough = 210;
      metal = 0;
    } else if (tile === 9) {
      r = 28 + n * 0.3;
      g = 22 + n * 0.3;
      b = 20 + n * 0.3;
      rough = 138;
      metal = 15;
    } else if (tile === 10) {
      r = 175 + n * 0.4;
      g = 26;
      b = 34;
      rough = 175;
      metal = 12;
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

function makeCyl(rTop, rBot, h, radialSegs, heightSegs, tx, ty, tz, tile, rx = 0, ry = 0, rz = 0) {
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

function buildCroppedHair(headPos) {
  const crown = new THREE.SphereGeometry(0.114, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54);
  crown.scale(1.01, 1.02, 1.08);
  crown.translate(headPos.x, headPos.y + 0.074, headPos.z - 0.010);
  setAtlasUVs(crown, 8);

  const fringe = makeBox(0.14, 0.042, 0.085, headPos.x, headPos.y + 0.142, headPos.z + 0.048, 8, 0.25, 0.12, -0.08);
  const band = makeCyl(0.114, 0.114, 0.026, 16, 1, headPos.x, headPos.y + 0.100, headPos.z - 0.005, 10, 0.08, 0, 0);
  const clasp = makeBox(0.036, 0.022, 0.018, headPos.x + 0.072, headPos.y + 0.098, headPos.z + 0.076, 6, 0, 0.65, 0);
  return mergeRiggedGeometries([crown, fringe, band, clasp]);
}

function buildOpenVestGeometry(chestP, spineP, neckP) {
  const h = 0.43;
  const cy = (chestP.y + spineP.y) * 0.5 + 0.11;
  // Open-front curved shell leaving front chest cleanly exposed
  const outer = new THREE.CylinderGeometry(0.178, 0.160, h, 18, 6, true, Math.PI * 0.22, Math.PI * 1.56);
  outer.scale(1.24, 1.0, 0.94);
  outer.translate(0, cy, 0.008);
  setAtlasUVs(outer, 0);

  const inner = flipWinding(outer.clone());
  inner.scale(0.95, 0.99, 0.95);
  setAtlasUVs(inner, 2);

  // Gold lapel trim strips down the open edges & back collar
  const trimL = makeBox(0.022, h, 0.026, 0.104, cy, 0.145, 3, 0, -0.45, 0);
  const trimR = makeBox(0.022, h, 0.026, -0.104, cy, 0.145, 3, 0, 0.45, 0);
  const collar = new THREE.CylinderGeometry(0.122, 0.142, 0.072, 14, 1, true, Math.PI * 0.28, Math.PI * 1.44);
  collar.scale(1.18, 1.0, 0.94);
  collar.translate(0, neckP.y - 0.028, -0.006);
  setAtlasUVs(collar, 0);
  const collarInner = flipWinding(collar.clone());
  setAtlasUVs(collarInner, 3);

  return mergeRiggedGeometries([outer, inner, trimL, trimR, collar, collarInner]);
}

function buildBoxingGloveGeometry() {
  // Generous padded boxing mitt sphere/capsule enclosing fist + glow knuckle strip
  const body = new THREE.SphereGeometry(0.074, 14, 10);
  body.scale(0.95, 1.18, 1.05);
  setAtlasUVs(body, 5);
  const glowBand = makeBox(0.120, 0.028, 0.118, 0, -0.022, 0.014, 7);
  const thumb = makeBox(0.048, 0.068, 0.055, 0, 0.015, 0.052, 5);
  return mergeRiggedGeometries([body, glowBand, thumb]);
}

// ---------------------------------------------------------------------------
// Boxing Animation Set (30 FPS via anim-kit.mjs)
// Right-hand world deltas on MakeHuman A-pose (+Z forward, .L = +X, .R = -X):
//   +X on downward UpperArm swings arm FORWARD (+Z)
//   -Z on .L / +Z on .R drops arm DOWN & INWARD against ribs
//   -X on LowerArm bends elbow FORWARD-UP toward chin
// ---------------------------------------------------------------------------
function buildPaquitoAnimations(boneMap) {
  // Tight Peek-a-Boo Boxer Guard (elbows tucked tight to ribs, fists guarding chin)
  const guardPose = (hipsY = -0.065, torsoYaw = -16, bobRoll = 0) =>
    mergePoses(
      spineArc({
        hipsPos: [0, hipsY, 0],
        pitch: 14,
        yaw: torsoYaw,
        roll: bobRoll,
        headPitch: -11,
        headYaw: -torsoYaw * 0.85,
        lockHeadYaw: false,
      }),
      armPose('L', {
        clavicle: [6, 14, -4],
        upper: [36, -24, -26],
        elbow: -98,
        forearmTwist: 15,
        hand: 'gripTight',
      }),
      armPose('R', {
        clavicle: [6, -12, 4],
        upper: [30, 26, 26],
        elbow: -104,
        forearmTwist: -15,
        hand: 'gripTight',
      }),
      legPose('L', { hip: [-28, 12, -7], knee: 38, ankle: [-10, 4, 0], toe: 4 }),
      legPose('R', { hip: [-8, -16, 8], knee: 28, ankle: [-18, -6, 0], toe: 8 })
    );

  const idle = stitchPoseSequence(
    'idle',
    [
      { duration: 0, hold: 0.04, ease: 'easeInOutSine', pose: guardPose(-0.065, -16, -2) },
      { duration: 0.30, hold: 0.02, ease: 'easeInOutSine', pose: guardPose(-0.095, -10, 3) },
      { duration: 0.30, hold: 0.04, ease: 'easeInOutSine', pose: guardPose(-0.062, -20, -3) },
      { duration: 0.30, hold: 0.02, ease: 'easeInOutSine', pose: guardPose(-0.090, -12, 2) },
      { duration: 0.28, hold: 0, ease: 'easeInOutSine', pose: guardPose(-0.065, -16, -2) },
    ],
    boneMap,
    { loop: true, chainLag: { Head: 0.025, 'LowerArm.L': 0.02, 'LowerArm.R': 0.02 } }
  );

  const runA = mergePoses(
    spineArc({ hipsPos: [0, -0.075, 0], pitch: 22, yaw: 10, roll: -4, headPitch: -16, headYaw: -8 }),
    armPose('L', { clavicle: [6, 12, -4], upper: [36, 16, -30], elbow: -98, hand: 'gripTight' }),
    armPose('R', { clavicle: [4, -10, 4], upper: [18, -18, 30], elbow: -96, hand: 'gripTight' }),
    legPose('L', { hip: [-48, 4, -3], knee: 58, ankle: [-12, 0, 0], toe: 10 }),
    legPose('R', { hip: [26, -4, 3], knee: 22, ankle: [-22, 0, 0], toe: 20 })
  );
  const runB = mergePoses(
    spineArc({ hipsPos: [0, -0.045, 0], pitch: 24, yaw: 0, roll: 0, headPitch: -18, headYaw: 0 }),
    armPose('L', { clavicle: [6, 12, -4], upper: [28, 16, -30], elbow: -100, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, -12, 4], upper: [28, -16, 30], elbow: -100, hand: 'gripTight' }),
    legPose('L', { hip: [-14, 2, -2], knee: 20, ankle: [-6, 0, 0], toe: 4 }),
    legPose('R', { hip: [-42, -4, 3], knee: 78, ankle: [-14, 0, 0], toe: 10 })
  );
  const runC = mergePoses(
    spineArc({ hipsPos: [0, -0.075, 0], pitch: 22, yaw: -10, roll: 4, headPitch: -16, headYaw: 8 }),
    armPose('L', { clavicle: [4, 10, -4], upper: [18, 18, -30], elbow: -96, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, -12, 4], upper: [36, -16, 30], elbow: -98, hand: 'gripTight' }),
    legPose('L', { hip: [26, 4, -3], knee: 22, ankle: [-22, 0, 0], toe: 20 }),
    legPose('R', { hip: [-48, -4, 3], knee: 58, ankle: [-12, 0, 0], toe: 10 })
  );

  const run = stitchPoseSequence(
    'run',
    [
      { duration: 0, pose: runA },
      { duration: 0.16, ease: 'easeInOutSine', pose: runB },
      { duration: 0.16, ease: 'easeInOutSine', pose: runC },
      { duration: 0.16, ease: 'easeInOutSine', pose: runB },
      { duration: 0.16, ease: 'easeInOutSine', pose: runA },
    ],
    boneMap,
    { loop: true, chainLag: { Head: 0.02 } }
  );

  // Skill 1: Heavy Left Punch (coil left shoulder back -> sweeping heavy left hook)
  const hlpCoil = mergePoses(
    spineArc({ hipsPos: [0, -0.105, 0], pitch: 14, yaw: 34, roll: 8, headPitch: -10, headYaw: -30 }),
    armPose('L', { clavicle: [4, 22, -6], upper: [-14, -22, 10], elbow: -82, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, -12, 4], upper: [28, -22, 32], elbow: -105, hand: 'gripTight' }),
    legPose('L', { hip: [-34, 16, -8], knee: 46, ankle: [-12, 4, 0], toe: 6 }),
    legPose('R', { hip: [-10, -18, 8], knee: 32, ankle: [-20, -6, 0], toe: 10 })
  );
  const hlpImpact = mergePoses(
    spineArc({ hipsPos: [0, -0.085, 0], pitch: 22, yaw: -46, roll: -8, headPitch: -14, headYaw: 38 }),
    armPose('L', { clavicle: [12, -24, -4], upper: [76, -42, -16], elbow: -48, forearmTwist: 45, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, -12, 4], upper: [26, -22, 32], elbow: -106, hand: 'gripTight' }),
    legPose('L', { hip: [-44, 14, -8], knee: 54, ankle: [-12, 4, 0], toe: 0 }),
    legPose('R', { hip: [14, -18, 8], knee: 22, ankle: [-20, -6, 0], toe: 22 })
  );
  const heavy_left_punch = stitchPoseSequence(
    'heavy_left_punch',
    [
      { duration: 0, pose: guardPose() },
      { duration: 0.24, hold: 0.06, ease: 'easeInBack', pose: hlpCoil },
      { duration: 0.09, hold: 0.12, ease: 'easeOutExpo', shake: { ampDeg: 2.4, bones: ['Chest', 'Hand.L'], freq: 55 }, pose: hlpImpact },
      { duration: 0.24, ease: 'easeInOutCubic', pose: guardPose() },
    ],
    boneMap,
    { chainLag: { Head: 0.025, 'LowerArm.L': 0.015 } }
  );

  // Skill 2: Jab (low crouch launch -> full-extension straight power jab)
  const jabCrouch = mergePoses(
    spineArc({ hipsPos: [0, -0.145, 0], pitch: 28, yaw: -18, roll: 0, headPitch: -22, headYaw: 14 }),
    armPose('L', { clavicle: [6, 12, -4], upper: [18, 16, -30], elbow: -112, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, -12, 4], upper: [16, -18, 30], elbow: -108, hand: 'gripTight' }),
    legPose('L', { hip: [-54, 10, -6], knee: 72, ankle: [-18, 4, 0], toe: 12 }),
    legPose('R', { hip: [10, -14, 6], knee: 42, ankle: [-24, -4, 0], toe: 22 })
  );
  const jabExtend = mergePoses(
    spineArc({ hipsPos: [0, -0.075, 0], pitch: 26, yaw: 32, roll: -4, headPitch: -20, headYaw: -28 }),
    armPose('L', { clavicle: [14, -20, -4], upper: [82, 12, -24], elbow: -8, forearmTwist: 65, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, 10, 4], upper: [20, -18, 32], elbow: -110, hand: 'gripTight' }),
    legPose('L', { hip: [-48, 8, -4], knee: 52, ankle: [-8, 2, 0], toe: 0 }),
    legPose('R', { hip: [26, -10, 6], knee: 18, ankle: [-24, -4, 0], toe: 24 })
  );
  const jab_dash = stitchPoseSequence(
    'jab_dash',
    [
      { duration: 0, pose: guardPose() },
      { duration: 0.16, hold: 0.03, ease: 'easeInBack', pose: jabCrouch },
      { duration: 0.10, hold: 0.14, ease: 'easeOutExpo', shake: { ampDeg: 2.0, bones: ['Chest', 'Hand.L'], freq: 60 }, pose: jabExtend },
      { duration: 0.22, ease: 'easeInOutCubic', pose: guardPose() },
    ],
    boneMap,
    { chainLag: { Head: 0.02 } }
  );

  // Ultimate: Knockout Strike (Elbow Thrust -> Sweeping Haymaker -> Rising Uppercut)
  const koElbow = mergePoses(
    spineArc({ hipsPos: [0, -0.095, 0], pitch: 24, yaw: -28, roll: -6, headPitch: -18, headYaw: 24 }),
    armPose('L', { clavicle: [12, -16, -4], upper: [68, -22, -28], elbow: -102, forearmTwist: 30, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, -10, 4], upper: [22, -20, 32], elbow: -105, hand: 'gripTight' }),
    legPose('L', { hip: [-44, 12, -6], knee: 54, ankle: [-12, 4, 0], toe: 4 }),
    legPose('R', { hip: [12, -16, 8], knee: 24, ankle: [-20, -6, 0], toe: 18 })
  );
  const koWindup = mergePoses(
    spineArc({ hipsPos: [0, -0.135, 0], pitch: 18, yaw: -36, roll: -10, headPitch: -12, headYaw: 30 }),
    armPose('L', { clavicle: [6, 12, -4], upper: [26, 16, -32], elbow: -96, hand: 'gripTight' }),
    armPose('R', { clavicle: [4, -18, 6], upper: [-24, -26, 14], elbow: -68, hand: 'gripTight' }),
    legPose('L', { hip: [-42, 14, -8], knee: 58, ankle: [-16, 4, 0], toe: 8 }),
    legPose('R', { hip: [-14, -18, 8], knee: 42, ankle: [-22, -6, 0], toe: 12 })
  );
  const koUppercut = mergePoses(
    spineArc({ hipsPos: [0, 0.065, 0], pitch: -14, yaw: 38, roll: 8, headPitch: -8, headYaw: -30 }),
    armPose('L', { clavicle: [6, 12, -4], upper: [18, 16, -28], elbow: -90, hand: 'gripTight' }),
    armPose('R', { clavicle: [16, 18, 8], upper: [118, 12, 22], elbow: -62, forearmTwist: -40, hand: 'gripTight' }),
    legPose('L', { hip: [-26, 8, -4], knee: 28, ankle: [-20, 0, 0], toe: 18 }),
    legPose('R', { hip: [10, -10, 6], knee: 12, ankle: [-26, 0, 0], toe: 26 })
  );
  const knockout_strike = stitchPoseSequence(
    'knockout_strike',
    [
      { duration: 0, pose: guardPose() },
      { duration: 0.14, hold: 0.08, ease: 'easeOutExpo', shake: { ampDeg: 2.0, bones: ['Chest', 'LowerArm.L'] }, pose: koElbow },
      { duration: 0.18, hold: 0.05, ease: 'easeInBack', pose: koWindup },
      { duration: 0.12, hold: 0.24, ease: 'easeOutExpo', shake: { ampDeg: 3.0, bones: ['Chest', 'Hand.R', 'Head'], freq: 58 }, pose: koUppercut },
      { duration: 0.34, ease: 'easeInOutCubic', pose: guardPose() },
    ],
    boneMap,
    { chainLag: { Head: 0.03, 'LowerArm.R': 0.02 } }
  );

  // Passive: Champ Stance Activation Roar (guard slam -> chest-out power flex)
  const champFlex = mergePoses(
    spineArc({ hipsPos: [0, -0.05, 0], pitch: -10, yaw: 0, roll: 0, headPitch: -14 }),
    armPose('L', { clavicle: [6, 14, -4], upper: [40, -14, 12], elbow: -96, hand: 'gripTight' }),
    armPose('R', { clavicle: [6, -14, 4], upper: [40, 14, -12], elbow: -96, hand: 'gripTight' }),
    legPose('L', { hip: [-22, 16, -10], knee: 32, ankle: [-10, 6, 0], toe: 4 }),
    legPose('R', { hip: [-22, -16, 10], knee: 32, ankle: [-10, -6, 0], toe: 4 })
  );
  const champ_roar = stitchPoseSequence(
    'champ_roar',
    [
      { duration: 0, pose: guardPose() },
      { duration: 0.16, hold: 0.18, ease: 'easeOutBack', shake: { ampDeg: 2.2, bones: ['Chest', 'Head'] }, pose: champFlex },
      { duration: 0.21, ease: 'easeInOutCubic', pose: guardPose() },
    ],
    boneMap,
    { chainLag: { Head: 0.02 } }
  );

  // Stagger / Parry Break
  const staggerPose = mergePoses(
    spineArc({ hipsPos: [0, -0.11, 0], pitch: -18, yaw: 16, roll: 6, headPitch: 18, headYaw: -14 }),
    armPose('L', { clavicle: [-6, 14, 4], upper: [14, -18, 12], elbow: -46, hand: 'openGuard' }),
    armPose('R', { clavicle: [-6, -14, -4], upper: [12, 18, -12], elbow: -44, hand: 'openGuard' }),
    legPose('L', { hip: [-30, 14, -8], knee: 42, ankle: [-12, 4, 0], toe: 4 }),
    legPose('R', { hip: [-14, -16, 10], knee: 34, ankle: [-16, -6, 0], toe: 6 })
  );
  const stagger = stitchPoseSequence(
    'stagger',
    [
      { duration: 0, pose: guardPose() },
      { duration: 0.12, hold: 0.18, ease: 'easeOutBack', pose: staggerPose },
      { duration: 0.20, ease: 'easeInOutCubic', pose: guardPose() },
    ],
    boneMap
  );

  // Defeat Knockdown
  const defeatKneel = mergePoses(
    spineArc({ hipsPos: [0, -0.38, 0], pitch: 18, yaw: 0, headPitch: 24 }),
    armPose('L', { upper: [12, 10, -24], elbow: -35, hand: 'relaxed' }),
    armPose('R', { upper: [10, -12, 24], elbow: -38, hand: 'relaxed' }),
    legPose('L', { hip: [-76, 8, -4], knee: 108, ankle: [-16, 0, 0], toe: 16 }),
    legPose('R', { hip: [-38, -8, 4], knee: 96, ankle: [-18, 0, 0], toe: 22 })
  );
  const defeatFlat = mergePoses(
    spineArc({ hipsPos: [0, -0.78, -0.2], pitch: -82, yaw: 8, headPitch: -12 }),
    armPose('L', { upper: [-14, 18, 20], elbow: -22, hand: 'relaxed' }),
    armPose('R', { upper: [-12, -18, -20], elbow: -24, hand: 'relaxed' }),
    legPose('L', { hip: [-6, 12, -8], knee: 18, ankle: [-8, 0, 0], toe: 4 }),
    legPose('R', { hip: [-10, -14, 10], knee: 24, ankle: [-10, 0, 0], toe: 6 })
  );
  const defeat = stitchPoseSequence(
    'defeat',
    [
      { duration: 0, pose: guardPose() },
      { duration: 0.25, hold: 0.12, ease: 'easeInCubic', pose: defeatKneel },
      { duration: 0.32, hold: 0.12, ease: 'heavyDrop', pose: defeatFlat },
    ],
    boneMap,
    { chainLag: { Head: 0.03, 'LowerArm.L': 0.025, 'LowerArm.R': 0.025 } }
  );

  return [idle, run, heavy_left_punch, jab_dash, knockout_strike, champ_roar, stagger, defeat];
}

// ---------------------------------------------------------------------------
// Build Remodeled Paquito-Style Boss on MakeHuman CC0 Base (1.8m exact native scale)
// ---------------------------------------------------------------------------
export async function buildCharacter() {
  const base = await loadBaseCharacter(BASE_MALE_GLB, { targetHeight: 1.8 });
  const { root, boneMap, skeleton, restPos, idx, baseMeshes } = base;

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xc98a63),
    roughness: 0.62,
    metalness: 0.04,
  });
  for (const m of baseMeshes) {
    m.name = 'BossPaquitoBody';
    m.material = skinMat;
    m.castShadow = true;
    m.receiveShadow = true;
  }

  const { map, emissiveMap, mrMap } = buildGearAtlasTextures();
  const gearMat = new THREE.MeshStandardMaterial({
    map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap,
    emissiveIntensity: 2.2,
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

  // 1. Short cropped fighter hair + crimson headband fitted snugly to skull
  addRigid(buildCroppedHair(headP), 'Head');

  // 2. Contoured open-front sleeveless street-fighter vest (muscular chest exposed!)
  const vestGeo = buildOpenVestGeometry(chestP, spineP, neckP);
  gearParts.push(assignCapsuleWeights(vestGeo, spineSegments, 0.10));

  // Tribal armband snugly wrapped on UpperArm.L
  const armBandGeo = makeCyl(0.056, 0.056, 0.055, 12, 1, 0, 0, 0, 2);
  orientAlongSegment(armBandGeo, restPos.get('UpperArm.L'), restPos.get('LowerArm.L'));
  addRigid(armBandGeo, 'UpperArm.L');

  // 3. Heavy Dark Leather Waist Belt + Champion Brass Buckle + Crimson Martial Sash Tail
  const beltGeo = mergeRiggedGeometries([
    makeCyl(0.164, 0.170, 0.080, 16, 1, 0, hipsP.y + 0.058, 0.004, 2),
    makeBox(0.105, 0.072, 0.042, 0, hipsP.y + 0.058, 0.162, 6),
    makeBox(0.072, 0.22, 0.030, -0.148, hipsP.y - 0.055, 0.088, 10, 0.12, -0.2, 0.14),
    makeBox(0.060, 0.16, 0.028, 0.150, hipsP.y - 0.035, 0.076, 3, 0.08, 0.2, -0.12),
  ]);
  addRigid(beltGeo, 'Hips');

  // 4. Loose Golden-Yellow Martial / Boxing Trousers with Black Side Panels
  const pelvisCover = makeCyl(0.174, 0.184, 0.20, 16, 2, 0, hipsP.y - 0.035, 0.004, 1);
  pelvisCover.scale(1.10, 1.0, 0.86);
  addRigid(pelvisCover, 'Hips');

  for (const side of ['L', 'R']) {
    const sSign = side === 'L' ? 1 : -1;
    const ul = restPos.get(`UpperLeg.${side}`);
    const ll = restPos.get(`LowerLeg.${side}`);
    const ft = restPos.get(`Foot.${side}`);
    const toe = restPos.get(`Toe.${side}`);

    const thighLen = ul.distanceTo(ll) * 1.04;
    const thighCyl = makeCyl(0.104, 0.124, thighLen, 14, 3, 0, 0, 0, 1);
    orientAlongSegment(thighCyl, ul, ll);
    const stripe = makeBox(0.028, thighLen * 0.90, 0.060, 0, 0, 0, 2);
    orientAlongSegment(stripe, ul, ll, new THREE.Vector3(sSign * 0.105, 0, 0));

    const shinEnd = new THREE.Vector3().lerpVectors(ll, ft, 0.72);
    const shinLen = ll.distanceTo(shinEnd);
    const shinCyl = makeCyl(0.072, 0.098, shinLen, 12, 2, 0, 0, 0, 1);
    orientAlongSegment(shinCyl, ll, shinEnd);

    const legSegs = [
      { boneIndex: idx(`UpperLeg.${side}`), start: ul, end: ll, radius: 0.085 },
      { boneIndex: idx(`LowerLeg.${side}`), start: ll, end: ft, radius: 0.075 },
    ];
    gearParts.push(assignCapsuleWeights(mergeRiggedGeometries([thighCyl, stripe, shinCyl]), legSegs, 0.085));

    // Cream ankle wraps + Dark Leather Boxing Boots grounded strictly at y = 0.00
    const wrapStart = new THREE.Vector3().lerpVectors(ll, ft, 0.68);
    const ankleWrap = makeCyl(0.060, 0.062, ll.distanceTo(ft) * 0.34, 10, 1, 0, 0, 0, 4);
    orientAlongSegment(ankleWrap, wrapStart, ft);

    const cx = (ft.x + toe.x) * 0.5;
    const bootShaft = makeCyl(0.064, 0.060, 0.135, 12, 1, ft.x, ft.y + 0.050, ft.z, 9);
    const bootSole = makeBox(0.118, 0.044, 0.275, cx, 0.022, (ft.z + toe.z) * 0.5 + 0.022, 2);
    const bootUpper = makeBox(0.112, 0.062, 0.230, cx, 0.055, (ft.z + toe.z) * 0.5 + 0.018, 9, 0.08, 0, 0);
    const bootToe = makeBox(0.112, 0.056, 0.112, toe.x, 0.034, toe.z + 0.044, 9, 0.10, 0, 0);
    addRigid(mergeRiggedGeometries([ankleWrap, bootShaft, bootSole, bootUpper, bootToe]), `Foot.${side}`);
  }

  // 5. Cream Gauze Forearm Wraps + Snug Fingerless Boxing Gloves on Hand.L & Hand.R
  for (const side of ['L', 'R']) {
    const la = restPos.get(`LowerArm.${side}`);
    const ha = restPos.get(`Hand.${side}`);
    const idxBone = restPos.get(`index_01_${side.toLowerCase()}`) || ha;

    const wrapStart = new THREE.Vector3().lerpVectors(la, ha, 0.32);
    const wrapGeo = makeCyl(0.043, 0.053, la.distanceTo(ha) * 0.72, 12, 2, 0, 0, 0, 4);
    orientAlongSegment(wrapGeo, wrapStart, ha);
    addRigid(wrapGeo, `LowerArm.${side}`);

    const palmCenter = new THREE.Vector3().lerpVectors(ha, idxBone, 0.85);
    const gloveGeo = buildBoxingGloveGeometry();
    const armDir = new THREE.Vector3().subVectors(ha, la).normalize();
    const qArm = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), armDir);
    gloveGeo.applyQuaternion(qArm);
    gloveGeo.translate(palmCenter.x, palmCenter.y, palmCenter.z);
    addRigid(gloveGeo, `Hand.${side}`);
  }

  const mergedGear = mergeRiggedGeometries(gearParts);
  const gearMesh = createBoundSkinnedMesh('BossPaquitoGear', mergedGear, gearMat, skeleton);
  baseMeshes[0].parent.add(gearMesh);

  const animations = buildPaquitoAnimations(boneMap);

  return {
    scene: root,
    animations,
  };
}
