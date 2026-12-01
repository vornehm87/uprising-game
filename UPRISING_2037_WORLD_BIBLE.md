# UPRISING: THE BLOOD SACRAMENT (2037)
## World Bible

Task 001 harmonized this Bible with the [Creative Vision](docs/design/CREATIVE_VISION.md). **CANON** marks confirmed decisions. Unmarked lore carries forward the existing 2037 setting as the working baseline. **PROPOSED** marks earlier treatments awaiting approval. The [documentation index](README.md) tracks open questions, historical versions, and the current Godot prototype.

**CANON** — The setting is 2037. House Bormes rules Solterre, and House Bonalato is the dynasty of the rival imperial power. Brittany is a distinct geopolitical entity. Antoine founds companies during exile before founding Naverne. Solterre, Naverne, Antoine, Camille, Adrienne, and Helion-Chrism remain the working names.

The setting's themes include biological determinism and bodily autonomy, propaganda and scapegoating, asymmetrical insurgency, and royal tragedy and redemption.

---

## 1. The Core Alternate-History Premise: Unbroken Feudalism (1789 – 2037)

> **"What if the French Revolution of 1789 was crushed, and Feudalism never died—evolving seamlessly through the Industrial, Digital, and Cybernetic Eras into the year 2037?"**

In this timeline, republics, democratic nation-states, and egalitarian constitutions were stillborn anomalies. European royal dynasties and feudal institutions adapted to industrialization and used successive waves of technology to preserve their power.

**CANON** — Military technology follows the grounded near-future aesthetic of *Call of Duty: Black Ops II*. Drones, powered armor, and advanced military networks set the baseline. Helion-Chrism and the inherited gifts are exceptional elements.

```mermaid
flowchart LR
    A["1789: The Ancien Régime Crushes the Jacobins\n(Monarchs absorb industrial technology)"] --> B["19th Century: Industrial Feudalism\n(Factories as Fiefs, Workers as Industrial Serfs)"]
    B --> C["20th Century: Dynastic Great Wars\n(House Bormes vs Hohenzollern vs Romanov)"]
    C --> D["2037: Cyber-Feudalism\n(Drones, Railguns, Exoskeletons bound by Oaths of Fealty)"]
```

### The Institutional Architecture of Cyber-Feudalism

1. **Fiefdoms as Mega-Enclaves**: Land, automated manufacturing complexes, server farms, and energy grids are hereditary dynastic estates. There is no public commons; every square kilometer is owned by a crowned house, a titled lord, or a chartered corporate guild.
2. **The Trans-National Corporate Syndicates**: Corporations do not exist as public democratic companies; they are **Chartered Sovereign High Cartels** granted royal monopolies. They operate private armies (PMCs), extraterritorial extraction basins, and research foundries.
3. **The New Serfdom (Data & Flesh Serfs)**: The common populace are legally bonded to dynastic estates or corporate cartels through hereditary employment charters. A serf’s biometric data, genetic code, neural interfaces, and children are legal property of their overlord. In exchange, the lord provides armed robotic protection against lawless banditry, radiation storms, and foreign raids.
4. **The Neo-Chivalric Military Order**: Armies are not conscripted citizen-soldiers; they are hereditary **Knightly Retinues**, corporate PMCs, and private house legions. Elite knights wear powered exoskeletons emblazoned with family crests, wield smart-blades alongside suppressed rail-carbines, and deploy autonomous drone swarms bound to their neural helmets.
5. **Fealty via Cryptographic Smart-Contracts**: Oaths of fealty (*Homage and Fealty*) are digitally encoded into neural implants. Treason or desertion is not merely a crime; it automatically triggers remote bio-paralysis or cybernetic neuro-termination.

---

## 2. Geopolitical Theater: The Divided Realm of Frankia (2037)

**Frankia**, the region corresponding to historical France, is fractured and heavily militarized. Brittany stands apart as a distinct geopolitical entity. Its government, territory, and relations with neighboring powers are open.

```mermaid
flowchart TD
    subgraph FRANKIA_2037["The Divided Hexagon (Frankia 2037)"]
        direction TB
        B["Normandie: British Crown-Dominion\n(Anglo-Norman Duchy, Channel Blockade, Railgun Bastions)"]
        D["Hauts-de-France: Dutch Batavian League\n(Dunkirk/Lille Industrial Ports, Polder Fortresses)"]
        S["Île-de-France: Solterre (House Bormes)\n(Versailles High Command, Paris Basin, Helion Wells)"]
        BP["Greater Frankia: The Bonalato Imperial Directorate\n(Lyon, Marseille, Bordeaux, Mechanized Legions)"]
        BR["Brittany\n(Distinct geopolitical entity)"]
        CORP["Trans-National Corporate Cartels\n(Navarre-Aegis, Val-de-Grâce Bio-Tech, Lille Logistics)"]
    end
    N["Later in the campaign: The Free Kingdom of Naverne\n(Antoine's Pyrenean Sanctuary & Free Forge)"]

    BP -.->|"Seeks Total Hegemony & Helion"| S
    S <===>|"Negotiating Trilateral Defensive Pact"| B
    S <===>|"Negotiating Trilateral Defensive Pact"| D
    BP -.->|"Pretends Truce / Executes Massacre"| S
```

### The Sovereign Factions & Corporate Cartels

| Power / Syndicate | Territory | Government & Ideology | Military & Aesthetic Profile |
| :--- | :--- | :--- | :--- |
| **Solterre** *(House Bormes)* | **Île-de-France** (Paris, Versailles, Fontainebleau) | **Sovereign Bormes Monarchy**. Renamed *Solterre* ("The Land of the Sun") by the Bormes dynasty to immortalize King Louis XIV (*The Sun King*). Cultivates high-tech baroque art, solar dignity, and dynastic survival. | *Aesthetic*: Baroque Neoclassicism meets *Call of Duty: Black Ops II* military precision. Gilded ballistic capes, golden-anodized exoskeleton suits, solar-shielded drone sentries, laser-guided musketeers. |
| **The Bonalato Empire** *(House Bonalato)* | **Greater Frankia**, including Lyon, Marseille, and Bordeaux. Western boundaries are open. | **Militaristic Expansionist Empire**. An ambitious military dynasty that seized provincial industrial centers during the 20th-century Dynastic Wars. Aggressive, meritocratic-feudal, determined to subjugate all Frankia. | *Aesthetic*: Brutalist industrial militarism. Matte-black VTOL gunships, autonomous walker tanks, mass-manufactured cyber-infantry, orbital reconnaissance satellite feeds. |
| **Brittany** | **OPEN** | A distinct geopolitical entity. Its government and political role are **OPEN**. | **OPEN** |
| **The Free Kingdom of Naverne** *(Founded later by Antoine)* | **The Pyrenean Frontier** is the working setting. Proposed locations include Pau, Biarritz, and the mountain fortresses. | A sovereign realm built on the institutions and economy Antoine develops in exile. The abolition of bonded labor, citizen rights, and the form of government are part of the **PROPOSED** founding treatment below. | *Aesthetic*: Rugged tactical cyberpunk mixed with Basque-Navarrese royal heraldry. Weathered black-and-gold trench cloaks, re-engineered corporate combat chassis, customized rail-carbines, subterranean geothermal forges. |
| **Navarre-Aegis Heavy Industries & Biotech** | **Pyrenean & Aquitaine Extraterritorial Zones** | **Trans-National Corporate Mega-Cartel**. Holds monopolies over lithium-Helion refinement, advanced cybernetics, and PMC security forces. Relies on millions of debt-bonded factory serfs. | *Aesthetic*: Corporate PMC militarism. Sleek matte-white exoskeleton armor, holographic corporate logos, automated drone security swarms, biometric compliance collars. |
| **British Dominion of Normandie** | **Normandie** (Rouen, Le Havre, Caen, Cherbourg) | **Anglo-Norman Feudal March**. Re-annexed by the British Crown under ancient medieval treaty claims. Acts as an offshore fortress guarding the Channel. | *Aesthetic*: Cold, wet, utilitarian tactical. Heavy reactive-armor mechs, gas-masked trench stormtroopers, offshore automated railgun destroyers. |
| **The Dutch Batavian League** | **Hauts-de-France** (Lille, Calais, Dunkirk) | **Mercantile Oligarchic League**. Controls northern continental shipping, automated refinery networks, and advanced hydrological defenses. | *Aesthetic*: Utilitarian corporate PMC. High-speed amphibious hover-tanks, digitized supply-chain networks, precision merc corps. |

---

## 3. The Fuel of War: **Helion-Chrism**

Beneath the limestone catacombs of Paris and Île-de-France lies the continent's most coveted prize: **Helion-Chrism** (often called *"Liquid Sol"* or *"The Imperial Sanguis"*).

* **Industrial Utility**: A room-temperature bio-synthetic isotope discovered deep in the Paris Basin aquifer. It functions as an ultra-dense quantum battery capable of powering entire metropolitan defense shields, orbital railguns, and drone armies for months without recharging.
* **Biological Utility**: When refined into clinical serums, Helion-Chrism acts as a **neural stabilizer**. It allows human biology to interface with high-tier cybernetic neural overclocks and military wetware without suffering fatal neurological burnout (*The Ash-Rot*).
* **The Strategic Crisis**: The Bonalatos' aggressive industrial militarization has drained their southern synthetic reserves. Their mechanized armor divisions and augmented shock-troops are degrading. **To survive and dominate Europe, the Bonalatos must conquer Solterre and seize the Helion wells.**
* **The Diplomatic Gamble**. Under a fragile truce, House Bormes was secretly negotiating the **Trilateral Iron Entente** with **Britain (Normandie)** and the **Dutch (Hauts-de-France)**. The proposed pact would trade Helion shipments for mutual defense against the Bonalato Empire.

---

## 4. The Royal Lineage of House Bormes: Parents & Inherited Bloodlines

```mermaid
flowchart TD
    subgraph PARENTS["The Royal Parents of Solterre"]
        K["King Louis XXII of Bormes\n'The Sun-Preserver'\n[GIFT: Sovereign Core / Helion Bio-Resonance]"]
        Q["Queen Marie-Joséphine\n'The Cloister Architect'\n[GIFT: Silver Synapse / Hyper-Cognitive Architecture]"]
    end

    subgraph CHILDREN["The Three Heirs & Their Inheritances"]
        A["Princess Adrienne (Older Sister, Age 24)\n'The Iron Fleur' — Balanced Synthesis\n[STATUS: KILLED AT SAINT-GERMAIN]"]
        C["Prince Antoine (Protagonist, Age 21)\n'The Falcon' — Inherited Mother's Gift\n[Hyper-Intellect, Kinetic Reflexes, Bio-Alchemy]"]
        Y["Princess Camille (Younger Sister, Age 16)\n'The Puppet Queen' — Inherited Father's Gift\n[Helion Bio-Key, Sovereign Radiance]"]
    end

    K -->|"Father's Gift"| Y
    Q -->|"Mother's Gift"| C
    K --> A
    Q --> A
```

### The Royal Parents

1. **The Father: King Louis XXII of Bormes ("The Sun-Preserver")**:
   * **Legacy**: Reigned over Solterre with stoic aristocratic dignity, attempting to safeguard the realm through geopolitical balancing.
   * **Bloodline Gift — "The Sovereign Core" (Helion Bio-Resonance)**. Louis XXII's cells absorb, filter, and channel raw **Helion-Chrism** without cellular degradation. Camille inherits this gift. The wider inheritance rule is **OPEN**.
   * **Inherited by Princess Camille**: Camille inherited her father's pure Helion-resonance genome. **This is why the Bonalatos kept her alive:** The deepest extraction vaults beneath Paris are biometrically and epigenetically keyed to King Louis’s direct genetic resonance. Without Camille, extracting the high-pressure Helion wells triggers a cataclysmic geothermal eruption.
2. **The Mother: Queen Marie-Joséphine of Bormes-Savoy**:
   * **Lineage**: Descended from an ancient medical-intellectual dynasty of northern Italy and the Alps, celebrated for pioneering neural engineering and tactical diplomacy.
   * **Bloodline Gift — "The Silver Synapse" (Hyper-Cognitive Neural Architecture)**: A hyper-dense cerebral cortex granting near-instantaneous tactical calculation, predictive situational awareness, photographic muscle memory, and intuitive biochemistry.
   * **Inherited by Prince Antoine ("The Falcon")**. His inherited Silver Synapse survives the Lethe-Cutter and supports the tactical reasoning and surgical precision he relies on in exile.

### The Three Siblings & Their Fates

1. **Princess Adrienne (Older Sister, Age 24 — The Fallen Crown Princess)**:
   * **Role**: The legitimate heir apparent to the throne of Solterre. A brilliant diplomat and decorated commander of the Royal Musketeer Exoskeleton Guard who synthesized both parents' gifts.
   * **The Sacrifice**: At the Banquet of Saint-Germain, recognizing the ambush, Adrienne ignited her ceremonial smart-blade and held the blast-doors against Bonalato cyber-commandos, sacrificing her life so Antoine could attempt to evacuate Camille. Her death created an instantaneous, catastrophic power vacuum across Île-de-France.
2. **Prince Antoine (Protagonist, Age 21 — The Falcon of Solterre / King of Naverne)**:
   * **Role**: The middle child, master strategist, and physician.
   * **The Trauma**. He witnesses Adrienne's death and Camille's capture, suffers permanent loss of his original combat powers during the siege, and escapes via the Seine. He carries crushing survivor's guilt. The exact escape sequence is **OPEN**.
3. **Princess Camille (Younger Sister, Age 16 — The Puppet Queen)**:
   * **Role**: The gentle, sheltered sixteen-year-old princess.
   * **The Captivity**: Crowned as **Queen Camille I of Solterre** under a Bonalato military "protectorate." Wears a gilded neural compliance choker, serving as both the biological key to the Helion wells and the public scapegoat for the occupation.

---

## 5. The Bonalato Propaganda Machine: The Engineered Tyrant

```mermaid
flowchart TD
    subgraph PROPAGANDA["The Bonalato Triad of Deception"]
        P1["1. Demonize House Bormes\n'The Parasite Dynasty who hoarded Helion and sold Frankia to the British'"]
        P2["2. Exalt the Bonalato Directorate\n'The Noble Saviors bringing rations, meritocracy, and unification'"]
        P3["3. Weaponize the Puppet Queen\n'Stage Camille as an arrogant, out-of-touch tyrant so the public hates her'"]
    end

    P1 --> POP["The Solterrian Public & Serfs\n(Target audience of the propaganda)"]
    P2 --> POP
    P3 --> POP
```

1. **Demonizing House Bormes ("The Parasite Dynasty")**:
   - The state-controlled HoloNet circulates decontextualized diplomatic leaks framing the late King and Princess Adrienne as traitors who conspired to sell Frankia’s soil to British railguns in Normandie and Dutch merchants in Lille.
   - Endless media coverage contrasts Versailles' gilded Helion vaults with starving marshland children. *"House Bormes starved you so their blood could glow."*
2. **The Bonalatos as "The Liberators of the Flesh"**:
   - Military supply convoys distribute synthetic flour and bio-clean water branded with the Golden Imperial Eagle across Parisian slums.
   - The Directorate brands their violent coup as a "Humanitarian Stabilization Operation" that finally ended Bormes tyranny.
3. **Staging Queen Camille as "The Ruler Who Should Never Be"**:
   - Camille is forced onto live broadcasts dressed in gaudy, diamond-encrusted finery, wearing a compliance choker that forces her to read decrees raising bread taxes and ordering the execution of "dissidents."
   - When public anger peaks, a Bonalato military governor dramatically steps in on live holocast to **"veto"** or **"soften"** her cruel decree on behalf of the people.
   - **The Trap**. The occupation seeks to win support by casting itself as a protector and directing public anger at Camille and House Bormes.

---

## 6. Antoine's Journey: From Severed Scion to King of Naverne

**CANON** — Antoine's defining strengths are analytical intelligence, medical expertise, and strategic leadership. The Doctor in *Arknights* is a reference for a protagonist whose judgment gives him influence and creates moral obligations. Antoine's patients, recruits, and allies come to depend on decisions he makes as both physician and commander. His growing power creates tension between duty of care, loyalty, and the pressure to treat lives as strategic resources. His definitive personality and relationships belong in Task 002.

```
[Character Design: Prince Antoine of Bormes]
- Identity: Royal prince of Solterre, Scion of the Sun King, later King of Naverne ("The Falcon").
- Silhouette: Weathered charcoal military trench coat with faded gold-thread fleur-de-lis lining.
- Mask/Face: Ballistic cowl/half-mask concealing royal aristocratic features; a Bonalato prisoner-brand seared into his jawline.
- Gear: Field surgeon bandolier, carbon-fiber knuckles, modular auto-syringes, silenced PDW holster.
- Status after the first two missions: 90% of Antoine's original combat abilities are permanently lost. The Silver Synapse survives; later combat progression comes through alternative trees.
```

### The Escape Across the Seine
* At the Saint-Germain banquet, after watching Adrienne fall and Camille captured, Antoine was injected with **"The Lethe-Cutter"**—an irreversible neuro-chemical purge that progressively destroys his cybernetic nanites, cyber-pathways, and royal Helion capabilities.
* **PROPOSED** escape sequence. Bound and bleeding, Antoine hurls himself through a stained-glass window into the Seine. Drones kill his surviving cousin in the water. Antoine takes cover beneath a burning fuel barge and washes ashore in the contested marshlands.

### Permanent Power Loss and Alternative Trees — CANON
* Antoine begins Mission 1 at his full combat potential. By the end of Mission 1, he has permanently lost **50%** of that original combat ability. By Mission 2, **90%** of his original combat abilities are permanently lost.
* These percentages measure his original augmented combat power. They do not remove his medical knowledge, learned technique, or surviving Silver Synapse.
* The Lethe-Cutter contributes to this progressive loss; the exact event cadence across the first two missions belongs in their story treatments.
* Throughout the campaign, the player rediscovers and rebuilds combat capability through **alternative ability trees**. These trees develop new powers and approaches rather than restoring Antoine's permanently lost original abilities. The surviving Silver Synapse remains a foundation for his tactical and medical strengths.
* **OPEN** — The exact original abilities lost, the abilities offered by each alternative tree, and when each branch becomes available belong in the Combat Design Document.

### Exile and Contract Work
* Antoine travels south under a forged digital identity: **"Doc" Antoine Vane**, an unlicensed combat trauma surgeon and tactical contractor for **Navarre-Aegis Heavy Industries & Biotech** in the Pyrenean mountain basin.
* Antoine draws on his training and the **Silver Synapse** to treat patients and plan operations.
  * Performs emergency field surgeries under fire and saves wounded mercenary soldiers.
  * Reverse-engineers enemy drone swarms and designs optimal ambush routes for corporate mining convoys.
  * Treats the horrific chemical tumors of the debt-bonded factory serfs, distributing field-crafted remedies for free.
* Through that work, Antoine builds ties with PMC veterans, disaffected drone pilots, smugglers, and exploited industrial workers. The previous treatment gave this period eighteen months. Exact dates are **OPEN**.

### Company Building in Exile — CANON

Antoine becomes an entrepreneur and industrialist before becoming a revolutionary and sovereign. He establishes and develops his own companies in exile. Their personnel, industrial capacity, and organizational experience form the economic and institutional foundations of Naverne. Company names, sectors, founding order, and the relationship to the existing Navarre-Aegis cartel are **OPEN**.

### The Mutiny & The Birth of Naverne — PROPOSED

* **The Bonalato Ultimatum**: Facing fuel starvation, the Bonalato Imperial Directorate marches mechanized legions into the southwest to forcefully nationalize Navarre-Aegis's lithium-Helion refineries and draft all bonded workers into imperial suicide battalions.
* **The Seizure of Power**: The corporate board prepares to sell out their workers to the Bonalatos. Antoine acts:
  * Leveraging his tactical authority and the devotion of the PMC security forces, Antoine launches a lightning internal coup.
  * He arrests the corporate executives, seizes the automated mountain foundries, and overthrows the incoming Bonalato military commissars in a fierce tactical siege.
* **The Proclamation of Naverne**:
  * Standing on the ramparts of the Pyrenean citadel of Pau, Antoine burns the corporate debt-bondage registers and tears up the feudal serf charters.
  * Proclaims the birth of **The Free Kingdom of Naverne** (a nod to Navarre): an independent, sovereign technocratic sanctuary where workers are free citizens, governed by merit, science, and bodily autonomy.
  * The people crown Antoine as **King of Naverne**.

---

## 7. Earlier Three-Act Treatment — PROPOSED

This treatment preserves the campaign outline for future narrative design. The [Creative Vision](docs/design/CREATIVE_VISION.md) governs the order of Antoine's rise. Act boundaries, the place of the cartel mutiny, and the liberation outcome remain open.

### Act I: The Severed Ghost (Fugitive & Corporate PMC)
* **The Aftermath**: Antoine recovers from the Lethe-Cutter in the squalor of the Pyrenean border communes, struggling with phantom nerve pains and mortal frailty.
* **Joining Navarre-Aegis**: Antoine takes contracts as an anonymous combat medic, mastering brutal military CQC and discovering how to synthesize battlefield adrenaline stims from fallen enemy cyber-implants.
* **The HoloNet Revelation**: Antoine watches the continental broadcast of his sister Camille being crowned as the puppet Queen in Versailles, witnessing her being scapegoated for the empire's misery. His mission shifts from survival to total continental war.

### Act II: The Sovereign Forge of Naverne (Mutiny & State-Building)
* **The Pyrenean Insurrection**. Bonalato forces attempt to seize Navarre-Aegis. Antoine leads a worker-PMC mutiny and seizes the automated manufacturing complexes. A future treatment will establish how this episode relates to his enterprises and the founding of Naverne.
* **Diplomatic Realpolitik**: King Antoine uses Naverne's refined fuel reserves to negotiate formal alliances with the **British in Normandie** and the **Dutch Batavian League**, forming a steel ring around the Bonalato Empire.
* **Camille's Distress Signal**: Antoine's covert network intercepts an encrypted biometric transmission from Versailles: *"Antoine... they make me sign the death warrants... please, I cannot bear the crown alone."*

### Act III: The March on Versailles (The Liberation)
* **The Southern Blitzkrieg**: The unified army of Naverne—equipped with customized high-tech exoskeletons, rail-carbines, and autonomous drone support—marches north alongside British and Dutch allies.
* **The Infiltration of Paris**: Antoine and an elite squad of Naverne commandos breach the subterranean aqueducts beneath Versailles while the main army besieges the city walls.
* **The Climax in the Hall of Mirrors**. Antoine confronts the Bonalato Supreme Commander beside Camille's throne. In this ending he frees her from the compliance choker and breaks the Directorate's hold on Solterre.

---

## 8. Combat's Narrative Basis

Losing his royal augments forces Antoine to rely on close-quarters training, medical knowledge, and tactical judgment. The earlier combat draft proposed field-crafted Helion stims for short Overclock bursts, soft-lock targeting, and a timed action queue. Those mechanics remain **PROPOSED** for the Combat Design Document. See the [current prototype](README.md#godot-implementation) and [historical material](README.md#historical-material).
