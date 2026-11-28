# Base Humanoid Resources (MakeHuman / MPFB2 — CC0)

Place reusable, realistically proportioned neutral humanoid `.glb` bases here:
- `base_male.glb` (1.80m lean athletic male proportions)
- `base_female.glb` (1.72m–1.76m lean female proportions, scaled to 1.80m or unit-matched per character)

---

## How to Generate Clean CC0 Base Meshes in Blender 5.2 + MPFB2

1. **Install MPFB2 in Blender 5.2 (One-Time Setup):**
   - Open Blender 5.2 -> `Edit > Preferences > Get Extensions`.
   - Search for **`MPFB`** and click **Install**.
   - Install the official MakeHuman **System Assets** pack (core CC0 base mesh + skin/rig assets; avoid third-party CC-BY clothes/hair packs).

2. **Create a Lean Neutral Base Human:**
   - Open the `N`-panel -> **MPFB** -> **New Human > From Scratch**.
   - Set **Height** to `1.80m`, **Muscle / Weight** to lean athletic tactical proportions (matching our *Arknights*-inspired artstyle sheets), and keep default low/base topology (do **not** apply Subdivision Surface).
   - Under **Rigging**, add the **GameEngine** rig (`pelvis`, `spine_01`, `spine_02`, `spine_03`, `thigh_l/r`, `calf_l/r`, `upperarm_l/r`, etc. — ~53 bones, zero IK control bloat).
   - Under **Materials**, choose **GameEngine** / simple flat PBR material (or keep bare neutral skin) and delete helper geometry (inner mouth/teeth/eyeballs if hidden behind masks).

3. **Export as `.glb`:**
   - Apply transforms (`Ctrl + A > All Transforms`) so feet sit at `Z = 0` (`Y = 0` in glTF) and character faces `+Y` in Blender (`+Z` in glTF).
   - `File > Export > glTF 2.0 (.glb)`:
     - Format: **glTF Binary (`.glb`)**
     - Include: **Selected Objects** (Armature + Base Mesh)
     - Transform: **+Y Up**
     - Meshes: **Apply Modifiers**
   - Save as `.agents/skills/uprising-character-3d/resources/base_male.glb` (and `base_female.glb`).

---

## Using the Base Mesh in Three.js Scripts

```js
import { loadBaseCharacter, assignRigidBoneWeight, mergeRiggedGeometries, createBoundSkinnedMesh } from '.../rig-kit.mjs';

export async function buildCharacter() {
  const base = await loadBaseCharacter(baseMaleGlbPath, { targetHeight: 1.8 });
  // Keep base.root (realistic body + skeleton) and skin-bind custom Uprising gear directly onto base.skeleton!
  return { scene: base.root, animations };
}
```
