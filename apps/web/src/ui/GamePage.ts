import {compactBuildLabel, formatBuildReport} from "../build-info";
import type {BuildIdentity} from "../build-info";

/** The game's page: puts it up, and finds the parts the fight writes to. */
export function mountGamePage(buildIdentity:BuildIdentity){
  const host = document.querySelector<HTMLDivElement>("#app");
  if (!host) throw new Error("Missing application element.");
  host.innerHTML = [
    '<main class="game"><div id="viewport" class="viewport"></div><div class="vignette"></div>',
    '<header class="top"><div class="brand-stack"><div class="brand">✦ <strong>TRILOK</strong><span id="playable-version"></span></div>',
    '<div class="header-links"><details class="build-picker"><summary id="build-summary" aria-label="Show build version and commit details"></summary>',
    '<div class="build-popover"><div class="build-field"><b>PLAYABLE</b><span id="build-playable"></span></div>',
    '<div class="build-field"><b>COMBAT CORE</b><span id="build-core"></span></div>',
    '<div class="build-field"><b>CHANNEL</b><span id="build-channel"></span></div>',
    '<div class="build-field"><b>COMMIT</b><code id="build-commit"></code></div>',
    '<div class="build-field"><b>BUILT (UTC)</b><span id="build-time"></span></div>',
    '<div class="build-field"><b>BUILD ID</b><code id="build-id"></code></div>',
    '<div class="build-actions"><button type="button" id="copy-build">COPY DETAILS</button><a href="/build-info.json" target="_blank" rel="noopener noreferrer">MANIFEST</a></div>',
    '</div></details><a id="character-studio-link" class="lab-link" href="/studio/" aria-label="Open Character Studio">✦ CHARACTER STUDIO</a></div></div>',
    '<div class="tools"><span id="fps">— FPS</span><button id="quality" type="button" aria-label="Toggle graphics quality">⚙ HIGH</button>',
    '<button id="combat-log" type="button" aria-label="Download the combat event log (Shift+L)" title="Download the combat event log (Shift+L)">LOG</button>',
    '<button id="audio" aria-label="Toggle sound">♫</button></div></header>',
    '<div class="location">ARANYA · THE FORGOTTEN SHRINE</div>',
    '<section class="enemy"><div>RAKSHASA <small>THE GUARDIAN · HFSM + UTILITY AI</small></div><div id="boss-phase-name" class="boss-phase-name" role="status">PHASE I · SENTINEL</div><div class="bar"><span id="enemy-bar"></span></div><div class="stamina-track" title="Stamina (temporary)"><span id="enemy-stamina"></span></div><p id="enemy-hp"></p><p id="enemy-energy"></p><p id="enemy-weapon"></p><p id="enemy-intent"></p><p id="enemy-wounds"></p></section>',
    '<section id="boss-transition" class="boss-transition" role="status" aria-live="assertive" aria-atomic="true" hidden><small id="boss-transition-index">PHASE II</small><b id="boss-transition-name">VEIL OF DECEIT</b><p id="boss-transition-subtitle"></p></section>',
    '<div id="feedback" class="feedback" role="status" aria-live="polite"></div>',
    '<section class="command-panel" aria-label="Combat command deck">',
    '<div class="command-heading"><span class="command-ornament">✦</span><div><b>CHOOSE YOUR INTENT</b><small>THE WARRIOR’S DECREE</small></div><span class="command-key">Q · CYCLE</span></div>',
    '<div id="move-deck" class="move-deck" role="group" aria-label="Strike goals"></div>',
    '<div id="aim-controls" class="aim-controls"><span id="aim-instructions">MOVE CROSSHAIR · CLICK OR FIRE</span>',
    '<span id="aim-armor-hint" role="status"></span></div><span id="move-hint"></span></section>',
    '<div id="aim-marker" class="aim-marker" aria-hidden="true"><span>⊕</span><small id="aim-marker-label"></small></div>',
    '<footer class="hud"><section class="hero"><div class="sigil">✶</div><div class="hero-info"><strong>TRIAL WARRIOR</strong><small>THE WAYFARER · ARMS <span class="weapon-keys">[1 / 2]</span></small>',
    '<div id="weapon-deck" class="weapon-deck" role="group" aria-label="Equipped arms"></div>',
    '<div class="bar hero-bar"><span id="hero-bar"></span></div><div class="stamina-track" title="Stamina (temporary)"><span id="hero-stamina"></span></div><p id="hero-hp"></p>',
    '<p id="hero-wounds"></p><p id="hero-chain"></p><div class="energy-info"><b id="hero-energy-label">ENERGY</b><span id="actions-left"></span></div>',
    '<div class="energy-track"><span id="hero-energy-bar"></span></div></div></section>',
    '<div class="actions"><button id="attack" class="primary">➶ <span>STRIKE<small>SPACE</small></span></button>',
    '<button id="react">✦ <span>PARRY<small>P</small></span></button>',
    '<button id="dodge">↝ <span>DODGE<small>D</small></span></button>',
    '<button id="stance-toggle">✓ <span><b id="stance-main">STANCE</b><small>E</small></span></button>',
    '<button id="alt-stance">⇄ <span><b id="stance-alt">STANCE</b><small>F</small></span></button>',
    '<button id="restart">↻ <span>RESTART<small>R</small></span></button></div></footer>',
    '<aside class="status"><b id="phase">THE DUEL BEGINS</b><span id="message">Select STRIKE to begin.</span></aside>',
    '<div id="loading" class="loading">✦ <span>ENTERING THE SHRINE</span></div>',
    '<div id="actor-status" class="actor-status" role="status" hidden></div>',
    '<section id="runtime-fault" class="runtime-fault" role="alert" hidden><div class="fault-panel"><b>COMBAT INTERRUPTED</b><p id="fault-description">A recoverable game error occurred.</p><small>The fight is paused to protect combat state. Restart the encounter or copy a local diagnostic report.</small><div class="fault-actions"><button id="fault-restart" type="button">RESTART ENCOUNTER</button><button id="fault-copy" type="button">COPY DIAGNOSTICS</button></div></div></section></main>',
  ].join("");
  function query<T extends HTMLElement>(selector: string): T {
    const result = host!.querySelector<T>(selector);
    if (!result) throw new Error("Missing element " + selector);
    return result;
  }
  query<HTMLElement>("#playable-version").textContent =
    "COMBAT ARENA · V" + buildIdentity.playableVersion;
  query<HTMLElement>("#build-summary").textContent = compactBuildLabel(buildIdentity);
  query<HTMLElement>("#build-playable").textContent = "v" + buildIdentity.playableVersion;
  query<HTMLElement>("#build-core").textContent = "v" + buildIdentity.combatEngineVersion;
  query<HTMLElement>("#build-channel").textContent = buildIdentity.channel;
  query<HTMLElement>("#build-commit").textContent = buildIdentity.commitSha;
  query<HTMLElement>("#build-time").textContent = buildIdentity.builtAtUtc;
  query<HTMLElement>("#build-id").textContent = buildIdentity.buildId;
  const copyBuildButton = query<HTMLButtonElement>("#copy-build");
  copyBuildButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(formatBuildReport(buildIdentity));
      copyBuildButton.textContent = "COPIED";
    } catch {
      copyBuildButton.textContent = "COPY UNAVAILABLE";
    }
  });
  const viewport = query<HTMLDivElement>("#viewport");
  const qualityButton = query<HTMLButtonElement>("#quality");
  const attackButton = query<HTMLButtonElement>("#attack");
  const parryButton = query<HTMLButtonElement>("#react");
  const dodgeButton = query<HTMLButtonElement>("#dodge");
  const moveDeckRoot = query<HTMLElement>("#move-deck");
  const weaponDeckRoot = query<HTMLElement>("#weapon-deck");
  const moveHint = query<HTMLElement>("#move-hint");
  const aimControls = query<HTMLElement>("#aim-controls");
  const aimArmorHint = query<HTMLElement>("#aim-armor-hint");
  const aimMarker = query<HTMLElement>("#aim-marker");
  const aimMarkerLabel = query<HTMLElement>("#aim-marker-label");
  const stanceButton = query<HTMLButtonElement>("#stance-toggle");
  const altStanceButton = query<HTMLButtonElement>("#alt-stance");
  const stanceMainLabel = query<HTMLElement>("#stance-main"), stanceAltLabel = query<HTMLElement>("#stance-alt");
  const heroEnergyBar = query<HTMLElement>("#hero-energy-bar");
  const heroEnergyLabel = query<HTMLElement>("#hero-energy-label");
  const enemyEnergyLabel = query<HTMLElement>("#enemy-energy");
  const enemyWeaponLabel = query<HTMLElement>("#enemy-weapon");
  const enemyWoundsLabel = query<HTMLElement>("#enemy-wounds");
  const heroWoundsLabel = query<HTMLElement>("#hero-wounds");
  const enemyIntentLabel = query<HTMLElement>("#enemy-intent");
  const bossPhaseName=query<HTMLElement>("#boss-phase-name");
  const bossTransition=query<HTMLElement>("#boss-transition");
  const bossTransitionIndex=query<HTMLElement>("#boss-transition-index");
  const bossTransitionName=query<HTMLElement>("#boss-transition-name");
  const bossTransitionSubtitle=query<HTMLElement>("#boss-transition-subtitle");
  const actionsLeftLabel = query<HTMLElement>("#actions-left");
  const restartButton = query<HTMLButtonElement>("#restart");
  const audioButton = query<HTMLButtonElement>("#audio");
  const fpsDisplay = query<HTMLElement>("#fps");
  const phaseDisplay = query<HTMLElement>("#phase");
  const messageDisplay = query<HTMLElement>("#message");
  const heroHp = query<HTMLElement>("#hero-hp");
  const enemyHp = query<HTMLElement>("#enemy-hp");
  const heroBar = query<HTMLElement>("#hero-bar");
  const enemyBar = query<HTMLElement>("#enemy-bar");
  /** B: stamina's readout. Temporary (owner): the body should carry it
   * (breathing, a stoop, slower moves); remove these two once it reads. */
  const staminaBars = {hero: query<HTMLElement>("#hero-stamina"), enemy: query<HTMLElement>("#enemy-stamina")};
  const feedback = query<HTMLElement>("#feedback");
  const heroChain=query<HTMLElement>("#hero-chain");
  const loading = query<HTMLElement>("#loading");
  const loadingText = query<HTMLElement>("#loading span");
  const runtimeFaultPanel = query<HTMLElement>("#runtime-fault");
  const actorStatus = query<HTMLElement>("#actor-status");
  const faultDescription = query<HTMLElement>("#fault-description");
  const faultRestartButton = query<HTMLButtonElement>("#fault-restart");
  const faultCopyButton = query<HTMLButtonElement>("#fault-copy");
  return {host,query,viewport,qualityButton,attackButton,parryButton,dodgeButton,moveDeckRoot,weaponDeckRoot,
    moveHint,aimControls,aimArmorHint,aimMarker,aimMarkerLabel,stanceButton,altStanceButton,stanceMainLabel,
    stanceAltLabel,heroEnergyBar,heroEnergyLabel,enemyEnergyLabel,enemyWeaponLabel,enemyWoundsLabel,
    heroWoundsLabel,enemyIntentLabel,bossPhaseName,bossTransition,bossTransitionIndex,bossTransitionName,
    bossTransitionSubtitle,actionsLeftLabel,restartButton,audioButton,fpsDisplay,phaseDisplay,messageDisplay,
    heroHp,enemyHp,heroBar,enemyBar,staminaBars,feedback,heroChain,loading,loadingText,runtimeFaultPanel,
    actorStatus,faultDescription,faultRestartButton,faultCopyButton};
}
export type GamePage=ReturnType<typeof mountGamePage>;
