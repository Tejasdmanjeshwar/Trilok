# Continuous-Time Tactical Combat

## Combat Design Document & Expected Outcomes

**Project:** Third-person RPG combat system\
**Target implementation:** Three.js\
**Document status:** Design baseline / prototype specification\
**Scope:** Real-time presentation with an internally managed tactical
action economy\
**Primary reference:** The uploaded King Robert vs. Rhaegar duel video,
as discussed in the design conversation

------------------------------------------------------------------------

## 1. Executive Summary

The combat system should feel like a continuous real-time fight. The
player should not experience conventional alternating turns, action
menus after every move, or enemies politely waiting for their turn.
Underneath the presentation, however, the game uses a structured action
economy: commitment, readiness, recovery, initiative, threat timing, and
temporary opportunities determine what each combatant can do.

The central design principle is:

> Build a real-time combat simulation whose internal action economy
> provides the tactical structure traditionally supplied by turns.

Combatants act concurrently. They create threats, respond to threats,
exploit openings, reposition, recover, and contest initiative. The game
presents these interactions as a continuous exchange.

The system must generalize across:

-   Melee versus melee, including light, medium, heavy, short-reach and
    long-reach weapons.
-   Ranged versus ranged.
-   Ranged versus melee.
-   Mixed delivery types, including contact attacks, projectiles and
    area effects.
-   Different character attributes, equipment, mastery levels and
    fighting styles.
-   One-on-one encounters first, with a scalable foundation for multiple
    combatants later.

The combat engine should not be a collection of matchup-specific
scripts. It should use shared action, threat, response, collision,
resolution and consequence systems, with weapon-specific data and
specialized interaction handlers where required.

### 1.1 Design pillars

1.  **Continuous-time simulation:** Combatants act concurrently; there
    are no visible turns.
2.  **Intent-driven action economy:** Player intent is interpreted
    through weapon, context, readiness and available transitions.
3.  **Universal threat-and-response framework:** Attacks create
    time-dependent threats that can be answered in different ways.
4.  **Weapon-defined identity:** Weight, reach, speed, force,
    trajectory, commitment and recovery create distinct rhythms.
5.  **Tactical decisions through events:** Meaningful choices emerge
    from telegraphs, clashes, openings, reloads, staggers and positional
    changes.
6.  **Credible physical interaction:** Weapons and bodies respond to
    contact, force, angle and momentum.
7.  **Readable feedback:** The player can understand what happened and
    why.
8.  **RPG progression without replacing player skill:** Attributes and
    mastery influence capability and consistency, while player decisions
    and timing remain meaningful.

------------------------------------------------------------------------

## 2. Experience Goals

### 2.1 What the player should experience

The player should perceive:

-   A fight that is continuously unfolding.
-   Opponents who observe, threaten, attack, defend and reposition
    without waiting for formal turns.
-   Attacks with readable anticipation, meaningful execution and
    consequential recovery.
-   Different weapons producing different rhythms and tactical problems.
-   Defence as a choice with trade-offs, not a universal answer.
-   Weapon contact as an interaction, not merely an animation or damage
    event.
-   Opportunities emerging naturally from commitment, missed attacks,
    reloads, displacement and loss of balance.
-   RPG progression influencing what a character can do without turning
    combat into a dice-only outcome.
-   Cinematic presentation that reinforces, but does not obscure, combat
    mechanics.

### 2.2 What the player should not experience

Avoid:

-   "Your turn" / "Enemy turn" presentation.
-   Enemies freezing while the player selects an action.
-   Mandatory menus after every attack.
-   Every action having an identical duration or recovery.
-   Universal block/parry/dodge answers that work equally against all
    threats.
-   Attacks that deal damage simply because an animation reached a
    particular frame.
-   Characters snapping instantly between poses or locations.
-   Guaranteed follow-up attacks after every successful defence.
-   Excessive hit-stop, camera shake or slow motion that interrupts
    normal combat.
-   A system in which attributes randomly decide outcomes that the
    player could reasonably read or influence.

------------------------------------------------------------------------

## 3. Core Mental Model: Exchanges of Advantage

The unit of combat is not a turn. It is an **exchange of advantage**.

A combatant commits to an action. That commitment changes their
available options. The action creates a threat. The opponent may
recognize and answer it. The interaction produces a result, which
changes readiness, position, balance, stamina, health and initiative.

An exchange can overlap with another exchange. One character may already
be recovering while the opponent begins a counter. A projectile may
still be travelling while its shooter prepares another shot. A fighter
may be moving while maintaining a guard or aiming, if the action allows
it.

### 3.1 Initiative

Initiative is a continuously changing advantage state, not a token
passed between characters.

It reflects who currently has the better opportunity to dictate the next
exchange. It can be influenced by:

-   Current commitment.
-   Recovery remaining.
-   Threat timing.
-   Position and facing.
-   Weapon reach.
-   Balance and poise.
-   Stamina and fatigue.
-   Whether a weapon is displaced or bound.
-   Whether a character is aiming, reloading, recovering or staggered.
-   Available action transitions.

Initiative should not be a single deterministic "who goes next"
variable. It may be represented as a set of contextual advantages, such
as attack advantage, positional advantage, defensive advantage and range
advantage.

### 3.2 Action economy

The internal action economy is governed by:

  -----------------------------------------------------------------------
  Concept                             Meaning
  ----------------------------------- -----------------------------------
  Commitment                          How strongly the current action
                                      restricts other actions

  Readiness                           Whether the character can initiate
                                      a meaningful new action

  Recovery                            Remaining time or conditions before
                                      particular actions become available

  Tempo advantage                     Current ability to pressure,
                                      interrupt or exploit the opponent

  Threat window                       Time until an attack can affect a
                                      target, and how long danger
                                      persists

  Opportunity window                  How long a vulnerability or
                                      advantageous response remains
                                      available
  -----------------------------------------------------------------------

These are not visible action points. They are simulation concepts.

------------------------------------------------------------------------

## 4. Three Core Clocks

The combat simulation should reason about three related but independent
clocks.

### 4.1 Action clock

Tracks the phase and progress of each character's current action:

1.  Anticipation / startup.
2.  Active execution.
3.  Recovery.

Not every action needs all three phases in the same form. A projectile
action may include preparation, aim, release and reload. A dodge may
include initiation, evasion window and recovery.

### 4.2 Threat clock

Tracks when an active threat can affect another combatant.

Examples:

-   Melee: estimated time until the weapon reaches a targetable region.
-   Projectile: time until impact or interception.
-   Area attack: time until an area becomes dangerous and how long it
    remains dangerous.
-   Grapple: time until contact or control is established.
-   Persistent hazard: duration and spatial coverage.

Threat time must be recalculated when relevant conditions change, such
as target movement, projectile trajectory, attack redirection or
environmental obstruction.

### 4.3 Opportunity clock

Tracks how long a useful opening remains available.

Examples:

-   Opponent's attack recovery.
-   Exposed body region.
-   Unbalanced posture.
-   Weapon displaced from guard.
-   Reloading or drawing commitment.
-   Weapon bind that restricts one participant.
-   Opponent committed to a movement that cannot be redirected quickly.

An opportunity is contextual. It should not automatically guarantee a
hit or a successful follow-up.

------------------------------------------------------------------------

## 5. Combatant State Model

Each combatant has a continuous state assembled from several dimensions
rather than one monolithic state machine.

### 5.1 Action state

Possible high-level states:

-   Idle / assessment.
-   Guarding.
-   Moving / repositioning.
-   Preparing attack.
-   Executing attack.
-   Recovering.
-   Aiming.
-   Releasing projectile.
-   Reloading / drawing / rearming.
-   Evading.
-   Parrying / deflecting.
-   Weapon bind.
-   Staggered / displaced.
-   Knocked down.
-   Recovering from fall.
-   Grappling / controlled.
-   Disabled / defeated.

These states should not all be mutually exclusive. For example, a
character may move while aiming or maintain a guard while repositioning.
Use capability flags and layered state where appropriate.

### 5.2 Capability model

Each action declares which capabilities it permits or restricts:

-   Can translate?
-   Can rotate?
-   Can aim?
-   Can guard?
-   Can parry?
-   Can attack?
-   Can interrupt?
-   Can transition to another action?
-   Can be interrupted?
-   Can be displaced?
-   Can change target?

This avoids globally locking the character whenever an animation begins.

### 5.3 Character resources

Keep at least these concepts distinct:

  -----------------------------------------------------------------------
  Resource                            Role
  ----------------------------------- -----------------------------------
  Health                              Physical injury and defeat

  Stamina / exertion                  Capacity to sustain demanding
                                      actions

  Balance / poise                     Ability to resist displacement and
                                      maintain control

  Readiness                           Action availability, derived from
                                      current action and recovery

  Mastery                             Learned capability and action
                                      proficiency

  Equipment condition, if used        Weapon or armour degradation
  -----------------------------------------------------------------------

Do not collapse health, stamina and balance into one generic meter.

### 5.4 Reactions

Reactions should depend on:

-   Contact location.
-   Contact direction.
-   Contact force and relative speed.
-   Weapon and material.
-   Armour and protection.
-   Current action and posture.
-   Balance and stamina.
-   Whether the character was attacking, guarding, moving or recovering.

Possible reactions include head snap, shoulder displacement, arm recoil,
torso rotation, weapon displacement, compensating step, stagger, guard
break, knockback, fall, pain response and balance recovery.

------------------------------------------------------------------------

## 6. Universal Combat Pipeline

All combat styles use the same broad pipeline.

1.  **Intent selection:** Player or AI expresses an intention.
2.  **Context evaluation:** Evaluate weapon, stance, range, facing,
    threat, readiness, resources and legal transitions.
3.  **Action selection:** Choose a valid action from the relevant action
    library.
4.  **Action execution:** Drive animation, movement, rotation and
    procedural control.
5.  **Threat generation:** Create a spatial and temporal threat
    representation.
6.  **Threat interaction:** Evaluate avoidance, interception, defence,
    collision, obstruction and interruption.
7.  **Combat resolution:** Classify the interaction.
8.  **Consequence application:** Apply damage, stamina, balance,
    displacement, recovery and status changes.
9.  **Advantage update:** Re-evaluate initiative and opportunities.
10. **Presentation:** Trigger contextual animation, sound, camera and
    effects.

The pipeline is shared, but individual interaction handlers may be
specialized. For example, weapon-to-weapon contact, projectile
interception and area-effect resolution require different geometry and
rules.

------------------------------------------------------------------------

## 7. Intent-Driven Controls

The player should communicate what they want to accomplish, not select
from a huge list of every possible animation.

### 7.1 Intent layer

Core intents:

-   Attack.
-   Defend.
-   Counter.
-   Evade.
-   Approach.
-   Disengage.
-   Reposition.
-   Exploit an opening.
-   Aim / fire.
-   Interrupt.
-   Change weapon or stance, where supported.

### 7.2 Contextual interpretation

The game evaluates:

-   Equipped weapon and weapon profile.
-   Current stance and action.
-   Opponent's weapon and action.
-   Opponent's position and facing.
-   Active threats and estimated impact times.
-   Distance and relative movement.
-   Character readiness and resources.
-   Available animation transitions.
-   Character attributes and mastery.

### 7.3 Intent does not guarantee an outcome

The same intent may produce different actions or results.

For example, "Counter" against an incoming sword attack may become:

-   A parry if timing, facing and weapon orientation allow it.
-   A deflection if the contact angle favours redirection.
-   A retreating counter if the opponent is too far away.
-   A failed or late defensive response if the threat is already too
    close.
-   A different contextual action if the character is recovering or
    off-balance.

The player chooses the goal; the simulation determines the feasible
execution.

### 7.4 Input buffering

Allow intent buffering where appropriate. The player can express a
defensive or follow-up intention before the current animation reaches a
legal transition point.

Buffering must not make impossible actions happen retroactively. The
action begins at the earliest valid transition, and the system should
communicate when the character cannot respond in time.

------------------------------------------------------------------------

## 8. Action Design

Every action needs a data definition independent of its animation clip.

### 8.1 Common action phases

For ordinary melee attacks:

1.  **Anticipation / startup:** Weight shift, weapon preparation,
    telegraph and commitment.
2.  **Active:** The weapon can create a threat and make contact.
3.  **Recovery:** The character restores balance, retracts or redirects
    the weapon and regains options.

For ranged attacks, use phases such as:

1.  Target acquisition.
2.  Preparation / draw / load.
3.  Aim.
4.  Release.
5.  Projectile travel.
6.  Reload / recovery.

For defensive actions:

-   Initiation.
-   Effective response window.
-   Follow-through / recovery.

For movement actions:

-   Initiation.
-   Movement or evasion window.
-   Deceleration / recovery.

### 8.2 Attack definition properties

Each attack should define:

-   Unique ID.
-   Weapon and action category.
-   Animation clip and playback controls.
-   Startup, active and recovery timings.
-   Movement and rotation permissions.
-   Attack direction and trajectory.
-   Reach and effective contact region.
-   Collision geometry and sampling configuration.
-   Damage profile.
-   Force and balance damage.
-   Guard pressure and penetration.
-   Stamina cost.
-   Commitment and interruption resistance.
-   Vulnerability windows.
-   Legal transitions and chain options.
-   Targeting and facing constraints.
-   Audio and presentation events.

Timings should be tuned by playtesting. Any numerical timings in
prototypes are starting values, not universal standards.

### 8.3 Commitment and cancellation

Not every action should be fully cancellable or completely locked.

Define per-action transition rules:

-   Early startup may permit redirection or cancellation.
-   Some actions may allow a defensive cancel at a cost.
-   Active attacks may be difficult or impossible to cancel.
-   Recovery may permit specific chains or defensive transitions.
-   Heavy committed actions may resist interruption but expose the user
    to positional punishment.
-   Ranged preparation may permit movement at reduced speed, while
    reloads or heavy draws may restrict it.

The goal is readable commitment without sluggish controls.

------------------------------------------------------------------------

## 9. Weapon Profiles and Generalization

Do not create a separate combat engine for each weapon matchup.

Separate the **weapon profile** from the **action library**.

### 9.1 Weapon profile dimensions

  -----------------------------------------------------------------------
  Dimension                           Meaning
  ----------------------------------- -----------------------------------
  Delivery type                       Contact, projectile, area/effect; a
                                      weapon may support more than one

  Weight                              Handling burden and momentum
                                      characteristics

  Reach                               Effective threat distance

  Handling speed                      How readily the weapon can be
                                      accelerated, redirected and
                                      recovered

  Force                               Potential to transfer impact and
                                      displace

  Precision                           Ability to place attacks accurately

  Penetration                         Effectiveness against protection

  Guard capability                    Blocking, parrying, deflecting and
                                      coverage characteristics

  Recovery profile                    Recovery burden for attacks,
                                      defence and reload

  Control                             Ability to bind, hook, trap or
                                      manipulate an opponent's weapon

  Ammunition / charge                 Resource requirements, where
                                      applicable
  -----------------------------------------------------------------------

These dimensions should not be treated as simplistic linear bonuses.
They interact with attack geometry, character capability and situation.

### 9.2 Example weapon identities

**Dagger / light blade** - Fast initiation and recovery. - Short
reach. - Quick redirection. - Good close-range pressure. - Limited
ability to absorb heavy weapon force. - Needs positional advantage
against longer weapons.

**Longsword** - Medium reach and adaptable attack paths. - Can slash,
thrust, parry, deflect and bind. - Balanced attack and defence
options. - Strong dependence on facing, timing and weapon alignment.

**Warhammer / heavy blunt weapon** - Deliberate preparation and greater
commitment. - High impact and guard pressure. - Significant balance
consequences. - Large or forceful attack paths. - More demanding
recovery and redirection. - Dangerous when it connects, punishable when
it misses or is evaded.

**Spear** - Long reach and linear thrust threats. - Strong distance
control. - Vulnerable to close-range pressure if the opponent gets
inside effective use distance. - May support sweeps, butt strikes,
bracing or thrown variants depending on design.

**Axe** - Strong cutting attacks and potential hooking/control
interactions. - Distinct attack arcs and recovery. - Can create
different guard and armour interactions from a sword.

**Bow** - Draw, aim, release and projectile travel. - Accuracy
influenced by aim time, movement, posture and mastery. - Can maintain
pressure through projectile threats and suppression.

**Crossbow** - Loading commitment and powerful release. - Reload
vulnerability. - Different movement restrictions and readiness rhythm
from a bow.

------------------------------------------------------------------------

## 10. Melee Versus Melee

All melee interactions use contact-based threats, but the outcome
depends on weapon profiles, action timing, geometry, relative force,
position and response.

### 10.1 Light versus heavy

Light weapon strengths: - Faster initiation. - Shorter recovery. -
Easier redirection. - More frequent opportunities to exploit openings. -
Better ability to change attack direction.

Heavy weapon strengths: - Greater impact. - Higher balance damage. -
Greater guard pressure. - Stronger space control. - Greater punishment
when a committed attack connects.

Neither class should be universally superior.

Example exchange:

1.  Heavy fighter begins an overhead attack.
2.  Light fighter reads the threat.
3.  Light fighter attempts a quick interrupt.
4.  The heavy attack may continue if its commitment and resistance
    exceed the disruption.
5.  The light fighter must evade, intercept or risk taking the impact.
6.  If the heavy attack misses, its recovery can create a counter
    opportunity.

The outcome should depend on timing, range, action properties and
character capabilities, not a fixed "light beats heavy" rule.

### 10.2 Light versus light

Focus on: - Tempo and precision. - Feints and counters. - Quick attack
versus evade. - Attack versus parry. - Interception and simultaneous
contact. - Positional advantage. - Combo pressure and chain
restrictions.

Prevent endless pressure through recovery, stamina, positional
displacement, chain constraints and defensive opportunities.

### 10.3 Heavy versus heavy

Focus on: - Deliberate preparation. - Large attack trajectories. -
Strong force transfer. - Weapon clashes with consequences. - Guard
pressure. - Balance contests. - Displacement and recovery. - Potential
attack trades when neither fighter can or chooses to disengage.

The fight should feel like a contest for physical control, not merely
two slow damage sources.

### 10.4 Long reach versus short reach

Reach should affect the space in which a weapon can create credible
threats, not simply add a numerical attack radius.

The long-reach fighter can control approach lanes. The short-reach
fighter needs to close distance, use cover or angles, evade the attack
line, or exploit the long weapon's difficulty at close range.

Spear versus sword examples: - Thrust versus sidestep. - Thrust versus
parry or deflection. - Forward interception. - Sweep versus retreat. -
Sword fighter closes distance. - Spear user retreats, changes grip or
uses close-range actions.

### 10.5 Melee action vocabulary

**Offence** - Horizontal, vertical, diagonal, rising and backhand
cuts. - Thrusts. - Overhead attacks. - Sweeps. - Lunges. - Charged
attacks. - Rotational attacks. - Pommel, haft, elbow, shoulder and kick
attacks. - Feints, combo continuations, counters and ripostes.

**Defence** - High, low and cross-body guard. - Directional block. -
Timed parry. - Deflection. - Dodge, sidestep, duck, lean, retreat and
pivot. - Guard break response. - Balance recovery.

**Weapon interaction** - Clash. - Parry. - Deflection. - Bind. - Bind
pressure. - Bind disengagement. - Bind counter. - Weapon trapping. -
Guard displacement. - Guard penetration. - Disarm attempts, if
supported.

**Body reactions** - Head snap. - Shoulder and arm recoil. - Torso
rotation. - Foot recovery step. - Stagger. - Guard break. - Knockback. -
Fall and get-up. - Contextual pain and injury reactions.

------------------------------------------------------------------------

## 11. Weapon Contact and Collision

Weapon contact must be a first-class gameplay event. It is not simply a
mesh overlap or a generic block animation.

### 11.1 Collision categories

-   Weapon versus weapon.
-   Weapon versus body.
-   Weapon versus armour.
-   Weapon versus shield.
-   Weapon versus environment.
-   Projectile versus weapon.
-   Projectile versus shield.
-   Projectile versus body or environment.

### 11.2 Animation-driven swept collision

For Three.js, use animation-driven transforms with collision sampling.

Recommended initial approach:

1.  Track important weapon points in world space.
2.  For a sword, sample the base, middle and tip of the blade.
3.  Store previous and current transforms.
4.  Test the swept volume between previous and current positions.
5.  Use capsule, segment or other appropriate swept tests.
6.  Detect contact against opponent weapon and body collision volumes.
7.  Calculate contact point, approximate normal, relative velocity and
    attack context.
8.  Send contact data to the interaction resolver.

This reduces tunnelling when a weapon moves quickly between frames.

For a hammer, use distinct collision shapes for the head and handle. For
a spear, sample the shaft and tip according to the attack type.

### 11.3 Animation events are not sufficient for hit detection

Animation events can activate or deactivate a hit window. They should
not be the sole source of truth for whether a hit occurred.

The actual hit must be established by spatial collision and combat
rules.

### 11.4 Contact classification

A contact may resolve as:

-   Clean body hit.
-   Glancing body hit.
-   Armoured hit.
-   Blocked hit.
-   Weapon clash.
-   Successful parry.
-   Deflection.
-   Bind.
-   Guard displacement.
-   Guard penetration.
-   Environment impact.
-   No effective contact.

A collision is not automatically damage.

### 11.5 Contact evaluation inputs

Evaluate: - Contact point. - Contact normal. - Relative velocity. -
Weapon orientation. - Attack trajectory. - Weapon collision region. -
Defender guard orientation. - Defender action and timing. - Weapon and
armour properties. - Character strength, balance and mastery. - Existing
commitments and recovery.

The same attack can produce different outcomes depending on the
defender's response and the geometry of contact.

------------------------------------------------------------------------

## 12. Weapon Binds and Sustained Contact

Weapon binding deserves its own subsystem.

A bind occurs when weapons remain in meaningful contact rather than
separating immediately.

Possible sequence:

1.  Two weapons collide.
2.  The contact geometry and relative motion indicate sustained
    engagement.
3.  The combat resolver enters a bind state.
4.  Both characters' weapon and body poses are adjusted to maintain
    plausible contact.
5.  Each character may attempt pressure, redirection, disengagement or a
    contextual counter.
6.  The bind resolves through leverage, timing, strength, weapon
    geometry and action choice.
7.  Characters transition into separation, displacement, a new attack or
    another interaction.

Possible bind outcomes: - Pressure advantage. - Weapon displacement. -
Bind disengagement. - Bind counter. - Close-quarter strike. - Forced
retreat. - Temporary stalemate.

Do not force every weapon clash into a bind. A brief impact and
separation should remain a distinct result.

------------------------------------------------------------------------

## 13. Ranged Versus Ranged

Ranged combat should use the same action economy and threat framework,
but its rhythm is based on acquisition, preparation, aim, release,
projectile travel and reload.

### 13.1 Ranged action phases

1.  Target acquisition.
2.  Weapon preparation, draw or load.
3.  Aim.
4.  Release.
5.  Projectile travel.
6.  Reload or recovery.

Projectile travel is independent of shooter recovery. An archer may
begin preparing another arrow while the previous arrow is still in
flight, if the weapon and action rules permit it.

### 13.2 Ranged decisions

-   Acquire or change target.
-   Aim longer for accuracy.
-   Release quickly under pressure.
-   Lead a moving target.
-   Reposition.
-   Take cover.
-   Suppress an opponent.
-   Interrupt an opponent's preparation.
-   Reload or change weapon.
-   Exploit an opponent's reload window.

### 13.3 Weapon-specific ranged rhythms

**Bow:** Draw time, aim, projectile arc, movement while aiming and
release timing.

**Crossbow:** Loading commitment, powerful release, reload vulnerability
and possible movement restrictions.

**Throwing weapon:** Quick release, limited ammunition, range and
recovery considerations.

**Firearm, if included:** Aim, firing, recoil, ammunition, reload and
weapon-specific handling.

**Magic:** Cast preparation, targeting, projectile or area-effect
creation, interruption and resource requirements.

### 13.4 Suppression

Suppression is a meaningful outcome even when no damage occurs.

A shot striking nearby or threatening a location may cause an opponent
to: - Take cover. - Change position. - Lose aim stability. - Delay an
attack. - Abandon a firing lane. - Choose a different route.

Suppression should be driven by credible threat, proximity, character
training and context. Avoid making every near miss produce an
exaggerated reaction.

------------------------------------------------------------------------

## 14. Ranged Versus Melee

This matchup is primarily about controlling distance and managing
overlapping threat ranges.

### 14.1 Spatial regions

**Long range** - Ranged fighter has time to acquire, aim and fire. -
Melee fighter approaches, uses cover or changes direction. - Projectile
threats influence movement.

**Approach range** - Threats overlap. - Melee fighter may threaten
interruption. - Ranged fighter must decide whether to release, retreat,
switch weapon, evade or defend. - Quick shots and movement become
important.

**Contact range** - Melee fighter can create immediate contact
threats. - Ranged fighter may need a sidearm, emergency defence, shove,
kick, grapple or disengagement. - Bow or crossbow effectiveness may be
constrained by space and preparation time.

These are contextual ranges, not rigid distance bands.

### 14.2 Example: sword fighter versus archer

1.  Archer detects the sword fighter.
2.  Archer begins drawing.
3.  Sword fighter approaches, potentially using cover or changing
    direction.
4.  Archer releases a shot.
5.  Sword fighter evades, blocks where plausible, takes cover or is hit.
6.  Sword fighter continues closing.
7.  Archer repositions while preparing another shot, if possible.
8.  Melee threat becomes immediate.
9.  Archer chooses a quick shot, retreat, sidearm, emergency defence or
    other valid action.
10. If contact occurs, the melee interaction system resolves the next
    exchange.

The archer does not automatically finish a full attack cycle merely
because preparation began. The approaching fighter can create enough
threat to force a response.

Likewise, the melee fighter does not automatically win at a distance
threshold. The ranged fighter may have defensive actions and
opportunities to disengage.

------------------------------------------------------------------------

## 15. Area and Effect-Based Threats

The shared framework should also support:

-   Explosions.
-   Ground slams.
-   Expanding shockwaves.
-   Fire or poison zones.
-   Traps.
-   Persistent hazards.
-   Magic fields.
-   Environmental hazards.

Each effect defines: - Spatial coverage. - Activation time. -
Duration. - Damage or consequence profile. - Whether it can be blocked,
avoided, interrupted or mitigated. - Whether it persists or changes over
time. - Whether it affects allies, enemies or both.

An area attack should create a threat field rather than pretending to be
a melee weapon or projectile.

------------------------------------------------------------------------

## 16. Defence and Response Design

Defence should be contextual and carry trade-offs.

  -----------------------------------------------------------------------
  Response                Benefit                 Cost / limitation
  ----------------------- ----------------------- -----------------------
  Block                   Maintains position and  Stamina, balance and
                          can prevent damage      guard pressure

  Parry                   Can redirect and create Timing and orientation
                          advantage               requirement

  Deflect                 Moves threat off-line   May not create a full
                                                  counter opportunity

  Dodge                   Avoids a trajectory     Position loss and
                                                  recovery

  Sidestep                Avoids a line while     Requires space and
                          maintaining proximity   correct direction

  Retreat                 Creates distance        Gives up ground and may
                                                  be chased

  Interrupt               Stops or disrupts       Risk if timing or force
                          preparation             is insufficient

  Absorb                  Accepts some impact to  Injury, stamina or
                          preserve another        balance cost
                          objective               

  Take cover              Blocks or reduces       Limits movement and
                          certain ranged threats  sightlines

  Counter                 Exploits commitment or  Requires a valid
                          opening                 opportunity
  -----------------------------------------------------------------------

Not every response works against every threat. A response compatibility
system should determine which actions can answer which threat types and
under what conditions.

------------------------------------------------------------------------

## 17. Balance, Stamina, Poise and Damage

### 17.1 Separate consequences

A successful defence can prevent health damage but still impose a
balance or stamina cost.

Example: - A sword catches a hammer strike. - The sword prevents direct
body damage. - Force transfers through the weapon and arms. - The
defender loses balance or position. - The attacker gains a temporary
positional advantage.

### 17.2 Balance / poise

Balance governs the ability to: - Resist displacement. - Maintain weapon
alignment. - Recover from impact. - Hold a guard. - Remain stable during
committed actions.

Balance should be influenced by stance, movement, equipment, force
direction, contact geometry and character capability.

### 17.3 Stamina / exertion

Stamina governs sustained effort and the cost of: - Heavy attacks. -
Repeated defensive actions. - Sprinting or aggressive movement. -
Holding aim or guard, where appropriate. - Grappling and bind pressure.

Avoid making stamina a simple timer that prevents the player from
participating. It should shape choices and punish wasteful repetition.

### 17.4 Health and injury

Health represents physical injury. Location and protection may modify
consequences. Injury can influence animation, movement or available
actions if the design supports those systems.

------------------------------------------------------------------------

## 18. Combat Pacing Director

Combat pacing must emerge from the simulation, not from scripted turn
pauses.

### 18.1 Natural intensity phases

These are descriptive phases, not mandatory states:

1.  **Assessment:** Distance management, circling, guard adjustment and
    observation.
2.  **Engagement:** Approaching, testing defence, opening attacks and
    counters.
3.  **Exchange:** Overlapping attacks, defence, clashes, impacts and
    rapid decisions.
4.  **Advantage / punishment:** Stagger, vulnerability, riposte, punish
    or positional control.
5.  **Reset:** Recovery, disengagement, repositioning and return to
    assessment.

A fight can move between these phases freely.

### 18.2 Mechanical versus perceived pacing

Mechanical pacing is the rate at which actions, threats and
opportunities occur.

Perceived pacing is how fast and intense the fight feels to the player.

A fast weapon can still create readable combat through distance,
telegraphs, feints and defensive responses. A slow heavy weapon can feel
intense because its threat is consequential.

### 18.3 Pacing director responsibilities

The pacing director may influence: - AI aggression. - Willingness to
disengage. - Frequency of high-commitment actions. - Feint frequency. -
Pressure and retreat behaviour. - Target selection. - Use of available
openings. - Encounter-level intensity.

It must not arbitrarily freeze characters or force dramatic pauses.

### 18.4 Readability

Ensure: - Attack anticipation communicates threat. - Attack direction is
readable. - Threat timing gives a feasible response where intended. -
Weapon reach and spatial coverage are understandable. - The result of a
defence is clear. - Failed responses are explainable. - Camera and
effects do not hide important contact.

------------------------------------------------------------------------

## 19. Animation and Physical Presentation

The system should combine animation-driven movement with procedural
correction and selective physics.

### 19.1 Recommended ownership

  Component               Recommended approach
  ----------------------- -----------------------------------------------------
  Main body               Animation-driven
  Root movement           Controlled movement or extracted root motion
  Torso                   Animation plus procedural adjustment
  Head                    Look-at and reaction offsets
  Arms                    Animation plus IK
  Hands                   IK and weapon grip constraints
  Feet                    Foot IK and planting
  Weapon                  Animation-driven with collision-aware correction
  Hit reactions           Animation blending plus procedural impulses
  Cloth and accessories   Secondary simulation
  Full ragdoll            Reserved for selected outcomes, not ordinary combat

### 19.2 Animation requirements

-   Combat idle and stance variations.
-   Locomotion and repositioning.
-   Attack anticipation, execution and recovery.
-   High, low and cross-body guards.
-   Parry and deflection.
-   Dodge, sidestep, duck and retreat.
-   Weapon clash and bind.
-   Bind pressure and disengagement.
-   Hit reactions by direction and body region.
-   Stagger, knockback and guard break.
-   Balance recovery.
-   Fall and get-up.
-   Death and defeat.
-   Weapon-specific transitions.

### 19.3 Animation blending and procedural control

Implement: - Animation state machine. - Cross-fades. - Layered
upper/lower body animation where appropriate. - Root-motion extraction
or controlled root movement. - Playback-rate adjustment. - IK
constraints. - Procedural torso rotation. - Head tracking. - Foot
planting. - Weapon grip correction. - Hit-reaction overlays. -
Contact-aware pose correction.

### 19.4 Contact-aware animation

When two weapons collide, the animation clips may not naturally align at
the same contact point.

Use IK and limited pose correction to bring weapons together at a
plausible contact point, while respecting joint limits and avoiding
visibly broken poses.

Do not force a bind when the contact geometry cannot support one.

------------------------------------------------------------------------

## 20. Game Feel and Presentation

Presentation should reinforce the mechanical result.

### 20.1 Impact feedback

Use context-sensitive: - Hit-stop. - Camera shake. - Sparks. - Impact
flashes. - Debris. - Water, mud or dust displacement. - Cloth and hair
movement. - Blood and injury feedback. - Weapon recoil. - Character
vocalisation.

Do not apply every effect to every contact. A minor deflection should
not look or sound like a major hammer impact.

### 20.2 Hit-stop

Use short, selective hit-stop for significant contact. It should
emphasise impact without repeatedly interrupting normal control or
creating an artificial turn-based rhythm.

### 20.3 Camera

Camera behaviour should: - Preserve player spatial understanding. - Keep
threats readable. - Frame important clashes and impacts. - Avoid
excessive cuts during ordinary combat. - Avoid hiding projectiles or
attack direction. - Use cinematic emphasis selectively.

### 20.4 Sound

Sound should be event-driven and contextual.

Required sound categories: - Sword and weapon swings. - Heavy weapon
swings. - Weapon-on-weapon contact. - Weapon-on-armour contact. -
Weapon-on-flesh contact. - Blunt impacts. - Block and parry. - Guard
break. - Footsteps and surface movement. - Water, mud and debris. -
Cloth and armour. - Exertion, pain and stagger.

Select sounds according to weapon, material, contact location, intensity
and resolution.

### 20.5 Environmental interaction

Environment should respond selectively: - Footsteps disturb water, mud,
snow or dust. - Heavy impacts displace debris. - Weapons may strike
walls, props or terrain. - Cover may block or be damaged by appropriate
attacks. - Movement can produce surface-specific sound and particles.

Environmental interaction should be mechanically meaningful only where
intended; cosmetic effects should not imply collision rules that do not
exist.

------------------------------------------------------------------------

## 21. RPG Progression and Character Capability

RPG progression should influence capability and consistency without
replacing player skill.

  -----------------------------------------------------------------------
  Character attribute / progression   Potential influence
  ----------------------------------- -----------------------------------
  Strength                            Heavy weapon handling, force and
                                      displacement

  Dexterity                           Precision, redirection and recovery

  Endurance                           Stamina and sustained effort

  Weapon mastery                      Action efficiency, transitions and
                                      weapon-specific options

  Defensive mastery                   Parry, block and interception
                                      effectiveness

  Combat experience                   Anticipation, threat recognition
                                      and contextual responses

  Equipment                           Reach, armour, weight, protection
                                      and handling trade-offs
  -----------------------------------------------------------------------

Avoid using attributes to randomly determine outcomes that should be
readable or skill-influenced.

Attributes should change what a character can physically accomplish and
how reliably they can execute actions. Player decisions, timing and
positioning must remain important.

------------------------------------------------------------------------

## 22. AI Design

AI should use the same combat simulation and action rules as the player.
It should not receive hidden exceptions that invalidate the system.

### 22.1 AI perception and evaluation

Evaluate: - Visible and audible threats. - Distance and relative
facing. - Weapon reach and action type. - Opponent's current
commitment. - Threat impact time. - Available cover and escape routes. -
Own stamina, balance and readiness. - Current initiative and
opportunities. - Character personality, training and risk tolerance.

### 22.2 AI decision loop

1.  Observe and update combat context.
2.  Identify active threats and opportunities.
3.  Evaluate feasible responses.
4.  Select an intent based on tactical goals and character profile.
5.  Execute through the same action scheduler and animation system.
6.  Re-evaluate when important events occur.

The AI should not need to wait for a formal turn. It can revise intent
at legal transition points.

### 22.3 AI archetype examples

**Aggressive heavy fighter** - Pressures space. - Uses committed attacks
when the opponent is constrained. - Accepts some risk. - Punishes
predictable defence. - Recovers deliberately.

**Patient technical swordsman** - Maintains range and guard. - Looks for
attack commitment. - Uses parry, deflection and counter opportunities. -
Avoids unnecessary trades.

**Mobile duelist** - Changes angle and distance. - Uses quick attacks
and evasions. - Exploits recovery. - Avoids prolonged force contests.

**Archer** - Maintains firing distance. - Seeks cover and clear lanes. -
Changes position under pressure. - Releases shots based on threat and
opportunity. - Switches to emergency defence when contact is imminent.

AI personality should influence decision preference, not bypass combat
rules.

------------------------------------------------------------------------

## 23. Three.js Technical Architecture

Recommended conceptual modules:

  -----------------------------------------------------------------------
  Module                              Responsibility
  ----------------------------------- -----------------------------------
  `CombatDirector`                    Coordinates combat decisions and
                                      encounter-level pacing

  `IntentController`                  Interprets player and AI intent

  `ActionScheduler`                   Manages commitment, readiness and
                                      legal transitions

  `ActionExecutor`                    Executes animation, movement and
                                      rotation

  `ThreatSystem`                      Creates and tracks active threats

  `InteractionResolver`               Evaluates threat versus response

  `WeaponSystem`                      Weapon profiles and weapon-specific
                                      interactions

  `WeaponCollisionSystem`             Swept weapon collision and contact
                                      data

  `BodyHitSystem`                     Body-region and armour collision

  `ProjectileSystem`                  Projectile motion, collision and
                                      interception

  `AreaEffectSystem`                  Spatial and temporal area threats

  `DefenseSystem`                     Block, parry, deflect, evade and
                                      counter

  `ReactionSystem`                    Hit reactions, stagger and
                                      displacement

  `AdvantageSystem`                   Tracks contextual openings and
                                      initiative

  `ResourceSystem`                    Health, stamina, balance and
                                      related consequences

  `AnimationController`               Animation state, blending and
                                      timing

  `IKController`                      Hands, feet, weapon alignment and
                                      pose correction

  `CombatAIDirector`                  AI intent and tactical evaluation

  `CombatPacingDirector`              Encounter intensity and rhythm

  `CombatPresentation`                Camera, VFX, audio and feedback
  -----------------------------------------------------------------------

### 23.1 Simulation timing

Use a fixed combat simulation timestep for deterministic and stable
action/collision evaluation. Render presentation separately and
interpolate visual transforms as appropriate.

Do not base hit detection solely on render-frame callbacks. High-speed
weapon motion must be covered by swept collision or equivalent
continuous tests.

### 23.2 Collision strategy

Use simplified collision representations rather than full character
meshes for routine combat:

-   Weapon segments and capsules.
-   Body-region capsules or simplified volumes.
-   Shield and armour collision shapes where required.
-   Projectile shapes and trajectories.
-   Area volumes.

The visual mesh should not be the primary source of gameplay collision.

### 23.3 Data-driven content

Keep weapon profiles, action definitions, animation mappings, collision
shapes, response compatibility and presentation events in data
definitions.

This allows new weapons and actions to be added without rewriting the
core combat engine.

------------------------------------------------------------------------

## 24. Expected Prototype Scope

Build a focused prototype before expanding the full RPG.

### 24.1 Prototype combatants

1.  Light swordsman.
2.  Heavy hammer fighter.
3.  Archer.
4.  Crossbow fighter.

Use simple placeholder visuals if needed. The prototype is about timing,
interaction, readability and feel, not art style.

### 24.2 Required prototype scenarios

1.  Light versus heavy.
2.  Heavy versus heavy.
3.  Light versus light.
4.  Archer versus archer.
5.  Swordsman versus archer.
6.  Heavy fighter versus crossbow fighter.

### 24.3 Initial melee action set

-   Combat idle.
-   Approach and retreat.
-   Horizontal slash.
-   Vertical or overhead attack.
-   Thrust.
-   Heavy swing.
-   High and low guard.
-   Parry.
-   Deflection.
-   Dodge / sidestep.
-   Weapon clash.
-   Bind.
-   Bind disengagement.
-   Stagger.
-   Hit reaction.
-   Recovery.
-   Counterattack.

### 24.4 Initial ranged action set

-   Acquire target.
-   Draw / load.
-   Aim.
-   Release.
-   Projectile travel.
-   Reload.
-   Reposition.
-   Take cover.
-   Emergency defence or weapon switch.

### 24.5 Prototype acceptance goals

The prototype is successful when:

-   Combatants act concurrently without visible turn transitions.
-   Each weapon has a distinct rhythm.
-   Attacks have readable anticipation, active and recovery phases.
-   Weapon collision is based on spatial contact, not animation events
    alone.
-   A weapon clash is distinguishable from a body hit.
-   Parry and deflection produce different consequences from ordinary
    blocking.
-   Heavy attacks feel committed and consequential.
-   Light attacks create opportunities without enabling endless
    pressure.
-   Ranged projectiles continue travelling independently of shooter
    recovery.
-   Ranged and melee threats interact through distance and timing.
-   A melee fighter can pressure a ranged fighter before physical
    contact.
-   The ranged fighter can reposition, release, defend or switch actions
    according to valid transitions.
-   The same combat resolver handles player and AI actions.
-   The player can understand why an attack hit, missed, was blocked or
    was interrupted.
-   The system remains responsive without freezing enemies for player
    decisions.

------------------------------------------------------------------------

## 25. Development Roadmap

### Milestone 1 --- Two-character foundation

-   Third-person arena.
-   Two animated characters.
-   Combat idle and locomotion.
-   Basic sword attack.
-   Startup, active and recovery phases.
-   Fixed-step combat simulation.
-   Basic body collision.

**Expected outcome:** One attack can connect with a target in a
controlled and repeatable way.

### Milestone 2 --- Weapon collision and contact

-   Swept weapon collision.
-   Sword versus sword.
-   Sword versus hammer.
-   Weapon clash.
-   Parry and deflection.
-   Basic bind and disengagement.
-   Contact data and classification.

**Expected outcome:** Weapon contact becomes a meaningful gameplay
event.

### Milestone 3 --- Defence and consequences

-   Directional guard.
-   Dodge and evade.
-   Stagger and knockback.
-   Balance and stamina.
-   Recovery and counterattack.
-   Contextual hit reactions.

**Expected outcome:** Attack and defence choices create meaningful,
understandable consequences.

### Milestone 4 --- Continuous action economy

-   Intent layer.
-   Action scheduler.
-   Commitment and readiness.
-   Legal transitions and input buffering.
-   Threat clock.
-   Opportunity clock.
-   Advantage evaluation.

**Expected outcome:** The fight feels continuous while internal action
rules preserve tactical structure.

### Milestone 5 --- Ranged combat

-   Bow and crossbow profiles.
-   Aim, release and reload.
-   Projectile simulation.
-   Projectile collision and interception.
-   Cover and suppression.
-   Ranged-versus-ranged and ranged-versus-melee scenarios.

**Expected outcome:** Ranged combat uses the same action economy and
threat framework without being forced into melee pacing.

### Milestone 6 --- AI and encounter pacing

-   AI perception.
-   Threat evaluation.
-   Contextual intent selection.
-   Weapon-specific behaviour.
-   Aggression and risk profiles.
-   Pacing director.

**Expected outcome:** AI opponents behave as active combatants rather
than turn-based action dispensers.

### Milestone 7 --- Presentation and polish

-   Animation blending and IK.
-   Contact-aware pose correction.
-   Contextual camera.
-   Hit-stop.
-   VFX and audio.
-   Cloth and secondary motion.
-   Environmental interaction.

**Expected outcome:** Combat has convincing weight, readability and
audiovisual feedback.

### Milestone 8 --- Expansion

-   Additional weapons.
-   Additional fighting styles.
-   More enemy archetypes.
-   More complex interactions.
-   Multiple combatants.
-   RPG progression integration.
-   Encounter and difficulty tuning.

**Expected outcome:** The architecture scales without requiring a
separate engine for every weapon matchup.

------------------------------------------------------------------------

## 26. Expected Final Player Experience

If implemented successfully, the final combat system should produce the
following experience.

### Melee encounters

-   Fighters continuously reposition and test one another.
-   Heavy weapons create dangerous, committed threats.
-   Light weapons create faster pressure and exploit openings.
-   Weapon contact changes the state of the exchange.
-   Parrying, blocking, deflecting and evading have different
    consequences.
-   Recovery and balance create opportunities naturally.
-   Weapon identity is visible through movement, timing and interaction.

### Ranged encounters

-   Fighters acquire targets, aim, release and reposition concurrently.
-   Projectile travel creates a separate threat window.
-   Cover and suppression influence movement and decision-making.
-   Reloading and preparation create opportunities.
-   Ranged weapons have distinct rhythms and constraints.

### Mixed encounters

-   Ranged characters attempt to maintain distance and control firing
    lanes.
-   Melee characters attempt to close distance through movement, cover,
    defence and interruption.
-   Threat overlap forces decisions before contact.
-   Close-range pressure changes which actions are feasible.
-   Neither weapon category wins automatically; positioning, timing,
    resources and decisions matter.

### Overall feel

The player should describe combat as a continuous fight in which they
read opponents, express intent, react to threats and exploit
opportunities. They should not describe it as taking turns.

------------------------------------------------------------------------

## 27. Design Risks and Safeguards

  -----------------------------------------------------------------------
  Risk                                Safeguard
  ----------------------------------- -----------------------------------
  Combat becomes ordinary reflex-only Preserve intent selection, tactical
  action                              context and RPG capability

  Combat feels secretly turn-based    Avoid alternating action ownership
                                      and mandatory pauses

  Heavy weapons feel sluggish         Make their threats, force and space
                                      control consequential

  Light weapons dominate through      Use recovery, stamina, reach and
  speed                               commitment trade-offs

  Weapon clashes look cosmetic        Make contact affect trajectory,
                                      balance and advantage

  Animations fail to align at contact Use contact-aware IK and
                                      constrained pose correction

  Collision misses fast attacks       Fixed timestep and swept collision

  Ranged combat feels disconnected    Use projectile travel, suppression,
                                      cover and threat overlap

  AI feels unfair                     Use the same action and interaction
                                      rules for player and AI

  Too many animations are required    Use modular action libraries,
                                      retargeting, mirroring and
                                      procedural correction

  Effects obscure combat              Make presentation intensity
                                      contextual and preserve readability

  System becomes difficult to tune    Use data-driven action definitions
                                      and instrumentation
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 28. Instrumentation and Testing

The prototype should expose debug information during development.

Recommended debug overlays:

-   Current action and phase.
-   Startup, active and recovery timers.
-   Current intent.
-   Legal transitions.
-   Commitment and interruption resistance.
-   Threat geometry.
-   Estimated threat impact time.
-   Opportunity windows.
-   Weapon collision samples and swept volumes.
-   Contact point and normal.
-   Collision classification.
-   Health, stamina and balance.
-   Current initiative/advantage indicators.
-   Projectile paths and predicted impact.
-   AI evaluation and selected intent.

### Test cases

1.  Attack with no contact.
2.  Attack against an idle target.
3.  Attack against a moving target.
4.  Attack against a block.
5.  Attack against a timed parry.
6.  Attack against an evade.
7.  Two attacks colliding.
8.  Weapon bind and disengagement.
9.  Heavy attack interrupted by a light attack.
10. Heavy attack continuing through a low-impact interruption.
11. Projectile hitting a moving target.
12. Projectile intercepted by a shield or weapon where supported.
13. Projectile blocked by cover.
14. Ranged shooter interrupted during preparation.
15. Melee fighter entering ranged threat range.
16. Character hit during attack, defence and recovery.
17. Multiple simultaneous threats.
18. Low-frame-rate and high-speed collision tests.

Record outcomes so that combat timing and interaction rules can be tuned
from evidence rather than guesswork.

------------------------------------------------------------------------

## 29. Decisions Established by This Document

The following are the current design direction, not claims that every
implementation detail has already been finalized.

1.  Combat is presented as continuous real-time action.
2.  Turn-based structure is internal and should not be visible as
    alternating turns.
3.  Combat is driven by intent, commitment, readiness, recovery, threats
    and opportunities.
4.  The core unit of play is an exchange of advantage.
5.  The combat engine is shared across melee, ranged and mixed matchups.
6.  Weapon identity is data-driven and expressed through handling,
    reach, speed, force, trajectory, commitment and recovery.
7.  Weapon collision is a first-class system.
8.  Contact outcomes are classified rather than treating every collision
    as damage.
9.  Animation-driven characters use procedural correction and selective
    physics.
10. Health, stamina and balance remain distinct.
11. Player and AI use the same combat rules.
12. Tactical decisions arise from events and context, not mandatory turn
    transitions.
13. The first prototype should focus on a small set of contrasting
    combatants and representative matchups.
14. The system should be expanded only after the core interactions are
    convincing.

------------------------------------------------------------------------

## 30. Open Design Questions for Later Prototyping

These should be resolved through prototypes and playtesting rather than
prematurely hardcoded.

Direct movement is now planned for Phase D. The player steers voluntarily,
subject to inertia, collision, balance and action commitment. See the
[direct control and performance plan](direct-control-and-performance-plan.md)
for proposed bindings, assisted play, touch controls and sequencing.

-   How much steering should each weapon allow during preparation and recovery?
-   Which actions can be redirected, cancelled or interrupted, and at
    what phase?
-   How much aim assistance or attack alignment is appropriate?
-   How deterministic should parry and deflection outcomes be?
-   How should simultaneous attacks and trades be resolved?
-   How much time, if any, should tactical decision-making slow?
-   Should selected high-impact events offer optional slow-motion
    emphasis?
-   How should multiple opponents share pressure and threat evaluation?
-   How should shields, armour and weapon durability influence
    interactions?
-   How much procedural animation correction can be applied before poses
    look unnatural?
-   How should attributes influence timing and capability without
    undermining player skill?
-   What accessibility options are needed for timing-sensitive
    responses?

------------------------------------------------------------------------

## 31. Final Recommendation

Do not build a conventional turn-based combat engine and disguise it
with real-time animations.

Build a continuous real-time simulation with a hidden tactical action
economy.

The architecture should be based on:

-   Intent.
-   Action commitment.
-   Readiness and recovery.
-   Threat generation.
-   Threat response.
-   Contact and collision.
-   Consequence.
-   Advantage and opportunity.

This foundation supports light and heavy melee, ranged combat, mixed
encounters and future weapon types without creating a separate combat
engine for every matchup.

The first production objective is not a large content library. It is a
small encounter in which a light swordsman, a heavy hammer fighter, an
archer and a crossbow fighter can create and answer threats in a
continuous, readable and satisfying way.

**Success criterion:** The player experiences a living fight with
meaningful tactical decisions, while the internal simulation manages the
action economy that makes those decisions coherent.
