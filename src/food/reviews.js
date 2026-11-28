// Ratings, notes and reviews: one set for each recipe, and one for each meal on a day.
const STORAGE_KEY = "food-reviews-v1";
const FIELDS = ["notes", "review"];
let records = new Map();
let changed = () => {};

export const mealKey = (date, slot) => `meal/${date}/${slot}`;
export const recipeKey = (title) => `recipe/${title}`;
export const isReviewKey = (key) => key === null || key === STORAGE_KEY;

export function loadReviews() {
  let saved;
  try {
    saved = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY));
  } catch {
    return;
  }
  records = new Map(Object.entries(saved && typeof saved === "object" ? saved : {}).map(([key, value]) => [key, clean(value)]));
}

function clean(value) {
  const record = { rating: [1, 2, 3, 4, 5].includes(value?.rating) ? value.rating : 0 };
  for (const field of FIELDS) record[field] = typeof value?.[field] === "string" ? value[field] : "";
  return record;
}

export const reviewOf = (key) => records.get(key) ?? clean();
export const hasReview = (key) => isFilled(reviewOf(key));
const isFilled = ({ rating, notes, review }) => Boolean(rating || notes.trim() || review.trim());

function put(key, record) {
  if (isFilled(record)) records.set(key, record);
  else records.delete(key);
}

function save() {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(records)));
    return true;
  } catch {
    return false;
  }
}

export function setReview(key, change) {
  put(key, { ...reviewOf(key), ...change });
  return save();
}

// Meals that swap days take their notes with them.
export function swapReviews(a, b) {
  const [first, second] = [reviewOf(a), reviewOf(b)];
  put(a, second);
  put(b, first);
  save();
}

export function removeReview(key) {
  if (records.delete(key)) save();
}

export const starText = (rating) => "★".repeat(rating) + "☆".repeat(5 - rating);

// ---------- The form, shared by recipes and planned meals ----------
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (value) => value.replace(/[&<>"']/g, (character) => entities[character]);

export function reviewForm(key, label) {
  const { rating, ...text } = reviewOf(key);
  return `<div class="review" data-review="${escape(key)}" role="group" aria-label="${escape(label)}">
    <div class="review-head"><strong>${escape(label)}</strong><span class="review-stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="review-star" data-star="${n}" aria-pressed="${n <= rating}" aria-label="${n} star${n > 1 ? "s" : ""}">${n <= rating ? "★" : "☆"}</button>`).join("")}</span></div>
    <label>Notes<textarea rows="2" data-field="notes" maxlength="2000" placeholder="Tweaks, swaps, things to buy">${escape(text.notes)}</textarea></label>
    <label>Review<textarea rows="2" data-field="review" maxlength="2000" placeholder="How was it?">${escape(text.review)}</textarea></label>
    <span class="review-status" role="status"></span>
  </div>`;
}

export function setUpReviews(onChange) {
  changed = onChange;
  const report = (form, saved) => {
    form.querySelector(".review-status").textContent = saved ? "Saved" : "Couldn’t save in this browser";
  };
  document.addEventListener("click", ({ target }) => {
    const star = target.closest(".review-star");
    if (!star) return;
    const form = star.closest("[data-review]");
    const key = form.dataset.review;
    const value = Number(star.dataset.star);
    const rating = reviewOf(key).rating === value ? 0 : value; // Tapping the same star again clears it.
    report(form, setReview(key, { rating }));
    for (const button of form.querySelectorAll(".review-star")) {
      const on = Number(button.dataset.star) <= rating;
      button.setAttribute("aria-pressed", String(on));
      button.textContent = on ? "★" : "☆";
    }
    changed();
  });
  // Saved as you type, so closing the card never loses anything.
  document.addEventListener("input", ({ target }) => {
    const form = target.closest("[data-review]");
    if (form && target.dataset.field) report(form, setReview(form.dataset.review, { [target.dataset.field]: target.value }));
  });
  document.addEventListener("change", ({ target }) => {
    if (target.closest("[data-review]")) changed();
  });
}

loadReviews();
