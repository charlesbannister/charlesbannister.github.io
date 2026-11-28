// The week's plan: date → meal of the day → recipe titles. A meal can hold any mix of mains and dishes.
import { mealKey, removeReview, swapReviews } from "./reviews.js";

const STORAGE_KEY = "food-plan-v1";
export const slots = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"]];
export const slotLabels = new Map(slots);

// Local calendar date, never UTC: an evening in Chicago is still today.
export function dateKey(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function weekFrom(today) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(date);
    const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(date);
    return { key: dateKey(date), name: i === 0 ? "Today" : i === 1 ? "Tomorrow" : weekday, weekday, short };
  });
}

export function slotFor(recipe) {
  if (recipe?.category === "Breakfast") return "breakfast";
  return recipe?.category === "Quick lunch" ? "lunch" : "dinner";
}

let plan = {};

export function loadPlan() {
  let saved;
  try {
    saved = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY));
  } catch {
    return; // Keep what's in memory.
  }
  plan = {};
  if (!saved || typeof saved !== "object") return;
  for (const [date, day] of Object.entries(saved)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !day) continue;
    for (const [slot] of slots) {
      if (!Array.isArray(day[slot])) continue;
      for (const title of day[slot]) if (typeof title === "string") put(date, slot, title);
    }
  }
}

function put(date, slot, title) {
  const dishes = ((plan[date] ??= {})[slot] ??= []);
  if (!dishes.includes(title)) dishes.push(title);
}

function save() {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
  } catch {
    // The plan still works for this visit.
  }
}

export const dishesFor = (date, slot) => plan[date]?.[slot] ?? [];

export function addDish(date, slot, title) {
  put(date, slot, title);
  save();
}

export function removeDish(date, slot, title) {
  const left = dishesFor(date, slot).filter((dish) => dish !== title);
  if (left.length) plan[date][slot] = left;
  else {
    clear(date, slot);
    removeReview(mealKey(date, slot));
  }
  save();
}

function clear(date, slot) {
  if (!plan[date]?.[slot]) return;
  delete plan[date][slot];
  if (!Object.keys(plan[date]).length) delete plan[date];
}

export function removeMeal(date, slot) {
  clear(date, slot);
  removeReview(mealKey(date, slot));
  save();
}

// Moving onto a day that already has that meal swaps the two, so nothing is lost or mixed up.
export function moveMeal(date, slot, toDate, toSlot) {
  if (date === toDate && slot === toSlot) return;
  const moving = dishesFor(date, slot);
  const displaced = dishesFor(toDate, toSlot);
  clear(date, slot);
  clear(toDate, toSlot);
  for (const title of moving) put(toDate, toSlot, title);
  for (const title of displaced) put(date, slot, title);
  swapReviews(mealKey(date, slot), mealKey(toDate, toSlot));
  save();
}

// Every date before today with something planned, newest first.
export const pastDates = (today) => Object.keys(plan).filter((date) => date < today).sort().reverse();

// The days before today a recipe was planned for, newest first.
export function timesHad(title, today) {
  return pastDates(today).flatMap((date) => slots
    .filter(([slot]) => dishesFor(date, slot).includes(title))
    .map(([slot]) => ({ date, slot })));
}

export function dayFromKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const format = (options) => new Intl.DateTimeFormat("en-GB", options).format(date);
  return { key, name: format({ weekday: "short", day: "numeric", month: "short" }), weekday: format({ weekday: "long" }),
    short: format({ day: "numeric", month: "short", year: "numeric" }) };
}

export function daysAgo(key, today) {
  const at = (value) => { const [y, m, d] = value.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const days = Math.round((at(today) - at(key)) / 86_400_000);
  if (days === 1) return "yesterday";
  return days < 14 ? `${days} days ago` : `${Math.round(days / 7)} weeks ago`;
}

export const isPlanKey = (key) => key === null || key === STORAGE_KEY;
loadPlan();
