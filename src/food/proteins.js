// The main meats and fish in a dish, so ones already on the plan can be left out of the lists.
import { recipeIngredients } from "./pantry.js";

const GROUP_IDS = {
  "Chicken breast": ["chicken-breast"],
  "Chicken thighs": ["chicken-thighs", "chicken-quarters"],
  "Chicken sausages & meatballs": ["chicken-sausages", "chicken-meatballs"],
  "Turkey": ["ground-turkey", "turkey-breast"],
  "Beef": ["ground-beef", "burger-patties", "braising-steak"],
  "Pork & sausages": ["sausages", "pork-mince"],
  "Bacon": ["bacon"],
  "Salmon": ["salmon-fillets", "smoked-salmon", "tinned-salmon"],
  "Tuna": ["tinned-tuna"],
  "Prawns & squid": ["prawns", "squid", "tinned-calamari"],
  "White fish & trout": ["white-fish", "smoked-trout"],
};
export const proteins = Object.keys(GROUP_IDS);
const groupOf = new Map(Object.entries(GROUP_IDS).flatMap(([group, ids]) => ids.map((id) => [id, group])));
const cache = new Map();

export function proteinsOf(recipe) {
  if (!cache.has(recipe.title)) {
    const found = new Set();
    for (const { ids, text, optional } of recipeIngredients(recipe)) {
      if (optional) continue;
      for (const id of ids) {
        if (id === "sliced-meats") found.add(/beef/i.test(text) ? "Beef" : /turkey/i.test(text) ? "Turkey" : "Pork & sausages");
        else if (groupOf.has(id)) found.add(groupOf.get(id));
      }
    }
    cache.set(recipe.title, found);
  }
  return cache.get(recipe.title);
}

export function plannedProteins(recipes) {
  return new Set(recipes.flatMap((recipe) => [...proteinsOf(recipe)]));
}

// Which groups to hide. "Planned" follows the plan; the rest are chosen by hand.
export function leftOut({ planned, chosen }, onPlan) {
  return new Set([...chosen, ...(planned ? onPlan : [])]);
}
