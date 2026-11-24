# C6.4/C6.5 Kevin FREE source-reference intake — 2026-11-22

**State:** Owner-provided reference archives have been integrity checked and placed in the user's **private ChatGPT Library**, under `/Trilok/Animation References/Kevin FREE/`. This is a source *catalog*, **not** a newly playable, licensed-for-public-extraction animation library. Four original ZIP files are intentionally **not** committed to GitHub, not bundled by Vite, and not deployed to Netlify or Cloudflare.

## Verified originals

| Pack | ZIP bytes | SHA-256 | Documented source animations | All archive FBX files | Animation FBX format |
| --- | ---: | --- | ---: | ---: | --- |
| Human Melee Animations FREE | 13,524,662 | `bcd47d323e40419d4dda188d51bd5d91021e6ca42d8dc0c30f1e5053401244f5` | 94 | 102 | 7700 |
| Human Archer Animations FREE | 17,054,887 | `87565026f3a3b0aa8aeaadbcc155533ee58d927f5c443a6b2a11f396a461c904` | 136 | 142 | 7300 |
| Human Spellcasting Animations FREE | 15,922,502 | `974918920b0276f94e0c750fde5aeb8ea2aca2e2051a77f553289f85d8770a95` | 90 | 102 | 7300 |
| Human Throwing Animations FREE | 14,543,364 | `0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf` | 103 | 110 | 7300 |

The packaged PDFs document **423** animation entries in total, not necessarily 423 *unique* motions. Their counts exclude source models and other accompanying FBX files. Numerous running/walking animation FBX files are **byte-identical** across Archer, Throwing and Spellcasting. Do not bake duplicate content or extrapolate different actions from pack names. Female and male animation tracks are both present and have different source rest-pose calibration requirements.

## Source and rights

All four ZIPs include their publisher's animation-list PDF. The PDFs identify **Standard Asset Store EULA**: royalty-free commercial use in a larger project; no standalone resale; attribution not required. The texts direct further licensing questions to [Kevin Iglesias's licensing page](https://www.keviniglesias.com/#license). The PDFs do **not** grant an independent right to publish original FBX, freely downloadable or extractable motion JSON, or a redistribution-ready asset/editor catalog. Confirm the current license/EULA and the specific rights of the public Studio/export pipeline before exposing derivative motion curves. Merely being labeled **FREE** does not make the clips CC0. Keep source archives private.

## Catalog and phased integration

`assets/animations/sources/kevin-free-combat-references-v1.json` records the exact four ZIP hashes, source URLs, documented counts, FBX versions, and 30 verified **male-source candidates**. The selected catalog entries map to real internal paths in the uploaded archives (not invented clip names). They have not been source-rig-normalized, imported, retargeted, skin-tested or visually accepted.

- **C6.4:** weapon-ready 1H/2H/polearm idles, hand/masked shoulder and weapon holds, bow-ready/fully drawn poses, spellcasting ready/prepare/exit, book holds, and prethrow spear/weapon/stone/boomerang holds. Compose with the canonical C5 rig and already accepted FK locomotion. Do not assume a static source pose can be masked onto legs without verifying the actual source channels and stance transitions.
- **C6.5:** attacks, bow load/release, spell casts, spear/weapon throws and combat reactions as clip-driven presentations only. Damage, projectile spawn and hit resolution remain simulation-authoritative.
- **C6.6:** only after Studio acceptance, integrate into Gameplay Lab. Preserve C6.3 deferred grounding Issue #132 and do not revive ground IK as a C6.4 dependency.

## Rig compatibility, deduplication and validation still required

The previous `docs/character-studio-c6-2-free-medieval-rig-audit.md` examined these families in temporary CI storage. Archer/Throwing exhibit near-common humanoid rig structure; Melee has a distinct `bRoot` attachment relative to Archer and requires explicit rest/world normalization. Spellcasting's per-source bind and source-motion fidelity still require checking. Do not reuse Kevin Basic Motions calibration blindly across these FBX families. Use sex-specific source-rest descriptors, pre/post rotation verification, matching source skin bind evidence, 49-joint canonical target mapping, finger/grip contact landmarks, and real MakeHuman-skinned playback before registering anything.

Use the same archival provenance and deterministic-import discipline as the existing Kevin Basic Motions baker. Verify ZIP SHA before reading; reject zip traversal and excessive unpacking; select **only** explicitly listed files. Source FBXs may use model root motion; this must never move the authoritative actor root. Derivative preview hosting and editable exported clips require legal review beyond successful retarget tests.

**Acceptance state:** reference ZIPs archived privately, metadata catalog committed in PR; playable animation integration **not performed**. A passing metadata test is not animation quality acceptance.
