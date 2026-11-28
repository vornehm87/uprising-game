# Stage asset tools

This is an authoring-only Node.js workspace for generating environment assets and preparing GLB files for Godot. These tools are not game runtime dependencies.

Install the pinned authoring dependencies and regenerate the first dressing pass with:

```sh
pnpm install
pnpm run generate:cistern
```

The generator writes `src/levels/test_arena/assets/helion_cistern_dressing.glb`. It replaces the arena's four placeholder Helion cylinders with detailed containment vessels, adds linked feed headers, a gate sigil, and service manifolds on the east and west walls. Static geometry is batched by material, so the side-wall detail does not create a node or draw call per fitting.

## Selected tools

- [Three.js Editor](https://threejs.org/editor/) — optional visual blockout and scene review.
- [Dungeon Forge](https://github.com/majidmanzarpour/threejs-procedural-dungeon) — MIT-licensed reference for deterministic room layouts, themed decoration, and instanced props. Its current app is a procedural dungeon demo, not a Godot asset package.
- [glTF Transform](https://github.com/donmccurdy/glTF-Transform) — command-line tools for inspecting and selectively optimizing exported GLB files.

The GLB is instanced by `src/levels/test_arena/TestArena.tscn`. Keep generated scenes readable in Godot and verify any optimization there before adopting it.
