import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  THREE,
  loadBaseCharacter,
  createBoundSkinnedMesh,
  spineArc,
  armPose,
  legPose,
  mergePoses,
  mirrorPose,
  stitchPoseSequence,
} from '../../../../.agents/skills/uprising-character-3d/scripts/lib/rig-kit.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_ANIME_GLB = path.resolve(
  __dirname,
  '../../../../.agents/skills/uprising-character-3d/resources/base_male_anime.glb'
);

export const meta = {
  name: 'navarre_serf_wip',
  tier: 'enemy',
  expectedHeight: 1.8,
};

function lerp3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function lerp2(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-8 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 1, 0];
}

function clipPolyAgainstPlane(poly, signedDistFn) {
  if (poly.length === 0) return [];
  const out = [];
  const n = poly.length;

  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const da = signedDistFn(a.pos[1]);
    const db = signedDistFn(b.pos[1]);
    const aIn = da >= 0;
    const bIn = db >= 0;

    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const denom = da - db;
      const t = Math.abs(denom) > 1e-8 ? da / denom : 0.5;
      out.push(interpVert(a, b, Math.max(0, Math.min(1, t))));
    } else if (!aIn && bIn) {
      const denom = da - db;
      const t = Math.abs(denom) > 1e-8 ? da / denom : 0.5;
      out.push(interpVert(a, b, Math.max(0, Math.min(1, t))));
      out.push(b);
    }
  }
  return out;
}

function interpVert(a, b, t) {
  const srcSkin = t < 0.5 ? a : b;
  const sw = [...srcSkin.sw];
  const swSum = sw[0] + sw[1] + sw[2] + sw[3];
  if (swSum > 1e-6) {
    sw[0] /= swSum;
    sw[1] /= swSum;
    sw[2] /= swSum;
    sw[3] /= swSum;
  } else {
    sw[0] = 1;
  }
  return {
    pos: lerp3(a.pos, b.pos, t),
    norm: normalize3(lerp3(a.norm, b.norm, t)),
    uv: lerp2(a.uv, b.uv, t),
    si: [...srcSkin.si],
    sw,
  };
}

/**
 * Slices a clean hip/upper-thigh modesty shorts shell directly from the rigged base mesh
 * using Sutherland-Hodgman horizontal plane clipping and tapered outward normal displacement.
 */
function sliceModestyShortsGeometry(baseGeometry, yMin = 0.765, yMax = 1.055) {
  const src = baseGeometry.index ? baseGeometry.toNonIndexed() : baseGeometry.clone();
  const posAttr = src.attributes.position;
  const normAttr = src.attributes.normal;
  const uvAttr = src.attributes.uv;
  const siAttr = src.attributes.skinIndex;
  const swAttr = src.attributes.skinWeight;

  const readVert = (idx) => {
    const sw = [swAttr.getX(idx), swAttr.getY(idx), swAttr.getZ(idx), swAttr.getW(idx)];
    const sum = sw[0] + sw[1] + sw[2] + sw[3];
    if (sum > 1e-6) {
      sw[0] /= sum;
      sw[1] /= sum;
      sw[2] /= sum;
      sw[3] /= sum;
    } else {
      sw[0] = 1;
    }
    return {
      pos: [posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx)],
      norm: normAttr ? normalize3([normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx)]) : [0, 1, 0],
      uv: uvAttr ? [uvAttr.getX(idx), uvAttr.getY(idx)] : [0, 0],
      si: [siAttr.getX(idx), siAttr.getY(idx), siAttr.getZ(idx), siAttr.getW(idx)],
      sw,
    };
  };

  const outPositions = [];
  const outNormals = [];
  const outUvs = [];
  const outSkinIndices = [];
  const outSkinWeights = [];

  const pushVert = (v) => {
    const y = v.pos[1];
    const edgeDist = Math.max(0, Math.min(y - yMin, yMax - y));
    const t = Math.max(0, Math.min(1, edgeDist / 0.020));
    const smooth = t * t * (3 - 2 * t);
    const offset = 0.0015 + (0.0065 - 0.0015) * smooth;

    outPositions.push(
      v.pos[0] + v.norm[0] * offset,
      v.pos[1] + v.norm[1] * offset,
      v.pos[2] + v.norm[2] * offset
    );
    outNormals.push(v.norm[0], v.norm[1], v.norm[2]);
    outUvs.push(v.uv[0], v.uv[1]);
    outSkinIndices.push(v.si[0], v.si[1], v.si[2], v.si[3]);
    outSkinWeights.push(v.sw[0], v.sw[1], v.sw[2], v.sw[3]);
  };

  const triCount = Math.floor(posAttr.count / 3);
  for (let i = 0; i < triCount; i++) {
    const i0 = i * 3;
    const v0 = readVert(i0);
    const v1 = readVert(i0 + 1);
    const v2 = readVert(i0 + 2);

    const cx = (v0.pos[0] + v1.pos[0] + v2.pos[0]) / 3;
    if (Math.abs(cx) >= 0.24) continue;

    const triMinY = Math.min(v0.pos[1], v1.pos[1], v2.pos[1]);
    const triMaxY = Math.max(v0.pos[1], v1.pos[1], v2.pos[1]);
    if (triMaxY <= yMin || triMinY >= yMax) continue;

    let poly = [v0, v1, v2];
    poly = clipPolyAgainstPlane(poly, (y) => yMax - y);
    poly = clipPolyAgainstPlane(poly, (y) => y - yMin);
    if (poly.length < 3) continue;

    for (let k = 1; k < poly.length - 1; k++) {
      pushVert(poly[0]);
      pushVert(poly[k]);
      pushVert(poly[k + 1]);
    }
  }

  const shortsGeo = new THREE.BufferGeometry();
  shortsGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  shortsGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
  shortsGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  shortsGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIndices, 4));
  shortsGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinWeights, 4));
  return shortsGeo;
}

function buildIdleClip(boneMap) {
  const poseDown = mergePoses(
    spineArc({ pitch: 2, headPitch: 1, hipsPos: [0, 0, 0] }),
    armPose('L', { clavicle: [0, 0, -2], upper: [4, 0, -24], elbow: -12, forearmTwist: 6, hand: 'relaxed' }),
    armPose('R', { clavicle: [0, 0, 2], upper: [4, 0, 24], elbow: -12, forearmTwist: -6, hand: 'relaxed' }),
    legPose('L', { hip: [-2, 4, -2], knee: 4, ankle: [-2, 0, 0] }),
    legPose('R', { hip: [1, -4, 2], knee: 2, ankle: [-2, 0, 0] })
  );

  const poseInhale = mergePoses(
    spineArc({ pitch: -1, yaw: 1.5, headPitch: -1, headYaw: -1, hipsPos: [0, 0.006, 0] }),
    armPose('L', { clavicle: [0, 0, 0], upper: [5, 0, -22], elbow: -15, forearmTwist: 6, hand: 'relaxed' }),
    armPose('R', { clavicle: [0, 0, 0], upper: [5, 0, 22], elbow: -15, forearmTwist: -6, hand: 'relaxed' }),
    legPose('L', { hip: [-1, 4, -2], knee: 3, ankle: [-2, 0, 0] }),
    legPose('R', { hip: [2, -4, 2], knee: 2, ankle: [-2, 0, 0] })
  );

  return stitchPoseSequence(
    'idle',
    [
      { pose: poseDown, duration: 0, hold: 0.10 },
      { pose: poseInhale, duration: 1.10, ease: 'easeInOutSine', hold: 0.12 },
      { pose: poseDown, duration: 1.08, ease: 'easeInOutSine' },
    ],
    boneMap,
    { fps: 30, loop: true }
  );
}

function buildRunClip(boneMap) {
  const contactL = mergePoses(
    spineArc({ pitch: 10, yaw: -8, roll: 2, headPitch: -7, lockHeadYaw: true, hipsPos: [0, -0.025, 0] }),
    armPose('L', { upper: [26, 0, -26], elbow: -48, hand: 'relaxed' }),
    armPose('R', { upper: [-34, 0, 24], elbow: -76, hand: 'relaxed' }),
    legPose('L', { hip: [-34, 0, -1], knee: 14, ankle: [12, 0, 0], toe: -8 }),
    legPose('R', { hip: [28, 0, 1], knee: 56, ankle: [-18, 0, 0], toe: 24 })
  );

  const passL = mergePoses(
    spineArc({ pitch: 12, yaw: 0, roll: -2, headPitch: -8, lockHeadYaw: true, hipsPos: [0, 0.022, 0] }),
    armPose('L', { upper: [4, 0, -25], elbow: -62, hand: 'relaxed' }),
    armPose('R', { upper: [2, 0, 25], elbow: -62, hand: 'relaxed' }),
    legPose('L', { hip: [-6, 0, -1], knee: 12, ankle: [2, 0, 0], toe: 0 }),
    legPose('R', { hip: [-18, 0, 1], knee: 78, ankle: [-12, 0, 0], toe: 10 })
  );

  const contactR = mirrorPose(contactL);
  const passR = mirrorPose(passL);

  return stitchPoseSequence(
    'run',
    [
      { pose: contactL, duration: 0 },
      { pose: passL, duration: 0.18, ease: 'easeOutQuad' },
      { pose: contactR, duration: 0.18, ease: 'easeInQuad' },
      { pose: passR, duration: 0.18, ease: 'easeOutQuad' },
      { pose: contactL, duration: 0.18, ease: 'easeInQuad' },
    ],
    boneMap,
    { fps: 30, loop: true }
  );
}

export async function buildCharacter() {
  const base = await loadBaseCharacter(BASE_ANIME_GLB, { targetHeight: 1.8 });
  const { root, baseMeshes, boneMap, skeleton } = base;

  const skinMat = new THREE.MeshStandardMaterial({
    name: 'AnimeSkin',
    color: 0xe6bfa7,
    roughness: 0.78,
    metalness: 0.0,
  });
  baseMeshes[0].name = 'AnimeBaseBody';
  baseMeshes[0].material = skinMat;

  const shortsMat = new THREE.MeshStandardMaterial({
    name: 'ModestyShortsMat',
    color: 0x22262e,
    roughness: 0.85,
    metalness: 0.0,
  });
  const shortsGeo = sliceModestyShortsGeometry(baseMeshes[0].geometry, 0.765, 1.055);
  const shortsMesh = createBoundSkinnedMesh('ModestyShorts', shortsGeo, shortsMat, skeleton);
  baseMeshes[0].parent.add(shortsMesh);

  const animations = [buildIdleClip(boneMap), buildRunClip(boneMap)];

  return {
    scene: root,
    animations,
  };
}
