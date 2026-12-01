# Stage asset tools

This is an authoring-only Node.js workspace for generating environment assets and preparing GLB files for Godot. These tools are not game runtime dependencies.

Install the pinned authoring dependencies and regenerate the first dressing pass with:

```sh
pnpm install
pnpm run generate:cistern
```

The generator writes `src/levels/test_arena/assets/helion_cistern_dressing.glb`. It replaces the arena's four placeholder Helion cylinders with detailed containment vessels, adds linked feed headers, a gate sigil, east and west wall service manifolds, and a low-profile containment seal on the combat floor. Static geometry is batched by material, so the decoration does not create a node or draw call per fitting.

Generate the Mission 1 River Road set pieces with:

```sh
pnpm run generate:river-road
```

This writes ten reusable GLBs under `src/levels/river_road/assets/`: Solterre's damaged solar arch, rosette window, banquet wreckage, triage stretcher, and artillery rubble; Bormes security consoles; a Bonalato targeting relay and blast-door frame; and Seine floodgate and mooring hardware. Their warm limestone, worn marble, restrained gilding, and Bonalato's matte siege steel follow the [World Bible](../../UPRISING_2037_WORLD_BIBLE.md)'s Solterre/Bormes and Bonalato visual language. The authored meshes are static and batch by material; gameplay collision remains in `RiverRoadLayout.gd`.

Generate the Palace of Versailles (Solterre / House Bormes) stage pack with:

```sh
pnpm run generate:versailles
```

This writes 21 modular cyber-baroque GLBs under `src/levels/versailles/assets/` (mirror arcade wall, fluted column, oak parquet floor tile, gilded balustrade, crystal chandelier, Sun-King throne dais, grand fountain basin, solar shield barricade, Helion candelabra pylon, royal urn plinth, Orangerie topiary planter, velvet banner stand, animated royal double door, arched French window, balcony tall window, animated armored gate door, plus 5 botanical Versailles plants: Orangerie orange tree, trimmed hedge wall, royal fern urn, rose trellis arch, and spiral cypress planter). Static geometry is batched by material with embedded procedural PBR textures. Preview interactively via `tools/stage-assets/preview-versailles.html`.

## Selected tools

- [Three.js Editor](https://threejs.org/editor/) — optional visual blockout and scene review.
- [Dungeon Forge](https://github.com/majidmanzarpour/threejs-procedural-dungeon) — MIT-licensed reference for deterministic room layouts, themed decoration, and instanced props. Its current app is a procedural dungeon demo, not a Godot asset package.
- [glTF Transform](https://github.com/donmccurdy/glTF-Transform) — command-line tools for inspecting and selectively optimizing exported GLB files.

The GLB is instanced by `src/levels/test_arena/TestArena.tscn`. Keep generated scenes readable in Godot and verify any optimization there before adopting it.
