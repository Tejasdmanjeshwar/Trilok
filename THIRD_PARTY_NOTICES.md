# Trilok — Third-Party Notices and Asset Provenance

This document distinguishes the **rights reserved in original Trilok code**
(see [LICENSE](LICENSE)) from material licensed by third parties. Trilok
does not claim exclusive copyright over that third-party material.

**Scope:** evidence-based inventory of directly declared dependencies and
pinned original MakeHuman assets on the C5.5-audited `main` branch (2026-11-17).
It is **not a complete lockfile-level / transitive SBOM or a final commercial
release clearance**. Source and build outputs must be audited again for every
release and whenever dependencies or assets change.

## 1. Bundled MakeHuman anatomy data — CC0-1.0

- **Source/creators:** MakeHuman Community / Data Collection AB; Joel Palmius;
  Jonas Hauquier, as credited by the original bundled graphical assets.
- **Source repository:** https://github.com/makehumancommunity/makehuman
- **Pinned source revision:** `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`
- **License for bundled graphical assets:** Creative Commons CC0 1.0 Universal.
  https://creativecommons.org/publicdomain/zero/1.0/
- **Upstream licensing evidence:**
  https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md
  and
  https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.ASSETS.md
- **Original content acquired at build time:** `makehuman/data/3dobjs/base.obj`;
  `makehuman/data/rigs/default.mhskel`;
  `makehuman/data/rigs/default_weights.mhw`; pinned facial
  `.target` files; and 846 pinned native body/macro `.target` files with their
  official modifier metadata. The exact source, byte sizes, and Git blob
  identities are checked by `assets/makehuman-core.json`,
  `assets/makehuman-facial-v1.json` and
  `assets/makehuman-body-v1.json` and their corresponding fetch scripts.
  The base mesh is identified by SHA-256
  `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c`.
- **Bundled native body corpus:** The merged C3.6 body/macro atlas has
  846 pinned MakeHuman targets declared in `assets/makehuman-body-v1.json`,
  sourced from the same immutable upstream revision above. Its fetch/build
  verifies official source metadata and content identities. Exact-main
  GitHub Verify #44106663782 reported 846 source targets verified (cached)
  and generated the production asset chunks. This is source identity
  verification, **not** a full distributed-bundle SBOM, final release asset
  inventory, or an independent Cloudflare deployment verification.
- **Processing:** These CC0 assets are downloaded and converted to
  Three.js-compatible runtime data; source identities are checked at ingest.

**Important program/data boundary:** The MakeHuman *application source
code* is under AGPL-3.0-or-later, separately from CC0 graphical assets.
Trilok's stated build flow obtains the original CC0 data; this notice
does not authorize copying or incorporating AGPL program code into a
proprietary application. An independent review of any source-derived
implementation is required before commercial release.

CC0 does not legally require attribution. The original source and creator
credits above are retained voluntarily for provenance and transparency.
Neither CC0 nor any of the other licenses listed here is overridden by
the Trilok proprietary notice.

## Quaternius Universal Animation Library 1 — CC0-1.0 (secondary clip library)

- **Creator:** Quaternius
- **Source:** https://quaternius.itch.io/universal-animation-library
- **Licensed asset:** Universal Animation Library 1, Standard edition; included `License.txt` confirms Creative Commons CC0 1.0 Universal
- **Original archive:** `UAL1-Standard.zip`, 15,904,933 bytes; SHA-256 `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724`
- **Source GLB:** `Unreal-Godot/UAL1_Standard.glb` (non-root-motion), SHA-256 `69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997`
- **Redistributed derivative data:** deterministic canonical motion samples of `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, in `assets/animations/library/locomotion/alt/`. The source GLB and archive are not bundled in the browser.
- **Reproduction:** `scripts/extract-quaternius-ual1.mjs`, `scripts/bake-studio-animations.mjs`; source/target rig identities, 49-joint profile, byte hashes and source rights in `assets/animations/library/locomotion/alt/manifest.json` and `profile.json`.
- **Role:** kept as a second, independently retargeted clip library alongside the Kevin Iglesias packs, to diversify motion. Re-extract with `pnpm animation:extract:ual`.
- **Status:** Visually accepted by owner for reviewed human morphologies (2026-11-19); not a claim of contact perfection, broad archetype compatibility, production deployment or C6-wide approval.

- **C6.5 additions:** 15 more UAL1 clips (sword attack, punches, hit reactions, death, simple spell set, roll, jumps, crouch) in `assets/animations/sources/ual-c65-actions-v1.json`, baked into `assets/animations/library/actions/` and `assets/animations/library/locomotion/traversal/`. Selection: `assets/animations/sources/ual-c65-selection-v1.json`; extractor: `scripts/extract-quaternius-ual.mjs`.

## Quaternius Universal Animation Library 2 — CC0-1.0 (secondary clip library)

- **Creator:** Quaternius
- **Source:** https://quaternius.itch.io/universal-animation-library-2
- **Licensed asset:** Universal Animation Library 2, Standard edition; included `License.txt` confirms Creative Commons CC0 1.0 Universal
- **Original archive:** `Universal_Animation_Library_2[Standard].zip`, 18,735,003 bytes; SHA-256 `4008ea208a604773a2b2177d965f0f5d3195498b5bf838c3f5785d68e95f2a68`
- **Source GLB:** `Unreal-Godot/UAL2_Standard.glb` (non-root-motion), SHA-256 `8cee20ab1bc55130092447e810e26df22dd2803eccc54f52137a7d54d7ab88a8`. Same mannequin skeleton as UAL1: rest nodes and inverse-bind matrices are byte-identical, so both packs share one retarget profile.
- **Redistributed derivative data:** deterministic canonical motion samples of 26 clips (sword and shield attacks, block and guard, hook, knockback, getting up, overhand throw, dashes, athletic jumps, slides, ledge climb) in `assets/animations/library/actions/` and `assets/animations/library/locomotion/traversal/`. The source GLB and archive are not bundled in the browser.
- **Reproduction:** `scripts/extract-quaternius-ual.mjs` (offline, pinned GLB hashes), `scripts/bake-studio-animations.mjs --folder`; per-pack provenance in each folder's `manifest.json` and in every clip's `source` block.
- **Status:** C6.5 candidate clips; each is kept or dropped after owner quality review.

Quaternius's CC0 dedications do not confer exclusive Trilok ownership over the underlying motion data. Attribution is retained voluntarily.

## Rejected experiments and C6.3 licensed game animation integration

- **KayKit Adventurers directional locomotion (CC0):** evaluated in C6.3 as backward/strafe coverage, failed owner review, and was removed from the repository on 2026-11-27 (scripts, source extraction, derived clips and the `c63-kaykit-review` diagnostic). Kevin's authored eight-way set replaces it.
- **100STYLE:** Ian Mason / Mason, Starke and Komura (2022), [original dataset](https://www.ianxmason.com/100style/), CC BY 4.0. This source was experimentally evaluated and rejected for Trilok retargeting; its source files, derived clips and preview selector are not part of the runtime. No license claims are made over the former experimental output.
- **Kevin Iglesias Human Basic Motions FREE:** [original product](https://assetstore.unity.com/packages/3d/animations/human-basic-motions-free-154271), Standard Unity Asset Store EULA per the previously inspected creator documentation. Both user-provided archives were privately audited for compatibility; **the original FBX ZIP and Unity package are developer-time inputs, not player requirements**. The C6.3 developer baker produces canonical game-integrated motion resources using a reusable male rig-family calibration. Incorporation of licensed assets into a game differs from resale of the original pack as a standalone animation product. The Standard Unity Asset Store EULA and applicable third-party terms remain in force. C6.3 is closed (2026-11-22); its 27 locomotion clips are the primary Studio movement set. This notice does not assert standalone asset resale rights.

## Kevin Iglesias FREE combat and preparation animations — game-integrated C6.4

- **Creator:** Kevin Iglesias.
- **Source packs:** Human Melee Animations FREE, Human Archer Animations FREE,
  Human Spellcasting Animations FREE, Human Throwing Animations FREE.
- **Source rights:** Unity Asset Store Standard EULA; the original archives
  were supplied by the Trilok owner. Game-integrated use is distinct from
  standalone animation-pack redistribution. No license regrant or exclusive
  ownership is asserted.
- **Trilok derivatives:** 23 canonical 49-joint motion clips baked through
  `scripts/bake-c64-kevin.mjs --game-integrated` into
  `assets/animations/library/combat/`: seven melee holds/carries,
  three bow idles/holds, eight spell preparations, five throw holds/idles.
- **Reproducibility:** Exact source ZIP SHA-256 values are recorded in
  `assets/animations/sources/kevin-free-combat-references-v1.json`.
  Output SHA-256 values, source clip hashes, source-family calibration
  profiles, bind-space validation and provenance are recorded in
  `assets/animations/library/combat/manifest.json`.
  The 23-clip source bake and a second non-writing byte-for-byte comparison
  both passed.
- **Distribution:** Canonical motion is an embedded animation component of
  Trilok's interactive game and Character Studio pose review. Original FBX,
  source ZIP packs and independent animation export/download tools are
  excluded from the game. Character export must not expose Kevin animations
  as a standalone reusable library.

## Mixamo "Standing Draw Arrow" — game-integrated C6.5

- **Source:** Mixamo (Adobe), https://www.mixamo.com, animation "Standing
  Draw Arrow"; the FBX was downloaded and supplied by the Trilok owner.
- **Source rights:** Mixamo terms of use; no license regrant or exclusive
  ownership is asserted.
- **Trilok derivative:** one canonical 49-joint clip (Bow · arrow from
  quiver) baked by `scripts/bake-c65-archery-source.mjs` into
  `assets/animations/library/archery-actions/`.
- **Reproducibility:** the source FBX is not kept in the repository (raw
  Mixamo files may not be redistributed); its SHA-256 is recorded in
  `assets/animations/sources/mixamo-archery-references-v1.json`, and output
  hashes in `assets/animations/library/archery-actions/manifest.json`.
- **Distribution:** only the canonical baked motion is embedded in the game
  and Character Studio.

## Explosive "RPG Character Mecanim Animation Pack FREE" — game-integrated C6.6

- **Creator:** Explosive (Unity Asset Store, https://assetstore.unity.com),
  "RPG Character Mecanim Animation Pack FREE", free; added to the Trilok
  owner's Asset Store account on 2026-12-20 (version 2.5.2 listed).
- **Source rights:** Standard Unity Asset Store EULA. No licence regrant,
  resale or exclusive ownership is asserted.
- **Source files:** from the owner's licence, two releases of the pack:
  a later release (copy last changed 2023-11-29; its exact version is not
  recorded in the files) for its 38 unarmed and 48 two-handed sword
  animation FBXs, and the 2017 release (readme dated 2017-10-25) for the 17
  unarmed clips the later copy lacks (turns, rolls, dodges, kicks, death,
  revive, two attacks) and the character model, used for its bind pose only.
  Both releases share the 52-bone rig: their bone lengths agree within
  0.008 cm. The two-handed "Land" file is byte-identical to "Jump" and is
  not baked twice. The baked hashes pin these files; a rebake from the
  account's current 2.5.2 download may differ and must be re-checked.
- **Trilok derivative:** 102 canonical 49-joint clips baked by
  `scripts/bake-c66-mixamo-packs.mjs`: 55 unarmed (pack `rpg`) and 47
  two-handed sword (pack `rpg2h`), in
  `assets/animations/library/mixamo-packs/rpg/` and `.../rpg2h/`.
- **Reproducibility:** the source archives are not kept in the repository;
  their SHA-256 and every file's are recorded in
  `assets/animations/sources/mixamo-packs-v1.json`.
- **Distribution:** only the canonical baked motion is embedded in the game
  and Character Studio; no character model, texture or raw FBX is shipped.

## Mixamo animation packs — game-integrated C6.6

- **Source:** Mixamo (Adobe), https://www.mixamo.com, animation packs
  "Great Sword", "Pro Sword and Shield", "Pro Melee Axe" and "Locomotion
  Pack", and the single animations "Dodging", "Dodging Right" and "Dodging
  Back" (zipped together as the dodge pack); "Pro Longbow" and
  "Male Injured", a selection from "Action Adventure", and a selection of single
  hit, fall and death animations (zipped together as the hit pack); the files were downloaded
  and supplied by the Trilok owner.
- **Source rights:** Mixamo terms of use; no license regrant or exclusive
  ownership is asserted.
- **Trilok derivative:** 262 canonical 49-joint clips baked by
  `scripts/bake-c66-mixamo-packs.mjs` into
  `assets/animations/library/mixamo-packs/<pack>/`.
- **Reproducibility:** the pack zips are not kept in the repository or its
  history (raw Mixamo files may not be redistributed); archive and per-clip
  SHA-256 are recorded in `assets/animations/sources/mixamo-packs-v1.json`,
  and output hashes in each pack's `manifest.json`.
- **Distribution:** only the canonical baked motion is embedded in the game
  and Character Studio.

## 2. Runtime dependency — Three.js

| Component | Declared range | License | Source / license evidence |
| --- | --- | --- | --- |
| `three` (including `OrbitControls` and other Three.js addons) | `^0.180.0` | MIT | https://github.com/mrdoob/three.js/blob/dev/LICENSE |

**Upstream notice:** Copyright © 2010–2026 three.js authors.

The following is the MIT license grant and disclaimer applicable to this
component (retained for runtime/source distributions):

> Permission is hereby granted, free of charge, to any person obtaining a
> copy of this software and associated documentation files (the "Software"),
> to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense,
> and/or sell copies of the Software, and to permit persons to whom the
> Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included
> in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
> OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
> MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
> IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
> CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
> TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
> SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The full unmodified upstream license is linked above. The generated
browser bundle should expose this notices document without treating
Three.js as proprietary Trilok code.

## 3. Direct development and build tools

These dependencies are declared by the root workspace, or used directly
as build/test tools; they are **not themselves the original Trilok engine**.
The license reported here is based on each upstream project or package
metadata, not a resolved package-lock inventory.

| Package/tool | Declared range/version | Upstream license | Primary upstream source |
| --- | --- | --- | --- |
| `typescript` | `^5.8.3` | Apache-2.0 | https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt |
| `vite` | `^6.3.5` | MIT | https://github.com/vitejs/vite/blob/main/LICENSE |
| `vitest` | `^3.2.4` | MIT | https://github.com/vitest-dev/vitest/blob/main/LICENSE |
| `@playwright/test` | `^1.56.1` | Apache-2.0 | https://github.com/microsoft/playwright/blob/main/LICENSE |
| `wrangler` | `^4.135.0` | MIT OR Apache-2.0 (package metadata; verify installed release) | https://github.com/cloudflare/workers-sdk/tree/main/packages/wrangler |
| `@types/three` | `^0.180.0` | MIT (DefinitelyTyped project) | https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/LICENSE |
| `@types/node` | `^22.15.0` | MIT (DefinitelyTyped project) | https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/LICENSE |
| `pnpm` | `10.20.0` (package manager) | MIT | https://github.com/pnpm/pnpm |

The workspace-internal `@trilok/*` packages are not third-party npm
projects; ownership of each original source file still needs confirmation.
Any separate files or third-party code they contain must retain their
own license.

## 4. Deliberately excluded experimental art

Rejected C3.5 branches and reference-only 3D models are **not** part of the
approved `main` runtime asset list. In particular, do not silently bundle
a CC BY-licensed Hanuman GLB-derived atlas, or any model carrying
noncommercial/no-derivatives terms, when assembling a proprietary build.
No permission to relicense those works is claimed here. An internal
reference-rights audit is maintained separately; this public notices file
does not incorporate those models or source-derived code.

## 5. Required pre-release verification

1. Confirm legal ownership/permission for all Trilok-original contributions.
2. Install using the now-committed pnpm lockfile (pnpm 10.20.0); generate a **full transitive**
   SBOM and SPDX/license report for the exact installed versions. The
   audited repository does **not** contain a `pnpm-lock.yaml`; caret ranges
   alone cannot establish the final dependency/license set.
3. Copy required upstream copyright and license texts for all substantial
   third-party code **actually distributed** in the web bundle or source
   snapshot. Check source maps, WASM, fonts, browser assets, templates and
   transitive dependencies. Include any applicable Apache-2.0 NOTICE files.
4. Revalidate MakeHuman source/pin, plus commercial permission for any new
   meshes, textures, sounds, faces, or references.
5. Confirm deployed `/THIRD_PARTY_NOTICES.txt` matches this source notice
   and is accessible with the actual Cloudflare build identity.
6. Have qualified counsel review a commercially published license/rights
   notice and the source-contribution ownership chain.

**This inventory is an honest starting point, not a claim of complete legal
compliance or clearance to publish a formerly private Git repository.**
