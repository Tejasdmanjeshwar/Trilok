# Trilok 7b.5 • Combat VFX audit and production plan

**Baseline** `2217110` · Gameplay Lab · Three.js 0.180.0 · PC and tablet first
**Decision proposed** Start with one sandstone foot plant. Prove that it looks natural at normal combat distance, then reuse its surface data, soft edges and event timing for weapon impacts. Keep weapon paths under Trilok's control. Evaluate a particle library separately.

## Evidence

![The existing step effect forms bright square blocks even with antialiasing enabled.](trilok-foot-dust.png)

The panels use the existing `CombatFeedback` TypeScript class transpiled unchanged, Three.js and headless Chromium WebGL with software rendering. A single step at (0, 0.18, 0) starts at time zero. Each column samples the same deterministic burst. The plane is at y = 0.04 m, with ACES exposure 1.45 and effect scale 1. A 32° close-up camera at (0, 1, 3) looks at (0, 0.23, 0). The plain background isolates the effect. This is a diagnostic view. Gameplay uses different framing, lights and character scales.

**Result** At 160 ms individual glowing squares are visible in both rows. At 320 ms the remaining visible fragment cuts into the floor. Increased resolution alone cannot create missing opacity masks or a natural fade. No physical tablet, live duel, GPU performance comparison or proposed replacement was tested.

### What causes the current look

Paths below are relative to [apps/web/src](../../apps/web/src/). Line references describe the baseline.

| Priority | Finding and evidence | Consequence |
|---|---|---|
| First | [CombatFeedback.ts](../../apps/web/src/feedback/CombatFeedback.ts) lines 23–72, 110–147, 172–190. Seven step particles use the same untextured additive PointsMaterial as sparks and blood. Size is 0.23 × scale and opacity is 0.92. The update moves each point and hides it at expiry. | Hard square footprints, bright overlaps, no particle growth, erosion or fade. Lifetimes span 260–500 ms. Raising the count would intensify the problem. |
| First | [main.ts](../../apps/web/src/main.ts) lines 1983–1986 and 3877–3884. Movement requests can call dust at root X/Z and fixed Y = 0.18. [arena.ts](../../apps/web/src/world/arena.ts) defines a sandstone plinth at 0.04 m. | The emitter starts 14 cm above flat stone, independent of which sole lands. A step command can make dust before contact. Slopes need actual floor height. |
| First | The same circular pool holds 64 points. An ordinary hit uses 26, blood uses 20 and a parry uses 26. | These three overlapping events request 72 slots. The pool can overwrite eight still-live particles even before footsteps. This is a capacity calculation, not a measured occurrence rate. |
| High | [CombatEffects.ts](../../apps/web/src/effects/CombatEffects.ts) lines 55–80, 94–113, 145–165 and [MeleeFeel.ts](../../apps/web/src/combat/MeleeFeel.ts). One additive tube follows a fixed curve placed at root and yaw. Rapid, standard and heavy fade over 230, 340 and 475 ms. A single torus serves impacts for 480 ms. | A second swing can replace the first. A chop, thrust, kick and deflection need different paths. The tube can keep drawing across empty space after a stop. The ring reads as a symbol. |
| High | The defense-window glint samples the tip once, draws crossed planes with depth testing disabled and uses a single slot. Live arrows in [ProjectileClashEffects.ts](../../apps/web/src/effects/ProjectileClashEffects.ts) already sample nine trajectory positions, 14 ms apart, into a line. | Keep the arrow trajectory and timing cue. Give them separate rendering profiles. Occluded glints need an explicit accessibility treatment. |
| High | [CombatFeedback.ts](../../apps/web/src/feedback/CombatFeedback.ts) can hold on a miss. In main.ts, frozenUntil affects bind updates, guard sampling, swing sampling and actor updates. Several paths request a hold. | A cosmetic change can affect contact opportunities. Audit before lengthening stops. A held pose must never erase the other fighter's sweep. |
| Medium | [RenderPerformance.ts](../../apps/web/src/core/RenderPerformance.ts) caps high/low ratios at 1.5/1 and allows scale 0.7. main.ts chooses low initially on matching Android/iPad user agents. Antialiasing is chosen when constructing the renderer. | Lower resolution can amplify jagged edges. Record the actual drawing buffer and AA state on each device. Preserve soft opacity and silhouette at every tier. |

## Art direction and rules

Follow the [art specification §§7–10 and 15](indian-epic-art-audio-vfx-ui-ux-optimization-design.md), [real-time combat §20](continuous-time-tactical-combat-design.md), [performance checklist](performance-engineering.md) and [7b.4 reactions](../character-studio-c6-6-implementation-review.md). The target is grounded Indian epic fantasy. On sandstone, a normal walk may produce no visible dust at all. Weight comes from timing, resistance, texture and sound. Reserve persistent light, elemental colors, pressure rings and ground fracture for powers or actual environmental damage.

### 7b.5a • Foot contact and the first quality benchmark

1. In the skinned actor, sample the final heel or ball pivot after grounding and foot lock. Combine stance state, height above the local ground and previous downward velocity. Emit once on a new loaded contact per actor and foot. Keep heel-to-toe roll within one plant. Require lift before rearming. Suppress idle shuffles, reset, teleport, paused frames, hit-stop repeats and airborne kicks. A slide can emit a low scuff only with sustained tangential motion.
2. Query arena height, normal and surface at the sole. Offset the emitter a few millimetres along the normal. On clean stone use sound alone for a walk. For a hard stop, send one or two faint, irregular puffs along the braking direction. Loose soil can support a broader cloud and grit. Grass bends locally. Mud or water needs a separate splash profile when such terrain exists.
3. Prototype a small instanced quad batch with a mipmapped atlas of irregular, soft, commercially cleared dust masks, edge padding, random rotation and nonuniform stretch. Use normal premultiplied-alpha blending with matching texture/shader output, depth test on, depth writes off. Tint by surface and light. Fade the base against the floor plane. Use scene depth only if available and affordable.
4. Starting art values for a hard sandstone step are 6–14 cm initial width, peak alpha 0.08–0.18 after 30–60 ms, gentle expansion and complete dissipation in 180–350 ms. Break up the edge with a noise threshold moving through the mask. Keep the core translucent. Review at combat distance before close-ups.

**Pass** Walk, sprint, brake, pivot, dodge and kick on flat and uneven ground. Overlay sole, contact normal and event ID in diagnostic mode. Confirm one event per loaded plant, no floating center burst, hard square, luminous dust, floor seam or abrupt disappearance. Compare the same clip and seed with effects disabled to check foot sliding.

### 7b.5b • Shared events, material matching and sound

Extend [ImpactEffectDirector](../../apps/web/src/feedback/ImpactEffectDirector.ts) and its bounded duplicate suppression. Retain attachments, embedded arrows and surface marks. Give each contact a stable ID using actor, strike instance, hit index and contact sequence. Snapshot tick, point, normal, relative velocity, impulse, material pair, striking surface, outcome and phase. Allow a guard break and later body contact to be separate events. No confirmed contact means no hit burst, hit sound, decal or impact hold. A whoosh can still play.

Use one event for VFX, audio and camera. Add licensed sample variants with transient, resonance and optional low-frequency layers, voice limits and cooldowns. The present CombatAudio uses oscillators. A bind owns one sliding loop driven by pressure and relative speed. Stop it on separation, interrupt, defeat or reset. Avoid repeated parry bursts during a bind.

| Contact | Visible and audible response |
|---|---|
| Steel on steel | A few velocity-aligned hot streaks and a short metallic transient. Scraping follows the tangent. |
| Gada on a wooden shield | Small chips along the grain, low thud and existing arm yield. Metal rim sparks only on actual rim contact. |
| Blade on cloth or body | Local fabric response and directional reaction. Restrained cut mark only for a confirmed cut. No universal flare. |
| Edge on armour | Short glancing streak, appropriate metal sound, no cut through intact armour. |
| Arrow | Pinpoint splinter, armour tick or earth puff at the sampled impact. Preserve embedding and distinguish a missed arrow landing from hitting a fighter. |

### 7b.5c • Weapon-specific motion

Maintain separate short histories per actor, prop and strike. Sample posed material points after pose corrections. Use the actual sharp edge, head or arrow. Resample by distance and rotation, with a bounded vertex count. Taper ends, soften edges with screen-space derivatives and erode the tail by age. Reject long gaps. End the old path at contact on a stop, branch from it on deflection and let previous samples decay in world space. Clear on equipment changes and reset. Never bridge a teleport, feint, interrupted attack or separate combo hits.

| Family | Proposed motion and initial trail lifetime | Contact accent |
|---|---|---|
| Sword, talwar or khanda | Thin edge crescent, 80–150 ms. Speed controls glint. A thrust draws a short axial trace. | Narrow tangential sparks on metal. |
| Greatsword | Wider translucent swept band, 140–220 ms, with a soft broken tail. | Directional weight and grit only on a nearby loose surface. |
| Hand axe or battle axe | Short 60–120 ms torn wedge between heel and toe of the head. Keep the haft clear. | Chopping chips on wood, impact aligned with the cut. |
| Gada, mace or war hammer | Diffuse 70–140 ms head smear. Preserve the head silhouette. | Stronger recoil, sparse grit and bass. Local air distortion only after profiling. |
| Bow | Thin tapered strip along actual flight, 40–100 ms. Keep shaft and tip legible. | Brief release shimmer for charged shots and surface-specific landing. |
| Shield or kick | No blade ribbon. Use shield edge movement or a grounded scuff. | Preserve measured interception and real foot contact. |

These are prototype values. Use authored wind-up for a subtle moving highlight. Keep the existing defense cue separately readable. A convincing parry should still be evident with particles disabled.

### 7b.5d • Impact timing and environmental response

Use milliseconds and a single arbiter per exchange. Begin with zero hold on misses and light brushes, 30–55 ms for a meaningful fast parry and 65–100 ms for exceptional heavy contact. The current helper caps holds at 120 ms. Ten frames at 60 Hz would exceed that cap. Retain uninterrupted input and simulation. Prototype a blended presentation pose on the contacting arms only, with an independent authoritative pose for collision queries. If that separation is unavailable, defer extra freeze and use existing recoil. Check identical timed inputs with effects on and off.

Use direction from 7b.4 for a small camera impulse. Avoid repeated zoom. Reduced motion disables shakes, distortion, extra holds and flashes while preserving contact cues. Test localized dust or vegetation displacement from nearby fast weapon heads only where the surface supports it. Defer full-screen refraction, cloth simulation and terrain deformation until profiling justifies them.

### 7b.5e • Review and performance gates

- Review PC and tablet first, high and low settings with actual pixel ratio logged. Mobile remains secondary. Keep the same masks on low, reduce secondary counts and remove distortion first.
- Compare fixed-seed captures at playback speed and frame by frame for two simultaneous swings, counter whiff, guard break into a hit, bind release, arrow miss, interrupted swing and both fighters stepping. Verify unchanged damage, contact ticks, defense results and input windows.
- Record CPU and GPU frame times where available, p95 frame time, draw calls, transparency overdraw, active particles, evictions, allocations and texture bytes against the same scene with VFX off. Keep the existing 16.67/33.33 ms frame targets. Reserve pool capacity for important contacts and drop background dust first. Test disposal, resets and asset fallback.
- Release only after matched before/after captures and a visual review. Current evidence covers the original isolated dust only.

## Three.js library decision

| Option | Fit for Trilok | Check before adoption |
|---|---|---|
| Native Three.js instancing, BufferGeometry and shaders | Recommended first for sole dust, exact swept edges and arrows. Direct control over material anchors and interruption. | Own mask quality, batching, sorting and cleanup. |
| [three.quarks 0.16.0](https://www.npmjs.com/package/three.quarks/v/0.16.0) | First library trial for secondary particles. MIT. Published files include sprite, mesh and trail batches. Peer range ≥0.165.0 includes the installed renderer. | Pin in an isolated trial. Compare identical dust masks and a metal clash with native batches. Version 0.18.0 requires Three.js ≥0.182.0. Avoid an incidental engine upgrade. |
| [three-nebula 13.3.0](https://www.npmjs.com/package/three-nebula/v/13.3.0) | MIT particle alternative. Declared Three.js peer range ≥0.122.0 and <1.0.0 includes this build. | Benchmark maintenance cost, transparency ordering, pooling and bundle size before selecting it. |
| [Effekseer for WebGL](https://github.com/effekseer/EffekseerForWebGL) | Candidate for separately authored mythic effects if an artist workflow is needed. | Evaluate WebAssembly loading, shared WebGL state, depth integration and asset licenses separately. |

Package claims above use npm metadata and a dry-run file listing for Quarks. No runtime library was installed or benchmarked. A compatible peer range is only a first filter. Keep one particle backend after the comparison.

## 7b.5a implementation and evidence

The Lab now uses the final heel, ball and toe contacts after the pose and clearance passes. Each foot rearms after a lift and can emit once on landing. Ground height, normal, travel, braking and terrain select the response. Ordinary sandstone walking uses the existing step sound. Harder plants can emit soft dust. Outside the plinth, terrain uses a soil profile. The renderer uses one generated, mipmapped noise texture, instanced quads, premultiplied opacity and a tangent-plane fade. Reduced motion suppresses the puffs. The low tier retains the same shader and reduces their count. The previous root-based burst has been removed, including from proxy and legacy movement, which have no new sole detector.

![Isolated hard sandstone step using the new shader at both display settings](trilok-new-dust.png)

The diagnostic above forces a maximum-strength sandstone plant at ground height plus 4 mm with the same panel camera and times as the baseline. The low row requests a single puff. This checks the rendered edges and fade independently of how often the game requests a puff.

### Toe support check

A local Chromium probe requested a 3.6 m forward walk over 2.4 s with the review movement hook, opponent seed 7, fixed 30 Hz display and 80 sampled hero pose updates per run. It read the reverse-foot contacts after leg smoothing, relative to the calibrated floor under each point. For held feet during walk poses above 0.5 m/s, the samples were as follows.

| Measure | Original | With stance correction |
|---|---:|---:|
| Held foot samples | 66 | 66 |
| Heel / ball / toe tip pivots | 0 / 0 / 66 | 7 / 48 / 11 |
| Median heel height | 117.9 mm | 18.6 mm |
| Mean signed lowest contact height | 5.0 mm | 3.9 mm |
| Maximum lowest contact height | 90.7 mm | 19.7 mm |

The walks entered at different phases and speeds. These are observations from short samples, not paired frames or evidence for all fighters. The correction eases out excess pitch in standing and walking stance, leaves a steep push-off available and skips dedicated action clips. The vertical correction for a held walking foot is reach limited. A heel can still lift and a held foot can still briefly clear the floor. Check turns, starts, uneven terrain, sprint handoffs, kicks and attack footwork at normal speed on PC and tablet. No physical tablet measurements were taken.

## 7b.5b and 7b.5c implementation notes

The combat presentation uses a shared pool of 96 depth-tested fragments and separate 32-sample weapon histories for the two fighters. The physical guard, strike and arrow paths select contact positions. A guard break and the following body strike have independent event keys. A miss no longer adds a presentation hold. Damage, interception and reaction rules stay with the combat simulation.

The round shield uses its projected rim, boss and four studs to select metal feedback. These are material regions on the existing collision disc. They do not extend its collision volume. Armour uses the damage breakdown. Missed arrows use the existing ground plane.

The optional audio bank in `apps/web/src/feedback/foley.wav` contains edited original effects generated with Sound for Trilok. `Foley.ts` records clip offsets in 24 kHz mono frames. Playback limits one-shots to 14 concurrent sources and separates repeat starts of the same clip by 22 ms. The bind loop follows pressure and relative slip at the weapon anchors. UI and stage cues retain synthesized tones.

The native Three.js strips use posed weapon geometry and angular subdivision during fast turns. The inspected Quarks trail implementation expands a centerline. Keeping both material points on the moving weapon was the deciding factor. No runtime performance comparison was made. The prototype uses 135 ms for sword, 205 ms for greatsword, 102 ms for axe, 118 ms for blunt, 85 ms for thrust and 80 ms of sampled arrow flight.

Review at normal speed on tablet and PC. Check simultaneous swings, hard stops, combo transitions, a bind with changing pressure, a deflected arrow and a missed arrow landing. Check the sound mix on speakers with audio enabled. Heavy distortion, ground gouges, camera tuning and hit-stop retuning remain outside this pass.

## 7b.5d review

**Rendering.** The first visible wake copies the current framebuffer once per draw. Depth-tested strips and pressure fronts locally displace those pixels before blending the edge, filament and eroded inner layers. The colour copy costs four bytes per drawing-buffer pixel. Reduced motion bypasses this copy, pressure fronts, weapon sweeps, camera accents, actor flashes and contact holds. Arrows keep a visible flight cue. A flat background can make displacement hard to perceive.

**Flight.** The ballistic wake samples 120 ms of the existing trajectory. Two independent tail slots fade for 145 ms after retirement. Full player draw adds a pressure front at release. The projectile resolver still owns contacts and embedded arrows. A separate critical arrow FOV pulse has a 650 ms cooldown.

**Impact.** Draw-only arm and equipment snapshots blend back during the final third of a hold. A sword parry uses 46 ms and exceptional heavy contact uses up to 100 ms. Misses, ordinary flinches and kicks add no arm hold. The camera adds a downward accent on axe strikes. Axe audio attenuates movement sounds under the existing thud sample. Supported gamepads receive a short rumble on heavy blunt damage. Edge marks use a nearby struck-region bone and the sweep direction. Ground puffs follow a fast heavy head within 28 cm of the local surface. A downward pass within 3.5 cm adds debris, with a transient fracture pattern only when the blunt head reaches sandstone. These effects do not alter terrain or simulate cloth.

**Evidence.** Two scripted Chromium gameplay captures used opponent seed 7, classic controls, high quality, pixel ratio 1 and fixed 30 Hz playback. A sword slash at 1100 × 620 and a full-draw arrow at 960 × 720 with touch enabled were recorded at normal and quarter speed. These were short, staged actions. The captures predate the final arrow-tip softening and do not validate the contact mix or haptics. The arrow covered the planned 8 m encounter in a logged 150 ms flight. The same-frame comparison disabled displacement while retaining the visible ribbons.

A separate 512 × 512 WebGL test rendered a striped background with refraction off and on. Counting pixels with an absolute red-channel difference above 8 gave 2787 for sword, 10724 for greatsword, 327 for hand axe, 1034 for battle axe, 4611 for gada, 3774 for mace, 3768 for war hammer and 196 for the straight arrow. The retired arrow still displaced 425 pixels after 35 ms and zero after 170 ms. All sampled WebGL error codes were zero. These are shader checks, not performance or physical device results. The pose test compares the same timed sweep with the arm hold enabled and disabled. Full encounter parity, physical tablet frame time, hardware rumble and the wider 5e review remain unverified.

## 7b.5e validation and performance review

**Decision.** The controlled checks pass. Physical PC and tablet frame budgets and exact timing equivalence between independently loaded encounters remain open. No perceptual polish or balance changes are included in this pass.

### Gameplay and timing

Two short Chromium Gameplay Lab captures used seed 7, boss disabled, classic controls, the staged opponent, rush scenario, 960 × 540 viewport and fixed 30 Hz playback. Both requested a slash from 1.24 m after equipping the sword. The comparison disabled secondary effects, contacts' draw pose, overlay, dust, marks and pressure fronts in the diagnostic harness. Actor reaction, camera and combat rules remained enabled. Both produced a left-arm hit, a missed defence, 19 damage and 61 remaining HP.

| Observation | Enabled | Disabled |
|---|---:|---:|
| Attack start on the review clock (ms) | 6766.67 | 4000.00 |
| Separation near the authored cue (m) | 1.667 | 1.615 |
| Clip time near the cue (s) | 0.584 | 0.600 |
| Sweep contact after input (ms) | 608.67 | 600.00 |
| Resolution after input, rounded (ms) | 633 | 617 |
| Median / peak draw calls over 30 draws | 44 / 51 | 43 / 44 |

The two runs started after different loading intervals. The bodies already differed in spacing at the cue. An 8.67 ms contact difference cannot be attributed to effects from these captures. A future full replay should restore the same initial animation phase, move state and transforms before comparing every tick. Fixed-pose tests compare the actual sweep tick, reaction window, outcome and HP across full, scaled and disabled effects for deflection, guard break and uncovered strikes. The existing draw-pose test also compares sweeps after interpolation and restoration.

Isolated paired visual fixtures used the same camera and geometry for simultaneous swings, counter whiff, guard impact, release from a bind, missed arrow landing, interrupted swing and two foot plants. The scaled setting retained the trail silhouettes. The two foot-plant captures were pixel-identical. These fixtures exercise the renderer separately from the rules for entering or leaving each action.

### Reproducible rendering probe

Run `node scripts/measure-combat-vfx.mjs` with Playwright Chromium installed, or set `CHROMIUM_PATH` to a local Chromium executable. The probe uses a local Vite server and produces JSON. Each mode warms all relevant pressure-front slots and 18 frames, then measures 36 draws of two moving weapon strips, a solid arrow and repeated bursts. Off retains the board and arrow. Scaled retains the effects and skips the framebuffer copy. The intervals are wall time between draws. Submission includes the update and possible driver waits. Chromium used SwiftShader at pixel ratio 1, with antialiasing on for high and off for low. No GPU timer samples were available.

| Viewport and mode | Median / p95 interval (ms) | p95 submission (ms) | Median calls | Copy bytes per active draw |
|---|---:|---:|---:|---:|
| 1280 × 720 high, off | 16.3 / 37.6 | 1.6 | 7 | 0 |
| High, full | 25.2 / 51.7 | 1.8 | 13 | 3686400 |
| High, scaled | 22.5 / 56.6 | 1.0 | 13 | 0 |
| 1024 × 768 low, off | 16.6 / 16.9 | 0.5 | 7 | 0 |
| Low, full | 16.7 / 42.4 | 0.9 | 13 | 3145728 |
| Low, scaled | 16.6 / 28.6 | 0.8 | 13 | 0 |

Desktop p95 was above 16.67 ms in all three modes and worsened when scaled. Tablet-sized p95 fell below 33.33 ms when scaled. These are short software-renderer samples. The probe does not model a physical device or the whole arena. An untimed additive coverage pass counted transparent geometry before alpha masking. High covered 7.95% of pixels with 1.44 layers on average over covered pixels, peak 6. Low covered 10.13% with 1.16 layers, peak 2. Full and scaled coverage matched within each viewport.

Peak fragment / dust counts were 26 / 9 on high and 14 / 3 on low, with zero drops or evictions. The timed draws created no new WebGL buffers or textures. JavaScript heap allocations were not measured. Eight resets per mode returned to the same warmed active resource counts. Disposal left only the board's geometry and program and zero textures. The separate saturation test reserves 32 of 96 fragment slots for contacts and six of 20 dust slots for steps. Expired records leave the draw immediately.

### Scaling and diagnostics

Full refraction remains the starting setting for both tiers. With adaptation enabled, one second containing at least six eligible wake draws with at least half above 116% of budget suppresses refraction. Simulation-bound draws and isolated hitches are excluded. The system waits for eight seconds of accumulated headroom to restore it. The severe shadow fallback also suppresses the copy. Reduced motion and oversized drawing buffers skip the copy. Disable adaptive effects in the review tools to force full detail within hardware limits. Performance captures include copy status, wake texture bytes, active fragments and dust, drops and evictions.
