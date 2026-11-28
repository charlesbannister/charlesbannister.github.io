import assert from "node:assert/strict";
import test from "node:test";
import { findDurations, methodSteps } from "../src/food/durations.js";

const seconds = (text) => findDurations(text).map((found) => found.seconds);

test("cook mode finds the timers in a method step", () => {
  assert.deepEqual(seconds("Simmer for 5 to 6 minutes, stirring often."), [300]);
  assert.deepEqual(findDurations("Bake for 35–45 minutes.").map((found) => found.label), ["35–45 min"]);
  assert.deepEqual(seconds("Bake the potatoes for 1 hour 15 minutes."), [4500]);
  assert.deepEqual(seconds("Bake for 40 minutes, then uncovered for 15."), [2400, 900]);
  assert.deepEqual(seconds("Bake for 25 minutes, turn the sausages and bake 25 more."), [1500, 1500]);
  assert.deepEqual(seconds("Cook for 4 to 5 minutes, turn and cook 3 to 4 more until done."), [240, 180]);
  assert.deepEqual(seconds("Roast on a second pan for the final 20 minutes."), [1200]);
  assert.deepEqual(seconds("Stir for 30 seconds, then cook for a minute or two."), [30, 60]);
  assert.deepEqual(seconds("Cook on low for 8 to 10 hours."), [28800]);
});

test("cook mode offers no timer where no time is given", () => {
  assert.deepEqual(seconds("Divide between 4 bowls and bake at 200°C for a few minutes."), []);
  assert.deepEqual(seconds("Heat the oven to 350°F and grease a 9 × 5 inch tin."), []);
});

test("cook mode splits a method into steps", () => {
  assert.deepEqual(methodSteps("Boil the eggs. Peel them."), ["Boil the eggs.", "Peel them."]);
  assert.deepEqual(methodSteps(undefined), []);
});
