// Kitchen timers. Several can run at once; they survive closing a recipe and reloading the page.
import { formatDuration } from "./durations.js";

const STORAGE_KEY = "food-timers-v1";
const tray = document.getElementById("timer-tray");
const status = document.getElementById("timer-status");
const dialogs = [...document.querySelectorAll("dialog")];
const openStack = [];
const pageTitle = document.title;
let timers = load();
let ticking = null;
let alarm = null;
let audio = null;
const listeners = new Set();

function load() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved.filter((timer) => timer && Number.isFinite(timer.seconds)) : [];
  } catch {
    return [];
  }
}

function save() {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(timers));
  } catch {
    // Timers still run for this visit.
  }
}

export const secondsLeft = (timer, now = Date.now()) => (
  timer.endsAt ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : timer.left
);

function clock(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

// Browsers only allow sound after a tap, so unlock audio whenever the page is touched.
function unlockAudio() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Context) return;
  audio ??= new Context();
  if (audio.state === "suspended") audio.resume().catch(() => {});
}

function beep() {
  if (audio?.state === "running") {
    for (const offset of [0, 0.25, 0.5]) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = 880;
      volume.gain.setValueAtTime(0.35, audio.currentTime + offset);
      volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + offset + 0.18);
      tone.connect(volume).connect(audio.destination);
      tone.start(audio.currentTime + offset);
      tone.stop(audio.currentTime + offset + 0.2);
    }
  }
  navigator.vibrate?.([200, 100, 200]);
}

// A modal dialog covers everything else, so the tray moves into whichever dialog is on top.
function placeTray() {
  const top = openStack.at(-1);
  const home = top ? top.querySelector("[data-timer-slot]") ?? top : document.body;
  if (tray.parentElement !== home) home.append(tray);
  tray.classList.toggle("is-floating", !home.hasAttribute("data-timer-slot"));
}

for (const dialog of dialogs) {
  new MutationObserver(() => {
    const at = openStack.indexOf(dialog);
    if (dialog.open && at < 0) openStack.push(dialog);
    if (!dialog.open && at >= 0) openStack.splice(at, 1);
    placeTray();
  }).observe(dialog, { attributes: true, attributeFilter: ["open"] });
}

function row(timer) {
  const left = secondsLeft(timer);
  const done = left === 0;
  const paused = !done && !timer.endsAt;
  return `<li class="timer${done ? " is-done" : ""}${paused ? " is-paused" : ""}" data-timer="${timer.id}">
    <span class="timer-time">${done ? "Done" : clock(left)}</span>
    <span class="timer-label"></span>
    <span class="timer-actions">
      ${done ? "" : `<button type="button" data-action="pause">${paused ? "Resume" : "Pause"}</button>`}
      <button type="button" data-action="add">+1 min</button>
      <button type="button" data-action="remove" class="timer-remove">${done ? "Stop" : "Cancel"}</button>
    </span>
  </li>`;
}

// Rebuild only when a timer is added, removed or changes state, so buttons stay put while counting down.
let shape = "";
function render() {
  const next = timers.map((timer) => `${timer.id}:${secondsLeft(timer) === 0}:${Boolean(timer.endsAt)}`).join();
  if (next !== shape) {
    shape = next;
    const focused = document.activeElement?.closest?.("[data-timer]");
    const focus = focused && [focused.dataset.timer, document.activeElement.dataset.action];
    tray.innerHTML = timers.length ? `<ul aria-label="Timers">${timers.map(row).join("")}</ul>` : "";
    for (const timer of timers) {
      tray.querySelector(`[data-timer="${timer.id}"] .timer-label`).textContent = timer.label;
    }
    if (focus) tray.querySelector(`[data-timer="${focus[0]}"] [data-action="${focus[1]}"]`)?.focus();
  }
  const finished = timers.filter((timer) => secondsLeft(timer) === 0);
  for (const timer of timers) {
    const time = tray.querySelector(`[data-timer="${timer.id}"] .timer-time`);
    const left = secondsLeft(timer);
    if (time && left) time.textContent = clock(left);
  }
  tray.hidden = timers.length === 0;
  document.title = finished.length ? `⏰ Timer done · ${pageTitle}` : pageTitle;

  if (finished.length && !alarm) {
    beep();
    alarm = window.setInterval(beep, 1600);
  } else if (!finished.length && alarm) {
    window.clearInterval(alarm);
    alarm = null;
  }
  const announce = finished.map((timer) => `Timer done: ${timer.label}`).join(". ");
  if (status.textContent !== announce) status.textContent = announce;

  const running = timers.some((timer) => timer.endsAt && secondsLeft(timer) > 0);
  if (running && !ticking) ticking = window.setInterval(render, 250);
  if (!running && ticking) {
    window.clearInterval(ticking);
    ticking = null;
  }
}

function changed() {
  save();
  render();
  for (const listener of listeners) listener();
}

export function onTimersChange(listener) {
  listeners.add(listener);
}

export const hasTimers = () => timers.length > 0;

export function startTimer(seconds, label) {
  unlockAudio();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  timers.push({ id, seconds, label: label || formatDuration(seconds), endsAt: Date.now() + seconds * 1000 });
  changed();
}

tray.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  event.stopPropagation();
  const timer = timers.find(({ id }) => id === button.closest("[data-timer]").dataset.timer);
  if (!timer) return;
  const left = secondsLeft(timer);
  if (button.dataset.action === "remove") {
    timers = timers.filter((item) => item !== timer);
  } else if (button.dataset.action === "add") {
    if (timer.endsAt && left > 0) timer.endsAt += 60_000;
    else if (left > 0) timer.left += 60;
    else Object.assign(timer, { endsAt: Date.now() + 60_000, left: undefined });
  } else if (timer.endsAt) {
    Object.assign(timer, { left, endsAt: undefined });
  } else {
    Object.assign(timer, { endsAt: Date.now() + left * 1000, left: undefined });
  }
  changed();
});

document.addEventListener("pointerdown", unlockAudio);
document.addEventListener("visibilitychange", render);
render();
placeTray();
