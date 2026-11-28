---
name: uprising-character-3d
description: >-
  Workflow for creating, rigging, animating, visually validating, and exporting
  game-ready .glb 3D character models for Uprising: The Blood Sacrament in Godot 4.7
  (PC & Mobile) using pure Three.js code (Node.js + GLTFExporter) with zero AI 3D
  modellers and optional Blender MCP polish only. Use whenever building, modifying,
  or validating 3D characters, NPCs, bosses, or combat units for the project.
---

# Uprising Character 3D Pipeline (Option A: Pure Three.js -> Godot 4.7)

Build stylized, tactical cyber-feudal characters 100% in Three.js (`Node.js` + `GLTFExporter`), inspect them visually in WebGL at the game's exact isometric/MOBA camera angle, optionally polish with Blender MCP, and drop clean `.glb` assets directly into Godot 4.7 (PC & Mobile).

**Hard Rules:**
- **Do NOT** use external AI 3D modellers (Meshy, Tripo, Hunyuan3D, etc.).
- **Do NOT** model characters from scratch in Blender MCP.
- **Blender MCP** is strictly optional for final polish (smoothing tricky skin weights, merging/baking materials, fixing normals).
- **Do NOT** apply web-only compression (Draco or KTX2) to exported `.glb` files—Godot 4.7 generates LODs and PC/Mobile VRAM textures natively at import time.

---

## Step 1: Lock Spec & Faction Design

Read all three project references before writing geometry code:
- [artstyle-guide.md](./references/artstyle-guide.md) & [`./references/artstyle/`](./references/artstyle/) — visual grammar, proportions, hooded/masked silhouette layers, and material contrast rules extracted from the game's concept sheets.
- [godot-contract.md](./references/godot-contract.md) — exact `1.8m` scale, `+Z` forward orientation, standardized bone hierarchy, required animation clips, and PC/Mobile triangle/material budgets.
- [faction-palettes.md](./references/faction-palettes.md) — faction colors, PBR surface values, Helion-Chrism emissive rules, and `-54°` oblique silhouette priorities.

Choose the target tier budget:
- **Hero / Boss:** `8,000 – 18,000` tris, `1 – 3` materials, `1024px` max texture, `<= 60` bones.
- **Standard Enemy / Squad Unit:** `3,000 – 9,000` tris, `1 – 2` materials, `512px` max texture, `<= 55` bones.
- **Drone / Crowd / Dummy:** `1,000 – 3,000` tris, `1` material, `256px – 512px` texture, `<= 20` bones.

---

## Step 2: Author the Character Builder Module (`.mjs`)

Write a modular builder script (e.g., `src/entities/<role>/tools/build_<name>.mjs` or a temporary build script) that imports helpers from [rig-kit.mjs](./scripts/lib/rig-kit.mjs) and exports:

```js
export const meta = {
  name: 'antoine',
  tier: 'hero', // 'hero' | 'enemy' | 'drone'
  expectedHeight: 1.8,
};

export function buildCharacter() {
  // Returns { scene, animations }
}
```

Authoring guidelines (MakeHuman/MPFB2 CC0 Base + Three.js Gear Hybrid):
1. **Realistic Human Base First (`loadBaseCharacter`):** For humanoid characters, load a CC0 MakeHuman/MPFB2 base (`resources/base_male.glb` or `resources/base_female.glb`, see [resources/README.md](./resources/README.md)) via `loadBaseCharacter()` in `rig-kit.mjs`. This gives authentic human anatomy, scale (`1.80m`), and a clean standardized skeleton (`<= 60` bones). Use `createHumanoidSkeleton()` only for drones, mechs, or non-human rigs.
2. **Modular Cyber-Feudal Gear in Three.js:** Construct hoods, ceramic masks, compliance collars, trench coats, smock flaps, chest rigs, pouches, and weapons using `ExtrudeGeometry`, `LatheGeometry`, `TubeGeometry`, and `mergeRiggedGeometries`, keeping total draw calls within budget (`1–2` gear materials + `1` base skin/undersuit material).
3. **Deterministic Skinning:** Bind geometry using `bindSkinnedMeshToSkeleton()` and `computeCapsuleWeights()` (or explicit bone-region overrides for rigid plates like pauldrons/masks/holsters) so every vertex has `4` normalized weights summing to `1.0`.
4. **Procedural PBR Textures:** Use `createGridAtlasTexture()` / pixel-buffer `THREE.DataTexture` helpers (`RGBAFormat`, `flipY = false`, `SRGBColorSpace` for albedo/emissive, `NoColorSpace` for normal/roughness-metalness) so all textures embed cleanly as PNGs inside the `.glb` in headless Node.js.
5. **Pose-to-Pose Anime Combat Animations** ([anim-kit.mjs](./scripts/lib/anim-kit.mjs)): Author named full-body key poses using segmented helpers (`spineArc`, `armPose` with clavicle/wrist + `HAND_POSES` finger presets, `legPose` with toe roll, `mergePoses`, `mirrorPose`), then stitch them using non-linear force curves (`EASINGS` / `makeForceCurve`: `easeInBack` windup -> `easeOutExpo` impact snap -> `easeOutBack` follow-through -> `easeInOutCubic` recovery), impact holds with `shake`, and secondary `chainLag` overlap (`Head`, `LowerArm`, `Hand`) with `Hips` XZ locked. Use `30 FPS` by default. Set the animation JSON `fps` field higher when fast motion needs denser sampling, and match the Godot import rate. Verify step angles via `inspectClipMotion()`.

---

## Step 3: Export & Automated Validation (`export-glb.mjs`)

Run the headless exporter and validator:

```bash
node .agents/skills/uprising-character-3d/scripts/export-glb.mjs <builder.mjs> <output.glb>
```

Verify every check in the CLI report passes:
- Bounding box height within target (`1.75m – 1.85m` for `1.8m` humanoids) and `min.y` grounded at `0.00 ± 0.02m`.
- Triangle count within tier budget.
- `<= 2` materials / draw calls and `<= 50` bones.
- All vertices have normalized `skinWeight` sums (`1.0 ± 0.001`).
- Required animation clips present (`idle`, `run`, plus combat clips).

---

## Step 4: Visual QA & DaVinci Keyframe Editor (`preview-rig.html` + `preview-server.mjs`)

Never trust geometry/skinning metrics blindly—inspect and visually refine the actual rendered `.glb`:

1. Start the local dev & save server from repo root:
   ```bash
   pnpm --dir .agents/skills/uprising-character-3d/scripts install
   node .agents/skills/uprising-character-3d/scripts/preview-server.mjs
   ```
2. Open the editor at `http://127.0.0.1:8765/.agents/skills/uprising-character-3d/scripts/preview-rig.html`:
   - **Read-only QA mode:** `?model=/<path-to.glb>`
   - **DaVinci Keyframe & Skeleton Editor mode:** `?model=/<path-to.glb>&anims=/<path-to.anims.json>&builder=/<path-to-builder.mjs>`
   Click 3D **Joint Dots** (or pick bones in the right Inspector) to pose with the `TransformControls` rotation gizmo or X/Y/Z sliders, choose **Hand & Finger Presets** (`gripWeapon`, `claw`, `splayed`, etc.) + per-finger curls, edit keyframe diamonds (`+ ◆ Add`, `Dup ◆`, `Del ◆`), adjust `Duration`/`Hold` and **Ease / Force Curve** splines (`curve-canvas`), then click **`Save JSON`** or **`Save & Export GLB`** (`POST /api/save-anims` + `POST /api/rebuild-glb`).
3. Inspect screenshots across all required checks:
   - **Gameplay Cam (`-54°`, `FOV 38°`, `offset (0, 13.2, 8.5)`):** Does the silhouette read clearly at MOBA/Iso gameplay distance? Are faction colors and Helion emissives distinct?
   - **Close-up Turntable (`Front`, `Right`, `Back`, `Left`, `Hands/Upper`):** Check `1.8m` capsule ghost overlay, proportions, symmetrical alignment, `+Z` facing, and finger poses (`claw`, `gripWeapon`, `gripTight`, `openGuard`, `splayed`).
   - **Animation Scrubber & Slow-Mo (`idle`, `run`, `attack_1`, `attack_2`, `hit`, `defeat`):** Use the `0.15x / 0.25x / 0.5x` speed controls, timeline scrubber, and `-1f / +1f` frame steppers (plus Skeleton overlay) to inspect anticipation, strike force curves, follow-through overlap, and joint/coat clearance.
4. Fix any visual defects directly in `.anims.json` / `.mjs` and re-export.

---

## Step 5: Optional Blender MCP Polish Pass (Only If Needed)

Use the `blender` MCP server **only** if a model needs finishing polish that code cannot cleanly achieve (e.g., weight-painting bleed on long coat hems, normal seams, or baking multi-material textures into a single atlas):
1. Import the `.glb` into Blender via `run`.
2. Polish weights / normals / decimation (`opt`) / texture bake (`bake`).
3. Inspect via Blender `preview` (`FRONT`, `LEFT`, `PERSPECTIVE`).
4. Re-export `.glb` via `export` (`format: "GLB"`, `apply_modifiers: true`, `include_textures: true`).
5. Re-run `preview-rig.html` or Godot check to confirm animations and scale remained intact.

---

## Step 6: Godot 4.7 Integration Check

Place the finalized `.glb` at `src/entities/<entity>/models/<name>.glb`:
- Confirm Godot `.import` settings match the character animation JSON's sample rate (default `30 FPS`) along with project conventions (`meshes/generate_lods=true`, `meshes/ensure_tangents=true`, `gltf/embedded_image_handling=1`).
- Ensure the scene's `ModelHolder` has **zero `180°` Y-flip** if authored `+Z` forward (or verify movement facing aligns with `Player.gd` / enemy scripts).
- Ensure bone references (such as `_pose_defeat_rig()` in `Player.gd`) match the standardized English bone names (`Head`, `UpperArm.L`, etc.) instead of legacy MMD names.
