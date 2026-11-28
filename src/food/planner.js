// The week at the top of the page, choosing a day for a recipe, and building a meal from several dishes.
import {
  addDish, dateKey, dishesFor, isPlanKey, loadPlan, moveMeal, removeDish, removeMeal, slotFor, slotLabels, slots, weekFrom,
} from "./plan.js";

const byId = (id) => document.getElementById(id);
const strip = byId("week");
const bar = byId("build-bar");
const barText = byId("build-text");
const barSlots = byId("build-slots");
const dayDialog = byId("day-dialog");
const daySlots = byId("day-slots");
const dayList = byId("day-list");
const mealDialog = byId("meal-dialog");
const mealDishes = byId("meal-dishes");
const moveDay = byId("meal-day");
const moveSlot = byId("meal-slot");
let week = weekFrom(new Date());
let app;
let building = null; // { date, slot } while adding dishes to one meal
let choosing = null; // { title, slot } while picking a day for one recipe
let opened = null; // { date, slot } of the meal being edited

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

const dayFor = (date) => week.find(({ key }) => key === date);
const mealName = ({ date, slot }) => `${dayFor(date).name} ${slotLabels.get(slot).toLowerCase()}`;

function slotButtons(holder, selected, choose) {
  holder.replaceChildren(...slots.map(([slot, label]) => {
    const button = element("button", { type: "button", className: "chip" }, label);
    button.setAttribute("aria-pressed", String(slot === selected));
    button.addEventListener("click", () => {
      choose(slot);
      [...holder.children].find((chip) => chip.textContent === label)?.focus();
    });
    return button;
  }));
}

// ---------- Recipe card button ----------
export function planLabel(title) {
  if (building) return dishesFor(building.date, building.slot).includes(title) ? "✓ Added" : "+ Add";
  const days = week.filter(({ key }) => slots.some(([slot]) => dishesFor(key, slot).includes(title)));
  if (!days.length) return "Plan";
  return days.length === 1 ? `✓ ${days[0].name}` : `✓ ${days.length} days`;
}

function refresh() {
  renderWeek();
  for (const button of document.querySelectorAll(".plan-button")) {
    button.textContent = planLabel(button.closest("[data-recipe]").dataset.recipe);
  }
  bar.hidden = !building;
  if (building) {
    const dishes = dishesFor(building.date, building.slot);
    barText.replaceChildren(
      element("strong", {}, mealName(building)),
      element("span", {}, dishes.length ? dishes.join(" + ") : "Choose a meal or dishes below"),
    );
    slotButtons(barSlots, building.slot, (slot) => {
      building.slot = slot;
      refresh();
    });
  }
  if (dayDialog.open) renderDays();
  if (mealDialog.open) renderMeal();
}

function renderWeek() {
  strip.replaceChildren(...week.map(({ key, name, weekday, short }, i) => {
    const meals = slots.filter(([slot]) => dishesFor(key, slot).length).map(([slot, label]) => {
      const button = element("button", { type: "button", className: "week-meal" },
        element("span", { className: "week-slot" }, label),
        ...dishesFor(key, slot).map((title) => element("span", { className: "week-dish" }, title)));
      button.dataset.focus = `${key}/${slot}`;
      button.setAttribute("aria-haspopup", "dialog");
      button.addEventListener("click", () => openMeal(key, slot));
      return button;
    });
    const add = element("button", { type: "button", className: "week-add" }, "+");
    add.dataset.focus = `${key}/add`;
    add.setAttribute("aria-label", `Plan a meal for ${name}`);
    add.addEventListener("click", () => {
      const free = ["dinner", "lunch", "breakfast"].find((slot) => !dishesFor(key, slot).length) ?? "dinner";
      startBuilding(key, free);
    });
    const day = element("li", { className: `week-day${i ? "" : " is-today"}` },
      element("div", { className: "week-date" },
        element("strong", {}, i < 2 ? name : weekday.slice(0, 3)),
        element("span", {}, i < 2 ? `${weekday.slice(0, 3)} ${short}` : short)),
      element("div", { className: "week-meals" }, ...meals), add);
    if (!i) day.setAttribute("aria-current", "date");
    return day;
  }));
}

// ---------- Build one meal from several recipes ----------
function startBuilding(date, slot) {
  building = { date, slot };
  app.showSection(dishesFor(date, slot).length ? "a-la-carte" : "meals");
  refresh();
  window.scrollTo(0, strip.getBoundingClientRect().bottom + window.scrollY + 8);
  byId("build-done").focus({ preventScroll: true });
}

byId("build-done").addEventListener("click", () => {
  const { date, slot } = building;
  building = null;
  refresh();
  window.scrollTo(0, 0);
  (strip.querySelector(`[data-focus="${date}/${slot}"]`) ?? strip.querySelector(`[data-focus="${date}/add"]`))
    ?.focus({ preventScroll: true });
});

// ---------- Pick a day for one recipe ----------
function renderDays() {
  const { title } = choosing;
  slotButtons(daySlots, choosing.slot, (slot) => {
    choosing.slot = slot;
    renderDays();
  });
  dayList.replaceChildren(...week.map(({ key, name, short }) => {
    const dishes = dishesFor(key, choosing.slot);
    const added = dishes.includes(title);
    const others = dishes.filter((dish) => dish !== title);
    const button = element("button", { type: "button", className: "day-choice" },
      element("span", { className: "day-name" }, element("strong", {}, name), ` ${short}`),
      element("span", { className: "day-with" }, others.length ? `With ${others.join(" + ")}` : ""),
      element("span", { className: "day-tick" }, added ? "✓" : "+"));
    button.setAttribute("aria-pressed", String(added));
    button.addEventListener("click", () => {
      (added ? removeDish : addDish)(key, choosing.slot, title);
      refresh();
      dayList.children[week.findIndex((day) => day.key === key)]?.focus();
    });
    return button;
  }));
}

document.addEventListener("click", ({ target }) => {
  const button = target.closest(".plan-button");
  if (!button) return;
  const title = button.closest("[data-recipe]").dataset.recipe;
  if (building) {
    const { date, slot } = building;
    (dishesFor(date, slot).includes(title) ? removeDish : addDish)(date, slot, title);
    refresh();
    return;
  }
  choosing = { title, slot: slotFor(app.recipe(title)) };
  // If it's already planned, start on the meal it's planned for.
  const planned = week.flatMap(({ key }) => slots.filter(([slot]) => dishesFor(key, slot).includes(title)))[0];
  if (planned) [choosing.slot] = planned;
  byId("day-title").textContent = title;
  renderDays();
  dayDialog.showModal();
});

// ---------- Edit a planned meal ----------
function openMeal(date, slot) {
  opened = { date, slot };
  renderMeal();
  mealDialog.showModal();
}

function renderMeal() {
  const { date, slot } = opened;
  const dishes = dishesFor(date, slot);
  byId("meal-title").textContent = mealName(opened);
  mealDishes.replaceChildren(...dishes.map((title) => {
    const recipe = app.recipe(title);
    const open = element("button", { type: "button", className: "meal-open", disabled: !recipe }, title);
    if (recipe?.minutes) open.append(element("span", {}, `~${recipe.minutes} min`));
    open.addEventListener("click", () => {
      mealDialog.close();
      app.openRecipe(title);
    });
    const remove = element("button", { type: "button", className: "pantry-remove" }, "×");
    remove.setAttribute("aria-label", `Remove ${title}`);
    remove.addEventListener("click", () => {
      removeDish(date, slot, title);
      if (!dishesFor(date, slot).length) mealDialog.close();
      refresh();
      mealDishes.querySelector(".pantry-remove")?.focus();
    });
    return element("li", {}, open, remove);
  }));
  moveDay.replaceChildren(...week.map(({ key, name, short }) => new Option(`${name}, ${short}`, key, false, key === date)));
  moveSlot.replaceChildren(...slots.map(([value, label]) => new Option(label, value, false, value === slot)));
}

function move() {
  const to = { date: moveDay.value, slot: moveSlot.value };
  moveMeal(opened.date, opened.slot, to.date, to.slot);
  opened = to;
  refresh();
}
moveDay.addEventListener("change", move);
moveSlot.addEventListener("change", move);
byId("meal-add").addEventListener("click", () => {
  mealDialog.close();
  startBuilding(opened.date, opened.slot);
});
byId("meal-remove").addEventListener("click", () => {
  removeMeal(opened.date, opened.slot);
  mealDialog.close();
  refresh();
});
for (const [dialog, close] of [[dayDialog, "day-done"], [mealDialog, "meal-done"]]) {
  byId(close).addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
}

// ---------- Keep the day right on a page left open ----------
function checkDay() {
  const today = new Date();
  if (dateKey(today) === week[0].key) return;
  week = weekFrom(today);
  settle();
}

// Leave any meal that is no longer there, after midnight or a change in another tab.
function settle() {
  if (building && !dayFor(building.date)) building = null;
  if (mealDialog.open && (!dayFor(opened.date) || !dishesFor(opened.date, opened.slot).length)) mealDialog.close();
  refresh();
}

export function setUpPlanner(hooks) {
  app = hooks;
  refresh();
  window.setInterval(checkDay, 30_000);
  document.addEventListener("visibilitychange", checkDay);
  window.addEventListener("pageshow", checkDay);
  window.addEventListener("storage", ({ key }) => {
    if (!isPlanKey(key)) return;
    loadPlan();
    settle();
  });
}
