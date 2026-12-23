# Trilok gameplay controls and performance plan

This plan records the decision to give players direct movement control. It resolves the movement question in [the combat design](continuous-time-tactical-combat-design.md) §30. Sections 7, 8, 22 and 23 still govern intent, commitment, shared rules and simulation timing. Phase D slices 1–8 are in playtesting. Hybrid is the default for normal skinned play. See the [implementation review](../character-studio-c6-6-implementation-review.md) for current bindings and limitations. The thresholds below remain provisional.

## Phase C, Slice 5 — performance and timing

Measure actual draws against real elapsed time independently of the 60 Hz fixed combat clock. Include slow frames and hitches in reported frame times. Exclude background-tab gaps and loading from quality decisions. Report render FPS, simulation steps per second, catch-up work, frame-time percentiles, CPU work, GPU time where supported, drawing-buffer resolution, draw calls, triangles and shadow size. Keep detailed instrumentation optional.

Run combat, movement, pose sampling, swept contact and input-dependent state on fixed ticks. Present once per draw. Quality changes may adjust shadow and pixel budgets without changing simulation, reach, character scale or timing. Aim for stable 60 FPS on capable hardware and stable 30 FPS on constrained mobile devices. These are targets. Profile real hardware before attributing cost to skinning, IK, collision, shadows, environment, effects, DOM or allocation. Compare identical encounters, camera, viewport and quality settings. Check frame-time tails as well as averages.

## Phase D, Slice 1 — movement, camera and shared input

Translate device-specific input into move and look vectors, held states and timestamped press, release and cancel events. Feed the same character intent resolver and legal action scheduler on each platform. Clear inputs on blur, focus loss, pause and pointer cancellation. Keep bindings remappable and provide keyboard alternatives. Suppress browser shortcuts only while gameplay owns input.

Use camera-relative WASD, mouse look, Shift to sprint, Space to jump, Q to toggle target lock, wheel to switch targets and Escape to pause and release the pointer. Move restart into pause. Retire conflicting shortcuts including D for dodge, Space for attack and Q to cycle. Reserve Ctrl for a possible lower stance.

Free movement uses acceleration, braking, terrain, arena boundaries, body collisions, equipment limits and the applicable 7 m/s cap. Normalize diagonals. Sprint drains stamina. Validate jump takeoff, clearance, landing, airborne commitment and recovery. Locked movement uses advance, retreat and strafe relative to the target. Include free, softly assisted and locked camera modes with obstruction handling, shoulder framing and predictable orientation. Cinematic cues must preserve control.

Manual control replaces automatic chasing, retreat and spacing for the player. Retain authored steps and lunges and optional assisted movement. AI keeps tactical footwork. Blend steering down through preparation and commitment. Respect dodge trajectories, impact displacement, stagger and knockdown. Audit available locomotion and transition clips before adding executions.

## Phase D, Slice 2 — combat and HUD

| Input | Intended behaviour |
| --- | --- |
| Left mouse | Tap to strike. Repeat to request one follow-up. Hold and release to prepare and commit a heavy attack. |
| Right mouse | Hold guard. Time a press for parry or deflection. Respect weapon capabilities and threats. |
| Middle mouse or left Alt | Dodge relative to movement. With no direction, choose an appropriate evasion. |
| F | Close action such as kick or shove. |
| R | Equipped martial technique. |
| E | Equipped special. Consider a hold wheel when multiple powers exist. |
| 1, 2, 3 or hold Tab | Equipped slots or weapon and ability wheel. |

With a bow, tap for a legal quick shot, hold to draw and release to fire. Right hold aims precisely. Prototype timed defensive presses without accidentally firing, cancelling or consuming a charged response. Preserve manual aim, moving accuracy, nock time, trajectory and stamina.

Keep the arena readable. Move the persistent command deck, stance cards, build details, restart, technical metrics and long prompts into assistance, pause or DEV. Show compact health, stamina, Energy, relevant posture, weapon, ability and target information. Show a reticle only while aiming. Prefer body cues, weapon glints and brief contextual feedback. Retain accessible textual alternatives and existing diagnostics.

## Phase D, Slice 3 — phones and tablets

Support landscape first and a usable portrait layout. Respect safe areas, thumb reach and left-handed configurations. Use a floating left joystick with an outer sprint threshold and optional sprint lock. Right-side empty space controls the camera. Tap an opponent to lock. Provide translucent attack, guard, dodge, jump, special and weapon controls. Support hold, release and repeat gestures consistently. Use a weapon wheel and contextual secondary controls. Keep the centre unobstructed. Adapt spacing to phones and tablets, with adjustable layout, opacity and size planned.

Give each pointer its own role and capture. A second finger must never cancel another finger's action. Verify moving while aiming, drawing, guarding or rotating, directional dodge, interrupted touches, rotation and resuming after backgrounding. Test on real Android hardware.

## Phase D, Slice 4 — chains, techniques and opponent adaptation

Begin visible preparation immediately. Prototype light below 200 ms, heavy from 200 ms and charged above 650 ms only where clips support a clean branch. Offer a dedicated heavy binding when needed. Allow legal pre-commit cancellation. Apply effort once at commitment. Heavier attacks carry greater effort, vulnerability, posture impact and recovery. Keep stamina, Energy, health and posture separate. Martial techniques and future supernatural powers have distinct equipment and progression needs.

Use weapon-specific transition graphs and one buffered follow-up. Repeated clicks request legal transitions without waiting for an OS double-click. Test light chains, heavy finishers, kick, dodge strike, riposte, sprint and descending attacks. Consider movement direction, reach, target condition, mass and mastery. Preserve momentum and lock direction at commitment. Adapt AI to player-controlled spacing under the same rules. Leave predictive interception and clashes or binds for 7b.2 and 7b.3.

## Future controllers

Map left and right sticks to movement and camera, L3 to sprint and R3 to lock. Use RB/R1 for light, RT/R2 for heavy, LB/L1 for guard, LT/L2 for aim or modifier, B/Circle for dodge, A/Cross for jump, X/Square for technique, Y/Triangle for special, D-pad for weapons and Menu/Options for pause. Console implementation is deferred.

See [Performance engineering across Trilok](performance-engineering.md) for the project-wide checklist and Phase C, Slice 5b optimization sequence.

## D15 mobile stability pass — device validation pending

The Android hybrid capture on build 44907131 (384 × 688, Low, bow against sword and shield) recorded 26 intervals of at least 100 ms in 60.7 seconds. Nineteen occurred in the first six sample windows. The worst interval was 513.2 ms on entry to defeat. GPU timing was unavailable. This capture predates the steering adjustments in c4cbe3b.

Live hybrid and direct input now share a 50 ms maximum wall-time advance with the game clock. During a longer stall the whole encounter slows, including deadlines. There is no deferred burst. Each simulation step still samples movement and contacts at 60 Hz. Fixed review steps retain their requested duration. Optional clips load two at a time per actor during play, so some variants may become available later. Required and on-demand clips bypass the queue. Rigid melee parts share finishes within a prop, and drop hulls are sampled before batching.

On physical phones and tablets, record the build, quality, orientation and seed. Compare the first exchanges, sustained combat and the ending separately. Check frame-time tails, hitches, peak steps and simulation rate alongside FPS. A lower simulation rate during sustained stalls is a tradeoff to track. Verify steering release, precision drag, weapon changes and both endings. Chromium emulation covers layout and input only.
