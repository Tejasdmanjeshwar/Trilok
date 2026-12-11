# Combat Mechanics Design Plan

## Intent-Driven, Contextual Combat with Continuous Autonomous Movement

**Document status:** Design proposal\
**Project:** Mahabharata-inspired story-rich action RPG concept\
**Version:** 1.0\
**Purpose:** Establish a coherent combat design foundation from the
discussions so far. This is a design plan, not a claim that every
parameter is final.

------------------------------------------------------------------------

## 1. Executive Summary

The combat system combines structured player decisions with a
continuously active battlefield.

The player does not directly steer their character's locomotion during
combat, nor do they choose from an enormous list of tactical commands.
Instead, the player selects a compact, weapon-appropriate **combat
intention**---for example, thrust, slash, heavy strike, feint, guard,
counter or a special ability.

The character then determines how to physically attempt that intention
based on the live situation: distance, facing, enemy position and
movement, weapon reach, current commitment, stamina, terrain, nearby
allies and the opponent's likely response.

Enemies operate under the same broad rules. They perceive the
battlefield, form intentions, move autonomously, commit to actions and
react according to their skill, awareness, personality and tactical
role. They must not magically know hidden player inputs.

The battlefield remains active while the player makes decisions.
Combatants keep adjusting their stance, facing, distance and position;
they can threaten, circle, pursue, protect, hesitate, recover, interrupt
and exploit openings. Structured decision opportunities create tactical
clarity without freezing the world into static turns.

### Design identity

**Intent-Driven, Contextual Combat with Continuous Autonomous Movement**

A concise expression of the central rule:

> The player chooses what they want to accomplish. The character works
> out how to physically attempt it. The opponent tries to read and
> defeat that intention.

The battlefield never takes a turn off. Only the player's
decision-making is structured.

------------------------------------------------------------------------

## 2. Design Pillars

Every combat feature should reinforce these pillars.

### 2.1 Intent over micromanagement

The player chooses a meaningful action, not a sequence of footstep
instructions. Avoid routine commands such as move left, move right,
rotate, close distance, retreat one metre or flank to a precise
coordinate.

### 2.2 Continuous, living combat

Combatants must not look like chess pieces waiting for their turn. They
remain physically active: adjusting guard, shifting weight, tracking
threats, circling, maintaining range, recovering, watching openings and
responding to nearby events.

### 2.3 Contextual execution

The same selected action can be executed differently---or fail
differently---depending on the live situation. The system should not
guarantee a perfect animation or hit simply because the player selected
an attack.

### 2.4 Small, legible action vocabulary

Each weapon has a compact set of meaningful intentions. Depth comes from
timing, context, action interactions, enemy behaviour and
consequences---not from hundreds of menu options.

### 2.5 Fair anticipation

Enemies may read visible cues, habits and tactical patterns. They must
not read hidden player inputs or react impossibly quickly. Perception,
reaction delay and prediction quality vary by enemy.

### 2.6 Consequence and commitment

Actions have startup, commitment, active threat, recovery and
vulnerability. A choice can be interrupted, avoided, mistimed or
punished. The player should be able to understand why.

### 2.7 Party members are participants, not puppets

Companions remain active and use role-appropriate autonomous behaviour.
The player directs priorities and important intentions without issuing
every movement command.

### 2.8 Readability before simulation complexity

The system may be sophisticated internally, but the player must be able
to read distance, threat, commitment, openings and likely consequences
through animation, sound, effects and concise interface feedback.

------------------------------------------------------------------------

## 3. What This System Is---and Is Not

### It is

-   A continuous-time combat simulation with structured player decision
    opportunities.
-   A weapon- and context-sensitive action system.
-   Autonomous movement and footwork driven by combat intent and spatial
    context.
-   A tactical system where facing, range, anticipation, stamina and
    commitment matter.
-   Suitable for duels, groups and party encounters.
-   A system where timing and reactions can add skill expression without
    requiring direct locomotion control.

### It is not

-   Conventional turn-based combat where everyone freezes between turns.
-   Free-roaming action combat with direct joystick/WASD locomotion
    during encounters.
-   A large command menu full of tiny positional instructions.
-   A deterministic animation picker where an attack always homes toward
    the target.
-   An AI system that knows the player's uncommitted input.
-   A purely automatic battle in which the player's decisions have
    little influence.

### Relationship to existing games

The concept borrows useful design lessons from several areas rather than
copying one game's combat model:

-   *Mount & Blade II: Bannerlord*: continuously active battlefield
    behaviour, positioning and formations.
-   *Dragon Age: Origins*: party roles, companion behaviour and tactical
    direction.
-   *Final Fantasy XII*: conditional autonomous party behaviours.
-   *Kingdom Come: Deliverance*: grounded weapon engagement, range,
    timing and defensive interaction.
-   *Clair Obscur: Expedition 33*: the value of timed player reactions
    within a structured RPG combat experience.

These are reference points for individual ingredients, not exact matches
for the proposed system.

------------------------------------------------------------------------

## 4. Core Combat Loop

A typical exchange follows this loop:

1.  **Observe:** The player reads enemy stance, distance, facing,
    movement, threat and openings.
2.  **Choose intent:** The player selects a weapon-appropriate action or
    a high-level tactical instruction.
3.  **Evaluate context:** The combat system checks range, angle, target
    movement, stamina, terrain, allies, commitment and action rules.
4.  **Resolve approach and footwork:** The character autonomously
    chooses a suitable movement solution.
5.  **Commit:** The character begins the action, creating visible and
    audible cues.
6.  **Interact:** The opponent may evade, guard, counter, interrupt,
    reposition or misread the action.
7.  **Resolve outcome:** The attack hits, misses, is blocked, is
    deflected, is interrupted, is evaded or produces another contextual
    result.
8.  **Recover and reassess:** Both combatants continue moving and
    evaluating the next opportunity.

This loop is continuous. It is not a requirement that every character
completes one numbered turn before another can act.

------------------------------------------------------------------------

## 5. Time Model and Decision Structure

### 5.1 Continuous simulation

The world simulation continues during combat. Characters, projectiles,
hazards, status effects, stamina recovery, AI perception and movement
all update continuously.

The game may present **decision windows** or structured action
opportunities to keep input readable. These windows should not imply
that the world has stopped.

### 5.2 Decision windows

A decision window is a moment when the player can select or revise an
intention. It can be triggered by:

-   The character becoming ready for a new action.
-   The current action reaching a point where cancellation or
    redirection is permitted.
-   A defensive reaction opportunity.
-   A party command opportunity.
-   A contextual event, such as an enemy exposing an opening.

The player should not be forced to make a new choice every fraction of a
second. The system should support a comfortable decision cadence and
allow the player to observe the battlefield.

### 5.3 Optional presentation modes to test

Prototype two presentation approaches before choosing one:

-   **Continuous presentation:** The battlefield runs at normal speed
    while the player chooses. The player can issue an intention at any
    valid time.
-   **Tactical decision slowdown:** The game briefly slows---not
    freezes---when a major decision opportunity appears. This can help
    players understand complex encounters.

A full pause may be considered as an accessibility or difficulty option,
but it should not be required for the core identity.

### 5.4 No universal turn order

Do not force all combatants into a fixed alternating turn sequence.
Action readiness depends on recovery, commitment, stamina, weapon
handling and tactical circumstances. Initiative can influence readiness
and reaction windows without making the encounter a conventional turn
queue.

------------------------------------------------------------------------

## 6. Player Input Model

### 6.1 The player selects intent

The player communicates the desired combat outcome, such as:

-   Attack with a chosen attack type.
-   Defend or guard.
-   Counter an incoming threat.
-   Feint to draw a reaction.
-   Use a weapon technique or ability.
-   Change target or tactical priority.
-   Issue a high-level party instruction.

The character determines the physical route and execution.

### 6.2 Keep the command set compact

A starting target is approximately **five to seven core intentions per
weapon**, with some shared defensive and utility actions. This is a
design target, not a hard rule.

Do not expose every animation variation as a separate command.
Variations should emerge from weapon, context, skill and execution.

### 6.3 Target selection

Target selection should be explicit enough to avoid ambiguity but not
require constant manual precision.

Potential approaches to test:

-   Soft target selection based on facing, distance and current threat.
-   Explicit target cycling or selection for deliberate focus.
-   Contextual target suggestions when multiple enemies are in range.
-   A visible target indicator and clear indication of which enemy an
    action is committed against.

Target switching should have rules. A committed attack should not
silently snap to a different enemy unless the action specifically
supports redirection.

### 6.4 Intent queue and cancellation

Each action should define whether it can be:

-   Replaced before startup.
-   Cancelled during early startup.
-   Redirected before commitment.
-   Cancelled into a defensive reaction.
-   Interrupted by an enemy.
-   Allowed to complete once committed.

The player should not be able to cancel every action at every moment.
That would remove commitment and make attacks consequence-free.

------------------------------------------------------------------------

## 7. Weapon-Specific Intent Design

Each weapon has a distinct combat language. The following are initial
examples to guide prototyping, not a final exhaustive list.

### 7.1 Longsword

  -----------------------------------------------------------------------
  Intent                  Purpose                 Contextual execution
                                                  examples
  ----------------------- ----------------------- -----------------------
  Slash                   General offensive       Cut from a suitable
                          attack                  line based on facing
                                                  and distance

  Thrust                  Direct point attack     Aligns the point with
                                                  the target if there is
                                                  time and space

  Heavy strike            High-commitment damage  May use an overhead or
                          or pressure             diagonal line depending
                                                  on stance and opening

  Feint                   Draw a defensive        Begins a credible
                          response                threat, then withdraws
                                                  or changes line if
                                                  permitted

  Guard                   Protect against likely  Adjusts guard and
                          attack lines            facing toward the
                                                  relevant threat

  Counter                 Punish a readable       Uses timing and
                          attack                  opponent commitment to
                                                  select a suitable
                                                  response

  Grapple                 Close-range control     Available only at
                                                  suitable distance and
                                                  state
  -----------------------------------------------------------------------

### 7.2 Sword and shield

  Intent                Purpose
  --------------------- -----------------------------------------------
  Slash                 Standard offensive pressure
  Thrust                Attack through an opening
  Shield guard          Cover a threat line and protect the body
  Shield bash           Disrupt, stagger or create space
  Counterattack         Punish an opponent after a successful defence
  Advance under guard   Close distance while maintaining protection

### 7.3 Spear

  -----------------------------------------------------------------------
  Intent                              Purpose
  ----------------------------------- -----------------------------------
  Thrust                              Exploit reach and control approach
                                      lanes

  Quick thrust                        Faster, lower-commitment attack

  Sweep                               Threaten or disrupt close lateral
                                      approaches

  Guard                               Maintain a defensive point and deny
                                      entry

  Counter-thrust                      Punish an opponent entering range

  Butt strike or close response       Respond when an enemy gets inside
                                      the spear's ideal range
  -----------------------------------------------------------------------

### 7.4 Axe

  -----------------------------------------------------------------------
  Intent                              Purpose
  ----------------------------------- -----------------------------------
  Quick strike                        Fast pressure

  Heavy strike                        High commitment and impact

  Hook                                Pull, displace or compromise an
                                      opponent's guard where appropriate

  Feint                               Manipulate a defensive reaction

  Guard/recover                       Regain a useful defensive position

  Counter                             Exploit an opponent's committed
                                      attack
  -----------------------------------------------------------------------

### 7.5 Mace or hammer

  Intent              Purpose
  ------------------- -----------------------------------------------
  Strike              Standard impact attack
  Heavy blow          High-commitment impact
  Guard               Protect and absorb or deflect where plausible
  Counter-blow        Punish a committed opponent
  Disrupt             Break rhythm or posture
  Close-range shove   Create space when crowded

### 7.6 Bow and other ranged weapons

Ranged weapons need a related but distinct intent vocabulary:

-   Aim or acquire target.
-   Quick shot.
-   Charged or deliberate shot.
-   Hold shot / maintain aim.
-   Relocate for line of sight (autonomous movement).
-   Evade or defend.
-   Use a special shot or technique.

The archer autonomously seeks a viable firing lane and sensible
distance. The player does not issue a coordinate-level movement command
for every shot.

### 7.7 Weapon identity

Weapons should differ through more than damage and animation:

-   Effective and minimum range.
-   Attack commitment and recovery.
-   Threat shape and attack line.
-   Ability to control space.
-   Vulnerability when crowded.
-   Defensive coverage.
-   Ease of redirection.
-   Stamina cost.
-   Interaction with armour, shields and terrain.
-   Available counters and follow-up opportunities.

------------------------------------------------------------------------

## 8. Contextual Action Resolution

This is the central system.

When an intention is selected, the resolver evaluates the current combat
state and determines how the character can attempt it.

### 8.1 Context inputs

At minimum, evaluate:

-   Selected intention.
-   Equipped weapon and weapon state.
-   Target identity and current target position.
-   Distance and relative height.
-   Character and target facing.
-   Target velocity and movement direction.
-   Current stance and guard.
-   Current action commitment and recovery.
-   Stamina and relevant status effects.
-   Nearby allies and enemies.
-   Obstacles, terrain and available navigation space.
-   Character skill, attributes and learned techniques.
-   Perception confidence and reaction timing.
-   Whether the action is physically possible in the current state.

### 8.2 Resolution stages

1.  **Validity:** Is the action available at all?
2.  **Target and threat assessment:** Is the target valid, reachable and
    relevant?
3.  **Range and geometry:** Is the target inside the action's effective
    envelope?
4.  **Footwork selection:** What adjustment is useful and physically
    possible?
5.  **Commitment check:** Is there enough time to adjust, or is the
    character already committed?
6.  **Execution selection:** Which attack line, animation family or
    defensive response fits?
7.  **Opponent interaction:** What can the opponent perceive and do
    before impact?
8.  **Outcome:** Determine hit, miss, block, deflection, interruption,
    evasion, trade or other result.
9.  **Recovery:** Apply recovery, stamina, posture and vulnerability
    consequences.

### 8.3 Contextual variations

The same intention can produce different outcomes:

**Example: Heavy attack with a longsword**

-   Target directly ahead and within range: execute a suitable heavy
    attack.
-   Target moving laterally: attempt a facing adjustment if there is
    time; otherwise the attack may miss.
-   Target too close: the action may be unavailable, compromised or
    replaced only by an explicitly designed close-range alternative.
-   Target retreating: the character may step forward if the attack
    permits it.
-   Character is exhausted: execution may be slower, weaker or
    unavailable.
-   Character is committed to recovery: the action must wait or be
    queued if queuing is allowed.
-   Obstacle blocks the attack line: the action may be obstructed or
    require a different approach.

The system should not silently transform every poor situation into a
perfect attack.

### 8.4 No homing attacks

Movement correction must remain plausible and bounded.

-   Small adjustments can occur before commitment.
-   A character may track a target during an action only within the
    action's defined tracking allowance.
-   Large target changes after commitment should cause a miss, a
    compromised attack or a deliberate recovery response.
-   Fast lateral movement can defeat attacks that cannot turn quickly
    enough.
-   The player should be able to learn the limits of each weapon and
    action.

------------------------------------------------------------------------

## 9. Autonomous Footwork and Positioning

### 9.1 Footwork is not a separate command layer

The player does not routinely choose individual steps. Footwork is
selected by the combat movement system as part of executing an intention
or maintaining a tactical state.

### 9.2 Footwork behaviours

The movement system may use:

-   Small stance adjustments.
-   Facing correction.
-   Lateral circling.
-   Range maintenance.
-   Controlled advance.
-   Controlled retreat.
-   Angle seeking.
-   Threat-line avoidance.
-   Ally protection positioning.
-   Obstacle avoidance.
-   Recovery steps after an action.
-   Formation-aware movement.

These are internal behaviours, not necessarily player-facing commands.

### 9.3 Footwork goals

The movement resolver balances:

1.  Keep the character oriented toward relevant threats.
2.  Maintain a useful range for the equipped weapon and current intent.
3.  Avoid stepping into an enemy's strongest threat without a reason.
4.  Preserve an escape or defensive route where possible.
5.  Avoid collisions with allies and environmental obstacles.
6.  Support the selected action without guaranteeing success.
7.  Avoid jitter, endless circling or indecisive movement.

### 9.4 Engagement geometry

Represent combat around meaningful spatial relationships rather than
only distance to a target.

Useful concepts include:

-   Engagement range.
-   Preferred range for the weapon and intent.
-   Attack line and threat arc.
-   Facing and guard coverage.
-   Lateral angle.
-   Crowding and surrounding pressure.
-   Clear attack lane.
-   Ally interference.
-   Escape and retreat space.

### 9.5 Avoiding robotic circling

Autonomous movement needs deliberate constraints:

-   Circling should have a tactical reason, not run continuously.
-   Characters should sometimes hold ground.
-   Movement should respond to enemy threat and weapon reach.
-   A character should not cross an opponent's attack line without a
    reason.
-   The system should use hysteresis and movement commitment to prevent
    rapid direction changes.
-   Movement should be animated with weight, balance and recovery rather
    than sliding.

------------------------------------------------------------------------

## 10. Enemy Perception, Anticipation and Decision-Making

Enemies use the same underlying combat rules, but their intelligence and
abilities vary.

### 10.1 What enemies can perceive

-   Visible weapon and stance.
-   Character facing and body orientation.
-   Observable attack preparation.
-   Recent attack patterns.
-   Distance and movement.
-   Ally positions and threats.
-   Environmental changes.
-   Sounds and other appropriate sensory cues.

### 10.2 What enemies cannot perceive

-   The player's unsubmitted input.
-   Hidden cooldowns or internal UI state.
-   Exact future movement that has not become observable.
-   Information outside their perception or knowledge.

### 10.3 Anticipation levels

Enemy anticipation should depend on skill and evidence.

-   **Novice:** reacts mostly to obvious attacks and immediate threats.
-   **Trained:** recognises common attack preparations and basic
    patterns.
-   **Veteran:** reads spacing, repeated habits and likely follow-ups.
-   **Elite:** uses feints, controlled pressure and deliberate baiting,
    but remains fallible.

These are behaviour profiles, not necessarily visible labels.

### 10.4 Reaction delay

Every response needs a perception and reaction cost. A high-skill enemy
may respond sooner or choose better, but should not evade after an
attack has become physically unavoidable.

### 10.5 Tactical personality

Enemies can differ in temperament and risk tolerance:

-   Aggressive pressure fighter.
-   Patient defensive fighter.
-   Counter-focused duellist.
-   Reach-control specialist.
-   Opportunist who attacks exposed targets.
-   Protective bodyguard.
-   Disciplined formation fighter.
-   Unsteady or fearful combatant.

### 10.6 Learning without cheating

Enemies may recognise repeated player habits over an encounter or across
encounters if appropriate. Learning should be bounded and legible. For
example, an enemy may begin expecting repeated heavy attacks after
seeing them several times, but should not automatically counter every
future heavy attack.

------------------------------------------------------------------------

## 11. Defence, Counters and Reactions

Defence must be an active decision, not a passive damage reduction stat.

### 11.1 Defensive intentions

Depending on weapon:

-   Guard.
-   Evade or withdraw through autonomous footwork.
-   Parry or deflect.
-   Counter.
-   Brace.
-   Shield block.
-   Disengage or create space.

Avoid giving every weapon identical defensive actions.

### 11.2 Defensive resolution

A defensive result depends on:

-   Threat direction.
-   Guard coverage.
-   Timing.
-   Facing.
-   Weapon or shield properties.
-   Stamina.
-   Character skill.
-   Opponent attack line and commitment.
-   Whether the defender is already committed to another action.

### 11.3 Counter windows

A counter opportunity may arise after:

-   A successful parry or deflection.
-   An opponent's attack missing.
-   An opponent becoming overcommitted.
-   A guard being compromised.
-   An enemy being staggered or exposed.

Counter windows should be meaningful but not guaranteed. Distance,
facing and action readiness still matter.

### 11.4 Timed reactions

A timed input can add skill expression for a small number of high-stakes
moments, such as a parry, deflection or emergency response.

Do not make every attack a reflex test. The core system should remain
about intent, context and anticipation, with timed reactions used
selectively and accessibly.

------------------------------------------------------------------------

## 12. Action Lifecycle, Commitment and Recovery

Every action should be described by a consistent lifecycle.

### 12.1 Action phases

1.  **Ready:** The character can accept a new intention.
2.  **Preparation:** Stance, grip, weight and weapon position begin to
    change.
3.  **Startup:** The action becomes visibly committed.
4.  **Active phase:** The action can threaten or interact with a target.
5.  **Follow-through:** Momentum and weapon movement continue.
6.  **Recovery:** The character regains balance and readiness.
7.  **Ready again:** Another action can be accepted.

Some actions may combine or omit phases, but the model should be
consistent.

### 12.2 Action data

Each action should define:

-   Startup duration or animation state.
-   Commitment point.
-   Active duration.
-   Recovery duration.
-   Effective range and angle.
-   Tracking allowance.
-   Stamina cost.
-   Posture or balance cost.
-   Interruptibility.
-   Cancellation rules.
-   Defensive coverage, if any.
-   Follow-up options.
-   Hit and miss recovery differences.
-   Weapon and skill requirements.

### 12.3 Commitment consequences

A committed action can leave the character vulnerable. This is essential
to prevent spam and make anticipation meaningful.

### 12.4 Interrupts

Interrupts may come from:

-   A sufficiently strong hit.
-   A specific disrupting technique.
-   A loss of balance.
-   A collision or environmental event.
-   A control effect.

Not every light hit should cancel every action. Interrupt rules need
consistency and clear feedback.

------------------------------------------------------------------------

## 13. Stamina, Posture, Balance and Damage

These systems should support readable combat decisions rather than
become a collection of hidden meters.

### 13.1 Stamina

Stamina governs sustained effort and action quality.

Potential costs include:

-   Heavy attacks.
-   Repeated defensive actions.
-   Blocking powerful impacts.
-   Sprinting or forceful repositioning, if relevant.
-   Grapples and special techniques.

Low stamina can affect recovery, speed, defensive reliability and
available actions. It should not make the character suddenly
unresponsive without clear warning.

### 13.2 Posture and balance

A separate posture or balance model can represent the character's
ability to remain stable under pressure.

-   Heavy impacts may compromise posture.
-   Poorly timed attacks may leave the attacker off-balance.
-   Strong defence can preserve balance.
-   Certain weapons and techniques can pressure posture.
-   A broken posture can create a punishable opening.

Avoid duplicating stamina with a second meter that has no distinct
gameplay role.

### 13.3 Health and injury

Health represents overall survivability. Specific injuries may be
considered if they produce meaningful consequences and are communicated
clearly.

For the first prototype, keep injury simulation simple. Do not begin
with a complex wound system.

### 13.4 Armour and shields

Armour should influence damage and attack effectiveness without making
weapon choice meaningless. Different attack types may interact
differently with armour, shields and exposed areas. These rules should
be grounded in the chosen setting's tone and combat abstraction.

------------------------------------------------------------------------

## 14. Party Combat

Party encounters extend the same combat model to multiple allies and
enemies.

### 14.1 Companion autonomy

Each companion has:

-   A combat role.
-   Weapon-specific intentions.
-   Tactical priorities.
-   Threat awareness.
-   Personality and risk tolerance.
-   Ally-protection rules.
-   Target selection logic.
-   Resource and ability use rules.

### 14.2 Example roles

-   **Shield-bearing defender:** protects vulnerable allies, controls
    approach lanes and disrupts enemies threatening the back line.
-   **Archer:** seeks clear firing lanes, maintains useful distance and
    avoids becoming surrounded.
-   **Duelist:** pressures isolated or high-value enemies and exploits
    openings.
-   **Spear fighter:** controls approach space and punishes enemies
    entering reach.
-   **Heavy bruiser:** pressures durable threats and disrupts enemy
    formations.
-   **Support or mystic:** maintains safe positioning, assists allies
    and uses abilities when their conditions are met.

### 14.3 High-level party orders

Orders should express intent rather than coordinates.

Examples:

-   Protect the archer.
-   Focus the captain.
-   Hold the line.
-   Pressure the enemy ranged unit.
-   Stay close to the player.
-   Preserve stamina.
-   Use abilities aggressively.
-   Avoid lethal force, where the story supports it.

The AI determines the footwork and moment-to-moment execution.

### 14.4 Direct control and character selection

The player may be able to select a party member and choose that
character's next intention. This should not require taking over their
locomotion.

Test whether the player controls: - Only the main character's
intentions, with party members fully autonomous; or - The currently
selected character's intentions, with the rest of the party autonomous.

The second option provides more tactical control but increases cognitive
load. Prototype both.

### 14.5 Preventing party chaos

-   Assign clear roles and target priorities.
-   Avoid multiple allies trying to occupy the same position.
-   Use ally-aware navigation and collision avoidance.
-   Prevent ranged allies from firing through friendly bodies where the
    combat rules disallow it.
-   Make protection behaviour responsive but not omniscient.
-   Provide concise feedback when a companion cannot obey an order.

------------------------------------------------------------------------

## 15. Group Encounters and Battlefield Tactics

Group combat should create tactical problems beyond simply multiplying
enemy health.

### 15.1 Threat distribution

Characters should evaluate:

-   Immediate attacker.
-   Enemy with a clear attack lane.
-   Enemy threatening a vulnerable ally.
-   High-value target.
-   Enemy attempting to surround or flank.
-   Ranged threat.
-   Opportunity to isolate an opponent.

### 15.2 Surrounding and crowding

Multiple enemies can create pressure by restricting movement and attack
lanes. Avoid making every enemy attack simultaneously. Use threat
coordination, spacing and action commitment to create readable waves of
danger.

### 15.3 Formation behaviour

Some enemy groups may use simple formations:

-   Shield line.
-   Spear line.
-   Bodyguard around a leader.
-   Ranged support behind melee fighters.
-   Loose encirclement.
-   Defensive retreat or regrouping.

Formation behaviour should degrade naturally when members are disrupted,
separated or frightened.

### 15.4 Target switching

Characters should not instantly rotate and attack any target without
cost. Facing, commitment and weapon handling constrain target changes.

------------------------------------------------------------------------

## 16. Environment and Battlefield Interaction

The environment should influence decisions without turning every
encounter into a physics puzzle.

### 16.1 Relevant environmental factors

-   Narrow passages.
-   Walls and pillars.
-   Uneven ground.
-   Slopes and elevation.
-   Obstacles and cover.
-   Mud, water or other movement-affecting surfaces.
-   Fire, hazards or environmental threats.
-   Visibility and line of sight.
-   Crowd density and available space.

### 16.2 Contextual consequences

Examples:

-   A spear user benefits from a clear lane but may struggle when
    crowded.
-   A shield fighter may protect an ally in a narrow passage.
-   An archer may reposition to regain line of sight.
-   A heavy attack may be obstructed by a wall or nearby body.
-   Uneven terrain may affect balance or recovery.
-   A character may avoid a hazardous area unless the tactical benefit
    justifies entering it.

### 16.3 Scope control

Do not implement every environmental interaction in the first prototype.
Begin with walls, obstacles, line of sight, elevation and basic ground
constraints. Add special surfaces and hazards later.

------------------------------------------------------------------------

## 17. Abilities, Skills and Progression

Progression should deepen the player's options without bloating the
command vocabulary.

### 17.1 Three layers of progression

1.  **Competence:** Improve reliability, timing, stamina efficiency and
    recovery.
2.  **Technique:** Unlock a new meaningful intention or contextual
    follow-up.
3.  **Mastery:** Change how an existing intention behaves in selected
    situations.

### 17.2 Examples

-   A longsword specialist may gain a better recovery after a successful
    deflection.
-   A spear specialist may improve control against approaching enemies.
-   A shield fighter may protect an adjacent ally more effectively.
-   An archer may maintain aim more reliably while repositioning.
-   A duellist may gain a feint follow-up against an opponent who
    commits to a predictable guard.

### 17.3 Avoid stat-only progression

Attributes can matter, but progression should visibly change tactical
choices and execution. A stronger character should not simply deal more
damage while behaving identically.

### 17.4 Ability design

Abilities should fit the intent model. A special ability may be a
powerful intention with clear conditions, costs and commitment. Avoid
creating a separate ability system that bypasses the combat rules.

------------------------------------------------------------------------

## 18. Feedback, Animation and Readability

The system's success depends heavily on communicating what is happening.

### 18.1 Communicate state through animation

Show:

-   Current stance and guard.
-   Attack preparation.
-   Commitment.
-   Recovery.
-   Loss of balance.
-   Threat awareness.
-   Target tracking.
-   Hesitation or uncertainty.
-   Exhaustion.
-   Stagger or interruption.

### 18.2 Avoid animation lies

If an animation appears to attack one direction, the hit result should
not inexplicably occur in another. If an attack can track, show the
adjustment. If the character is committed, show that commitment.

### 18.3 Interface feedback

Keep the HUD restrained. Potential indicators:

-   Selected intention.
-   Current target.
-   Range or action availability.
-   Stamina and posture.
-   Incoming threat cue, if justified by perception.
-   Companion order state.
-   Brief reason an action is unavailable.

Do not expose every internal AI variable or turn the screen into a
tactical dashboard.

### 18.4 Audio and visual cues

Use weapon movement, footwork, armour, breathing, guard contact and
environmental sound to communicate threat and timing. Audio should
reinforce---not replace---visual readability.

### 18.5 Camera

The camera should make spatial relationships readable in both duels and
group fights. Test target visibility, obstruction handling, camera
framing and whether the player can understand attacks coming from
off-screen. Camera behaviour is a core combat usability requirement, not
a final polish task.

------------------------------------------------------------------------

## 19. Difficulty, Accessibility and Player Agency

### 19.1 Difficulty dimensions

Difficulty can adjust:

-   Enemy perception quality.
-   Reaction delay.
-   Tactical coordination.
-   Error tolerance.
-   Aggression and risk.
-   Stamina efficiency.
-   Damage and resilience.
-   Frequency of complex behaviours.

Do not make higher difficulty rely only on inflated health and damage.

### 19.2 Accessibility options to consider

-   Longer decision windows.
-   Optional tactical slowdown.
-   Adjustable timed-reaction windows.
-   Reduced camera shake and motion effects.
-   Clearer threat indicators.
-   Input remapping.
-   Hold/toggle options.
-   Adjustable combat simulation speed, if feasible.
-   A more forgiving target-selection mode.

### 19.3 Preserve agency

Autonomous movement must not make the player feel that the game is
playing itself.

The player should meaningfully influence: - Which intention is chosen. -
Which target is prioritised. - When to commit. - Whether to defend,
pressure or counter. - Which weapon and abilities are used. - How the
party approaches the encounter. - Whether to take a risk or preserve
resources.

The game controls the physical details, not the player's strategic
purpose.

------------------------------------------------------------------------

## 20. Technical Architecture

The design suggests a modular architecture. Names below are conceptual
and can be adapted to the actual engine and codebase.

### 20.1 Core systems

1.  **Combat Simulation:** Owns continuous combat time and updates
    combatants.
2.  **Combatant State:** Tracks health, stamina, posture, weapon,
    stance, target, current action and status.
3.  **Intent Controller:** Receives player or AI intentions and
    validates them.
4.  **Action Resolver:** Evaluates context and selects an executable
    action variant.
5.  **Engagement Geometry:** Calculates range, facing, attack lanes,
    threat arcs and crowding.
6.  **Footwork Planner:** Selects movement goals appropriate to the
    intention and tactical state.
7.  **Navigation and Local Steering:** Moves characters through the
    environment while avoiding obstacles and allies.
8.  **Action Lifecycle Manager:** Handles startup, commitment, active
    phase, recovery, interruption and cancellation.
9.  **Hit and Defence Resolver:** Resolves attack/defence interactions
    and outcomes.
10. **AI Perception:** Builds each AI combatant's view of the world.
11. **AI Decision System:** Selects enemy and companion intentions.
12. **Party Tactics:** Manages roles, priorities and high-level orders.
13. **Animation Driver:** Converts combat state and chosen execution
    into animation.
14. **Combat Feedback:** Drives UI, audio, effects and combat log
    feedback.

### 20.2 Separation of responsibilities

Keep intent selection separate from physical execution.

-   Player input requests an intention.
-   AI decision-making requests an intention.
-   The intent controller validates it.
-   The action resolver evaluates the context.
-   The footwork planner proposes movement.
-   The action lifecycle manager governs commitment.
-   The hit/defence resolver determines outcomes.
-   Animation presents the resulting state.

This separation allows the same combat rules to apply to player
characters, companions and enemies.

### 20.3 AI approach

A practical hybrid is:

-   **Utility scoring** to choose among tactical intentions.
-   **Finite state machines or behaviour trees** to manage action
    sequences and role behaviours.
-   **Perception memory** to retain what the character has observed.
-   **Navigation and local steering** for autonomous movement.
-   **Action rules** to enforce the same commitment and weapon
    constraints for AI and player characters.

Do not build a giant hand-authored behaviour tree for every possible
combat situation.

### 20.4 Determinism and debugging

Where practical, make combat decisions reproducible from logged state
and random seeds. Record:

-   Intent requested.
-   Context at decision time.
-   Validity result.
-   Chosen execution.
-   Footwork goal.
-   Commitment transitions.
-   Perceived threats.
-   Opponent response.
-   Hit/defence result.
-   Reason for failure or interruption.

This is essential for diagnosing apparently unfair AI and contextual
action outcomes.

### 20.5 Performance

The system should scale to multiple combatants. Use appropriate update
frequencies:

-   High frequency for active movement, collision and action resolution.
-   Moderate frequency for tactical decision-making.
-   Lower frequency for distant or non-critical perception and planning.

Use profiling before prematurely optimising. Keep the number of
expensive spatial queries and AI decisions bounded.

------------------------------------------------------------------------

## 21. Data-Driven Action Definition

Actions should be authored as data rather than hard-coded into many
unrelated systems.

A conceptual action definition may contain:

``` yaml
action_id: longsword_heavy_attack
weapon_family: longsword
intent: heavy_attack

requirements:
  minimum_stamina: 20
  allowed_states:
    - ready
    - selected_recovery_cancel_state

geometry:
  preferred_range: medium
  maximum_range: weapon_dependent
  attack_arc: forward
  tracking_allowance: limited

timing:
  startup: authored_value
  active: authored_value
  recovery: authored_value
  commitment_point: authored_marker

costs:
  stamina: authored_value
  posture: authored_value

rules:
  interruptible_before_commitment: true
  interruptible_after_commitment: conditional
  can_retarget_after_commitment: false
  can_cancel_into_defence: conditional

contextual_variants:
  - overhead
  - diagonal
  - compromised_close_range
```

The values are intentionally placeholders. They must be tuned through
animation and gameplay tests, not guessed in the design document.

------------------------------------------------------------------------

## 22. Prototype Plan

Build the smallest playable experiment that can prove or disprove the
central mechanic.

### Prototype 1: One-on-one weapon duel

**Scope** - One player-controlled combatant. - One AI opponent. - One
weapon family, preferably longsword or spear. - Five or six
intentions. - Continuous autonomous footwork. - Basic facing, range and
attack geometry. - Startup, commitment, active phase and recovery. -
Basic guard, evade, hit, miss and interruption outcomes.

**Success criteria** - Player can understand and influence the duel
without direct locomotion control. - Characters do not stand idle or
jitter. - The same intention produces contextually different but
understandable executions. - Attacks can miss for understandable
reasons. - Commitment creates meaningful risk. - Enemy anticipation
feels fair rather than omniscient.

### Prototype 2: Weapon identity

Add two contrasting weapon families, such as longsword and spear.

Test whether: - Their preferred ranges create different movement
patterns. - Their action vocabularies feel distinct. - Crowding changes
their effectiveness. - Their defensive options produce different
tactical decisions.

### Prototype 3: Anticipation and counterplay

Add: - Visible attack preparation. - Enemy perception and reaction
delays. - Basic pattern recognition. - Feints. - Counter windows. -
Enemy personalities.

Success means players can learn to read opponents, but cannot exploit a
single guaranteed response.

### Prototype 4: Small party encounter

Add: - Player plus two companions. - Three or four enemies. - Roles and
high-level orders. - Ally-aware positioning. - Target priorities. -
Ranged line-of-sight behaviour.

Success means the encounter remains legible and companions act usefully
without constant commands.

### Prototype 5: Environment and scale

Add: - Walls and obstacles. - Narrow spaces. - Elevation. - More
combatants. - Formation behaviours. - Basic hazards.

Profile performance and tune AI update frequency.

------------------------------------------------------------------------

## 23. Testing and Evaluation

Use repeatable test scenarios rather than relying only on general
playtesting.

### 23.1 Core scenarios

1.  Stationary opponent directly ahead.
2.  Opponent circling laterally.
3.  Opponent retreating.
4.  Opponent rushing into close range.
5.  Player exhausted.
6.  Player in recovery when a new intention is selected.
7.  Attack line obstructed by an obstacle.
8.  Two enemies approaching from different angles.
9.  Companion protecting a ranged ally.
10. Enemy reacting to a repeated heavy attack.
11. Feint against a defensive opponent.
12. Player attempting to change target during commitment.

### 23.2 Questions to measure

-   Can players predict what an intention is likely to do?
-   Can they explain why an attack missed?
-   Does movement look purposeful?
-   Do characters maintain believable distance?
-   Does the system avoid excessive circling?
-   Can the player make meaningful decisions without micromanagement?
-   Do weapons feel different?
-   Does enemy anticipation feel fair?
-   Do party members help without stealing player agency?
-   Is the HUD understandable at a glance?

### 23.3 Instrumentation

Track: - Intent selection frequency. - Invalid action frequency and
reasons. - Hit, miss, block and interruption rates. - Time spent in idle
or indecisive movement. - Excessive facing corrections. - Repeated
pathing failures. - Companion order compliance. - Enemy reaction
timing. - Player deaths and damage sources.

Use the metrics to find problems, but validate them through observation
and player feedback.

------------------------------------------------------------------------

## 24. Risks and Mitigations

  -----------------------------------------------------------------------
  Risk                    Why it matters          Mitigation
  ----------------------- ----------------------- -----------------------
  Player feels detached   Character makes too     Keep intent, target and
                          many decisions          timing under player
                                                  control; make execution
                                                  legible

  Movement looks robotic  Autonomous footwork can Use movement
                          jitter or circle        commitment, hysteresis,
                          endlessly               tactical goals and
                                                  animation-aware
                                                  steering

  Attacks feel like       Contextual correction   Bound tracking and
  homing                  removes skill           enforce commitment

  AI feels omniscient     Anticipation becomes    Use perception,
                          unfair                  reaction delay and
                                                  imperfect prediction

  Too many options        Violates the            Keep a small
                          compact-input goal      weapon-specific intent
                                                  vocabulary

  Party becomes chaotic   Many autonomous agents  Roles, priorities,
                          compete for space       ally-aware navigation
                                                  and bounded orders

  Combat is too slow      Decision structure can  Tune decision cadence
                          interrupt flow          and optional slowdown

  Combat is too automatic Player choices lose     Make intent, target,
                          consequence             timing and resource
                                                  decisions decisive

  Animation and mechanics Players cannot read     Drive animation from
  disagree                outcomes                combat state and
                                                  validate hit geometry

  Technical complexity    Prototype becomes       Prove one-on-one combat
  grows too early         unmanageable            before party and
                                                  environmental scale
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 25. Explicit Design Decisions and Open Questions

### Decisions established by the discussion

-   Combat combines structured decisions with continuous world
    simulation.
-   The player does not directly control routine combat locomotion.
-   The player selects intentions appropriate to the equipped weapon.
-   Footwork and physical execution are autonomously resolved from
    context.
-   Enemy positioning and anticipation are central mechanics.
-   Enemies must rely on observable information and cannot read hidden
    player input.
-   The action vocabulary should remain compact.
-   The same intention may have different executions or outcomes
    depending on context.
-   Attacks must be able to miss, be interrupted, become unavailable or
    leave the character vulnerable.
-   Party members should be able to act autonomously, with high-level
    player direction rather than constant movement micromanagement.

### Open questions for later design

These are intentionally not treated as settled:

1.  Should time run at full speed during every decision, or should the
    game offer tactical slowdown?
2.  Can the player select and issue intentions to any party member, or
    only the active character?
3.  How many combatants should be supported in a typical encounter?
4.  How prominent should timed defensive reactions be?
5.  Should the game use a posture/balance meter separate from stamina?
6.  How much target switching is allowed after an action is committed?
7.  Should companions have editable behaviour priorities, simple presets
    or only high-level orders?
8.  How simulation-heavy should armour, injuries and weapon collisions
    become?
9.  What camera perspective and framing best communicate the spatial
    combat?
10. How much of the combat system should be paused or slowed for
    accessibility?

These should be resolved through prototypes and focused design
discussions, not all at once.

------------------------------------------------------------------------

## 26. Recommended Initial Scope

To protect the concept from feature creep, the first playable version
should contain:

-   One-on-one combat.
-   Two contrasting weapons.
-   Five to seven intentions per weapon.
-   Autonomous footwork and facing.
-   Contextual action resolution.
-   Range and attack-line evaluation.
-   Startup, commitment and recovery.
-   Basic guard, evade, hit, miss and interruption.
-   One enemy AI with perception and reaction delay.
-   Clear animation and UI feedback.

Do **not** begin with: - A large roster of weapons. - Full party
combat. - Complex formations. - Elaborate injury simulation. - Dozens of
abilities. - Large-scale battle AI. - Every environmental interaction.

First prove that selecting an intention and watching the character
intelligently attempt it is satisfying, understandable and skillful.

------------------------------------------------------------------------

## 27. Final Design Statement

This combat system is built around a simple but demanding idea:

**Combat is a continuous physical contest, while player control is
expressed through deliberate intentions.**

The player is not a remote puppeteer controlling every step, and the
character is not an autonomous spectator making all important decisions.
The player chooses the purpose, target, timing and tactical direction.
The character interprets the situation and performs the physical attempt
within the limits of weapon, skill, space, stamina and commitment.

Enemies follow the same rules. They observe, anticipate, misread, adapt
and exploit openings. Companions contribute through roles and high-level
orders. The battlefield remains active, spatial and consequential.

The system succeeds when a small number of clear decisions create a rich
range of believable combat situations---and when players feel that they
won or lost because they read the opponent, chose well and understood
the consequences.

**The first milestone is not a complete RPG combat system. It is one
excellent duel that proves this principle.**
