import { items } from "./a-la-carte.js";
import { openCookMode } from "./cook-mode.js";
import { methodSteps } from "./durations.js";
import { foodTypes, typesOf } from "./food-types.js";
import { mealParts } from "./meal-parts.js";
import {
  addCustomItem, getUnavailableIds, isCustomItem, OTHER_GROUP, pantryGroups, pantryLabels, recipeIngredients,
  removeCustomItem, saveUnavailableIds,
} from "./pantry.js";
import { makeBackup, restoreBackup } from "./backup.js";
import { pastMealsOf, planLabel, plannedTitles, recipeReview, recordText, setUpPlanner } from "./planner.js";
import { popularMeals } from "./popular-meals.js";
import { leftOut, plannedProteins, proteins, proteinsOf } from "./proteins.js";
import { meals } from "./recipes.js";
import { renderShopping, setUpShopping } from "./shopping.js";
import { sourcedMeals } from "./sourced-meals.js";
import { hasTimers, onTimersChange } from "./timers.js";

const FAVOURITES = "★ Favourites";
const FAVOURITES_KEY = "food-favourites-v1";

const ALL_FOOD = "All food";
const allMeals = [...sourcedMeals, ...meals, ...popularMeals];
// À la carte also lists every meal that is one dish; combined meals are there as their separate parts.
const alaCarte = [...items, ...allMeals.filter(({ title }) => !Object.hasOwn(mealParts, title))];
const itemSet = new Set(items);
function courseOf(recipe) {
  if (itemSet.has(recipe)) return recipe.category;
  return recipe.category === "Breakfast" ? "Breakfast" : "Standalone mains";
}

const sections = [
  {
    id: "meals",
    entries: allMeals,
    filters: ["All", FAVOURITES, "Dinner", "Breakfast", "Quick lunch", "Pasta & grains", "Soup & comfort", "Curry & traybakes", "Wraps & burgers", "Seafood"],
    noun: "meal",
    placeholder: "Try porridge or salmon",
    selected: "All",
  },
  {
    id: "a-la-carte",
    entries: alaCarte,
    filters: ["All", FAVOURITES, "Sides", "Standalone mains", "Starters", "Snacks", "Breakfast"],
    course: courseOf,
    types: [ALL_FOOD, ...foodTypes],
    selectedType: ALL_FOOD,
    noun: "dish",
    placeholder: "Try broccoli or rice",
    selected: "All",
  },
  { id: "pantry" },
  { id: "shopping" },
  { id: "history" },
];

const recipeToolbar = document.getElementById("recipe-toolbar");
const recipeNotes = document.getElementById("recipe-notes");
const search = document.getElementById("search");
const count = document.getElementById("count");
const inStockOnly = document.getElementById("in-stock-only");
const printButton = document.getElementById("print");
const randomButton = document.getElementById("random");
const randomDialog = document.getElementById("random-dialog");
const closeRandom = document.getElementById("close-random");
const randomAgain = document.getElementById("random-again");
const randomShuffle = document.getElementById("random-shuffle");
const randomResult = document.getElementById("random-result");
const randomStatus = document.getElementById("random-status");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const unavailableIds = getUnavailableIds();
const formatCount = new Intl.NumberFormat("en-US");
let activeIndex = 0;
let shownRecipes = [];
let pickedRecipe = null;
let shuffleTimer = null;
const recipesByTitle = new Map(sections.flatMap((section) => section.entries ?? []).map((recipe) => [recipe.title, recipe]));
const favourites = loadFavourites();

function loadFavourites() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(FAVOURITES_KEY));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function saveFavourites() {
  try {
    globalThis.localStorage.setItem(FAVOURITES_KEY, JSON.stringify([...favourites]));
  } catch {
    // Favourites still work for this visit.
  }
}

function entryFor(title) {
  const recipe = recipesByTitle.get(title);
  return recipe && { recipe, ingredients: recipeIngredients(recipe, unavailableIds) };
}

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => entities[character]);

function sourceLink(source) {
  if (!source?.url?.startsWith("https://")) return "";
  const rating = Number.isFinite(source.rating) && Number.isInteger(source.ratingCount)
    ? `<span class="source-rating">${source.rating}/5 from ${formatCount.format(source.ratingCount)} ratings</span>`
    : "";
  return `<div class="recipe-reference">
    <a class="recipe-source" href="${escapeHtml(source.url)}" target="_blank" rel="noopener">Original recipe on ${escapeHtml(source.name)}</a>
    ${rating}
  </div>`;
}

// In the list, tapping anywhere opens the recipe; stock is changed from the opened card.
function ingredientLine(ingredients, interactive) {
  return ingredients.map(({ text, missing, ids }, i) => {
    const label = `${escapeHtml(text)}${missing ? " <strong>Missing</strong>" : ""}`;
    if (!interactive || !ids.length) return missing ? `<span class="ingredient-missing">${label}</span>` : label;
    return `<button type="button" class="ing${missing ? " ingredient-missing" : ""}" data-ing="${i}" title="Change whether it’s in">${label}</button>`;
  }).join(" · ");
}

function favouriteButton(title) {
  const saved = favourites.has(title);
  return `<button type="button" class="favourite" aria-pressed="${saved}" aria-label="Favourite" title="${saved ? "Remove from favourites" : "Add to favourites"}">${saved ? "★" : "☆"}</button>`;
}

function pastList(title) {
  const past = pastMealsOf(title);
  return past.length ? `<div class="past-meals"><strong>When we had it</strong><ul>${past.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul></div>` : "";
}

function recipeCard(entry, detail = false) {
  const { recipe, ingredients } = entry;
  const title = escapeHtml(recipe.title);
  return `
    <article class="card${detail ? "" : " is-openable"}" data-recipe="${title}">
      <div class="top">
        <span class="category">${escapeHtml(recipe.category)}</span>
        <span class="top-end">
          ${Number.isFinite(recipe.minutes) ? `<span class="time">~${recipe.minutes} min</span>` : ""}
          ${favouriteButton(recipe.title)}
        </span>
      </div>
      <h2>${detail ? title : `<button type="button" class="card-open" aria-haspopup="dialog">${title}</button>`}</h2>
      <div class="card-record">${escapeHtml(recordText(recipe.title))}</div>
      ${recipe.description ? `<p>${escapeHtml(recipe.description)}</p>` : ""}
      ${ingredients.length ? `<div class="label">Ingredients</div>
      <div class="ingredients">${ingredientLine(ingredients, detail)}</div>` : ""}
      ${recipe.method ? `<div class="method"><strong>Method</strong> ${escapeHtml(recipe.method)}</div>` : ""}
      ${sourceLink(recipe.source)}
      <div class="card-actions">
        ${recipe.method ? `<button class="open-steps primary-action" type="button">Cook mode</button>` : ""}
        <button class="open-cook" type="button"><span class="expand-icon" aria-hidden="true"></span>Full screen</button>
        <button class="plan-button" type="button">${escapeHtml(planLabel(recipe.title))}</button>
      </div>
      ${detail ? recipeReview(recipe.title) + pastList(recipe.title) : ""}
    </article>`;
}

// ---------- Leave out meats and fish, such as ones already planned ----------
const LEAVE_KEY = "food-leave-out-v1";
const leaveOut = loadLeaveOut();
let shownHidden = "";

function loadLeaveOut() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(LEAVE_KEY));
    return { planned: saved?.planned === true, chosen: new Set(proteins.filter((name) => saved?.chosen?.includes(name))) };
  } catch {
    return { planned: false, chosen: new Set() };
  }
}

function proteinsOnPlan() {
  return plannedProteins(plannedTitles().map((title) => recipesByTitle.get(title)).filter(Boolean));
}

const hiddenProteins = () => leftOut(leaveOut, proteinsOnPlan());

function renderLeaveOut() {
  const onPlan = proteinsOnPlan();
  const hidden = leftOut(leaveOut, onPlan);
  const everything = proteins.every((name) => leaveOut.chosen.has(name));
  const chip = (value, label, on, locked = false) => `<button type="button" class="chip" data-leave="${escapeHtml(value)}" aria-pressed="${on}"${locked ? " disabled" : ""}>${escapeHtml(label)}</button>`;
  const focused = document.activeElement?.dataset?.leave;
  const group = document.getElementById("leave-out-chips");
  group.innerHTML = chip("*planned", "Already planned", leaveOut.planned)
    + chip("*all", "All meat & fish", everything)
    + proteins.map((name) => chip(name, onPlan.has(name) ? `${name} · planned` : name, hidden.has(name), leaveOut.planned && onPlan.has(name))).join("");
  document.getElementById("leave-out-summary").textContent = hidden.size === proteins.length ? "All meat & fish"
    : hidden.size ? [...hidden].join(", ") : leaveOut.planned ? "Already planned (none yet)" : "Nothing";
  document.getElementById("leave-out-clear").hidden = !hidden.size && !leaveOut.planned;
  if (focused) group.querySelector(`[data-leave="${CSS.escape(focused)}"]`)?.focus();
}

function leaveOutChanged() {
  renderLeaveOut();
  const now = [...hiddenProteins()].sort().join("|");
  if (now === shownHidden) return;
  shownHidden = now;
  const scroll = window.scrollY;
  render();
  window.scrollTo(0, scroll);
}

function saveLeaveOut() {
  try {
    globalThis.localStorage.setItem(LEAVE_KEY, JSON.stringify({ planned: leaveOut.planned, chosen: [...leaveOut.chosen] }));
  } catch {
    // Still applies for this visit.
  }
  leaveOutChanged();
}

document.getElementById("leave-out-chips").addEventListener("click", ({ target }) => {
  const value = target.closest("[data-leave]")?.dataset.leave;
  if (!value) return;
  if (value === "*planned") leaveOut.planned = !leaveOut.planned;
  else if (value === "*all") {
    const everything = proteins.every((name) => leaveOut.chosen.has(name));
    leaveOut.chosen = new Set(everything ? [] : proteins);
  } else if (!leaveOut.chosen.delete(value)) leaveOut.chosen.add(value);
  saveLeaveOut();
});
document.getElementById("leave-out-clear").addEventListener("click", () => {
  leaveOut.planned = false;
  leaveOut.chosen.clear();
  saveLeaveOut();
  document.querySelector("#leave-out summary").focus();
});

function render() {
  const section = sections[activeIndex];
  if (!section.entries) return;
  const hidden = hiddenProteins();
  const terms = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = section.entries.filter((recipe) => {
    let matchesFilter;
    if (section.selected === "All") matchesFilter = true;
    else if (section.selected === FAVOURITES) matchesFilter = favourites.has(recipe.title);
    else if (section.selected === "Dinner") matchesFilter = recipe.dinner;
    else matchesFilter = (section.course?.(recipe) ?? recipe.category) === section.selected;
    if (section.types && section.selectedType !== ALL_FOOD) matchesFilter &&= typesOf(recipe).has(section.selectedType);
    if (hidden.size && [...proteinsOf(recipe)].some((name) => hidden.has(name))) return false;
    const searchable = [recipe.title, recipe.description, recipe.ingredients].join(" ").toLowerCase();
    return matchesFilter && terms.every((term) => searchable.includes(term));
  });
  shownRecipes = matches.map((recipe) => ({ recipe, ingredients: recipeIngredients(recipe, unavailableIds) }));
  if (inStockOnly.checked) {
    shownRecipes = shownRecipes.filter(({ ingredients }) => !ingredients.some(({ missing, optional }) => missing && !optional));
  }

  const plural = section.noun === "dish" ? "dishes" : "meals";
  count.textContent = `${shownRecipes.length} ${shownRecipes.length === 1 ? section.noun : plural}`;
  randomButton.disabled = shownRecipes.length === 0;
  const leaving = hidden.size > 0;
  let emptyMessage = `No ${plural} match that search. Try another ingredient or choose All.`;
  if (inStockOnly.checked && matches.length) {
    emptyMessage = `No matching ${plural} are fully in stock. Turn off In stock only to see what you’re missing.`;
  } else if (section.selected === FAVOURITES && !terms.length) {
    emptyMessage = `No favourite ${plural} yet. Tap the ☆ on a recipe to save it here.`;
  }
  if (leaving) emptyMessage += " Some are hidden by Leave out.";
  section.grid.innerHTML = shownRecipes.length
    ? shownRecipes.map((entry) => recipeCard(entry)).join("")
    : `<div class="empty">${emptyMessage}</div>`;
}

function randomChoice(recipes) {
  return recipes[Math.floor(Math.random() * recipes.length)];
}

function showRandomRecipe(entry) {
  pickedRecipe = entry;
  randomShuffle.hidden = true;
  randomResult.innerHTML = recipeCard(entry, true);
  randomStatus.textContent = entry.recipe.title;
  randomAgain.removeAttribute("aria-disabled");
}

function pickRandomRecipe() {
  const alternatives = shownRecipes.filter((recipe) => recipe !== pickedRecipe);
  const next = randomChoice(alternatives.length ? alternatives : shownRecipes);

  if (shownRecipes.length === 1 || reducedMotion.matches) {
    showRandomRecipe(next);
    return;
  }

  let frame = pickedRecipe;
  let framesLeft = 5;
  const showFrame = () => {
    frame = randomChoice(shownRecipes.filter((recipe) => recipe !== frame));
    randomShuffle.textContent = frame.recipe.title;
  };

  randomStatus.textContent = "Picking a recipe";
  randomAgain.setAttribute("aria-disabled", "true");
  randomResult.replaceChildren();
  showFrame();
  randomShuffle.hidden = false;
  shuffleTimer = window.setInterval(() => {
    if (--framesLeft > 0) {
      showFrame();
      return;
    }
    window.clearInterval(shuffleTimer);
    shuffleTimer = null;
    showRandomRecipe(next);
  }, 140);
}

function activateSection(index, focusTab = false) {
  if (index !== activeIndex) {
    sections[activeIndex].grid?.replaceChildren();
    activeIndex = index;
  }
  for (const [sectionIndex, section] of sections.entries()) {
    const active = sectionIndex === activeIndex;
    section.tab.setAttribute("aria-selected", String(active));
    section.tab.tabIndex = active ? 0 : -1;
    section.panel.hidden = !active;
  }
  const section = sections[activeIndex];
  recipeToolbar.hidden = !section.entries;
  recipeNotes.hidden = !section.entries;
  if (section.entries) search.placeholder = section.placeholder;
  if (focusTab) section.tab.focus();
  render();
}

for (const [index, section] of sections.entries()) {
  section.tab = document.getElementById(`${section.id}-tab`);
  section.panel = document.getElementById(`${section.id}-panel`);
  section.tab.addEventListener("click", () => activateSection(index));
  section.tab.addEventListener("keydown", (event) => {
    let nextIndex;
    switch (event.key) {
      case "ArrowLeft": nextIndex = (index - 1 + sections.length) % sections.length; break;
      case "ArrowRight": nextIndex = (index + 1) % sections.length; break;
      case "Home": nextIndex = 0; break;
      case "End": nextIndex = sections.length - 1; break;
      default: return;
    }
    event.preventDefault();
    activateSection(nextIndex, true);
  });

  if (!section.entries) continue;
  section.grid = section.panel.querySelector(".grid");
  addChips(section.panel.querySelector(".filters"), section.filters, section.selected, (name) => { section.selected = name; });
  if (section.types) {
    addChips(section.panel.querySelector(".type-filters"), section.types, section.selectedType, (name) => { section.selectedType = name; });
  }
}

function addChips(group, names, selected, choose) {
  for (const name of names) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = name;
    button.setAttribute("aria-pressed", String(name === selected));
    button.addEventListener("click", () => {
      group.querySelector('[aria-pressed="true"]').setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      choose(name);
      render();
    });
    group.append(button);
  }
}


function resetRandomRecipe() {
  window.clearInterval(shuffleTimer);
  shuffleTimer = null;
  pickedRecipe = null;
  randomResult.replaceChildren();
  randomShuffle.hidden = true;
  randomStatus.textContent = "";
}

randomButton.addEventListener("click", () => {
  if (!shownRecipes.length || randomDialog.open) return;
  resetRandomRecipe();
  randomAgain.disabled = shownRecipes.length < 2;
  randomDialog.showModal();
  pickRandomRecipe();
});
randomAgain.addEventListener("click", () => {
  if (shuffleTimer === null) pickRandomRecipe();
});
closeRandom.addEventListener("click", () => randomDialog.close());
randomDialog.addEventListener("close", () => {
  if (randomDialog.open) return;
  resetRandomRecipe();
  if (!randomButton.disabled) randomButton.focus({ preventScroll: true });
});

search.addEventListener("input", render);
inStockOnly.addEventListener("change", render);
printButton.addEventListener("click", () => window.print());
render();

// ---------- Full-screen cooking view ----------
const cookDialog = document.getElementById("cook-dialog");
const cookBody = document.getElementById("cook-body");
const closeCook = document.getElementById("close-cook");
const cookToSteps = document.getElementById("cook-to-steps");
const stepDialog = document.getElementById("step-dialog");
const focusDialog = document.getElementById("focus-dialog");
const focusResult = document.getElementById("focus-result");
const closeFocus = document.getElementById("close-focus");
let cookRecipe = null;
let awakeForCooking = false;

function cookView({ recipe, ingredients }) {
  const steps = recipe.method ? methodSteps(recipe.method) : [];
  const missing = ingredients.filter((item) => item.missing).length;
  const facts = [
    recipe.category && `<span>${escapeHtml(recipe.category)}</span>`,
    Number.isFinite(recipe.minutes) && `<span>~${recipe.minutes} min</span>`,
    ingredients.length && `<span>${ingredients.length} ingredients</span>`,
    steps.length && `<span>${steps.length} steps</span>`,
    missing && `<span class="cook-missing">${missing} missing</span>`,
  ].filter(Boolean).join("");
  return `
    <div class="cook-head">
      <h2 id="cook-title">${escapeHtml(recipe.title)}</h2>
      <div class="cook-facts">${facts}</div>
      ${recipe.description ? `<p class="cook-description">${escapeHtml(recipe.description)}</p>` : ""}
    </div>
    ${ingredients.length ? `<section class="cook-ingredients" aria-label="Ingredients">
      <h3>Ingredients <small>tap to tick off</small></h3>
      <ul>${ingredients.map((item, i) => `<li data-ing="${i}"${item.missing ? ' class="is-missing"' : ""}><label>
        <input type="checkbox"><span>${escapeHtml(item.text)}</span>
      </label>${item.ids.length ? `<button type="button" class="ing-stock" data-ing="${i}" aria-label="${escapeHtml(item.text)}: change stock">${item.missing ? "Out" : "In"}</button>` : ""}</li>`).join("")}</ul>
    </section>` : ""}
    ${steps.length ? `<section class="cook-method" aria-label="Method">
      <h3>Method <small>tap a step when done</small></h3>
      <ol>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
    </section>` : ""}
    ${recipe.source ? `<div class="cook-source">${sourceLink(recipe.source)}</div>` : ""}`;
}

function goFullScreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
}

function leaveFullScreen() {
  if (!cookDialog.open && !stepDialog.open && document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

function openCook(entry) {
  if (randomDialog.open) randomDialog.close();
  cookRecipe = entry.recipe;
  cookBody.innerHTML = cookView(entry);
  cookToSteps.hidden = !entry.recipe.method;
  cookDialog.showModal();
  cookBody.scrollTop = 0;
  closeCook.focus();
  goFullScreen();
}

function openSteps(entry) {
  if (randomDialog.open) randomDialog.close();
  openCookMode(entry);
  goFullScreen();
  if (!wantAwake && "wakeLock" in navigator) {
    awakeForCooking = true;
    setAwake(true);
  }
}

// Cook mode keeps the screen on, and so do any timers it leaves running.
function releaseCookingWake() {
  if (!awakeForCooking || stepDialog.open || hasTimers()) return;
  awakeForCooking = false;
  setAwake(false);
}

function openFocus(title) {
  const entry = entryFor(title);
  if (!entry) return;
  focusResult.innerHTML = recipeCard(entry, true);
  focusDialog.showModal();
  focusResult.scrollTop = 0;
}

function toggleFavourite(button) {
  const card = button.closest("[data-recipe]");
  const title = card.dataset.recipe;
  if (favourites.has(title)) favourites.delete(title);
  else favourites.add(title);
  saveFavourites();
  const holder = button.closest("#focus-result, #random-result, .grid");
  const scroll = window.scrollY;
  render();
  window.scrollTo(0, scroll);
  if (focusDialog.open) focusResult.innerHTML = recipeCard(entryFor(focusResult.firstElementChild.dataset.recipe), true);
  if (randomDialog.open && pickedRecipe) randomResult.innerHTML = recipeCard(entryFor(pickedRecipe.recipe.title), true);
  holder?.querySelector(`[data-recipe="${CSS.escape(title)}"] .favourite`)?.focus({ preventScroll: true });
}

document.addEventListener("click", (event) => {
  const { target } = event;
  const favourite = target.closest(".favourite");
  if (favourite) return toggleFavourite(favourite);
  const full = target.closest(".open-cook");
  const stepped = target.closest(".open-steps");
  if (full || stepped) {
    const title = (full ?? stepped).closest("[data-recipe]")?.dataset.recipe ?? cookRecipe?.title;
    const entry = entryFor(title);
    if (entry) (full ? openCook : openSteps)(entry);
    return;
  }
  const step = target.closest(".cook-method li");
  if (step) return step.classList.toggle("done");
  const card = target.closest(".grid .card");
  if (!card || window.getSelection()?.toString()) return;
  if (target.closest(".card-open") || !target.closest("a, button, input, label")) openFocus(card.dataset.recipe);
});
cookBody.addEventListener("change", ({ target }) => {
  target.closest("li")?.classList.toggle("done", target.checked);
});
closeCook.addEventListener("click", () => cookDialog.close());
cookDialog.addEventListener("close", leaveFullScreen);
stepDialog.addEventListener("close", () => {
  leaveFullScreen();
  releaseCookingWake();
});
onTimersChange(releaseCookingWake);
closeFocus.addEventListener("click", () => focusDialog.close());

// ---------- Keep screen awake ----------
const wakeButtons = document.querySelectorAll(".wake-button");
let wakeLock = null;
let wantAwake = false;

function showWakeState() {
  for (const button of wakeButtons) {
    button.setAttribute("aria-pressed", String(wantAwake));
    button.querySelector(".wake-text").textContent = wantAwake ? "Screen stays on" : "Keep screen on";
  }
}

async function requestWake() {
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => { wakeLock = null; });
  } catch {
    wantAwake = false;
    showWakeState();
  }
}

async function setAwake(value) {
  wantAwake = value;
  showWakeState();
  if (!wantAwake) await wakeLock?.release();
  else if (!wakeLock) await requestWake();
}

if ("wakeLock" in navigator) {
  for (const button of wakeButtons) {
    button.hidden = false;
    button.addEventListener("click", () => {
      awakeForCooking = false;
      setAwake(!wantAwake);
    });
  }
  document.addEventListener("visibilitychange", () => {
    if (wantAwake && !wakeLock && document.visibilityState === "visible") requestWake();
  });
}

// ---------- Stock: change what's in from anywhere ----------
const stockDialog = document.getElementById("stock-dialog");
const stockTitle = document.getElementById("stock-title");
const stockItems = document.getElementById("stock-items");
const pantryDialog = document.getElementById("pantry-dialog");
const pantryManagers = [...document.querySelectorAll(".pantry-manager")];
let stockIds = [];

function stockToggle(id) {
  const isIn = !unavailableIds.has(id);
  return `<label class="stock-toggle${isIn ? "" : " is-out"}">
    <input type="checkbox" class="stock-input" value="${escapeHtml(id)}"${isIn ? " checked" : ""}>
    <span class="stock-name">${escapeHtml(pantryLabels.get(id) ?? id)}</span>
    <span class="stock-state" aria-hidden="true">${isIn ? "In" : "Out"}</span>
  </label>`;
}

function renderStockSheet() {
  stockItems.innerHTML = stockIds.map(stockToggle).join("");
}

function openStock(ingredient) {
  stockIds = ingredient.ids;
  stockTitle.textContent = ingredient.text;
  renderStockSheet();
  stockDialog.showModal();
  stockItems.querySelector("input")?.focus();
}

function renderPantryManager(manager) {
  const query = manager.querySelector(".pantry-search").value.toLowerCase().trim();
  const outOnly = manager.querySelector(".pantry-out-only").checked;
  const groups = pantryGroups.map(({ label, items }) => ({
    label,
    items: items.filter(({ id, label: name }) => (!outOnly || unavailableIds.has(id))
      && (!query || name.toLowerCase().includes(query))),
  })).filter(({ items }) => items.length);
  const total = pantryGroups.reduce((sum, { items }) => sum + items.length, 0);
  manager.querySelector(".pantry-summary").textContent = `${total - unavailableIds.size} in · ${unavailableIds.size} out`;
  manager.querySelector(".pantry-all-in").disabled = unavailableIds.size === 0;
  manager.querySelector(".pantry-groups").innerHTML = groups.length ? groups.map(({ label, items }) => `
    <fieldset class="pantry-group">
      <legend class="pantry-group-name">${escapeHtml(label)}</legend>
      <div class="pantry-items">
        ${items.map(({ id, label: name }) => `<div class="pantry-row"><label class="pantry-item">
          <input type="checkbox" class="stock-input" value="${escapeHtml(id)}"${unavailableIds.has(id) ? "" : " checked"}>
          <span class="pantry-item-name">${escapeHtml(name)}</span>
        </label>${isCustomItem(id) ? `<button type="button" class="pantry-remove" data-id="${escapeHtml(id)}" aria-label="Delete ${escapeHtml(name)}" title="Delete this item">×</button>` : ""}</div>`).join("")}
      </div>
    </fieldset>`).join("") : `<div class="empty">${outOnly && !query ? "Everything’s in." : "Nothing matches that."}</div>`;
}

function groupOptions() {
  const labels = [...new Set([...pantryGroups.map(({ label }) => label), OTHER_GROUP])];
  return labels.map((label) => `<option${label === OTHER_GROUP ? " selected" : ""}>${escapeHtml(label)}</option>`).join("");
}

function addToPantry(manager, form) {
  const name = form.querySelector(".pantry-add-name");
  const shop = form.querySelector(".pantry-add-out");
  const item = addCustomItem(name.value, form.querySelector(".pantry-add-group").value);
  if (!item) return;
  if (shop.checked) unavailableIds.add(item.id);
  const section = pantryGroups.find(({ items }) => items.some(({ id }) => id === item.id)).label;
  const message = item.existed ? `${item.label} is already in ${section}.` : `Added ${item.label} to ${section}.`;
  manager.querySelector(".pantry-add-status").textContent = shop.checked ? `${message} It’s on the shopping list.` : message;
  name.value = "";
  shop.checked = false;
  stockChanged();
}

for (const manager of pantryManagers) {
  manager.innerHTML = `
    <form class="pantry-add">
      <input class="pantry-add-name search" type="text" maxlength="60" placeholder="Add a new item" aria-label="New pantry item" autocomplete="off" required>
      <select class="pantry-add-group" aria-label="Section for the new item">${groupOptions()}</select>
      <label class="stock-option"><input class="pantry-add-out" type="checkbox">Need to buy it</label>
      <button class="random-button" type="submit">Add item</button>
    </form>
    <p class="pantry-add-status" role="status"></p>
    <div class="pantry-tools">
      <input class="pantry-search search" type="search" placeholder="Find an item" aria-label="Find a pantry item">
      <label class="stock-option"><input class="pantry-out-only" type="checkbox">Out only</label>
      <button class="pantry-all-in print" type="button">Everything’s in</button>
      <span class="pantry-summary count" role="status"></span>
    </div>
    <div class="pantry-groups"></div>`;
  manager.querySelector(".pantry-add").addEventListener("submit", (event) => {
    event.preventDefault();
    addToPantry(manager, event.currentTarget);
  });
  manager.addEventListener("click", ({ target }) => {
    const remove = target.closest(".pantry-remove");
    if (!remove) return;
    const name = pantryLabels.get(remove.dataset.id);
    unavailableIds.delete(remove.dataset.id);
    removeCustomItem(remove.dataset.id);
    manager.querySelector(".pantry-add-status").textContent = `Deleted ${name}.`;
    stockChanged();
    manager.querySelector(".pantry-add-name").focus({ preventScroll: true });
  });
  manager.querySelector(".pantry-search").addEventListener("input", () => renderPantryManager(manager));
  manager.querySelector(".pantry-out-only").addEventListener("change", () => renderPantryManager(manager));
  manager.querySelector(".pantry-all-in").addEventListener("click", () => {
    unavailableIds.clear();
    stockChanged();
  });
  renderPantryManager(manager);
}

function refreshCook() {
  if (!cookDialog.open || !cookRecipe) return;
  const ingredients = recipeIngredients(cookRecipe, unavailableIds);
  for (const li of cookBody.querySelectorAll(".cook-ingredients li")) {
    const item = ingredients[Number(li.dataset.ing)];
    li.classList.toggle("is-missing", item.missing);
    const button = li.querySelector(".ing-stock");
    if (button) button.textContent = item.missing ? "Out" : "In";
  }
  const missing = ingredients.filter((item) => item.missing).length;
  const badge = cookBody.querySelector(".cook-facts .cook-missing");
  if (missing && badge) badge.textContent = `${missing} missing`;
  else if (missing) cookBody.querySelector(".cook-facts").insertAdjacentHTML("beforeend", `<span class="cook-missing">${missing} missing</span>`);
  else badge?.remove();
}

function stockChanged() {
  saveUnavailableIds(unavailableIds);
  const scroll = window.scrollY;
  render();
  window.scrollTo(0, scroll);
  if (randomDialog.open && pickedRecipe) {
    const fresh = shownRecipes.find(({ recipe }) => recipe === pickedRecipe.recipe)
      ?? { recipe: pickedRecipe.recipe, ingredients: recipeIngredients(pickedRecipe.recipe, unavailableIds) };
    pickedRecipe = fresh;
    randomResult.innerHTML = recipeCard(fresh, true);
  }
  if (focusDialog.open) focusResult.innerHTML = recipeCard(entryFor(focusResult.firstElementChild.dataset.recipe), true);
  refreshCook();
  if (stockDialog.open) renderStockSheet();
  for (const manager of pantryManagers) renderPantryManager(manager);
  renderShopping(unavailableIds);
}

setUpShopping(stockChanged);
renderShopping(unavailableIds);
document.getElementById("view-shopping").addEventListener("click", () => {
  activateSection(sections.findIndex(({ id }) => id === "shopping"), true);
});

document.addEventListener("change", ({ target }) => {
  if (!target.matches(".stock-input")) return;
  if (target.checked) unavailableIds.delete(target.value);
  else unavailableIds.add(target.value);
  const focusId = target.value;
  const inSheet = stockDialog.contains(target);
  stockChanged();
  // Keep keyboard focus on the same item after re-rendering.
  (inSheet ? stockItems : target.closest(".pantry-manager") ?? document)
    ?.querySelector(`.stock-input[value="${CSS.escape(focusId)}"]`)?.focus();
});

document.addEventListener("click", (event) => {
  const ing = event.target.closest(".ing, .ing-stock");
  if (ing) {
    event.preventDefault();
    const i = Number(ing.dataset.ing);
    const title = ing.matches(".ing-stock") ? cookRecipe.title : ing.closest("[data-recipe]")?.dataset.recipe;
    const ingredients = entryFor(title)?.ingredients;
    if (ingredients?.[i]) openStock(ingredients[i]);
    return;
  }
  if (event.target.closest(".open-pantry")) {
    if (stockDialog.open) stockDialog.close();
    for (const manager of pantryManagers) renderPantryManager(manager);
    pantryDialog.showModal();
  }
});

document.getElementById("stock-done").addEventListener("click", () => stockDialog.close());
document.getElementById("close-pantry").addEventListener("click", () => pantryDialog.close());
for (const dialog of [stockDialog, pantryDialog, focusDialog]) {
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
}

setUpPlanner({
  recipe: (title) => recipesByTitle.get(title),
  openRecipe: openFocus,
  showSection: (id) => activateSection(sections.findIndex((section) => section.id === id)),
  planChanged: leaveOutChanged,
});

// ---------- Backup ----------
document.getElementById("backup-save").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([makeBackup(globalThis.localStorage)], { type: "application/json" }));
  link.download = "food-backup.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
});
document.getElementById("backup-open").addEventListener("click", () => document.getElementById("backup-file").click());
document.getElementById("backup-file").addEventListener("change", async ({ target }) => {
  const [file] = target.files;
  target.value = "";
  if (!file || !window.confirm("Replace the plan, history, reviews, favourites and pantry in this browser with the ones in this file?")) return;
  try {
    restoreBackup(await file.text(), globalThis.localStorage);
    window.location.reload();
  } catch {
    document.getElementById("backup-status").textContent = "That file couldn’t be restored.";
  }
});
navigator.storage?.persist?.().catch(() => {}); // Ask the browser not to clear the history.
