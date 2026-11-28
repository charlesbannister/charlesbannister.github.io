// Cook mode: one step at a time, with a timer for each time the step mentions.
import { findDurations, formatDuration, methodSteps } from "./durations.js";
import { startTimer } from "./timers.js";

const dialog = document.getElementById("step-dialog");
const title = document.getElementById("step-title");
const progress = document.getElementById("step-progress");
const text = document.getElementById("step-text");
const timerButtons = document.getElementById("step-timers");
const upNext = document.getElementById("step-next-preview");
const list = document.getElementById("step-list");
const ingredientList = document.getElementById("step-ingredients");
const main = document.getElementById("step-main");
const previous = document.getElementById("step-back");
const next = document.getElementById("step-forward");
const customForm = document.getElementById("custom-timer");
const customMinutes = document.getElementById("custom-minutes");
const places = new Map(); // recipe title → step reached and ingredients ticked, for this visit
let recipe = null;
let steps = [];
let place = null;

function element(tag, attributes = {}, content = "") {
  const node = Object.assign(document.createElement(tag), attributes);
  node.textContent = content;
  return node;
}

function show(index) {
  place.step = Math.max(0, Math.min(index, steps.length - 1));
  const step = place.step;
  progress.textContent = `Step ${step + 1} of ${steps.length}`;
  text.textContent = steps[step];
  timerButtons.replaceChildren(...findDurations(steps[step]).map((duration) => {
    const button = element("button", { type: "button", className: "step-timer" }, `Start ${duration.label} timer`);
    button.addEventListener("click", () => startTimer(duration.seconds, `Step ${step + 1} · ${recipe.title}`));
    return button;
  }));
  upNext.textContent = step + 1 < steps.length ? `Next: ${steps[step + 1]}` : "Last step.";
  previous.disabled = step === 0;
  next.textContent = step + 1 < steps.length ? "Next step" : "Finish";
  for (const [i, item] of [...list.children].entries()) {
    item.classList.toggle("done", i < step);
    if (i === step) item.firstElementChild.setAttribute("aria-current", "step");
    else item.firstElementChild.removeAttribute("aria-current");
  }
  main.scrollTop = 0;
}

export function openCookMode(entry) {
  recipe = entry.recipe;
  steps = methodSteps(recipe.method);
  if (!steps.length) return;
  place = places.get(recipe.title) ?? { step: 0, ticked: new Set() };
  places.set(recipe.title, place);
  title.textContent = recipe.title;
  list.replaceChildren(...steps.map((step, i) => {
    const item = element("li");
    const button = element("button", { type: "button" }, step);
    button.addEventListener("click", () => show(i));
    item.append(button);
    return item;
  }));
  ingredientList.replaceChildren(...entry.ingredients.map((ingredient, i) => {
    const item = element("li");
    const label = element("label", { className: "tick" });
    const box = element("input", { type: "checkbox", checked: place.ticked.has(i) });
    box.addEventListener("change", () => {
      if (box.checked) place.ticked.add(i);
      else place.ticked.delete(i);
    });
    label.append(box, element("span", {}, ingredient.text));
    item.append(label);
    return item;
  }));
  show(place.step);
  dialog.showModal();
  next.focus();
}

previous.addEventListener("click", () => show(place.step - 1));
next.addEventListener("click", () => {
  if (place.step + 1 < steps.length) return show(place.step + 1);
  place.step = 0;
  place.ticked.clear();
  dialog.close();
});
customForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const minutes = Number(customMinutes.value);
  const seconds = Math.round(minutes * 60);
  if (seconds > 0) startTimer(seconds, `${formatDuration(seconds)} · ${recipe.title}`);
  customMinutes.value = "";
});
dialog.addEventListener("keydown", (event) => {
  if (event.target.matches("input")) return;
  if (event.key === "ArrowRight") show(place.step + 1);
  if (event.key === "ArrowLeft") show(place.step - 1);
});
document.getElementById("close-step").addEventListener("click", () => dialog.close());
