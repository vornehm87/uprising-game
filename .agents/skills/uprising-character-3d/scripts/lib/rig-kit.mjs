import * as fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export { THREE };

const BONE_ALIASES = {
  Hips: ['Hips', 'pelvis', 'mixamorigHips', 'hip'],
  Spine: ['Spine', 'spine_01', 'mixamorigSpine'],
  Chest: ['Chest', 'spine_03', 'spine_02', 'mixamorigSpine2', 'mixamorigSpine1'],
  Neck: ['Neck', 'neck_01', 'mixamorigNeck'],
  Head: ['Head', 'head', 'mixamorigHead'],
  'Shoulder.L': ['Shoulder.L', 'clavicle_l', 'mixamorigLeftShoulder'],
  'UpperArm.L': ['UpperArm.L', 'upperarm_l', 'mixamorigLeftArm'],
  'LowerArm.L': ['LowerArm.L', 'lowerarm_l', 'mixamorigLeftForeArm'],
  'Hand.L': ['Hand.L', 'hand_l', 'mixamorigLeftHand'],
  'Shoulder.R': ['Shoulder.R', 'clavicle_r', 'mixamorigRightShoulder'],
  'UpperArm.R': ['UpperArm.R', 'upperarm_r', 'mixamorigRightArm'],
  'LowerArm.R': ['LowerArm.R', 'lowerarm_r', 'mixamorigRightForeArm'],
  'Hand.R': ['Hand.R', 'hand_r', 'mixamorigRightHand'],
  'UpperLeg.L': ['UpperLeg.L', 'thigh_l', 'mixamorigLeftUpLeg'],
  'LowerLeg.L': ['LowerLeg.L', 'calf_l', 'mixamorigLeftLeg'],
  'Foot.L': ['Foot.L', 'foot_l', 'mixamorigLeftFoot'],
  'Toe.L': ['Toe.L', 'ball_l', 'mixamorigLeftToeBase'],
  'UpperLeg.R': ['UpperLeg.R', 'thigh_r', 'mixamorigRightUpLeg'],
  'LowerLeg.R': ['LowerLeg.R', 'calf_r', 'mixamorigRightLeg'],
  'Foot.R': ['Foot.R', 'foot_r', 'mixamorigRightFoot'],
  'Toe.R': ['Toe.R', 'ball_r', 'mixamorigRightToeBase'],
};

/**
 * Loads a MakeHuman/MPFB2 (or Mixamo) CC0 base humanoid .glb in headless Node.js,
 * normalizes scale to targetHeight (default 1.80m) grounded at y=0, and maps
 * core deform bones to standardized Uprising bone names.
 */
export async function loadBaseCharacter(glbPath, { targetHeight = 1.8, normalizeNames = true } = {}) {
  if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;
  if (typeof globalThis.Image === 'undefined') {
    globalThis.Image = class StubImage {
      set src(_v) {
        queueMicrotask(() => {
          if (typeof this.onload === 'function') this.onload();
        });
      }
    };
  }

  const raw = fs.readFileSync(glbPath);
  const arrayBuffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(arrayBuffer, '');

  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.y > 0.01) {
    const s = targetHeight / size.y;
    root.scale.multiplyScalar(s);
    root.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(root);
    root.position.y -= scaledBox.min.y;
    root.updateMatrixWorld(true);
  }

  const baseMeshes = [];
  let skeleton = null;
  root.traverse((obj) => {
    if (obj.isSkinnedMesh) {
      baseMeshes.push(obj);
      if (!skeleton && obj.skeleton) skeleton = obj.skeleton;
    }
  });
  if (!skeleton) {
    throw new Error(`Base GLB "${glbPath}" contains no SkinnedMesh skeleton.`);
  }

  const bones = skeleton.bones;
  const rawByName = new Map(bones.map((b) => [b.name, b]));
  const boneMap = new Map();

  for (const [stdName, aliases] of Object.entries(BONE_ALIASES)) {
    for (const alias of aliases) {
      const found = rawByName.get(alias);
      if (found) {
        if (normalizeNames) found.name = stdName;
        boneMap.set(stdName, found);
        break;
      }
    }
  }
  for (const b of bones) {
    if (!boneMap.has(b.name)) boneMap.set(b.name, b);
  }

  const rootBone = boneMap.get('Hips') || bones[0];
  root.updateMatrixWorld(true);
  const restPos = getRestWorldPositions(rootBone, bones);
  const idx = (name) => {
    const b = boneMap.get(name);
    if (!b) throw new Error(`Base skeleton missing mapped bone "${name}"`);
    return bones.indexOf(b);
  };

  return {
    root,
    baseMeshes,
    rootBone,
    bones,
    boneMap,
    skeleton,
    restPos,
    idx,
    animations: gltf.animations || [],
  };
}

export const HUMANOID_BONE_NAMES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'Shoulder.L',
  'UpperArm.L',
  'LowerArm.L',
  'Hand.L',
  'Shoulder.R',
  'UpperArm.R',
  'LowerArm.R',
  'Hand.R',
  'UpperLeg.L',
  'LowerLeg.L',
  'Foot.L',
  'Toe.L',
  'UpperLeg.R',
  'LowerLeg.R',
  'Foot.R',
  'Toe.R',
];

/**
 * Creates a standardized 1.80m humanoid skeleton facing +Z.
 * Note: .L is character's anatomical left (+X when facing +Z), .R is -X.
 */
export function createHumanoidSkeleton(scale = 1.0) {
  const s = scale;
  const bones = [];
  const boneMap = new Map();

  function addBone(name, parent, x, y, z) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x * s, y * s, z * s);
    if (parent) parent.add(bone);
    bones.push(bone);
    boneMap.set(name, bone);
    return bone;
  }

  const hips = addBone('Hips', null, 0, 0.94, 0);
  const spine = addBone('Spine', hips, 0, 0.14, 0);
  const chest = addBone('Chest', spine, 0, 0.22, 0);
  const neck = addBone('Neck', chest, 0, 0.20, 0);
  addBone('Head', neck, 0, 0.10, 0);

  // Left arm (+X)
  const shL = addBone('Shoulder.L', chest, 0.08, 0.15, 0);
  const uaL = addBone('UpperArm.L', shL, 0.12, -0.02, 0);
  const laL = addBone('LowerArm.L', uaL, 0.04, -0.27, 0);
  addBone('Hand.L', laL, 0.02, -0.25, 0);

  // Right arm (-X)
  const shR = addBone('Shoulder.R', chest, -0.08, 0.15, 0);
  const uaR = addBone('UpperArm.R', shR, -0.12, -0.02, 0);
  const laR = addBone('LowerArm.R', uaR, -0.04, -0.27, 0);
  addBone('Hand.R', laR, -0.02, -0.25, 0);

  // Left leg (+X)
  const ulL = addBone('UpperLeg.L', hips, 0.10, -0.04, 0);
  const llL = addBone('LowerLeg.L', ulL, 0, -0.42, 0);
  const ftL = addBone('Foot.L', llL, 0, -0.40, 0);
  addBone('Toe.L', ftL, 0, -0.08, 0.12);

  // Right leg (-X)
  const ulR = addBone('UpperLeg.R', hips, -0.10, -0.04, 0);
  const llR = addBone('LowerLeg.R', ulR, 0, -0.42, 0);
  const ftR = addBone('Foot.R', llR, 0, -0.40, 0);
  addBone('Toe.R', ftR, 0, -0.08, 0.12);

  hips.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  return { rootBone: hips, bones, boneMap, skeleton };
}

/**
 * Computes world-space positions of all bones in rest pose.
 */
export function getRestWorldPositions(rootBone, bones) {
  rootBone.updateMatrixWorld(true);
  const positions = new Map();
  const v = new THREE.Vector3();
  for (const b of bones) {
    b.getWorldPosition(v);
    positions.set(b.name, v.clone());
  }
  return positions;
}

/**
 * Assigns rigid 100% skinning weights for a single bone to a BufferGeometry.
 */
export function assignRigidBoneWeight(geometry, boneIndex) {
  const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = nonIndexed.attributes.position.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIndices[i * 4] = boneIndex;
    skinWeights[i * 4] = 1.0;
  }
  nonIndexed.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
  nonIndexed.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  return nonIndexed;
}

function distPointToSegmentSq(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-8) {
    t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / lenSq));
  }
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Computes smooth 4-bone skin weights from bone capsule segments.
 * segments: Array<{ boneIndex: number, start: THREE.Vector3, end: THREE.Vector3, radius?: number }>
 */
export function assignCapsuleWeights(geometry, segments, falloff = 0.08) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = geo.attributes.position;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const p = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(pos, i);
    const influences = [];

    for (const seg of segments) {
      const d = Math.sqrt(distPointToSegmentSq(p, seg.start, seg.end));
      const r = seg.radius ?? 0.05;
      const eff = Math.max(0.0001, d - r);
      const w = Math.exp(-(eff * eff) / (2 * falloff * falloff));
      if (w > 1e-4) {
        influences.push({ boneIndex: seg.boneIndex, w });
      }
    }

    influences.sort((a, b) => b.w - a.w);
    const top = influences.slice(0, 4);
    let sum = top.reduce((acc, item) => acc + item.w, 0);

    if (sum <= 1e-6) {
      // Fallback to closest segment
      let bestIdx = segments[0]?.boneIndex ?? 0;
      let bestDist = Infinity;
      for (const seg of segments) {
        const dSq = distPointToSegmentSq(p, seg.start, seg.end);
        if (dSq < bestDist) {
          bestDist = dSq;
          bestIdx = seg.boneIndex;
        }
      }
      skinIndices[i * 4] = bestIdx;
      skinWeights[i * 4] = 1.0;
    } else {
      for (let k = 0; k < top.length; k++) {
        skinIndices[i * 4 + k] = top[k].boneIndex;
        skinWeights[i * 4 + k] = top[k].w / sum;
      }
    }
  }

  geo.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  return geo;
}

/**
 * Normalizes and merges rigged BufferGeometries sharing one material.
 */
export function mergeRiggedGeometries(parts) {
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const uv = new Float32Array(g.attributes.position.count * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  if (!merged) {
    throw new Error('mergeRiggedGeometries failed: mismatched geometry attributes');
  }
  return merged;
}

/**
 * Binds a rigged geometry + material to an existing skeleton.
 */
export function createBoundSkinnedMesh(name, geometry, material, skeleton) {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.bind(skeleton);
  return mesh;
}

/**
 * Creates a Node-safe RGBA DataTexture (embeds as PNG in GLTFExporter).
 * painter(x, y, u, v, width, height) => [r, g, b, a] (0..255)
 */
export function createProceduralDataTexture(width, height, painter, { srgb = true, repeat = false } = {}) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / Math.max(1, width - 1);
      const [r, g, b, a = 255] = painter(x, y, u, v, width, height);
      const idx = (y * width + x) * 4;
      data[idx] = Math.max(0, Math.min(255, r | 0));
      data[idx + 1] = Math.max(0, Math.min(255, g | 0));
      data[idx + 2] = Math.max(0, Math.min(255, b | 0));
      data[idx + 3] = Math.max(0, Math.min(255, a | 0));
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.flipY = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Authors a THREE.AnimationClip from Euler degree keyframes per bone.
 * boneTracks: {
 *   [boneName]: {
 *     rotations?: Array<[timeSec, [degX, degY, degZ]]>,
 *     positions?: Array<[timeSec, [dx, dy, dz]]> // delta relative to rest pose
 *   }
 * }
 */
export function createEulerAnimationClip(name, duration, boneTracks, boneMap) {
  const tracks = [];
  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const quat = new THREE.Quaternion();

  for (const [boneName, spec] of Object.entries(boneTracks)) {
    const bone = boneMap.get(boneName);
    if (!bone) {
      throw new Error(`Animation "${name}" references unknown bone "${boneName}"`);
    }

    if (spec.localRotations && spec.localRotations.length > 0) {
      const times = [];
      const values = [];
      for (const [t, [dx, dy, dz]] of spec.localRotations) {
        times.push(t);
        euler.set(
          THREE.MathUtils.degToRad(dx),
          THREE.MathUtils.degToRad(dy),
          THREE.MathUtils.degToRad(dz),
          'XYZ'
        );
        qLocal.copy(bone.quaternion).multiply(qWorldDelta.setFromEuler(euler));
        values.push(qLocal.x, qLocal.y, qLocal.z, qLocal.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
    } else if (spec.rotations && spec.rotations.length > 0) {
      const times = [];
      const values = [];
      for (const [t, [dx, dy, dz]] of spec.rotations) {
        times.push(t);
        euler.set(
          THREE.MathUtils.degToRad(dx),
          THREE.MathUtils.degToRad(dy),
          THREE.MathUtils.degToRad(dz),
          'XYZ'
        );
        quat.setFromEuler(euler);
        values.push(quat.x, quat.y, quat.z, quat.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values));
    }

    if (spec.positions && spec.positions.length > 0) {
      const times = [];
      const values = [];
      for (const [t, [ox, oy, oz]] of spec.positions) {
        times.push(t);
        values.push(
          bone.position.x + ox,
          bone.position.y + oy,
          bone.position.z + oz
        );
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${boneName}.position`, times, values));
    }
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

/**
 * Authors a THREE.AnimationClip using character-world-space Euler degree deltas
 * (+X = left, +Y = up, +Z = forward) on top of any imported MakeHuman/Mixamo rest pose.
 * Handles arbitrary Blender bone rolls and parent transforms automatically.
 */
export function createWorldDeltaAnimationClip(name, duration, boneTracks, boneMap) {
  const tracks = [];
  const rootParent = boneMap.get('Hips')?.parent || boneMap.values().next().value;
  if (rootParent) rootParent.updateWorldMatrix(true, true);

  // Cache rest world quaternions BEFORE generating tracks
  const restWorldQuats = new Map();
  const parentWorldQuats = new Map();
  for (const [boneName, bone] of boneMap.entries()) {
    const bw = new THREE.Quaternion();
    bone.getWorldQuaternion(bw);
    restWorldQuats.set(boneName, bw);

    const pw = new THREE.Quaternion();
    if (bone.parent) bone.parent.getWorldQuaternion(pw);
    parentWorldQuats.set(boneName, pw);
  }

  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const qWorldDelta = new THREE.Quaternion();
  const qLocal = new THREE.Quaternion();
  const invParent = new THREE.Quaternion();
  const vOffset = new THREE.Vector3();

  for (const [boneName, spec] of Object.entries(boneTracks)) {
    const bone = boneMap.get(boneName);
    if (!bone) {
      throw new Error(`Animation "${name}" references unknown bone "${boneName}"`);
    }
    const bw = restWorldQuats.get(boneName);
    const pw = parentWorldQuats.get(boneName);
    invParent.copy(pw).invert();

    if (spec.localRotations && spec.localRotations.length > 0) {
      const times = [];
      const values = [];
      for (const [t, [dx, dy, dz]] of spec.localRotations) {
        times.push(t);
        euler.set(
          THREE.MathUtils.degToRad(dx),
          THREE.MathUtils.degToRad(dy),
          THREE.MathUtils.degToRad(dz),
          'XYZ'
        );
        qLocal.copy(bone.quaternion).multiply(qWorldDelta.setFromEuler(euler));
        values.push(qLocal.x, qLocal.y, qLocal.z, qLocal.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
    } else if (spec.rotations && spec.rotations.length > 0) {
      const times = [];
      const values = [];
      for (const [t, [dx, dy, dz]] of spec.rotations) {
        times.push(t);
        euler.set(
          THREE.MathUtils.degToRad(dx),
          THREE.MathUtils.degToRad(dy),
          THREE.MathUtils.degToRad(dz),
          'XYZ'
        );
        qWorldDelta.setFromEuler(euler);
        qLocal.copy(invParent).multiply(qWorldDelta).multiply(bw);
        values.push(qLocal.x, qLocal.y, qLocal.z, qLocal.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
    }

    if (spec.positions && spec.positions.length > 0) {
      const times = [];
      const values = [];
      for (const [t, [ox, oy, oz]] of spec.positions) {
        times.push(t);
        vOffset.set(ox, oy, oz).applyQuaternion(invParent);
        values.push(
          bone.position.x + vOffset.x,
          bone.position.y + vOffset.y,
          bone.position.z + vOffset.z
        );
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${bone.name}.position`, times, values));
    }
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

export * from './anim-kit.mjs';
