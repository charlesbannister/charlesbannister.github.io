import assert from "node:assert/strict";
import test from "node:test";

const saved = new Map([["food-plan-v1", JSON.stringify({
  "2000-01-01": { dinner: ["Long gone"] }, "2099-01-01": { dinner: ["Pie", 7, "Pie"], brunch: ["No"] }, bad: { dinner: ["No"] },
})]]);
globalThis.localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
const plan = await import("../src/food/plan.js");
const stored = () => JSON.parse(saved.get("food-plan-v1"));

test("the week starts today in local time and crosses month ends and clock changes", () => {
  const week = plan.weekFrom(new Date(2026, 9, 29, 23, 59));
  assert.deepEqual(week.map(({ key }) => key.slice(5)), ["10-29", "10-30", "10-31", "11-01", "11-02", "11-03", "11-04"]);
  assert.deepEqual(week.map(({ name }) => name), ["Today", "Tomorrow", "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday"]);
});

test("a saved plan is read back, ignoring anything malformed", () => {
  assert.deepEqual(plan.dishesFor("2099-01-01", "dinner"), ["Pie"]);
});

test("a meal can be a main with several dishes, each added once and removable", () => {
  for (const dish of ["Salmon", "Rice", "Greens", "Rice"]) plan.addDish("2099-01-02", "dinner", dish);
  assert.deepEqual(stored()["2099-01-02"], { dinner: ["Salmon", "Rice", "Greens"] });
  plan.removeDish("2099-01-02", "dinner", "Rice");
  assert.deepEqual(stored()["2099-01-02"].dinner, ["Salmon", "Greens"]);
});

test("past meals are kept, newest first, with how long ago each recipe was had", () => {
  plan.addDish("2000-01-03", "lunch", "Long gone");
  assert.deepEqual(plan.pastDates("2000-01-04"), ["2000-01-03", "2000-01-01"]);
  assert.deepEqual(plan.timesHad("Long gone", "2000-01-03"), [{ date: "2000-01-01", slot: "dinner" }]);
  assert.equal(plan.daysAgo("2026-10-31", "2026-11-02"), "2 days ago");
  assert.equal(plan.daysAgo("2026-11-01", "2026-11-02"), "yesterday");
  plan.removeMeal("2000-01-03", "lunch");
  plan.removeMeal("2000-01-01", "dinner");
});

test("a meal's notes move with it and go when it is removed", async () => {
  const reviews = await import("../src/food/reviews.js");
  const key = reviews.mealKey;
  plan.addDish("2099-02-01", "dinner", "Stew");
  reviews.setReview(key("2099-02-01", "dinner"), { rating: 4, notes: "Less salt" });
  plan.moveMeal("2099-02-01", "dinner", "2099-02-02", "lunch");
  assert.deepEqual(reviews.reviewOf(key("2099-02-02", "lunch")), { rating: 4, notes: "Less salt", review: "" });
  assert.equal(reviews.hasReview(key("2099-02-01", "dinner")), false);
  plan.removeMeal("2099-02-02", "lunch");
  assert.equal(reviews.hasReview(key("2099-02-02", "lunch")), false);
});

test("moving a meal keeps its dishes, and swaps with a meal already there", () => {
  plan.moveMeal("2099-01-02", "dinner", "2099-01-03", "lunch");
  assert.equal(stored()["2099-01-02"], undefined);
  plan.moveMeal("2099-01-03", "lunch", "2099-01-01", "dinner");
  assert.deepEqual(stored(), { "2099-01-01": { dinner: ["Salmon", "Greens"] }, "2099-01-03": { lunch: ["Pie"] } });
  plan.removeDish("2099-01-03", "lunch", "Pie");
  plan.removeMeal("2099-01-01", "dinner");
  assert.deepEqual(stored(), {});
});
