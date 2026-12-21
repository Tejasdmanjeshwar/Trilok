import type { CombatCatalog, StrikeGoal, StrikeChoice } from "@trilok/combat";

/** UI-only metadata; data-driven combat legality and Energy remain in the core. */
export interface CombatMoveView {
  readonly label: string;
  readonly glyph: string;
  readonly description: string;
  readonly category: "projectile" | "blade" | "heavy" | "recovery";
}
const moveViews: Readonly<Record<string, CombatMoveView>> = {
  arrow: {label:"Precision Arrow",glyph:"➶",description:"Free aim",category:"projectile"},
  recover_shot: {label:"Steady Shot",glyph:"✧",description:"Save Energy · no stamina · needs range and a steady stance",category:"recovery"},
  quick_draw: {label:"Quick Draw",glyph:"➹",description:"Quick opener · strays",category:"projectile"},
  rapid_slash: {label:"Rapid Slash",glyph:"✦",description:"Quick opener",category:"blade"},
  slash: {label:"Quick Slash",glyph:"⚔",description:"Flowing strike",category:"blade"},
  feint_slash: {label:"Feint",glyph:"↯",description:"Break off a swing, strike as they answer",category:"blade"},
  heavy_crush: {label:"Heavy Crush",glyph:"◆",description:"Committed blow",category:"heavy"},
};

/** Pure view metadata; authored actions remain the authoritative rules. */
export function describeCombatMove(
  id: string, catalog: CombatCatalog,
): CombatMoveView | null {
  const spec = catalog.attacks[id];
  if (!spec) return null;
  return moveViews[id] ?? {
    label: id.replaceAll("_"," ").toUpperCase(),
    glyph: "✦",
    description: spec.delivery.replaceAll("_"," "),
    category: "blade",
  };
}

export interface CombatDeckSnapshot {
  readonly choices: readonly StrikeChoice[];
  readonly cost?: (moveId: string) => number;
  readonly catalog: CombatCatalog;
  readonly equippedId: string;
  readonly equipmentIds: readonly string[];
  readonly legalMoveIds: readonly string[];
  readonly legalSwitchIds: readonly string[];
  readonly canDecide: boolean;
}
export interface DeckCallbacks {
  onMoveSelected(): void;
  onEquip(equipmentId: string): void;
}
function span(text: string, cls: string): HTMLSpanElement {
  const node=document.createElement("span");
  node.className=cls;
  node.textContent=text;
  return node;
}

/**
 * A small standalone DOM view for the combat command deck.
 * It owns selection, focus and visual controls only; all affordability and
 * legal actions are supplied by the domain-backed adapter.
 */
export class CombatCommandDeck {
  private current = "";
  private lastRender = "";
  private snapshot: CombatDeckSnapshot | null = null;
  private picked: StrikeGoal = "attack";
  get goal(): StrikeGoal { return this.picked; }
  reset(): void { this.picked = "attack"; this.current = ""; }
  private pick(goal: StrikeGoal): void {
    this.picked = goal;
    this.callbacks.onMoveSelected();
  }
  constructor(
    private readonly moveRoot: HTMLElement,
    private readonly equipmentRoot: HTMLElement,
    private readonly callbacks: DeckCallbacks,
  ) {
    moveRoot.addEventListener("click", this.onMoveClick);
    equipmentRoot.addEventListener("click", this.onEquipClick);
  }
  get selectedMoveId(): string { return this.current; }
  get selectedView(): CombatMoveView | undefined { return moveViews[this.current]; }

  private readonly onMoveClick=(event: MouseEvent): void=>{
    const element=(event.target as Element).closest<HTMLButtonElement>("[data-combat-move]");
    if (!element || element.disabled || !this.moveRoot.contains(element)) return;
    const choice=this.snapshot?.choices.find(c => c.goal === element.dataset.goal);
    if (choice) this.pick(choice.goal);
  };
  private readonly onEquipClick=(event: MouseEvent): void=>{
    const element=(event.target as Element).closest<HTMLButtonElement>("[data-combat-equip]");
    if (!element || element.disabled || !this.equipmentRoot.contains(element)) return;
    const id=element.dataset.combatEquip;
    if(id && this.snapshot?.legalSwitchIds.includes(id)) this.callbacks.onEquip(id);
  };
  cycle(direction: -1 | 1): boolean {
    if (!this.snapshot?.canDecide) return false;
    const options=this.snapshot.choices;
    if (options.length < 2) return false;
    const index=options.findIndex(c => c.goal === this.picked);
    this.pick(options[(index+direction+options.length)%options.length]!.goal);
    return true;
  }
  update(snapshot: CombatDeckSnapshot): void {
    if (snapshot.equippedId !== this.snapshot?.equippedId) this.reset();
    this.snapshot=snapshot;
    const choice=snapshot.choices.find(c => c.goal === this.picked) ?? snapshot.choices[0];
    if (choice) {
      this.current=choice.moveId;
      this.picked=choice.goal;
    }
    this.render();
  }
  private render(): void {
    const v=this.snapshot;
    if(!v)return;
    // Keep pointer targets and keyboard focus stable while the simulation
    // refreshes estimates. Slight changes to predicted time need no DOM work.
    const key = [v.equippedId, this.picked, v.canDecide, v.legalSwitchIds.join(","),
      v.equipmentIds.join(","), ...v.choices.map(c => c.goal + "/" + c.moveId +
        "/" + c.reason + "/" + v.cost?.(c.moveId))].join("|");
    if (key === this.lastRender) return;
    this.lastRender = key;
    const labels = {attack:"Attack", interrupt:"Interrupt", exploit:"Exploit", conserve:"Conserve"};
    const fragment=document.createDocumentFragment();
    for(const [i,{goal,moveId:id,reason}] of v.choices.entries()){
      const spec=v.catalog.attacks[id];
      if(!spec)continue;
      const meta=describeCombatMove(id,v.catalog)!;
      const legal=v.canDecide && v.legalMoveIds.includes(id);
      const chosen=goal===this.picked;
      const button=document.createElement("button");
      button.type="button";
      button.className="move-card move-"+meta.category+(chosen?" is-selected":"");
      button.dataset.combatMove=id;
      button.dataset.goal=goal;
      button.title=reason;
      button.disabled=!legal;
      button.setAttribute("aria-pressed",String(chosen));
      const cost = v.cost?.(id) ?? spec.resourceCost;
      button.setAttribute("aria-label",labels[goal]+", "+meta.label+", "+cost+" Energy");
      button.append(
        span(meta.glyph,"move-glyph"),
        span(labels[goal],"move-title"),
        span(meta.label,"move-subtitle"),
        span(cost===0?"FREE":cost+" EN","move-cost"),
        span(String(i+1),"move-index"),
      );
      fragment.append(button);
    }
    this.moveRoot.replaceChildren(fragment);
    const weapons=document.createDocumentFragment();
    for(const id of v.equipmentIds){
      const weapon=v.catalog.equipment[id];
      if(!weapon)continue;
      const current=id===v.equippedId;
      const button=document.createElement("button");
      button.type="button";
      button.className="weapon-tile"+(current?" is-equipped":"");
      button.dataset.combatEquip=id;
      button.disabled=!current && (!v.canDecide || !v.legalSwitchIds.includes(id));
      button.setAttribute("aria-pressed",String(current));
      button.append(
        span(/bow/i.test(id)?"➶":"⚔","weapon-glyph"),
        span(weapon.label,"weapon-name"),
        span(current?"EQUIPPED":"SWITCH","weapon-cost"),
      );
      weapons.append(button);
    }
    this.equipmentRoot.replaceChildren(weapons);
  }
  dispose(): void {
    this.moveRoot.removeEventListener("click",this.onMoveClick);
    this.equipmentRoot.removeEventListener("click",this.onEquipClick);
    this.moveRoot.replaceChildren();
    this.equipmentRoot.replaceChildren();
  }
}
