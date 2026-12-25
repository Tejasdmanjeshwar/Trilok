# 7b.6a — Fighter attributes and weapon physics audit

The Lab already measures some motion and models some forces. A faster arm can change a trail today. A stronger fighter can win a guard contest. There is no single calculation that makes this fighter swing this weapon faster, then carries that speed into both effects and impact.

## Existing owners and gaps

| Input or outcome | Where it comes from today | What should change |
|---|---|---|
| Build and capability | `LabOpponents` supplies body macros, loadout, build and boss HP, Energy and armor. `main.weaponSide` reads muscle, current stamina, equipped condition and heavy intent for either side. Endurance, build and discipline already feed stamina. | Reuse those values. Weight and height already affect posed reach or body response. Keep fatigue separate from the Energy cost of starting an action. Weapon condition is separate from arm injury. |
| Skill and tier | `ENEMY_PROFILES` and temperament influence perception, decisions, timing and endurance. `labDiscipline` infers training from the loadout. `meleePace` changes pursuit. | No per-weapon mastery or injured-arm torque input was found on the swing path. Expose earned proficiency through the fighter model if available. Avoid an extra boss or AI speed multiplier on top of the underlying stats. |
| Weapon geometry | Studio registers shapes once. `WeaponSurfaces` derives solids, edges, points and blunt faces. `SkinnedWarrior.bodyReach` caches posed strike windows against the defender. | Reuse grip and striking positions for lever arms. Geometry alone cannot supply mass distribution. Sword planning still approximates reach with a blade axis, so the live sweep has final say. |
| Timing | `performMelee` selects a clip. `strikeSchedule` uses closure time, clip markers and source rate. Pending hit ticks drive `performedPlan` and animation warp. Feints keep authored timing. | Apply one bounded capability adjustment to the swing portion before committing ticks. Keep approach travel, markers, guard windows, recovery and planted feet synchronized. Never independently speed up playback. |
| Impulse and resistance | `BodyImpact` owns kg, nominal m/s, transfer, coupled mass and run-up. `WeaponContest` adjusts impulse and resistance for strength, stamina, condition, leverage and grade. `WeaponBind` adds grip distance and hand count. `WeaponReaction` uses measured relative motion for direction. | Keep the existing mass table. Add balance or effective inertia only where measured or authored. A sustained bind needs grip pressure, a collision needs relative closing speed. Avoid applying the strength or run-up contribution twice. |
| Contact and HP | `strikeContact` sweeps moving poses. Guards and clashes can intercept first. `encounter.resolveReaction` checks reach and `encounter-damage` applies move, region and armor rules. | Keep geometric eligibility independent of effect intensity. Preserve explicit misses, armor and the reach limit. Log distance at contact and resolution if investigating separation after an early touch. |
| Feedback | `WeaponTrails` takes the faster world endpoint, requires over 1.3 m/s to join and saturates strength at 8 m/s. Styles specify lifetime and width. `holdContact` holds arms for presentation. | Separate motion relative to the grip from whole-body travel. Preserve world paths for rendering. Use the actual contact point for sparks and impulse. Keep visual holds and effects quality outside simulation. |
| Bow | `prepareShot`, `ArrowFlight` and `projectileGeometry` plan release at a nominal 45 m/s with timing limits and gravity. `BODY_IMPACT.arrow` assumes 55 m/s. | Use the existing trajectory velocity at contact for transfer and in flight for the wake. Draw capability belongs in release planning. Avoid another projectile integrator. |

## Contact regression

The prior head planner selected the first blunt face. Axes fell through to the long axis, which runs through the haft. The shared thrust check also demanded a point even on weapons with only cutting edges. Both axes failed the new contact test before the change.

The cached profile now selects the point for pointed thrusts and otherwise retains the actual striking faces. Live attacks, counters and dodge threat checks share that decision. Head reach groups both battle axe bits into the same strike and uses each segment's own radius. The spike, haft and inner metal remain solid. No wider window, added reach allowance or automatic damage. Damage type still comes from the move catalog.

## Implementation order

- **6b** Derive one per-blow schedule from fighter capability and weapon inertia. Sample the existing fixed-step poses in metres and seconds. Track grip-relative speed, angular speed and acceleration. Reset on discontinuity, equipment change or a new blow. Cache local geometry and reuse sample storage.
- **6c** Feed that motion to existing trails, refraction, dust and sound events. Keep family shapes and reduced-motion controls. A sprint with a steady weapon should produce no swing.
- **6d** Use velocity at the contacting point relative to the target, projected onto the contact normal, for transfer and resistance. Keep glancing blows distinct from direct hits. Calibrate against current nominal impulses before changing damage.
- **6e** Have AI read the same committed schedule, reach and recovery through its existing perception delays.
- **6f** Compare fast and fatigued fighters on the same clip, light and heavy weapons on the same fighter, mirrored actors, both axe bits, point-only thrusts, moving defenders, guards, misses and arrow flight. Compare identical simulation inputs across render rates and effect settings.

## Timing check from 7b.5e

The [earlier comparison](combat-vfx-audit-7b5.md) differed by 8.67 ms. Two more independent Chromium loads at 960 × 540, 30 Hz review, opponent seed 7, rush, 1.24 m start, both launched the same slash at 11,100 ms after gating the intro. Matching input time still left different body poses.

| Capture | Planned stop | First recorded active separation | Live result | Same poses replayed with and without effects |
|---|---:|---:|---|---|
| Full effects | 1.75 m | 1.848 m | Miss | Both missed |
| Effects disabled | 1.68 m | 1.584 m | Left arm, 19 damage | Both contacted at +599.405 ms |

Each replay used the captured prop matrices, body spheres and sample times with the same 525–650 ms active interval. Toggling the effects pose and update calls preserved the complete sweep result in each recording. The separate live runs already requested different body clearance 550 ms before impact. This isolates the sweep from that variation. The cause of the earlier state divergence remains open. A full determinism check needs the same fighter poses, motion phase, AI and movement state at input, including prior collision samples.

## 7b.6b — Fighter effort in the Lab

The table above records the starting audit. Both sides now plan an action through `FighterEffort`. A prediction can read the plan without charging stamina or using a surge. The accepted swing fixes its rate, steering allowance and recovery. Its approach stays in real time. Pending markers remain subject to the existing defense bounds. The clip, presentation tail and continuous recovery use the same effort adjustment. Authored melee timing remains available for review.

- Muscle, weight, rig height, grip spacing, discipline, reflex, insight, composure, aggression, fatigue, balance, condition and injury inform available effort. Discipline and mental traits approximate technique until individual weapon proficiency exists. A recent arm hit affects arm actions. Leg slowing uses the existing wound effect. Guarded cuts reserve effort for recovery.
- Effective inertia uses authored estimates of radius of gyration in metres alongside the existing weapon masses. The predicted torque, angular acceleration and momentum are gameplay estimates. The sweep separately measures world and grip-relative speed, angular speed, and acceleration of the contacting point when prior poses exist. Damage and guard transfer retain their existing rules.
- A burst requires a living fighter below 30% HP, recent damage pressure, close danger or an incoming attack, enough stamina and balance, a committed move and a sufficiently strong response from the fighter's existing traits. Pressure decays over five seconds. The burst applies to one action, costs ten extra stamina points, slows recovery and leaves eight seconds of reduced capacity. Another burst requires a fresh injury and more than 30 seconds since the last. These are initial tuning values. No guaranteed hit, damage bonus or immunity applies.
- Nocking keeps its own duration. Capability changes draw time and nominal launch speed. A partial draw carries less energy. The existing ballistic solver still accounts for actual hand position, aim and the fair impact window.

Two short Chromium checks exercised the Lab before final rate and recovery tuning. A staged wounded heavy attack triggered a burst and missed a retreating target. A bow shot flew from the hand and missed. Both resolved at zero damage. These probes check integration only. Natural burst frequency and balance across fights remain unmeasured.

## 7b.6c–f — Measured swings in force, effects, sound and AI

One measured swing now feeds all four. HP damage, armor, reach and the contact test are unchanged.

- **Force.** `swingDrive` compares the speed of the point that struck, relative to the part it struck, with the speed the same clip gives that point at the same moment. A blow sliding along the surface keeps 55% of a square one. The result is held between x0.70 and x1.35 and multiplies the nominal impulse, so the existing weapon table stays the calibration. Raw speed was rejected: sword clips alone range from about 5 to 45 m/s at the strike. Guard contests, swings meeting, body reactions, kicks, counters and contact effects use it. Without a measurement it is 1.
- **Trails and sound.** `SwingMeter` samples the striking surface against the fighter's own body each tick. A run with a steady weapon reads zero. Trails take strength and dust from it and still follow the world path. A swing is heard once, as it reaches 60% of its clip's strike speed, louder with speed and lower with weight. Kicks and the proxy keep their authored cue.
- **AI and command deck.** `CombatRead.strikes` holds, for each of the fighter's own melee moves, when it would land and from how far, on this body with current effort. Strike goals and move choice use it instead of the catalog. It is an estimate made before the clip is chosen, held steady until that fighter attacks again. Reading the opponent still goes through the existing perception delays.
- **Existing weapon families.** `BODY_IMPACT.weapons.guard` separates parrying from mass: sword and greatsword 1, battle axe .9, hand axe and mace .85, war hammer .8, gada .65. A held gada no longer stops a committed sword blow by weight alone. Recovery now spreads further between light and heavy weapons. Khanda, talwar, dhal and spear still need models and clips.

Unit comparisons cover tired and fresh swings, square and glancing blows, retreating defenders, mirrored fighters, light and heavy weapons, guards, running and teleports. Both axe bits and thrusts keep their earlier tests. Arrow flight is unchanged.

Short software-rendered Lab duels checked integration. With the final comparison, measured blows spread over the whole x0.70–x1.35 range and some sat at each limit. A rapid gada slash reached the upper limit twice: its clip is fitted into 720 ms where it wants about 1,100, so the head does travel faster. Reading all moves took 0.5 ms at the median and 2.4 ms at the 95th percentile. Two swings meeting did not occur in those duels and is covered by unit tests only. Win rates, the sound by ear and frame rate on a real GPU were not measured.
