# C6.6 Gameplay Lab — animation and weapon compatibility audit (2026-12-10)

Owner direction (2026-12-10):
- Characters stay at human size; colliders and the camera follow the new scale and keep the old screen proportion (Expedition 33 inspired framing).
- Opponents are truly random adults (18+), each with weapons that suit their build: one or two weapons, not always two.
- Melee clips are shared across compatible weapons (axe moves with a greatsword and the reverse) so every enemy feels fresh.
- Every combat state gets an appropriate, responsive animation.

This audit measures the baked library and proposes, per combat move and weapon family, the pool of clips to draw from. It is the plan for Lab batches L1b–L3.

## 1. What was measured

- **Scope:** every clip of the three Mixamo packs (greatsword 49, sword and shield 51, axe 49), the UAL actions, the Kevin melee actions, and the traversal clips.
- **Two-handed share:** the fraction of frames the wrists are within 22 cm of each other, on the Studio body.
  - Greatsword pack: 0.4–1.0 (two-handed).
  - Sword and shield pack, axe pack, UAL and Kevin: 0 (one-handed, off hand free or guarding).
- **Strike time:** from the manifest markers.
- **Swing direction:** the main wrist's direction at the strike (horizontal, overhead or downward, thrust). This is coarse and is confirmed visually in L2 (§7).
- **Travel:** the pelvis's largest displacement. The Lab ignores clip root motion (the combat moves the actor), so clips that travel over about 0.8 m slide in place unless they play while the actor is really moving.
- **Combo hits:** right-wrist speed peaks. Combo clips swing several times but carry one strike marker.
- **Clearance:** the batch 4c sweep (every full-body clip with the sword, greatsword, hand axe and battle axe) already keeps those weapons off the body in all but a few non-combat clips. Mace, war hammer and gada still need the same sweep (L2).

## 2. Weapon families and which clips fit

| Weapon | Hands | Family | Clip sources that fit |
|---|---|---|---|
| Sword | 1 | 1H blade | Sword and shield pack, axe pack (non-thrust), UAL sword, Kevin 1H |
| Sword + shield | 1 + shield | 1H blade, guard arm | Sword and shield pack (off arm guards); axe and UAL clips with the shield arm held in guard |
| Hand axe | 1 | 1H chop | Axe pack, sword and shield slashes (no thrusts), UAL regular A/B/C |
| Mace | 1 | 1H blunt | As hand axe (overheads and horizontals; no thrusts) |
| Hand axe or mace + shield | 1 + shield | 1H, guard arm | As sword + shield, chops and smashes only |
| Greatsword | 2 | 2H blade | Greatsword pack (all), axe pack (two-handed by the grip solver), sword and shield big swings |
| Battle axe | 2 | 2H chop | Greatsword pack (no thrusts), axe pack |
| War hammer | 2 | 2H blunt | Greatsword pack overheads and horizontals, axe overheads |
| Gada | 2 (or 1 for a tank) | 2H blunt | As war hammer; one-handed axe-pack swings for tanks (Bhima-style) |
| Bow | 2 (draw) | Ranged | Kevin archer clips (quiver draw, release, bow idles) |

Rules:
- **Thrusts** (stabs: greatsword attack and slashes 1–3, sword and shield attack 4, Kevin 1H, UAL sword attack and heavy combo) are for blades only (sword, greatsword).
- **A one-handed clip with a two-handed weapon** is held two-handed by the grip solver wherever the other hand can reach the handle (batch 3b). Otherwise it is swung one-handed, which a tank can do with a battle axe or gada.
- **A two-handed clip with a one-handed weapon** keeps the other hand where the clip puts it (beside the handle). Allowed for sword and hand axe, not with a shield.
- **With a shield**, only clips whose other arm stays near the body are used: the sword and shield pack, axe singles, UAL singles. The 4c shield fit keeps the shield off the body.

## 3. Combat moves and their clip pools

The combat fixes each move's impact tick; the clip's strike is timed onto it (`SkinnedWarriorMotions`). The windup runs at the clip's own speed when it fits, otherwise it is sped up (pools keep this at or under 1.25×). Recovery past the sequence end is cut by the next state's blend.

| Combat move (ticks) | Character of the move | 1H pool (sword, hand axe, mace; ± shield) | 2H pool (greatsword, battle axe, war hammer, gada) |
|---|---|---|---|
| **Rapid slash**, player and rakshasa (impact 720 of 1190) | Quick, light, in place | UAL sword regular A, B; sword and shield slash 4, 5, 1; Kevin 1H right; shield bash (shield only) | Greatsword slash 4, 5; greatsword attack (blade only) |
| **Slash or quick slash** (1450 of 2350) | Standard swing after closing in | Sword and shield slash 1, 3, 5, attack 3; axe horizontal; UAL regular C | Greatsword slash 1, 3 (blade), 5; axe horizontal and 360 low (2H grip) |
| **Heavy crush, rakshasa heavy** (1850 of 2750) | Big committed blow | Axe downward, axe 360 high; sword and shield slash 3 | Greatsword high spin; axe downward and 360 high (2H grip); greatsword slash 3 (blade) |
| **Overhead slash** (1850 of 2180) | Visible overhead windup | Axe downward; UAL regular C (overhead) | Axe downward (2H grip); greatsword jump attack when approaching from range |
| **Crosscut flurry** (hits 1080 and 1740) | Two strikes 0.66 s apart | Sword and shield attack 1 (0.43/1.13 s), slash 2 (0.70/1.23), slash 4 (0.57/1.35); UAL regular combo; UAL heavy combo (blade); or any two rapid singles chained | Axe combo 3 (1.02/1.77), axe combo 2 (0.93/1.72) with 2H grip; greatsword slash 2 (0.78/1.65); or two 2H singles chained |
| **Deceiver feint** (real hit 2240 of 2660) | False start, then the real hit | Chain: a slash's windup cut before its strike and blended back, then a different slash timed to 2240 | Same with 2H clips |
| **Delayed heavy** (2400 of 2860) | Long held windup | Axe downward or 360 high with the windup held (time-stretched before the strike) | Greatsword high spin or axe downward (2H), windup held |
| **Arrow, recover shot, rakshasa arrow** (release 715) | Draw from quiver, release | — (bow) | — (bow) |
| **Riposte counter** (560 of 950) | Instant cut after a parry | UAL regular A/B, sword and shield slash 5 | Greatsword slash 5, 4 |

Variety: every enemy draws its own subset of each pool when it is created (its "style", seeded by the encounter), and plays a random member each time. Repeats are avoided within a fight.

Combo clips need per-hit markers. The manifests mark one strike in combos that swing several times. The swing peaks measured in §1 give the candidates to add as reviewed `strike` events (axe combo 1–3, greatsword slash 2, sword and shield slash 2 and 4, attack 1, UAL heavy combo).

## 4. Defence, reactions and other states

| State | 1H (± shield) | 2H | Bow |
|---|---|---|---|
| **Idle** (rotating, legs step when moving) | Sword and shield idles 1–4 (with shield); axe idle, idle looking 1–2 (no shield) | Greatsword idles 1–5 | Kevin bow idles 1–2 |
| **Parry** (blade deflect) | Sword and shield block 1–2 (shield); UAL sword block; axe block idle as the hold | Greatsword blocking 1–3 | Countershot: release clip (interception) |
| **Evade (dodge), by direction from the movement** | Side: strafe bursts (sword and shield strafes 1–4, axe walk left/right, sped up). Back: axe run back, axe unarmed run back. Through or forward: UAL roll; shield dash | Side: greatsword strafes 1–4. Back: greatsword jump 2 (hop back) or axe run back. Through: UAL roll | Side strafes, back hop, roll |
| **Hit: head, torso, arm, leg; heavy** | Sword and shield impact 1–3; UAL hit head and chest; axe react from left, right and gut (picked by side); UAL knockback for heavy | Greatsword impact 1–5 (hands stay on the hilt); knockback for heavy | UAL hits |
| **Death** (HP 0) | Sword and shield death 1–2; UAL death | Greatsword death 1–2 | UAL death |
| **Victory or taunt** | Axe battle cry, chest thump; sword and shield power-up | Greatsword power-up | Bow idle with a flourish |
| **Approach, retreat** | Sword and shield run 1–2 or walk 1–2; axe run forward/back | Greatsword run, walk | Locomotion mixer |
| **Lunges** (clips that travel 2–3.7 m) | Sword and shield attack 1, 2, 3, slash 2 | Greatsword slash 2, high spin, jump attack | — |

Lunges play only when the approach covers a similar distance during the windup. Otherwise they slide in place.

There is no backstep or sidestep dodge clip in the library. Strafe bursts and back runs stand in. The Mixamo dodge clips (Standing Dodge Backward/Left/Right, Quick Roll) would replace them if supplied.

## 5. Opponents

- **Body:** random MakeHuman macros, age at or above the 18-year point of the age slider (0.344; 0.5 is 25 years). Sex, ethnicity, height, weight, muscle and proportions are random within ranges that keep grips and clearance valid. A new body every encounter.
- **Build class**, from weight and muscle:
  - Tank (heavy and strong): mace, gada, battle axe, greatsword, war hammer.
  - Balanced: greatsword, sword, one-handed weapon + shield, bow.
  - Nimble (light): sword, hand axe or mace + shield, bow.
- **Loadout:** one or two weapons from the class (for example tank: gada only, or battle axe + warbow; nimble: sword + shield, or bow only).
- **The player:** a fixed athletic, balanced build with the existing longbow and sword.
- **Rules:** how the new weapons enter the combat rules is the owner's call. Either A, look only (each reuses the enemy's existing sword or bow move set), or B, real weapons with their own moves and numbers.

## 6. Scale, colliders and camera

- **Size:** the old proxy is 2.75 m (player) and 3.3 m (rakshasa); the human is about 1.75 m and varies. The human is not scaled.
- **Colliders:** the combat hit volumes (head, neck, torso, arms, legs) move onto the human's bones, sized from the body's measured extents. Arrows aim at them, and embedded arrows and wounds attach to the visible body. The combat domain receives only region IDs and range, so outcomes stay as they are (a test compares encounter replays).
- **Camera:** the director's framing distances, heights and focus points scale by the characters' measured heights, so each fighter keeps the screen share the proxy had (over-the-shoulder, Expedition 33 inspired). Each random opponent is framed by its own height.
- **Melee contact:** combat reach stays as the rules set it. Where human-sized swings fall short at that distance, the attacker's visual stop point moves in (presentation only), checked in screenshots.

## 7. Gaps and checks

- **Per-hit strike markers** for combo clips (§3), reviewed in a contact sheet before use.
- **Swing directions confirmed visually**, especially thrust versus slash for blunt weapons (a Chromium contact sheet per pool).
- **The batch 4c clearance sweep** for mace, war hammer and gada over all clips used.
- **Feint construction** (windup cut and blended back) and **held windups** for delayed heavies: new timing tools in `SkinnedWarriorMotions`.
- **Lunge matching** to the approach distance.
- **Responsiveness:** player-input blends of 0.08 s, defence starting on the input frame, measured input-to-pose delay.
- **Combat parity:** replays identical with skinned and proxy actors.

## 8. Batches

- **L1b:** colliders on the human, camera framing by measured height, embedded arrows on the body, weapon idles and the automatic return to idle, the athletic player, random adult opponents with build-based loadouts (look only until the owner decides on A or B).
- **L2:** the move pools above with per-enemy styles, combo markers, feint and held windups, dodges by direction, hits by region, death, victory, approach and retreat with lunges, responsiveness, the mace, hammer and gada sweep, contact sheets.
- **L3:** live bowstring and arrow, weapon draw on switches, the opponent's look and gear.
- **L4:** parity and performance proof, desktop and touch passes, then skinned actors become the default.
