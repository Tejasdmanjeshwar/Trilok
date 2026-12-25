import {getBuildIdentity} from "../build-info";
import {STUDIO_ANIMATIONS,ensureStudioAnimation,isFullBodyStudioAnimation,
  SHOW_ALL_DIRECTIONAL_CLIPS,studioClipEvents} from "./StudioAnimationLibrary";
import {renderTimelineMarkers} from "./StudioTimelineMarkers";
import type {StudioAnimationState} from "./StudioViewport";
import {availableCombatHoldPresets,preferredCombatHoldPreset,COMBAT_ARCHERY_STATE} from "./StudioCombatClips";
import {availableStudioModules} from "./StudioAppearance";
import "./studio.css";
import {installPoseWorkspace} from "./StudioPoseWorkspace";
import {createStudioViewport,STUDIO_THROWING_ITEMS,type StudioMeleeLoadout,
  type StudioThrowingItem} from "./StudioViewport";
import {serializeStudioGripFailure,type StudioGripFailureReport} from "./StudioGripDiagnostics";
import {primaryHand,type EquipmentChoice} from "./StudioTwoHandGrip";
import {isBowEquipment,ARCHERY_STATES,type ArcheryState} from "./StudioArchery";
import {BOW_PROFILES,type BowProfile} from "./StudioBowGeometry";
import {isSwordShieldEquipment,shieldHand,type ShieldStance} from "./StudioShieldGrip";
import {createStudioMorphEditor} from "./StudioMorphEditor";
import {createStudioGeneratorPanel,type StudioGeneratorPanel} from "./StudioGeneratorPanel";
import type {StudioAnimalPanel} from "./StudioAnimalPanel";
import {STUDIO_VIEWS,STUDIO_LIGHTS,type StudioView,type StudioLight} from "./StudioPresentation";
import {STUDIO_FOCUS,STUDIO_POSES,STUDIO_EXPRESSIONS,
  type StudioFocus,type StudioPose,type StudioExpression}
  from "./StudioInspection";

async function bootstrapStudio():Promise<void>{
if(SHOW_ALL_DIRECTIONAL_CLIPS){
  const {installDirectionalLocomotion}=await import("./StudioDirectionalLocomotion");
  installDirectionalLocomotion();
}
const studioBuild=getBuildIdentity();
const host=document.querySelector<HTMLElement>("#studio-app");
if(!host)throw new Error("Unable to open Character Studio");
host.innerHTML=String.raw`
<main class="studio" aria-label="Character Studio">
  <header class="studio-header">
    <div class="studio-heading">
      <a class="studio-back" href="/" aria-label="Return to Trilok">‹ <span>Trilok</span></a>
      <span class="studio-divider" aria-hidden="true"></span>
      <div><p class="eyebrow">TRILOK</p><h1>Character Studio</h1></div>
    </div>
    <div class="studio-header-actions">
      <div class="studio-edit-actions" role="group" aria-label="Character editing">
        <button type="button" id="studio-undo" aria-label="Undo character adjustment" title="Undo · Ctrl+Z" disabled>↶ <span>Undo</span></button>
        <button type="button" id="studio-redo" aria-label="Redo character adjustment" title="Redo · Ctrl+Shift+Z" disabled>↷ <span>Redo</span></button>
        <button type="button" id="studio-start-over" title="Restore the original character" disabled>Start over</button>
      </div>
      <a class="studio-exit" href="/">Return to game <span aria-hidden="true">↗</span></a>
    </div>
  </header>
  <div class="studio-workspace">
    <nav class="studio-nav" aria-label="Character sections">
      <span class="nav-title">EXPLORE</span>
      <button type="button" data-section="character" aria-current="page"><span aria-hidden="true">◈</span> Character</button>
      <button type="button" data-section="pose"><span aria-hidden="true">♙</span> Pose</button>
      <button type="button" data-section="generate"><span aria-hidden="true">✧</span> Generate</button>
      <button type="button" data-section="animals"><span aria-hidden="true">♞</span> Animals</button>
      <button type="button" data-section="view"><span aria-hidden="true">◎</span> View</button>
      <button type="button" data-section="inspection"><span aria-hidden="true">⌕</span> Inspect</button>
    </nav>
    <section class="studio-stage" aria-label="Character preview">
      <div class="studio-stage-top">
        <div><span class="studio-indicator" aria-hidden="true"></span> <span id="studio-scene-label">Human · Relaxed</span></div>
        <div class="studio-stage-meta">
          <span class="studio-stage-note" id="studio-stage-note">CHARACTER PREVIEW</span>
          <a class="studio-build-revision" href="/build-info.json" target="_blank"
            rel="noopener noreferrer" aria-label="View deployed Character Studio build revision"
            title="View exact deployed build SHA">BUILD ${studioBuild.commitSha==="unknown"?"LOCAL":studioBuild.commitSha.slice(0,8)}</a>
        </div>
      </div>
      <div id="studio-viewport" class="studio-viewport" aria-label="Three-dimensional character stage"></div>
      <div id="studio-animal-stage" class="studio-animal-stage" hidden></div>
      <div class="studio-loading" id="studio-loading" role="status" aria-live="polite">
        <span class="studio-spinner" aria-hidden="true"></span>
        <strong>Preparing your character</strong>
        <p>Bringing your character into view…</p>
      </div>
      <div class="studio-error" id="studio-error" role="alert" hidden>
        <strong>Preview unavailable</strong>
        <p id="studio-error-message"></p>
        <button id="studio-retry" type="button">Try again</button>
      </div>
      <div id="studio-transport" class="studio-transport" role="group" aria-label="Animation playback" hidden>
        <button id="studio-animation-play" type="button" disabled aria-label="Play animation">Play</button>
        <button id="studio-animation-reset" type="button" disabled>Reset</button>
        <button id="studio-animation-back" type="button" disabled aria-label="Previous animation frame">◀<span class="studio-visually-hidden"> Previous frame</span></button>
        <button id="studio-animation-next" type="button" disabled aria-label="Next animation frame">▶<span class="studio-visually-hidden"> Next frame</span></button>
        <label class="studio-visually-hidden" for="studio-animation-time">Timeline</label>
        <div class="studio-timeline">
          <input id="studio-animation-time" type="range" min="0" max="1" step=".001" value="0"
            aria-label="Animation timeline in seconds" disabled />
          <div id="studio-animation-markers" class="studio-timeline-markers" role="group" aria-label="Timing markers" hidden></div>
        </div>
        <output id="studio-animation-clock" for="studio-animation-time">0.00 / 0.00 s</output>
        <label class="studio-visually-hidden" for="studio-animation-speed">Playback speed</label>
        <select id="studio-animation-speed" aria-label="Animation playback speed">
          <option value=".5">0.5×</option>
          <option value="1" selected>1×</option>
          <option value="1.5">1.5×</option>
          <option value="2">2×</option>
        </select>
        <label class="studio-switch studio-transport-loop"><input type="checkbox" id="studio-animation-loop" checked /> Loop</label>
        <button id="studio-animation-static" type="button" disabled aria-label="Return to static pose">Static</button>
      </div>
      <div class="studio-stage-bottom">
        <div class="studio-hint">Drag to turn <span aria-hidden="true">·</span> Double-tap a body area to focus <span aria-hidden="true">·</span> Scroll or pinch to zoom <span aria-hidden="true">·</span> Two fingers to move</div>
        <button type="button" id="studio-reset" aria-label="Reset camera to three-quarter view">Reset view ↺</button>
      </div>
    </section>
    <aside class="studio-inspector" aria-label="Character settings">
      <div class="studio-inspector-intro">
        <span class="eyebrow" id="studio-context">YOUR CHARACTER</span>
        <h2 id="studio-title">Meet your character</h2>
        <p id="studio-description">A human foundation ready to explore. Rotate and zoom to examine the silhouette, face, and proportions.</p>
      </div>
      <div class="studio-settings">
        <fieldset class="studio-fieldset">
          <legend>Camera angle</legend>
          <div class="studio-view-grid" id="studio-views">
            <button type="button" data-view="three-quarter" aria-pressed="true">¾ <span>Angle</span></button>
            <button type="button" data-view="front" aria-pressed="false">↑ <span>Front</span></button>
            <button type="button" data-view="side" aria-pressed="false">→ <span>Side</span></button>
            <button type="button" data-view="rear" aria-pressed="false">↓ <span>Rear</span></button>
          </div>
          <label class="studio-switch"><input id="studio-orthographic" type="checkbox"/> Orthographic view</label>
        </fieldset>
        <div class="studio-rule"></div>
        <fieldset class="studio-fieldset">
          <legend>Focus on an area</legend>
          <label class="studio-field-label" for="studio-focus-area">Body area</label>
          <select id="studio-focus-area" aria-label="Body area to focus on"></select>
          <div class="studio-action-pair">
            <button id="studio-focus" type="button">Focus</button>
            <button id="studio-return-focus" type="button" disabled>Previous view</button>
          </div>
        </fieldset>
        <div class="studio-rule"></div>
        <fieldset class="studio-fieldset">
          <legend>Lighting</legend>
          <div class="studio-light-grid" id="studio-lights">
            <button type="button" data-light="daylight" aria-pressed="true"><span class="light-swatch day" aria-hidden="true"></span> Daylight</button>
            <button type="button" data-light="warm" aria-pressed="false"><span class="light-swatch warm" aria-hidden="true"></span> Golden hour</button>
            <button type="button" data-light="dusk" aria-pressed="false"><span class="light-swatch dusk" aria-hidden="true"></span> Twilight</button>
          </div>
        </fieldset>
      </div>
      <div id="studio-pose-panel" class="studio-extra-panel" data-pose-mode="animate" hidden>
        <div class="studio-segmented" role="group" aria-label="Pose workspace mode" id="studio-pose-modes">
          <button type="button" data-pose-mode-button="pose" aria-pressed="false">Pose</button>
          <button type="button" data-pose-mode-button="animate" aria-pressed="true">Animate</button>
          <button type="button" data-pose-mode-button="transition" aria-pressed="false">Transition</button>
        </div>
        <p class="studio-mode-hint" id="studio-pose-mode-hint">Stack layers from the body up. Playback controls sit under the preview.</p>

        <fieldset class="studio-fieldset studio-layer" data-layer="base" data-modes="animate transition">
          <legend><span class="studio-layer-tag">1</span> Base · body motion</legend>
          <div class="studio-chips" role="group" aria-label="Filter body motions" data-chip-target="studio-animation-select">
            <button type="button" data-chip="all" aria-pressed="true">All</button>
            <button type="button" data-chip="idle" aria-pressed="false">Idle</button>
            <button type="button" data-chip="move" aria-pressed="false">Move</button>
            <button type="button" data-chip="attack" aria-pressed="false">Attack</button>
            <button type="button" data-chip="defend" aria-pressed="false">Defend</button>
            <button type="button" data-chip="dodge" aria-pressed="false">Dodge</button>
            <button type="button" data-chip="react" aria-pressed="false">React</button>
            <button type="button" data-chip="bow" aria-pressed="false">Bow</button>
            <button type="button" data-chip="spell" aria-pressed="false">Spell</button>
            <button type="button" data-chip="throw" aria-pressed="false">Throw</button>
            <button type="button" data-chip="alt" aria-pressed="false">Alt set</button>
            <button type="button" data-chip="greatsword" aria-pressed="false">Greatsword</button>
            <button type="button" data-chip="sword-shield" aria-pressed="false">Sword &amp; shield</button>
            <button type="button" data-chip="axe" aria-pressed="false">Axe</button>
          </div>
          <label class="studio-field-label" for="studio-animation-select">Animation</label>
          <select id="studio-animation-select" aria-label="Studio animation">
            <option value="">Static pose</option>
          </select>
          <div id="studio-movement-settings" hidden>
            <div class="studio-dpad" role="group" aria-label="Movement direction pad">
              <button type="button" data-direction="forward-left" aria-label="Forward-left">↖</button>
              <button type="button" data-direction="forward" aria-label="Forward">↑</button>
              <button type="button" data-direction="forward-right" aria-label="Forward-right">↗</button>
              <button type="button" data-direction="left" aria-label="Strafe left">←</button>
              <button type="button" data-direction="stop" aria-label="Stand still">●</button>
              <button type="button" data-direction="right" aria-label="Strafe right">→</button>
              <button type="button" data-direction="backward-left" aria-label="Backward-left">↙</button>
              <button type="button" data-direction="backward" aria-label="Backward">↓</button>
              <button type="button" data-direction="backward-right" aria-label="Backward-right">↘</button>
              <button type="button" data-direction="turn-left" aria-label="Turn left (one-shot)">⟲</button>
              <span aria-hidden="true"></span>
              <button type="button" data-direction="turn-right" aria-label="Turn right (one-shot)">⟳</button>
            </div>
            <label class="studio-field-label" for="studio-movement-direction">Movement direction</label>
            <select id="studio-movement-direction" aria-label="Movement direction">
              <option value="forward">Forward</option>
              <option value="forward-left">Forward-left</option>
              <option value="forward-right">Forward-right</option>
              <option value="backward">Backward</option>
              <option value="backward-left">Backward-left</option>
              <option value="backward-right">Backward-right</option>
              <option value="left">Strafe left</option>
              <option value="right">Strafe right</option>
              <option value="turn-left">Turn left (one-shot)</option>
              <option value="turn-right">Turn right (one-shot)</option>
            </select>
            <label class="studio-field-label" for="studio-movement-speed">Movement pace</label>
            <input id="studio-movement-speed" type="range" min="0" max="1" step=".01" value="0" />
            <output id="studio-movement-speed-value">Standing</output>
            <p>Backward sprint is not authored. Turns play once and never change the gameplay actor heading.</p>
          </div>
        </fieldset>

        <fieldset class="studio-fieldset studio-layer" data-layer="body-pose" data-modes="pose animate">
          <legend><span class="studio-layer-tag">1</span> Base · static body pose</legend>
          <label class="studio-field-label" for="studio-pose-select">Position</label>
          <select id="studio-pose-select"></select>
        </fieldset>

        <fieldset class="studio-fieldset studio-layer" id="studio-layer-controls" data-layer="stance" data-modes="pose animate transition">
          <legend><span class="studio-layer-tag">2</span> Stance · upper body</legend>
          <div class="studio-chips" role="group" aria-label="Filter stances" data-chip-target="studio-private-upper-clip">
            <button type="button" data-chip="all" aria-pressed="true">All</button>
            <button type="button" data-chip="melee" aria-pressed="false">Melee</button>
            <button type="button" data-chip="bow" aria-pressed="false">Bow</button>
            <button type="button" data-chip="spell" aria-pressed="false">Spell</button>
            <button type="button" data-chip="throw" aria-pressed="false">Throw</button>
          </div>
          <label class="studio-field-label" for="studio-private-upper-clip">Stance clip</label>
          <select id="studio-private-upper-clip" aria-label="Authored combat and preparation animation">
            <option value="">No authored clip — weapon-ready pose</option>
          </select>
          <label class="studio-field-label" for="studio-upper-mode">Stance source</label>
          <select id="studio-upper-mode" aria-label="Upper-body pose">
            <option value="equipment" selected>Weapon-ready pose (procedural)</option>
            <option value="off">Off (body motion only)</option>
            <option value="authored">Authored stance clip</option>
            <option value="cast-one" data-dev-tool>Dev · one-hand spell (procedural)</option>
            <option value="cast-two" data-dev-tool>Dev · two-hand spell (procedural)</option>
            <option value="throw-stone" data-dev-tool>Dev · stone throw-ready (procedural)</option>
            <option value="throw-spear" data-dev-tool>Dev · spear throw-ready (procedural, no prop)</option>
          </select>
          <label class="studio-field-label" for="studio-upper-weight">Stance weight</label>
          <input id="studio-upper-weight" aria-label="Upper-body layer weight"
            type="range" min="0" max="1" step=".05" value="1" />
          <output id="studio-upper-weight-value">100%</output>
          <p>All 23 combat, archery, spellcasting and throwing animations are included with Trilok, plus mirrored copies for the other hand. No files or external models are needed. Grip correction runs every frame.</p>
        </fieldset>

        <fieldset class="studio-fieldset studio-layer" data-layer="prop" data-modes="pose animate">
          <legend><span class="studio-layer-tag">3</span> Prop · held item</legend>
          <p>Picking a stance clip equips its weapon. Change it here to inspect grip and fit.</p>
          <label class="studio-field-label" for="studio-sword-hand">Weapon and grip</label>
          <select id="studio-sword-hand" aria-label="Reference weapon and gripping hand">
            <option value="none">None</option>
            <optgroup label="Developer tools" data-dev-tool>
              <option value="throwing-right" data-dev-tool>Right-hand spear (source-frame check)</option>
            </optgroup>
            <optgroup label="One-handed sword">
              <option value="right">Right hand</option>
              <option value="left">Left hand</option>
            </optgroup>
            <optgroup label="Two-handed greatsword">
              <option value="longsword-right">Right hand leads</option>
              <option value="longsword-left">Left hand leads</option>
            </optgroup>
            <optgroup label="Two-handed staff">
              <option value="staff-right">Right hand leads</option>
              <option value="staff-left">Left hand leads</option>
            </optgroup>
            <optgroup label="Bow">
              <option value="bow-left">Bow left · draw right</option>
              <option value="bow-right">Bow right · draw left</option>
            </optgroup>
            <optgroup label="Sword and shield">
              <option value="sword-shield-right">Sword right · shield left</option>
              <option value="sword-shield-left">Sword left · shield right</option>
            </optgroup>
            <optgroup label="Melee (any clip)">
              <option value="melee">Melee weapon and shield…</option>
            </optgroup>
            <optgroup label="Throwing weapon">
              <option value="javelin-right">Javelin · right hand</option>
              <option value="javelin-left">Javelin · left hand</option>
              <option value="throwing-axe-right">Throwing axe · right hand</option>
              <option value="throwing-axe-left">Throwing axe · left hand</option>
            </optgroup>
          </select>
          <div id="studio-melee-loadout" hidden>
            <label class="studio-field-label" for="studio-melee-weapon">Weapon</label>
            <select id="studio-melee-weapon" aria-label="Melee weapon">
              <option value="sword">Sword</option>
              <option value="greatsword">Greatsword</option>
              <option value="hand-axe">Hand axe</option>
              <option value="battle-axe">Battle axe</option>
              <option value="mace">Mace</option>
              <option value="war-hammer">War hammer</option>
              <option value="gada">Gada</option>
              <option value="none">No weapon</option>
            </select>
            <label class="studio-field-label" for="studio-melee-hand">Weapon hand</label>
            <select id="studio-melee-hand" aria-label="Melee weapon hand">
              <option value="right">Right</option>
              <option value="left">Left</option>
            </select>
            <label class="studio-field-label" for="studio-melee-shield">Shield (other arm)</label>
            <select id="studio-melee-shield" aria-label="Shield on the other arm">
              <option value="none">No shield</option>
              <option value="heater">Heater shield</option>
              <option value="round">Round shield</option>
            </select>
          </div>
          <label class="studio-field-label" for="studio-throw-mode">Throws</label>
          <select id="studio-throw-mode" aria-label="How the throws fly">
            <option value="free">Free · usual angle and speed</option>
            <option value="target">At a target</option>
          </select>
          <div id="studio-throw-target-row" hidden>
            <label class="studio-field-label" for="studio-throw-target">Target distance</label>
            <input id="studio-throw-target" type="range" min="3" max="40" step="1" value="10"
              aria-label="Distance of the target the throws aim at, in metres" />
            <output id="studio-throw-target-value">10 m</output>
          </div>
          <div id="studio-archery-pose" hidden>
            <label class="studio-field-label" for="studio-bow-profile">Bow shape</label>
            <select id="studio-bow-profile" aria-label="Bow shape">
              <option value="recurve">Recurve bow</option>
              <option value="simple">Traditional bow</option>
            </select>
            <label class="studio-field-label" for="studio-bow-tilt">Bow tilt in actions</label>
            <select id="studio-bow-tilt" aria-label="Bow tilt during archery animations">
              <option value="animated">As animated</option>
              <option value="traditional">Traditional · tilted 35°</option>
              <option value="upright">Upright</option>
            </select>
            <label class="studio-field-label" for="studio-archery-state">Archery position</label>
            <select id="studio-archery-state" aria-label="Archery position">
              <option value="rest">Bow held</option>
              <option value="nock">Nocking arrow</option>
              <option value="partial">Partial draw</option>
              <option value="aim">Full draw / aim</option>
              <option value="release">Release / follow-through</option>
            </select>
            <label class="studio-field-label" for="studio-archery-draw">Draw amount</label>
            <input id="studio-archery-draw" type="range" min="0" max="100" value="100" step="5" aria-label="Draw amount" />
          </div>
          <div id="studio-shield-pose" hidden>
            <label class="studio-field-label" for="studio-shield-type">Shield type</label>
            <select id="studio-shield-type" aria-label="Shield type">
              <option value="round">Round shield · center grip</option>
              <option value="strapped">Strapped shield · forearm</option>
            </select>
            <label class="studio-field-label" for="studio-shield-stance">Shield position</label>
            <select id="studio-shield-stance" aria-label="Shield position">
              <option value="guard">Guard</option>
              <option value="attack-ready">Attack ready</option>
              <option value="parry">Parry preview</option>
            </select>
          </div>
          <div class="studio-action-pair studio-weapon-focus">
            <button id="studio-sword-focus" type="button">Focus on gripping hand</button>
            <button id="studio-shield-focus" type="button" hidden>Focus on shield hand</button>
          </div>
        </fieldset>

        <fieldset class="studio-fieldset studio-layer" data-layer="face" data-modes="pose animate">
          <legend><span class="studio-layer-tag">4</span> Face · expression</legend>
          <label class="studio-field-label" for="studio-expression-select">Expression</label>
          <select id="studio-expression-select"></select>
        </fieldset>

        <fieldset class="studio-fieldset studio-layer" data-layer="transition" data-modes="transition">
          <legend>Stance transition A → B</legend>
          <p>Plays stance A, then blends into stance B. Use the Base layer above for gait and direction blends.</p>
          <label class="studio-field-label" for="studio-transition-from">From (A)</label>
          <select id="studio-transition-from" aria-label="Transition start stance"></select>
          <label class="studio-field-label" for="studio-transition-to">To (B)</label>
          <select id="studio-transition-to" aria-label="Transition end stance"></select>
          <label class="studio-field-label" for="studio-transition-hold">Hold A for</label>
          <input id="studio-transition-hold" type="range" min=".25" max="3" step=".25" value="1" aria-label="Seconds to hold stance A" />
          <output id="studio-transition-hold-value">1.00 s</output>
          <label class="studio-field-label" for="studio-transition-blend">Blend time</label>
          <input id="studio-transition-blend" type="range" min="0" max="1" step=".05" value=".25" aria-label="Blend seconds from A to B" />
          <output id="studio-transition-blend-value">0.25 s</output>
          <label class="studio-switch"><input type="checkbox" id="studio-transition-repeat" /> Repeat A → B</label>
          <div class="studio-action-pair">
            <button id="studio-transition-run" type="button">Play A → B</button>
            <button id="studio-transition-stop" type="button" disabled>Stop</button>
          </div>
        </fieldset>

        <details class="studio-dev-drawer" id="studio-dev-drawer">
          <summary>Developer tools</summary>
          <label class="studio-switch"><input type="checkbox" id="studio-dev-show" /> Show procedural reference poses and source-frame checks</label>
          <p>Diagnostic views open in a new tab:</p>
          <ul>
            <li><a href="?dev" target="_blank" rel="noopener">Studio with developer options</a></li>
            <li><a href="?pose-forensics" target="_blank" rel="noopener">Pose forensics capture</a></li>
            <li><a href="?all-directional-clips" target="_blank" rel="noopener">Every directional clip as its own entry</a></li>
          </ul>
        </details>
      </div>
      <div id="studio-inspection-panel" class="studio-extra-panel" hidden>
        <p>These optional tools reveal the structure beneath the character. Turn them off to return to a clean preview.</p>
        <label class="studio-switch"><input type="checkbox" id="studio-inspect-skeleton"/> Skeleton</label>
        <label class="studio-switch"><input type="checkbox" id="studio-inspect-wireframe"/> Surface wireframe</label>
        <label class="studio-switch"><input type="checkbox" id="studio-inspect-joints"/> Joint markers</label>
        <p class="studio-inspection-note">Pose and inspection are previews only. They do not change your character's shape.</p>
      </div>
      <div id="studio-animal-panel" class="studio-extra-panel" hidden></div>
      <div id="studio-editor" hidden></div>
      <div id="studio-generate-editor" hidden></div>
      <div class="studio-inspector-foot"><span class="gold-star" aria-hidden="true">✧</span> A closer look at your next character.</div>
    </aside>
  </div>
</main>`;

const nav=host.querySelector<HTMLElement>(".studio-nav")!;
const poseLink=nav.querySelector<HTMLElement>('[data-section="pose"]')!;
const moduleIcons:Record<string,string>={body:"♧",face:"◉",appearance:"✦"};
for(const module of availableStudioModules()){
  const button=document.createElement("button");
  button.type="button";
  button.dataset.section=module.id;
  const icon=document.createElement("span");
  icon.setAttribute("aria-hidden","true");
  icon.textContent=moduleIcons[module.id]??"✧";
  button.append(icon,document.createTextNode(" "+module.label));
  nav.insertBefore(button,poseLink);
}
const element=<T extends HTMLElement>(selector:string):T=>{
  const result=host.querySelector<T>(selector);
  if(!result)throw new Error("A required Studio control was not found");
  return result;
};
const loading=element<HTMLElement>("#studio-loading");
const failure=element<HTMLElement>("#studio-error");
const message=element<HTMLElement>("#studio-error-message");
const editStatus=document.createElement("div");
editStatus.id="studio-edit-status";editStatus.className="studio-visual-status";
element("#studio-viewport").after(editStatus);
let lastGripFailure:StudioGripFailureReport|undefined;
const copyGripReport=document.createElement("button");
copyGripReport.id="studio-copy-grip-failure";
copyGripReport.type="button";
copyGripReport.textContent="Copy grip issue details";
copyGripReport.hidden=true;
copyGripReport.className="studio-copy-grip-failure";
copyGripReport.setAttribute("aria-label","Copy failed grip diagnostic report");
editStatus.after(copyGripReport);
copyGripReport.addEventListener("click",()=>{
  if(!lastGripFailure)return;
  const content=serializeStudioGripFailure(lastGripFailure);
  void navigator.clipboard.writeText(content).then(()=>{
    copyGripReport.textContent="Grip issue details copied";
  }).catch(()=>{
    copyGripReport.textContent="Copy unavailable · see browser console";
  });
});
/** The clip being fetched for the base list (undefined when none). Declared
 * before the viewport, whose state callback reads it. */
let animationPending:string|null|undefined;
/** The Animals section replaces the character preview while it is open. */
let animalsOpen=false;
const viewport=createStudioViewport(element("#studio-viewport"),()=>{
  loading.hidden=true;failure.hidden=true;
  document.documentElement.dataset.studioReady="true";
},reason=>{
  loading.hidden=true;failure.hidden=false;message.textContent=reason;
  document.documentElement.dataset.studioReady="false";
},reason=>{editStatus.textContent=reason;},area=>{
  focusArea.value=area;
  focused=true;
  element<HTMLButtonElement>("#studio-return-focus").disabled=false;
  setPressed("view","");
},report=>{
  lastGripFailure=report;
  copyGripReport.hidden=!report;
  copyGripReport.textContent="Copy grip issue details";
  if(report)console.warn("[Trilok Studio Grip Failure]",serializeStudioGripFailure(report));
},state=>syncAnimation(state));
const undoButton=element<HTMLButtonElement>("#studio-undo");
const redoButton=element<HTMLButtonElement>("#studio-redo");
const startOverButton=element<HTMLButtonElement>("#studio-start-over");
const focusArea=element<HTMLSelectElement>("#studio-focus-area");
const animationSelect=element<HTMLSelectElement>("#studio-animation-select");
const movementSettings=element<HTMLElement>("#studio-movement-settings");
const movementDirection=element<HTMLSelectElement>("#studio-movement-direction");
const movementSpeed=element<HTMLInputElement>("#studio-movement-speed");
const movementSpeedValue=element<HTMLOutputElement>("#studio-movement-speed-value");
function movementPaceLabel(speed:number,direction:string):string {
  return direction.startsWith("turn-")?"One-shot turn":
    speed<.05?"Standing":speed<=.32?"Walking":speed<=.65?"Jogging":"Sprinting";
}
movementDirection.addEventListener("change",()=>{
  const selected=movementDirection.value;
  // The source set has no backward sprint; never disguise running as sprint.
  // Keep the requested slider value available for directions that support it.
  const prior=movementDirection.dataset.previous??"forward";
  try{
    if(selected.startsWith("backward") &&
      Number(movementSpeed.value)>.65){
      viewport.setMovementPreviewSpeed(.65);
      movementSpeed.value=".65";
    }
    viewport.setMovementPreviewDirection(selected as
      Parameters<typeof viewport.setMovementPreviewDirection>[0]);
    movementDirection.dataset.previous=selected;
    movementSpeed.disabled=selected.startsWith("turn-");
    movementSpeedValue.textContent=movementPaceLabel(Number(movementSpeed.value),selected);
  }catch(error){
    console.error("Unsupported authored movement",error);
    movementDirection.value=prior;
    movementSpeed.disabled=prior.startsWith("turn-");
  }
});
movementSpeed.addEventListener("input",()=>{
  const requested=Number(movementSpeed.value);
  const direction=movementDirection.value;
  // No backward-sprint source in the approved 27-clip inventory.
  const speed=direction.startsWith("backward")?
    Math.min(.65,requested):requested;
  try{
    viewport.setMovementPreviewSpeed(speed);
    movementSpeed.value=String(speed);
    movementSpeedValue.textContent=movementPaceLabel(speed,direction);
  }catch(error){
    console.error("Unsupported authored movement",error);
  }
});
// Procedural references and source-frame checks are developer tools: kept for
// diagnosis and e2e coverage, hidden from the normal menu unless ?dev is set.
const STUDIO_DEV_TOOLS=new URLSearchParams(location.search).has("dev");
if(!STUDIO_DEV_TOOLS)for(const node of document.querySelectorAll<HTMLElement>("[data-dev-tool]"))
  node.hidden=true;
const upperMode=element<HTMLSelectElement>("#studio-upper-mode");
const privateUpperSelect=element<HTMLSelectElement>("#studio-private-upper-clip");
function populateCombatClips():void {
  const selected=privateUpperSelect.value;
  privateUpperSelect.replaceChildren(new Option("Choose an authored combat animation",""));
  for(const [id,label] of availableCombatHoldPresets)
    privateUpperSelect.add(new Option(label,id));
  privateUpperSelect.value=selected&&availableCombatHoldPresets.some(p=>
    p[0]===selected)?selected:"";
}
populateCombatClips();
let selectingAuthoredEquipment=false;
if(privateUpperSelect){
  privateUpperSelect.addEventListener("change",()=>{
    try{
      const selected=availableCombatHoldPresets.find(x=>x[0]===privateUpperSelect.value);
      if(selected){
        // Preserve deliberate casting, throwing, carry and alternate clip selection.
        selectingAuthoredEquipment=true;
        try{
          // Only rebuild the equipment/contact rig when the equipment actually
          // changes. Re-dispatching an unchanged value can reset the active
          // source animation while the user is selecting another Kevin clip.
          if(swordSelect.value!==selected[2]){
            swordSelect.value=selected[2];
            swordSelect.dispatchEvent(new Event("change"));
          }
        }finally{selectingAuthoredEquipment=false;}
        // Match the bow frame to the clip's stage before the clip is layered.
        const bowStage=COMBAT_ARCHERY_STATE[selected[0]];
        const stageSelect=document.querySelector<HTMLSelectElement>("#studio-archery-state");
        if(bowStage&&stageSelect&&stageSelect.value!==bowStage){
          // Bodies that cannot reach full draw step down to a nocked or
          // resting bow rather than losing the bow entirely.
          stageSelect.value=viewport.setAuthoredBowStage(bowStage);
        }
        // A static pose has no animation clock. Start the bundled idle
        // source immediately so the Kevin upper-body clip is visible without
        // importing files, selecting a second animation or loading a new rig.
        // A full-body action owns every joint, so a stance needs the idle base.
        if(!animationSelect.value||isFullBodyStudioAnimation(animationSelect.value)){
          animationSelect.value="human-idle";viewport.selectAnimation("human-idle");
        }
        // setPrivateUpperClip owns the authored-mode transition. Do not
        // rebuild the active animation a second time after installing its sampler.
        viewport.setPrivateUpperClip(selected[0]);
        upperMode.value="authored";
      }else{
        viewport.setPrivateUpperClip(null);
        upperMode.value="equipment";
      }
      updateSceneLabel();
    }catch(error){
      console.error("Combat animation unavailable",error);
      privateUpperSelect.value="";
      updateSceneLabel();
    }
  });
}
const upperWeight=element<HTMLInputElement>("#studio-upper-weight");
const upperWeightValue=element<HTMLOutputElement>("#studio-upper-weight-value");
upperMode.addEventListener("change",()=>{
  try{viewport.setUpperBodyMode(upperMode.value as Parameters<typeof viewport.setUpperBodyMode>[0]);}
  catch(error){console.error("Invalid upper-body pose",error);upperMode.value="equipment";}
});
upperWeight.addEventListener("input",()=>{
  const weight=Number(upperWeight.value);
  viewport.setUpperBodyWeight(weight);
  upperWeightValue.textContent=Math.round(weight*100)+"%";
});
const animationTime=element<HTMLInputElement>("#studio-animation-time");
const animationPlay=element<HTMLButtonElement>("#studio-animation-play");
const animationReset=element<HTMLButtonElement>("#studio-animation-reset");
const animationBack=element<HTMLButtonElement>("#studio-animation-back");
const animationNext=element<HTMLButtonElement>("#studio-animation-next");
const animationStatic=element<HTMLButtonElement>("#studio-animation-static");
const animationClock=element<HTMLOutputElement>("#studio-animation-clock");
const animationSpeed=element<HTMLSelectElement>("#studio-animation-speed");
const animationLoop=element<HTMLInputElement>("#studio-animation-loop");
const animationMarkers=element<HTMLDivElement>("#studio-animation-markers");
for(const clip of STUDIO_ANIMATIONS)animationSelect.add(new Option(clip.label,clip.id));
/** One header label for the visible preview: the stance clip when one is
 * layered, otherwise the moving base, otherwise the static pose. It looks
 * controls up lazily because the viewport can report state during setup. */
function updateSceneLabel():void {
  // The Animals section labels its own preview.
  if(animalsOpen)return;
  const label=document.querySelector<HTMLElement>("#studio-scene-label");
  if(!label)return;
  const picked=(id:string):string=>{
    const select=document.querySelector<HTMLSelectElement>(id);
    return select&&select.value?select.selectedOptions[0]?.textContent?.trim()??"":"";
  };
  const pose=document.querySelector<HTMLSelectElement>("#studio-pose-select")?.value;
  // A full-body clip owns the whole body: no stance plays over it.
  const base=document.querySelector<HTMLSelectElement>("#studio-animation-select")?.value??"";
  const fullBody=!!base&&isFullBodyStudioAnimation(base);
  const text=(fullBody?"":picked("#studio-private-upper-clip"))||picked("#studio-animation-select")||
    (pose&&Object.hasOwn(STUDIO_POSES,pose)?STUDIO_POSES[pose as StudioPose]:STUDIO_POSES.neutral);
  label.textContent="Human · "+text;
}
function syncAnimation(state:StudioAnimationState|undefined):void {
  const active=!!state;
  // While an on-demand clip is loading, keep the user's choice in the list:
  // the playing clip's state updates would otherwise put the old one back
  // and the load would look stale and be dropped.
  if(animationPending===undefined)animationSelect.value=state?.clipId??"";
  movementSettings.hidden=state?.clipId!=="locomotion-preview";
  for(const control of [animationTime,animationPlay,animationReset,animationBack,animationNext,animationStatic])
    control.disabled=!active;
  animationTime.max=String(state?.durationSeconds??1);
  animationTime.value=String(state?.timeSeconds??0);
  animationClock.textContent=(state?.timeSeconds??0).toFixed(2)+" / "+
    (state?.durationSeconds??0).toFixed(2)+" s";
  renderTimelineMarkers(animationMarkers,state?studioClipEvents(state.clipId):[],
    state?.durationSeconds??0,seconds=>viewport.seekAnimation(seconds));
  animationPlay.textContent=state?.playing?"Pause":"Play";
  animationPlay.setAttribute("aria-label",state?.playing?"Pause animation":"Play animation");
  if(state){
    animationSpeed.value=String(state.speed);
    animationLoop.checked=state.loop;
  }
  if(animationSelect.dataset.labelled!==animationSelect.value){
    animationSelect.dataset.labelled=animationSelect.value;
    updateSceneLabel();
  }
}
animationSelect.addEventListener("change",async()=>{
  const requested=animationSelect.value||null;
  animationPending=requested;
  try{
    // Do not preload 4.54MB of approved directional poses on Studio startup.
    // Demand-load only when the user enters the locomotion mixer.
    if(requested==="locomotion-preview"){
      const {installDirectionalLocomotion}=await import("./StudioDirectionalLocomotion");
      installDirectionalLocomotion();
    }
    // Pack clips are fetched on first use.
    await ensureStudioAnimation(requested);
    // An asynchronous import must not restore a stale user selection.
    if(animationPending!==requested)return;
    animationPending=undefined;
    viewport.selectAnimation(requested);
    // Checks wait for this: on-demand clips arrive after the change event.
    animationSelect.dataset.loaded=requested??"";
  }catch(error){
    if(animationPending===requested)animationPending=undefined;
    console.error("Studio animation unavailable",error);
    viewport.selectAnimation(null);
  }
});
animationPlay.addEventListener("click",()=>viewport.playAnimation(animationPlay.textContent==="Play"));
animationTime.addEventListener("input",()=>viewport.seekAnimation(Number(animationTime.value)));
animationReset.addEventListener("click",()=>viewport.resetAnimation());
animationBack.addEventListener("click",()=>viewport.stepAnimation(-1));
animationNext.addEventListener("click",()=>viewport.stepAnimation(1));
animationStatic.addEventListener("click",()=>viewport.selectAnimation(null));
animationSpeed.addEventListener("change",()=>viewport.setAnimationSpeed(Number(animationSpeed.value)));
animationLoop.addEventListener("change",()=>viewport.setAnimationLoop(animationLoop.checked));
const poseWorkspace=installPoseWorkspace(host,viewport,()=>animationPlay.textContent==="Pause");
const poseSelect=element<HTMLSelectElement>("#studio-pose-select");
const expressionSelect=element<HTMLSelectElement>("#studio-expression-select");
const swordSelect=element<HTMLSelectElement>("#studio-sword-hand");
const swordFocus=element<HTMLButtonElement>("#studio-sword-focus");
const shieldFocus=element<HTMLButtonElement>("#studio-shield-focus");
const shieldPose=element<HTMLElement>("#studio-shield-pose");
const archeryPose=element<HTMLElement>("#studio-archery-pose");
const archeryState=element<HTMLSelectElement>("#studio-archery-state");
const archeryDraw=element<HTMLInputElement>("#studio-archery-draw");
const bowProfile=element<HTMLSelectElement>("#studio-bow-profile");
bowProfile.addEventListener("change",()=>{
  if(Object.hasOwn(BOW_PROFILES,bowProfile.value))
    viewport.setBowProfile(bowProfile.value as BowProfile);
});
const bowTilt=element<HTMLSelectElement>("#studio-bow-tilt");
const initialTilt=new URLSearchParams(location.search).get("bow-tilt");
if(initialTilt==="traditional"||initialTilt==="upright")bowTilt.value=initialTilt;
bowTilt.addEventListener("change",()=>{
  const v=bowTilt.value;
  if(v==="animated"||v==="traditional"||v==="upright")viewport.setBowTiltStyle(v);
});
archeryState.addEventListener("change",()=>{
  if(Object.hasOwn(ARCHERY_STATES,archeryState.value))
    viewport.setArcheryState(archeryState.value as ArcheryState);
});
archeryDraw.addEventListener("input",()=>{
  viewport.setArcheryDraw(Number(archeryDraw.value)/100);
});
const shieldTypeSelect=element<HTMLSelectElement>("#studio-shield-type");
shieldTypeSelect.addEventListener("change",()=>{
  if(shieldTypeSelect.value==="round"||shieldTypeSelect.value==="strapped")
    viewport.setShieldType(shieldTypeSelect.value);
});
const shieldStance=element<HTMLSelectElement>("#studio-shield-stance");
shieldStance.addEventListener("change",()=>{
  viewport.setShieldStance(shieldStance.value as ShieldStance);
});
swordFocus.disabled=true;
const meleePanel=element<HTMLDivElement>("#studio-melee-loadout");
const meleeWeapon=element<HTMLSelectElement>("#studio-melee-weapon");
const meleeHand=element<HTMLSelectElement>("#studio-melee-hand");
const meleeShield=element<HTMLSelectElement>("#studio-melee-shield");
const applyMeleeLoadout=():void=>{
  if(swordSelect.value!=="melee")return;
  viewport.setMeleeLoadout({weapon:meleeWeapon.value as StudioMeleeLoadout["weapon"],
    hand:meleeHand.value as "right"|"left",shield:meleeShield.value as StudioMeleeLoadout["shield"]});
};
for(const control of [meleeWeapon,meleeHand,meleeShield])control.addEventListener("change",applyMeleeLoadout);
swordSelect.addEventListener("change",()=>{
  // A melee loadout fits any clip: any melee prop (or none) in either hand,
  // and a shield on the other arm. It is not a C5 grip either.
  meleePanel.hidden=swordSelect.value!=="melee";
  if(swordSelect.value==="melee"){
    applyMeleeLoadout();
    // Same as a weapon choice: the viewport shows the held weapon's layer.
    upperMode.value="equipment";
    swordFocus.disabled=true;
    shieldPose.hidden=true;shieldFocus.hidden=true;archeryPose.hidden=true;
    return;
  }
  viewport.setMeleeLoadout(undefined);
  // Held throwing weapons ride the hand as the throw clips hold them; they
  // are not a C5 grip, so none of the weapon panels apply.
  if(STUDIO_THROWING_ITEMS.includes(swordSelect.value as StudioThrowingItem)){
    viewport.setThrowingItem(swordSelect.value as StudioThrowingItem);
    swordFocus.disabled=true;
    shieldPose.hidden=true;shieldFocus.hidden=true;archeryPose.hidden=true;
    return;
  }
  if(swordSelect.value==="none")viewport.setThrowingItem(undefined);
  const hand=swordSelect.value as EquipmentChoice;
  if(!["none","left","right","longsword-left","longsword-right",
    "staff-left","staff-right","sword-shield-left","sword-shield-right",
    "bow-left","bow-right","throwing-right"].includes(hand))return;
  viewport.setEquipment(hand);
  // The viewport switches to contact-safe equipment mode on equip; keep
  // the visible selector truthful if the user was viewing free-hand poses.
  if(hand!=="none")upperMode.value="equipment";
  swordFocus.disabled=hand==="none";
  const dual=isSwordShieldEquipment(hand);
  shieldPose.hidden=!dual;shieldFocus.hidden=!dual;
  archeryPose.hidden=!isBowEquipment(hand);
  // Prefer available source-authored poses, never silently mirror an
  // unvalidated right-handed source into left-handed equipment.
  if(!selectingAuthoredEquipment){
    const preferred=preferredCombatHoldPreset(hand);
    const nextClip=preferred?.[0]??"";
    if(preferred||privateUpperSelect.value!==nextClip){
      privateUpperSelect.value=nextClip;
      privateUpperSelect.dispatchEvent(new Event("change"));
    }
  }
});
const throwMode=element<HTMLSelectElement>("#studio-throw-mode");
const throwTargetRow=element<HTMLDivElement>("#studio-throw-target-row");
const throwTarget=element<HTMLInputElement>("#studio-throw-target");
const throwTargetValue=element<HTMLOutputElement>("#studio-throw-target-value");
const throwTargetQuery=Number(new URLSearchParams(location.search).get("throw-target"));
if(throwTargetQuery>=3&&throwTargetQuery<=40){
  throwMode.value="target";throwTarget.value=String(throwTargetQuery);
}
const showThrowTarget=():void=>{
  throwTargetRow.hidden=throwMode.value!=="target";
  throwTargetValue.value=throwTarget.value+" m";
};
showThrowTarget();
const applyThrowTarget=():void=>{
  showThrowTarget();
  viewport.setThrowTarget(throwMode.value==="target"?Number(throwTarget.value):null);
};
throwMode.addEventListener("change",applyThrowTarget);
throwTarget.addEventListener("input",applyThrowTarget);
shieldFocus.addEventListener("click",()=>{
  const mode=swordSelect.value as EquipmentChoice;
  if(!isSwordShieldEquipment(mode))return;
  const area=(shieldHand(mode.endsWith("right")?"right":"left")+"-hand") as StudioFocus;
  focusArea.value=area;
  if(viewport.focus(area)){
    focused=true;
    element<HTMLButtonElement>("#studio-return-focus").disabled=false;
    setPressed("view","");
  }
});
swordFocus.addEventListener("click",()=>{
  const hand=primaryHand(swordSelect.value as EquipmentChoice);
  if(!hand)return;
  const area=(hand+"-hand") as StudioFocus;
  focusArea.value=area;
  if(viewport.focus(area)){
    focused=true;
    element<HTMLButtonElement>("#studio-return-focus").disabled=false;
    setPressed("view","");
  }
});
function addOptions(select:HTMLSelectElement,items:Readonly<Record<string,
  {readonly label:string}|string>>):void {
  for(const [id,entry] of Object.entries(items))
    select.add(new Option(typeof entry==="string"?entry:entry.label,id));
}
addOptions(focusArea,STUDIO_FOCUS);
addOptions(poseSelect,STUDIO_POSES);
addOptions(expressionSelect,STUDIO_EXPRESSIONS);
let focused=false;
function clearFocus():void {
  focused=false;
  element<HTMLButtonElement>("#studio-return-focus").disabled=true;
}
element<HTMLButtonElement>("#studio-focus").addEventListener("click",()=>{
  const area=focusArea.value as StudioFocus;
  if(!Object.hasOwn(STUDIO_FOCUS,area))return;
  if(viewport.focus(area)){
    focused=true;
    element<HTMLButtonElement>("#studio-return-focus").disabled=false;
    setPressed("view","");
  }
});
element<HTMLButtonElement>("#studio-return-focus").addEventListener("click",()=>{
  if(!focused)return;
  viewport.returnFromFocus();clearFocus();
});
element<HTMLInputElement>("#studio-orthographic").addEventListener("change",event=>{
  viewport.setOrthographic((event.currentTarget as HTMLInputElement).checked);
});
poseSelect.addEventListener("change",()=>{
  const id=poseSelect.value as StudioPose;
  if(!Object.hasOwn(STUDIO_POSES,id))return;
  viewport.setPose(id);
  updateSceneLabel();
});
expressionSelect.addEventListener("change",()=>{
  const id=expressionSelect.value as StudioExpression;
  if(!Object.hasOwn(STUDIO_EXPRESSIONS,id))return;
  const previous=expressionSelect.dataset.applied??"neutral";
  expressionSelect.disabled=true;
  void viewport.setExpression(id).then(ok=>{
    if(!ok)expressionSelect.value=previous;
    else expressionSelect.dataset.applied=id;
  }).finally(()=>{expressionSelect.disabled=false;});
});
const inspectionKeys=["skeleton","wireframe","joints"] as const;
function syncInspection():void {
  const next={skeleton:false,wireframe:false,joints:false};
  for(const key of inspectionKeys)
    next[key]=element<HTMLInputElement>("#studio-inspect-"+key).checked;
  viewport.setInspection(next);
}
for(const key of inspectionKeys)
  element<HTMLInputElement>("#studio-inspect-"+key)
    .addEventListener("change",syncInspection);
let generatorPanel:StudioGeneratorPanel|undefined;
const morphEditor=createStudioMorphEditor(element("#studio-editor"),
  recipe=>viewport.applyRecipe(recipe),status=>{
    undoButton.disabled=!status.canUndo;
    redoButton.disabled=!status.canRedo;
    startOverButton.disabled=!status.changed;
    generatorPanel?.sync(status.recipe);
  });
generatorPanel=createStudioGeneratorPanel(element("#studio-generate-editor"),
  options=>morphEditor.generate(options));
generatorPanel.sync(morphEditor.status().recipe);
undoButton.addEventListener("click",()=>morphEditor.undo());
redoButton.addEventListener("click",()=>morphEditor.redo());
startOverButton.addEventListener("click",()=>{
  if(morphEditor.status().changed&&
    window.confirm("Restore the original character? You can undo this change.")){
    morphEditor.resetAll();
  }
});
function keyboardHistory(event:KeyboardEvent):void {
  // Never edit the character while it is out of sight.
  if(animalsOpen||!(event.ctrlKey||event.metaKey)||event.altKey||event.isComposing)return;
  const target=event.target;
  if(target instanceof HTMLTextAreaElement||target instanceof HTMLInputElement&&
      target.type!=="range"||target instanceof HTMLElement&&target.isContentEditable)return;
  const key=event.key.toLowerCase();
  if(key==="z"){
    event.preventDefault();
    if(event.shiftKey)morphEditor.redo();
    else morphEditor.undo();
  }else if(key==="y"){
    event.preventDefault();morphEditor.redo();
  }
}
window.addEventListener("keydown",keyboardHistory);
element<HTMLButtonElement>("#studio-retry").addEventListener("click",()=>{
  failure.hidden=true;loading.hidden=false;
  void viewport.load();
});
element<HTMLButtonElement>("#studio-reset").addEventListener("click",()=>{
  viewport.resetView();clearFocus();
  setPressed("view","three-quarter");
});
function setPressed(attribute:"view"|"light",value:string):void {
  host?.querySelectorAll<HTMLButtonElement>("[data-"+attribute+"]").forEach(button=>
    button.setAttribute("aria-pressed",String(button.dataset[attribute]===value)));
}
host.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(button=>
  button.addEventListener("click",()=>{
    const view=button.dataset.view as StudioView;
    if(!Object.hasOwn(STUDIO_VIEWS,view))return;
    viewport.setView(view);setPressed("view",view);
  }));
host.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(button=>
  button.addEventListener("click",()=>{
    const light=button.dataset.light as StudioLight;
    if(!Object.hasOwn(STUDIO_LIGHTS,light))return;
    viewport.setLight(light);setPressed("light",light);
  }));
let animalPanel:StudioAnimalPanel|undefined;
let animalPanelImport:Promise<void>|undefined;
let resumeCharacterAnimation=false;
function setAnimalsOpen(open:boolean):void {
  if(open===animalsOpen)return;
  animalsOpen=open;
  element("#studio-viewport").hidden=open;
  element("#studio-animal-stage").hidden=!open;
  element("#studio-animal-panel").hidden=!open;
  element(".studio-edit-actions").hidden=open;
  element(".studio-stage").classList.toggle("studio-stage-animals",open);
  element("#studio-stage-note").textContent=open?"ANIMAL PREVIEW":"CHARACTER PREVIEW";
  if(!open){
    animalPanel?.close();
    if(resumeCharacterAnimation)viewport.playAnimation(true);
    resumeCharacterAnimation=false;
    updateSceneLabel();
    return;
  }
  resumeCharacterAnimation=animationPlay.textContent==="Pause";
  if(resumeCharacterAnimation)viewport.playAnimation(false);
  // Animal code and models are fetched on first use.
  animalPanelImport??=import("./StudioAnimalPanel").then(({createStudioAnimalPanel})=>{
    animalPanel=createStudioAnimalPanel(element("#studio-animal-panel"),
      element("#studio-animal-stage"),label=>{element("#studio-scene-label").textContent=label;});
  });
  void animalPanelImport.then(()=>{
    if(!animalsOpen)return;
    animalPanel?.open((host!.querySelector<HTMLElement>('[data-light][aria-pressed="true"]')
      ?.dataset.light??"daylight") as StudioLight);
  }).catch(error=>{
    animalPanelImport=undefined;
    console.error("Animals section unavailable",error);
    element("#studio-animal-panel").textContent=
      "Animals could not be opened. Check your connection, then open this section again.";
  });
}
const sections={
  character:{context:"YOUR CHARACTER",title:"Meet your character",
    description:"A human foundation ready to explore. Rotate and zoom to examine the silhouette, face, and proportions."},
  body:{context:"SCULPT THE BODY",title:"Shape the silhouette",
    description:"Explore human proportions, age and build. Choose an area for finer shaping."},
  face:{context:"SCULPT THE FACE",title:"Shape the face",
    description:"Refine facial anatomy and expressions with precise independent controls."},
  appearance:{context:"PERSONALIZE APPEARANCE",title:"Skin & surface",
    description:"Choose a tone and finish, and see the change directly on your character."},
  pose:{context:"STRIKE A POSE",title:"See your character in motion",
    description:"Explore natural movements and expressions. Your character design remains unchanged."},
  generate:{context:"MAKE IT YOUR OWN",title:"Create a new character",
    description:"One click creates a completely new human with randomly different features, build and appearance."},
  animals:{context:"BEASTS OF WAR",title:"Meet the animals",
    description:"Mounts and war animals at real scale. Filter their movements by ride, battle or war."},
  inspection:{context:"A CLOSER LOOK",title:"Inspect the anatomy",
    description:"Reveal the skeleton, joint locations, and underlying surface only when you need them."},
  view:{context:"THE VIEW",title:"Find your angle",
    description:"Double-tap a body part to focus. Camera angles keep that area in view until you choose Previous view or Reset view."},
} as const;
host.querySelectorAll<HTMLButtonElement>("[data-section]").forEach(button=>
  button.addEventListener("click",()=>{
    const id=button.dataset.section as keyof typeof sections;
    if(!Object.hasOwn(sections,id))return;
    for(const item of host.querySelectorAll<HTMLButtonElement>("[data-section]")){
      if(item===button)item.setAttribute("aria-current","page");
      else item.removeAttribute("aria-current");
    }
    const editing=id==="body"||id==="face"||id==="appearance";
    element("#studio-editor").hidden=!editing;
    element(".studio-settings").hidden=editing||id==="pose"||id==="inspection"||id==="generate"||id==="animals";
    element("#studio-pose-panel").hidden=id!=="pose";
    poseWorkspace.setSectionVisible(id==="pose");
    element("#studio-inspection-panel").hidden=id!=="inspection";
    element("#studio-generate-editor").hidden=id!=="generate";
    setAnimalsOpen(id==="animals");
    if(editing)morphEditor.show(id);
    element("#studio-context").textContent=sections[id].context;
    element("#studio-title").textContent=sections[id].title;
    element("#studio-description").textContent=sections[id].description;
  }));
void viewport.load();
window.addEventListener("pagehide",()=>{
  window.removeEventListener("keydown",keyboardHistory);
  animalPanel?.dispose();generatorPanel?.dispose();morphEditor.dispose();poseWorkspace.dispose();viewport.dispose();
},{once:true});

}
void bootstrapStudio().catch(error=>{
  console.error("Studio animation review initialization failed",error);
  const host=document.querySelector<HTMLElement>("#studio-app");
  if(host)host.textContent="Unable to initialize Character Studio animation review.";
});
