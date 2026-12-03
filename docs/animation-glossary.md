# Animation glossary and naming

## Terms

- **Clip**: a baked, time-sampled motion on the 49-joint canonical rig, stored as one `*.clip.json` file. A clip either loops (walk, idle) or plays once (turn, enter, exit).
- **Pose**: a single held body configuration. In the Studio it is either a clip frozen at one time, a procedural pose (weapon-ready, developer references), or a static body pose from the Body pose list.
- **Layer**: a clip or pose applied over part of the body through a mask, with a weight. The Studio stacks **Base** (full-body locomotion or idle), **Stance** (upper body, for example `throw.spear.ready`), **Prop** (held object that follows the stance clip) and **Face** (expression).
- **Transition**: a timed blend from one clip or pose to another, for example `idle.stand` → `move.walk.forward`, or between gaits and directions in the movement mixer.
- **Library**: a set of clips retargeted from one source rig family. Trilok has a **primary** library (Kevin Iglesias packs), an **alt** library (Quaternius UAL1) and the **full-body action** clips (Quaternius UAL1 and UAL2). Credits are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), not in names or labels.

## Two kinds of ID

| | Example | Where used | Can change? |
|---|---|---|---|
| **Product ID** | `throw.spear.ready` | Studio, game code, docs, diagnostics, URLs | Yes, through the alias table |
| **Asset ID** | `throwing-spear-hold` | Clip file name, the `id` inside the clip, manifest SHA-256 records | Only with a rebake |

Product IDs follow `category.subject[.variant]`. Categories: `idle`, `move`, `turn`, `melee`, `bow`, `spell`, `throw`, `attack`, `defend`, `dodge`, `react`. Labels are short and human: "Spear · ready to throw", "Bow · full draw hold", "Walk · strafe left".

The single source of truth is `apps/web/src/studio/StudioAnimationCatalog.ts`. Every Studio entry point (`loadBakedStudioAnimation`, `setPrivateUpperClip`, combat preset resolution) accepts a product ID, an asset ID or an alias. Old IDs such as `human-run` stay in `ANIMATION_ID_ALIASES`. `tests/animation-catalog.test.ts` fails if a bundled clip has no catalog entry or a label names a vendor or phase.

## Asset layout

```
assets/animations/
  sources/                      source inventories and extraction data
  library/
    locomotion/base/            primary idle, walk, run loops
    locomotion/directional/     primary eight-way walk/run/sprint, idles, turns
    locomotion/alt/             alt-library idle, walk, jog, sprint
    locomotion/traversal/       dodges, jumps, slides, crouch, climb (full-body)
    actions/                    attacks, blocks, hit reactions, death, casts (full-body)
    combat-actions/             sword strike, shield bash, bow draw/release, throws, cast (full-body)
    combat/                     melee, bow, spell and throw stances
    props/                      throwing prop meshes and attachment profile
```

Each folder keeps its own `manifest.json` (hashes, provenance) and `profile.json` (rig calibration) where it has one.

## Not renamed on purpose

- **Asset IDs** stay as they are, so manifest hashes and rebake comparisons keep working.
- **Source-rig code** (`KevinHumanoidSkeletonAdapter`, `bake-c64-kevin.mjs`, `scripts/lib/kevin-*`) parses that vendor's FBX rig. The name describes the input format.
- **Test file names** keep their phase prefixes as history. New tests use descriptive names.

## Studio Pose workspace

- **Modes:** *Pose* holds one frame (no playback bar). *Animate* is the full layer stack. *Transition* adds the stance A → B tester and keeps the base motion card for gait and direction blends.
- **Layer stack:** 1 Base (body motion, or a static body pose), 2 Stance (upper-body clip, source and weight), 3 Prop (picked automatically by the stance clip; change it here to inspect fit), 4 Face. Bow stance clips also set the bow stage: idles hold the bow at rest, "Bow · full draw hold" uses full draw with a nocked arrow. A body that cannot reach full draw steps down to a nocked, then a resting bow; the bow never disappears.
- **Chips** filter the base list (Idle, Move, Attack, Defend, Dodge, React, Bow, Spell, Throw, Alt set) and the stance list (Melee, Bow, Spell, Throw).
- **Full-body actions** (attacks, blocks, dodges, jumps, hit reactions, death) are base motions that own every joint: no stance or weapon-arm layer goes over them, and picking a stance switches the base back to idle. One-shot clips stop on their last frame. Their hip path moves the whole rendered body up, down and sideways, scaled to the body's leg length and bounded at 1.0 m (or 1.15 × the body's hip height when that is larger); forward travel is left for gameplay. Add `?trajectory-offset=off` to see them at standing height.
- **Feint** (`attack.sword.feint`): built in the Studio from authored clips, not baked or posed. Sword · light 1's wind-up plays 80% of the way to its strike marker, then the body eases over 0.35 s into the Sword · ready stance, with the feet grounded as it settles.
- **Bow in action clips:** during Bow · arrow from quiver and Bow · release the bow is fitted to the clip's own hands each frame: it points along the arrow line from the draw fingers through the arrow rest, the string follows the fingers, the arrow (lengthened to match a long draw) shows until the release marker. The only free rotation is tilt about the arrow line (cant), up to 35° in Traditional style or 10° in Target style ("Bow tilt in actions"); tilt changes first to keep the bow off the body, then the bow wrist adjusts slightly.
- **Camera follow:** while a full-body clip plays, the camera moves up and down with the body's hip offset, so crouches, slides and falls stay in frame. Body-area close-ups don't follow.
- **Direction pad** sets movement direction and starts walking; the centre button stops.
- **Transport bar** under the preview: play, reset, frame step, timeline, speed, loop, return to static pose. The canvas shrinks above it, so it never covers the feet. On desktop it is one row.
- **Preview header** names what is showing: the stance clip if one is layered, otherwise the base motion, otherwise the static body pose.
- **Developer tools** drawer: shows procedural reference poses and links to `?dev`, `?pose-forensics` and `?all-directional-clips`.
- **View framing:** camera views keep their angles and scale with the body. Every body gets 12% extra room for overhead poses; bodies taller than the default (1.88 m) are framed proportionally. The view refits when the height changes by more than 2% and on Reset view.
- **Shoulder smoothing:** the Studio smooths the shoulder-cap skin weights so raised arms keep a rounder shoulder. Add `?shoulder-smoothing=off` to compare with the original MakeHuman weights.
