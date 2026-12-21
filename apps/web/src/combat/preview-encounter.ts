import {
  DEFAULT_COMBAT_CATALOG, CONTINUOUS_ENCOUNTER_RULES, createEncounter,
  type CombatCatalog, type EncounterActor, type EncounterState,
} from "@trilok/combat";

/** Authored two-weapon rakshasa. All moves follow the same core rules. */
export const PREVIEW_CATALOG: CombatCatalog = {
  ...DEFAULT_COMBAT_CATALOG,
  equipment: {
    ...DEFAULT_COMBAT_CATALOG.equipment,
    rakshasa_sword: {
      id: "rakshasa_sword", label: "Rakshasa Greatsword",
      basicAttackId: "overhead_slash", attackMoveIds: ["rakshasa_rapid_slash", "overhead_slash", "rakshasa_quick_slash", "rakshasa_thrust",
        "rakshasa_kick", "rakshasa_crosscut", "rakshasa_combo", "rakshasa_deceiver", "rakshasa_delayed_heavy",
        "rakshasa_heavy"],
      defenseMoveIds: ["evade", "blade_deflect"],
      switchCost: 2,
      openingAttackIds: { exposed: "rakshasa_rapid_slash" },
    },
    rakshasa_bow: {
      id: "rakshasa_bow", label: "Rakshasa Warbow",
      basicAttackId: "rakshasa_arrow", attackMoveIds: ["rakshasa_arrow", "rakshasa_quick_draw", "rakshasa_recover"],
      defenseMoveIds: ["evade", "countershot"],
      switchCost: 2,
      openingAttackIds: { missed: "rakshasa_quick_draw", dodge: "rakshasa_quick_draw" },
      // The same light weapon as the player's bow (same rules for both).
      evadeClearanceShare: .5,
    },
  },
  defenses: {
    ...DEFAULT_COMBAT_CATALOG.defenses,
    blade_deflect: {
      ...DEFAULT_COMBAT_CATALOG.defenses.blade_deflect!,
      perfectCounterId: "sword_riposte",
    },
    shield_guard: {
      ...DEFAULT_COMBAT_CATALOG.defenses.shield_guard!,
      perfectCounterId: "sword_riposte",
    },
    countershot: {
      ...DEFAULT_COMBAT_CATALOG.defenses.countershot!,
      // A second bow release is NOT a counter action: its original arrow
      // collides with the incoming arrow and may continue to the attacker.
      perfectCounterId: undefined,
      impactEffects: [
        { id:"wound_mark", when:"damage" },
        { id:"embed_arrow", when:"damage" },
      ],
      projectileInterception: {
        power: 13, launchLeadTicks: 315, clashLeadTicks: 115,
        continuationTicks: 460, continuationDamage: 22,
        deadband: 1,
        gradePower: { perfect: 1, good: .76, partial: .36, miss: 0 },
        flight:{
          minSpeed:6,maxSpeed:92,releaseDelayTicks:80,
          gravity:{x:0,y:-9.81,z:0},
          contactRadiusMeters:.16,targetRadiusMeters:.85,
        },
      },
    },
  },
  attacks: {
    ...DEFAULT_COMBAT_CATALOG.attacks,
    arrow: {
      ...DEFAULT_COMBAT_CATALOG.attacks.arrow!,
      impactEffects: [
        { id:"blood_splat", when:"critical" },
        { id:"wound_mark", when:"damage" },
        { id:"embed_arrow", when:"damage" },
      ],
    },
    rakshasa_arrow: {
      ...DEFAULT_COMBAT_CATALOG.attacks.arrow!,
      id: "rakshasa_arrow", damage: 12, projectilePower: 10,
      targeting: { mode: "free_aim", precisionCriticalMultiplier: 1.2 },
      turnPolicy: { continuation: "continue", maxUsesPerTurn: 2 },
      impactEffects: [
        { id:"blood_splat", when:"critical" },
        { id:"wound_mark", when:"damage" },
        { id:"embed_arrow", when:"damage" },
      ],
    },
    recover_shot: {
      ...DEFAULT_COMBAT_CATALOG.attacks.recover_shot!,
      impactEffects: [], // Lightweight recovery attacks never leave wounds.
    },
    rakshasa_quick_draw: { ...DEFAULT_COMBAT_CATALOG.attacks.quick_draw!, id:"rakshasa_quick_draw", damage:7 },
    rakshasa_rapid_slash: { ...DEFAULT_COMBAT_CATALOG.attacks.rapid_slash!, id:"rakshasa_rapid_slash", damage:7,
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.2} },
    overhead_slash: {
      ...DEFAULT_COMBAT_CATALOG.attacks.slash!,
      id: "overhead_slash", damage: 14, intent: "heavy_strike",
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.2}, impactOffsetTicks: 1850,
      turnPolicy: { continuation: "end", maxUsesPerTurn: 1 }, resourceCost: 1,
    },
    rakshasa_quick_slash: {
      ...DEFAULT_COMBAT_CATALOG.attacks.slash!,
      id: "rakshasa_quick_slash", damage: 11,
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.2}, resourceCost: 2,
      turnPolicy: { continuation: "continue", maxUsesPerTurn: 2 },
    },
    rakshasa_thrust: {
      ...DEFAULT_COMBAT_CATALOG.attacks.thrust!,
      id: "rakshasa_thrust", damage: 12,
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.2}, resourceCost: 2,
      turnPolicy: { continuation: "continue", maxUsesPerTurn: 1 },
    },
    // Phase 4: the same kick as the player's (same rules for both).
    rakshasa_kick: {
      ...DEFAULT_COMBAT_CATALOG.attacks.kick!,
      id: "rakshasa_kick",
    },
    /** Two real contacts, each independently defendable at its own marker. */
    rakshasa_crosscut: {
      ...DEFAULT_COMBAT_CATALOG.attacks.slash!,
      id:"rakshasa_crosscut",damage:9,resourceCost:2,
      impactOffsetTicks:1080,
      hits:[
        {id:"crosscut_left",offsetTicks:1080,damageMultiplier:.9},
        {id:"crosscut_right",offsetTicks:1740,damageMultiplier:1.1},
      ],
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.15},
      pattern:{kind:"flurry",swingLeadTicks:190},
      turnPolicy:{continuation:"continue",maxUsesPerTurn:1},
      offensiveTiming:undefined,
    },
    /**
     * Owner (16 Dec): a three-blow combination, each blow its own contact
     * and defendable at its own marker. Played by the weapon's combo clip
     * (twin weapons, the club combos, the two-hand sword combo): the hits
     * land as its blows do, never later than these (fairHitOffsets).
     */
    rakshasa_combo: {
      ...DEFAULT_COMBAT_CATALOG.attacks.slash!,
      id:"rakshasa_combo",damage:8,resourceCost:3,
      impactOffsetTicks:1500,
      hits:[
        {id:"combo_first",offsetTicks:1500,damageMultiplier:.8},
        {id:"combo_second",offsetTicks:2850,damageMultiplier:.9},
        {id:"combo_third",offsetTicks:3950,damageMultiplier:1.3},
      ],
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.15},
      pattern:{kind:"flurry",swingLeadTicks:190},
      turnPolicy:{continuation:"end",maxUsesPerTurn:1},
      offensiveTiming:undefined,
    },
    /** False movement is telegraphed, never an invented damage event. */
    rakshasa_deceiver: {
      ...DEFAULT_COMBAT_CATALOG.attacks.slash!,
      id:"rakshasa_deceiver",damage:15,resourceCost:3,
      // C6.6 Phase 5: the real strike ~0.56 s after the break-off: a
      // defender fooled into answering the feint is still recovering.
      impactOffsetTicks:1460,
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.2},
      pattern:{kind:"feint",feintAtTicks:[900],swingLeadTicks:210},
      turnPolicy:{continuation:"end",maxUsesPerTurn:1},
      offensiveTiming:undefined,
    },
    rakshasa_delayed_heavy: {
      ...DEFAULT_COMBAT_CATALOG.attacks.heavy_crush!,
      id:"rakshasa_delayed_heavy",damage:20,resourceCost:3,
      impactOffsetTicks:2400,
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.2},
      pattern:{kind:"delayed",swingLeadTicks:230},
      turnPolicy:{continuation:"end",maxUsesPerTurn:1},
      offensiveTiming:undefined,
    },
    rakshasa_heavy: {
      ...DEFAULT_COMBAT_CATALOG.attacks.heavy_crush!,
      id: "rakshasa_heavy", damage: 22,
      targeting:{mode:"free_aim",precisionCriticalMultiplier:1.2},
    },
    rakshasa_recover: {
      ...DEFAULT_COMBAT_CATALOG.attacks.recover_shot!,
      id: "rakshasa_recover", damage: 6,
    },
  },
};

function combatant(id: string, equippedId: string, hp: number, energy: number,
  armor: readonly string[] = [], loadout?: readonly string[], carried?: readonly string[]): EncounterActor {
  return {
    ...(carried?.length ? {carriedDefenseMoveIds: [...carried]} : {}),
    id, hp, maxHp: hp, resource: energy, maxResource: 8,
    equippedId,
    loadoutIds: loadout ? [...loadout] :
      id === "hero" ? ["bow", "sword"] : ["rakshasa_sword", "rakshasa_bow"],
    status: "ready", cooldownUntilTurn: {}, switchedOnTurn: null,
    anatomyId: "humanoid", equippedArmorIds: armor,
  };
}
/** `enemyLoadout` (C6.6 Lab random opponents): the equipment the opponent
 * carries, first equipped; default both the sword and the bow. */
export function createPreviewEncounter(enemyLoadout?: readonly string[],
  /** C6.6 Lab: the opponent's HP, Energy and armour (a regular fighter or a
   * boss); default the guardian's 88 HP, 6 Energy and helmet. */
  enemyStats?: {readonly hp: number; readonly energy: number; readonly armor: readonly string[]},
  /** 7a: defences each body carries apart from its weapon (a shield's guard). */
  carried?: {readonly hero?: readonly string[]; readonly enemy?: readonly string[]}): EncounterState {
  if (enemyLoadout && !enemyLoadout.length) throw new Error("An opponent needs a weapon.");
  return createEncounter([
    combatant("hero", "bow", 100, 4, [], undefined, carried?.hero),
    combatant("enemy", enemyLoadout?.[0] ?? "rakshasa_sword", enemyStats?.hp ?? 88,
      enemyStats?.energy ?? 6, enemyStats?.armor ?? ["iron_helmet"], enemyLoadout, carried?.enemy),
  ], PREVIEW_CATALOG, "hero", CONTINUOUS_ENCOUNTER_RULES);
}
/** Retained for existing B0 tests; not used as a hardcoded AI policy. */
export const SCRIPTED_ENEMY_MOVE = "overhead_slash" as const;
