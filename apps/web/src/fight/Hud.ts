import {labNow} from "../core/LabClock";
import {meleeIntent, type CombatRead, INTENT_TUNING, STRIKE_GOALS, resolveStrikeGoal} from "@trilok/combat";
import {isReadying} from "../combat/BowReadiness";
import {STANCES} from "../combat/TurnStance";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";

/** What it needs of the rest of the fight. */
export type HudNeeds=Pick<Moves,
  "bossFight"|"bowEquipped"|"energyText"|"facingOffDeg"|"fighterAvailable"|"heldWeaponName"|"heroBeatOpen"|
  "heroCounterOpen"|"heroCounterRising"|"markerShown"|"recovering"|"skinned"|"stanceOf"|"stanceOffer"|
  "standingStrike"|"styleOf">;
/** What the page shows of the fight: health, energy, the moves on offer. */
export function createHud(fight:Fight,moves:HudNeeds){
  const {duel,session,hero,binding,commandDeck,enemy,skinnedActors,legacyMotion,movement,fighters,page,hybrid,director,
    projectiles}=fight;
  /** Phase 3b: the hero's own attack clip still playing out after its blow
   * resolved (the attack's recovery), or a hit/defence recovery. */
  function heroRecoveryLeftMs(now = labNow()): number {
    const attackTail = duel.presentation === "attack" && session.state.pending === null && duel.choreography.running
      ? duel.choreography.remaining(now) : 0;
    const reaction = moves.recovering(hero, now) ? (moves.skinned(hero)?.recoveryUntil ?? now) - now : 0;
    return Math.max(0, (session.state.actors.hero?.readyAtTick ?? 0) - now, attackTail, Number.isFinite(reaction) ? reaction : 0);
  }
  /** Phase 3b: the hero's turn, its last blow resolved, only its recovery
   * left: the next intent may be chosen now. */
  function recoveryChoiceOpen(now = labNow()): boolean {
    if(binding.active||duel.paired)return false;
    return !duel.runtimeFault && (duel.presentation === "choice" || duel.presentation === "attack") && !duel.plans.hero &&
      heroRecoveryLeftMs(now) > 0 && !session.state.pending && !session.state.pendingCounter &&
      session.state.phase === "decision" && (session.continuous || session.state.activeActorId === "hero");
  }
  /** Phase 3b: the hero is only recovering (its turn, nothing else in the
   * way) and the selected melee intent may queue behind that recovery. */
  function queueableIntent(now = labNow()): {intent: NonNullable<ReturnType<typeof meleeIntent>>; leftMs: number; moveId: string} | null {
    if (!recoveryChoiceOpen(now)) return null;
    const move = session.catalog.attacks[commandDeck.selectedMoveId];
    const intent = move?.intent ? meleeIntent(moves.styleOf(hero), move.intent) : undefined;
    const leftMs = heroRecoveryLeftMs(now);
    return intent && intent.available === "now" && leftMs <= intent.queueMs ? {intent, leftMs, moveId: move!.id} : null;
  }
  function decisionFrame(): void {
    const open = isPlayerDecision();
    if (open === duel.decisionOpen) {
      if ((open || recoveryChoiceOpen()) && !duel.heldDraw && labNow() >= duel.nextIntentRefresh) updateMovePicker();
      return;
    }
    duel.decisionOpen = open;
    updateHud();
  }
  function isPlayerDecision(releasing=false): boolean {
    return !duel.runtimeFault && (duel.presentation === "choice" || (session.continuous && (duel.presentation === "enemy_pause" || duel.presentation === "windup" || (releasing && duel.presentation === "reaction")))) &&
      !duel.plans.hero && !moves.recovering(hero) && moves.fighterAvailable("hero") &&
      (session.continuous ? !session.state.pendingCounter && !session.state.pendingProjectile : session.state.activeActorId === "hero");
  }
  function moveDescription(moveId: string): string {
    const move = session.catalog.attacks[moveId]!;
    const cost = session.cost("hero", moveId);
    return (cost ? cost + " EN" : "FREE") + (move.turnPolicy?.freeAction ? " / quick opener" : "");
  }
  /** Use the same domain legality query as the scripted opponent and future AI. */
  function guardIntent(id:"hero"|"enemy"):boolean {
    return duel.controls&&id==="hero"?duel.controls.held("guard")&&!moves.bowEquipped(id):moves.stanceOf(id).guardUp;
  }
  /** Its melee moves on its own body, for either fighter's read: the clip,
   * effort and reach a swing started now would have. */
  function performedStrikes(id: "hero" | "enemy"): NonNullable<CombatRead["strikes"]> {
    const self = id === "hero" ? hero : enemy;
    const out: Record<string, {landsMs: number; reachM: number}> = {};
    if (!skinnedActors || legacyMotion || moves.bowEquipped(id)) return out;
    for (const moveId of session.catalog.equipment[session.state.actors[id]!.equippedId]!.attackMoveIds) {
      const strike = moves.standingStrike(self, moveId);
      if (strike) out[moveId] = strike;
    }
    return out;
  }
  function combatRead(id: "hero" | "enemy", now: number): CombatRead {
    const self = id === "hero" ? hero : enemy, target = self === hero ? enemy : hero;
    const other = id === "hero" ? "enemy" : "hero";
    const line = target.root.position.clone().sub(self.root.position).setY(0).normalize();
    const incoming = session.strike(other);
    // The opponent learns the hit only through its existing perception clock.
    const seen = incoming && (id === "hero" ||
      duel.perceivedHitKey === incoming.startedTick + ":" + incoming.hitIndex);
    return {
      distance: movement.separation(self.root, target.root),
      separatingMps: movement.velocityOf(target.root).sub(movement.velocityOf(self.root)).dot(line),
      facingError: moves.facingOffDeg(self, target.root.position),
      targetFacingError: moves.facingOffDeg(target, self.root.position),
      targetDown: fighters[other].state === "floored", ...(id === "enemy" && duel.advantage?.press ? {finish: duel.advantage.finish} : {}),
      targetRanged: moves.bowEquipped(other), targetWinded: duel.stamina.winded(other), targetGuarded: guardIntent(other),
      stamina: duel.stamina.share(id), guarded: guardIntent(id),
      openingMs: Math.max(0, (session.state.actors[other]?.readyAtTick ?? 0) - now,
        (moves.skinned(target)?.recoveryUntil ?? 0) - now),
      incomingMs: seen ? Math.max(0, incoming.impactTick - now) : null,
      strikes: performedStrikes(id),
    };
  }
  function updateMovePicker(): void {
    const player = session.state.actors.hero!;
    // Phase 3b: the next intent may be chosen during the last action's
    // recovery (it queues), so the deck is open then too.
    const now = labNow(), read = combatRead("hero", now);
    duel.nextIntentRefresh = now + INTENT_TUNING.rethinkMs;
    const available = isPlayerDecision() || recoveryChoiceOpen()
      ? session.legalAttacks("enemy", read.distance, now + heroRecoveryLeftMs(now))
      : [];
    const cost = (id: string) => session.cost("hero", id);
    const choices = STRIKE_GOALS.flatMap(goal => {
      if (goal === "exploit" && moves.bowEquipped("hero")) return [];
      const choice = resolveStrikeGoal(goal, read, session.catalog, available, cost);
      return choice ? [choice] : [];
    });
    commandDeck.update({
      choices, cost,
      catalog: session.catalog,
      equippedId: player.equippedId,
      equipmentIds: player.loadoutIds,
      legalMoveIds: available,
      legalSwitchIds: isPlayerDecision() ? session.legalSwitches("hero") : [],
      canDecide: (isPlayerDecision() || recoveryChoiceOpen()) && !duel.heldDraw,
    });
    const selected = commandDeck.selectedMoveId;
    const move = session.catalog.attacks[selected];
    // Incoming arrows, AI intent changes and reaction cameras do not
    // invalidate an arrow already held. Only explicit interruptions do.
    const canAim = !!duel.heldDraw || (isPlayerDecision() &&
      move?.targeting?.mode === "free_aim" && available.includes(selected));
    duel.aimedMoveChosen = canAim;
    // C6.6 strike gesture: the reticle shows only while a shot is drawn (held).
    page.aimControls.hidden = true;
    page.aimMarker.hidden = !moves.markerShown();
    moves.skinned(hero)?.setAiming(duel.heldDraw !== null || (moves.bowEquipped("hero") && isReadying(duel.bowReady.hero.state(labNow()))));
    if (duel.presentation !== "windup" || duel.heldDraw) {
      if (hybrid?!!duel.heldDraw:canAim) director.setShot("aim");
      else if (isPlayerDecision()) director.setShot("decision");
    }
    const choice = choices.find(c => c.goal === commandDeck.goal);
    page.moveHint.textContent = choice ? choice.reason + " / " + moveDescription(selected) :
      isPlayerDecision() ? "No attack in range" : "Recovering";
    const counterOpen = moves.heroCounterOpen(labNow()) || moves.heroCounterRising(labNow());
    page.attackButton.disabled = !duel.heldDraw && !counterOpen && moves.heroBeatOpen() === null &&
      (!(isPlayerDecision() || queueableIntent()) || !available.includes(selected));
    const action = page.query<HTMLElement>("#attack span");
    if (action.firstChild) action.firstChild.textContent = counterOpen ? "COUNTER" : canAim ? "HOLD · DRAW" : "STRIKE";
  }
  function updateHud(): void {
    const state = session.state;
    const player = state.actors.hero!;
    const opponent = state.actors.enemy!;
    page.heroHp.textContent = player.hp + " / " + player.maxHp + " HP";
    page.enemyHp.textContent = opponent.hp + " / " + opponent.maxHp + " HP";
    page.heroBar.style.width = 100 * player.hp / player.maxHp + "%";
    page.enemyBar.style.width = 100 * opponent.hp / opponent.maxHp + "%";
    page.heroEnergyBar.style.width = 100 * player.resource / player.maxResource + "%";
    page.heroEnergyLabel.textContent = "ENERGY " + moves.energyText(player.resource) + " / " + player.maxResource;
    page.enemyEnergyLabel.textContent = "ENERGY " + moves.energyText(opponent.resource) + " / " + opponent.maxResource;
    page.enemyWeaponLabel.textContent = moves.heldWeaponName(opponent.equippedId);
    const bossPhase=duel.bossPhases.current;
    page.bossPhaseName.textContent="PHASE "+bossPhase.roman+" · "+bossPhase.name;
    page.bossPhaseName.style.display=skinnedActors&&!moves.bossFight()?"none":"";
    page.host.querySelector(".game")?.setAttribute("data-boss-phase",String(bossPhase.id));
    page.bossTransition.hidden=duel.presentation!=="boss_transition";
    const enemyArrows = projectiles.embeddedCountFor("enemy");
    const heroArrows = projectiles.embeddedCountFor("hero");
    page.enemyWoundsLabel.textContent = enemyArrows ? "➶ " + enemyArrows + " ARROWS LODGED" : "";
    page.heroWoundsLabel.textContent = heroArrows ? "➶ " + heroArrows + " ARROWS LODGED" : "";
    page.heroChain.textContent=state.turnBudget.rhythmChain>0 ? "✦ RHYTHM CHAIN ×"+state.turnBudget.rhythmChain : "";
    page.enemyIntentLabel.textContent = "AI · " + duel.enemyIntent;
    page.actionsLeftLabel.hidden = true;
    page.phaseDisplay.textContent = state.phase === "complete" ? state.victorId === "hero" ? "VICTORY" : "DEFEAT"
      : state.threats?.length ? "BOTH STRIKING" : state.pending ? (state.pending.attackerId === "hero" ? "YOUR STRIKE" : "INCOMING") : "THE DUEL";
    page.messageDisplay.textContent = duel.lastMessage;
    // Phase C: the stances are behaviours chosen at any time (no turn ends).
    page.stanceButton.disabled = page.altStanceButton.disabled = session.continuous ? state.phase === "complete" : !isPlayerDecision();
    {
      const [main, alt] = moves.stanceOffer("hero");
      page.stanceMainLabel.textContent = STANCES[main].label.toUpperCase();
      page.stanceAltLabel.textContent = STANCES[alt].label.toUpperCase();
      page.stanceButton.title = STANCES[main].does;
      page.altStanceButton.title = STANCES[alt].does;
      if (session.continuous) {
        const current = duel.stances.hero ?? main;
        page.stanceButton.setAttribute("aria-pressed", String(current === main));
        page.altStanceButton.setAttribute("aria-pressed", String(current === alt));
      }
    }
    const reactions = duel.presentation === "windup" ? session.legalReactions() : [];
    const parry = reactions.find(option => option.technique !== "dodge");
    const dodge = reactions.find(option => option.technique === "dodge");
    const already = session.activeDefense !== null;
    page.parryButton.disabled = (!parry && !dodge) || already || duel.presentation !== "windup";
    page.dodgeButton.disabled = !dodge || already || duel.presentation !== "windup";
    const parryName = parry?.technique === "projectile_intercept" ? "INTERCEPT" : parry ? "PARRY" : "EVADE";
    page.query<HTMLElement>("#react span").firstChild!.textContent = parryName;
    hero.root.visible = true;
    enemy.root.visible = true;
    updateMovePicker();
  }
  return {recoveryChoiceOpen,queueableIntent,decisionFrame,isPlayerDecision,guardIntent,combatRead,updateMovePicker,
    updateHud};
}
