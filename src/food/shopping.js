// The Shopping tab: everything marked out, ticked off while shopping, then put back in stock.
import { addCustomItem, shoppingList, shoppingText } from "./pantry.js";

const TICKED_KEY = "food-shopping-ticked-v1";
const container = document.getElementById("shopping-list");
const summary = document.getElementById("shopping-summary");
const status = document.getElementById("shopping-status");
const copyButton = document.getElementById("shopping-copy");
const shareButton = document.getElementById("shopping-share");
const printButton = document.getElementById("shopping-print");
const boughtButton = document.getElementById("shopping-bought");
const addForm = document.getElementById("shopping-add");
const addName = document.getElementById("shopping-add-name");
const badge = document.getElementById("shopping-count");
const ticked = loadTicked();
let unavailable = new Set();
let onChange = () => {};

function loadTicked() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(TICKED_KEY));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function saveTicked() {
  try {
    globalThis.localStorage.setItem(TICKED_KEY, JSON.stringify([...ticked]));
  } catch {
    // Ticks still work for this visit.
  }
}

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function showTotals() {
  const left = unavailable.size - ticked.size;
  summary.textContent = unavailable.size ? `${left} to buy · ${ticked.size} ticked` : "";
  boughtButton.disabled = ticked.size === 0;
  boughtButton.textContent = ticked.size ? `Put ${ticked.size} ticked back in stock` : "Put ticked back in stock";
  copyButton.disabled = shareButton.disabled = left === 0;
  printButton.disabled = unavailable.size === 0;
}

export function renderShopping(unavailableIds) {
  unavailable = unavailableIds;
  for (const id of ticked) if (!unavailable.has(id)) ticked.delete(id);
  saveTicked();
  badge.textContent = unavailable.size;
  badge.hidden = unavailable.size === 0;
  const focused = container.contains(document.activeElement) ? document.activeElement.value : null;
  const groups = shoppingList(unavailable);
  container.replaceChildren(...(groups.length ? groups.map(({ label, items }) => element(
    "fieldset", { className: "pantry-group" },
    element("legend", { className: "pantry-group-name", textContent: label }),
    element("div", { className: "shopping-items" }, ...items.map((item) => element(
      "label", { className: "shopping-item" },
      element("input", { type: "checkbox", value: item.id, checked: ticked.has(item.id) }),
      element("span", { textContent: item.label }),
    ))),
  )) : [element("div", {
    className: "empty",
    textContent: "Nothing to buy. Mark something as out in the Pantry tab, or add it below, and it appears here.",
  })]));
  if (focused) container.querySelector(`input[value="${CSS.escape(focused)}"]`)?.focus();
  showTotals();
}

// `changed` is called whenever this tab changes what's in stock.
export function setUpShopping(changed) {
  onChange = changed;
}

container.addEventListener("change", ({ target }) => {
  if (target.checked) ticked.add(target.value);
  else ticked.delete(target.value);
  status.textContent = "";
  saveTicked();
  showTotals();
});

boughtButton.addEventListener("click", () => {
  const count = ticked.size;
  for (const id of ticked) unavailable.delete(id);
  ticked.clear();
  status.textContent = `${count} ${count === 1 ? "item is" : "items are"} back in stock.`;
  onChange();
});

addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const item = addCustomItem(addName.value);
  if (!item) return;
  const listed = unavailable.has(item.id);
  unavailable.add(item.id);
  ticked.delete(item.id);
  status.textContent = listed ? `${item.label} is already on the list.` : `Added ${item.label} to the list.`;
  addName.value = "";
  onChange();
});

const text = () => shoppingText(shoppingList(unavailable), ticked);

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(text());
    status.textContent = "Shopping list copied.";
  } catch {
    status.textContent = "Couldn’t copy. Use Print or Share instead.";
  }
});

if (navigator.share) {
  shareButton.hidden = false;
  shareButton.addEventListener("click", () => navigator.share({ text: text() }).catch(() => {}));
}

printButton.addEventListener("click", () => window.print());
