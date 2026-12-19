# Art Direction, Asset Production, Audio, VFX, UI/UX and Optimization
## Production Design Document — Indian Epic Fantasy RPG (Three.js)

**Status:** Foundational production specification  
**Scope:** Visual identity, asset sourcing/adaptation, procedural production, characters, clothing, armour, weapons, environments, lighting, VFX, audio, UI/UX, accessibility, performance and delivery pipeline.  
**Creative target:** Grounded, cinematic Indian epic fantasy inspired by the *Mahabharata* and *Ramayana*.

---

## 1. Executive direction

The game should feel like a believable world shaped by Indian epic traditions, not a Western medieval fantasy game with Indian names and decorative motifs pasted on top.

The visual target is **grounded cinematic realism with selective mythic stylisation**:
- Human anatomy, movement, weight, materials and lighting should feel physically convincing.
- Clothing, armour, weapons, architecture, vehicles, ornaments and ceremonial objects should be informed by Indian material culture and epic visual traditions.
- Mythic elements may be heightened where the story calls for it: divine weapons, celestial effects, extraordinary beings and sacred locations.
- Stylisation should reinforce identity and readability, not replace material quality or coherent design.
- Avoid generic “AI fantasy” visuals: random ornament, meaningless surface noise, implausible construction, plastic materials and over-designed silhouettes.

The production strategy is **reference-led hybrid production**:
1. Research Indian visual and material references.
2. Source commercially usable neutral base assets and materials.
3. Adapt suitable assets to the game's cultural design language.
4. Build procedural tools for repeatable props and environment pieces.
5. Create bespoke hero assets for characters, signature weapons, major armour, chariots and story-defining locations.
6. Validate every asset in the actual game camera, lighting and combat context.

**Production rule:** reuse neutral structure; adapt culturally visible assets; create bespoke hero assets.

---

## 2. Cultural art direction and research discipline

### 2.1 The epics are not one archaeological period

The *Mahabharata* and *Ramayana* have long textual, regional, theatrical, sculptural, painting and devotional histories. Their visual representations vary by region, period, community and artistic tradition. Do not claim that one modern image, one temple style, one armour type or one costume convention is the definitive appearance of the epic age.

For each major faction, kingdom, region, character and story chapter, create a **visual reference dossier** containing:
- Textual descriptions relevant to the character or object.
- Archaeological and museum references where available.
- Sculptural and mural references.
- Regional painting traditions that have represented the epics.
- Textile, jewellery, metalwork and craft references.
- A distinction between documented historical reference and creative interpretation.
- A list of deliberate fictional design choices.

Where sources disagree, record the alternatives and make a conscious art-direction decision rather than blending them indiscriminately.

### 2.2 Reference families

| Reference family | Useful visual information | Production use |
|---|---|---|
| Bharhut, Sanchi and Amaravati sculpture | Early Indian dress, jewellery, figures, narrative relief | Silhouette, ornament, carved motifs |
| Ajanta and Bagh murals | Drapery, colour, courtly life, painted surfaces | Costume, palette, interiors |
| Gupta and post-Gupta sculpture | Proportion, ornament, divine and royal iconography | Character and sacred-object design |
| Regional Ramayana and Mahabharata paintings | Epic character interpretation, narrative staging | Story art, faction identity |
| South Indian temple sculpture and architecture | Stone carving, pillars, gateways, iconographic detail | Sacred spaces and architectural kits |
| Rajasthani, Pahari, Mughal, Deccani and other miniature traditions | Courtly dress, weapons, textiles, banners, colour | Royal courts, character accents, illustration |
| Museum arms and armour collections | Weapon construction, metalwork, shields, armour | Weapon and armour plausibility |
| Living textile and craft traditions | Weaves, dye, embroidery, jewellery and craft processes | Fabric patterns and surface identity |

These traditions are not interchangeable. Select references according to region, community, faction, narrative role and intended fictional period.

### 2.3 Research sources

Start with institutional and collection sources rather than image-search moodboards alone:
- Government Museum Chennai, *Catalogue of Textiles and Textile Blocks*: https://govtmuseumchennai.org/uploads/topics/16529643277286.pdf
- National Museum of India, collection brochure including arms and armour: https://nationalmuseumindia.gov.in/assets/pdf/English-e-brochures-new.pdf
- Ministry of Culture / National Museum collections overview: https://www.culture.gov.in/files/inline-documents/NationalMesuemDelhi_12_09_2018.pdf
- Census of India, *Handlooms in Madras State*: https://censusindia.gov.in/nada/index.php/catalog/30931/download/34112/19100_1961.pdf
- World History Encyclopedia, overview of ancient Indian warfare: https://www.worldhistory.org/Indian_Warfare/
- Scholarly article on ancient Indian weapons and archaeological/artistic contexts: https://doi.org/10.1080/17416124.2025.2543216

These are starting points, not a complete scholarly bibliography. Museum catalogues and institutional records should take precedence over unsourced social-media boards. Check image-use rights separately: a public museum webpage does not automatically mean its photographs are free to redistribute.

### 2.4 Visual identity rules

**Do**
- Build silhouettes from garment construction, armour function, weapon handling and social role.
- Use meaningful motifs with a traceable reference or an intentional fictional rationale.
- Let region, climate, occupation and wealth affect costume.
- Use wear patterns that follow use: edge abrasion, dirt, sweat, oxidation, repairs and textile fading.
- Create coherent design families for kingdoms and factions.

**Do not**
- Put random mandalas, Sanskrit-looking glyphs or generic “tribal” patterns on every surface.
- Treat all Indian clothing as one generic dhoti-and-sash costume.
- Combine Mughal, Rajput, Chola, Gupta, Maratha and contemporary ceremonial references as one undifferentiated period.
- Use sacred symbols as arbitrary filler decoration.
- Assume every warrior wears heavy metal plate armour.
- Turn every character into a gold-plated ornamental figure.
- Copy recognisable modern film/game costumes without permission.

---

## 3. Material language: clothing, armour, weapons and props

### 3.1 Clothing

Clothing must be designed as garments with construction logic, not painted textures on a body.

Build modular clothing around:
- Lower garments and wrapped cloth forms.
- Upper cloth, shawls, shoulder drapes and scarves.
- Belts, waist sashes and tied fabric.
- Tunics or stitched garments where the selected reference supports them.
- Layered ceremonial and court clothing.
- Practical travel and combat clothing.
- Footwear appropriate to character and environment.
- Headwear, hair arrangements and protective wraps.

Specify cloth weight, weave, folds, fastening, thickness, edge treatment, attachment points, regional textile pattern and dye logic. Patterns should be authored as repeatable textile systems with correct scale, not noisy full-surface decoration.

**Animation requirement:** clothing must support running, turning, weapon swings, crouching, impacts and recovery. Hero garments may use simulated or secondary-motion cloth. Background NPC clothing can use baked or simplified motion.

### 3.2 Armour

Armour must communicate protection and identity. Create distinct families rather than a universal fantasy plate set:
- Cloth and layered textile protection.
- Leather or hide components where appropriate.
- Metal scale, lamellar or segmented elements where supported by references.
- Mail or linked construction where appropriate.
- Shields, arm guards, bracers, greaves, helmets and protective head wraps.
- Ceremonial armour versus practical battlefield equipment.

Each piece needs plausible attachment, correct overlap and articulation, clearance around joints, material thickness, edge/fastening detail and a clear distinction between functional and ornamental parts. Do not make jewellery behave like armour. Prevent decorative protrusions from intersecting the character or weapon.

### 3.3 Weapons

Weapons are gameplay-critical assets. Geometry, grip, centre of mass, reach, collision shape and animation must agree.

Weapon families should match the combat design and cultural research. Potential families include bows, arrows, swords, spears, lances, axes, maces, shields and epic/supernatural weapons where the narrative calls for them.

For every weapon define:
- Reference and fictional interpretation.
- Length, grip position and approximate mass distribution.
- Blade/head geometry and edge profile.
- Handle, binding, pommel, guard and ornament.
- Material response and wear.
- Animation grip points and hand sockets.
- Collision proxy and swept-volume profile.
- Impact sound/material profile.
- Upgrade variants that preserve weapon identity.

An ornate appearance must never make construction or handling nonsensical.

### 3.4 Props

Categories:
- Domestic: vessels, baskets, storage, lamps, furniture, cooking tools.
- Military: weapon racks, shields, tents, standards, supply crates, carts.
- Courtly: seats, canopies, ceremonial vessels, carved screens, jewellery stands.
- Travel: packs, ropes, water containers, animal tack, carts and chariot components.
- Sacred/ritual: lamps, bells, offerings, altars and iconography, handled with cultural care.
- Environmental: stonework, timber, vegetation, rubble, water features and terrain dressing.

Every prop needs a role, construction logic, material specification and wear story.

---

## 4. Asset sourcing: reuse, adapt, create

### 4.1 Three-tier asset policy

| Tier | Asset type | Strategy |
|---|---|---|
| A — Neutral foundations | Rocks, trees, terrain, plain wood/stone, rope, generic baskets and containers | Reuse if quality and licence are suitable |
| B — Adaptable assets | Buildings, furniture, carts, walls, doors, cloth props, armour/weapon bases | Modify geometry, materials, silhouette and detailing |
| C — Hero assets | Main characters, signature weapons, major armour, chariots, iconic locations, divine objects | Bespoke production and close review |

A Western medieval asset can be a useful **base mesh**, but should not remain recognisably Western medieval if it conflicts with the world. A generic stone wall may be reusable; a European castle keep may need major redesign; a plain wooden cart may be adaptable; a recognisable knight helmet should not simply receive Indian ornament and be treated as culturally grounded.

### 4.2 Free/commercial-use sources

Licences change. Verify the exact asset page and licence at acquisition time and store a copy or snapshot of applicable terms.

| Source | Best use | Licence / caution |
|---|---|---|
| https://polyhaven.com/ | HDRIs, PBR textures, selected models | Site states assets are CC0 |
| https://ambientcg.com/ | PBR materials, surfaces, HDRIs, selected models | Site states downloadable assets are CC0 |
| https://quaternius.com/ | Modular props, low/mid-poly environment assets, prototyping | Current QAL permits commercial use/modification but prohibits standalone asset redistribution; check each pack |
| https://sketchfab.com/ | Reference discovery and selected downloadable models | Licence varies per model; verify individually |
| https://openverse.org/ | Reference image discovery | Check original source and licence |
| https://www.si.edu/openaccess | Cultural and historical visual research | Check rights statement per record |
| https://www.metmuseum.org/art/collection | Costume, arms, objects, sculpture and material references | Check Open Access/CC0 status per object |

Licence references:
- Poly Haven: https://polyhaven.com/license
- ambientCG: https://docs.ambientcg.com/license/
- Quaternius: https://quaternius.com/license

“Free to download” does not mean “free for commercial use.” A marketplace filter is not a substitute for checking the exact asset licence. Avoid ripped game content, unlicensed film/game extracts and assets with unclear ownership or provenance.

### 4.3 Asset intake manifest

Every acquired asset must have a record:

```json
{
  "asset_id": "env_stone_pillar_001",
  "display_name": "Carved stone pillar base",
  "source_url": "https://example.com/asset",
  "creator": "Creator name",
  "download_date": "YYYY-MM-DD",
  "license_name": "CC0 / CC-BY / QAL / other",
  "license_url": "https://example.com/license",
  "commercial_use": true,
  "modification_allowed": true,
  "attribution_required": false,
  "redistribution_restrictions": "Record restrictions",
  "source_files": ["source.blend"],
  "game_files": ["asset.glb"],
  "modifications": ["Changed silhouette", "Replaced materials"],
  "review_status": "approved"
}
```

Do not ship assets whose provenance is unknown.

---

## 5. Procedural asset production and AI-assisted DCC pipeline

The user should not need to operate Blender, Maya or Substance Painter. These tools may be run through automation, scripts or AI-assisted production. Output must still pass directed quality review.

### 5.1 Pipeline

1. Create an asset brief from the art bible.
2. Gather references and record their sources.
3. Choose a neutral base mesh or procedural construction.
4. Generate/modify geometry in Blender using Python and Geometry Nodes.
5. Apply project material presets and controlled variation.
6. Generate UVs and bake maps where needed.
7. Create collision proxies and attachment sockets.
8. Generate LODs.
9. Export GLB/glTF.
10. Run automated validation.
11. Render turntables and in-game-camera previews.
12. Review, revise and approve.
13. Add the asset and provenance to the manifest.

### 5.2 Good procedural candidates

Stone blocks, pillars, stairs, walls, timber beams, doors, fences, platforms, pots, baskets, crates, jars, lamps, weapon racks, simple shields, repeated carved trim, border patterns, rubble, vegetation clusters, rocks, ground scatter, chariot wheels and repeated mechanical components.

### 5.3 Poor procedural-only candidates

Hero faces and expressive bodies, main character clothing/armour, signature weapons, complex hands and grips, important chariots, iconic sacred objects and narrative landmarks. Procedural tools should accelerate construction, not replace artistic judgement.

### 5.4 Anti-generic quality gate

Reject/revise assets with impossible joins, random meaningless ornament, repeated identical damage, obvious tiling, noisy material overlays, incorrect scale, implausible thickness, intersecting parts, unreadable gameplay-distance detail, inconsistent cultural references, unclear licence, waxy surfaces or synthetic-looking materials.

### 5.5 Deliverables

- Editable source: `.blend` and procedural scripts where applicable.
- Runtime asset: `.glb`.
- Textures: source maps plus KTX2-compressed runtime textures where supported.
- Metadata: JSON manifest and validation report.
- Preview: turntable, material preview and in-game screenshot.
- Collision: simple collider or named collision meshes.
- LODs: clearly named and tested variants.

Blender's glTF exporter supports meshes, materials, textures, cameras, lights and extensions. Keep the runtime handoff glTF-first: https://docs.blender.org/manual/en/dev/addons/scene_gltf2.html

---

## 6. Characters, rigs and animation

### 6.1 Quality priorities

1. Strong readable silhouette.
2. Convincing anatomy and proportions.
3. Face and expression quality.
4. Garment and armour construction.
5. High-quality rig and deformation.
6. Weapon grip and contact accuracy.
7. Secondary motion.
8. Material and surface quality.

### 6.2 Character tiers

- **Hero:** bespoke face, body, clothing, armour, hair, rig, facial expressions, combat animation and secondary motion.
- **Elite:** shared high-quality base with distinct head, costume, armour, weapon and animation variation.
- **Common enemy/NPC:** modular body and clothing variants, shared rig and animation set.
- **Distant crowd:** simplified mesh, reduced animation update and lower material cost.

### 6.3 Combat integration

The combat system remains authoritative for contact and outcomes:
- Animation provides intended movement and presentation.
- Weapon collision follows the actual animated weapon path using swept collision.
- Contact resolution classifies clash, parry, bind, body hit, armour hit, shield contact or environmental impact.
- IK corrects hands, feet and weapon alignment.
- Procedural reactions adjust shoulders, torso, head and stance.
- Limited physics/secondary motion adds weight to cloth, hair, straps and loose equipment.

Do not let visual animation and gameplay collision drift apart. The weapon seen on screen must be the weapon path evaluated by combat.

### 6.4 Clipping prevention

Use equipment sockets, attachment rules, allowed-combination data, body-region masks, full animation-set testing, automated pose sweeps, corrective shapes and simplified cloth constraints. Test shoulder, elbow, hip, knee and weapon clearance—not only bind poses.

---

## 7. Environment art and world building

### 7.1 Construction layers

1. **Primary structure:** terrain, settlement layout, fortification, palace, temple, battlefield, forest or riverbank.
2. **Secondary structure:** walls, pillars, stairs, platforms, gates, roofs, verandas and bridges.
3. **Set dressing:** furniture, vessels, carts, banners, lamps, tools, supplies and ornaments.
4. **Surface detail:** carvings, cracks, dirt, moss, wear, cloth, trim and debris.
5. **Atmosphere:** wind, dust, smoke, fog, birds, insects, distant movement and ambience.

### 7.2 Indian epic environment vocabulary

Select a coherent regional and narrative vocabulary for each location. Potential references include royal/administrative compounds, fortified settlements, military camps, forest hermitages, river crossings and ghats, sacred spaces, market streets, craft areas, battlefields, chariot staging areas, palaces and ceremonial courtyards.

Do not combine architectural forms from unrelated regions and periods without a deliberate fictional rationale.

### 7.3 Gameplay integration

Surface type affects footsteps and movement feedback. Mud, sand, stone, grass and water should read differently. Obstacles influence positioning; cover affects line of sight; banners, foliage and loose objects react to wind and combat; props receive weapon impacts where appropriate. Lighting must preserve clear silhouettes and readable weapon paths.

### 7.4 First environment vertical slice

Build one polished, compact combat space before a large world: a courtyard or fortified compound, distinctive Indian-inspired architecture modules, controlled prop set, one strong landmark, one readable arena, daylight and an alternate lighting setup, distinct surfaces and environmental audio.

Planning estimates:
- 20–30 modular architecture pieces.
- 30–50 reusable props.
- 10–15 core material families.
- 10–20 vegetation variants.
- 3–5 hero props.
These are initial targets, not fixed quotas.

---

## 8. Materials, rendering and lighting

### 8.1 Material language

Use physically based materials with art-directed response. Core families: selected stone types, carved/polished stone, timber, bronze, copper, brass, iron, steel, gold, leather/hide, woven cotton, silk, clay, terracotta, ceramic, water, mud, sand and vegetation.

For each family define base-colour range, roughness, metallic response, normal/detail scale, edge wear, dirt/moisture behaviour, colour variation and texture-resolution tiers. Do not make all metal mirror-like or all cloth equally rough. Gold, bronze, iron and steel should respond differently; fabric should show weave and fold response without looking plastic.

### 8.2 Lighting

Use a coherent natural-light foundation:
- Directional sunlight as key.
- Sky/hemisphere contribution as fill.
- Environment reflections for material response.
- Local practical lights for lamps, fire and interiors.
- Fog and atmospheric perspective where appropriate.
- Contact and cast shadows with controlled budgets.

Both combatants and weapons must remain visible. Weapon edges and motion should read against backgrounds. Important attacks must not disappear in bloom, fog or backlighting. Sparks may illuminate nearby surfaces briefly. Dark areas must retain enough information for play.

### 8.3 Renderer strategy

Start with a stable Three.js WebGL path and establish repeatable visual/performance baselines. Evaluate `WebGPURenderer` and TSL as a planned renderer path, not a prerequisite for the first playable build. WebGPURenderer is designed as a modern renderer and can use a WebGL 2 backend fallback, but actual browser/device coverage must be tested.

References:
- https://threejs.org/manual/pages/webgpurenderer
- https://threejs.org/manual/pages/webgpu-postprocessing.html
- https://www.khronos.org/gltf/

---

## 9. VFX direction

### 9.1 Principle

VFX communicate physical events, supernatural events and gameplay state. They must not cover up weak animation or replace believable contact. Effects should be contact-position accurate, directional, material-aware, short, readable and scaled to impact strength.

### 9.2 Physical combat effects

Create event-specific effects:
- Weapon versus weapon: brief sparks, scrape, vibration and material-appropriate contact flash.
- Blade versus armour: sharper metallic contact and restrained sparks.
- Blunt weapon versus shield: heavier impact response, shield movement and low-frequency sound.
- Weapon versus body: restrained impact and character reaction.
- Weapon ground contact: dust, debris or sparks according to surface.
- Arrow impact: wood, shield, armour, earth or other surface-specific response.
- Movement: foot dust, grass displacement, cloth motion and occasional debris.

### 9.3 Mythic effects

Treat supernatural power as a separate visual grammar: clear source/direction, distinct palette and motion language per power family, controlled light emission, environmental response, readable anticipation, strong but brief release/impact and quiet aftermath.

Do not turn every attack into a particle explosion. Ordinary combat should remain grounded so extraordinary events feel extraordinary.

### 9.4 Technical implementation

Pool particles/effect objects; instance repeated particles; use GPU particles when profiling justifies them; use shader trails and distortion sparingly; trigger effects from combat events rather than arbitrary animation frames; select variants through surface profiles; provide quality tiers for particle count, transparency and screen-space effects.

---

## 10. Audio direction

### 10.1 Audio identity

Audio should create physical weight, cultural atmosphere and emotional context. Avoid generic fantasy sound packs as the entire identity.

Categories:
- Weapon handling and movement.
- Weapon-to-weapon and weapon-to-surface impacts.
- Armour, cloth and jewellery movement.
- Footsteps by surface.
- Character exertion, breath, pain, effort and recovery.
- Environment ambience, wildlife, wind, water, fire and settlement activity.
- Music and narrative themes.
- Mythic/supernatural sound design.
- UI and accessibility cues.

### 10.2 Combat audio events

The combat system should emit semantic events:

```ts
type CombatAudioEvent =
  | "weapon_contact"
  | "weapon_bind"
  | "parry_success"
  | "block_success"
  | "deflection"
  | "body_hit"
  | "armour_hit"
  | "shield_hit"
  | "stagger"
  | "weapon_ground_contact"
  | "projectile_release"
  | "projectile_impact"
  | "footstep"
  | "combatant_recovery";
```

Each event carries metadata: material pair, impact strength, weapon family, contact location, attacker/defender, world position, camera distance and combat intensity.

### 10.3 Layered impact design

A strong impact may combine transient attack, material/body resonance, low-frequency weight, character reaction, environmental response and optional space-dependent reverb. Avoid the same sample on every hit. Use curated variation and cooldown rules without randomising away material identity.

### 10.4 Spatial audio and sources

Howler.js provides a browser audio API with Web Audio support, caching, sound sprites and spatial audio features. It is a useful starting point; advanced occlusion/obstruction and custom mixing may need a project-specific layer.

- https://howlerjs.com/
- https://github.com/goldfire/howler.js
- https://sonniss.com/gameaudiogdc — review current bundle licence.
- https://freesound.org/ — review each recording's licence individually.

Record or commission signature weapon, cloth, voice and environment sounds where generic libraries are insufficient.

### 10.5 Mix priorities

1. Immediate combat threat and contact.
2. Character exertion and reaction.
3. Player feedback and interaction.
4. Environment.
5. Music.

Music supports tension and narrative, not masks combat information. Provide separate volume controls for master, music, effects, ambience and dialogue/voice.

---

## 11. Camera and presentation

The camera is a core readability system, not just a cinematic device:
- Keep player, opponent and relevant weapon paths visible.
- Avoid walls/props obscuring action.
- Use soft framing changes to preserve combat context.
- Support different reach profiles without detachment.
- Use subtle impact response; do not shake continuously.
- Avoid motion blur that hides fast weapon paths.
- Respect camera control and accessibility options.
- Provide camera collision, smoothing and sensible recovery.
- Make lock-on optional/contextual if testing supports it; do not force a permanent marker without evidence.

Cinematic framing belongs at authored story moments or safe transitions, not at the cost of moment-to-moment control.

---

## 12. UI/UX philosophy

### 12.1 Central rule

The player expresses **intent**. The game interprets context and resolves the appropriate action. Internal tactical turns, readiness, initiative, recovery windows and action scheduling do not mean the player should see a tactical spreadsheet or operate a large ability bar.

The UI should explain what the player can do now, what happened, what changed, what needs attention and how to learn controls. It should not expose every internal variable.

### 12.2 Combat UI: minimum viable information

Recommended default HUD:
- Player health.
- Stamina/exertion or chosen effort resource.
- Optional balance/poise indicator only if playtests prove it useful.
- Target identity/health only when useful.
- Weapon/ammunition state when relevant.
- Contextual action prompt only when the game needs to teach or clarify an interaction.
- Subtle off-screen threat cue only when actionable and not readable in-world.

Do not show by default: initiative values, internal turn order, startup/active/recovery timers, hidden opportunity windows, action queues, numerical enemy posture calculations, constant floating damage numbers or a permanent list of every response.

### 12.3 Small action vocabulary

Core inputs: attack/commit, defend/guard, evade, reposition/move, interact and one contextual special or weapon-specific action when justified.

Context changes interpretation:
- Defence may resolve as parry, block, deflection or retreating guard based on timing, weapon, range and position.
- An attack during valid opponent recovery may become a punish.
- A weapon bind may expose pressure, disengage or control.
- A ranged threat may make movement, cover or interception the meaningful response.

UI communicates the result; it does not require selecting every low-level animation.

### 12.4 Feedback language

Animation communicates weight, commitment and recovery. Audio confirms contact, success, failure and threat. Camera supports focus without hiding action. Small contextual text/icon appears only when it resolves ambiguity. Visual emphasis is reserved for meaningful events.

Avoid colour-only communication; pair colour with shape, icon, animation, text or sound.

---

## 13. Missing UI/UX systems — complete game interface checklist

A minimal combat HUD is not a complete game UI. These systems must be designed before UI production is considered complete.

### 13.1 Information architecture and navigation

Define a hierarchy:
- Main menu.
- Continue / New Game / Load Game.
- Settings.
- Character and equipment.
- Skills and progression.
- Inventory.
- Journal / quests / objectives.
- Map and navigation.
- Dialogue and interaction.
- Save/load and checkpoints.
- Pause menu.
- Credits and legal notices.

Use progressive disclosure and context-specific entry points; do not expose every screen at once.

### 13.2 Onboarding and teaching

Required: first-time control introduction, contextual prompts for unfamiliar interactions, safe practice space or low-risk encounter, clear teaching of defence/parry/evade/reach/recovery through play, replayable tutorial, ability to disable repeated hints. Do not dump the entire combat system in one screen.

### 13.3 Equipment, inventory and progression

Required screens:
- Character paper-doll or clear equipment comparison.
- Weapon/armour comparison with meaningful attributes.
- Item details and readable descriptions.
- Upgrade/crafting flow if included.
- Skill tree/progression map with restrained branching.
- Clear distinction between passive improvements and new player actions.
- Confirmation for irreversible actions.
- Equipment preview with clipping checks.

Do not turn progression into dozens of combat buttons. Prefer deeper capabilities, contextual options, weapon mastery and efficiency.

### 13.4 Dialogue and narrative UX

Provide readable dialogue layout, speaker identity/expression, subtitle timing and labels, concise meaningful choices, consequence indication where intended, skip/pause/replay where appropriate, dialogue log and voice/text language settings. Avoid wheels with many nearly identical choices.

### 13.5 World navigation and objectives

Required: map appropriate to world scale, current objective/next-step clarity, quest/journal history, optional navigation aids, clear interaction affordances and distinction between story-critical, optional and discovered content. Avoid a permanent compass full of icons unless needed.

### 13.6 Save, load, pause and failure states

Required: reliable save/load UX, unobtrusive autosave feedback, save slots if supported, checkpoint/death/retry flow, pause/resume, quit confirmation where progress may be lost, loading screen with progress or useful world information when available, and error/recovery states for failed or corrupted saves.

### 13.7 Accessibility and input UX

Core requirement, not late polish:
- Keyboard/mouse and controller navigation where supported.
- Rebindable controls.
- Sensitivity and inversion.
- Hold/toggle alternatives where feasible.
- Adjustable subtitles, size, background and speaker labels.
- UI scale and safe-area handling.
- Colour-vision-safe indicators.
- Text/background contrast.
- Reduced camera shake.
- Motion blur toggle.
- Reduced flashes and intense screen effects.
- Audio sliders and mono option where practical.
- Clear keyboard/controller focus.
- Prompts that reflect the active device.
- Pause options for players needing more time.
- Simplified/remappable controls where design permits.

Test accessibility in combat, menus, dialogue and transitions.

### 13.8 UX states and edge cases

Every interactive screen needs default, hover/focus, selected, disabled, loading, empty, error, confirmation and success states, plus controller/keyboard navigation, small viewport/low resolution and localised long-text handling. Do not design only the ideal screenshot.

### 13.9 UI visual system

Create a UI art bible for typography, hierarchy, icon language, spacing/grid, panel/card treatments, borders/ornament, colour, motion/transitions, sound feedback, focus/selection, tooltip/prompt rules and localisation expansion.

The UI may draw from Indian manuscript, inscription, textile-border, metalwork or architectural references, but must remain legible and contemporary in interaction. Do not make every panel an ornate antique scroll.

### 13.10 UI acceptance criteria

- Player identifies a useful next action without a manual.
- No permanent HUD element exists without a clear gameplay purpose.
- Important threats are never hidden by UI.
- Text is readable at target resolution and scale.
- All actions are reachable through supported input methods.
- Every screen has empty, error and focus states.
- Controller and keyboard navigation are consistent.
- Hidden tactical machinery remains hidden unless an advanced-information option is later justified.
- Playtesters can explain a parry, block, hit or stagger without numeric telemetry.

---

## 14. Post-processing

Use post-processing to unify the image, not disguise weak assets.

Recommended baseline: correct tone mapping/output colour space, restrained colour grading, ambient occlusion/contact shading where affordable, suitable anti-aliasing, subtle bloom for emissive/supernatural events, optional depth of field for authored scenes (not persistent combat), optional motion blur only if weapon readability survives, minimal vignette/grain and no persistent chromatic aberration.

Use the renderer's native pipeline where stable. Three.js WebGPU has a node-based post-processing pipeline with opportunities to combine effects; keep pass count and memory cost controlled.

- https://threejs.org/manual/pages/webgpu-postprocessing.html
- https://github.com/pmndrs/postprocessing (WebGL-based alternative; verify compatibility with selected Three.js version)

---

## 15. Optimization and performance strategy

### 15.1 Target definition

Set a measurable desktop baseline before scaling content:
- Initial target: 60 FPS at chosen baseline resolution/hardware.
- Stable frame pacing during representative combat.
- 90 FPS as an optional later target, not a reason to compromise the first slice.
- Scalable quality levels for weaker hardware.
- No essential combat-readability feature removed at low quality.

Document baseline GPU/CPU, browser and resolution before making performance claims.

### 15.2 Rendering optimization

Reuse materials/textures; instance repeated props and vegetation; merge static geometry where appropriate; use frustum culling and spatial partitioning; add occlusion culling when profiling justifies it; use LODs and distant impostors; limit real-time shadow casters; control shadow distance/resolution; avoid transparent overdraw; pool particles; avoid unnecessary full-screen passes; use compressed textures/mipmaps; stream large environments.

### 15.3 Asset optimization

- glTF/GLB runtime format.
- Meshopt compression where appropriate.
- KTX2/Basis Universal for GPU-friendly texture delivery.
- Correct texture dimensions and mipmaps.
- Mesh/material LODs.
- Remove unused attributes and hidden geometry.
- Simplified collision meshes.
- Polygon/texture budgets by asset tier.
- Validate draw calls, material count and memory cost.

References:
- https://www.khronos.org/gltf/
- https://www.khronos.org/ktx/
- https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md

### 15.4 Animation and combat optimization

Reduce update frequency for distant characters; use animation LODs; skip full IK off-screen; keep combat collision independent of render FPS; use swept weapon collision at stable simulation rate; pool transient objects; limit simultaneous high-cost ragdolls/physics; use simplified collision proxies; keep gameplay-critical combatants at high update fidelity.

### 15.5 Physics and workers

Rapier is a candidate for rigid-body collision, joints, contact events and selected physics needs. Do not make every prop fully simulated: https://www.rapier.rs/docs/

Use Web Workers/Comlink for background tasks such as asset processing, procedural generation, pathfinding or non-critical calculations. Keep latency-sensitive combat decisions on a predictable simulation path.

### 15.6 Performance telemetry

Track CPU/GPU frame time, draw calls, triangles/visible objects, texture memory, shadow cost, transparent overdraw, particle count, animation update cost, physics step time, streaming cost, long tasks and garbage collection. Profile real encounters, not empty scenes.

### 15.7 Quality profiles

| Setting | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Shadows | Reduced distance/resolution | Moderate | High | Highest tested |
| AO | Off/low | Low | Medium | High |
| Effects | Reduced particles | Standard | Full | Full + selected extras |
| Vegetation | Low density | Medium | High | Highest tested |
| LOD | Earlier | Balanced | Later | Latest |
| Post-processing | Minimal | Core | Full restrained stack | Highest tested |
| Texture resolution | Lower mips | Standard | High | Highest supported |

Keep combat hit feedback, weapon visibility, threat cues and essential animation quality consistent across profiles.

---

## 16. Recommended Three.js production stack

| Area | Candidate | Role / notes |
|---|---|---|
| Runtime renderer | Three.js | Scene, materials, cameras, animation, rendering |
| Physics | Rapier | Rigid bodies, contacts, joints, selected interactions |
| Asset format | glTF 2.0 / GLB | Runtime interchange |
| Texture compression | KTX2 / Basis Universal | Reduce transfer and GPU memory |
| Mesh compression | Meshopt | Reduce geometry transfer |
| Post-processing | Three.js native pipeline or pmndrs | Choose by renderer/version |
| Audio | Web Audio API + Howler.js | Playback, mixing, sprites, spatial audio |
| BVH | three-mesh-bvh | Accelerated mesh/ray queries where needed |
| DCC automation | Blender Python + Geometry Nodes | Procedural modelling, batch processing, export |
| Debug UI | lil-gui or custom panels | Developer-only controls |
| Profiling | stats.js + browser tools | Frame/bottleneck analysis |
| Worker orchestration | Web Workers / Comlink | Background tasks |

Pin versions and test the pipeline against the selected Three.js release before broad adoption.

---

## 17. Production workflow and ownership

The user acts as creative director and final approver. AI-assisted tools and automation can handle research, briefs, procedural construction, conversion, validation and implementation.

**Automatable:** reference categorisation, licence manifest preparation, procedural props, batch materials, UV/export automation, LOD generation, collision proxies, turntables, GLB validation, texture compression, audio trimming/metadata, UI scaffolding and performance reports.

**Requires deliberate art direction:** cultural interpretation, hero identity, costume silhouette/garment logic, weapon identity/handling, important architecture, narrative symbolism, final material/lighting judgement, UI hierarchy and final approval.

Automation can create candidates; it cannot decide cultural authenticity or final visual quality without review.

Every asset passes:
1. Cultural/reference review.
2. Silhouette review.
3. Construction and scale review.
4. Material review.
5. Rig/animation or interaction review.
6. Performance review.
7. Licence/provenance review.
8. In-game camera review.

---

## 18. Vertical-slice roadmap

### Phase 1 — Art bible and rendering foundation
Deliver cultural reference dossiers for the first region/faction, palette/materials, character silhouette rules, clothing/armour/weapon rules, architecture rules, lighting baseline, UI visual system and renderer/performance baseline.

**Exit:** coherent art direction that guides production without improvising every asset.

### Phase 2 — Hero character and weapon
Deliver one player hero, one enemy archetype, one hero weapon and one contrasting weapon, rig/animation test, cloth/armour clipping validation, weapon contact and impact presentation.

**Exit:** character and weapon remain credible through combat animations.

### Phase 3 — Combat presentation
Deliver clash/parry/block/deflection/body-hit VFX, combat audio events, character reactions, camera behaviour and minimal combat HUD.

**Exit:** players read exchanges through animation, sound and limited UI.

### Phase 4 — Environment vertical slice
Deliver one polished arena, modular architecture, prop kit, material library, lighting/atmosphere and environmental audio.

**Exit:** coherent Indian epic identity; no obvious generic medieval mismatch in prominent assets.

### Phase 5 — Full UI/UX foundation
Deliver main menu/navigation, pause/save/load, combat HUD, inventory/equipment, progression, dialogue/subtitles, journal/map/objectives, settings/accessibility and controller/keyboard focus states.

**Exit:** complete flows are usable, not merely attractive.

### Phase 6 — Optimization and scale-up
Deliver LODs/compression, quality profiles, telemetry, scene budgets, animation/VFX scaling and browser/device test matrix.

**Exit:** target frame rate holds in representative encounters and quality degrades gracefully.

---

## 19. First production milestone: one complete duel

The first acceptance benchmark is one fully polished encounter, not a large quantity of unfinished assets.

**Content:** one player, one light enemy, one heavy enemy, two contrasting weapon families, one culturally grounded arena, a small prop set, core combat VFX/audio, minimal contextual HUD and basic pause/settings/input support.

**Visual acceptance**
- Credible anatomy and silhouette.
- Plausible clothing/armour without visible clipping.
- Believable weapon scale and handling.
- Coherent material response to light.
- Environment communicates selected cultural and regional identity.
- No prominent placeholder or generic Western medieval mismatch.

**Combat presentation acceptance**
- Weapon paths and contact effects agree.
- Parry, block, bind, hit and miss are distinguishable.
- Reactions communicate weight.
- Audio reinforces contact and material.
- VFX do not obscure threats or weapon paths.

**UX acceptance**
- Small, learnable input vocabulary.
- Minimal HUD.
- Hidden turn/action machinery remains hidden.
- Important feedback is clear without permanent prompts.
- Controls/accessibility options are discoverable.

**Performance acceptance**
- 60 FPS target on defined baseline at chosen resolution.
- No severe spikes during normal combat.
- Stable memory use.
- Effects/shadows scale down without losing combat readability.

---

## 20. Decisions established

1. Grounded cinematic realism with selective mythic stylisation.
2. Indian epic and regional material-culture references are the primary visual foundation.
3. Western/free asset libraries are acceptable as neutral base geometry/materials, not as final cultural identity.
4. Culturally specific visible assets pass reference and art-direction review.
5. Hero characters, signature weapons, major armour, chariots and landmarks receive bespoke attention.
6. Procedural production is preferred for repeatable props, architecture modules and controlled variants.
7. Blender/DCC tools may be operated through automation; the user need not use them directly.
8. Asset provenance and commercial licence are mandatory metadata.
9. Combat presentation is event-driven and physically grounded.
10. Player-facing UI remains minimal and contextual.
11. Full game UI includes navigation, onboarding, equipment, progression, dialogue, map/journal, save/load, settings and accessibility.
12. Performance is measured from the first vertical slice.
13. First benchmark is one complete polished duel in a culturally grounded environment.

---

## 21. Open decisions

Do not guess these:
- Which epic is the primary narrative focus, or whether the game spans both.
- Which regional visual traditions define the first kingdom/faction.
- Intended fictional/historical technology level.
- Degree of supernatural visual intensity.
- Target hardware and browser matrix.
- Desktop-only or mobile support.
- Controller support requirements.
- Final camera and lock-on behaviour.
- Accessibility scope and localisation languages.
- Content rating.
- Whether crafting, dialogue consequence systems and a large inventory are in scope.

Resolve these before producing large quantities of region-specific assets.

---

## 22. Reference library

**Indian material culture**
- Government Museum Chennai — Textiles and Textile Blocks: https://govtmuseumchennai.org/uploads/topics/16529643277286.pdf
- National Museum of India — Arms and Armour brochure: https://nationalmuseumindia.gov.in/assets/pdf/English-e-brochures-new.pdf
- Ministry of Culture — National Museum collections overview: https://www.culture.gov.in/files/inline-documents/NationalMesuemDelhi_12_09_2018.pdf
- Census of India — Handlooms in Madras State: https://censusindia.gov.in/nada/index.php/catalog/30931/download/34112/19100_1961.pdf
- World History Encyclopedia — Ancient Indian Warfare: https://www.worldhistory.org/Indian_Warfare/
- Ancient Indian weapons: literature, art and archaeological contexts: https://doi.org/10.1080/17416124.2025.2543216

**Free/commercial assets**
- Poly Haven: https://polyhaven.com/ · Licence: https://polyhaven.com/license
- ambientCG: https://ambientcg.com/ · Licence: https://docs.ambientcg.com/license/
- Quaternius: https://quaternius.com/ · Licence: https://quaternius.com/license
- Sketchfab: https://sketchfab.com/
- Smithsonian Open Access: https://www.si.edu/openaccess
- The Met Collection: https://www.metmuseum.org/art/collection

**Runtime and pipeline**
- Three.js WebGPURenderer: https://threejs.org/manual/pages/webgpurenderer
- Three.js WebGPU post-processing: https://threejs.org/manual/pages/webgpu-postprocessing.html
- Khronos glTF: https://www.khronos.org/gltf/
- Khronos KTX: https://www.khronos.org/ktx/
- KTX Artist Guide: https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md
- Rapier: https://www.rapier.rs/docs/
- Howler.js: https://howlerjs.com/
- pmndrs postprocessing: https://github.com/pmndrs/postprocessing
- Blender glTF export docs: https://docs.blender.org/manual/en/dev/addons/scene_gltf2.html
- Blender Studio shading workflow: https://studio.blender.org/tools/pipeline-overview/asset-creation/shading

---

**End of document.**
