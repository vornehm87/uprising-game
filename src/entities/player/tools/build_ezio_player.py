#!/usr/bin/env python3
"""
Builds the rigged and animated Master Assassin Ezio player GLB from models/ezio.glb.
Preserves all 20 embedded PNG textures, PBR materials, normals, tangents, and UVs,
strips the stray background mesh Object_0, normalizes geometry to 1.80m Y-up facing +Z,
binds a 19-bone English humanoid skeleton, and authors 7 30-FPS combat/locomotion clips.
"""

from __future__ import annotations

import copy
import json
import math
import os
import struct
from pathlib import Path
from typing import Any


ROOT_DIR = Path(__file__).resolve().parents[4]
SRC_GLB = ROOT_DIR / "models" / "ezio.glb"
OUT_GLB = ROOT_DIR / "src" / "entities" / "player" / "models" / "ezio.glb"

FPS = 30


# ---------------------------------------------------------------------------
# Quaternion & Vector Helpers (glTF XYZW convention)
# ---------------------------------------------------------------------------

def vec_sub(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def vec_add(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def vec_dot(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vec_len(a: tuple[float, float, float]) -> float:
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def vec_norm(a: tuple[float, float, float]) -> tuple[float, float, float]:
    l = vec_len(a)
    if l < 1e-8:
        return (0.0, 1.0, 0.0)
    return (a[0] / l, a[1] / l, a[2] / l)


def point_seg_dist(
    p: tuple[float, float, float],
    a: tuple[float, float, float],
    b: tuple[float, float, float],
) -> tuple[float, float]:
    ab = vec_sub(b, a)
    ap = vec_sub(p, a)
    denom = vec_dot(ab, ab)
    if denom < 1e-10:
        return vec_len(ap), 0.0
    t = max(0.0, min(1.0, vec_dot(ap, ab) / denom))
    proj = (a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t)
    return vec_len(vec_sub(p, proj)), t


def quat_from_axis_angle(ax: float, ay: float, az: float, rad: float) -> tuple[float, float, float, float]:
    half = rad * 0.5
    s = math.sin(half)
    return (ax * s, ay * s, az * s, math.cos(half))


def quat_mul(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def quat_norm(q: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    x, y, z, w = q
    l = math.sqrt(x * x + y * y + z * z + w * w)
    if l < 1e-10:
        return (0.0, 0.0, 0.0, 1.0)
    return (x / l, y / l, z / l, w / l)


def quat_slerp(a: tuple[float, float, float, float], b: tuple[float, float, float, float], t: float) -> tuple[float, float, float, float]:
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    dot = ax * bx + ay * by + az * bz + aw * bw
    if dot < 0.0:
        bx, by, bz, bw = -bx, -by, -bz, -bw
        dot = -dot
    if dot > 0.9995:
        return quat_norm((
            ax + t * (bx - ax),
            ay + t * (by - ay),
            az + t * (bz - az),
            aw + t * (bw - aw),
        ))
    theta0 = math.acos(max(-1.0, min(1.0, dot)))
    theta = theta0 * t
    sin_theta = math.sin(theta)
    sin_theta0 = math.sin(theta0)
    s0 = math.cos(theta) - dot * sin_theta / sin_theta0
    s1 = sin_theta / sin_theta0
    return quat_norm((s0 * ax + s1 * bx, s0 * ay + s1 * by, s0 * az + s1 * bz, s0 * aw + s1 * bw))


def quat_from_world_rot(rx: float = 0.0, ry: float = 0.0, rz: float = 0.0) -> tuple[float, float, float, float]:
    """Compose rotations in order: Rz first (arm/leg rest drop), then Rx (forward/back swing), then Ry (yaw twist)."""
    qz = quat_from_axis_angle(0.0, 0.0, 1.0, rz)
    qx = quat_from_axis_angle(1.0, 0.0, 0.0, rx)
    qy = quat_from_axis_angle(0.0, 1.0, 0.0, ry)
    return quat_norm(quat_mul(qy, quat_mul(qx, qz)))


def quat_rotate_vec(q: tuple[float, float, float, float], v: tuple[float, float, float]) -> tuple[float, float, float]:
    qx, qy, qz, qw = q
    vx, vy, vz = v
    tx = 2.0 * (qy * vz - qz * vy)
    ty = 2.0 * (qz * vx - qx * vz)
    tz = 2.0 * (qx * vy - qy * vx)
    return (
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
    )


# ---------------------------------------------------------------------------
# Easing & Keyframe Track Builder
# ---------------------------------------------------------------------------

def ease_linear(t: float) -> float:
    return t


def ease_in_out_sine(t: float) -> float:
    return 0.5 * (1.0 - math.cos(math.pi * t))


def ease_in_out_cubic(t: float) -> float:
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) * 0.5


def ease_out_cubic(t: float) -> float:
    return 1.0 - (1.0 - t) ** 3


def ease_out_expo(t: float) -> float:
    return 1.0 if t >= 1.0 else 1.0 - (2.0 ** (-10.0 * t))


def ease_in_back(t: float) -> float:
    c1 = 1.70158
    c3 = c1 + 1.0
    return c3 * t * t * t - c1 * t * t


def ease_out_back(t: float) -> float:
    c1 = 1.4
    c3 = c1 + 1.0
    return 1.0 + c3 * ((t - 1.0) ** 3) + c1 * ((t - 1.0) ** 2)


EASINGS = {
    "linear": ease_linear,
    "sine": ease_in_out_sine,
    "cubic": ease_in_out_cubic,
    "out_cubic": ease_out_cubic,
    "out_expo": ease_out_expo,
    "in_back": ease_in_back,
    "out_back": ease_out_back,
}


# ---------------------------------------------------------------------------
# 19-Bone Humanoid Skeleton (A-pose fitted directly to Ezio's measured bounds)
# ---------------------------------------------------------------------------

BONE_SPECS: list[tuple[str, str | None, tuple[float, float, float]]] = [
    ("Hips", None, (0.00, 0.96, 0.03)),
    ("Spine", "Hips", (0.00, 1.13, 0.03)),
    ("Chest", "Spine", (0.00, 1.32, 0.03)),
    ("Neck", "Chest", (0.00, 1.49, 0.04)),
    ("Head", "Neck", (0.00, 1.62, 0.06)),
    ("Shoulder.L", "Chest", (0.07, 1.43, 0.02)),
    ("UpperArm.L", "Shoulder.L", (0.19, 1.42, 0.01)),
    ("LowerArm.L", "UpperArm.L", (0.41, 1.23, 0.02)),
    ("Hand.L", "LowerArm.L", (0.58, 1.05, 0.08)),
    ("Shoulder.R", "Chest", (-0.07, 1.43, 0.02)),
    ("UpperArm.R", "Shoulder.R", (-0.19, 1.42, 0.01)),
    ("LowerArm.R", "UpperArm.R", (-0.41, 1.23, 0.02)),
    ("Hand.R", "LowerArm.R", (-0.58, 1.05, 0.08)),
    ("UpperLeg.L", "Hips", (0.11, 0.92, 0.03)),
    ("LowerLeg.L", "UpperLeg.L", (0.14, 0.49, 0.04)),
    ("Foot.L", "LowerLeg.L", (0.19, 0.10, 0.03)),
    ("Toe.L", "Foot.L", (0.20, 0.02, 0.16)),
    ("UpperLeg.R", "Hips", (-0.11, 0.92, 0.03)),
    ("LowerLeg.R", "UpperLeg.R", (-0.15, 0.49, 0.04)),
    ("Foot.R", "LowerLeg.R", (-0.20, 0.10, 0.03)),
    ("Toe.R", "Foot.R", (-0.21, 0.02, 0.16)),
]

BONE_INDEX = {name: i for i, (name, _, _) in enumerate(BONE_SPECS)}
BONE_POS = {name: pos for name, _, pos in BONE_SPECS}
BONE_PARENT = {name: parent for name, parent, _ in BONE_SPECS}
BONE_CHILDREN: dict[str, list[str]] = {name: [] for name, _, _ in BONE_SPECS}
for b_name, b_parent, _ in BONE_SPECS:
    if b_parent is not None:
        BONE_CHILDREN[b_parent].append(b_name)


# ---------------------------------------------------------------------------
# Anatomical Capsule Skinning Tailored for Ezio Mesh Pieces
# ---------------------------------------------------------------------------

# Capsule definitions: (bone_name, start_pos, end_pos, falloff_radius)
CAPSULES_HEAD = [
    ("Head", (0.00, 1.56, 0.04), (0.00, 1.79, 0.06), 0.08),
    ("Neck", (0.00, 1.48, 0.03), (0.00, 1.57, 0.04), 0.06),
]

CAPSULES_TORSO = [
    ("Hips", (0.00, 0.92, 0.03), (0.00, 1.07, 0.03), 0.08),
    ("Spine", (0.00, 1.07, 0.03), (0.00, 1.24, 0.03), 0.08),
    ("Chest", (0.00, 1.24, 0.03), (0.00, 1.46, 0.03), 0.09),
    ("Neck", (0.00, 1.46, 0.04), (0.00, 1.56, 0.04), 0.06),
]

CAPSULES_ARM_L = [
    ("Shoulder.L", (0.07, 1.43, 0.02), (0.19, 1.42, 0.01), 0.06),
    ("UpperArm.L", (0.19, 1.42, 0.01), (0.41, 1.23, 0.02), 0.065),
    ("LowerArm.L", (0.41, 1.23, 0.02), (0.58, 1.05, 0.08), 0.055),
    ("Hand.L", (0.58, 1.05, 0.08), (0.72, 0.93, 0.13), 0.05),
]

CAPSULES_ARM_R = [
    ("Shoulder.R", (-0.07, 1.43, 0.02), (-0.19, 1.42, 0.01), 0.06),
    ("UpperArm.R", (-0.19, 1.42, 0.01), (-0.41, 1.23, 0.02), 0.065),
    ("LowerArm.R", (-0.41, 1.23, 0.02), (-0.58, 1.05, 0.08), 0.055),
    ("Hand.R", (-0.58, 1.05, 0.08), (-0.72, 0.93, 0.13), 0.05),
]

CAPSULES_LEG_L = [
    ("UpperLeg.L", (0.11, 0.92, 0.03), (0.14, 0.49, 0.04), 0.09),
    ("LowerLeg.L", (0.14, 0.49, 0.04), (0.19, 0.10, 0.03), 0.075),
    ("Foot.L", (0.19, 0.10, 0.03), (0.20, 0.02, 0.16), 0.06),
    ("Toe.L", (0.20, 0.02, 0.16), (0.20, 0.01, 0.24), 0.05),
]

CAPSULES_LEG_R = [
    ("UpperLeg.R", (-0.11, 0.92, 0.03), (-0.15, 0.49, 0.04), 0.09),
    ("LowerLeg.R", (-0.15, 0.49, 0.04), (-0.20, 0.10, 0.03), 0.075),
    ("Foot.R", (-0.20, 0.10, 0.03), (-0.21, 0.02, 0.16), 0.06),
    ("Toe.R", (-0.21, 0.02, 0.16), (-0.21, 0.01, 0.24), 0.05),
]

CAPSULES_CAPE_L = [
    ("Chest", (0.00, 1.25, -0.02), (0.04, 1.46, -0.02), 0.11),
    ("Shoulder.L", (0.07, 1.43, -0.01), (0.19, 1.42, -0.01), 0.09),
    ("UpperArm.L", (0.19, 1.42, 0.00), (0.41, 1.23, 0.01), 0.11),
    ("Spine", (0.04, 1.07, -0.05), (0.04, 1.25, -0.04), 0.14),
    ("Hips", (0.04, 0.72, -0.08), (0.04, 1.07, -0.06), 0.18),
]


def _score_capsules(
    p: tuple[float, float, float],
    capsules: list[tuple[str, tuple[float, float, float], tuple[float, float, float], float]],
    sharpness: float = 3.2,
) -> dict[str, float]:
    weights: dict[str, float] = {}
    for bname, a, b, radius in capsules:
        d, _ = point_seg_dist(p, a, b)
        # Smooth inverse-distance falloff scaled by segment radius
        u = d / max(radius, 1e-4)
        w = 1.0 / ((u * u + 0.04) ** (sharpness * 0.5))
        weights[bname] = max(weights.get(bname, 0.0), w)
    return weights


def compute_vertex_skinning(
    orig_mesh_idx: int, p: tuple[float, float, float]
) -> tuple[tuple[int, int, int, int], tuple[float, float, float, float]]:
    """Compute top-4 normalized (JOINTS_0, WEIGHTS_0) for a normalized Y-up vertex on mesh `orig_mesh_idx`."""
    x, y, z = p
    raw: dict[str, float] = {}

    if orig_mesh_idx in (1, 2, 3, 4):
        # Head / teeth / eyes: keep firmly attached to Head above jaw, smooth transition to Neck
        if y >= 1.545:
            raw = {"Head": 1.0}
        else:
            raw = _score_capsules(p, CAPSULES_HEAD, sharpness=4.0)

    elif orig_mesh_idx in (5, 10):
        # Hands (5) and bracers (10)
        caps = CAPSULES_ARM_L if x >= 0.0 else CAPSULES_ARM_R
        raw = _score_capsules(p, caps, sharpness=3.8)
        if orig_mesh_idx == 5 and abs(x) > 0.56:
            # Bias fingers/palm toward Hand so cuffs follow LowerArm while palm follows Hand
            hand_b = "Hand.L" if x >= 0.0 else "Hand.R"
            low_b = "LowerArm.L" if x >= 0.0 else "LowerArm.R"
            t = max(0.0, min(1.0, (abs(x) - 0.55) / 0.08))
            raw = {hand_b: 0.25 + 0.75 * t, low_b: 0.75 * (1.0 - t)}

    elif orig_mesh_idx == 6:
        # Left-shoulder assassin cape
        raw = _score_capsules(p, CAPSULES_CAPE_L, sharpness=2.8)
        # Smoothly anchor lower hanging hem to Hips / Chest without pulling by far elbow
        if y < 1.15:
            hem_t = max(0.0, min(1.0, (1.15 - y) / 0.45))
            raw["Hips"] = raw.get("Hips", 0.0) * (1.0 + 1.8 * hem_t)
            raw["UpperArm.L"] = raw.get("UpperArm.L", 0.0) * (1.0 - 0.7 * hem_t)

    elif orig_mesh_idx == 9:
        # Collar / scarf / lapels
        raw = _score_capsules(p, [
            ("Chest", (0.00, 1.24, 0.03), (0.00, 1.46, 0.03), 0.09),
            ("Neck", (0.00, 1.46, 0.04), (0.00, 1.56, 0.04), 0.06),
            ("Head", (0.00, 1.56, 0.04), (0.00, 1.65, 0.05), 0.06),
        ], sharpness=3.4)

    elif orig_mesh_idx == 11:
        # Belt buckle
        raw = {"Spine": 0.45, "Hips": 0.55}

    elif orig_mesh_idx == 12:
        # Inner waistcoat / sash / shoulder trim
        if x > 0.19 and y > 1.30:
            raw = _score_capsules(p, CAPSULES_TORSO + CAPSULES_ARM_L[:2], sharpness=3.4)
        elif x < -0.19 and y > 1.30:
            raw = _score_capsules(p, CAPSULES_TORSO + CAPSULES_ARM_R[:2], sharpness=3.4)
        else:
            raw = _score_capsules(p, CAPSULES_TORSO, sharpness=3.4)

    elif orig_mesh_idx == 13:
        # Boots
        caps = CAPSULES_LEG_L if x >= 0.0 else CAPSULES_LEG_R
        raw = _score_capsules(p, caps, sharpness=4.0)

    else:
        # Outer white assassin robe, hood, sleeves, and coat tails (meshes 7, 8)
        if y >= 1.51 and abs(x) < 0.22:
            # Peaked Assassin Hood & collar rim
            hood_t = max(0.0, min(1.0, (y - 1.51) / 0.08))
            raw = {
                "Head": 0.25 + 0.75 * hood_t,
                "Neck": 0.55 * (1.0 - hood_t) + 0.05,
                "Chest": 0.20 * (1.0 - hood_t),
            }
        elif y >= 1.26 and abs(x) > 0.175:
            # Upper sleeves & shoulder pauldrons
            arm_caps = CAPSULES_ARM_L if x >= 0.0 else CAPSULES_ARM_R
            raw = _score_capsules(p, [CAPSULES_TORSO[2]] + arm_caps, sharpness=3.4)
        elif y >= 0.88 and abs(x) > 0.21:
            # Mid/lower sleeves hanging out in A-pose
            arm_caps = CAPSULES_ARM_L if x >= 0.0 else CAPSULES_ARM_R
            raw = _score_capsules(p, arm_caps, sharpness=3.6)
        elif y >= 0.90:
            # Core torso & waist sash
            raw = _score_capsules(p, CAPSULES_TORSO, sharpness=3.2)
            # Small shoulder/hip bleed near edges
            if abs(x) > 0.15 and y > 1.25:
                sh = "Shoulder.L" if x >= 0.0 else "Shoulder.R"
                raw[sh] = raw.get(sh, 0.0) + 0.25 * max(0.0, (abs(x) - 0.15) / 0.06)
        else:
            # Lower assassin coat tails (Y < 0.90): blend Hips + UpperLeg + LowerLeg with smooth center split
            # At front center-slit / back tail near |x| < 0.04, soften L/R split via Hips
            hips_w = max(0.15, min(0.75, (y - 0.55) / 0.35))
            if y < 0.55:
                hips_w = 0.12
            side_t = max(-1.0, min(1.0, x / 0.06))
            w_l_side = 0.5 * (1.0 + side_t)
            w_r_side = 0.5 * (1.0 - side_t)
            knee_t = max(0.0, min(1.0, (0.58 - y) / 0.25))
            leg_scale = 1.0 - hips_w
            raw = {
                "Hips": hips_w,
                "UpperLeg.L": leg_scale * w_l_side * (1.0 - 0.45 * knee_t),
                "LowerLeg.L": leg_scale * w_l_side * (0.45 * knee_t),
                "UpperLeg.R": leg_scale * w_r_side * (1.0 - 0.45 * knee_t),
                "LowerLeg.R": leg_scale * w_r_side * (0.45 * knee_t),
            }

    # Pick top 4 non-zero weights, normalize strictly to 1.0
    items = sorted(((b, w) for b, w in raw.items() if w > 1e-6), key=lambda kv: -kv[1])[:4]
    if not items:
        items = [("Hips", 1.0)]
    total = sum(w for _, w in items)
    joints = [0, 0, 0, 0]
    weights = [0.0, 0.0, 0.0, 0.0]
    for idx, (bname, w) in enumerate(items):
        joints[idx] = BONE_INDEX[bname]
        weights[idx] = w / total

    # Fix exact float sum to 1.0 on largest weight
    rem = 1.0 - sum(weights)
    weights[0] += rem
    return (joints[0], joints[1], joints[2], joints[3]), (weights[0], weights[1], weights[2], weights[3])


# ---------------------------------------------------------------------------
# Pose & Animation Authoring (30 FPS Ezio Master Assassin Combat Moveset)
# ---------------------------------------------------------------------------

def _pose_to_tracks(
    pose: dict[str, tuple[float, float, float]],
    hips_offset: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> tuple[tuple[float, float, float], dict[str, tuple[float, float, float, float]]]:
    hp = BONE_POS["Hips"]
    trans = (hp[0] + hips_offset[0], hp[1] + hips_offset[1], hp[2] + hips_offset[2])
    rots: dict[str, tuple[float, float, float, float]] = {}
    for bname, rot_eul in pose.items():
        rots[bname] = quat_from_world_rot(*rot_eul)
    return trans, rots


def _blend_poses(
    a: dict[str, tuple[float, float, float]],
    b: dict[str, tuple[float, float, float]],
    t: float,
) -> dict[str, tuple[float, float, float]]:
    out: dict[str, tuple[float, float, float]] = {}
    keys = set(a.keys()) | set(b.keys())
    for k in keys:
        va = a.get(k, (0.0, 0.0, 0.0))
        vb = b.get(k, (0.0, 0.0, 0.0))
        out[k] = (
            va[0] + (vb[0] - va[0]) * t,
            va[1] + (vb[1] - va[1]) * t,
            va[2] + (vb[2] - va[2]) * t,
        )
    return out


def _stitch_clip(
    name: str,
    keyframes: list[tuple[float, dict[str, tuple[float, float, float]], tuple[float, float, float], str]],
    loop: bool = False,
) -> dict[str, Any]:
    """
    keyframes: list of (time_sec, pose_euler_dict, hips_offset_vec3, easing_into_this_keyframe)
    Samples cleanly at 30 FPS with eased quaternion slerp per bone.
    """
    duration = keyframes[-1][0]
    frame_count = max(2, int(round(duration * FPS)) + 1)
    times = [round(min(duration, f / float(FPS)), 6) for f in range(frame_count)]
    times[-1] = round(duration, 6)

    animated_bones = sorted({b for _, pose, _, _ in keyframes for b in pose.keys()})

    # Convert each keyframe's euler dictionary into target quaternions
    kf_quats: list[dict[str, tuple[float, float, float, float]]] = []
    for _, pose, _, _ in keyframes:
        qmap: dict[str, tuple[float, float, float, float]] = {}
        for b in animated_bones:
            e = pose.get(b, (0.0, 0.0, 0.0))
            qmap[b] = quat_from_world_rot(*e)
        kf_quats.append(qmap)

    hp_base = BONE_POS["Hips"]
    hips_translations: list[tuple[float, float, float]] = []
    bone_tracks: dict[str, list[tuple[float, float, float, float]]] = {b: [] for b in animated_bones}

    seg_idx = 0
    for t_cur in times:
        while seg_idx < len(keyframes) - 2 and t_cur > keyframes[seg_idx + 1][0] + 1e-6:
            seg_idx += 1
        t0, _, off0, _ = keyframes[seg_idx]
        t1, _, off1, ease_name = keyframes[seg_idx + 1]
        span = max(1e-6, t1 - t0)
        raw_u = max(0.0, min(1.0, (t_cur - t0) / span))
        u = EASINGS.get(ease_name, ease_in_out_cubic)(raw_u)

        hips_translations.append((
            hp_base[0] + off0[0] + (off1[0] - off0[0]) * u,
            hp_base[1] + off0[1] + (off1[1] - off0[1]) * u,
            hp_base[2] + off0[2] + (off1[2] - off0[2]) * u,
        ))

        qmap0 = kf_quats[seg_idx]
        qmap1 = kf_quats[seg_idx + 1]
        for b in animated_bones:
            q = quat_slerp(qmap0[b], qmap1[b], u)
            # Enforce hemisphere continuity with previous frame so glTF doesn't flip
            if bone_tracks[b]:
                px, py, pz, pw = bone_tracks[b][-1]
                if q[0] * px + q[1] * py + q[2] * pz + q[3] * pw < 0.0:
                    q = (-q[0], -q[1], -q[2], -q[3])
            bone_tracks[b].append(q)

    # Ensure exact closure for seamless looping clips
    if loop:
        hips_translations[-1] = hips_translations[0]
        for b in animated_bones:
            q0 = bone_tracks[b][0]
            ql = bone_tracks[b][-1]
            if q0[0] * ql[0] + q0[1] * ql[1] + q0[2] * ql[2] + q0[3] * ql[3] < 0.0:
                q0 = (-q0[0], -q0[1], -q0[2], -q0[3])
            bone_tracks[b][-1] = q0

    return {
        "name": name,
        "times": times,
        "hips_translations": hips_translations,
        "bone_tracks": bone_tracks,
    }


def _assassin_guard_base(breath: float = 0.0, yaw: float = 0.0) -> dict[str, tuple[float, float, float]]:
    """
    Base hooded Master Assassin stance:
    - Weight slightly forward, subtle combat-ready crouch
    - Arms tucked naturally from A-pose toward torso (rz ~ -/+0.72), left hidden-blade forearm poised
    - Head tilted slightly down beneath peaked hood (+rx on head) so eyes stare fiercely upward
    """
    return {
        "Hips": (0.04, -0.22 + yaw, 0.00),
        "Spine": (0.06 + breath * 0.03, 0.08, 0.00),
        "Chest": (0.09 + breath * 0.05, 0.14, 0.00),
        "Neck": (0.06, -0.06, 0.00),
        "Head": (0.11 - breath * 0.03, -0.16 - yaw * 0.4, 0.02),
        # Left arm tucked cleanly beside torso (-0.72 Z), left hidden-blade arm poised forward
        "Shoulder.L": (0.02, 0.08, -0.08),
        "UpperArm.L": (-0.26 - breath * 0.04, -0.16, -0.70),
        "LowerArm.L": (-0.64 - breath * 0.05, -0.34, -0.18),
        "Hand.L": (0.12, -0.26, -0.32),
        # Right arm tucked cleanly beside right hip
        "Shoulder.R": (0.02, -0.06, 0.08),
        "UpperArm.R": (0.16 + breath * 0.03, 0.10, 0.72),
        "LowerArm.R": (-0.42 - breath * 0.04, 0.22, 0.16),
        "Hand.R": (0.10, 0.20, 0.28),
        # Grounded wide athletic footing (left foot forward, right braced slightly behind)
        "UpperLeg.L": (-0.24, 0.06, -0.04),
        "LowerLeg.L": (0.36, 0.00, 0.02),
        "Foot.L": (-0.12, 0.02, 0.02),
        "Toe.L": (0.00, 0.00, 0.00),
        "UpperLeg.R": (0.18, -0.10, 0.06),
        "LowerLeg.R": (0.18, 0.00, -0.02),
        "Foot.R": (-0.32, -0.04, -0.04),
        "Toe.R": (0.18, 0.00, 0.00),
    }


def build_ezio_animations() -> list[dict[str, Any]]:
    # 1. IDLE (2.4s loop) — Predatory hooded breathing + watchful head scan
    p_idle_a = _assassin_guard_base(breath=0.0, yaw=0.0)
    p_idle_b = _assassin_guard_base(breath=1.0, yaw=0.05)
    p_idle_c = _assassin_guard_base(breath=0.2, yaw=-0.06)
    idle_clip = _stitch_clip("idle", [
        (0.00, p_idle_a, (0.0, -0.04, 0.0), "sine"),
        (0.80, p_idle_b, (0.0, -0.032, 0.0), "sine"),
        (1.65, p_idle_c, (0.0, -0.045, 0.0), "sine"),
        (2.40, p_idle_a, (0.0, -0.04, 0.0), "sine"),
    ], loop=True)

    # 2. RUN (0.64s loop) — Agile low Assassin's Creed sprint
    # Sleek forward lean, tucked blades/arms aerodynamic, powerful knee drive
    run_left_contact = {
        "Hips": (0.18, 0.16, -0.03),
        "Spine": (0.16, -0.08, 0.02),
        "Chest": (0.20, -0.22, 0.03),
        "Neck": (-0.08, 0.06, 0.00),
        "Head": (-0.18, 0.08, 0.00),
        "Shoulder.L": (0.04, -0.14, -0.08),
        "UpperArm.L": (0.72, -0.10, -0.72),   # Left arm swept sleekly back
        "LowerArm.L": (-0.65, -0.18, -0.10),
        "Hand.L": (0.22, -0.15, -0.22),
        "Shoulder.R": (0.04, 0.16, 0.08),
        "UpperArm.R": (-0.74, 0.22, 0.70),    # Right arm driven forward
        "LowerArm.R": (-1.05, 0.30, 0.12),
        "Hand.R": (-0.08, 0.15, 0.26),
        "UpperLeg.L": (-0.76, 0.04, -0.03),   # Left leg driving forward
        "LowerLeg.L": (0.60, 0.00, 0.00),
        "Foot.L": (0.14, 0.00, 0.02),
        "Toe.L": (-0.10, 0.00, 0.00),
        "UpperLeg.R": (0.58, -0.04, 0.04),    # Right leg pushing back
        "LowerLeg.R": (0.72, 0.00, 0.00),
        "Foot.R": (-0.42, 0.00, -0.02),
        "Toe.R": (0.28, 0.00, 0.00),
    }
    run_left_pass = {
        "Hips": (0.19, 0.04, 0.00),
        "Spine": (0.15, -0.02, 0.00),
        "Chest": (0.18, -0.04, 0.00),
        "Neck": (-0.07, 0.02, 0.00),
        "Head": (-0.16, 0.02, 0.00),
        "Shoulder.L": (0.02, 0.00, -0.06),
        "UpperArm.L": (0.18, -0.06, -0.72),
        "LowerArm.L": (-0.82, -0.20, -0.12),
        "Hand.L": (0.14, -0.12, -0.20),
        "Shoulder.R": (0.02, 0.00, 0.06),
        "UpperArm.R": (-0.20, 0.06, 0.72),
        "LowerArm.R": (-0.86, 0.20, 0.12),
        "Hand.R": (0.14, 0.12, 0.20),
        "UpperLeg.L": (-0.24, 0.00, -0.02),
        "LowerLeg.L": (0.36, 0.00, 0.00),
        "Foot.L": (-0.12, 0.00, 0.02),
        "Toe.L": (0.06, 0.00, 0.00),
        "UpperLeg.R": (-0.36, 0.00, 0.03),
        "LowerLeg.R": (1.18, 0.00, 0.00),
        "Foot.R": (-0.28, 0.00, -0.02),
        "Toe.R": (0.10, 0.00, 0.00),
    }
    run_right_contact = {
        "Hips": (0.18, -0.16, 0.03),
        "Spine": (0.16, 0.08, -0.02),
        "Chest": (0.20, 0.22, -0.03),
        "Neck": (-0.08, -0.06, 0.00),
        "Head": (-0.18, -0.08, 0.00),
        "Shoulder.L": (0.04, -0.16, -0.08),
        "UpperArm.L": (-0.74, -0.22, -0.70),   # Left arm driven forward
        "LowerArm.L": (-1.05, -0.30, -0.12),
        "Hand.L": (-0.08, -0.15, -0.26),
        "Shoulder.R": (0.04, 0.14, 0.08),
        "UpperArm.R": (0.72, 0.10, 0.72),     # Right arm swung sleekly back
        "LowerArm.R": (-0.65, 0.18, 0.10),
        "Hand.R": (0.22, 0.15, 0.22),
        "UpperLeg.L": (0.58, 0.04, -0.04),    # Left leg pushing back
        "LowerLeg.L": (0.72, 0.00, 0.00),
        "Foot.L": (-0.42, 0.00, 0.02),
        "Toe.L": (0.28, 0.00, 0.00),
        "UpperLeg.R": (-0.76, -0.04, 0.03),   # Right leg driving forward
        "LowerLeg.R": (0.60, 0.00, 0.00),
        "Foot.R": (0.14, 0.00, -0.02),
        "Toe.R": (-0.10, 0.00, 0.00),
    }
    run_right_pass = {
        "Hips": (0.19, -0.04, 0.00),
        "Spine": (0.15, 0.02, 0.00),
        "Chest": (0.18, 0.04, 0.00),
        "Neck": (-0.07, -0.02, 0.00),
        "Head": (-0.16, -0.02, 0.00),
        "Shoulder.L": (0.02, 0.00, -0.06),
        "UpperArm.L": (-0.20, -0.06, -0.72),
        "LowerArm.L": (-0.86, -0.20, -0.12),
        "Hand.L": (0.14, -0.12, -0.20),
        "Shoulder.R": (0.02, 0.00, 0.06),
        "UpperArm.R": (0.18, 0.06, 0.72),
        "LowerArm.R": (-0.82, 0.20, 0.12),
        "Hand.R": (0.14, 0.12, 0.20),
        "UpperLeg.L": (-0.36, 0.00, -0.03),
        "LowerLeg.L": (1.18, 0.00, 0.00),
        "Foot.L": (-0.28, 0.00, 0.02),
        "Toe.L": (0.10, 0.00, 0.00),
        "UpperLeg.R": (-0.24, 0.00, 0.02),
        "LowerLeg.R": (0.36, 0.00, 0.00),
        "Foot.R": (-0.12, 0.00, -0.02),
        "Toe.R": (0.06, 0.00, 0.00),
    }
    run_clip = _stitch_clip("run", [
        (0.00, run_left_contact, (0.0, -0.07, 0.02), "sine"),
        (0.16, run_left_pass, (0.0, -0.02, 0.04), "sine"),
        (0.32, run_right_contact, (0.0, -0.07, 0.02), "sine"),
        (0.48, run_right_pass, (0.0, -0.02, 0.04), "sine"),
        (0.64, run_left_contact, (0.0, -0.07, 0.02), "sine"),
    ], loop=True)

    # 3. ATTACK_JAB (0.34s) — Lightning Left Hidden-Blade Lunge Thrust
    guard = _assassin_guard_base()
    jab_coil = {
        **guard,
        "Hips": (0.08, -0.35, 0.00),
        "Spine": (0.10, -0.18, 0.00),
        "Chest": (0.12, -0.24, 0.00),
        "Head": (-0.02, 0.40, 0.00),
        "Shoulder.L": (0.00, 0.16, -0.08),
        "UpperArm.L": (0.30, -0.20, -0.70),
        "LowerArm.L": (-1.22, -0.22, -0.14),
        "Hand.L": (0.15, -0.20, -0.45),
        "Shoulder.R": (0.00, -0.12, 0.08),
        "UpperArm.R": (0.38, 0.18, 0.68),
        "LowerArm.R": (-0.78, 0.16, 0.14),
        "Hand.R": (0.10, 0.18, 0.30),
        "UpperLeg.L": (-0.36, 0.06, -0.04),
        "LowerLeg.L": (0.58, 0.00, 0.02),
        "UpperLeg.R": (0.34, -0.14, 0.08),
        "LowerLeg.R": (0.26, 0.00, -0.02),
    }
    jab_thrust = {
        **guard,
        "Hips": (0.14, 0.36, -0.04),
        "Spine": (0.16, 0.22, -0.02),
        "Chest": (0.18, 0.34, -0.04),
        "Neck": (-0.08, -0.18, 0.00),
        "Head": (-0.12, -0.45, 0.02),
        "Shoulder.L": (0.06, -0.28, -0.08),
        "UpperArm.L": (-1.42, -0.08, -0.74),  # Straight forward hidden-blade lunge
        "LowerArm.L": (-0.12, -0.04, -0.04),
        "Hand.L": (0.05, -0.22, -0.72),        # Knife-hand / extended hidden-blade wrist!
        "Shoulder.R": (0.02, 0.22, 0.08),
        "UpperArm.R": (0.62, 0.26, 0.58),     # Counter-balance sweep back
        "LowerArm.R": (-0.54, 0.16, 0.12),
        "Hand.R": (0.15, 0.15, 0.25),
        "UpperLeg.L": (-0.64, 0.02, -0.05),
        "LowerLeg.L": (0.72, 0.00, 0.02),
        "Foot.L": (-0.08, 0.00, 0.02),
        "UpperLeg.R": (0.48, -0.10, 0.08),
        "LowerLeg.R": (0.16, 0.00, -0.02),
        "Foot.R": (-0.44, -0.04, -0.04),
    }
    jab_clip = _stitch_clip("attack_jab", [
        (0.00, guard, (0.0, -0.04, 0.00), "cubic"),
        (0.07, jab_coil, (0.0, -0.08, -0.05), "in_back"),
        (0.16, jab_thrust, (0.0, -0.07, 0.16), "out_expo"),
        (0.34, guard, (0.0, -0.04, 0.00), "out_cubic"),
    ], loop=False)

    # 4. ATTACK_CROSS (0.38s) — Whipping Reverse Right Cross-Slash
    cross_coil = {
        **guard,
        "Hips": (0.10, 0.42, 0.02),
        "Spine": (0.10, 0.22, 0.02),
        "Chest": (0.12, 0.30, 0.04),
        "Head": (-0.04, -0.45, 0.00),
        "Shoulder.R": (0.04, -0.22, 0.08),
        "UpperArm.R": (0.32, 0.35, 0.34),
        "LowerArm.R": (-0.95, 0.35, 0.10),
        "UpperArm.L": (-0.42, -0.30, -0.50),
        "LowerArm.L": (-0.85, -0.25, -0.10),
        "UpperLeg.L": (-0.34, 0.04, -0.05),
        "LowerLeg.L": (0.48, 0.00, 0.02),
        "UpperLeg.R": (0.28, -0.08, 0.08),
        "LowerLeg.R": (0.36, 0.00, -0.02),
    }
    cross_strike = {
        **guard,
        "Hips": (0.14, -0.52, -0.04),
        "Spine": (0.14, -0.30, -0.04),
        "Chest": (0.16, -0.42, -0.04),
        "Neck": (-0.06, 0.24, 0.00),
        "Head": (-0.10, 0.56, 0.00),
        "Shoulder.R": (0.06, 0.28, 0.10),
        "UpperArm.R": (-1.28, 0.45, 0.42),   # Whipping diagonal slash across target
        "LowerArm.R": (-0.18, 0.18, 0.08),
        "Hand.R": (-0.14, 0.15, 0.00),
        "Shoulder.L": (0.02, -0.20, -0.08),
        "UpperArm.L": (0.62, -0.24, -0.42),
        "LowerArm.L": (-0.50, -0.10, -0.10),
        "UpperLeg.L": (-0.58, 0.02, -0.06),
        "LowerLeg.L": (0.66, 0.00, 0.02),
        "UpperLeg.R": (0.44, -0.12, 0.10),
        "LowerLeg.R": (0.18, 0.00, -0.02),
    }
    cross_clip = _stitch_clip("attack_cross", [
        (0.00, guard, (0.0, -0.04, 0.00), "cubic"),
        (0.08, cross_coil, (0.0, -0.08, -0.04), "in_back"),
        (0.20, cross_strike, (0.0, -0.06, 0.18), "out_expo"),
        (0.38, guard, (0.0, -0.04, 0.00), "out_cubic"),
    ], loop=False)

    # 5. ATTACK_KICK (0.48s) — Acrobatic Assassin Spinning Crescent Finisher
    kick_chamber = {
        **guard,
        "Hips": (0.06, 0.48, -0.08),
        "Spine": (-0.04, -0.12, -0.06),
        "Chest": (0.02, -0.18, -0.06),
        "Head": (0.02, -0.18, 0.02),
        "UpperArm.L": (-0.48, -0.28, -0.35),
        "LowerArm.L": (-0.98, -0.30, -0.12),
        "UpperArm.R": (0.28, 0.25, 0.40),
        "LowerArm.R": (-0.85, 0.22, 0.12),
        "UpperLeg.L": (-0.20, 0.05, -0.04),
        "LowerLeg.L": (0.36, 0.00, 0.02),
        "Foot.L": (-0.16, 0.00, 0.02),
        "UpperLeg.R": (-1.15, -0.18, 0.22),
        "LowerLeg.R": (1.35, 0.00, 0.00),
        "Foot.R": (0.20, 0.00, 0.00),
    }
    kick_extend = {
        **guard,
        "Hips": (-0.18, -0.62, 0.16),
        "Spine": (-0.12, 0.18, 0.08),
        "Chest": (-0.10, 0.28, 0.10),
        "Head": (0.14, 0.18, -0.04),
        "UpperArm.L": (0.42, -0.20, -0.30),
        "LowerArm.L": (-0.60, -0.15, -0.10),
        "UpperArm.R": (-0.52, 0.30, 0.36),
        "LowerArm.R": (-0.75, 0.25, 0.10),
        "UpperLeg.L": (0.10, 0.00, -0.04),
        "LowerLeg.L": (0.16, 0.00, 0.02),
        "Foot.L": (-0.18, 0.00, 0.02),
        "UpperLeg.R": (-1.52, 0.28, 0.32),   # High sweeping assassin roundhouse/crescent!
        "LowerLeg.R": (0.08, 0.00, 0.00),
        "Foot.R": (0.38, 0.00, 0.00),
    }
    kick_clip = _stitch_clip("attack_kick", [
        (0.00, guard, (0.0, -0.04, 0.00), "cubic"),
        (0.11, kick_chamber, (0.0, -0.02, 0.04), "in_back"),
        (0.24, kick_extend, (0.0, 0.08, 0.16), "out_expo"),
        (0.48, guard, (0.0, -0.04, 0.00), "out_cubic"),
    ], loop=False)

    # 6. DASH (0.28s) — Low Aerodynamic Eagle Shadow-Step Dart
    dash_dive = {
        "Hips": (0.24, -0.08, 0.00),
        "Spine": (0.22, 0.04, 0.00),
        "Chest": (0.24, 0.06, 0.00),
        "Neck": (-0.14, 0.00, 0.00),
        "Head": (-0.22, 0.00, 0.00),
        "Shoulder.L": (0.04, -0.16, -0.08),
        "UpperArm.L": (0.88, -0.12, -0.45),   # Both arms swept trailing back!
        "LowerArm.L": (-0.22, -0.08, -0.06),
        "Hand.L": (0.20, 0.00, 0.00),
        "Shoulder.R": (0.04, 0.16, 0.08),
        "UpperArm.R": (0.88, 0.12, 0.45),
        "LowerArm.R": (-0.22, 0.08, 0.06),
        "Hand.R": (0.20, 0.00, 0.00),
        "UpperLeg.L": (-0.62, 0.00, -0.04),
        "LowerLeg.L": (0.86, 0.00, 0.02),
        "Foot.L": (-0.24, 0.00, 0.02),
        "Toe.L": (0.05, 0.00, 0.00),
        "UpperLeg.R": (0.58, 0.00, 0.04),
        "LowerLeg.R": (0.48, 0.00, -0.02),
        "Foot.R": (-0.36, 0.00, -0.02),
        "Toe.R": (0.24, 0.00, 0.00),
    }
    dash_clip = _stitch_clip("dash", [
        (0.00, guard, (0.0, -0.04, 0.00), "cubic"),
        (0.07, dash_dive, (0.0, -0.14, 0.18), "out_expo"),
        (0.19, dash_dive, (0.0, -0.12, 0.14), "sine"),
        (0.28, guard, (0.0, -0.04, 0.00), "out_cubic"),
    ], loop=False)

    # 7. PARRY_GUARD (0.32s) — Crossed-Gauntlet Hidden-Blade Deflection Stance
    parry_brace = {
        **guard,
        "Hips": (0.08, -0.34, 0.02),
        "Spine": (0.06, 0.12, 0.02),
        "Chest": (0.06, 0.18, 0.02),
        "Neck": (0.04, -0.12, 0.00),
        "Head": (0.08, -0.18, 0.04),
        "Shoulder.L": (0.06, -0.20, -0.06),
        "UpperArm.L": (-0.72, -0.58, -0.36),  # Left bracer raised diagonally across chest
        "LowerArm.L": (-1.35, -0.45, -0.10),
        "Hand.L": (-0.15, -0.20, 0.00),
        "Shoulder.R": (0.04, 0.16, 0.06),
        "UpperArm.R": (-0.44, 0.42, 0.42),    # Right gauntlet crossed behind/low for riposte
        "LowerArm.R": (-1.22, 0.38, 0.12),
        "Hand.R": (-0.10, 0.20, 0.00),
        "UpperLeg.L": (-0.42, 0.08, -0.06),
        "LowerLeg.L": (0.64, 0.00, 0.02),
        "Foot.L": (-0.22, 0.00, 0.04),
        "UpperLeg.R": (0.28, -0.12, 0.08),
        "LowerLeg.R": (0.34, 0.00, -0.02),
        "Foot.R": (-0.38, -0.04, -0.04),
    }
    parry_clip = _stitch_clip("parry_guard", [
        (0.00, guard, (0.0, -0.04, 0.00), "cubic"),
        (0.07, parry_brace, (0.0, -0.10, -0.06), "out_expo"),
        (0.22, parry_brace, (0.0, -0.09, -0.04), "sine"),
        (0.32, guard, (0.0, -0.04, 0.00), "out_cubic"),
    ], loop=False)

    return [idle_clip, run_clip, jab_clip, cross_clip, kick_clip, dash_clip, parry_clip]


# ---------------------------------------------------------------------------
# GLB Packager (Reads models/ezio.glb -> Writes src/entities/player/models/ezio.glb)
# ---------------------------------------------------------------------------

def _read_glb(path: Path) -> tuple[dict[str, Any], bytes]:
    with open(path, "rb") as f:
        magic, ver, _length = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF" and ver == 2
        clen, ctype = struct.unpack("<II", f.read(8))
        assert ctype == 0x4E4F534A
        j = json.loads(f.read(clen).decode("utf-8"))
        blen, btype = struct.unpack("<II", f.read(8))
        assert btype == 0x004E4942
        bin_data = f.read(blen)
    return j, bin_data


def _read_accessor_bytes(j: dict[str, Any], bin_data: bytes, acc_idx: int) -> bytes:
    acc = j["accessors"][acc_idx]
    bv = j["bufferViews"][acc["bufferView"]]
    type_elems = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
    comp_bytes = {5121: 1, 5123: 2, 5125: 4, 5126: 4}[acc["componentType"]]
    elem_size = type_elems * comp_bytes
    bv_off = bv.get("byteOffset", 0)
    acc_off = acc.get("byteOffset", 0)
    stride = bv.get("byteStride", elem_size)
    count = acc["count"]
    if stride == elem_size:
        start = bv_off + acc_off
        return bin_data[start : start + count * elem_size]
    out = bytearray(count * elem_size)
    for i in range(count):
        s = bv_off + acc_off + i * stride
        out[i * elem_size : (i + 1) * elem_size] = bin_data[s : s + elem_size]
    return bytes(out)


class BinBuilder:
    def __init__(self) -> None:
        self.buf = bytearray()
        self.buffer_views: list[dict[str, Any]] = []
        self.accessors: list[dict[str, Any]] = []

    def add_view(self, data: bytes, target: int | None = None) -> int:
        while len(self.buf) % 4 != 0:
            self.buf.append(0)
        offset = len(self.buf)
        self.buf.extend(data)
        bv: dict[str, Any] = {
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(data),
        }
        if target is not None:
            bv["target"] = target
        idx = len(self.buffer_views)
        self.buffer_views.append(bv)
        return idx

    def add_accessor(
        self,
        data: bytes,
        comp_type: int,
        acc_type: str,
        count: int,
        target: int | None = None,
        min_v: list[float] | None = None,
        max_v: list[float] | None = None,
    ) -> int:
        bv_idx = self.add_view(data, target=target)
        acc: dict[str, Any] = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": count,
            "type": acc_type,
        }
        if min_v is not None:
            acc["min"] = min_v
        if max_v is not None:
            acc["max"] = max_v
        idx = len(self.accessors)
        self.accessors.append(acc)
        return idx


def main() -> None:
    if not SRC_GLB.exists():
        raise FileNotFoundError(f"Source Ezio model not found: {SRC_GLB}")

    src_j, src_bin = _read_glb(SRC_GLB)

    # 1. Measure world Y-up bounds across character meshes 1..13 (dropping mesh 0 Object_0)
    raw_positions: dict[int, list[tuple[float, float, float]]] = {}
    all_pts: list[tuple[float, float, float]] = []
    for mi in range(1, len(src_j["meshes"])):
        prim = src_j["meshes"][mi]["primitives"][0]
        pos_raw = _read_accessor_bytes(src_j, src_bin, prim["attributes"]["POSITION"])
        pts: list[tuple[float, float, float]] = []
        for (x, y, z) in struct.iter_unpack("<fff", pos_raw):
            # Node 0 rotation Z-up -> Y-up: (x, z, -y)
            p = (x, z, -y)
            pts.append(p)
            all_pts.append(p)
        raw_positions[mi] = pts

    min_y = min(p[1] for p in all_pts)
    max_y = max(p[1] for p in all_pts)
    scale = 1.80 / (max_y - min_y)
    cx = 0.5 * (min(p[0] for p in all_pts) + max(p[0] for p in all_pts))
    cz = 0.5 * (min(p[2] for p in all_pts) + max(p[2] for p in all_pts))

    bb = BinBuilder()

    # 2. Copy embedded PNG images bit-for-bit
    out_images: list[dict[str, Any]] = []
    for img in src_j.get("images", []):
        sbv = src_j["bufferViews"][img["bufferView"]]
        s_off = sbv.get("byteOffset", 0)
        s_len = sbv["byteLength"]
        img_bytes = src_bin[s_off : s_off + s_len]
        new_bv = bb.add_view(img_bytes)
        out_images.append({
            "bufferView": new_bv,
            "mimeType": img.get("mimeType", "image/png"),
        })

    # Keep materials 0..10 (drop unused material 11 wire_134059008)
    out_materials = copy.deepcopy(src_j["materials"][:11])
    for m in out_materials:
        m["doubleSided"] = True

    # 3. Rebuild character meshes 1..13 with normalized transforms + skin attributes
    out_meshes: list[dict[str, Any]] = []
    norm_min = [1e9, 1e9, 1e9]
    norm_max = [-1e9, -1e9, -1e9]
    total_verts = 0

    for mi in range(1, len(src_j["meshes"])):
        src_mesh = src_j["meshes"][mi]
        prim = src_mesh["primitives"][0]
        attrs = prim["attributes"]

        # Normalized POSITION + skin weights
        norm_pts: list[tuple[float, float, float]] = []
        pos_buf = bytearray()
        joints_buf = bytearray()
        weights_buf = bytearray()

        pmin = [1e9, 1e9, 1e9]
        pmax = [-1e9, -1e9, -1e9]
        for x, y, z in raw_positions[mi]:
            nx = (x - cx) * scale
            ny = (y - min_y) * scale
            nz = (z - cz) * scale
            norm_pts.append((nx, ny, nz))
            pos_buf.extend(struct.pack("<fff", nx, ny, nz))
            pmin = [min(pmin[0], nx), min(pmin[1], ny), min(pmin[2], nz)]
            pmax = [max(pmax[0], nx), max(pmax[1], ny), max(pmax[2], nz)]
            norm_min = [min(norm_min[0], nx), min(norm_min[1], ny), min(norm_min[2], nz)]
            norm_max = [max(norm_max[0], nx), max(norm_max[1], ny), max(norm_max[2], nz)]

            j4, w4 = compute_vertex_skinning(mi, (nx, ny, nz))
            joints_buf.extend(struct.pack("<HHHH", *j4))
            weights_buf.extend(struct.pack("<ffff", *w4))

        vcount = len(norm_pts)
        total_verts += vcount

        # NORMAL rotated Z-up -> Y-up
        nrm_raw = _read_accessor_bytes(src_j, src_bin, attrs["NORMAL"])
        nrm_buf = bytearray()
        for nx, ny, nz in struct.iter_unpack("<fff", nrm_raw):
            rx, ry, rz = vec_norm((nx, nz, -ny))
            nrm_buf.extend(struct.pack("<fff", rx, ry, rz))

        out_attrs: dict[str, int] = {
            "POSITION": bb.add_accessor(bytes(pos_buf), 5126, "VEC3", vcount, target=34962, min_v=pmin, max_v=pmax),
            "NORMAL": bb.add_accessor(bytes(nrm_buf), 5126, "VEC3", vcount, target=34962),
        }

        if "TEXCOORD_0" in attrs:
            uv_raw = _read_accessor_bytes(src_j, src_bin, attrs["TEXCOORD_0"])
            out_attrs["TEXCOORD_0"] = bb.add_accessor(uv_raw, 5126, "VEC2", vcount, target=34962)

        if "TANGENT" in attrs:
            tan_raw = _read_accessor_bytes(src_j, src_bin, attrs["TANGENT"])
            tan_buf = bytearray()
            for tx, ty, tz, tw in struct.iter_unpack("<ffff", tan_raw):
                rx, ry, rz = vec_norm((tx, tz, -ty))
                tan_buf.extend(struct.pack("<ffff", rx, ry, rz, tw))
            out_attrs["TANGENT"] = bb.add_accessor(bytes(tan_buf), 5126, "VEC4", vcount, target=34962)

        out_attrs["JOINTS_0"] = bb.add_accessor(bytes(joints_buf), 5123, "VEC4", vcount, target=34962)
        out_attrs["WEIGHTS_0"] = bb.add_accessor(bytes(weights_buf), 5126, "VEC4", vcount, target=34962)

        idx_acc = src_j["accessors"][prim["indices"]]
        idx_raw = _read_accessor_bytes(src_j, src_bin, prim["indices"])
        idx_out = bb.add_accessor(idx_raw, idx_acc["componentType"], "SCALAR", idx_acc["count"], target=34963)

        out_meshes.append({
            "name": src_mesh.get("name", f"EzioPart_{mi}"),
            "primitives": [{
                "attributes": out_attrs,
                "indices": idx_out,
                "material": prim.get("material", 0),
                "mode": prim.get("mode", 4),
            }],
        })

    # 4. Build 21-Bone Skeleton Node Hierarchy + Inverse Bind Matrices
    out_nodes: list[dict[str, Any]] = []
    joint_node_indices = list(range(len(BONE_SPECS)))
    ibm_buf = bytearray()

    for bname, parent, pos in BONE_SPECS:
        if parent is None:
            local_pos = pos
        else:
            ppos = BONE_POS[parent]
            local_pos = vec_sub(pos, ppos)
        node_dict: dict[str, Any] = {
            "name": bname,
            "translation": [round(local_pos[0], 6), round(local_pos[1], 6), round(local_pos[2], 6)],
            "rotation": [0.0, 0.0, 0.0, 1.0],
        }
        if BONE_CHILDREN[bname]:
            node_dict["children"] = [BONE_INDEX[c] for c in BONE_CHILDREN[bname]]
        out_nodes.append(node_dict)

        # Column-major translation matrix (-pos[0], -pos[1], -pos[2])
        ibm_buf.extend(struct.pack(
            "<16f",
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 1.0, 0.0,
            -pos[0], -pos[1], -pos[2], 1.0,
        ))

    ibm_acc = bb.add_accessor(bytes(ibm_buf), 5126, "MAT4", len(BONE_SPECS))

    # Mesh nodes bound to Skin 0
    mesh_node_indices: list[int] = []
    for idx, mesh in enumerate(out_meshes):
        n_idx = len(out_nodes)
        out_nodes.append({
            "name": mesh["name"],
            "mesh": idx,
            "skin": 0,
        })
        mesh_node_indices.append(n_idx)

    out_skins = [{
        "name": "EzioSkeleton",
        "inverseBindMatrices": ibm_acc,
        "joints": joint_node_indices,
        "skeleton": 0,
    }]

    # 5. Encode 7 Master Assassin 30-FPS Animations
    clips = build_ezio_animations()
    out_animations: list[dict[str, Any]] = []
    for clip in clips:
        times = clip["times"]
        t_bytes = struct.pack(f"<{len(times)}f", *times)
        t_acc = bb.add_accessor(t_bytes, 5126, "SCALAR", len(times), min_v=[times[0]], max_v=[times[-1]])

        samplers: list[dict[str, Any]] = []
        channels: list[dict[str, Any]] = []

        # Hips translation track
        ht_buf = bytearray()
        for vx, vy, vz in clip["hips_translations"]:
            ht_buf.extend(struct.pack("<fff", vx, vy, vz))
        ht_acc = bb.add_accessor(bytes(ht_buf), 5126, "VEC3", len(times))
        samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": ht_acc})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": BONE_INDEX["Hips"], "path": "translation"}})

        # Joint rotation tracks
        for bname, quats in clip["bone_tracks"].items():
            q_buf = bytearray()
            for qx, qy, qz, qw in quats:
                q_buf.extend(struct.pack("<ffff", qx, qy, qz, qw))
            q_acc = bb.add_accessor(bytes(q_buf), 5126, "VEC4", len(times))
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": q_acc})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": BONE_INDEX[bname], "path": "rotation"}})

        out_animations.append({
            "name": clip["name"],
            "samplers": samplers,
            "channels": channels,
        })

    out_gltf = {
        "asset": {
            "version": "2.0",
            "generator": "uprising-game/build_ezio_player.py",
        },
        "scene": 0,
        "scenes": [{
            "name": "EzioScene",
            "nodes": [0, *mesh_node_indices],
        }],
        "nodes": out_nodes,
        "skins": out_skins,
        "meshes": out_meshes,
        "materials": out_materials,
        "textures": copy.deepcopy(src_j.get("textures", [])),
        "images": out_images,
        "samplers": copy.deepcopy(src_j.get("samplers", [])),
        "animations": out_animations,
        "accessors": bb.accessors,
        "bufferViews": bb.buffer_views,
        "buffers": [{"byteLength": len(bb.buf)}],
    }

    json_bytes = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(bb.buf) % 4 != 0:
        bb.buf.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bb.buf)
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_GLB, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bb.buf), 0x004E4942))
        f.write(bb.buf)

    print(
        f"BUILT {OUT_GLB.relative_to(ROOT_DIR)} | size={total_len/1e6:.2f}MB | "
        f"meshes={len(out_meshes)} | verts={total_verts} | bones={len(BONE_SPECS)} | "
        f"bounds Y=[{norm_min[1]:.3f}, {norm_max[1]:.3f}] X=[{norm_min[0]:+.3f}, {norm_max[0]:+.3f}] Z=[{norm_min[2]:+.3f}, {norm_max[2]:+.3f}] | "
        f"clips={[c['name'] for c in out_animations]}"
    )


if __name__ == "__main__":
    main()
