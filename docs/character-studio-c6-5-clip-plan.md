# C6.5 clip plan — combat motion, traversal and presentation timing

**Status:** approved by the owner (2026-11-28): include every available clip, then keep or drop each one after a quality review in the Studio. As of batch 9 (2026-12-02) the 41 UAL clips are baked and playing in the Studio and the feint is built at runtime; the seven Kevin C6.5 clips bake in CI from batch 10 (`c65-kevin-bake.yml`) and are committed after review. The keep/drop table is in the [C6.5 review](character-studio-c6-5-implementation-review.md#keepdrop-review).

## Sources (verified 2026-11-28)

| Source | File | SHA-256 | Notes |
|---|---|---|---|
| Quaternius UAL1 Standard (CC0) | `UAL1-Standard.zip` (15,904,933 bytes) | `cc73fc4e…a537724` | GLB `UAL1_Standard.glb` `69591853…4ed67997`, matches the pinned hash |
| Quaternius UAL2 Standard (CC0) | `Universal_Animation_Library_2[Standard].zip` (18,735,003 bytes) | `4008ea20…68e95f2a68` | Matches the C6 source audit. GLB `UAL2_Standard.glb` `8cee20ab…dd2803eccc54f52137a7d54d7ab88a8` (new record) |
| Kevin Iglesias FREE packs | `assets/*.zip` in the repo | Pinned in `kevin-free-combat-references-v1.json` | Seven clips marked C6.5; baked in CI by `c65-kevin-bake.yml` into `library/combat-actions/` |

UAL2 uses the same 67-node mannequin skeleton as UAL1 (node names identical), so the existing UAL1 extractor and `UAL1SkeletonAdapter` are reused. UAL2 needs a source catalog and a `THIRD_PARTY_NOTICES.md` entry only.

`Sword_Heavy_Combo` was measured for two-handed use: the hands never come closer than 0.32 m (median 0.92 m), so it is one-handed. Two-handed and polearm attacks stay deferred (owner rule: no substitutes when no authored clip exists).

## Clip list

Product IDs follow `category.subject[.variant]`. Labels never name a vendor. Asset IDs are the baked file names.

### Attacks — `library/actions/` (UAL) and `library/combat/` (Kevin)

| Product ID | Label | Asset ID | Source |
|---|---|---|---|
| `attack.sword.strike` | Sword · strike | `melee-attack-1h-right` | Kevin `Attack1H01_R` |
| `attack.sword.slash` | Sword · slash | `ual1-sword-attack` | UAL1 `Sword_Attack` |
| `attack.sword.light-a` | Sword · light 1 | `ual2-sword-regular-a` | UAL2 `Sword_Regular_A` |
| `attack.sword.light-a.recover` | Sword · light 1 recover | `ual2-sword-regular-a-rec` | UAL2 `Sword_Regular_A_Rec` |
| `attack.sword.light-b` | Sword · light 2 | `ual2-sword-regular-b` | UAL2 `Sword_Regular_B` |
| `attack.sword.light-b.recover` | Sword · light 2 recover | `ual2-sword-regular-b-rec` | UAL2 `Sword_Regular_B_Rec` |
| `attack.sword.light-c` | Sword · light 3 | `ual2-sword-regular-c` | UAL2 `Sword_Regular_C` |
| `attack.sword.rapid` | Sword · rapid combo | `ual2-sword-regular-combo` | UAL2 `Sword_Regular_Combo` |
| `attack.sword.heavy` | Sword · heavy combo | `ual2-sword-heavy-combo` | UAL2 `Sword_Heavy_Combo` |
| `attack.shield.bash` | Shield · bash | `melee-attack-shield` | Kevin `AttackShield01` |
| `attack.shield.strike` | Shield · strike | `ual2-shield-oneshot` | UAL2 `Shield_OneShot` |
| `attack.unarmed.jab` | Unarmed · jab | `ual1-punch-jab` | UAL1 `Punch_Jab` |
| `attack.unarmed.cross` | Unarmed · cross | `ual1-punch-cross` | UAL1 `Punch_Cross` |
| `attack.unarmed.hook` | Unarmed · hook | `ual2-melee-hook` | UAL2 `Melee_Hook` |
| `attack.unarmed.hook.recover` | Unarmed · hook recover | `ual2-melee-hook-rec` | UAL2 `Melee_Hook_Rec` |
| `attack.sword.feint` | Sword · feint | `ual2-sword-regular-a-feint` (runtime) | Wind-up of `attack.sword.light-a` to 80% of the way to its `strike` marker, then eased over 0.35 s into the first frame of the authored Sword · ready stance, with the feet grounded over the return. Built from authored clips, not posed (`StudioFeint`). |

### Defence — `library/actions/`

| Product ID | Label | Asset ID | Source |
|---|---|---|---|
| `defend.sword.block` | Sword · block | `ual2-sword-block` | UAL2 `Sword_Block` |
| `defend.shield.guard` | Shield · guard | `ual2-idle-shield-loop` | UAL2 `Idle_Shield_Loop` |
| `defend.shield.break` | Shield · guard broken | `ual2-idle-shield-break` | UAL2 `Idle_Shield_Break` |

### Dodges — `library/locomotion/traversal/` (new folder)

| Product ID | Label | Asset ID | Source |
|---|---|---|---|
| `dodge.roll.forward` | Roll · forward | `ual1-roll` | UAL1 `Roll` |
| `dodge.dash.sword` | Dash · sword | `ual2-sword-dash` | UAL2 `Sword_Dash` |
| `dodge.dash.shield` | Dash · shield | `ual2-shield-dash` | UAL2 `Shield_Dash` |

### Jumps, slide, crouch and climb — `library/locomotion/traversal/`

| Product ID | Label | Asset ID | Source |
|---|---|---|---|
| `move.jump.start` | Jump · take-off | `ual1-jump-start` | UAL1 `Jump_Start` |
| `move.jump.air` | Jump · in air | `ual1-jump-loop` | UAL1 `Jump_Loop` |
| `move.jump.land` | Jump · land | `ual1-jump-land` | UAL1 `Jump_Land` |
| `move.jump.athletic.start` | Athletic jump · take-off | `ual2-ninjajump-start` | UAL2 `NinjaJump_Start` |
| `move.jump.athletic.air` | Athletic jump · in air | `ual2-ninjajump-idle-loop` | UAL2 `NinjaJump_Idle_Loop` |
| `move.jump.athletic.land` | Athletic jump · land | `ual2-ninjajump-land` | UAL2 `NinjaJump_Land` |
| `move.slide.start` | Slide · start | `ual2-slide-start` | UAL2 `Slide_Start` |
| `move.slide.loop` | Slide | `ual2-slide-loop` | UAL2 `Slide_Loop` |
| `move.slide.exit` | Slide · exit | `ual2-slide-exit` | UAL2 `Slide_Exit` |
| `move.crouch.idle` | Crouch | `ual1-crouch-idle-loop` | UAL1 `Crouch_Idle_Loop` |
| `move.crouch.forward` | Crouch · move | `ual1-crouch-fwd-loop` | UAL1 `Crouch_Fwd_Loop` |
| `move.climb.ledge` | Climb · 1 m ledge | `ual2-climbup-1m` | UAL2 `ClimbUp_1m` |

### Reactions — `library/actions/`

| Product ID | Label | Asset ID | Source |
|---|---|---|---|
| `react.hit.chest` | Hit · chest | `ual1-hit-chest` | UAL1 `Hit_Chest` |
| `react.hit.head` | Hit · head | `ual1-hit-head` | UAL1 `Hit_Head` |
| `react.hit.knockback` | Hit · knockback | `ual2-hit-knockback` | UAL2 `Hit_Knockback` |
| `react.recover.get-up` | Get up | `ual2-laytoidle` | UAL2 `LayToIdle` |
| `react.death` | Death | `ual1-death01` | UAL1 `Death01` |

### Bow, throws and spells — `library/actions/` (UAL) and `library/combat/` (Kevin)

| Product ID | Label | Asset ID | Source |
|---|---|---|---|
| ~~`bow.draw.load`~~ | ~~Bow · draw~~ | removed (batch 17) | replaced by Bow · arrow from quiver |
| `bow.release` | Bow · release | `archer-bow-shot-release` | Kevin `BowShot01 - Release` |
| `throw.spear.release` | Spear · throw | `throwing-spear-release` | Kevin `ThrowSpear01_R` |
| `throw.axe.release` | Axe · throw | `throwing-weapon-release` | Kevin `ThrowWeapon01_R` |
| `throw.spear.release.left` | Spear · throw · left hand | `throwing-spear-release-mirrored` | Baked mirror of `ThrowSpear01_R` (batch 20) |
| `throw.axe.release.left` | Axe · throw · left hand | `throwing-weapon-release-mirrored` | Baked mirror of `ThrowWeapon01_R` (batch 20) |
| `throw.overhand` | Throw · overhand | `ual2-overhandthrow` | UAL2 `OverhandThrow` |
| `spell.cast.one-hand` | Spell · one-hand cast | `spellcasting-directional-right-cast` | Kevin `MagicAttackDirect1H01_R - Cast` |
| `spell.simple.enter` | Simple spell · raise | `ual1-spell-simple-enter` | UAL1 `Spell_Simple_Enter` |
| `spell.simple.hold` | Simple spell · hold | `ual1-spell-simple-idle-loop` | UAL1 `Spell_Simple_Idle_Loop` |
| `spell.simple.cast` | Simple spell · cast | `ual1-spell-simple-shoot` | UAL1 `Spell_Simple_Shoot` |
| `spell.simple.exit` | Simple spell · lower | `ual1-spell-simple-exit` | UAL1 `Spell_Simple_Exit` |

Total: 49 entries (48 baked clips plus the runtime feint).

## Presentation timing markers

Each clip's manifest entry gains an `events` list: `{ "kind": <kind>, "at": <0..1 of clip length> }`. Markers are presentation hints for the Studio preview and, in C6.6, for syncing effects. They never decide hits, blocks or reaction windows; combat authority, AI, projectiles and replays stay unchanged.

| Kind | Used by |
|---|---|
| `windup` | attacks, throws, casts: start of the wind-up |
| `strike` | attacks: the moment of contact |
| `release` | bow, throws, spell casts: projectile leaves |
| `recover` | attacks and casts: back to a cancellable stance |
| `guard-on` / `guard-off` | block, shield guard |
| `takeoff` / `land` | jumps, rolls, dashes, slides, climb |
| `impact` | hit reactions, knockback: the hit lands |

Markers are authored once per clip from the source keys (velocity peaks and contact frames), checked visually in the Studio timeline, and tested: every marker inside 0..1, in kind order, and required kinds present per category.

## Decisions (owner, 2026-11-28)

1. Include everything that exists: crouch, slide, climb and the unarmed jab, cross and hook are in.
2. Sideways dodge: the character turns toward the dodge direction and plays `dodge.roll.forward` (no true side roll exists).
3. The new `library/locomotion/traversal/` folder is approved. UAL action clips go in a new `library/actions/` folder rather than `library/combat/`, whose manifest uses the Kevin pack format; Kevin C6.5 clips stay in `library/combat/`.
4. **Quality review decides what ships:** every baked clip is reviewed in the Studio (default and tall bodies, the targeted Chromium images and the Netlify preview). Each gets *keep* or *drop*, recorded in the C6.5 review doc; dropped clips leave the catalog and Studio chips but their source catalog entries stay for traceability.

## Deferred past C6.5

Dual wielding, two-handed and polearm attacks and parries, side and back steps, side and back rolls, directional and running jumps, directional hit reactions. UAL pistol, farming, zombie, sitting, swimming, driving and dance clips are out of scope.

## Baking rules (owner-approved 2026-11-28)

- **Playback:** each clip is `loop` or `once`. Only loops get the closed-loop check; one-shots keep their authored last frame.
- **Root:** every C6.5 UAL clip uses `root: "trajectory"`: no pelvis offset track (`rootMotion: "locked"`); the full hip path (up/down, sideways, forward, turn) is stored in the clip's reference-only `rootTrajectory`, converted with the pelvis frame conversion. The 0.35 m pelvis limit stays for stances and foot grounding. The Studio will show the vertical and sideways part as a visual whole-body offset (limit 1.0 m) with foot grounding off; forward travel is kept for C6.6 gameplay and never moves the actor in the Studio.
- **Measured pelvis travel** (from t=0): death and getting up 0.83 m, slide start/exit 0.78 m, roll 0.64 m, knockback 0.57 m, jump land 0.45–0.50 m, dashes and heavy combo 0.38–0.40 m; most attacks, block, crouch, hits and spells 0.25 m or less.

## Delivery

1. Done (batch 3): combined UAL1+UAL2 selection and source (`ual-c65-selection-v1.json`, `ual-c65-actions-v1.json`, extracted offline; float32-exact, 10.7 MB), UAL2 notice, baker support, and the `c65-ual-bake.yml` workflow publishing to `ci/c65-ual-bake`.
2. Done (batches 3–4): baked folders committed with `animation:verify` coverage; Studio playback of trajectory clips (rest-relative hip path, scaled per body), catalog entries, glossary and chips. (Kevin C6.5 clips: see step 6.)
3. Done (batch 5): timing markers authored in `c65-clip-events-v1.json`, copied into the manifests by the baker, tested, and shown as Studio timeline ticks.
4. Done (batch 9): feint built at runtime; the targeted Chromium check can render full-body clips (`fullBodyClips` in `e2e/chromium-targets.json`).
5. Done (batch 9): first targeted Chromium images of the full-body clips (run 46718785228).
6. Batch 10: the Kevin baker gains `--stage C6.5`: the seven action clips play once over the whole body, with no pelvis translation track and the hip path (root travel included) as the reference-only `rootTrajectory`; timing markers are measured from source hand speed relative to the hips (wind-up at 10% of peak, strike/release at the fastest interval, recover under 15% after it; bow draw marks only the wind-up). `c65-kevin-bake.yml` bakes them from the zips in `assets/` into `library/combat-actions/` and publishes to `ci/c65-kevin-bake`; they are committed after review. The Studio plays them as full-body clips (no spine/neck bend sharing: the Kevin rig maps its spine one to one).
7. Done (batch 10c): the reviewed Kevin bake is committed to `library/combat-actions/` with hash and marker tests.
8. Next: the owner keep/drop review (including the bow release marker), then C6.5 closes into C6.6.
