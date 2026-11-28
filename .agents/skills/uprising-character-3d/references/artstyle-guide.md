# Uprising Visual Artstyle Reference Guide

Reference images stored in [`./artstyle/`](./artstyle/):

**Rendering, Shading & Anime-Proportion References (`01–05`)** *(use for artstyle feel, shading, and tall lean anime proportions — do NOT copy costumes literally from other games)*:
- [`01_hooded_tactical_scout.png`](./artstyle/01_hooded_tactical_scout.png) — Clean anime-tactical proportions, crisp matte cloth vs. dark tactical webbing value separation.
- [`02_masked_cleric_and_caster.jpg`](./artstyle/02_masked_cleric_and_caster.jpg) — Elongated anime silhouette, clean fold rhythm, high-contrast emissive energy accenting.
- [`03_heavy_shield_juggernaut.jpg`](./artstyle/03_heavy_shield_juggernaut.jpg) — Heavy armored silhouette readability, layered pauldrons, weathered matte metal shading.
- [`04_highcollar_masked_vanguard.png`](./artstyle/04_highcollar_masked_vanguard.png) — Sharp anime-tactical coat collar framing, lean athletic proportions, weathered neutral/accent split.
- [`05_tactical_aristocrat_youth.png`](./artstyle/05_tactical_aristocrat_youth.png) — Clean anime facial proportions, expressive slender limbs, crisp military coat tailoring.

**Project Character Concept Sheet (`06+`)** *(actual Uprising unit costume & identity designs, translated into the noticeably-anime artstyle of `01–05`)*:
- [`06_bonded_serf_navarre_concept.jpg`](./artstyle/06_bonded_serf_navarre_concept.jpg) — **Navarre-Aegis Tier 1 Bonded Serf**: weathered dark charcoal/olive coveralls with crimson shoulder & knee panels, burgundy Basque beret, red neck scarf + glowing red compliance collar, exposed noticeably-anime weary face, Navarre-Aegis Chains crest + `NA-2037` stencil on back, iron pipe.

---

## Shared Design Grammar (Translate Directly Into Three.js Code)

### 1. Proportions & Silhouette
- **Tall, Lean Tactical-Anime Proportions (NOT Chibi):**
  - Total height `1.80m`; legs occupy ~`52%` of height (`Hips` at `y = 0.94m`), narrow waist, structured shoulders (`Shoulder` span ~`0.40m–0.46m` including coat/pauldron silhouette).
- **3-Layer Silhouette Stack (Crucial for `-54°` Camera Readability):**
  1. **Outer Layer (Flow & Frame):** Hoods, flared high trench collars (`04`), long split coat tails (`01`, `04`), shoulder mantles (`02`), or heavy cloaks/shields (`03`).
  2. **Mid Layer (Tactical Structure):** Boxy chest rigs, ammo/medic belt pouches, cross-body straps, asymmetrical pauldrons, knee pads, and armbands.
  3. **Core Layer (Contrast Base):** Dark matte undersuit/trousers and heavy boots grounding the silhouette against the floor.

### 2. Headgear & Masks (Why This Style Excels in Pure Three.js)
- Enemies and masked units lean heavily on **smooth ceramic masks (`01`, `02`)**, **slatted armored visors (`04`)**, and **steel helmets + goggles (`03`)** framed inside deep hoods or tall collars.
- In Three.js code, build masks as clean curved shells (`LatheGeometry` / scaled ellipsoid slices) with recessed dark eye sockets/slits, sharp bevelled visors, and crisp brow horns or hood folds—never leave bare primitive sphere heads.

### 3. Color & Material Rules
- **Dominant Neutrals (80%):** Charcoal (`#1D2026`), obsidian (`#14161A`), tactical slate (`#2E343E`), and stark off-white/silver cloth (`#DCDFE4`).
- **Tactical Hardware (15%):** Gunmetal steel (`#3A404B`, `metalness: 0.75, roughness: 0.38`) and matte polymer webbing/pouches (`#17191D`, `roughness: 0.65`).
- **Focal Accents (5%):** High-visibility **amber-orange insignia/armbands/trim (`#E07A1A`)**, **faded royal gold (`#B89342`)**, or **crimson/cyan Helion emissives** (`#E02835` / `#38D9FF`) used sparingly on patches, visor slits, stim vials, and energy arcs.

### 4. Archetype Mapping to Uprising Roster
- **Prince Antoine ("The Falcon"):** Blend `04` (high-collar charcoal trench coat, dark trousers/boots, blade/CQC silhouette) + `01` (tactical chest pouches, shoulder insignia, ballistic cowl/half-mask) + gold fleur-de-lis lining (`#B89342`) & cyan field-stim vials (`#38D9FF`).
- **Navarre-Aegis / Corporate Serfs & PMCs:** Use [`06_bonded_serf_navarre_concept.jpg`](./artstyle/06_bonded_serf_navarre_concept.jpg) as the costume design for Tier 1 Bonded Serfs (dark charcoal/olive coveralls, burgundy beret, crimson shoulder/knee panels, red compliance collar, exposed anime face, iron pipe), rendered with the clean anime proportions and shading discipline of `01–05`.
- **Bonaparte Shock / Heavy Units:** `03` (heavy pauldrons, dome helmets, chest rigs, orange-lined capes, tower shields).
- **Helion / Blood-Sacrament Elite Casters & Officers:** `02` (horned cowls, engraved masks, flowing dark mantles, crimson/violet energy rigs).
