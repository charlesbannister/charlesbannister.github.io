import assert from "node:assert/strict";
import test from "node:test";

const saved = new Map([
  ["food-pantry-custom-v1", JSON.stringify([{ id: "custom-old", label: "Oat milk", group: "Dairy & eggs" }, { id: "bad" }])],
  ["food-pantry-unavailable-v1", JSON.stringify(["custom-old", "eggs", "no-such-item"])],
]);
globalThis.localStorage = {
  getItem: (key) => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, value),
};
const pantry = await import("../src/food/pantry.js");
const group = (label) => pantry.pantryGroups.find((candidate) => candidate.label === label);

test("saved pantry additions come back with their stock status", () => {
  assert.ok(group("Dairy & eggs").items.some(({ id }) => id === "custom-old"));
  assert.deepEqual([...pantry.getUnavailableIds()].sort(), ["custom-old", "eggs"]);
});

test("a new pantry item is saved, matches recipes and can be deleted", () => {
  const item = pantry.addCustomItem("  dragon   fruit ");
  assert.equal(item.label, "Dragon fruit");
  assert.equal(item.existed, false);
  assert.match(saved.get("food-pantry-custom-v1"), /Dragon fruit/);
  assert.ok(group("Other").items.some(({ id }) => id === item.id));
  const [line] = pantry.recipeIngredients({ ingredients: "2 dragon fruit" }, new Set([item.id]));
  assert.deepEqual([line.ids, line.missing], [[item.id], true]);

  pantry.removeCustomItem(item.id);
  assert.equal(group("Other"), undefined);
  assert.doesNotMatch(saved.get("food-pantry-custom-v1"), /Dragon fruit/);
  assert.deepEqual(pantry.recipeIngredients({ ingredients: "2 dragon fruit" })[0].ids, []);
});

test("adding something already in the pantry reuses it", () => {
  assert.deepEqual(pantry.addCustomItem("eggs"), { id: "eggs", label: "Eggs", existed: true });
  assert.equal(pantry.addCustomItem("OAT MILK").id, "custom-old");
  assert.equal(pantry.addCustomItem("   "), null);
});

test("deleting never removes a built-in item", () => {
  pantry.removeCustomItem("eggs");
  assert.equal(pantry.pantryLabels.get("eggs"), "Eggs");
});

test("the shopping list holds only out-of-stock items, grouped, without ticked ones in the text", () => {
  const out = new Set(["eggs", "bananas", "custom-old"]);
  const list = pantry.shoppingList(out);
  assert.deepEqual(list.map(({ label }) => label), ["Vegetables & fruit", "Dairy & eggs"]);
  assert.equal(
    pantry.shoppingText(list, new Set(["eggs"])),
    "Shopping list\n\nVegetables & fruit\n- Bananas\n\nDairy & eggs\n- Oat milk",
  );
  assert.equal(pantry.shoppingText(pantry.shoppingList(new Set())), "");
});
