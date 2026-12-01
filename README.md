# Uprising: The Blood Sacrament

**Project status — Pre-production / Creative Foundation**

A character-driven cyber-feudal action RPG set in 2037. An exiled prince survives as a physician and strategist, builds an industrial base, and rises to sovereignty.

## Documentation roadmap

| Order | Document | Status |
| --- | --- | --- |
| 01 | [Creative Vision & Design Pillars](docs/design/CREATIVE_VISION.md) | Start here. CANON. |
| 02 | [World Bible](UPRISING_2037_WORLD_BIBLE.md) | Existing bible harmonized in Task 001. Detailed worldbuilding pending. |
| 03 | Character Bible | Pending. Begin with Antoine in Task 002. |
| 04 | [Narrative Design Document](docs/design/MISSION_01_RIVER_ESCAPE.md) | Mission 1 escape treatment is **PROPOSED**; the permanent 50% / 90% power-loss curve is **CANON**. Full campaign, character arcs, major events, and dilemmas remain pending. |
| 05 | Combat Design Document | Pending. Controls, equipment, and enemies; **CANON** direction: lost powers stay lost and later progression uses alternative ability trees. |
| 06 | Company System Design | Pending. Management, production, personnel, research, and economic progression. |
| 07 | Kingdom System Design | Pending. Founding Naverne, governance, sovereignty, and diplomacy. |
| 08 | Development Roadmap | Pending. Vertical slice, prototypes, milestones, and production scope. |

## Documentation governance

| Status | Meaning |
| --- | --- |
| **CANON** | Explicitly established creative decisions. |
| **PROPOSED** | Candidate ideas, including inherited draft treatments, awaiting creative approval. |
| **OPEN** | Unresolved questions or contradictions requiring a decision. |
| **IMPLEMENTED** | Behavior verified in the active Godot code path. Runtime verification is recorded separately where performed. |

The Creative Vision governs design priorities. The World Bible holds setting and lore, with inherited material carried forward as the working baseline and approved changes marked **CANON**. Record new creative decisions in the relevant owning document and link to them where needed. Move a proposal or open question to **CANON** after creative approval, and use **IMPLEMENTED** only after checking the active code. Prototype names, scenes, and tuning acquire canon status through creative approval.

## Open questions and contradictions

| Status | Topic | Decision needed |
| --- | --- | --- |
| **OPEN** | Brittany | Brittany is a distinct geopolitical entity. Its government, exact borders, and regional role are open. The older Breyzh interpretation is a historical reference. The extent of Bonalato influence in the west needs reconciliation with Brittany's distinct status. |
| **OPEN** | Frankia / Francia | The World Bible uses Frankia. The working title for Task 006 uses Francia. Confirm the setting's preferred name and any distinction between the two terms. |
| **OPEN** | Antoine and the fall of House Bormes | Confirm Antoine's final profile and succession status after Adrienne's death. The earlier Bible called Adrienne heir apparent and Antoine crown prince, and described his entry into the Seine in two ways. Tasks 002 and 003 can settle his status and the escape sequence. |
| **OPEN** | Helion and inherited gifts | Camille inherits Louis XXII's Helion resonance in the existing account. The earlier male-line wording left the inheritance rule unclear. Confirm how the Sovereign Core and Silver Synapse are inherited, and which capabilities, such as city-scale shields, belong within the setting's technology limits. The legacy MAGICK model would require separate approval. |
| **OPEN** | Antoine's alternative ability trees | Antoine permanently loses 50% of his original combat ability by Mission 1 and 90% by Mission 2; later progression develops new powers through alternative trees (**CANON**). Define the original kit, replacement abilities, tree themes, and unlock cadence in Combat Design. |
| **OPEN** | Exile and company building | Decide the companies' names, sectors, founding order and timeline, and their relationship with the existing Navarre-Aegis cartel. Revisit the contractor draft's eighteen-month timing in Task 004. |
| **OPEN** | Founding Naverne | Decide the role of the proposed cartel mutiny, the conditions of the founding, and Naverne's territory, government, and political institutions in Task 005. |
| **OPEN** | Campaign and liberation | Set dates around the 2037 anchor and resolve the alliances, Camille's role, the liberation, and the ending. The three-act treatment in the World Bible remains **PROPOSED** pending narrative design. |

## Godot implementation

**Mission 1 prototype.** Choose **Mission 1 — The River Road** on the title screen. The [Saint-Germain scene](src/levels/river_road/RiverRoad.tscn) runs through ten gated objectives from the banquet hall to the Seine, with a triage choice and staged loss of Antoine's royal enhancements. Its expanded route is still a geometric blockout. The mission inspector exposes a 20–100 soldier budget and two Bonalato melee roles; reinforcements are capped at six active soldiers. Stage timing, combat balance, and final environment art remain to be iterated.

The Godot 4.7 prototype was audited against the pre-Task 001 source at `e4f130f`. A headless check in Godot 4.7.2 reached all three playable chambers through the menu and stage map and verified each initial enemy or boss spawn.

| Area | IMPLEMENTED | Vision and prototype gaps |
| --- | --- | --- |
| Missions and exploration | The Operation Map opens the combat prototype. Two wave chambers lead into a third boss chamber, with gates, ratings, and victory and defeat screens. | The fourth operation is locked. The River Road is a standalone story prototype. Campaign progression remains pending. [Stage map](src/ui/StageSelectMap.gd) · [Stage manager](src/core/StageManager.gd) · [Combat HUD](src/ui/CombatHUD.gd) |
| Combat and progression | Keyboard and mouse movement and input, unarmed combos, dodge, parry, and a Helion Stim meter that charges through combat and powers a temporary Overclock. | Equipment, build progression, touch controls, and the earlier proposals for soft targeting, a timed input queue, and field crafting await design. [Input bindings](src/core/GlobalEvents.gd) · [Player controller](src/entities/player/Player.gd) |
| Characters and enemies | The HUD identifies Antoine. The player scene instances the Belle model. The boss appears as Paquito in combat and the briefing, and as Aegis Warden Vexar in the map's intel panel. | The player model and conflicting boss names are prototype material. Original character and enemy presentation awaits design. [Player scene](src/entities/player/Player.tscn) · [Stage map](src/ui/StageSelectMap.gd) · [Boss scene](src/entities/enemies/BossWarden.tscn) |
| Company and kingdom | The stage map uses a Navarre-Aegis facility as its combat setting. | Company ownership, recruitment, production, research, state-building, and diplomacy await design. [Stage map](src/ui/StageSelectMap.gd) |

## Historical material

- The pre-harmonization World Bible is available in Git at `1a54329a42a303e693415dbfc8fe4749a83dfcc8` under `UPRISING_2037_WORLD_BIBLE.md`. It preserves the earlier campaign outline and proposed combat tuning.
- The [earlier DOCX bible](Uprising_Game_Backstory_and_World_Bible.docx) and [early brainstorming PDF](Game%20idea%20-%20Grok.pdf) preserve the alternate Elian, Breyzh, and MAGICK treatment. The protagonist's origin, biotechnological rules, and endings in those drafts need creative review before any reuse in Antoine's continuity. [PDF text extraction](extracted_pdf_text.txt)
- The [art style guide](.agents/skills/uprising-character-3d/references/artstyle-guide.md) and [faction palettes](.agents/skills/uprising-character-3d/references/faction-palettes.md) contain visual reference material, including legacy house names. Use the current World Bible for faction naming.

## Creative task queue

1. **001 — Creative Foundation** — Documented here and in the linked Vision and World Bible.
2. **002 — Antoine: Definitive Character Profile** — Next. Define his personality, philosophy, relationships, intellectual abilities, and moral weaknesses before settling major campaign events.
3. **003 — The Fall of House Bormes**
4. **004 — The Exile and Corporate Era**
5. **005 — The Founding of Naverne**
6. **006 — The Liberation of Francia** (working title)
