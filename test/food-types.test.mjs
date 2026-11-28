import assert from "node:assert/strict";
import test from "node:test";
import { items } from "../src/food/a-la-carte.js";
import { foodTypes, typesOf } from "../src/food/food-types.js";
import { mealParts } from "../src/food/meal-parts.js";
import { popularMeals } from "../src/food/popular-meals.js";
import { meals } from "../src/food/recipes.js";
import { sourcedMeals } from "../src/food/sourced-meals.js";

const allMeals = [...sourcedMeals, ...meals, ...popularMeals];
const all = [...items, ...allMeals];
const byTitle = new Map(all.map((recipe) => [recipe.title, recipe]));
const types = (title) => [...typesOf(byTitle.get(title))];

test("each combined meal exists and all its parts are à la carte dishes", () => {
  const dishes = new Set(items.map(({ title }) => title));
  const mealTitles = new Set(allMeals.map(({ title }) => title));
  for (const [meal, parts] of Object.entries(mealParts)) {
    assert.ok(mealTitles.has(meal), meal);
    for (const part of parts) assert.ok(dishes.has(part), `${meal}: ${part}`);
  }
});

test("every dish can be found under a food type, and every type has dishes", () => {
  assert.deepEqual(all.filter((recipe) => !typesOf(recipe).size).map(({ title }) => title), []);
  for (const type of foodTypes) assert.ok(all.some((recipe) => typesOf(recipe).has(type)), type);
});

test("meat, fish and vegetables are kept apart", () => {
  assert.deepEqual(types("Breaded chicken cutlets"), ["Chicken", "Meat", "Breaded"]);
  assert.ok(types("Steamed broccoli").includes("Vegetables"));
  assert.ok(types("Big green salad").includes("Vegetables"));
  assert.ok(!types("Tomato pasta").includes("Vegetables"));
  for (const recipe of all) {
    const found = typesOf(recipe);
    if (found.has("Meat") || found.has("Fish & seafood")) {
      assert.ok(!found.has("Vegetables") && !found.has("Meat-free"), recipe.title);
    }
  }
  assert.ok(!types("Coconut chickpea curry").includes("Meat-free")); // the paste often contains shrimp
  assert.ok(!types("Onion gravy").includes("Meat-free"));
  assert.ok(!types("Veggie burger with chipotle mayo").includes("Meat"));
});
