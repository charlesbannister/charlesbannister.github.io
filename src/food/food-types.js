// What kind of food a dish is, worked out from its title and the pantry items it uses.
import { pantryGroups, recipeIngredients } from "./pantry.js";

const MEATS = ["Chicken", "Turkey", "Beef", "Pork"];
export const foodTypes = [
  "Meat", ...MEATS, "Fish & seafood", "Breaded", "Meat-free", "Vegetables", "Salads", "Potatoes", "Rice, pasta & grains",
  "Beans & lentils", "Eggs", "Bread & baking", "Dips & sauces", "Soups", "Sweet",
];

const idsIn = (label) => pantryGroups.find((group) => group.label === label).items.map(({ id }) => id);
const meatIds = new Set(idsIn("Meat & poultry"));
const fishIds = new Set(idsIn("Fish & seafood"));
// Not meat themselves, but made from meat or fish.
const animalStock = /^(chicken-broth|chicken-bouillon|beef-bouillon|beef-tallow|fish-sauce|oyster-sauce|worcestershire.*|gravy.*|bisto.*)$/;
const animalText = /\b(?:penang curry paste|thai green curry paste|chicken|turkey|beef|pork|bacon|ham|sausages?|salami|chorizo|fish|prawns?|squid|anchov(?:y|ies)|lard|suet|gelatine?)\b/i;

const TITLE = {
  "Breaded": /\bbreaded\b|schnitzel|katsu cutlet|crumbed|parmigiana|\btenders\b|fish fingers|popcorn chicken/,
  "Vegetables": /broccoli|\bpeas?\b|spinach|asparagus|carrots?|parsnip|swede|cabbage|pak choi|mushrooms?\b|portobello|courgettes?|aubergine|leeks?|mangetout|tomato(?:es)?\b|peppers?\b|vegetables?|\bveg\b|veggie|green beans|sweet ?corn|\bcorn\b|onions?\b|cucumber|slaw|lettuce|root veg|ratatouille/,
  "Salads": /salad|slaw|\braita\b|antipasto/,
  "Potatoes": /potato|(?<!pea |bean )\bmash\b|(?<!tortilla )\bchips\b|cottage pie|shepherd|fish pie|hasselback|rösti|patatas|gnocchi|\bhash\b|bombas|potato fries/,
  "Rice, pasta & grains": /\brice\b|pasta|noodles?|orzo|couscous|quinoa|spaghetti|penne|fettuccine|carbonara|macaroni|mac and cheese|risotto|ramen|kedgeree|paella|linguine|puttanesca|porridge|oats?\b|oaty|muesli|granola|cornflakes|wheat biscuits|bran flakes|cereal/,
  "Beans & lentils": /\bbeans?\b(?<!green beans)|chickpeas?|lentils?|\bdh?al\b|hummus|falafel|chilli con carne|panjabi dhal/,
  "Eggs": /\beggs?\b|omelet|frittata|shakshuka|eggy|french toast|carbonara/,
  "Bread & baking": /\bbread\b|toasts?\b|toastie|muffins?\b|flatbreads?|focaccia|\bloaf\b|scones?|biscuits|yorkshire|pizza|calzone|sandwich|toastie|wraps?\b|tortilla|quesadilla|tacos\b|baguette|\brolls?\b(?!-ups)|pancakes?|crackers|pitta|burgers?\b(?! patties| lettuce)|\bmelts?\b|\btart\b|cake\b|doughnut|shortbread|dumplings|pastry|cobbler|pot pie|spinach parcels|enchilada|joes/,
  "Dips & sauces": /\bdips?\b|hummus|tapenade|sauce$|gravy$|salsa$|raita|pâté|tzatziki|guacamole|spread$/,
  "Soups": /\bsoup\b|minestrone/,
  "Sweet": /porridge|granola|muesli|oats\b|oaty|cookies?|cakes?\b(?<!fish cakes)|shortbread|flapjacks|energy balls|yogurt cups|yogurt bark|granita|custard|crumble|doughnut|scones|tassies|pies\b|banana|apple|berr|peach|chocolate|mango|fruit|lemon curd|french toast|cornflakes|wheat biscuits|bran |freezer bites|popcorn|pinwheels|jam\b|maple/,
};
const SAVOURY = /salmon|fish|potato|chicken|turkey|pork|soup|savou?ry|slaw|salad|carrot soup|onion|marmite|black pepper|mustard|piri-piri popcorn|salsa|curry|meatball|sausage|chickpea|quinoa|peas?\b/;

const cache = new Map();

export function typesOf(recipe) {
  if (!cache.has(recipe.title)) cache.set(recipe.title, work(recipe));
  return cache.get(recipe.title);
}

function work(recipe) {
  const title = recipe.title.toLowerCase().replace(/black pepper/g, "");
  const lines = recipeIngredients(recipe).filter(({ optional }) => !optional);
  const ids = new Set(lines.flatMap((line) => line.ids));
  const has = (pattern) => [...ids].some((id) => meatIds.has(id) && pattern.test(id));
  const types = new Set();
  if (has(/chicken/) || /chicken/.test(title) && !/chickpea/.test(title)) types.add("Chicken");
  if (has(/turkey/) || /turkey/.test(title)) types.add("Turkey");
  if (has(/beef|burger|braising|steak/) && !/veggie/.test(title) || /\bbeef\b/.test(title)) types.add("Beef");
  if (has(/bacon|^sausages|pork|^ham/) || /\bpork\b|\bbacon\b/.test(title)) types.add("Pork");
  // Smoked and tinned fish, prawns and so on. Anchovies alone only season a dish.
  if ([...ids].some((id) => fishIds.has(id) && !/anchov/.test(id))) types.add("Fish & seafood");
  const hasMeat = MEATS.some((meat) => types.has(meat));
  if (hasMeat) types.add("Meat");
  const animal = hasMeat || types.has("Fish & seafood")
    || [...ids].some((id) => meatIds.has(id) || fishIds.has(id) || animalStock.test(id))
    || lines.some(({ text }) => animalText.test(text.replace(/vegetable or (?:chicken|beef) stock|(?:chicken|beef) or vegetable stock/gi, "")));
  if (!animal) types.add("Meat-free");
  for (const [type, pattern] of Object.entries(TITLE)) {
    if (!pattern.test(title)) continue;
    // Vegetables and salads are for the veg itself, not for mains that happen to contain some.
    if (type === "Vegetables" && (hasMeat || types.has("Fish & seafood"))) continue;
    if (type === "Sweet" && (animal || SAVOURY.test(title) && !/sweet/.test(recipe.category ?? ""))) continue;
    if (type === "Dips & sauces" && (hasMeat || types.has("Fish & seafood")) && !/dip|pâté|bolognese sauce/.test(title)) continue;
    types.add(type);
  }
  const base = ["Potatoes", "Rice, pasta & grains", "Beans & lentils", "Bread & baking", "Dips & sauces", "Soups", "Sweet"];
  if (base.some((type) => types.has(type))) types.delete("Vegetables");
  else if (types.has("Salads") && !hasMeat && !types.has("Fish & seafood") && !/fruit/.test(title)) types.add("Vegetables");
  return types;
}
