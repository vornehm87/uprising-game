import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 1. Force & Easing Curves (t in [0, 1] -> scalar, may anticipate <0 or overshoot >1)
// ---------------------------------------------------------------------------
export const EASINGS = {
  linear: (t) => t,
  easeInOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeInQuad: (t) => t * t,
  easeInCubic: (t) => t * t * t,
  easeInExpo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
  easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeOutQuint: (t) => 1 - Math.pow(1 - t, 5),
  easeOutExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  easeInBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return c3 * t * t * t - c1 * t * t;
  },
  easeOutBack: (t) => {
    const c1 = 1.5;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  snapSwing: (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.pow(1 - t, 4) + Math.sin(t * Math.PI) * 0.06 * t;
  },
  heavyDrop: (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t < 0.8
      ? Math.pow(t / 0.8, 2)
      : 1 - Math.sin(((t - 0.8) / 0.2) * Math.PI) * 0.05;
  },
};

export function makeForceCurve({ accel = 3, overshoot = 0.08, anticipate = 0 } = {}) {
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const base =
      accel >= 1
        ? 1 - Math.pow(1 - t, accel)
        : Math.pow(t, 1 / Math.max(0.1, accel));
    const dip = anticipate
      ? -anticipate * Math.sin(Math.min(1, t * 3.5) * Math.PI) * (1 - t)
      : 0;
    const over = overshoot
      ? overshoot * Math.sin(t * Math.PI) * Math.pow(t, 0.7)
      : 0;
    return base + dip + over;
  };
}

export function resolveEase(spec) {
  if (typeof spec === 'function') return spec;
  if (typeof spec === 'string') {
    const fn = EASINGS[spec];
    if (!fn) throw new Error(`Unknown easing curve "${spec}"`);
    return fn;
  }
  if (spec && typeof spec === 'object') {
    if (spec.type === 'force') return makeForceCurve(spec);
    if (spec.type && EASINGS[spec.type]) return EASINGS[spec.type];
  }
  return EASINGS.easeInOutCubic;
}

// ---------------------------------------------------------------------------
// 2. Hand & Finger Pose Presets (local +rx curls inward on both L & R hands)
// ---------------------------------------------------------------------------
export const HAND_POSES = {
  gripWeapon: {
    index: [70, 84, 62],
    middle: [76, 88, 65],
    ring: [78, 88, 66],
    pinky: [74, 84, 60],
    spread: 1.5,
    thumb: [42, 55, 32],
    thumbOpp: 26,
  },
  gripTight: {
    index: [80, 94, 70],
    middle: [86, 98, 74],
    ring: [88, 98, 74],
    pinky: [84, 94, 68],
    spread: 1.0,
    thumb: [50, 64, 38],
    thumbOpp: 32,
  },
  fist: {
    index: [85, 95, 75],
    middle: [85, 95, 75],
    ring: [85, 95, 75],
    pinky: [85, 95, 75],
    spread: 0,
    thumb: [52, 65, 40],
    thumbOpp: 38,
  },
  openGuard: {
    index: [16, 22, 14],
    middle: [22, 28, 18],
    ring: [30, 36, 22],
    pinky: [36, 42, 26],
    spread: 6,
    thumb: [14, 18, 12],
    thumbOpp: 12,
  },
  claw: {
    index: [22, 58, 44],
    middle: [26, 64, 48],
    ring: [32, 66, 50],
    pinky: [38, 64, 46],
    spread: 11,
    thumb: [24, 36, 28],
    thumbOpp: 18,
  },
  relaxed: {
    index: [22, 28, 16],
    middle: [26, 32, 18],
    ring: [30, 36, 20],
    pinky: [34, 40, 24],
    spread: 3,
    thumb: [12, 14, 10],
    thumbOpp: 8,
  },
  splayed: {
    index: [-10, -4, 0],
    middle: [-10, -4, 0],
    ring: [-10, -4, 0],
    pinky: [-10, -4, 0],
    spread: 16,
    thumb: [-10, -6, 0],
    thumbOpp: -8,
  },
};

export function handPose(side, presetOrOverrides = 'relaxed') {
  const isL = String(side).toUpperCase() === 'L';
  const s = isL ? 'l' : 'r';
  const sign = isL ? 1 : -1;

  const cfg =
    typeof presetOrOverrides === 'string'
      ? HAND_POSES[presetOrOverrides]
      : { ...HAND_POSES[presetOrOverrides.preset || 'relaxed'], ...presetOrOverrides };

  if (!cfg) {
    throw new Error(`Unknown hand pose preset "${presetOrOverrides}"`);
  }

  const spread = cfg.spread ?? 0;
  const thumbOpp = cfg.thumbOpp ?? 10;
  const local = {};

  const fingers = [
    ['index', cfg.index, sign * spread],
    ['middle', cfg.middle, 0],
    ['ring', cfg.ring, -sign * (spread * 0.5)],
    ['pinky', cfg.pinky, -sign * spread],
  ];

  for (const [fname, [a1, a2, a3], sDeg] of fingers) {
    local[`${fname}_01_${s}`] = [a1, 0, sDeg];
    local[`${fname}_02_${s}`] = [a2, 0, 0];
    local[`${fname}_03_${s}`] = [a3, 0, 0];
  }

  const [t1, t2, t3] = cfg.thumb;
  local[`thumb_01_${s}`] = [t1, 0, -sign * thumbOpp];
  local[`thumb_02_${s}`] = [t2, 0, 0];
  if (t3 !== undefined) {
    local[`thumb_03_${s}`] = [t3, 0, 0];
  }

  return { local };
}

// ---------------------------------------------------------------------------
// 3. Segmented Skeletal Pose Builders
// ---------------------------------------------------------------------------
export function spineArc({
  pitch = 0,
  yaw = 0,
  roll = 0,
  hipsPos = [0, 0, 0],
  hipsShare = 0.18,
  headPitch = 0,
  headYaw = 0,
  headRoll = 0,
  neckShare = 0.35,
  lockHeadYaw = false,
} = {}) {
  const rest = 1 - hipsShare;
  const effectiveHeadYaw = (lockHeadYaw ? -yaw : 0) + headYaw;

  return {
    hipsPos: [...hipsPos],
    world: {
      Hips: [pitch * hipsShare, yaw * hipsShare, roll * hipsShare],
      Spine: [pitch * rest * 0.25, yaw * rest * 0.25, roll * rest * 0.25],
      spine_02: [pitch * rest * 0.35, yaw * rest * 0.35, roll * rest * 0.35],
      Chest: [pitch * rest * 0.40, yaw * rest * 0.40, roll * rest * 0.40],
      Neck: [headPitch * neckShare, effectiveHeadYaw * neckShare, headRoll * neckShare],
      Head: [
        headPitch * (1 - neckShare),
        effectiveHeadYaw * (1 - neckShare),
        headRoll * (1 - neckShare),
      ],
    },
  };
}

export function armPose(
  side,
  {
    clavicle = [0, 0, 0],
    upper = [0, 0, 0],
    elbow = 0,
    forearmTwist = 0,
    wrist = [0, 0, 0],
    wristLocal = null,
    hand = null,
  } = {}
) {
  const S = String(side).toUpperCase() === 'L' ? 'L' : 'R';
  const world = {
    [`Shoulder.${S}`]: [...clavicle],
    [`UpperArm.${S}`]: [...upper],
    [`LowerArm.${S}`]: [elbow, forearmTwist, 0],
    [`Hand.${S}`]: [...wrist],
  };
  const local = {};
  if (wristLocal) {
    local[`Hand.${S}`] = [...wristLocal];
  }
  const base = { world, local };
  return hand ? mergePoses(base, handPose(S, hand)) : base;
}

export function legPose(
  side,
  { hip = [0, 0, 0], knee = 0, ankle = [0, 0, 0], toe = 0 } = {}
) {
  const S = String(side).toUpperCase() === 'L' ? 'L' : 'R';
  return {
    world: {
      [`UpperLeg.${S}`]: [...hip],
      [`LowerLeg.${S}`]: [knee, 0, 0],
      [`Foot.${S}`]: [...ankle],
      [`Toe.${S}`]: [toe, 0, 0],
    },
  };
}

export function mergePoses(...poses) {
  const out = { world: {}, local: {} };
  for (const p of poses) {
    if (!p) continue;
    if (p.hipsPos) out.hipsPos = [...p.hipsPos];
    if (p.world) {
      for (const [k, v] of Object.entries(p.world)) out.world[k] = [...v];
    }
    if (p.local) {
      for (const [k, v] of Object.entries(p.local)) out.local[k] = [...v];
    }
  }
  return out;
}

function swapBoneSide(name) {
  if (name.endsWith('.L')) return `${name.slice(0, -2)}.R`;
  if (name.endsWith('.R')) return `${name.slice(0, -2)}.L`;
  if (name.endsWith('_l')) return `${name.slice(0, -2)}_r`;
  if (name.endsWith('_r')) return `${name.slice(0, -2)}_l`;
  return name;
}

export function mirrorPose(pose) {
  const out = { world: {}, local: {} };
  if (pose.hipsPos) {
    out.hipsPos = [-pose.hipsPos[0], pose.hipsPos[1], pose.hipsPos[2]];
  }
  if (pose.world) {
    for (const [k, [dx, dy, dz]] of Object.entries(pose.world)) {
      out.world[swapBoneSide(k)] = [dx, -dy, -dz];
    }
  }
  if (pose.local) {
    for (const [k, [dx, dy, dz]] of Object.entries(pose.local)) {
      out.local[swapBoneSide(k)] = [dx, -dy, -dz];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 4. Quaternion Extrapolation & Dense 30 FPS Pose-to-Pose Stitcher
// ---------------------------------------------------------------------------
const _qB = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qScaled = new THREE.Quaternion();
const _axis = new THREE.Vector3();

export function slerpExtrap(qA, qB, t, out = new THREE.Quaternion()) {
  _qB.copy(qB);
  if (qA.dot(_qB) < 0) {
    _qB.set(-_qB.x, -_qB.y, -_qB.z, -_qB.w);
  }
  if (t >= 0 && t <= 1) {
    return out.copy(qA).slerp(_qB, t).normalize();
  }
  _qDelta.copy(qA).invert().multiply(_qB);
  if (_qDelta.w < 0) {
    _qDelta.set(-_qDelta.x, -_qDelta.y, -_qDelta.z, -_qDelta.w);
  }
  const vLen = Math.hypot(_qDelta.x, _qDelta.y, _qDelta.z);
  if (vLen < 1e-6) {
    return out.copy(qA);
  }
  const theta = 2 * Math.atan2(vLen, Math.max(-1, Math.min(1, _qDelta.w)));
  _axis.set(_qDelta.x / vLen, _qDelta.y / vLen, _qDelta.z / vLen);
  _qScaled.setFromAxisAngle(_axis, theta * t);
  return out.copy(qA).multiply(_qScaled).normalize();
}

export function stitchPoseSequence(
  name,
  steps,
  boneMap,
  { fps = 30, loop = false, chainLag = {} } = {}
) {
  if (!steps || steps.length === 0) {
    throw new Error(`stitchPoseSequence("${name}") requires at least one step.`);
  }

  const rootParent = boneMap.get('Hips')?.parent || boneMap.values().next().value;
  if (rootParent) rootParent.updateWorldMatrix(true, true);

  // Collect animated bones across all step poses (skip missing optional bones gracefully only for fingers/spine_02 if absent)
  const animatedBones = new Set();
  for (const step of steps) {
    const p = step.pose || {};
    if (p.world) {
      for (const bName of Object.keys(p.world)) {
        if (!boneMap.has(bName)) {
          throw new Error(`Animation "${name}" references unknown bone "${bName}"`);
        }
        animatedBones.add(bName);
      }
    }
    if (p.local) {
      for (const bName of Object.keys(p.local)) {
        if (boneMap.has(bName)) animatedBones.add(bName);
      }
    }
  }

  // Cache rest local & world quaternions + parent inverse world quaternions
  const restWorld = new Map();
  const invParentWorld = new Map();
  const restLocal = new Map();
  for (const bName of animatedBones) {
    const bone = boneMap.get(bName);
    const bw = new THREE.Quaternion();
    bone.getWorldQuaternion(bw);
    restWorld.set(bName, bw);
    const pw = new THREE.Quaternion();
    if (bone.parent) bone.parent.getWorldQuaternion(pw);
    invParentWorld.set(bName, pw.invert());
    restLocal.set(bName, bone.quaternion.clone());
  }

  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const qWorld = new THREE.Quaternion();
  const qLocalAdd = new THREE.Quaternion();

  function compilePoseQuats(pose) {
    const map = new Map();
    for (const bName of animatedBones) {
      const wDeg = pose.world?.[bName];
      const lDeg = pose.local?.[bName];
      let q;
      if (wDeg) {
        euler.set(
          THREE.MathUtils.degToRad(wDeg[0]),
          THREE.MathUtils.degToRad(wDeg[1]),
          THREE.MathUtils.degToRad(wDeg[2]),
          'XYZ'
        );
        qWorld.setFromEuler(euler);
        q = invParentWorld.get(bName).clone().multiply(qWorld).multiply(restWorld.get(bName));
      } else {
        q = restLocal.get(bName).clone();
      }
      if (lDeg) {
        euler.set(
          THREE.MathUtils.degToRad(lDeg[0]),
          THREE.MathUtils.degToRad(lDeg[1]),
          THREE.MathUtils.degToRad(lDeg[2]),
          'XYZ'
        );
        qLocalAdd.setFromEuler(euler);
        q.multiply(qLocalAdd);
      }
      map.set(bName, q.normalize());
    }
    return map;
  }

  // Build piecewise timeline segments: { t0, t1, type: 'move'|'hold', quatsA, quatsB, posA, posB, ease, shake }
  const segments = [];
  let curT = 0;
  let prevQuats = compilePoseQuats(steps[0].pose);
  let prevPos = steps[0].pose.hipsPos ? [...steps[0].pose.hipsPos] : [0, 0, 0];

  if (steps[0].hold && steps[0].hold > 0) {
    segments.push({
      t0: 0,
      t1: steps[0].hold,
      type: 'hold',
      quatsA: prevQuats,
      quatsB: prevQuats,
      posA: prevPos,
      posB: prevPos,
      ease: EASINGS.linear,
      shake: steps[0].shake || null,
    });
    curT += steps[0].hold;
  }

  for (let i = 1; i < steps.length; i++) {
    const step = steps[i];
    const nextQuats = compilePoseQuats(step.pose);
    const nextPos = step.pose.hipsPos ? [...step.pose.hipsPos] : [0, 0, 0];
    const dur = step.duration ?? 0;

    if (dur > 0) {
      segments.push({
        t0: curT,
        t1: curT + dur,
        type: 'move',
        quatsA: prevQuats,
        quatsB: nextQuats,
        posA: prevPos,
        posB: nextPos,
        ease: resolveEase(step.ease),
        shake: null,
      });
      curT += dur;
    }

    if (step.hold && step.hold > 0) {
      segments.push({
        t0: curT,
        t1: curT + step.hold,
        type: 'hold',
        quatsA: nextQuats,
        quatsB: nextQuats,
        posA: nextPos,
        posB: nextPos,
        ease: EASINGS.linear,
        shake: step.shake || null,
      });
      curT += step.hold;
    }

    prevQuats = nextQuats;
    prevPos = nextPos;
  }

  const totalDuration = Math.max(1 / fps, curT);
  const frameCount = Math.max(1, Math.round(totalDuration * fps));
  const times = [];
  for (let f = 0; f <= frameCount; f++) {
    times.push(f === frameCount ? totalDuration : Number((f / fps).toFixed(6)));
  }

  function findSegment(tVal) {
    for (let i = 0; i < segments.length; i++) {
      if (tVal <= segments[i].t1 + 1e-7 || i === segments.length - 1) {
        return segments[i];
      }
    }
    return segments[0];
  }

  function evalTime(tRaw, lagSec) {
    let t = tRaw - (lagSec || 0);
    if (loop) {
      t = ((t % totalDuration) + totalDuration) % totalDuration;
    } else {
      t = Math.max(0, Math.min(totalDuration, t));
    }
    return t;
  }

  const tracks = [];
  const qSample = new THREE.Quaternion();
  const qShake = new THREE.Quaternion();

  // Quaternion tracks for each animated bone
  for (const bName of animatedBones) {
    const bone = boneMap.get(bName);
    const lag = chainLag[bName] || 0;
    const values = [];

    for (let f = 0; f < times.length; f++) {
      if (loop && f === times.length - 1) {
        values.push(values[0], values[1], values[2], values[3]);
        continue;
      }
      const t = evalTime(times[f], lag);
      const seg = findSegment(t);
      const qA = seg.quatsA.get(bName);
      const qB = seg.quatsB.get(bName);
      const span = Math.max(1e-6, seg.t1 - seg.t0);
      const rawU = Math.max(0, Math.min(1, (t - seg.t0) / span));

      if (seg.type === 'hold') {
        qSample.copy(qA);
        if (seg.shake && (!seg.shake.bones || seg.shake.bones.includes(bName))) {
          const amp = THREE.MathUtils.degToRad(seg.shake.ampDeg ?? 1.8);
          const freq = seg.shake.freq ?? 55;
          const env = Math.sin(rawU * Math.PI);
          const wave = Math.sin(rawU * span * freq * Math.PI * 2) * amp * env;
          euler.set(wave, wave * 0.5, -wave * 0.6, 'XYZ');
          qShake.setFromEuler(euler);
          qSample.multiply(qShake).normalize();
        }
      } else {
        const eased = seg.ease(rawU);
        slerpExtrap(qA, qB, eased, qSample);
      }

      // Ensure continuous hemisphere with previous frame
      if (values.length >= 4) {
        const px = values[values.length - 4];
        const py = values[values.length - 3];
        const pz = values[values.length - 2];
        const pw = values[values.length - 1];
        if (px * qSample.x + py * qSample.y + pz * qSample.z + pw * qSample.w < 0) {
          qSample.set(-qSample.x, -qSample.y, -qSample.z, -qSample.w);
        }
      }

      values.push(qSample.x, qSample.y, qSample.z, qSample.w);
    }

    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
  }

  // Hips.position track (if any step specifies non-zero hipsPos)
  const hasHipsPos = steps.some(
    (s) => s.pose.hipsPos && (s.pose.hipsPos[0] !== 0 || s.pose.hipsPos[1] !== 0 || s.pose.hipsPos[2] !== 0)
  );
  if (hasHipsPos && boneMap.has('Hips')) {
    const hipsBone = boneMap.get('Hips');
    const hipsInvParent = new THREE.Quaternion();
    if (hipsBone.parent) {
      const pw = new THREE.Quaternion();
      hipsBone.parent.getWorldQuaternion(pw);
      hipsInvParent.copy(pw).invert();
    }
    const lag = chainLag.Hips || 0;
    const vOff = new THREE.Vector3();
    const posValues = [];

    for (let f = 0; f < times.length; f++) {
      if (loop && f === times.length - 1) {
        posValues.push(posValues[0], posValues[1], posValues[2]);
        continue;
      }
      const t = evalTime(times[f], lag);
      const seg = findSegment(t);
      const span = Math.max(1e-6, seg.t1 - seg.t0);
      const rawU = Math.max(0, Math.min(1, (t - seg.t0) / span));
      const e = seg.type === 'hold' ? 0 : seg.ease(rawU);

      vOff.set(
        seg.posA[0] + (seg.posB[0] - seg.posA[0]) * e,
        seg.posA[1] + (seg.posB[1] - seg.posA[1]) * e,
        seg.posA[2] + (seg.posB[2] - seg.posA[2]) * e
      );
      vOff.applyQuaternion(hipsInvParent);
      posValues.push(
        hipsBone.position.x + vOff.x,
        hipsBone.position.y + vOff.y,
        hipsBone.position.z + vOff.z
      );
    }
    tracks.push(new THREE.VectorKeyframeTrack(`${hipsBone.name}.position`, times, posValues));
  }

  return new THREE.AnimationClip(name, totalDuration, tracks);
}

export function inspectClipMotion(clip) {
  let maxStepDeg = 0;
  let hasNaN = false;
  let maxSamples = 0;

  const qPrev = new THREE.Quaternion();
  const qCur = new THREE.Quaternion();

  for (const track of clip.tracks) {
    maxSamples = Math.max(maxSamples, track.times.length);
    for (let i = 0; i < track.values.length; i++) {
      if (!Number.isFinite(track.values[i])) hasNaN = true;
    }
    if (track.ValueTypeName === 'quaternion') {
      for (let i = 4; i < track.values.length; i += 4) {
        qPrev.set(track.values[i - 4], track.values[i - 3], track.values[i - 2], track.values[i - 1]);
        qCur.set(track.values[i], track.values[i + 1], track.values[i + 2], track.values[i + 3]);
        const dot = Math.min(1, Math.abs(qPrev.dot(qCur)));
        const deg = THREE.MathUtils.radToDeg(2 * Math.acos(dot));
        if (deg > maxStepDeg) maxStepDeg = deg;
      }
    }
  }

  return {
    name: clip.name,
    duration: Number(clip.duration.toFixed(3)),
    tracks: clip.tracks.length,
    samplesPerTrack: maxSamples,
    maxStepDeg: Number(maxStepDeg.toFixed(2)),
    hasNaN,
  };
}

// ---------------------------------------------------------------------------
// 5. JSON Animation Compilation & Live Pose Read/Write Helpers
// ---------------------------------------------------------------------------
const BONE_LOAD_ALIASES = {
  Hips: ['Hips', 'pelvis', 'mixamorigHips', 'hip'],
  Spine: ['Spine', 'spine_01', 'mixamorigSpine'],
  spine_02: ['spine_02', 'mixamorigSpine1'],
  Chest: ['Chest', 'spine_03', 'spine_02', 'mixamorigSpine2', 'mixamorigSpine1'],
  Neck: ['Neck', 'neck_01', 'mixamorigNeck'],
  Head: ['Head', 'head', 'mixamorigHead'],
  'Shoulder.L': ['Shoulder.L', 'ShoulderL', 'clavicle_l', 'mixamorigLeftShoulder'],
  'UpperArm.L': ['UpperArm.L', 'UpperArmL', 'upperarm_l', 'mixamorigLeftArm'],
  'LowerArm.L': ['LowerArm.L', 'LowerArmL', 'lowerarm_l', 'mixamorigLeftForeArm'],
  'Hand.L': ['Hand.L', 'HandL', 'hand_l', 'mixamorigLeftHand'],
  'Shoulder.R': ['Shoulder.R', 'ShoulderR', 'clavicle_r', 'mixamorigRightShoulder'],
  'UpperArm.R': ['UpperArm.R', 'UpperArmR', 'upperarm_r', 'mixamorigRightArm'],
  'LowerArm.R': ['LowerArm.R', 'LowerArmR', 'lowerarm_r', 'mixamorigRightForeArm'],
  'Hand.R': ['Hand.R', 'HandR', 'hand_r', 'mixamorigRightHand'],
  'UpperLeg.L': ['UpperLeg.L', 'UpperLegL', 'thigh_l', 'mixamorigLeftUpLeg'],
  'LowerLeg.L': ['LowerLeg.L', 'LowerLegL', 'calf_l', 'mixamorigLeftLeg'],
  'Foot.L': ['Foot.L', 'FootL', 'foot_l', 'mixamorigLeftFoot'],
  'Toe.L': ['Toe.L', 'ToeL', 'ball_l', 'mixamorigLeftToeBase'],
  'UpperLeg.R': ['UpperLeg.R', 'UpperLegR', 'thigh_r', 'mixamorigRightUpLeg'],
  'LowerLeg.R': ['LowerLeg.R', 'LowerLegR', 'calf_r', 'mixamorigRightLeg'],
  'Foot.R': ['Foot.R', 'FootR', 'foot_r', 'mixamorigRightFoot'],
  'Toe.R': ['Toe.R', 'ToeR', 'ball_r', 'mixamorigRightToeBase'],
};

export function buildAliasBoneMap(root) {
  const raw = new Map();
  root.traverse((o) => {
    if (o.isBone) raw.set(o.name, o);
  });
  const map = new Map();
  for (const [stdName, aliases] of Object.entries(BONE_LOAD_ALIASES)) {
    for (const a of aliases) {
      if (raw.has(a)) {
        map.set(stdName, raw.get(a));
        break;
      }
    }
  }
  const seenBones = new Set(map.values());
  for (const [n, b] of raw.entries()) {
    if (!map.has(n) && !seenBones.has(b)) {
      map.set(n, b);
      seenBones.add(b);
    }
  }
  return map;
}

export function expandPoseHands(pose) {
  const out = {
    world: {},
    local: {},
  };
  if (!pose) return out;
  if (pose.hipsPos) out.hipsPos = [...pose.hipsPos];
  if (pose.world) {
    for (const [k, v] of Object.entries(pose.world)) out.world[k] = [...v];
  }
  if (pose.local) {
    for (const [k, v] of Object.entries(pose.local)) out.local[k] = [...v];
  }
  if (pose.hands) {
    for (const side of ['L', 'R']) {
      const preset = pose.hands[side];
      if (!preset) continue;
      const hp = handPose(side, preset).local;
      for (const [k, v] of Object.entries(hp)) {
        if (!(k in out.local)) out.local[k] = v;
      }
    }
  }
  return out;
}

export function compileClipsFromJson(animJson, boneMap) {
  if (!animJson || !animJson.clips) {
    throw new Error('compileClipsFromJson requires { clips: { ... } }');
  }
  const fps = animJson.fps || 30;
  const clips = [];
  for (const [clipName, clipDef] of Object.entries(animJson.clips)) {
    const steps = (clipDef.keyframes || []).map((kf) => ({
      duration: kf.duration ?? 0,
      hold: kf.hold ?? 0,
      ease: kf.ease || 'easeInOutCubic',
      shake: kf.shake || null,
      pose: expandPoseHands(kf.pose),
    }));
    if (steps.length === 0) continue;
    clips.push(
      stitchPoseSequence(clipName, steps, boneMap, {
        fps,
        loop: !!clipDef.loop,
        chainLag: clipDef.chainLag || {},
      })
    );
  }
  return clips;
}

export function buildRestCache(boneMap) {
  const rootParent = boneMap.get('Hips')?.parent || boneMap.values().next().value;
  if (rootParent) rootParent.updateWorldMatrix(true, true);

  const restLocal = new Map();
  const restWorld = new Map();
  const invParentWorld = new Map();
  const parentWorld = new Map();

  for (const [bName, bone] of boneMap.entries()) {
    restLocal.set(bName, bone.quaternion.clone());
    const bw = new THREE.Quaternion();
    bone.getWorldQuaternion(bw);
    restWorld.set(bName, bw);

    const pw = new THREE.Quaternion();
    if (bone.parent) bone.parent.getWorldQuaternion(pw);
    parentWorld.set(bName, pw);
    invParentWorld.set(bName, pw.clone().invert());
  }

  const hipsBone = boneMap.get('Hips');
  const restHipsPos = hipsBone ? hipsBone.position.clone() : new THREE.Vector3();
  const hipsInvParent = invParentWorld.get('Hips') || new THREE.Quaternion();

  return {
    rootParent,
    restLocal,
    restWorld,
    invParentWorld,
    parentWorld,
    restHipsPos,
    hipsInvParent,
  };
}

export function applyPoseToSkeleton(pose, boneMap, restCache) {
  const p = expandPoseHands(pose);
  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const qWorld = new THREE.Quaternion();
  const qLocalAdd = new THREE.Quaternion();
  const qFinal = new THREE.Quaternion();

  for (const [bName, bone] of boneMap.entries()) {
    const wDeg = p.world?.[bName];
    const lDeg = p.local?.[bName];
    if (wDeg) {
      euler.set(
        THREE.MathUtils.degToRad(wDeg[0]),
        THREE.MathUtils.degToRad(wDeg[1]),
        THREE.MathUtils.degToRad(wDeg[2]),
        'XYZ'
      );
      qWorld.setFromEuler(euler);
      qFinal
        .copy(restCache.invParentWorld.get(bName))
        .multiply(qWorld)
        .multiply(restCache.restWorld.get(bName));
    } else {
      qFinal.copy(restCache.restLocal.get(bName));
    }
    if (lDeg) {
      euler.set(
        THREE.MathUtils.degToRad(lDeg[0]),
        THREE.MathUtils.degToRad(lDeg[1]),
        THREE.MathUtils.degToRad(lDeg[2]),
        'XYZ'
      );
      qLocalAdd.setFromEuler(euler);
      qFinal.multiply(qLocalAdd);
    }
    bone.quaternion.copy(qFinal).normalize();
  }

  const hipsBone = boneMap.get('Hips');
  if (hipsBone) {
    const off = p.hipsPos || [0, 0, 0];
    const v = new THREE.Vector3(off[0], off[1], off[2]).applyQuaternion(restCache.hipsInvParent);
    hipsBone.position.copy(restCache.restHipsPos).add(v);
  }

  if (restCache.rootParent) {
    restCache.rootParent.updateWorldMatrix(true, true);
  }
}

export function readBonePoseDelta(boneName, bone, restCache, isLocal = false) {
  const qDelta = new THREE.Quaternion();
  if (isLocal) {
    const rLocal = restCache.restLocal.get(boneName);
    if (!rLocal) return [0, 0, 0];
    qDelta.copy(rLocal).invert().multiply(bone.quaternion).normalize();
  } else {
    const pWorld = restCache.parentWorld.get(boneName);
    const rWorld = restCache.restWorld.get(boneName);
    if (!pWorld || !rWorld) return [0, 0, 0];
    qDelta
      .copy(pWorld)
      .multiply(bone.quaternion)
      .multiply(rWorld.clone().invert())
      .normalize();
  }
  const euler = new THREE.Euler().setFromQuaternion(qDelta, 'XYZ');
  const round1 = (rad) => {
    const d = Math.round(THREE.MathUtils.radToDeg(rad) * 10) / 10;
    return Object.is(d, -0) ? 0 : d;
  };
  return [round1(euler.x), round1(euler.y), round1(euler.z)];
}
