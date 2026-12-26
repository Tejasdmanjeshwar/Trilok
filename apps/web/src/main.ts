import {
  configureLabClock, labNow, DrawClock, labReview, setLiveControlsClock, labSlowMotion, reanchorLabClock,
  labFixedStepMs, SIM_STEP_MS, labFrame, labTimeScale, setLabTick
} from "./core/LabClock";
import {getBuildIdentity, formatBuildReport} from "./build-info";
import {type ArenaQuality, testRelief, type ArenaInstance, createArena, ARENA_PLINTH} from "./world/arena";
import * as THREE from "three";
import {AdaptiveDisplay, RenderMeter, DISPLAY_BUDGET} from "./core/RenderPerformance";
import {PerformanceHistory, FrameSummary, type CostStage} from "./core/PerformanceHistory";
import {RenderWarmup} from "./core/RenderWarmup";
import {ShadowGrid} from "./core/ShadowGrid";
import {arenaRelief} from "./world/terrain";
import {supportHeight} from "./movement/CollideAndSlide";
import {contactTools} from "./ContactTools";
import {
  rollLabOpponent, type LabFighterLook, LAB_PLAYER_LOOK, labEnemyEquipment, labOpponentStats, labCarriedDefenses,
  labHeldWeaponName
} from "./actors/LabOpponents";
import {type AnimatedWarrior, createAnimatedWarrior} from "./actors/AnimatedWarrior";
import {createSkinnedWarrior, type SkinnedWarrior, PROXY_HEIGHT_METERS} from "./actors/SkinnedWarrior";
import {DrawPose} from "./core/DrawPose";
import {CombatCameraDirector, type CameraShot} from "./camera/CombatCameraDirector";
import type {ViewScene} from "./camera/ViewClearance";
import {CombatMovementController} from "./movement/CombatMovementController";
import {FIGHTER_STATE_RULES, type FighterEvent, reeling} from "./combat/FighterStates";
import {CombatAudio} from "./feedback/CombatAudio";
import {WakeBudget} from "./effects/WakeBudget";
import {AirWake} from "./effects/AirWake";
import {ContactPose, holdMs} from "./feedback/ContactPose";
import {CombatEffects} from "./effects/CombatEffects";
import {groundNormal} from "./actors/GroundIK";
import {Blood} from "./effects/Blood";
import {ProjectileClashEffects, digsIn} from "./effects/ProjectileClashEffects";
import {SurfaceMarks} from "./effects/SurfaceMarks";
import {CombatFeedback} from "./feedback/CombatFeedback";
import {ImpactEffectDirector} from "./feedback/ImpactEffectDirector";
import {arrowWoundLifetime} from "./effects/ArrowWoundLifetime";
import type {SkinContact, WoundKind} from "./effects/SkinWounds";
import type {DamageBreakdown, MoveEffectSpec} from "@trilok/combat";
import {isBlunt, type Striker} from "./combat/BlowPower";
import {FootDust} from "./effects/FootDust";
import {Footfalls} from "./effects/Footfalls";
import {EncounterSession} from "./combat/EncounterSession";
import {DIRECT_CATALOG} from "./combat/direct-catalog";
import {PREVIEW_CATALOG, createPreviewEncounter} from "./combat/preview-encounter";
import {BossPhaseDirector, RAKSHASA_PHASES} from "./combat/BossPhaseDirector";
import {CombatRuntimeGuard, type RuntimeSnapshot} from "./combat/CombatRuntimeGuard";
import {CombatEventLog} from "./combat/CombatEventLog";
import {type ActionTag, attackTimeline, type ActionSpec} from "./combat/ActionTimeline";
import {HEAVY_MOVE_COST} from "./combat/HitReactions";
import {BufferedDefense, defenseOpeningTick} from "./combat/BufferedDefense";
import {CombatCommandDeck} from "./ui/CombatCommandDeck";
import {CombatHitVolumes} from "./combat/CombatHitVolumes";
import {CombatSpacing, escapePlan, spacingBand, STALK_CONFIG} from "./movement/CombatSpacing";
import {SLOW_MOTION_POLICY, defenceSlowMotionAllowed, IMPACT_SLOWMO, GUARD_FEEL} from "./combat/ImpactFeel";
import {defenceLatencies, segmentSphereGap} from "./actors/LabFeelProbe";
import {arrowVisualScale} from "./effects/ArrowVisual";
import {AimCursor, StrikeGesture, assistAim} from "@trilok/input";
import {
  ENEMY_PROFILES, type AIProfile, isTemperament, temperamentFor, sampleNature, type DecisionJournal,
  EnemyCombatBrain, journaledBrain, journalText
} from "@trilok/combat-ai";
import {FighterStamina} from "./combat/FighterStamina";
import {slopeEffort} from "./movement/Slope";
import {BrowserAimInput} from "./input/BrowserAimInput";
import {OpponentContact} from "./combat/OpponentContact";
import {DodgeThreat} from "./combat/ReactionContact";
import {nerveLeft, lameSpeed} from "./combat/BodyCondition";
import {bindPanel, bindKeys} from "./ui/BindPanel";
import {LiveBind} from "./combat/LiveBind";
import {Fighter} from "./combat/Fighter";
import {CombatInvariants} from "./combat/CombatInvariants";
import type {DrawOffset} from "./combat/ArrowFlight";
import {PerformancePanel} from "./ui/PerformancePanel";
import {STANCES} from "./combat/TurnStance";
import {SequencePlayer} from "@trilok/choreography";
import type {CombatCue} from "./combat/sequences";
import {poseProbe} from "./actors/BlendWorkerProbe";
import {LAB_CLIPS} from "./actors/SkinnedWarriorMotions";
import {POSE_LAYER_CONFIG} from "./actors/PoseLayers";
import {HIT_DIRECTION_CONFIG, angleDeg} from "./combat/HitDirection";
import {momentOf} from "./combat/PairedSequence";
import {clearWalls} from "./combat/WallContact";
import {SHOT_TIMING} from "./combat/ShotTiming";
import {firstGroundContact} from "./combat/ArrowGround";
import {DirectControls} from "./input/DirectControls";
import {modeSelector} from "./input/Hybrid";
import {reloadWhenRestored} from "./core/PageRestore";
import {freshFight, freshSweep, freshTrackNote, type Presentation, type ChargePlan, type StrikeContext, type Fight, type FightState} from "./fight/Fight";
import {mountGamePage} from "./ui/GamePage";
import type {Moves} from "./fight/Moves";
import {
  OUTSKIRTS, LEAP_DOWN_MPS, CHARGE_CLIPS, DODGE_EDGE_METERS, STAGGER_LIMIT_MS, BRACE_FALLBACK_LEAD_MS,
  GUARD_WHOLE_MELEE_THREAT, ESCAPE_ROLL, MISS_PUNISH_CONFIG, STALK_OPENING_MS
} from "./fight/tuning";
import {createFalls} from "./fight/Falls";
import {createPressing} from "./fight/Pressing";
import {createEvasions} from "./fight/Evasions";
import {createBows} from "./fight/Bows";
import {createStrikes} from "./fight/Strikes";
import {createSpacing} from "./fight/Spacing";
import {createShots} from "./fight/Shots";
import {createPlayerTurn} from "./fight/PlayerTurn";
import {createHud} from "./fight/Hud";
import {createMeleeReach} from "./fight/MeleeReach";
import {createEnemyTurn} from "./fight/EnemyTurn";
import {createArms} from "./fight/Arms";
import {createPairedPlay} from "./fight/PairedPlay";
import {createBlows} from "./fight/Blows";
import {createProjectiles} from "./fight/Projectiles";
import {createEnemyDefence} from "./fight/EnemyDefence";
import {createCounters} from "./fight/Counters";
import {createExchanges} from "./fight/Exchanges";
import {createDirectPlay} from "./fight/DirectPlay";
import "./style.css";
configureLabClock(location.search, navigator.webdriver === true);

/** The fight's state (fight/Fight). What follows from the opponent, the arena or the page is kept here. */
const duel:FightState={...freshFight(),
  get quality(){return quality;},
  get arena(){return arena;},
  get opponent(){return opponent;},
  get bossPhases(){return bossPhases;},
  get enemyBrain(){return enemyBrain;},
  get stamina(){return stamina;},
  get lastMessage(){return lastMessage;},set lastMessage(to){lastMessage=to;},
  get strayState(){return strayState;},set strayState(to){strayState=to;},
  get stagingCapture(){return stagingCapture;},
};
/** What the fight's modules ask of each other: filled once they are built, below. */
const moves={} as Moves;

const buildIdentity = getBuildIdentity();
const page = mountGamePage(buildIdentity);

/** Says while the characters load, and why if one can't (the fight goes on
 * with the placeholder body, never silently). */
/** C6.6: the battle opens only once the fighters' own bodies are built and
 * their clips loaded (the placeholder bodies are never shown while they
 * load). A failed build, or a wait past this long, opens the fight with the
 * placeholder and says why in the status line. */
const CHARACTER_WAIT_MS = 90_000;
let charactersWaitSince = labNow();
let battleOpenedAfterMs: number | null = null;

function charactersReady(now: number): boolean {
  if (!skinnedActors) return true;
  const bodies = [skinned(hero)!, skinned(enemy)!];
  if (bodies.some(b => b.buildFault || b.clipFault)) return true;
  if (bodies.every(b => b.presentReady)) return true;
  return now - charactersWaitSince > CHARACTER_WAIT_MS;
}
function updateActorStatus(): void {
  if (!skinnedActors) return;
  const bodies = [skinned(hero)!, skinned(enemy)!];
  const fault = bodies.map(b => b.buildFault).find(Boolean);
  const clipFault = bodies.map(b => b.clipFault).find(Boolean);
  // Say what is actually on screen: the placeholder only while a body is
  // not built; a built body still fetching animations is not a placeholder.
  const text = fault ? "Character model failed to load (placeholder shown): " + fault :
    clipFault ? "Some character animations failed to load: " + clipFault :
    bodies.every(b => b.presentReady) || duel.presentation === "intro" ? "" :
    bodies.some(b => !b.skinnedReady) ? "Character model still loading (placeholder shown)." :
    "Loading character animations…";
  if (page.actorStatus.textContent !== text) page.actorStatus.textContent = text;
  page.actorStatus.hidden = !text;
  page.actorStatus.classList.toggle("is-fault", !!fault);
}

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const c63GameplayReview=new URLSearchParams(location.search).has("c63-gameplay-metrics");
let quality: ArenaQuality = /Android|iPhone|iPad/i.test(navigator.userAgent) ? "low" : "high";
page.qualityButton.textContent = "⚙ " + (quality === "high" ? "HIGH" : "MOBILE");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ca497);
scene.fog = new THREE.FogExp2(0x8ca497, 0.0095);
const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 220);
const renderer = new THREE.WebGLRenderer({ antialias: quality === "high", powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.45;
page.viewport.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xc5dced, 0x314337, 2.1));
scene.add(new THREE.AmbientLight(0xacc7ae, 0.2));
const sun = new THREE.DirectionalLight(0xffd8a0, 3.5);
sun.position.set(-23, 31, 19);
sun.target.position.set(0, 0, 0);
scene.add(sun, sun.target);
/**
 * Owner (18 Dec: "our character model needs shadow"; real-time light and
 * shadow on phones too, no blob). The sun's shadow covers the fight, not
 * the whole arena: a box `halfMeters` either side of the fighters' midpoint
 * (plus `spreadShare` of their separation, at most `maxHalfMeters`),
 * following them, so the map's texels go where the bodies are (the old
 * 46 m box spread 2048 texels over the whole arena). HIGH: 2048 soft;
 * MOBILE: 1024 plain filtering. Sustained real frame pressure can reduce
 * either map to 512, independently of the simulation step.
 */
const SHADOW_CONFIG = { halfMeters: 6, spreadShare: .6, maxHalfMeters: 14, stepMeters: 1,
  // Small: larger, the shadow began 3-4 cm off the feet and they looked to float.
  bias: -0.0001, normalBias: 0.01 };
const SUN_OFFSET = sun.position.clone();
let shadowHalf = 0;
const display = new AdaptiveDisplay();
const meter = new RenderMeter();
const drawClock = new DrawClock();
const perfHistory = new PerformanceHistory();
const pacing=new FrameSummary();
const warmup=new RenderWarmup();
const markCost = (stage: CostStage):void => perfHistory.mark(stage);
// Three updates scene matrices before scene.onBeforeRender, then builds the
// visible list, submits shadows and resets its counters for the main pass.
scene.onBeforeRender=()=>{
  // Three has propagated the final (possibly interpolated) bone matrices.
  contactOverlay?.drawBody(skinned(hero)?.selfCollision,skinned(enemy)?.selfCollision);
  markCost("renderList");
};
// Break down main-pass submission only during explicit DEV capture.
const direct=renderer.renderBufferDirect;
const profileDirect:typeof direct=(view,world,geometry,material,object,group)=>{
  const equipment=object.userData.labEquipment===true;
  perfHistory.direct(material.uuid,equipment);
  if(!perfHistory.submitting) return direct.call(renderer,view,world,geometry,material,object,group);
  markCost(equipment ? "equipmentDraw" : (object as THREE.SkinnedMesh).isSkinnedMesh ? "skinDraw" :
    material.transparent ? "transparentDraw" : "opaqueDraw");
  direct.call(renderer,view,world,geometry,material,object,group);
  markCost("submit");
};
const renderShadows=renderer.shadowMap.render.bind(renderer.shadowMap);
renderer.shadowMap.render=(lights,world,view)=>{
  if(!perfHistory.recording) return renderShadows(lights,world,view);
  const before=renderer.info.render, calls=before.calls, triangles=before.triangles;
  markCost("shadowPass");
  renderShadows(lights,world,view);
  perfHistory.shadows(before.calls-calls,before.triangles-triangles);
  markCost("mainSetup");
};
scene.onAfterRender=()=>markCost("renderEnd");

function applyResolution(): void {
  const ratio = Math.min(devicePixelRatio || 1, DISPLAY_BUDGET[quality].maxRatio);
  renderer.setPixelRatio(ratio * display.scale);
}
function applyQuality(): void {
  const high = quality === "high";
  applyResolution();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = true;
  renderer.shadowMap.type = high && !display.fallback ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  sun.castShadow = true;
  const size = display.fallback ? DISPLAY_BUDGET.fallbackShadow : DISPLAY_BUDGET[quality].shadow;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = SHADOW_CONFIG.bias;
  sun.shadow.normalBias = SHADOW_CONFIG.normalBias;
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
  shadowHalf = 0;
  renderer.shadowMap.needsUpdate = true;
}
/** The sun's shadow box over the fight this frame (SHADOW_CONFIG). */
const shadowGrid = new ShadowGrid(SUN_OFFSET);
function followShadow(): void {
  const c = SHADOW_CONFIG;
  // DrawPose changes local matrices for the draw only. Both roots are in scene space.
  if(hero.root.matrixAutoUpdate) hero.root.updateMatrix();
  if(enemy.root.matrixAutoUpdate) enemy.root.updateMatrix();
  const mid=shadowGrid.center(hero.root.matrix,enemy.root.matrix,c,sun.shadow.mapSize.x);
  const half=shadowGrid.half;
  if (half !== shadowHalf) {
    shadowHalf = half;
    const cam = sun.shadow.camera;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.updateProjectionMatrix();
  }
  sun.target.position.copy(mid);
  sun.position.copy(mid).add(SUN_OFFSET);
  sun.target.updateMatrixWorld();
}
applyQuality();

/** The arena's ground: level in the middle with a mound, a terrace and a
 * hollow around it (arenaRelief). `?lab-ground=flat` levels it, `uneven`
 * covers it in bumps (reviews). */
const LAB_GROUND = new URLSearchParams(location.search).get("lab-ground");
const LAB_GROUND_RELIEF = LAB_GROUND === "flat" ? undefined : LAB_GROUND === "uneven" ? testRelief : arenaRelief;
const LAB_GROUND_OPTIONS = {relief: LAB_GROUND_RELIEF, stones: LAB_GROUND === null};
let arena: ArenaInstance = createArena(119, quality, LAB_GROUND_OPTIONS);
/** What the fighters' feet stand on: the surface drawn (GroundIK). */
const arenaGround = {height: (x: number, z: number) => arena.groundHeight(x, z)};
/** What a body can stand on under a point, its feet at `feet`: the ground,
 * or a stone's top it has reached. */
const support = (x: number, z: number, feet: number) => supportHeight({solids: arena.solids, ground: arenaBare, bounds: null}, x, z, feet);
const arenaBare = {height: (x: number, z: number) => arena.bareHeight(x, z)};

/** How high its feet are, for what it clears. */
const feetOf = (actor: THREE.Object3D) => actor === hero.root && duel.airborne ?
  duel.airborne.from + duel.airborne.flight.height((labNow() - duel.airborne.at) / 1000) : actor.position.y;

scene.add(arena.root);
// C6.6 (batch L1, default since phase A) presents both combatants with the
// Studio's skinned character; combat runs on the same proxies either way.
const labQuery=new URLSearchParams(location.search);
// The Studio's skinned characters are the Lab's fighters (C6.6 phase A);
// `?actors=proxy` keeps the old placeholder bodies (combat rules reviews).
const skinnedActors=labQuery.get("actors")!=="proxy";
const contactOverlay=skinnedActors?contactTools(scene,labQuery.has("prop-contacts")):undefined;
if (skinnedActors) page.loadingText.textContent = "SUMMONING THE FIGHTERS";
// C6.6 phase A: a random adult opponent every encounter (`?opponent=<n>`
// fixes the first one, for reviews), its weapons look only.
const opponentSeeds=(():()=>number=>{
  const fixed=Number(labQuery.get("opponent"));
  let next=Number.isSafeInteger(fixed)&&fixed>0?fixed:
    (crypto.getRandomValues(new Uint32Array(1))[0]!>>>1)+1;
  return ()=>next++;
})();
// Bosses are rare (LAB_BOSS_CHANCE); `?boss=1` makes every opponent one,
// `?boss=0` none (reviews).
const forcedBoss=labQuery.get("boss")==="1"?{boss:true}:labQuery.get("boss")==="0"?{boss:false}:undefined;
const rollOpponent=(seed:number)=>rollLabOpponent(seed,forcedBoss);
let opponentSeed=opponentSeeds();
let opponent:LabFighterLook=rollOpponent(opponentSeed);
const createActor=(role:"archer"|"rakshasa"):AnimatedWarrior=>
  skinnedActors?createSkinnedWarrior(role,role==="archer"?
    {look:LAB_PLAYER_LOOK,seed:7,legacyMotion:labQuery.has("lab-legacy-motion"),ground:arenaGround,profile:markCost}:
    {look:opponent,seed:opponentSeed,legacyMotion:labQuery.has("lab-legacy-motion"),ground:arenaGround,profile:markCost}):createAnimatedWarrior(role);
const hero: AnimatedWarrior = createActor("archer");
const enemy: AnimatedWarrior = createActor("rakshasa");
const drawPose=new DrawPose([hero.root,enemy.root,camera]);
const skinned=(actor:AnimatedWarrior):SkinnedWarrior|undefined=>
  skinnedActors?actor as SkinnedWarrior:undefined;
/** The opponent's starting weapon class (its first carried weapon). */
const enemyStartWeapon=():"sword"|"bow"=>
  skinnedActors&&!opponent.loadout.melee?"bow":"sword";
/** Where a melee attacker stops: the combat reach, or closer for a human
 * body that couldn't reach that far (presentation only). */
const meleeStop=(actor:AnimatedWarrior,reach:number):number=>
  skinned(actor)?.meleeStopMeters(reach)??reach;
/** Chest height above the actor root (m): the proxy's, or 62 % of the
 * human body's measured height. */
const chestHeight=(actor:AnimatedWarrior,proxy:number):number=>{
  const body=skinned(actor);
  return body?.skinnedReady?body.heightMeters*.62:proxy;
};
// Ground IK batch: the fighters stand on the plinth's top (their roots
// were 0.15 and 0.12 m up, from the proxy era: the skinned bodies, grounded
// to the root, stood 8-11 cm above the stone in every state).
const HERO_HOME=new THREE.Vector3(-3.8, ARENA_PLINTH.top, 2.7);
const ENEMY_HOME=new THREE.Vector3(3.3, ARENA_PLINTH.top, -3.8);
hero.root.position.copy(HERO_HOME);
enemy.root.position.copy(ENEMY_HOME);
scene.add(hero.root, enemy.root);
hero.face(enemy.root.position);
enemy.face(hero.root.position);
const director = new CombatCameraDirector(camera, hero.root, enemy.root);
const viewScene:ViewScene={ground:(x,z)=>arena.groundHeight(x,z),get columns(){return arena.columns;}};
director.view=viewScene;
const movement = new CombatMovementController("fixed",FIGHTER_STATE_RULES.moving.maxSpeed);
// `?lab-legacy-motion`: the pre-R1 motion, to measure before against after.
const legacyMotion = labQuery.has("lab-legacy-motion");
/** Action cancel windows (combat/ActionTimeline): observed and logged by
 * default; `?actionRules=enforce` refuses what they don't allow. */
const requestedControls=labQuery.get("controls");
const manual=skinnedActors&&!legacyMotion&&requestedControls!=="classic"&&
  (!labReview()||requestedControls==="direct"||requestedControls==="hybrid");
setLiveControlsClock(manual);
const hybrid=manual&&requestedControls!=="direct";

const actionRulesMode = labQuery.get("actionRules") === "enforce" ? "enforce" as const : "observe" as const;
movement.physicalTravel = skinnedActors && !legacyMotion;
// C6.6 physics stage 1: bodies follow their plans within their limits.
movement.physicsBody = skinnedActors && !legacyMotion;

if (skinnedActors) movement.bounds = OUTSKIRTS;
movement.ground = arenaBare;
movement.solids = arena.solids;
movement.feetOf = feetOf;
// Nobody walks off a ledge without meaning to; the player may.
movement.mindsEdge = actor => !(manual && actor === hero.root) && !duel.falling[actor === hero.root ? "hero" : "enemy"] &&
  !["carried", "knockback"].includes(movement.activity(actor) ?? "");
movement.offGround = actor => !!duel.falling[actor === hero.root ? "hero" : "enemy"];
movement.onCollide = (actor, n, into) => {
  if (into > .5) combatLog.add(labNow(), "move", actor === hero.root ? "hero" : "enemy",
    `meets something solid at ${into.toFixed(1)} m/s and slides along it (${n.x.toFixed(2)}, ${n.z.toFixed(2)})`);
};
// R2: the camera follows the combat line as the fighters circle.
if (skinnedActors) director.setCombatAxisReference(ENEMY_HOME.clone().sub(HERO_HOME));
movement.register(hero.root);
movement.register(enemy.root);
hero.equip("bow");
enemy.equip(enemyStartWeapon());
const sound = new CombatAudio();
const wakeBudget=new WakeBudget();
const air=new AirWake(scene,reduceMotion);
const contactPose=new ContactPose();
function holdContact(now:number,weapon:string,guard:boolean,heavy:boolean){
  if(reduceMotion||!skinnedActors||legacyMotion||binding.tracking)return;
  contactPose.request(now,holdMs(weapon,guard,heavy),()=>[
    ...skinned(hero)!.contactArms(),...skinned(enemy)!.contactArms()
  ]);
}
const effects = new CombatEffects(scene,(id,power)=>sound.contact(id,power),reduceMotion,air,(head,travel,style,now)=>{
  const {x,z}=head,y=arenaGround.height(x,z),gap=head.y-y;
  if(gap>.28||gap<-.08)return;
  const normal=groundNormal(arenaGround,x,z),point=new THREE.Vector3(x,y,z).addScaledVector(normal,.005);
  const drift=travel.clone().projectOnPlane(normal).normalize();
  const strength=Math.min(1,travel.length()/10)*(1-Math.max(0,gap)/.28);
  const surface=Math.hypot(x,z)<=ARENA_PLINTH.radius?"sandstone":"soil";
  footDust.emit({point,normal,drift,strength,side:"left",surface},now,quality==="low"||display.fallback,true);
  if(gap<=.035&&travel.y< -1){
    // A head or a great blade driven into the ground.
    if(style==="blunt"||style==="greatsword"){
      if(now-groundStruckAt<240)return;
      groundStruckAt=now;
      effects.slam(point,.5+.8*strength,.25+.3*strength,now,quality==="low");
      if(style==="blunt"&&surface==="sandstone"&&gap<=0)air.pulse(point,normal,now,"stone");
    }else effects.fragments("earth",point,drift.addScaledVector(normal,1.6),strength,now,quality==="low");
  }
},quality!=="low");
let groundStruckAt=-Infinity;
effects.ground={height:(x,z)=>arena.groundHeight(x,z),normal:(x,z)=>groundNormal(arenaGround,x,z)};
const blood=new Blood(scene,effects.ground,reduceMotion);
const projectiles = new ProjectileClashEffects(scene,air);
projectiles.ground=arenaGround;
projectiles.onGround=(point,v,now)=>{
  // Earth holds an arrow; a stone breaks it.
  const stone=hitsStone(point);
  effects.impact(stone?"snap":"earth",point,stone?v.clone().multiplyScalar(-.2):new THREE.Vector3(v.x,Math.abs(v.y),v.z),.38,now,quality==="low");
  return !stone;
};
/** A point on the ground is a stone's (its side counts: the bisected contact is just inside). */
function hitsStone(p:{readonly x:number;readonly z:number}):boolean{return arena.groundHeight(p.x,p.z)>arena.bareHeight(p.x,p.z)+.01;}
const surfaceMarks = new SurfaceMarks();
const visualFeedback = new CombatFeedback(scene, page.host, reduceMotion);
const impactDirector = new ImpactEffectDirector();
impactDirector
  .register("wound_mark", context => {
    // (A skinned body's wounds are in its skin: markWound.)
    if(!skinnedActors&&context.attachment&&!context.breakdown?.reasons.some(r=>r.startsWith("armor:")))surfaceMarks.add("wound",{
      point:context.point,normal:context.normal,anchor:context.attachment,
    });
  })
  .register("embed_arrow", context => {
    if(!context.projectileId || !context.attachment || !context.breakdown) return;
    const lifetime = arrowWoundLifetime(context.breakdown);
    // In the skin where it met it, and there for the fight (Phase 8).
    const skin = woundAt?.id === context.projectileId ? woundAt.skin : null;
    const expiresAtTurn = skinnedActors || lifetime.turns === null ? null :
      (context.turn ?? session.state.turn) + lifetime.turns;
    projectiles.embed(context.projectileId,skin?.bone??context.attachment,
      skin?.point??context.point,skin?digsIn(context.velocity,skin.normal):context.velocity,skin?SHAFT_DEPTH[lifetime.severity]:.12,{
        ownerId:context.breakdown.defenderId,expiresAtTurn,
      });
  });
/** How deep a shaft goes in by the wound it made (its head is .2 long), and
 * where the last one met the skin. */
const SHAFT_DEPTH={minor:.2,deep:.23,severe:.27};
let woundAt:{id:string;skin:SkinContact}|null=null;
/** Phase 8: the blow's mark in the struck body's skin. */
function markWound(target:AnimatedWarrior,hit:DamageBreakdown,weapon:string,point:THREE.Vector3,travel:THREE.Vector3|null,projectileId:string|null,now:number):{skin:SkinContact;kind:WoundKind}|null{
  if(!(hit.finalDamage>0)||hit.reasons.some(r=>r.startsWith("armor:")))return null;
  const force=THREE.MathUtils.clamp(hit.finalDamage/session.state.actors[hit.defenderId]!.maxHp/WOUND_GRAVE+(hit.critical?.25:0),0,1);
  const spill=duel.spilled[hit.defenderId==="hero"?"hero":"enemy"];
  const kind:WoundKind=projectileId?"stab":isBlunt(weapon as Striker)?"bruise":weapon.endsWith("-axe")?"chop":
    session.catalog.attacks[hit.moveId]?.intent==="thrust"?"stab":"cut";
  // (A light blow scratches a sound part: it runs only once the part gives.)
  const grave=kind==="bruise"?force:Math.max(.35*force,spill);
  const skin=skinned(target)?.wound(kind,point,travel,grave,projectileId&&travel?travel:undefined);
  if(skin&&projectileId)woundAt={id:projectileId,skin};
  // An edge flings blood along its way, an arrow little and back the way it
  // came; what a blunt blow spills is BodyWounds' to say.
  if(skin&&spill>.04){
    const thrown=travel?travel.clone().multiplyScalar(projectileId?-.03:.55):new THREE.Vector3(),amount=spill*(kind==="chop"?1:kind==="cut"?.85:kind==="stab"?.45:.35);
    blood.spray(skin.point,thrown,skin.normal,amount,now,quality==="low");
    effects.mist(skin.point,thrown.addScaledVector(skin.normal,.6),amount,now);
  }
  return skin?{skin,kind}:null;
}
/** A blow that takes this share of a whole life leaves the gravest mark. */
const WOUND_GRAVE=.24;
const heroSocket = new THREE.Vector3();
const targetPoint = new THREE.Vector3();
const footDust=new FootDust(scene);
const footfalls={hero:new Footfalls(),enemy:new Footfalls()};

const session = new EncounterSession(manual?DIRECT_CATALOG:PREVIEW_CATALOG,()=>
  skinnedActors?createPreviewEncounter(labEnemyEquipment(opponent.loadout),labOpponentStats(opponent),
    {hero:labCarriedDefenses(LAB_PLAYER_LOOK),enemy:labCarriedDefenses(opponent)})
    :createPreviewEncounter());
/** Only a boss fights in phases; a regular opponent keeps the first
 * stage's moves and never transforms. */
const bossFight=():boolean=>!!opponent.boss;
const opponentPhases=():BossPhaseDirector=>!skinnedActors||opponent.boss
  ?new BossPhaseDirector():new BossPhaseDirector("enemy",[RAKSHASA_PHASES[0]!]);
let bossPhases=opponentPhases();
const runtimeGuard = new CombatRuntimeGuard();
/** Owner request: the sequence of combat events with their timings, to
 * share for diagnosis (Shift+L or LOG downloads it). */
const combatLog = new CombatEventLog();
{
  const record = runtimeGuard.record.bind(runtimeGuard);
  runtimeGuard.record = (atMs: number, kind: string, detail = "") => {
    record(atMs, kind, detail);
    if (kind === "state-refused") return; // the fighter line already says it
    const k = /error|fault/.test(kind) ? "error" : kind === "phase" ? "phase" : /input|defense|buffer/.test(kind) ? "input" :
      /attack|feint/.test(kind) ? "attack" : "note";
    combatLog.add(atMs, k, /^enemy/.test(kind) ? "enemy" : /player|input|defense/.test(kind) ? "hero" : "",
      kind + (detail ? " " + detail : ""));
  };
  const who = (o: THREE.Object3D) => o === hero.root ? "hero" : o === enemy.root ? "enemy" : "?";
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const at = (o: THREE.Object3D) => `(${r2(o.position.x)}, ${r2(o.position.z)})`;
  const m = movement as unknown as Record<string, (...a: unknown[]) => unknown>;
  const v = (a: THREE.Vector3) => `(${r2(a.x)}, ${r2(a.z)})`;
  const describe: Record<string, (a: unknown[]) => string> = {
    approach: a => `to ${r2(a[2] as number)} m of ${who(a[1] as THREE.Object3D)} in ${Math.round(a[4] as number)} ms`,
    retreat: a => `home in ${Math.round(a[2] as number)} ms`,
    dodge: a => `${a[5]} ${r2(a[4] as number)} m from ${who(a[1] as THREE.Object3D)} in ${Math.round(a[3] as number)} ms` +
      (a[6] ? ` (${a[6] === true ? "step" : a[6]})` : ""),
    halt: () => "",
    stepTo: a => `to ${v(a[1] as THREE.Vector3)} in ${Math.round(a[3] as number)} ms`,
    push: a => `to ${v(a[1] as THREE.Vector3)} after ${Math.round(a[3] as number)} ms, over ${Math.round(a[4] as number)} ms`,
  };
  for (const [name, text] of Object.entries(describe)) {
    const original = m[name]!.bind(movement);
    m[name] = (...args: unknown[]) => {
      const actor = args[0] as THREE.Object3D;
      combatLog.add(labNow(), "move", who(actor), `${name} from ${at(actor)} ${text(args)}`.trim());
      return original(...args);
    };
  }
  const setShot = director.setShot.bind(director);
  let lastShot = "";
  director.setShot = ((shot: Parameters<typeof director.setShot>[0]) => {
    if (shot !== lastShot) combatLog.add(labNow(), "camera", "", "shot " + shot);
    lastShot = shot;
    return setShot(shot);
  }) as typeof director.setShot;
}
/** The attack just committed: its hits' impacts and defence windows. */
function logPending(now: number,durationMs:number): void {
  const p = session.state.pending;
  if (!p) return;
  // The attacker's action: its timeline from the combat's own impacts.
  const move = session.catalog.attacks[p.moveId];
  if (move && skinnedActors) {
    const tags: ActionTag[] = [move.delivery === "melee_contact" ? "melee" : "ranged"];
    if (move.resourceCost >= HEAVY_MOVE_COST) tags.push("heavy");
    // Bookkeeping: a bad timeline is reported, never stops the attack.
    try {
      fsm(p.attackerId === "hero" ? hero : enemy).begin(attackTimeline(p.moveId,
        p.hits.map(h => h.impactTick - now), Math.max(durationMs,
          ...p.hits.map(h => h.impactTick - now)), tags), now);
    } catch (error) {
      runtimeGuard.record(now, "timeline-error", error instanceof Error ? error.message : String(error));
    }
  }
  const windows = session.legalReactions().map(o =>
    `${o.technique} ${Math.round(o.targetTick - o.timing.earlyTicks - now)}..${Math.round(o.targetTick + o.timing.lateTicks - now)}ms`);
  combatLog.add(now, "attack", p.attackerId, `${p.moveId} -> ${p.defenderId} sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m; ` +
    `hits at ${p.hits.map(h => "+" + Math.round(h.impactTick - now) + "ms").join(", ")}` +
    (windows.length ? `; windows (hit 1) ${windows.join(", ")}` : ""));
}
const defenseBuffer = new BufferedDefense(110);

function runtimeSnapshot(nowMs:number):RuntimeSnapshot {
  return {
    nowMs,phaseAtMs:duel.phaseAt,presentation:duel.presentation,domainPhase:session.state.phase,
    turn:session.state.turn,actorId:session.state.activeActorId,
    pendingImpactTick:session.state.pending?.impactTick ?? null,
    counterImpactTick:session.state.pendingCounter?.impactTick ?? null,
    projectileImpactTick:session.state.pendingProjectile?.impactTick ?? null,
    sequenceId:duel.choreography.sequenceId,
  };
}
const commandDeck = new CombatCommandDeck(page.moveDeckRoot, page.weaponDeckRoot, {
  onMoveSelected: () => moves.updateHud(),
  onEquip: id => changeWeapon(id),
});
const heroHitVolumes = new CombatHitVolumes(hero.root, session.state.actors.hero!, session.catalog);
const enemyHitVolumes = new CombatHitVolumes(enemy.root, session.state.actors.enemy!, session.catalog);
// Skinned actors: the hit volumes ride the human body's bones, and the
// camera frames each fighter by its measured height.
/** Hit marker, damage numbers and banner, impact rings, sparks and wounds
 * at the fighters' human size (C6.6): the old sizes over the proxies' height
 * ratio. The opponent's ratio is the smaller (its proxy was the taller), so
 * the marks sized for it fit both. */
let heroFraming=1,enemyFraming=1;
/** C6.6 R2: spacing and the dance between actions (skinned Lab), and an
 * action deferred until an escape has made room. */
const spacing=new CombatSpacing(opponentSeed^0x9e3779b9);

/** R4: when each fighter's defence motion started (it isn't restarted at
 * the strike), and the lockout after a whiffed (too early) press. */
const defenceShownAt=new Map<string,number>();

/** R4: a defence lands with weight: a perfect one stops time briefly and
 * punches the camera (a parry also sparks, see playOutcome); a good one less. */
function defenceFeedback(kind:"dodge"|"parry"|"intercept",grade:string,target:AnimatedWarrior,now:number):void{
  if(reduceMotion)return;
  const perfect=grade==="perfect";
  if(kind==="dodge"){
    // The opponent's dodge plays at full speed (SLOW_MOTION_POLICY: no
    // freeze or slowing for its defences).
    if(SLOW_MOTION_POLICY.forHeroOnly&&target!==hero)return;

    director.impact(perfect?.18:.08,perfect?.35:.15);
  }else if(kind==="parry"&&perfect){

    director.impact(.5,.6);
    // Keep the existing perfect-parry slow-motion policy separate from the arm hold.
    const parrier=target===hero?"hero":"enemy";
    if(!slowmoOff&&skinnedActors&&!legacyMotion&&defenceSlowMotionAllowed(parrier,moves.pendingRanged(),now,duel.defenceSlowmoAt)){
      duel.defenceSlowmoAt=now;
      const c=IMPACT_SLOWMO.perfectParry;
      labSlowMotion(c.scale,c.ms+110,c.easeMs,110);
      combatLog.add(now,"camera",target===hero?"hero":"enemy",`perfect parry slow motion x${c.scale} for ${c.ms} ms of game time`);
    }
  }
}

/** R0 report: slide per actor and state, defence latencies, contact gaps. */
function feelReport(){
  const d=skinned(hero)?.defenceTiming;
  const timelines=duel.feelDefences.map(t=>{
    // The actor's own timeline belongs to the latest defence only.
    const own=t===duel.feelDefences[duel.feelDefences.length-1]&&d&&d.motionAt>=t.inputAt-1?d:null;
    return defenceLatencies({...t,motionAt:own?.motionAt,firstFrameAt:own?.firstFrameAt??undefined,
      evadedAt:own?.evadedAt??undefined});
  });
  return {slide:{hero:skinned(hero)?.feel.slide,enemy:skinned(enemy)?.feel.slide},
    ground:{hero:skinned(hero)?.feel.ground,enemy:skinned(enemy)?.feel.ground},
    defences:timelines,contacts:duel.feelContacts,strike:duel.lastStrikePlan};
}
// The slide report sorts its samples: refreshed twice a second, not per frame.
let feelAt=-Infinity,feelLast:ReturnType<typeof feelReport>|undefined;
function feelCached(now:number){
  if(!feelLast||now-feelAt>=500){feelLast=feelReport();feelAt=now;}
  return feelLast;
}

function recordContact(attacker:AnimatedWarrior,defender:"hero"|"enemy",now:number):void{
  if(!skinnedActors)return;
  const pending=session.state.pending;
  const key=pending?`${pending.attackerId}|${pending.moveId}|${pending.impactTick}|${pending.hitIndex}`:"";
  if(key&&key===duel.contactKey)return;
  duel.contactKey=key;
  const segment=skinned(attacker)?.weaponSegment()??null;
  const volumes=(defender==="hero"?heroHitVolumes:enemyHitVolumes).describe();
  const gap=segment?segmentSphereGap(segment.base,segment.tip,volumes):null;
  const shown=skinned(attacker)?.presentation;
  duel.feelContacts.push({attacker:attacker===hero?"hero":"enemy",moveId:pending?.moveId??"?",
    gapMeters:gap===null?null:Math.round(gap*1000)/1000,atMs:Math.round(now),
    // What the attacker showed at the contact (the strike's clip and how
    // far into it), and how far apart the fighters stood.
    separation:Math.round(movement.separation(hero.root,enemy.root)*1000)/1000,
    clip:shown?.clip??null,clipSeconds:shown?Math.round(shown.clipSeconds*1000)/1000:null,
    motion:shown?.motion??null,plan:duel.lastStrikePlan&&{gap:Math.round(duel.lastStrikePlan.gap*100)/100,
      stop:Math.round(duel.lastStrikePlan.stop*100)/100,approach:Math.round(duel.lastStrikePlan.approachMeters*100)/100,
      approachMs:Math.round(duel.lastStrikePlan.approachMs),scale:Math.round(duel.lastStrikePlan.scale*100)/100,
      lunge:Math.round(duel.lastStrikePlan.strikeTravelMeters*100)/100},
    root:shown?.rootMotion?Math.round(shown.rootMotion.travel*100)/100:null,
    local:segment?(()=>{const r=attacker.root;const f=(v:THREE.Vector3)=>r.worldToLocal(v.clone()).toArray().map(x=>Math.round(x*100)/100);
      return {base:f(segment.base),tip:f(segment.tip),reach:(duel.lastStrikePlan as {measuredReach?:number|null}|null)?.measuredReach??null};})():null,
    track:{...duel.trackNote,sepAtCommit:duel.trackNote.sepAtCommit===null?null:Math.round(duel.trackNote.sepAtCommit*100)/100}});
  if(duel.feelContacts.length>40)duel.feelContacts.shift();
  const c=duel.feelContacts[duel.feelContacts.length-1]!;
  combatLog.add(now,"contact",c.attacker,`${c.moveId} weapon-to-body ${c.gapMeters??"?"} m, sep ${c.separation} m, `+
    `clip ${c.clip??"-"}@${c.clipSeconds??"-"}s, planned stop ${duel.lastStrikePlan?.stop.toFixed(2)??"-"} m`);
}
const markScale=():number=>Math.min(heroFraming,enemyFraming);
function applyMarkScale():void{
  const k=markScale();
  page.host.style.setProperty("--lab-mark-scale",k.toFixed(3));
  visualFeedback.setScale(k);
  surfaceMarks.setScale(k);
}
/** Where each fighter starts an encounter (the circling moves the movement
 * controller's "home" with them; a new encounter starts from here). */
const heroStart=HERO_HOME.clone(),enemyStart=ENEMY_HOME.clone();
function placeAtStart():void{
  movement.rehome(hero.root,heroStart);
  movement.rehome(enemy.root,enemyStart);
  movement.reset();
  hero.face(enemy.root.position);enemy.face(hero.root.position);
}
skinned(hero)?.onBody(info=>{
  heroHitVolumes.rebind(info.hitVolumes);
  // The old composition at human scale: the fighters' places close in about
  // their midpoint by the player's height over the proxy's, and the camera's
  // offsets scale the same way, so the player keeps its screen share and
  // the opponent shows its true size beside it (C6.6 phase A). The combat
  // ranges are unaffected: the start stays beyond 5 m and inside every
  // engage range.
  const k=info.heightMeters/PROXY_HEIGHT_METERS.archer;
  const middle=HERO_HOME.clone().add(ENEMY_HOME).multiplyScalar(.5);
  const place=(home:THREE.Vector3)=>{
    const p=middle.clone().addScaledVector(home.clone().sub(middle),k);
    p.y=home.y;return p;
  };
  heroStart.copy(place(HERO_HOME));
  enemyStart.copy(place(ENEMY_HOME));
  placeAtStart();
  director.setFraming(k,undefined);
  heroFraming=k;
  applyMarkScale();
  // Arrows sized to the archer.
  const arrow=arrowVisualScale(info.heightMeters);
  projectiles.setScale(markScale(),arrow);
});
skinned(enemy)?.onBody(info=>{
  enemyHitVolumes.rebind(info.hitVolumes);
  enemyFraming=info.heightMeters/PROXY_HEIGHT_METERS.rakshasa;
  applyMarkScale();
  director.setFraming(undefined,info.heightMeters/PROXY_HEIGHT_METERS.rakshasa);
});
const aimCursor = new AimCursor();
let hoveredRegion: string | null = null;

const clashPoint = new THREE.Vector3();
const projectileTarget = new THREE.Vector3();

/** C6.6 Phase 5: the opponent's skill (reaction delay, awareness, timing
 * error, from ENEMY_PROFILES); `?skill=novice|capable|elite`. */
const LAB_SKILL:keyof typeof ENEMY_PROFILES=(()=>{const v=labQuery.get("skill");
  return v&&v in ENEMY_PROFILES?v as keyof typeof ENEMY_PROFILES:"capable";})();
/** The opponent's temperament (@trilok/combat-ai TEMPERAMENTS), drawn from
 * its seed, and its own variation around tier and temperament
 * (sampleNature); `?temper=<id>` picks one, `?temper=fixed` keeps the tier
 * exactly. The same opponent seed gives the same nature. */
const LAB_TEMPER=labQuery.get("temper");
const opponentNature=():{profile:AIProfile;temper:string}=>{
  const tier=ENEMY_PROFILES[LAB_SKILL];
  if(LAB_TEMPER==="fixed")return {profile:tier,temper:"tier"};
  const temper=LAB_TEMPER&&isTemperament(LAB_TEMPER)?LAB_TEMPER:temperamentFor(opponentSeed|0);
  return {profile:sampleNature(tier,temper,opponentSeed|0),temper};
};
/** The opponent as the player reads it: its look, skill and temperament. */
const opponentTitle=():string=>{const t=opponentNature().temper;return `${opponent.label} · ${LAB_SKILL}${t==="tier"?"":", "+t}`;};
/** The player's own nature: general capability traits read by the same
 * rules as the opponent's (tunable; `?composure=0..1`, `?reflex=0..1`,
 * `?aggression=0..1`: how eagerly it presses an archer; `?endurance=0..1`:
 * its stamina). */
const HERO_NATURE=(()=>{const q=(k:string,d:number)=>{const v=Number(labQuery.get(k));return labQuery.has(k)&&Number.isFinite(v)?Math.max(0,Math.min(1,v)):d;};
  return {composure:q("composure",.7),reflex:q("reflex",ENEMY_PROFILES.capable.reflex),
    aggression:q("aggression",ENEMY_PROFILES.capable.aggression),reactionMs:ENEMY_PROFILES.capable.perceptionDelayTicks,
    insight:q("insight",ENEMY_PROFILES.capable.insight),
    endurance:q("endurance",ENEMY_PROFILES.capable.endurance)};})();
/** Encounters so far: with the opponent's seed it seeds the brain, so each
 * encounter varies but replays the same from its log. */
let encounterIndex=0;
// C6.6 Phase 5: every call to the brain is journaled (decision-journal),
// so the fight's decisions replay from the saved log and the seed.
let decisionJournal:DecisionJournal|null=null;
const newEnemyBrain=():EnemyCombatBrain=>{
  const made=journaledBrain(opponentNature().profile,
    (Math.imul(opponentSeed|0,0x9e3779b1)^Math.imul(encounterIndex+1,0x85ebca6b))|0||119,session.catalog);
  decisionJournal=made.journal;
  const p=made.brain.profile;
  combatLog.add(labNow(),"session","enemy",`nature: ${opponentTitle()} (aggression ${p.aggression.toFixed(2)}, defence ${p.defensePreference.toFixed(2)}, `+
    `reaction ${p.perceptionDelayTicks} ms, insight ${(p.insight??0).toFixed(2)}, composure ${(p.composure??0).toFixed(2)}, `+
    `reflex ${(p.reflex??0).toFixed(2)}, adaptability ${(p.adaptability??0).toFixed(2)})`);
  return made.brain;
};
let enemyBrain = newEnemyBrain();
/** B: both fighters' stamina (@trilok/combat-ai stamina.ts), made with the
 * opponent's nature; the same rules for both. */
const physiqueOf=(look:typeof opponent)=>({muscle:look.body["macro/muscle"]??.5,weight:look.body["macro/weight"]??.5,age:look.body["macro/age"]??.5});
const newStamina=():FighterStamina=>{
  const made=new FighterStamina({
    hero:{endurance:HERO_NATURE.endurance,build:LAB_PLAYER_LOOK.build,body:physiqueOf(LAB_PLAYER_LOOK)},
    enemy:{endurance:enemyBrain.profile.endurance??ENEMY_PROFILES.capable.endurance,build:opponent.build,body:physiqueOf(opponent)},
  },(now,who,text)=>combatLog.add(now,"fighter",who,text));
  combatLog.add(labNow(),"session","hero",made.describe("hero"));
  combatLog.add(labNow(),"session","enemy",made.describe("enemy"));
  return made;
};
let stamina = newStamina();
movement.onTravel=(actor,kind,meters,speed)=>{
  const id=actor===hero.root?"hero":"enemy",now=labNow();
  if(kind==="step"&&now<duel.backingUntil[id])stamina.backAway(id,meters,speed,now);
  else stamina.travel(id,kind,meters*slopeEffort(movement.gradeOf(actor)),speed,now);
};
// Physics stage 1: a plan asked faster than the body can follow is given
// the time it needs.
movement.onStretch=(actor,kind,asked,given)=>{
  const id=actor===hero.root?"hero":"enemy",l=movement.limitsOf(actor);
  combatLog.add(labNow(),"move",id,`${kind} takes ${Math.round(given)} ms, not the ${Math.round(asked)} ms asked: its body `+
    `(accel ${l.accel.toFixed(1)} m/s^2, top ${l.topMps.toFixed(1)} m/s) cannot make it sooner`);
};
// Physics stage 1: a plan the body could not make (too far, too soon).
movement.onShortfall=(actor,kind,meters)=>{
  const id=actor===hero.root?"hero":"enemy",l=movement.limitsOf(actor);
  combatLog.add(labNow(),"move",id,`${kind} falls ${meters.toFixed(2)} m short of its plan when its time is up `+
    `(body limits: accel ${l.accel.toFixed(1)}, brake ${l.brake.toFixed(1)} m/s^2)`);
};

let lastMessage = (skinnedActors ? "Your opponent: " + opponentTitle() + ". " : "") +
  "Choose a move. Basic strikes, guard and evade are free.";
const INTRO_MS = reduceMotion ? 250 : 1500;
const browserAim = manual ? null : new BrowserAimInput(renderer.domElement, aimCursor, {
  active: () => moves.strikeAccepted(),
  aiming: () => duel.aimedMoveChosen,
  press: device => moves.strikePress(device),
  release: device => moves.strikeRelease(device),
  cancel: () => moves.strikeCancel(),
});
/**
 * C6.6 strike gesture (owner, 13 Dec): one input for every attack, every
 * device: hold to commit, aim while held, let go on the tell; the release
 * is the precision beat (no beat button, no bar). An aimed shot draws while
 * held and looses when let go (its beat: full draw, the aim settled); any
 * other move commits on the press and its swing is timed by the release
 * (each hit of a combo its own hold). Let go without acting: cancel.
 */
const strike = new StrikeGesture();

const hipsNow=new THREE.Vector3();
function bodyOnGround(id:"hero"|"enemy",now:number){
  const actor=id==="hero"?hero:enemy,body=skinned(actor),low=quality==="low";
  // A dodge, a roll or a jump kicks the ground away behind it.
  const off=body?.shownNow.motion==="dodge",going=movement.velocityOf(actor.root).setY(0);
  if(!off)duel.pushedOff[id]=false;
  else if(!duel.pushedOff[id]&&going.length()>1.4){
    duel.pushedOff[id]=true;
    effects.scuff(actor.root.position,going.multiplyScalar(-.45),Math.min(1,.45+going.length()*.12),now,low);
  }
  // (Standing, nothing but its feet can.)
  const at=body?.hipsAt(hipsNow);
  if(!body||!at||at.y-arena.groundHeight(at.x,at.z)>HIPS_LOW){duel.bodyImpacts[id].reset();return;}
  duel.bodyImpacts[id].sample(now,body.trunk(),(x,z)=>arena.groundHeight(x,z),(point,mps,way)=>{
    const k=Math.min(1,mps/6.5);
    effects.slam(point,.5+.85*k,.36+.34*k,now,low);
    if(way.length()>1)effects.scuff(point,way.clone().multiplyScalar(.5),k,now,low);
    sound.contact("thud",Math.min(1,.25+.75*k));
    if(mps>2.6)director.impact(.06+.16*k);
    combatLog.add(now,"move",id,`hits the ground at ${mps.toFixed(1)} m/s`);
  },(point,way)=>effects.scuff(point,way.clone().multiplyScalar(.4),Math.min(.8,way.length()*.16),now,low));
}
/** Hips under this (m) are on their way to the ground or on it. */
const HIPS_LOW=.68;
/** Open wounds bleed (Blood). */
function bleedFrame(now:number){
  if(skinnedActors)for(const actor of [hero,enemy]){
    const body=skinned(actor),lying=!!body&&(body.floored||body.limp!==null||fsm(actor).state==="down");
    body?.bleeding(now,(wound,at,out,grave,age)=>blood.bleed(wound,at,out,grave,age,lying,now,quality==="low"));
  }
  blood.update(now);
}
function sampleSteps(now:number){
  for(const id of ["hero","enemy"] as const){
    const actor=id==="hero"?hero:enemy;
    const sole=skinned(actor)?.soleSample();
    if(!sole){footfalls[id].reset();continue;}
    footfalls[id].sample(now,actor.root.position,sole,arenaGround,ARENA_PLINTH.radius,step=>{
      sound.play("step");
      if(!reduceMotion)footDust.emit(step,now,quality==="low"||display.fallback);
      // Down from a leap into its blow.
      const clip=skinned(actor)?.shownNow.clip;
      if((step.drop??0)>LEAP_DOWN_MPS&&fighters[id].state==="attacking"&&clip&&(CHARGE_CLIPS.has(clip)||clip.includes("jump")))
        effects.slam(step.point,Math.min(1.35,.55+.14*step.drop!),.4,now,quality==="low");
    });
    bodyOnGround(id,now);
  }
}

function notice(message: string, warning = false): void {
  page.feedback.textContent = message;
  page.feedback.className = warning ? "feedback visible warning" : "feedback visible";
  duel.noticeUntil = labNow() + 1250;
}

function setPhase(next: Presentation, shot: CameraShot, now = labNow()): void {
  if (duel.presentation !== next) defenseBuffer.clear();
  runtimeGuard.record(now,"phase",duel.presentation+" -> "+next+" (turn "+session.state.turn+")");
  duel.presentation = next;
  duel.phaseAt = now;
  director.setShot(shot);
  if (next === "choice" || next === "victory" || next === "defeat" || next === "enemy_pause") {
    duel.choreography.cancel();
  }
  moves.updateHud();
}

const P3_ENEMY_MOVES = labQuery.get("p3enemymoves")?.split(",").filter(Boolean) ?? null;
/** 6c close-out, Lab: `?lab-target=left_leg` makes the opponent aim at this
 * region (geometry still decides what it hits); with
 * `?p3enemymoves=rakshasa_heavy`, it shows the slow and the stagger on demand. */
const LAB_TARGET_REGION = labQuery.get("lab-target");

/** The current blow's sweep record (reset per blow). */
const opponentContact=new OpponentContact();
/** What the walls moved this fight (the combat log's report). */
const wallContacts={bodyPeakMm:0,limbs:0,props:0};

const dodges=new WeakMap<object,DodgeThreat>();

const composureOf=(id:"hero"|"enemy"):number=>(id==="hero"?HERO_NATURE.composure:enemyBrain.profile.composure??.5)*nerveLeft(moves.conditionOf(id));

const bindUI=bindPanel(action=>{if(!duel.controls?.paused)binding.choose(action);});
const binding=new LiveBind({
  actor:id=>skinned(id==="hero"?hero:enemy)!,
  side:id=>moves.weaponSide(id),
  mind:()=>enemyBrain.profile,
  spend:(id,points,now)=>stamina.effort(id,"bind",points,now),
  log:(now,line)=>combatLog.add(now,"contact","",line),
  enter(now){
    moves.interruptDirect();
    defenseBuffer.clear();
    for(const actor of [hero,enemy]){
      movement.clearDrive(actor.root);
      movement.halt(actor.root,now);
    }
    duel.controls?.wheel(false);
    notice("WEAPON BIND");
    moves.updateHud();
  },
  exit(now,end){
    bindUI.hide();
    if(!moves.bindAllowed())return;
    if(!session.state.pending&&!duel.background){
      for(const actor of [hero,enemy]){
        actor.play("idle");
        fsm(actor).end();
        fsm(actor).settle(now,false);
      }
      moves.resumeCombat(now);
    }
    const retreat=end.leaver??(end.winner&&end.reason!=="strike"?(end.winner==="hero"?"enemy":"hero"):undefined);
    if(retreat){
      const actor=retreat==="hero"?hero:enemy,other=actor===hero?enemy:hero;
      const away=actor.root.position.clone().sub(other.root.position).setY(0).normalize();
      const step=Math.min(end.leaver ? .46 : .24,moves.rayToCircle(actor.root.position,away,OUTSKIRTS.radius-DODGE_EDGE_METERS));
      if(step>.03)movement.stepTo(actor.root,actor.root.position.clone().addScaledVector(away,step),now,300);
      if(end.winner)skinned(actor)?.jolt(away,GUARD_FEEL.recoilDeg);
    }
    if(end.winner&&session.winBind(end.winner,now)){
      if(end.reason==="strike"||end.reason==="redirect"){
        moves.takeCounterWindow(end.winner,now);
      }else{
        notice(end.winner==="hero"?"BIND WON · COUNTER NOW":"GUARD FORCED ASIDE");
        moves.updateHud();
      }
    }else notice(end.reason==="released"?"DISENGAGED":"WEAPONS SEPARATE");
  }
});

const slowmoOff = new URLSearchParams(location.search).get("slowmo") === "off";

/** The opponent's weapon as its body shows it (LabOpponents). */
function heldWeaponName(equippedId: string): string {
  const label = session.catalog.equipment[equippedId]?.label ?? equippedId;
  return skinnedActors ? labHeldWeaponName(opponent, equippedId, label) : label;
}
function recovering(actor: AnimatedWarrior, now = labNow()): boolean {
  return skinnedActors && !legacyMotion && ((skinned(actor)?.recovering(now) ?? false) ||
    now < duel.bodyEffects[actor === hero ? "hero" : "enemy"].staggerUntil);
}

/** A fighter's mobility now: tiredness (stamina), then a slowing wound. */
function mobility(id: "hero" | "enemy") {
  const s = stamina.mobility(id), slow = duel.bodyEffects[id].slow;
  // Its stance: how far its dodges carry.
  const m = {...s, speed: s.speed * lameSpeed(duel.wounds[id].lameness()), dodgeDistance: s.dodgeDistance * moves.stanceOf(id).dodgeShare};
  return slow && labNow() < slow.until ? {...m, speed: m.speed * slow.factor} : m;
}
/** Applies a landed blow's secondary effects to `id` (a tired body recovers slower). */
function applyMoveEffects(id: "hero" | "enemy", moveId: string, effects: readonly MoveEffectSpec[], now: number): void {
  if (!skinnedActors || legacyMotion || !effects.length) return;
  const e = duel.bodyEffects[id], recovery = stamina.mobility(id).recoveryTime;
  for (const effect of effects) {
    const until = now + effect.ms * (effect.kind === "slow" ? 1 : recovery);
    if (effect.kind === "stagger") e.staggerUntil = Math.max(e.staggerUntil, until);
    if (effect.kind === "stagger" || effect.kind === "off_balance") {
      e.offBalanceUntil = Math.max(e.offBalanceUntil, until);
      if (id === "hero") duel.defenceLockUntil = Math.max(duel.defenceLockUntil, until);
      else duel.enemyDefenceLockUntil = Math.max(duel.enemyDefenceLockUntil, until);
    }
    if (effect.kind === "slow") e.slow = {until: Math.max(e.slow?.until ?? 0, until),
      factor: Math.min(e.slow && now < e.slow.until ? e.slow.factor : 1, effect.speedFactor ?? 1)};
    combatLog.add(now, "effect", id, `${moveId} leaves it ${effect.kind === "off_balance" ? "off balance" : effect.kind === "stagger" ? "staggered" : "slowed"}` +
      (effect.kind === "slow" ? ` to x${effect.speedFactor} for ${effect.ms} ms` : ` for ${Math.round(until - now)} ms`) +
      (effect.kind === "slow" ? "" : effect.kind === "stagger" ? " (no action, no defence)" : " (no defence)"));
  }
  moves.updateHud();
}
/** C6.6: each fighter's gameplay state (combat/FighterStates). */
const fighters = {
  hero: new Fighter("hero", now => recovering(hero, now), actionRulesMode),
  enemy: new Fighter("enemy", now => recovering(enemy, now), actionRulesMode),
};
for (const [name, f] of Object.entries(fighters) as [string, Fighter][]) {
  f.onPhase = (action, phase, at, first) => combatLog.add(at, "action", name, `${action.id} ${phase}` +
    (first ? ` (startup ${Math.round(action.startupMs)} ms, active ${Math.round(action.activeMs)} ms, ` +
      `recovery ${Math.round(action.recoveryMs)} ms${action.impactsMs.length ? ", impacts +" + action.impactsMs.map(Math.round).join("/+") + " ms" : ""}` +
      `${action.tags.length ? ", " + action.tags.join(" ") : ""})` : ""));
  f.onConflict = c => combatLog.add(c.at, "action", name, `${c.event} during ${c.action} ${c.phase}: ` +
    (actionRulesMode === "enforce" ? "refused" : "would be refused (observing)"));
  f.onTransition = t => {
    if (t.event === "settle" && t.to === t.from) return;
    combatLog.add(t.at, "fighter", name, t.to === null ? `${t.from} x ${t.event} REFUSED` :
      `${t.from} -> ${t.to} (${t.event})`);
  };
}
/** Step 1 of the state-machine rework: what must always hold, every frame
 * (combat/CombatInvariants), reported with the Lab's state. */
const invariants = new CombatInvariants();
function sampleInvariants(dt: number): void {
  invariants.tick(dt);
  const now = labNow();
  for (const actor of [hero, enemy]) {
    const body = skinned(actor);
    if (!body?.skinnedReady) continue;
    const id = actor === hero ? "hero" : "enemy", state = fsm(actor).state;
    // (Off the ground, or dead weight, it keeps the speed it had.)
    if (duel.falling[id] || id === "hero" && duel.airborne || body.limp || state === "down" && movement.activity(actor.root) === "carried") {
      // (Seen again, it is judged from there, not from where it left off.)
      invariants.forget(id);
      continue;
    }
    invariants.sample(id, {
      x: actor.root.position.x, z: actor.root.position.z,
      // Owner (16 Dec): a dodge in its stride is still a run (its limits).
      state: state === "defending" && moves.dodgingInStride(id, now) ? "moving" : state, animation: body.actionState,
    }, dt);
  }
}
const fsm = (actor: AnimatedWarrior): Fighter => actor === hero ? fighters.hero : fighters.enemy;
/** Sends a gameplay event; a refusal is recorded (the caller waits). */
function fighterEvent(actor: AnimatedWarrior, event: FighterEvent, now: number, action?: ActionSpec): boolean {
  if (!skinnedActors) return true;
  // Owner (16 Dec): a fighter that attacks out of a dodge made to roll
  // gives the roll up: its body turns back to its target, not on into the
  // roll's way (a counter shot was loosed 168 deg off, facing away).
  if (event === "attack") {
    const id = actor === hero ? "hero" : "enemy";
    if (duel.rollFacing?.id === id) {
      combatLog.add(now, "move", id, "gives up its roll to attack: turns back to its target");
      duel.rollFacing = null;
    }
    duel.rollWay[id] = null;
  }
  const ok = fsm(actor).request(event, now, action);
  // What it started plays through its active part: nothing hands the body
  // back to its idle or gait before (LabActionStates).
  if (ok && event === "defend" && action) skinned(actor)?.commit(now + action.startupMs + action.activeMs);
  if (!ok) runtimeGuard.record(now, "state-refused", (actor === hero ? "hero " : "enemy ") +
    fsm(actor).state + " x " + event);
  return ok;
}

 /** Phase 3b: each archer's bow hand at full draw in its own frame, as
 * measured at its last release (ArrowFlight; a share of its height before
 * its first). */
const drawOffsets=new Map<AnimatedWarrior,DrawOffset>();

/** A bow shot on the move reads the archer's composure (MOVING_SHOT). */
const archerySkill=composureOf;
/** Seeded stray for hurried shots (repeatable runs). */
/** The stray draws, seeded by the opponent (reseeded each encounter). */
const straySeed=():number=>(opponentSeed*2654435761)>>>0||1;
let strayState=straySeed();

/** How far the hero's shot strays from its marker (seen: the marker and the
 * bow move by it as it looses). */
const heroStray=new THREE.Vector3();

/** Tunable: melee hits land when the performing clip's swings land (false:
 * every attack keeps its authored timing, the clip waiting for it). */
const MELEE_TIMING_FROM_CLIP=labQuery.get("melee-timing")!=="authored";

/** Owner (16 Dec): when its blow lands after it starts (ms): the clip that
 * performs it swings at its own speed (performMelee), never later than
 * authored. Measured from the authored time alone, a quick slash (+751 ms
 * by its clip, +1450 authored) was judged to close 3 m in its windup and
 * swung from 2.1 m at an archer backing away.
 * The swing a move is expected to play stays the same until this fighter
 * next attacks: asking again never picks another one. */
const expectedClips=new Map<string,string>();

/** What each fighter's run is meant to end in (null: a plain blow). */
const chargePlans=new Map<AnimatedWarrior,{moveId:string;plan:ChargePlan|null;until:number}>();

/** A run that ended at speed, waiting to be picked up by its attack. */
const runUps=new Map<AnimatedWarrior,{speed:number;at:number}>();
/** The speed an attack started with (m/s), for its blow's momentum. */
const carriedSpeed=new Map<AnimatedWarrior,number>();

// A capture fixture can measure idle spacing, initial equipment and a held
// draw before autonomous initiation. Defence, movement and the combat clock
// remain live. Normal play and ordinary browser tests never enter this mode.
let stagingCapture = labReview() && labQuery.has("lab-stage-opponent");
if (stagingCapture) window.addEventListener("trilok:finish-staging", () => {
  stagingCapture = false;
}, {once:true});

function changeWeapon(id: string): void {
  if (id !== "bow" && id !== "sword") return;
  const hands = moves.carries("hero") ? moves.handsOf("hero") : undefined;
  if (hands) {
    const now = labNow(), to = id === "bow" ? "bow" : "melee", main = id === "bow" ? "bow" : "main";
    if (hands.places[main] === "ground") { notice(`YOUR ${id.toUpperCase()} IS ON THE GROUND · pick it up first`, true); return; }
    if (!hands.places[main]) return;
    // Asked for again while the other is still on its way to its place: let go of.
    const again = hands.busy && Object.entries(hands.places).some(([i, at]) => at === "hand" && (i === "bow") !== (to === "bow"));
    if (hands.busy ? !again : hands.held === to) { duel.weaponWish = null; return; }
    if (!moves.isPlayerDecision() || !moves.freeHands("hero", now) || now < duel.defenceLockUntil) { duel.weaponWish = {to: id, until: now + 700}; return; }
    duel.weaponWish = null;
    if (!moves.switchWeapon("hero", to, now, again)) return;
    if (moves.needsEscape("hero", to === "bow") && !manual) moves.escape(hero, enemy, now);
    lastMessage = "Drawing the " + session.catalog.equipment[id]!.label.toLowerCase() + ".";
    moves.updateHud();
    return;
  }
  if (!moves.isPlayerDecision()) return;
  try {
    session.equip("hero", id);
  } catch (error) {
    notice(error instanceof Error ? error.message : "Cannot equip weapon", true);
    moves.updateHud();
    return;
  }
  if(duel.heldDraw)moves.strikeCancel("weapon switch");
  hero.equip(id);
  moves.looseBow("hero", labNow());
  // Drawing a bow with a melee fighter close: step out of reach first.
  if (moves.needsEscape("hero", id === "bow")) moves.escape(hero, enemy, labNow());
  lastMessage = "Equipped " + session.catalog.equipment[id]!.label +
    ". Weapon ready.";
  sound.play("ui");
  moves.updateHud();
}

/** Phase C: Energy recovers continuously; shown to one decimal. */
const energyText = (value: number): string => Number.isInteger(value) ? String(value) : value.toFixed(1);
let energyShownKey = "";
/** Phase C: the HUD follows Energy as it recovers (redrawn only when the
 * shown tenths change, not every frame). */
function resetMeter(): void {
  perfHistory.boundary();
  performancePanel.forgetFrame();
  combatLog.reanchor();
  meter.reset();
  display.clearPressure();
  wakeBudget.reset();air.setDetail(true);
  page.fpsDisplay.textContent = "Measuring FPS";
}
const performancePanel = new PerformancePanel(renderer, resetMeter, (frame, ms) => perfHistory.gpu(frame,ms));
function visibilityChanged():void {
  if(document.hidden)sound.stop();
  reanchorLabClock();
  drawClock.reset();
  resetMeter();
  drawPose.clear();
}
document.addEventListener("visibilitychange", visibilityChanged);
const adaptiveToggle = document.createElement("input");
adaptiveToggle.type = "checkbox";
adaptiveToggle.checked = labFixedStepMs() === null;
const adaptiveLabel = document.createElement("label");
adaptiveLabel.append(adaptiveToggle, "Adaptive effects, resolution and shadows");
document.querySelector("#contact-tools div")?.append(adaptiveLabel);
function resetQuality(): void {
  display.reset();
  resetMeter();
  applyQuality();
}
adaptiveToggle.onchange = resetQuality;
const combatDebug = document.createElement("pre");
const combatToggle = document.createElement("input");
combatToggle.type = "checkbox";
const debugLabel = document.createElement("label");
debugLabel.append(combatToggle, "Continuous combat");
document.querySelector("#contact-tools div")?.append(debugLabel);
combatDebug.hidden = true;
combatDebug.style.cssText = "position:fixed;top:15%;left:1%;background:#111d;color:white;padding:8px;z-index:40;pointer-events:none;font:12px monospace";
document.body.append(combatDebug);
combatToggle.onchange = () => { combatDebug.hidden = !combatToggle.checked; };
function energyFrame(render: boolean): void {
  if (render && combatToggle.checked) {
    combatDebug.textContent = (duel.background ? "Simultaneous strikes" : "Continuous combat") + "\n" +
      "Goal " + commandDeck.goal + " / " + commandDeck.selectedMoveId + "   AI " +
      (duel.plannedEnemyDefense?.technique ?? enemyBrain.trace?.scores[0]?.detail ?? "observing") + "\n" +
      (["hero","enemy"] as const).map(id => {
        const a = session.state.actors[id]!, p = session.strike(id);
        const left = Math.max(0, Math.ceil((a.readyAtTick ?? 0) - labNow()));
        const reason = p ? "committed " + p.moveId : left ? "recovery " + left + "ms" :
          duel.plans[id] ? "moving" : moves.fighterAvailable(id) ? "ready" : "busy";
        const denied = session.catalog.equipment[a.equippedId]!.attackMoveIds.flatMap(move => {
        if (session.cost(id, move) > a.resource) return [move + ": Energy"];
        if ((a.moveReadyAtTick?.[move] ?? 0) > labNow()) return [move + ": cooldown"];
        if (session.catalog.attacks[move]!.engageRangeMeters < movement.separation(hero.root,enemy.root)) return [move + ": range"];
        return [];
      });
      return id + " " + fighters[id].state + " " + reason + "  Energy " + a.resource.toFixed(2) + "/" + a.maxResource +
          "  spent " + (session.spent[id] ?? 0) + "  regen " + (session.regained[id] ?? 0).toFixed(2) +
          "  incoming " + (session.strike(id === "hero" ? "enemy" : "hero")?.moveId ?? "-") + "\n" + denied.join(", ");
      }).join("\n");
  }
  if (!session.continuous) return;
  const key = Math.floor(session.state.actors.hero!.resource * 10) + "/" + Math.floor(session.state.actors.enemy!.resource * 10);
  if (key !== energyShownKey) { energyShownKey = key; moves.updateHud(); }
}
function chooseHeroStance(which: 0 | 1 = 0): void {
  // Phase C: a stance is a behaviour taken at any time; nothing ends.
  if (session.state.phase === "complete") return;
  const offer = moves.stanceOffer("hero"), chosen = offer[which];
  if (duel.stances.hero === chosen) return;
  duel.stances.hero = chosen;
  runtimeGuard.record(labNow(), "player-input", "stance " + chosen);
  combatLog.add(labNow(), "stance", "hero", `takes its stance: ${STANCES[chosen].label} (offered ${offer.map(o => STANCES[o].label).join(" / ")}): ${STANCES[chosen].does}`);
  lastMessage = STANCES[chosen].label + ".";
  moves.updateHud();
}

function reset(): void {
  binding.reset();bindUI.hide();
  opponentContact.reset();
  Object.assign(wallContacts,{bodyPeakMm:0,limbs:0,props:0});
  heroHitVolumes.untouchable=enemyHitVolumes.untouchable=false;
  if(duel.controls){
    duel.controls.clear();
    groundStruckAt=-Infinity;
    duel.controls.pitch=.16;duel.controls.mode="assist";
  }
  // The fight's own state, all of it new (fight/Fight). Over the fights go the
  // page's controls, what is shown until setPhase below, and the reviews' counts.
  const {controls,presentation,phaseAt,sweepStats,intentStats,reflexStats,metricsCost}=duel;
  Object.assign(duel,freshFight(),{controls,presentation,phaseAt,sweepStats,intentStats,reflexStats,metricsCost});
  stagingCapture = false;
  energyShownKey = "";
  commandDeck.reset();
  strike.cancel();
  page.runtimeFaultPanel.hidden=true;
  runtimeGuard.reset();
  combatLog.reset();
  perfHistory.reset();
  pacing.reset();
  warmup.reset();
  poseProbe.reset();
  drawPose.clear();
  resetMeter();
  defenseBuffer.clear();
  // A new encounter: its own invariant count (and placing the fighters is
  // not a speed), and its own review lists.
  invariants.reset();
  runUps.clear();
  chargePlans.clear();
  carriedSpeed.clear();
  expectedClips.clear();
  director.resetAccents();
  air.clear();contactPose.clear();
  effects.clear();blood.clear();
  sound.stop();
  projectiles.clear();
  surfaceMarks.clear();
  impactDirector.clear();
  visualFeedback.reset();
  footfalls.hero.reset();footfalls.enemy.reset();footDust.reset();woundAt=null;
  // C6.6: a new encounter starts from the starting places, not where the
  // last one ended.
  placeAtStart();
  if(duel.controls)duel.controls.yaw=moves.targetYaw();
  spacing.reset();
  fighters.hero.reset(labNow());
  fighters.enemy.reset(labNow());
  if (skinnedActors) {
    // A new opponent every encounter (C6.6 phase A).
    opponentSeed = opponentSeeds();
    opponent = rollOpponent(opponentSeed);
    skinned(enemy)?.restyle(opponent, opponentSeed);
    skinned(hero)?.resetFight();
  }
  session.reset();
  bossPhases = opponentPhases();
  aimCursor.recenter();
  hoveredRegion = null;
  encounterIndex++;
  // Every encounter starts clean (owner, 15 Dec); only reusable assets
  // (loaded clips, fitted props, the scene) carry over.
  // tests/fight-reset.test.ts keeps this complete.
  markWasBlocked = false;
  feelAt = -Infinity;feelLast = undefined;
  strayState = straySeed();
  enemyBrain = newEnemyBrain();
  stamina = newStamina();
  hero.equip("bow");
  enemy.equip(enemyStartWeapon());
  hero.play("idle");
  enemy.play("idle");
  page.feedback.classList.remove("visible");
  lastMessage = (skinnedActors ? "Your opponent: " + opponentTitle() + ". " : "") +
    "Choose a move. Energy and actions determine whether you may continue.";
  if (skinnedActors) {
    // The new opponent's body is being built: cover the arena until it is.
    charactersWaitSince = labNow();
    page.loadingText.textContent = "A NEW OPPONENT APPROACHES";
    page.loading.classList.remove("hidden");
    setPhase("intro", "intro");
    return;
  }
  page.loading.classList.add("hidden");
  setPhase("choice", "decision");
}

/** Phase 4: a blow's tail: it resolved (nothing pending, no counter), only
 * the presentation's recovery is left (the camera settling). The fighters
 * move between actions here as in a decision. */
function blowTail(): boolean {
  // (Not once the fight is decided: the fallen fighter must not walk.)
  return duel.presentation === "reaction" && !session.state.pending && !session.state.pendingCounter &&
    session.state.phase !== "complete" && (session.state.actors.hero?.hp ?? 0) > 0 &&
    (session.state.actors.enemy?.hp ?? 0) > 0;
}
/** Three compiles hidden meshes too. Submit once after both actors arrive,
 * including hidden effect materials, without changing gameplay visibility. */
function compileArena():Promise<unknown> {
  scene.updateMatrixWorld(true);
  return renderer.compileAsync(scene,camera);
}

const desired=new THREE.Vector3();
/** The modules of the fight (fight/): each gets what it plays on, and the moves it needs of the others. */
const fight:Fight={
  duel,page,reduceMotion,scene,camera,renderer,arenaGround,arenaBare,labQuery,skinnedActors,hero,enemy,
 director,viewScene,movement,legacyMotion,manual,hybrid,sound,air,effects,blood,projectiles,surfaceMarks,
 visualFeedback,impactDirector,heroSocket,targetPoint,session,runtimeGuard,combatLog,defenseBuffer,
 commandDeck,heroHitVolumes,enemyHitVolumes,defenceShownAt,aimCursor,clashPoint,projectileTarget,LAB_SKILL,
 HERO_NATURE,strike,P3_ENEMY_MOVES,LAB_TARGET_REGION,opponentContact,dodges,bindUI,binding,slowmoOff,
 fighters,invariants,drawOffsets,archerySkill,heroStray,MELEE_TIMING_FROM_CLIP,expectedClips,chargePlans,
 runUps,carriedSpeed,desired,
};
Object.assign(moves,{
  support,skinned,enemyStartWeapon,meleeStop,chestHeight,holdContact,hitsStone,markWound,bossFight,
  logPending,defenceFeedback,recordContact,opponentTitle,notice,setPhase,composureOf,heldWeaponName,
  recovering,mobility,applyMoveEffects,fsm,fighterEvent,changeWeapon,energyText,restoreStrike,parkStrike,
  ...createFalls(fight,moves),
  ...createPressing(fight,moves),
  ...createEvasions(fight,moves),
  ...createBows(fight,moves),
  ...createStrikes(fight,moves),
  ...createSpacing(fight,moves),
  ...createShots(fight,moves),
  ...createPlayerTurn(fight,moves),
  ...createHud(fight,moves),
  ...createMeleeReach(fight,moves),
  ...createEnemyTurn(fight,moves),
  ...createArms(fight,moves),
  ...createPairedPlay(fight,moves),
  ...createBlows(fight,moves),
  ...createProjectiles(fight,moves),
  ...createEnemyDefence(fight,moves),
  ...createCounters(fight,moves),
  ...createExchanges(fight,moves),
  ...createDirectPlay(fight,moves),
} satisfies Moves);

function keyDown(event: KeyboardEvent): void {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if(binding.active&&bindKeys[event.code]&&!duel.controls?.paused){
    event.preventDefault();event.stopImmediatePropagation();
    binding.choose(bindKeys[event.code]!);return;
  }
  if (event.code === "KeyL" && event.shiftKey) { event.preventDefault(); downloadCombatLog(); return; }
  if(manual)return;
  if(binding.active&&event.code!=="KeyR")return;
  if (event.code === "KeyP") moves.attemptDefense("parry");
  if (event.code === "KeyD") moves.attemptDefense("dodge");
  if (event.code === "KeyE") chooseHeroStance(0);
  if (event.code === "KeyF") chooseHeroStance(1);
  if (event.code === "Digit1") changeWeapon("bow");
  if (event.code === "Digit2") changeWeapon("sword");
  if (event.code === "KeyR") reset();
  if (event.code === "KeyQ") commandDeck.cycle(1);
}
// C6.6 strike gesture: the strike button is held and let go like the view
// (a keyboard's Enter on it is a press and let-go at once).
page.attackButton.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  // The release counts wherever the finger or pointer ends up.
  page.attackButton.setPointerCapture(event.pointerId);
  moves.strikePress(event.pointerType === "mouse" ? "mouse" : "touch");
});
page.attackButton.addEventListener("pointerup", event => moves.strikeRelease(event.pointerType === "mouse" ? "mouse" : "touch"));
page.attackButton.addEventListener("pointercancel", () => moves.strikeCancel());
page.attackButton.addEventListener("click", event => { if (event.detail === 0) { moves.strikePress("keyboard"); moves.strikeRelease("keyboard"); } });
page.parryButton.addEventListener("click", () => moves.attemptDefense("parry"));
page.dodgeButton.addEventListener("click", () => moves.attemptDefense("dodge"));
page.stanceButton.addEventListener("click", () => chooseHeroStance(0));
page.altStanceButton.addEventListener("click", () => chooseHeroStance(1));
page.restartButton.addEventListener("click", reset);
/** Downloads the combat event log as text (owner: to share for diagnosis). */
function combatReport():string { return combatLog.text() + pacing.text() + perfHistory.text() + poseProbe.report()+ "\n# Opponent contact "+JSON.stringify(opponentContact.stats)+"\n# Wall contact "+JSON.stringify(wallContacts)+"\n# Binds "+JSON.stringify(binding.report())+"\n"; }
function downloadCombatLog(): void {
  combatLog.describe([
    `saved ${new Date().toISOString()}`,
    `build ${buildIdentity.buildId} commit ${buildIdentity.commitSha}`,
    `page ${location.pathname}${location.search}`,
    `opponent seed ${opponentSeed} ${opponentTitle()}; hero ${session.state.actors.hero?.loadoutIds?.join(", ") ?? ""}`,
    `viewport ${innerWidth}x${innerHeight} @${devicePixelRatio}; quality ${quality}; ${navigator.userAgent}`,
  ]);
  const blob = new Blob([combatReport()+(decisionJournal?`# decision journal ${journalText(decisionJournal)}\n`:"")], {type: "text/plain"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `trilok-combat-log-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
page.query<HTMLButtonElement>("#combat-log").addEventListener("click", downloadCombatLog);
// The same text for automated reviews (e2e evidence).
(globalThis as {trilokCombatLog?: () => string}).trilokCombatLog = combatReport;
(globalThis as {trilokDecisionJournal?: () => string}).trilokDecisionJournal = () =>
  decisionJournal ? journalText(decisionJournal) : "";
// C6.6 Phase 5 (review only): each clip's strike lines, posed on each body.
let reviewCamera:{who:"hero"|"enemy";ahead:number;side:number;up?:number;lookY?:number}|null=null;
if (labReview()) (globalThis as {trilokReviewCamera?: (v: typeof reviewCamera) => void}).trilokReviewCamera = v => { reviewCamera = v; };
if (labReview()) (globalThis as {trilokStrikeTips?: (o: number[]) => unknown}).trilokStrikeTips = (o: number[]) =>
  Object.fromEntries(Object.keys(LAB_CLIPS).filter(id => LAB_CLIPS[id]!.strikes.length).map(id => [id,
    [hero, enemy].map(a => skinned(a)?.strikeTipsOf(id, o) ?? null)]));
if (labReview()) (globalThis as {trilokStrikeLines?: () => unknown}).trilokStrikeLines = () =>
  Object.fromEntries(Object.keys(LAB_CLIPS).filter(id => LAB_CLIPS[id]!.strikes.length).map(id => [id,
    [hero, enemy].map(a => skinned(a)?.strikeLinesOf(id)?.map(l => l.kind+"("+l.tip.join(",")+" m "+l.motion.join(",")+")").join(" ") ?? null)]));
if (labReview()) (globalThis as {trilokSpineTwist?: (chain?: boolean, stance?: boolean) => unknown}).trilokSpineTwist = (chain?: boolean, stance?: boolean) => {
  if (chain !== undefined) POSE_LAYER_CONFIG.hipTurnChain = chain;
  if (stance !== undefined) POSE_LAYER_CONFIG.aimStanceLegs = stance;
  return [hero, enemy].map(a => skinned(a)?.spineTwist() ?? null);
};
if (labReview()) (globalThis as {trilokHitDirection?: (on: boolean) => void}).trilokHitDirection = on => { HIT_DIRECTION_CONFIG.enabled = on; };
if (labReview()) (globalThis as {trilokReactionLean?: (ids: string[]) => unknown}).trilokReactionLean = (ids: string[]) =>
  Object.fromEntries(ids.map(id => [id, [hero, enemy].map(a => skinned(a)?.reactionLeanOf(id) ?? null)]));
if (labReview()) (globalThis as {trilokStrafe?: (who: "hero" | "enemy", side: number, meters: number, ms: number) => void}).trilokStrafe =
  (who, side, meters, ms) => {
    const a = who === "hero" ? hero : enemy, b = who === "hero" ? enemy : hero;
    const fwd = b.root.position.clone().sub(a.root.position).setY(0).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    movement.stepTo(a.root, a.root.position.clone().addScaledVector(right, side * meters), labNow(), ms);
  };
// Review (6d stage D checks): a fighter's health set directly, so a duel
// reaches a death in a few blows.
if (labReview()) (globalThis as {trilokSetHp?: (who: "hero" | "enemy", hp: number) => void}).trilokSetHp = (who, hp) => {
  const actor = session.state.actors[who];
  if (actor) session.state = {...session.state, actors: {...session.state.actors, [who]: {...actor, hp: Math.max(1, Math.min(actor.maxHp, hp))}}};
};
// Lab: why the next intent may or may not be chosen during recovery.
page.audioButton.addEventListener("click", () => {
  const enabled = sound.toggle();
  page.audioButton.textContent = enabled ? "♪" : "♫";
  page.audioButton.setAttribute("aria-pressed", String(enabled));
});
page.qualityButton.addEventListener("click", () => {
  quality = quality === "high" ? "low" : "high";
  page.qualityButton.textContent = "⚙ " + (quality === "high" ? "HIGH" : "MOBILE");
  arena.dispose();
  arena = createArena(119, quality, LAB_GROUND_OPTIONS);
  scene.add(arena.root);
  resetQuality();
  resize();
});
window.addEventListener("keydown", keyDown);
function resize(): void {
  const width = Math.max(1, page.viewport.clientWidth);
  const height = Math.max(1, page.viewport.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  // (Sized after this frame was drawn: the new canvas is empty.)
  if (duel.presentation !== "intro") renderer.render(scene, camera);
}
const observer = new ResizeObserver(resize);
observer.observe(page.viewport);
resize();
moves.updateHud();

/** The longest step bodies, effects and the camera integrate in one frame
 * (s): past it a frame is a hitch (a tab switch, a stall) and is clamped. */
const FRAME_DELTA_CAP_SECONDS = .25;
// Preserve the independent cue cursor and physical samples of each live strike.
// Only the focused strike drives the HUD. Both advance on the same clock.
function strikeContext(id: string) {
  return {id, choreography:duel.choreography, presentation:duel.presentation, phaseAt:duel.phaseAt, shotSnapshot:duel.shotSnapshot, pendingSpatialImpact:duel.pendingSpatialImpact, followthroughAim:duel.followthroughAim, incomingProjectileId:duel.incomingProjectileId, interceptorProjectileId:duel.interceptorProjectileId, pendingInterceptRelease:duel.pendingInterceptRelease, impactWorldPoint:duel.impactWorldPoint, currentStrikeKey:duel.currentStrikeKey, sweep:duel.sweep, sweepContactGap:duel.sweepContactGap, trackNote:duel.trackNote, lastStrikePlan:duel.lastStrikePlan, strikeAim:duel.strikeAim, arrowTargetAtShot:duel.arrowTargetAtShot, shotReleaseMs:duel.shotReleaseMs, contactKey:duel.contactKey};
}

function restoreStrike(context: StrikeContext): void {
  ({choreography:duel.choreography, presentation:duel.presentation, phaseAt:duel.phaseAt, shotSnapshot:duel.shotSnapshot, pendingSpatialImpact:duel.pendingSpatialImpact, followthroughAim:duel.followthroughAim, incomingProjectileId:duel.incomingProjectileId, interceptorProjectileId:duel.interceptorProjectileId, pendingInterceptRelease:duel.pendingInterceptRelease, impactWorldPoint:duel.impactWorldPoint, currentStrikeKey:duel.currentStrikeKey, sweep:duel.sweep, sweepContactGap:duel.sweepContactGap, trackNote:duel.trackNote, lastStrikePlan:duel.lastStrikePlan, strikeAim:duel.strikeAim, arrowTargetAtShot:duel.arrowTargetAtShot, shotReleaseMs:duel.shotReleaseMs, contactKey:duel.contactKey} = context);
  session.focus(context.id);
}
function parkStrike(): void {
  const p = session.state.pending;
  if (!p) return;
  duel.background = strikeContext(p.attackerId);
  duel.choreography = new SequencePlayer<CombatCue>();
  duel.sweep = freshSweep();
  duel.trackNote = freshTrackNote();
  duel.currentStrikeKey = duel.contactKey = "";
  duel.sweepContactGap = duel.strikeAim = duel.pendingSpatialImpact = duel.lastStrikePlan = null;
}
function swapStrikes(): void {
  const other = duel.background;
  const p = session.state.pending;
  if (!other || !p) return;
  duel.background = strikeContext(p.attackerId);
  restoreStrike(other);
}
function bothStrikes(sample: (now: number) => void, now: number): void {
  sample(now);
  if (!duel.background) return;
  swapStrikes();
  sample(now);
  swapStrikes();
}
function reconcileStrikes(): void {
  if (!duel.background) return;
  if (session.state.pending?.attackerId === duel.background.id) {
    restoreStrike(duel.background);
    duel.background = null;
    moves.updateHud();
  } else if (!session.strike(duel.background.id)) {
    duel.background.choreography.cancel();
    duel.background = null;
    moves.updateHud();
  }
}
function advanceBackground(now: number): void {
  if (!duel.background) return;
  const other = session.strike(duel.background.id);
  const p = session.state.pending;
  if (!p || !other) { reconcileStrikes(); return; }
  // Stable ordering, including when initiation order is reversed.
  if (other.impactTick < p.impactTick || (p.impactTick === other.impactTick && other.attackerId < p.attackerId))
    swapStrikes();
  const first = session.state.pending!;
  const sample = duel.choreography.advance(now);
  if (sample) for (const cue of sample.cues) {
    if (session.state.pending?.attackerId !== first.attackerId) break;
    moves.onCue(cue.type, now - sample.elapsedMs + cue.atMs, now);
  }
  if (session.state.pending?.attackerId === first.attackerId) {
    if (first.attackerId === "hero") moves.landPlayerHit(now);
    else moves.finishEnemyImpact(now);
  }
  if (session.state.threats?.length) swapStrikes();
  else reconcileStrikes();
}

let previous = labNow();
function simulate(now: number, render: boolean): void {
  const elapsedSeconds = Math.min(1, Math.max(0, (now - previous) / 1000));
  // Rendering/clip integration is capped to prevent large visual jumps;
  // travel speed is derived from the ACTUAL elapsed interval instead.
  // (Capped at a real hitch only: at 0.05 s a slow device's bodies played
  // slower than the world on every frame over 50 ms and then caught up in
  // bursts, uneven motion; a 3 fps CI frame never showed the bow's release.)
  const delta = Math.min(FRAME_DELTA_CAP_SECONDS, elapsedSeconds);
  previous = now;
  markCost("combat");
  // Phase C: Energy recovers over time, slower when tired, not at all while
  // reeling (the same rule for both fighters).
  session.advance(now, id => {
    const actor = id === "hero" ? hero : enemy;
    return {staminaShare: stamina.share(id as "hero" | "enemy"),
      balanced: !recovering(actor, now) && (!skinnedActors || !reeling(fsm(actor).state))};
  });
  const expiredArrows = projectiles.expireTurn(session.state.turn);
  if (expiredArrows > 0) moves.updateHud();
  if (duel.presentation === "intro" && now - duel.phaseAt >= INTRO_MS && warmup.ready && charactersReady(now)) {
    page.loading.classList.add("hidden");
    resetMeter();
    // C6.6 loading: how long the fighters took to be ready (ms).
    battleOpenedAfterMs = now - charactersWaitSince;
    moves.drawWeapons(now);
    moves.resumeCombat(now);
  }
  // C6.6: the opponent acts only once out of a hit's stagger.
  // The fighter's state too: its hit clip can outlast the hold, and a
  // decision taken then had its closing run refused and the attack then
  // glided 5 m at 12 m/s (owner's log, 11 Dec).
  if (duel.presentation === "enemy_pause" && now >= duel.enemyPauseUntil && !duel.plans.enemy &&
      !recovering(enemy, now) && (!skinnedActors || !reeling(fsm(enemy).state) ||
        now - fsm(enemy).states.since > STAGGER_LIMIT_MS * (fsm(enemy).state === "floored" ? 4 : 1))) {
    if (skinnedActors && reeling(fsm(enemy).state))
      combatLog.add(now, "error", "enemy", `still ${fsm(enemy).state} after ${STAGGER_LIMIT_MS} ms: its turn goes on`);
    moves.resumeCombat(now);
  }
  // Not while the opponent's escape or closing run is under way: the
  // decision is already made (re-deciding every frame restarted the run and
  // the action never came: a stall after the phase II transition).
  if (duel.presentation === "boss_transition" && !duel.plans.enemy && !recovering(enemy, now) && now - duel.phaseAt >=
      (reduceMotion?600:1750)) {
    moves.resumeCombat(now);
  }
  markCost("movement");
  moves.flooredFrame(now);
  moves.staggerFrame(now);
  if(duel.presentation==="intro")moves.sheathed();
  else{moves.weaponsFrame(now);moves.strikeOnceArmed();}
  if(duel.controls)moves.directFrame(duel.controls,now,elapsedSeconds);
  movement.update(now);
  if(duel.heldDraw?.releasedAt!=null)moves.tryLooseDraw(now);
  // The player's controls follow the hero's stagger (enabled once over).
  const heroRecovering = recovering(hero, now);
  if (heroRecovering !== duel.heroWasRecovering) { duel.heroWasRecovering = heroRecovering; moves.updateHud(); }
  // Phase 3b: the deck opens for a queued intent once the last blow has
  // resolved (its recovery can start before that).
  const queueOpen = String(moves.recoveryChoiceOpen(now)) + "/" + String(!!moves.queueableIntent(now));
  if (queueOpen !== duel.heroQueueWasOpen) { duel.heroQueueWasOpen = queueOpen; moves.updateHud(); }
  // 6c: the counter button follows a rolled hero's opening (rising, open,
  // closed); a tap kept while rising is taken as it opens.
  const counterNow = moves.heroCounterOpen(now) ? "open" : moves.heroCounterRising(now) ? "rising" : "";
  if (counterNow !== duel.heroCounterWas) { duel.heroCounterWas = counterNow; moves.updateHud(); }
  if (duel.rollCounterQueued && counterNow !== "rising") {
    duel.rollCounterQueued = false;
    if (counterNow === "open") moves.startPlayerAttack(now);
  }
  for (const id of ["hero", "enemy"] as const) {
    const action = duel.plans[id];
    if (!action || now < action.at) continue;
    // (A move scheduled before a hit waits out the stagger: in the turn
    // flow either fighter's; Phase C: its own fighter's only, so a blow
    // can be taken at a reeling opponent.)
    if (session.continuous ? recovering(id === "hero" ? hero : enemy, now) : recovering(hero, now) || recovering(enemy, now)) action.at = now + 50;
    else { duel.plans[id] = null; action.run(now); }
  }
  markCost("AI");
  moves.advantageFrame(now);
  moves.enemyThinkFrame(now);
  markCost("tactics");
  energyFrame(render);
  // C6.6: each strike's tell, a glint on the opponent's weapon as its
  // reaction window opens (every strike of a combination has its own).
  // C6.6 Phase 2: the defender anticipates the blow (one rule for both
  // fighters): from the moment its defence window opens until the attack
  // is over, its weight shifts back off the threat and its guard lifts.
  if (skinnedActors) {
    const pending = session.state.pending;
    let bracing: "hero" | "enemy" | null = null;
    if (pending && (duel.presentation === "windup" || duel.presentation === "attack" || duel.presentation === "projectile")) {
      const options = session.legalReactions();
      const opens = options.length ? Math.min(...options.map(o => defenseOpeningTick(pending, o))) :
        (pending.impactTick ?? now) - BRACE_FALLBACK_LEAD_MS;
      const melee = session.catalog.attacks[pending.moveId]?.delivery === "melee_contact";
      const from = GUARD_WHOLE_MELEE_THREAT && melee ? Math.min(opens, pending.startedTick) : opens;
      if (now >= from && !session.strike(pending.defenderId)) bracing = pending.defenderId === "hero" ? "hero" : "enemy";
    }
    // Its stance: braced, its guard stays up through the opponent's turn.
    const guardUp = (id: "hero" | "enemy") => moves.guardIntent(id) && !moves.holdsExchange(id) && (fighters[id].state === "ready" || (manual&&id==="hero"&&fighters[id].state==="moving"));
    const preparingMelee=manual&&duel.preparing!==null&&!moves.bowEquipped("hero")&&!session.strike("hero")&&
      ["ready","moving"].includes(fighters.hero.state);
    // A shield bearer keeps its shield up against a bow it has seen drawn.
    const facesBow=!!skinned(enemy)?.carriedShield()&&(duel.heroAimSince!==null&&now>=duel.heroAimSince+enemyBrain.profile.perceptionDelayTicks||
      moves.pendingRanged()&&session.state.pending!.defenderId==="enemy");
    skinned(hero)?.brace((!manual&&bracing==="hero")||guardUp("hero")||preparingMelee,enemy.root.position);
    skinned(enemy)?.brace(bracing === "enemy" || facesBow || guardUp("enemy"), hero.root.position, facesBow);
  }
  if (skinnedActors && duel.presentation === "windup") {
    const pending = session.state.pending;
    const option = pending?.defenderId === "hero" ? session.legalReactions()[0] : undefined;
    if (pending && option) {
      const key = pending.startedTick + ":" + pending.hits[pending.hitIndex]!.id;
      duel.currentStrikeKey = key;
      if (key !== duel.lastTellKey && now >= defenseOpeningTick(pending, option)) {
        duel.lastTellKey = key;
        const attacker = pending.attackerId === "hero" ? hero : enemy;
        const segment = skinned(attacker)?.weaponSegment();
        if(segment)effects.glint(pending.attackerId==="hero"?"hero":"enemy",segment.tip,now);
        sound.play("draw");
      }
    }
  }
  if (skinnedActors && labReview()) bothStrikes(moves.sampleStrikeReads, now);
  if (skinnedActors) moves.bowFrame(now);
  if(!binding.active)moves.counterFrame(now);
  moves.enemyBeatFrame(now);
  moves.pairedFrame(now);
  moves.reflexFrame(now);
  // R2: between actions the fighters keep their spacing and circle.
  // Settle each fighter back to ready once its own action is over.
  if (skinnedActors) { fighters.hero.tick(now); fighters.enemy.tick(now); }
  if (skinnedActors) {
    // Phase 4: the blow's tail (resolved, only the camera's recovery left)
    // is between actions too: a fighter whose clip is done is ready and
    // moves (it stood ~0.7 s after every exchange).
    const between = duel.presentation === "choice" || duel.presentation === "enemy_pause" ||
      duel.presentation === "boss_transition" || blowTail();
    for (const actor of [hero, enemy]) {
      // One clock: a state lasts as long as what shows it. A defence or a
      // hit reaction is over when its animation (and any movement) is, in
      // any phase (a stagger no longer outlasts its hit clip through the
      // opponent's whole sequence; a dodge no longer ends at its burst while
      // the clip still plays). Attacks and runs end between actions.
      const state = fsm(actor).state;
      const own = state === "defending" || reeling(state);
      const animating = (skinned(actor)?.actionState ?? "idle") !== "idle";
      // (An attack's clip may hold, e.g. a bow after its release: attacks
      // settle between actions as before, or a follow-up could not move.)
      // Phase 4: a melee swing's follow-through is still the attack (the
      // attacker is committed, an opening): it settles when the clip ends
      // on its own, about a second on; a bow's hold still settles between.
      // Phase 6b: a bow's release follow-through too (its clip ends on its
      // own; it held "ready" while it still showed the shot: ~1.5 breaches
      // of the state/animation invariant per arrow).
      const followingThrough = state === "attacking" && skinned(actor)?.actionState === "attack";
      fsm(actor).settle(now, ((session.continuous ? !!session.strike(actor === hero ? "hero" : "enemy") : !between) && !own) || (own && animating) || followingThrough ||
        (manual&&actor===hero&&state==="moving"&&(desired.lengthSq()>.001||movement.speedOf(hero.root,now)>.2)) ||
        (state==="moving"&&(movement.driveOf(actor.root,now)?.lengthSq()??0)>.01) ||
        !!movement.activity(actor.root) || (!!duel.plans[actor === hero ? "hero" : "enemy"] && state === "moving"));
    }
  }
  if(manual&&duel.afterDodgeSpacing?.id==="hero")duel.afterDodgeSpacing=null;
  if (duel.afterDodgeSpacing && skinnedActors) {
    const actor = duel.afterDodgeSpacing.id === "hero" ? hero : enemy;
    const threat = actor === hero ? enemy : hero;
    const state = fighters[duel.afterDodgeSpacing.id].state;
    const opening = session.state.counterWindow;
    if (now - duel.afterDodgeSpacing.notBefore > 2500 || reeling(state) || state === "down" ||
        state === "attacking" || session.state.pendingCounter?.attackerId === duel.afterDodgeSpacing.id) duel.afterDodgeSpacing = null;
    // Phase 5: its own opening holds the step away (it would carry it out
    // of the counter's reach) until the opening is taken or closes.
    else if (duel.afterDodgeSpacing.cause !== "roll" && opening?.actorId === duel.afterDodgeSpacing.id &&
      now <= opening.closesTick) { /* waits */ }
    // As soon as the dodge's own burst is over (its clip blends into the
    // gait rather than playing out first).
    else if (!movement.activity(actor.root) || (duel.afterDodgeSpacing.cause === "roll" &&
      (movement.travelShare(actor.root, now) ?? 1) >= ESCAPE_ROLL.chainAtTravel)) {
      const {id, meters, speed, grazed, cause} = duel.afterDodgeSpacing;
      duel.afterDodgeSpacing = null;
      // (A roll never ends the frame early: the rest of it, the movement
      // and the checks included, still runs. An early return here skipped
      // them on the roll's first frame, and the next frame moved two
      // frames' ground at once: the 7 m/s "breach" at its start.)
      const rolled = cause === "roll" && moves.escapeRollMove(id, now);
      if (!rolled) {
      // Where it lands leaves room for the next dodge (escapePlan).
      const plan = escapePlan(actor.root.position, threat.root.position, meters);
      const stepMeters = plan.to.distanceTo(actor.root.position);
      const ms = Math.max(250, stepMeters / (speed * mobility(id).speed) * 1000);
      // The gait shows the move (not the dodge clip skated across).
      actor.play("idle");
      if (state === "ready") fighterEvent(actor, "move", now);
      moves.backAwayTo(actor, plan.to, now, ms);
      combatLog.add(now, "move", actor === hero ? "hero" : "enemy",
        `keeps its distance after the ${cause}${grazed ? " (grazed)" : ""}: ${plan.way} ${stepMeters.toFixed(2)} m of ${meters.toFixed(2)} in ${Math.round(ms)} ms, `+
        `${plan.to.distanceTo(threat.root.position).toFixed(2)} m from the opponent`);
      }
    }
  }
  // Phase 6: a landed hit's target, once its push is over (600 ms): how
  // far it moved and how far off the blow's direction.
  while (duel.reactionChecks.length && now - duel.reactionChecks[0]!.at > 600) {
    const c = duel.reactionChecks.shift()!;
    const body = c.who === "hero" ? hero : enemy;
    const moved = {x: body.root.position.x - c.from.x, z: body.root.position.z - c.from.z};
    const meters = Math.hypot(moved.x, moved.z);
    combatLog.add(now, "reaction", c.who, `check: moved ${meters.toFixed(2)} m` +
      (meters > .05 ? `, ${angleDeg(moved, c.dir).toFixed(0)} deg off the blow` : " (held its ground)"));
  }
  if (duel.afterMissClose && skinnedActors) {
    const id = duel.afterMissClose.id;
    const actor = id === "hero" ? hero : enemy;
    const state = fighters[id].state;
    if (now - duel.afterMissClose.notBefore > 2500 || session.state.phase === "complete" ||
        reeling(state) || state === "down" || state === "attacking") duel.afterMissClose = null;
    else if (!movement.activity(actor.root) && (state === "ready" || state === "moving")) {
      duel.afterMissClose = null;
      const ms = moves.pressIn(id, "closes in after the arrow missed", now, MISS_PUNISH_CONFIG.closeMeters);
      if (ms > 0) duel.missPin = {archer: id === "hero" ? "enemy" : "hero", until: now + ms + MISS_PUNISH_CONFIG.pinSlackMs};
    }
  }
  markCost("movement");
  if(!binding.active&&!duel.paired){moves.strideStepFrame(now);moves.pressFrame(now);}
  moves.staminaFrame(now,render);
  moves.continuousStanceFrame(now);
  if(!binding.active&&!duel.paired)moves.spacingFrame(now);
  moves.decisionFrame();
  if(binding.active||duel.paired){
    movement.clearDrive(hero.root);movement.clearDrive(enemy.root);
  }else if (skinnedActors && !duel.plans.hero && !duel.plans.enemy && !movement.activity(hero.root) && !movement.activity(enemy.root) &&
      fighters.hero.state === "ready" && fighters.enemy.state === "ready" &&
      ((duel.presentation === "choice" || duel.presentation === "enemy_pause") && session.state.phase === "decision" ||
        blowTail())) {
    const band = spacingBand(moves.spacingClass("hero"), moves.spacingClass("enemy"));
    // Phase 4: a melee fighter stalks an archer in the opening after each
    // shot lands (the archer nocks again): after the target's action, not
    // a constant chase (that ran the aiming archer round the arena and left
    // no still moment). Not while it is being aimed at: the arrow flies to
    // where the target stood at the shot's start.
    const opening = now - duel.lastArrowLandedAt < STALK_OPENING_MS;
    const next = spacing.step(delta, hero.root.position, enemy.root.position, band, 1,
      // The archer stands while drawing (a standing clip); the opponent
      // keeps moving around it.
      !page.aimMarker.hidden, {a: moves.spacingClass("hero"), b: moves.spacingClass("enemy")},
      opening ? STALK_CONFIG.openingMps : 0);
    // Movement rework (owner, 18 Dec): the circling and gap keeping are a
    // desired velocity the bodies walk at within their gait (drive), not a
    // placement (it snapped from standing to 0.75 m/s in a frame).
    if(!manual)moves.driveToward(hero.root, next.a, delta, now);
    moves.driveToward(enemy.root, next.b, delta, now);
    // (Facing: steerFacing's eased turn, not a snap each frame.)
  } else if (skinnedActors && !legacyMotion) {
    moves.stalkFrame(now, delta);
  }
  if (duel.presentation === "windup") {
    const buffered=defenseBuffer.take(session.state.pending,now);
    if (buffered) moves.attemptDefense(buffered.kind,now,true);
  }
  markCost("impacts");
  moves.releaseScheduledInterception(now);
  advanceBackground(now);
  const sequenceId = duel.choreography.sequenceId;
  const sample = duel.choreography.advance(now);
  if (sample) {
    const base = now - sample.elapsedMs;
    for (const cue of sample.cues) {
      if (duel.choreography.sequenceId !== null &&
          duel.choreography.sequenceId !== sequenceId) break;
      moves.onCue(cue.type, base + cue.atMs, now);
    }
    if (sample.finished && duel.choreography.sequenceId === null) {
      if (duel.presentation === "attack") {
        // Normal attacks resolve on their authored impact cue.
        // This fallback handles an interrupted/very slow render callback.
        moves.landPlayerHit(now);
        if (!session.state.pending) moves.resumeUnlessRolled(now);
      } else if (duel.presentation === "windup") {
        moves.finishEnemyImpact(now);
      } else if (duel.presentation === "reaction") {
        moves.resumeUnlessRolled(now);
      } else if (duel.presentation === "counter") {
        moves.finishPerfectCounter(now);
        if (!session.state.pendingCounter) moves.resumeCombat(now);
      }
    }
  }
  // A late AI reaction may outlast the final animation cue. Keep the pending
  // hit alive until the scheduled input resolves, not until a render frame.
  if (duel.presentation === "attack" && session.state.pending?.attackerId === "hero") {
    // The enemy's arrow must launch BEFORE the clash, not when damage is due.
    moves.applyEnemyDefense(now);
    moves.releaseScheduledInterception(now);
    moves.landPlayerHit(now);
  }
  if (duel.presentation === "attack" && !duel.choreography.running && session.state.pending === null) {
    moves.resumeUnlessRolled(now);
  }
  // 6c: a phase held for a rolled fighter's opening ends once it is taken
  // (the phase moved on) or closes.
  if (duel.turnHeld && (duel.presentation !== duel.turnHeld || !moves.rolledOpeningHolds(now))) {
    const held = duel.turnHeld;
    duel.turnHeld = null;
    if (duel.presentation === held && !duel.choreography.running) moves.resumeCombat(now);
  }
  if (duel.presentation === "counter") moves.finishPerfectCounter(now);
  if (duel.presentation === "projectile") moves.finishSurvivingProjectile(now);
  if (duel.presentation === "windup") {
    moves.releaseScheduledInterception(now);
    moves.finishEnemyImpact(now);
  }
  if (duel.noticeUntil && now > duel.noticeUntil) {
    page.feedback.classList.remove("visible");
    duel.noticeUntil = 0;
  }
  markCost("movement");
  const motionElapsed = Math.max(0, now - duel.phaseAt);
  if(!binding.active){
    moves.steerFacing("hero", now, elapsedSeconds * 1000);
    moves.steerFacing("enemy", now, elapsedSeconds * 1000);
  }
  // Movement controller sampled the committed presentation transforms above.
  // Pose presentation never changes actor position, legal combat reach or
  // dodge/parry windows. The legacy proxy is not a C5 skinned character.
  moves.followGround(true);
  moves.aimBows(now);
  hero.setLocomotionIntent(movement.locomotionIntent(hero.root,elapsedSeconds));
  enemy.setLocomotionIntent(movement.locomotionIntent(enemy.root,elapsedSeconds));
  markCost("pose");

  if(binding.active){
    // Preserve the contact pose while the arm solver animates pressure.
    hero.hold?.();enemy.hold?.();
  }else{
    const heroStrike = session.strike("hero");
    const enemyStrike = session.strike("enemy");
    const heroClipTime = heroStrike ? Math.max(0, now - heroStrike.startedTick) : motionElapsed;
    const counter = session.state.pendingCounter;
    // (In a paired sequence, it goes by that.)
    const pairedTime = duel.paired ? momentOf(duel.paired.sequence, now - duel.paired.at).clipMs : undefined;
    hero.update(delta, duel.paired?.by === "hero" ? pairedTime :
      counter && counter.attackerId === "hero" ? motionElapsed :
      heroStrike || duel.presentation === "attack" || duel.presentation === "reaction" ? heroClipTime : undefined);
    enemy.update(delta, duel.paired?.by === "enemy" ? pairedTime :
      counter && counter.attackerId === "enemy" ? motionElapsed :
      enemyStrike ? Math.max(0, now - enemyStrike.startedTick) : duel.presentation === "windup" ? motionElapsed : undefined);
  }
  // A resolved strike can promote the parked attack during this tick.
  // Restore its context before reading either fighter's geometry.
  reconcileStrikes();
  if (render) {
    markCost("diagnostics");
    updateRenderDiagnostics(now);
    markCost("contacts");
  }
  bothStrikes(moves.trackStrike, now);
  markCost("movement");
  movement.update(now);
  moves.followGround();
  // One authoritative sample per live blow after movement, before draw interpolation.
  markCost("contacts");
  const sampleStrikes=()=>{
    if(binding.active)binding.pose(now);
    const counter=session.state.pendingCounter;
    if(counter&&duel.counterSweep?.counter===counter&&duel.presentation==="counter"&&now>=counter.impactTick-80){
      const actor=counter.attackerId==="hero"?hero:enemy;
      duel.counterSweep.sample(now,skinned(actor)!.incomingBlade(),moves.exposedBody(actor===hero?enemy:hero));
    }
    bothStrikes(moves.recordSweep,now);
    if(duel.background)moves.clashSwings(now);
  };
  if(skinnedActors&&!legacyMotion&&skinned(hero)!.skinnedReady&&skinned(enemy)!.skinnedReady){
    opponentContact.resolve(skinned(hero)!,skinned(enemy)!,now,(axis,gap,source)=>{
      const attack=session.state.pending;
      if(attack&&gap>=.005){
        const at=attack.hits[attack.hitIndex]?.impactTick??attack.impactTick;
        combatLog.add(now,"contact",attack.attackerId,`${attack.moveId} clearance ${source}, ${Math.round(gap*1000)} mm requested at ${Math.round(now-at)} ms from impact`);
      }
      movement.separatePoses(hero.root,enemy.root,axis,gap,now);
      moves.followGround();
    },sampleStrikes,()=>{
      // The bodies meet: neither run nor lunge presses on into the other.
      movement.endApproach(hero.root,enemy.root);
      skinned(hero)!.stopAdvance();skinned(enemy)!.stopAdvance();
    });
    // Tracking and clearance move the body after its pose. The planted
    // feet stay on the ground they stood on.
    skinned(hero)!.keepSoles();skinned(enemy)!.keepSoles();
    // Out of the walls (WallContact): a cliff's side, a stone's.
    for(const id of ["hero","enemy"] as const){
      const actor=id==="hero"?hero:enemy,body=skinned(actor)!;
      const met=clearWalls(body,arenaGround,elapsedSeconds,by=>{movement.nudge(actor.root,by,now);moves.followGround();body.keepSoles();});
      if(met){wallContacts.bodyPeakMm=Math.max(wallContacts.bodyPeakMm,met.bodyMm);wallContacts.limbs+=met.limbs;wallContacts.props+=met.props;}
    }
    skinned(hero)!.settleContact(elapsedSeconds);skinned(enemy)!.settleContact(elapsedSeconds);
  }else sampleStrikes();
  if(skinnedActors&&!legacyMotion&&!binding.active)sampleSteps(now);
  moves.bindFrame(now,render);
  sound.bind(binding.contest?.pressure??null,binding.slipMps);
  if(skinnedActors&&!legacyMotion)moves.sampleSwings(now);
  markCost("movement");
  if (skinnedActors) {
    sampleInvariants(elapsedSeconds);
    moves.updateBodyRadii();
    moves.logAnimation(now);
  }
  // Aim and camera projection feed the next shot, including on catch-up ticks.
  markCost("cameraAim");
  updateAimAndCamera(delta);
}
function updateRenderDiagnostics(now: number): void {
  if(skinnedActors)updateActorStatus();
  contactOverlay?.body(skinned(hero)?.selfCollision,skinned(enemy)?.selfCollision);
  const propContacts=contactOverlay?.active?contactOverlay.update(labNow(),skinned(hero)!.contactProps(),skinned(enemy)!.contactProps()):undefined;
  if(skinnedActors&&labReview()){
    // Review metrics for the skinned Lab actors (C6.6 L1): what each shows.
    const view=(w:AnimatedWarrior)=>{
      const s=w as SkinnedWarrior;
      return {ready:s.skinnedReady,yaw:+w.root.rotation.y.toFixed(4),...s.presentation,load:s.loadTimings,clipFault:s.clipFault,
        action:s.actionState,recovering:s.recovering(labNow()),
        aim:s.aimErrorDeg===null?null:{errorDeg:+s.aimErrorDeg.toFixed(2),twistDeg:+s.aimTwistDeg.toFixed(2)}};
    };
    const volumes=(v:CombatHitVolumes)=>v.describe().map(d=>({...d,
      center:d.center.map(n=>Math.round(n*1000)/1000),radius:Math.round(d.radius*1000)/1000}));
    const metricsStart=performance.now();
    renderer.domElement.dataset.labActors=JSON.stringify({propContacts,bind:binding.report(),opponentContact:opponentContact.stats,perf:moves.labPerf(),hero:view(hero),enemy:view(enemy),phase:duel.presentation,
      movementFeel:(([h,e])=>({hero:h,enemy:e}))(movement.feelReport()),
      openedAfterMs:battleOpenedAfterMs,
      opponent:{seed:opponentSeed,label:opponent.label,build:opponent.build,body:opponent.body,
        loadout:opponent.loadout,equipment:session.state.actors.enemy?.loadoutIds},
      separation:movement.separation(hero.root,enemy.root),
      camera:{shot:director.framedShot,position:camera.position.toArray(),fov:camera.fov,
        heroAt:hero.root.position.toArray(),enemyAt:enemy.root.position.toArray(),
        sightline:director.clearance,sightlineBefore:director.clearanceBefore},
      volumes:{hero:volumes(heroHitVolumes),enemy:volumes(enemyHitVolumes)},
      feel:feelCached(now),
      clock:now,reaction:moves.heroReactionWindow(now),
      // C6.6 strike gesture: the beat the hero's hold is timing (its swing's,
      // or its drawn shot's: full draw, the aim settled), on this clock.
      strike:{held:strike.held,now:labNow(),beat:duel.heldDraw?duel.heldDraw.fullAt+SHOT_TIMING.settleMs:
        (()=>{const p=moves.heroBeatOpen();return p?p.startedTick+p.offense!.policy.targetOffsetTicks:null;})()},
      fighters:{hero:fighters.hero.state,enemy:fighters.enemy.state},
      stamina:{hero:{share:stamina.share("hero"),fatigue:stamina.fatigue("hero")},enemy:{share:stamina.share("enemy"),fatigue:stamina.fatigue("enemy")}},
      invariants:invariants.report(),
      guard:runtimeGuard.recent(),
      lastHit:duel.lastHitWeight,arrowPool:projectiles.poolState,tracked:duel.trackedStrikes,strikes:duel.sweepStats,intents:duel.intentStats,log:{events:combatLog.size,counts:combatLog.counts()},
      spacing:{...spacing.state,line:Math.atan2(enemy.root.position.x-hero.root.position.x,
        enemy.root.position.z-hero.root.position.z),scheduled:!!(duel.plans.hero||duel.plans.enemy)}});
    duel.metricsCost={ms:performance.now()-metricsStart,chars:renderer.domElement.dataset.labActors.length};
  }
  if(c63GameplayReview)renderer.domElement.dataset.c63Gameplay=JSON.stringify({
    hero:hero.locomotionSource,enemy:enemy.locomotionSource,
    // The animation path never sets either authoritative actor transform.
  });
}
function updateAimAndCamera(delta: number): void {
  // Owner (13 Dec): a melee hero idling or strafing in its own turn is
  // framed side-on (STANCE_SHOT); anything else keeps its shot.
  director.setIdleStance(skinnedActors && !legacyMotion && duel.presentation === "choice" &&
    moves.spacingClass("hero") === "melee" && !session.state.pending && !reviewCamera &&
    (fighters.hero.state === "ready" || fighters.hero.state === "moving"));
  if(duel.controls && !hybrid && duel.presentation!=="intro" && session.state.phase!=="complete"){moves.directView(duel.controls);return}
  if(hybrid&&duel.controls){
    director.orbit=duel.controls.orbit;
  }
  // (The view holds while the arrow is on the string: a cut would move the mark.)
  director.drawing=moves.markerShown();
  director.update(delta);
  if(hybrid&&duel.controls){
    if(moves.markerShown())moves.trackBow(duel.controls);
    return;
  }
  browserAim?.update(delta);
  // C6.6 strike gesture: slight aim assist while a shot is drawn (by device:
  // none for a mouse), toward the opponent's visible regions.
  if (duel.heldDraw && duel.aimedMoveChosen) {
    const targets = enemyHitVolumes.visibleRegionIds.map(id => {
      const p = enemyHitVolumes.worldCenter(id, new THREE.Vector3()).project(camera);
      return {x: p.x, y: p.y};
    });
    const assisted = assistAim(aimCursor.value, targets, delta);
    if (assisted !== aimCursor.value) aimCursor.absolute(assisted.x, assisted.y, assisted.device);
  }
}

/** The bow is on the marker within this (deg). */
const AIM_SETTLED_DEG = 2;
const markerScreen = new THREE.Vector3();
let markWasBlocked = false;
/** The ground or a stone stands between the drawn arrow and its mark. */
function markBlocked(): boolean {
  const from = skinned(hero)?.drawnArrow?.nock;
  if (!from) return false;
  const v = (moves.heroLoosing() ? duel.shotAim?.point.clone() ?? moves.markerPoint() : moves.markerPoint()).sub(from);
  return firstGroundContact({kind: "ballistic", startTick: 0, origin: from, velocity: v, acceleration: {x: 0, y: 0, z: 0}}, 0, 1000, arenaGround) !== null;
}
function present(now: number): void {
  air.update(now);
  effects.update(now);
  bleedFrame(now);
  footDust.update(now);
  projectiles.update(now);
  page.aimMarker.hidden = !(moves.markerShown() || duel.controls && !hybrid && moves.bowEquipped("hero") && duel.controls.held("guard"));
  if (!page.aimMarker.hidden) {
    // Loosing, it is where the shot is aimed now: its lead and stray show.
    const loosed = moves.heroLoosing() ? duel.shotAim?.point : undefined;
    const point = loosed ? markerScreen.copy(loosed).project(camera) : aimCursor.value;
    page.aimMarker.classList.toggle("aim-settling", (skinned(hero)?.aimErrorDeg ?? Infinity) > AIM_SETTLED_DEG);
    page.aimMarker.style.opacity = "1";
    page.aimMarker.style.left = ((point.x * .5 + .5) * page.viewport.clientWidth) + "px";
    page.aimMarker.style.top = ((1 - (point.y * .5 + .5)) * page.viewport.clientHeight) + "px";
    const blocked = markBlocked();
    const region = blocked ? null : enemyHitVolumes.pickCamera(camera, aimCursor.value.x, aimCursor.value.y);
    if (region !== hoveredRegion || blocked !== markWasBlocked) {
      hoveredRegion = region;
      markWasBlocked = blocked;
      page.aimMarkerLabel.textContent = region
        ? region.replaceAll("_", " ").toUpperCase() : blocked ? "BLOCKED" : "MISS";
      const armor = region !== null && (
        session.state.actors.enemy!.equippedArmorIds?.some(id =>
          session.catalog.armor?.[id]?.coverage.some(cover =>
            cover.regionId === region && cover.protection > 0)) ?? false);
      const weakness = region !== null &&
        session.catalog.anatomies?.humanoid?.regions[region]?.criticalEligible;
      page.aimArmorHint.textContent = armor ? "ARMORED · CRITICAL BLOCKED" :
        weakness ? "WEAK POINT · PRECISION SHOT" :
        region ? "TARGET: " + region.replaceAll("_", " ").toUpperCase() :
        "NO TARGET · SHOT WILL MISS";
      page.aimMarker.classList.toggle("aim-on-target", region !== null);
    }
  } else {
    hoveredRegion = null;
  }
  visualFeedback.update(now, camera);
  // Review only: a fixed camera beside one fighter (body checks).
  if (reviewCamera) {
    const who = reviewCamera.who === "hero" ? hero : enemy;
    const fwd = new THREE.Vector3(Math.sin(who.root.rotation.y), 0, Math.cos(who.root.rotation.y));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const at = who.root.position.clone().setY(who.root.position.y + (reviewCamera.lookY ?? 1.0));
    camera.position.copy(at).addScaledVector(fwd, reviewCamera.ahead).addScaledVector(side, reviewCamera.side).setY(at.y + (reviewCamera.up ?? .3));
    camera.lookAt(at);
  }
}

/** A change of resolution or shadows empties the canvas: it waits for the
 * next frame and is drawn over at once (owner, 25 Dec: applied after a frame
 * was drawn, it wiped that frame and the screen was black until the next). */
let pendingDetail: "shadow" | "pixels" | null = null;
function drawFrame(realNow:number, steps:number, started:number, now:number, cinematic:boolean): void {
  const detailed = perfHistory.recording;
  const simulated = performance.now();
  markCost("visuals");
  const blend=drawPose.active;
  const alpha=Math.max(0,Math.min(1,(now-previous)/SIM_STEP_MS));
  let prepared=0;
  try {
    if(binding.tracking)contactPose.clear();
    else contactPose.apply(now);
    if(blend){
      markCost("interpolate");
      drawPose.apply(alpha);
    }
    markCost("visuals");
    present(blend?previous-(1-alpha)*SIM_STEP_MS:previous);
    followShadow();
    if (detailed) performancePanel.begin(realNow,combatLog.frameId);
    prepared = detailed ? performance.now() : 0;
    if (pendingDetail === "shadow") applyQuality();
    else if (pendingDetail) applyResolution();
    pendingDetail = null;
    renderer.renderBufferDirect=detailed ? profileDirect : direct;
    markCost("sceneMatrices");
    renderer.render(scene,camera);
  } catch(error) {
    perfHistory.fault(combatLog.frameId);
    throw error;
  } finally {
    if (detailed) performancePanel.end();
    if(blend){
      markCost("restore");
      drawPose.restore();
    }
    contactPose.restore();
    perfHistory.mark(null);
  }
  if (document.hidden) return;
  const target = DISPLAY_BUDGET[quality].target;
  const sample = meter.draw(realNow, steps, target, detailed, simulated - started,
    prepared - simulated, detailed ? performance.now() - prepared : 0);
  pacing.add(combatLog.frameId,duel.presentation,meter.intervalMs,started,simulated,performance.now(),realNow);
  runtimeGuard.drawn(meter.intervalMs);
  if (detailed) {
    const canvas = renderer.domElement, info = renderer.info.render;
    const graphics = quality+" target="+target+" "+canvas.width+"x"+canvas.height+
      " shadow="+sun.shadow.mapSize.x+" shadowSync=draw adaptive="+adaptiveToggle.checked+
      " wakeBytes="+air.textureBytes+" copied="+Number(air.copied(info.frame))+
      " fragments="+effects.particles.active+" dust="+footDust.particles.active+
      " evicted="+(effects.particles.evicted+footDust.particles.evicted)+
      " dropped="+(effects.particles.dropped+footDust.particles.dropped);
    perfHistory.finish(combatLog.frameId,meter.intervalMs,steps,duel.presentation,graphics,
      info.calls,info.triangles,performancePanel.gpuSupported,sample);
  }
  if (sample) {
    page.fpsDisplay.textContent = Math.round(sample.fps) + " FPS";
    if (detailed) performancePanel.show(sample, quality === "high" ? "High" : "Mobile",
      target, sun.shadow.mapSize.x);
  }
  if (adaptiveToggle.checked && duel.presentation !== "intro" && !cinematic) {
    const detail=wakeBudget.observe(meter.intervalMs,target,air.copied(renderer.info.render.frame),simulated-started);
    air.setDetail(detail&&!display.fallback);
    const change = display.observe(meter.intervalMs,target,simulated-started,performance.now()-started);
    if (change) pendingDetail = change;
  }
}
/**
 * The browser render loop must never fail silently. No arbitrary state repair:
 * pause the encounter, keep diagnostic context, and offer a clean restart.
 */
window.addEventListener("error", e => combatLog.add(labNow(), "error", "",
  `${e.message} at ${e.filename?.split("/").pop() ?? "?"}:${e.lineno}:${e.colno}`));
window.addEventListener("unhandledrejection", e => combatLog.add(labNow(), "error", "",
  "unhandled rejection: " + (e.reason instanceof Error ? e.reason.message : String(e.reason))));
{
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    combatLog.add(labNow(), "error", "", "console.error: " + args.map(a => a instanceof Error ? a.message : String(a)).join(" "));
    original(...args);
  };
  const warn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    combatLog.add(labNow(), "error", "", "console.warn: " + args.map(a => a instanceof Error ? a.message : String(a)).join(" "));
    warn(...args);
  };
}
function guardedFrame(realNow:number):void {
  if(duel.controls?.paused&&!duel.runtimeFault){sound.bind(null);reanchorLabClock();return}
  if(duel.runtimeFault||document.hidden)return;
  if(labFixedStepMs()===null&&!drawClock.ready(realNow))return;
  const now=labFrame(realNow);
  try {
    const step=SIM_STEP_MS;
    const cinematic=labTimeScale()<1;
    // Keep review captures on exact ticks. Live draws share one interpolation
    // fraction across the camera, both fighters, equipment and their shadows.
    const interpolate=cinematic || (labFixedStepMs()===null && !reviewCamera);
    if(!interpolate && drawPose.active) drawPose.clear();
    const started = performance.now();
    let steps = 0;
    combatLog.beginDraw(Math.min(previous+step,now),realNow);
    if (performancePanel.enabled && duel.presentation !== "intro"){
      perfHistory.begin(started);
      if(labQuery.has("pose-worker-probe"))poseProbe.begin(combatLog.frameId);
    }
    // The game clock already bounds catch-up. Never move previous past
    // unsampled motion. Every subsystem sees the exact tick being simulated.
    try {
      while (previous + step <= now + 1e-6) {
        const last=previous+step*2>now+1e-6;
        if(interpolate && last) {
          markCost("interpolate");
          drawPose.capture();
        }
        setLabTick(previous+step);
        simulate(previous+step,last);
        steps++;
      }
    } finally { setLabTick(null); }
    if(duel.presentation==="intro"){
      // The cover is fully opaque. Keep loading, simulation and diagnostics
      // alive without submitting incomplete models or counting phantom FPS.
      if(charactersReady(now) && warmup.prepare(performance.now(),compileArena,
        error=>console.warn("Shader warm-up failed",error))){
        const at=performance.now();
        followShadow();
        renderer.renderBufferDirect=direct;
        renderer.render(scene,camera);
        warmup.drawn();
        combatLog.add(now,"frame","",`shaders warmed: wait ${warmup.elapsed(at).toFixed(1)} ms, first draw ${(performance.now()-at).toFixed(1)} ms, ${renderer.info.programs?.length??0} programs, ${renderer.info.render.calls} calls`);
      }
    }else drawFrame(realNow,steps,started,now,cinematic);
    const violation=runtimeGuard.inspect(runtimeSnapshot(now));
    if(violation)throw new Error(violation);
  }catch(error){
    perfHistory.fault(combatLog.frameId);
    duel.runtimeFault=true;
    const message=runtimeGuard.fail(error,runtimeSnapshot(now));
    combatLog.add(now,"error","","runtime fault: "+message);
    console.error("[Trilok combat runtime]",error);
    page.faultDescription.textContent=message;
    page.runtimeFaultPanel.hidden=false;
    defenseBuffer.clear();
    duel.choreography.cancel();
    try { renderer.render(scene,camera); } catch { /* HTML recovery still works */ }
  }
}
page.faultRestartButton.addEventListener("click",reset);
page.faultCopyButton.addEventListener("click",async()=>{
  // The combat event log's latest lines go with it (what led to the fault).
  const tail=combatLog.text().trimEnd().split("\n");
  const report=runtimeGuard.report(formatBuildReport(buildIdentity),
    runtimeSnapshot(labNow()))+"\n\n"+[...tail.filter(l=>l.startsWith("#")),...tail.filter(l=>!l.startsWith("#")).slice(-200)].join("\n")+"\n"+pacing.text()+perfHistory.text(24);
  try {
    await navigator.clipboard.writeText(report);
    page.faultCopyButton.textContent="REPORT COPIED";
  } catch { page.faultCopyButton.textContent="COPY UNAVAILABLE"; }
});
if(manual){
  duel.controls=new DirectControls(renderer.domElement,{
    hybrid,bow:()=>moves.bowEquipped("hero"),now:labNow,reset,interrupt:moves.interruptDirect,active:()=>!duel.runtimeFault&&duel.presentation!=="intro",
    target:(x,y)=>{
      const p=enemy.root.position.clone();p.y+=1;p.project(camera);
      return p.z<1&&Math.hypot(x-innerWidth*(1+p.x)/2,y-innerHeight*(1-p.y)/2)<80;
    }
  });
  duel.controls.yaw=moves.targetYaw();
}else if(requestedControls==="classic"&&skinnedActors&&!legacyMotion){
  document.querySelector(".tools")?.prepend(modeSelector("classic"));
}
renderer.setAnimationLoop(guardedFrame);
reloadWhenRestored();
window.addEventListener("pagehide", () => {
  renderer.setAnimationLoop(null);
  document.removeEventListener("visibilitychange", visibilityChanged);
  performancePanel.disposeQuery();
  observer.disconnect();
  bindUI.dispose();
  window.removeEventListener("keydown", keyDown);
  duel.choreography.cancel();
  arena.dispose();
  footDust.dispose();blood.dispose();
  air.dispose();
  effects.dispose();
  projectiles.dispose();
  surfaceMarks.dispose();
  visualFeedback.dispose();
  sound.dispose();
  commandDeck.dispose();
  browserAim?.dispose();
  duel.controls?.dispose();
  heroHitVolumes.dispose();
  enemyHitVolumes.dispose();
  hero.dispose();
  enemy.dispose();
  renderer.dispose();
}, { once: true });
