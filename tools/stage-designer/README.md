# Uprising Stage Designer

A browser-based 3D level editor (Three.js) paired with a Godot 4.7 runtime JSON loader (`StageLayoutLoader.gd`) so you can manually assemble, tweak, and playtest stages using all `.glb` kits in `src/levels/*/assets/`.

## Quick Start

From `tools/stage-assets`:

```sh
pnpm run designer
```

Or directly from the repo root:

```sh
node tools/stage-designer/server.mjs
```

Then open **http://127.0.0.1:4173** in your browser.

## Saving & Testing in Godot 4.7

1. Click **Save to Project** (or press `Ctrl+S`) in the top bar. Layouts are saved directly to `src/levels/layouts/<name>.json`.
2. Open [CustomStage.tscn](../../src/levels/custom_stage/CustomStage.tscn) in Godot 4.7.
3. Select the `StageLayoutLoader` node and set `layout_path` in the Inspector to your saved `.json` file (defaults to `res://src/levels/layouts/versailles_hall_sample.json`).
4. Press **F6** in Godot to run `CustomStage.tscn` and walk around with live collisions, gates, and `IsoCamera3D` framing.

## Controls & Shortcuts

| Action | Input |
| :--- | :--- |
| Place asset / marker / collider | Click item in left panel, then left-click floor |
| Rotate ghost while placing | `Q` or `]` |
| Cancel placement / deselect | `Esc` or Right-click |
| Move / Rotate / Scale gizmo | `W` / `E` / `R` |
| Duplicate selected | `Ctrl+D` |
| Delete selected | `Delete` or `Backspace` |
| Focus camera on selected | `F` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` |
| Save to project | `Ctrl+S` |
