import type {CombatCatalog} from "@trilok/combat";
import {PREVIEW_CATALOG} from "./preview-encounter";

// Charging is a cancellable preparation. The committed execution retains the
// heavy clip's impact marker and pays its own energy cost once.
const sword=PREVIEW_CATALOG.equipment.sword!;
export const DIRECT_CATALOG: CombatCatalog = {
  ...PREVIEW_CATALOG,
  equipment:{
    ...PREVIEW_CATALOG.equipment,
    sword:{...sword,attackMoveIds:[...sword.attackMoveIds,"charged_crush"]}
  },
  attacks:{
    ...PREVIEW_CATALOG.attacks,
    charged_crush:{
      ...PREVIEW_CATALOG.attacks.heavy_crush!,
      id:"charged_crush",damage:31,resourceCost:5,
      secondaryEffects:[{kind:"stagger",ms:1000}]
    }
  }
};
