import assert from "node:assert/strict";
import test from "node:test";
import { items } from "../src/food/a-la-carte.js";
import { makeBackup, restoreBackup } from "../src/food/backup.js";
import { typesOf } from "../src/food/food-types.js";
import { popularMeals } from "../src/food/popular-meals.js";
import { leftOut, proteinsOf } from "../src/food/proteins.js";
import { meals } from "../src/food/recipes.js";
import { sourcedMeals } from "../src/food/sourced-meals.js";

const all = [...items, ...meals, ...sourcedMeals, ...popularMeals];
const of = (title) => [...proteinsOf(all.find((recipe) => recipe.title === title))];

test("dishes know their main meats and fish", () => {
  assert.deepEqual(of("Breaded chicken cutlets"), ["Chicken breast"]);
  assert.deepEqual(of("Pan-fried salmon fillets"), ["Salmon"]);
  assert.deepEqual(of("Steamed broccoli"), []);
});

test("every dish filed under meat or fish can be left out", () => {
  const missed = all.filter((recipe) => (typesOf(recipe).has("Meat") || typesOf(recipe).has("Fish & seafood")) && !proteinsOf(recipe).size);
  assert.deepEqual(missed.map(({ title }) => title), []);
});

test("leaving out combines what's planned with what's chosen", () => {
  const chosen = new Set(["Beef"]);
  assert.deepEqual([...leftOut({ planned: true, chosen }, ["Salmon"])], ["Beef", "Salmon"]);
  assert.deepEqual([...leftOut({ planned: false, chosen }, ["Salmon"])], ["Beef"]);
});

function fakeStorage(values) {
  const map = new Map(Object.entries(values));
  return { get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (key) => map.get(key), setItem: (key, value) => map.set(key, value), map };
}

test("a backup restores food data only, and a bad file changes nothing", () => {
  const text = makeBackup(fakeStorage({ "food-plan-v1": "{}", other: "1" }));
  const target = fakeStorage({});
  assert.equal(restoreBackup(text, target), 1);
  assert.deepEqual([...target.map.keys()], ["food-plan-v1"]);
  const bad = JSON.stringify({ kind: "food-backup", data: { "food-a": "{}", theme: "1" } });
  const untouched = fakeStorage({});
  assert.throws(() => restoreBackup(bad, untouched));
  assert.equal(untouched.map.size, 0);
});
