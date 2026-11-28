# Godot 4.7 PC & Mobile Character Asset Contract

Derived directly from `project.godot`, `src/entities/player/Player.tscn`, `src/entities/player/Player.gd`, `src/entities/player/models/belle.glb.import`, `src/core/IsoCamera3D.gd`, and `src/core/MobaCamera3D.gd`.

---

## 1. Engine & Target Platform Constraints

- **Engine:** Godot `4.7` (`Forward Plus` renderer in `project.godot`)
- **Targets:** **PC and Mobile** (NOT web browser)
- **Format:** Binary **`.glb`** (glTF 2.0)
- **Compression Rule:** Export **uncompressed standard `.glb` with embedded PNG textures**. Do **not** run Draco or KTX2/BasisU CLI compression—Godot generates mesh LODs (`meshes/generate_lods=true`) and platform-native VRAM textures (`BPTC`/`S3TC` on PC, `ETC2`/`ASTC` on Mobile) on import.

---

## 2. Scale, Origin, & Orientation

- **Units:** `1 Three.js unit = 1 meter = 1 Godot unit`.
- **Standard Humanoid Height:** **`1.80m`** (matches `CapsuleShape3D` `height = 1.8`, `radius = 0.4` in `Player.tscn`).
- **Origin `(0, 0, 0)`:** Strictly on the floor centered between the feet (`boundingBox.min.y === 0.0`).
- **Forward Direction:** Author character facing **`+Z`** in Three.js/glTF.
  - *Note:* In `Player.tscn`, the legacy `belle.glb` node had `Transform3D(-1, 0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0)` (a 180° Y-flip) because `Player.gd` moves forward along `-Z`. When replacing `belle.glb` with new `+Z`-forward glTF models, remember Godot's glTF importer maps `+Z` glTF forward cleanly if consistent across the project—verify forward facing in-scene so `ModelHolder` does not run backwards.

---

## 3. Gameplay Camera Framing (Design for Readability)

Both `IsoCamera3D.gd` (`HADES_ISOMETRIC` / `MLBB_MOBA`) and `MobaCamera3D.gd` view characters from an elevated oblique angle:
- **Camera Offset:** `(0.0, 13.2, 8.5)` (`~ -54°` pitch), `target_fov = 38.0°`
- **Focus Offset:** `(0.0, 0.9, -1.2)`
- **Visual Consequence:** Characters occupy ~10–15% of screen height. Prioritize:
  1. **Broad, distinct silhouettes** (coat flares, shoulder pauldrons, cowls, helmets, backpacks).
  2. **Strong value contrast** between head/shoulders (bright/accented) and lower legs/boots (darker/grounded).
  3. **Emissive Helion-Chrism accents** on chest cores, visors, or weapon rigs so units pop against dark terrain.

---

## 4. Standardized Humanoid Skeleton

Use clean English bone names compatible with Godot `Skeleton3D` and `SkeletonProfileHumanoid` (replacing legacy MMD Japanese bone names in `Player.gd`):

```text
Hips (root, y ≈ 0.92m)
├── Spine (y +0.14)
│   └── Chest (y +0.20)
│       ├── Neck (y +0.18)
│       │   └── Head (y +0.10)
│       ├── Shoulder.L -> UpperArm.L -> LowerArm.L -> Hand.L
│       └── Shoulder.R -> UpperArm.R -> LowerArm.R -> Hand.R
├── UpperLeg.L -> LowerLeg.L -> Foot.L -> Toe.L
└── UpperLeg.R -> LowerLeg.R -> Foot.R -> Toe.R
```

Optional secondary bones (coats/capes/holsters): `CoatBack.L`, `CoatBack.R`, `CoatTail`, `WeaponAnchor.R` — keep total bones **`<= 50`**.

**Skinning Rules:**
- Every `SkinnedMesh` vertex must have **`4` bone influences (`skinIndex` / `skinWeight`)**.
- Weights per vertex must sum to **`1.0`**.
- Avoid floating/unweighted vertices (`weight sum === 0`).

---

## 5. Budgets (PC + Mobile Safe)

| Tier | Triangles | Materials / Draw Calls | Texture Max | Bones |
| :--- | :--- | :--- | :--- | :--- |
| **Hero / Boss** | `8,000 – 15,000` | `1 – 2` | `1024 x 1024` | `<= 50` |
| **Enemy / Trooper** | `3,000 – 7,000` | `1` | `512 x 512` | `<= 40` |
| **Drone / Dummy / Crowd** | `1,000 – 3,000` | `1` | `256 – 512` | `<= 20` |

**Material Mapping:**
Use Three.js `MeshStandardMaterial` (`color`, `map`, `roughness`, `metalness`, `roughnessMap`, `metalnessMap`, `normalMap`, `emissive`, `emissiveMap`, `emissiveIntensity`). This maps 1:1 to Godot `StandardMaterial3D`. Avoid custom Three.js shaders/NodeMaterials that do not serialize to glTF 2.0 PBR.

---

## 6. Animation Clip Contract

- **Sample Rate:** `30 FPS` by default. The animation JSON `fps` field may select a higher rate when the motion requires it, and the GLB's Godot import `animation/fps` must match.
- **Root Motion:** Lock `Hips` `X` and `Z` position (`0.0`) in looping locomotion clips (`idle`, `run`); Godot physics (`CharacterBody3D`) drives world translation.
- **Required Clip Names:**
  - `idle` (looping, `1.5s – 2.0s`)
  - `run` (looping, `0.6s – 0.8s`, snappy forward lean for `move_speed = 9.0`)
  - `attack_1`, `attack_2`, `attack_3` (one-shot, `0.30s – 0.45s`, crisp windup + strike pose for CQC jab/cross/kick)
  - `dash` (one-shot, `0.22s`, low forward aerodynamic tuck matching `dash_duration = 0.22`)
  - `parry` (one-shot, `0.25s`, defensive forearm/blade guard matching `parry_duration = 0.25`)
  - `hit` (one-shot, `0.25s`)
  - `defeat` (one-shot, `0.65s`, collapse posture)

---

## 7. Expected Godot `.import` Settings

When a `.glb` lands in `src/entities/<role>/models/`, keep these import parameters (matching `belle.glb.import`):
- `meshes/ensure_tangents=true`
- `meshes/generate_lods=true`
- `meshes/create_shadow_meshes=true`
- `skins/use_named_skins=true`
- `animation/import=true`
- `animation/fps=<animation JSON fps>` (default `30`)
- `animation/remove_immutable_tracks=true`
- `gltf/embedded_image_handling=1`
