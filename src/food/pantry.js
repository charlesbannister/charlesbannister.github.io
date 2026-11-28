import { pantryGroups } from "./pantry-items.js";

export { pantryGroups };

const STORAGE_KEY = "food-pantry-unavailable-v1";
const pantryItems = pantryGroups.flatMap(({ items }) => items);
const pantryIds = new Set(pantryItems.map(({ id }) => id));

function normalize(text) {
  return text.toLowerCase()
    .normalize("NFC")
    .replace(/\bchill(?:i|ies)\b/g, (word) => word === "chilli" ? "chili" : "chilies")
    .replace(/['’]/g, "")
    .replace(/\s*&\s*/g, " and ")
    .replace(/[-‐‑/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ingredientsByName = new Map();
for (const { id, label, aliases } of pantryItems) {
  for (const name of [label, ...aliases]) {
    ingredientsByName.set(normalize(name).replace(/,/g, ""), [id]);
  }
}

const equivalentItems = {
  "water": [],
  "oil": ["olive-oil", "vegetable-oil", "sunflower-oil", "avocado-oil", "coconut-oil"],
  "neutral oil": ["vegetable-oil", "sunflower-oil", "avocado-oil"],
  "cooking oil": ["olive-oil", "vegetable-oil", "sunflower-oil", "avocado-oil", "coconut-oil"],
  "broth": ["chicken-broth", "chicken-bouillon", "beef-bouillon"],
  "mustard": ["dijon", "english-mustard", "french-mustard"],
  "vinaigrette": ["cheese-vinaigrette", "italian-dressing"],
  "lemon juice": ["lemons", "bottled-lemon-juice"],
  "lime": ["limes", "lime-juice"],
  "potato": ["potatoes", "jacket-potatoes"],
  "potatoes": ["potatoes", "jacket-potatoes"],
  "green chilies": ["fresh-chillies", "green-chilies"],
  "boiling water": [],
  "vinegar": ["red-wine-vinegar", "white-wine-vinegar"],
  "nut butter": ["peanut-butter"],
  "chicken pieces": ["chicken-breast", "chicken-thighs"],
  "flatbreads": ["flatbreads", "tortillas"],
  "frozen berries": ["frozen-berries", "raspberries", "blueberries"],
  "frozen fruit": ["frozen-berries", "mango", "peaches"],
  "fresh fruit": ["bananas", "apples", "pears", "oranges", "frozen-berries", "raspberries", "blueberries"],
  "mixed nuts": ["almonds", "hazelnuts", "pecans", "walnuts", "peanuts"],
  "vegetable or chicken stock": ["vegetable-stock", "chicken-broth", "chicken-bouillon"],
  "chicken or vegetable stock": ["vegetable-stock", "chicken-broth", "chicken-bouillon"],
  "beef or vegetable stock": ["vegetable-stock", "beef-bouillon"],
  "beef or chicken stock": ["beef-bouillon", "chicken-broth", "chicken-bouillon"],
  "yeast": ["instant-yeast", "active-yeast"],
  "chicken": ["chicken-breast", "chicken-thighs"],
  "noodles": ["pasta", "rice-ramen"],
  "thin noodles": ["pasta", "rice-ramen"],
};

for (const [name, ids] of Object.entries(equivalentItems)) {
  ingredientsByName.set(name, ids);
}

function recognizedUnavailable(ids) {
  return new Set(Array.from(ids).filter((id) => pantryIds.has(id)));
}

export function getUnavailableIds() {
  try {
    const value = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY));
    return Array.isArray(value) ? recognizedUnavailable(value) : new Set();
  } catch {
    return new Set();
  }
}

export function saveUnavailableIds(unavailableIds) {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify([...recognizedUnavailable(unavailableIds)]));
  } catch {
    // When storage is unavailable, the caller's in-memory selection still works.
  }
}

const AMOUNT = /^(?:about\s+)?[0-9⅛¼⅓⅜½⅝⅔¾⅞]+(?:[ ./⁄–—-]+[0-9⅛¼⅓⅜½⅝⅔¾⅞]+)*\s*/u;
const MEASUREMENT = /^(?:(?:heaped|level)\s+)?(?:cups?|tbsp\.?|tsp\.?|tablespoons?|teaspoons?|grams?|kg|g|oz|ounces?|lbs?|pounds?|ml|liters?|litres?|milliliters?|cm|bunch(?:es)?|thumb|slices?|strips?|knobs?|pinches?|pinch|dash|drops?|cloves?|handfuls?)\b\.?\s*(?:of\s+)?/;
const PREP_PREFIX = /^(?:(?:thinly|finely|freshly)\s+)?(?:boneless|skinless|peeled|grated|thin|thick|drained|rinsed|sliced|shredded|diced|cubed|chopped|crumbled|softened|melted|large|small|medium|dry|cold|chilled|hot|warm|lukewarm|thawed|cooked|cans?)\b\s*/;
const OPTIONAL = /(?:\(\s*optional\s*\)|,\s*optional\b|\bif desired\b)/i;

function withoutMeasurement(text) {
  return text.replace(AMOUNT, "").replace(MEASUREMENT, "");
}

function ingredientName(text) {
  const withoutAmount = withoutMeasurement(text.toLowerCase().trim())
    .replace(/^plus\s+(.+)/, (_, extraAmount) => withoutMeasurement(extraAmount));
  return normalize(withoutAmount)
    .replace(/\((?:optional|divided|to taste|for serving)\)/g, "")
    .replace(/^(?:a|an) /, "")
    .replace(/,\s*(?:drained|rinsed|divided|chopped|sliced|broken|softened|melted|thawed|optional|to taste)\b.*$/, "")
    .replace(/\s+(?:plus more(?:\s+to\s+.*|\s+as needed)?|as needed|to taste|to serve|if desired)$/, "")
    .replace(/\s+and\s+[0-9⅛¼⅓⅜½⅝⅔¾⅞]+.*\s+for coating$/, "")
    .replace(/,/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function ingredientOptions(name) {
  let candidate = name;
  // Exact matches take precedence, e.g. sliced water chestnuts or cooked jacket potatoes.
  while (candidate) {
    if (ingredientsByName.has(candidate)) return ingredientsByName.get(candidate);
    const next = candidate.replace(PREP_PREFIX, "");
    if (next === candidate) break;
    candidate = next;
  }
  return null;
}

function isAvailable(text, unavailableIds) {
  const name = ingredientName(text);
  const ids = ingredientOptions(name);
  if (ids) return ids.length === 0 || ids.some((id) => !unavailableIds.has(id));

  const alternatives = name.split(/\s+or\s+/);
  if (alternatives.length > 1) {
    return alternatives.some((alternative) => isAvailable(alternative, unavailableIds));
  }

  const required = name.split(/\s+and\s+/);
  return required.length > 1 && required.every((part) => isAvailable(part, unavailableIds));
}

// Every pantry item an ingredient line depends on, so the UI can let people change its stock.
function linkedIds(text) {
  const name = ingredientName(text);
  const ids = ingredientOptions(name);
  if (ids) return ids;
  const parts = name.split(/\s+(?:or|and)\s+/);
  return parts.length > 1 ? [...new Set(parts.flatMap(linkedIds))] : [];
}

export const pantryLabels = new Map(pantryItems.map(({ id, label }) => [id, label]));

export function recipeIngredients(recipe, unavailableIds = new Set()) {
  return (recipe.ingredients ?? "").split("·").map((text) => text.trim()).filter(Boolean).map((text) => ({
    text,
    ids: linkedIds(text),
    missing: !isAvailable(text, unavailableIds),
    optional: OPTIONAL.test(text),
  }));
}

// ---------- Items people add themselves, saved in this browser ----------
const CUSTOM_KEY = "food-pantry-custom-v1";
export const OTHER_GROUP = "Other";
const customIds = new Set();

const nameKey = (name) => normalize(name).replace(/,/g, "");

export const isCustomItem = (id) => customIds.has(id);

function register({ id, label, group }) {
  let target = pantryGroups.find((candidate) => candidate.label === group)
    ?? pantryGroups.find((candidate) => candidate.label === OTHER_GROUP);
  if (!target) {
    target = { label: OTHER_GROUP, items: [] };
    pantryGroups.push(target);
  }
  target.items.push({ id, label, aliases: [] });
  customIds.add(id);
  pantryIds.add(id);
  pantryLabels.set(id, label);
  // Never take over a name that already means something, such as "oil".
  if (!ingredientsByName.has(nameKey(label))) ingredientsByName.set(nameKey(label), [id]);
}

function saveCustomItems() {
  const saved = pantryGroups.flatMap(({ label: group, items }) => items
    .filter(({ id }) => customIds.has(id))
    .map(({ id, label }) => ({ id, label, group })));
  try {
    globalThis.localStorage.setItem(CUSTOM_KEY, JSON.stringify(saved));
  } catch {
    // Added items still work for this visit.
  }
}

// Returns { id, label, existed }, or null when there is no usable name.
export function addCustomItem(name, group = OTHER_GROUP) {
  const label = String(name).replace(/[·\s]+/g, " ").trim().slice(0, 60);
  const key = nameKey(label);
  if (!key) return null;
  const known = ingredientsByName.get(key);
  if (known?.length === 1) return { id: known[0], label: pantryLabels.get(known[0]), existed: true };
  const same = [...customIds].find((id) => nameKey(pantryLabels.get(id)) === key);
  if (same) return { id: same, label: pantryLabels.get(same), existed: true };
  const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  register({ id, label: label[0].toUpperCase() + label.slice(1), group });
  saveCustomItems();
  return { id, label: pantryLabels.get(id), existed: false };
}

export function removeCustomItem(id) {
  if (!customIds.delete(id)) return;
  for (const group of pantryGroups) group.items = group.items.filter((item) => item.id !== id);
  const empty = pantryGroups.findIndex(({ label, items }) => label === OTHER_GROUP && !items.length);
  if (empty >= 0) pantryGroups.splice(empty, 1);
  pantryIds.delete(id);
  pantryLabels.delete(id);
  for (const [name, ids] of ingredientsByName) {
    if (ids.length === 1 && ids[0] === id) ingredientsByName.delete(name);
  }
  saveCustomItems();
}

function loadCustomItems() {
  let saved;
  try {
    saved = JSON.parse(globalThis.localStorage.getItem(CUSTOM_KEY));
  } catch {
    return;
  }
  for (const item of Array.isArray(saved) ? saved : []) {
    if (typeof item?.id === "string" && item.id.startsWith("custom-") && !pantryIds.has(item.id)
      && typeof item.label === "string" && nameKey(item.label)) register(item);
  }
}

loadCustomItems();

// ---------- Shopping list: whatever is out ----------
export function shoppingList(unavailableIds) {
  return pantryGroups
    .map(({ label, items }) => ({ label, items: items.filter(({ id }) => unavailableIds.has(id)) }))
    .filter(({ items }) => items.length);
}

export function shoppingText(groups, ticked = new Set()) {
  const sections = groups
    .map(({ label, items }) => ({ label, items: items.filter(({ id }) => !ticked.has(id)) }))
    .filter(({ items }) => items.length)
    .map(({ label, items }) => [label, ...items.map((item) => `- ${item.label}`)].join("\n"));
  return sections.length ? ["Shopping list", ...sections].join("\n\n") : "";
}
