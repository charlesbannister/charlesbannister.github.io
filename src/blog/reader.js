const root = document.documentElement;
const toolbar = document.querySelector('.reader-toolbar');
const progress = document.querySelector('.reading-progress');
const article = document.querySelector('.reader-article');
const optionsButton = document.querySelector('#reading-options');
const options = document.querySelector('#reading-preferences');
const theme = document.querySelector('#reading-theme');
const fullscreen = document.querySelector('#fullscreen');
const exit = document.querySelector('#fullscreen-exit');
const storageKey = 'blog-reading-preferences';

let preferences = {};
try {
  preferences = JSON.parse(localStorage.getItem(storageKey)) || {};
} catch {
  // Reading controls also work when storage is unavailable.
}

function savePreference(key, value) {
  preferences[key] = value;
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {
    // Keep the session preference even when it can't be saved.
  }
}

function applyTheme(light) {
  root.dataset.readerTheme = light ? 'light' : 'dark';
  theme.setAttribute('aria-pressed', String(light));
}

applyTheme(preferences.theme === 'light');
theme.addEventListener('click', () => {
  const light = root.dataset.readerTheme !== 'light';
  applyTheme(light);
  savePreference('theme', root.dataset.readerTheme);
});

for (const input of options.querySelectorAll('input')) {
  const key = input.dataset.readingPref;
  if (Number.isFinite(preferences[key])) input.value = preferences[key];

  function applyPreference() {
    root.style.setProperty('--reader-' + key, input.value + input.dataset.unit);
  }

  applyPreference();
  input.addEventListener('input', () => {
    applyPreference();
    savePreference(key, input.valueAsNumber);
  });
}

function showOptions(open, returnFocus = false) {
  options.hidden = !open;
  optionsButton.setAttribute('aria-expanded', String(open));
  if (returnFocus) optionsButton.focus({ preventScroll: true });
}

optionsButton.addEventListener('click', () => showOptions(options.hidden));
document.addEventListener('pointerdown', event => {
  if (!options.hidden && !options.contains(event.target) && !optionsButton.contains(event.target)) {
    showOptions(false);
  }
});
options.addEventListener('focusout', event => {
  if (!options.contains(event.relatedTarget) && event.relatedTarget !== optionsButton) showOptions(false);
});

let focusMode = false;
let changingFullscreen = false;
let revealTimer;

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement;
}

function setFocusMode(on) {
  focusMode = on;
  root.classList.toggle('is-focused', on);
  fullscreen.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen reading');
  fullscreen.title = on ? 'Exit full screen (F)' : 'Full screen (F)';
  exit.hidden = !on;
  toolbar.classList.remove('is-hidden', 'is-revealed');
  clearTimeout(revealTimer);
  showOptions(false);
  (on ? exit : fullscreen).focus({ preventScroll: true });
}

async function toggleFullscreen() {
  if (changingFullscreen) return;
  changingFullscreen = true;
  try {
    if (focusMode) {
      const leave = document.exitFullscreen || document.webkitExitFullscreen;
      if (fullscreenElement() && leave) await leave.call(document);
      if (focusMode) setFocusMode(false);
    } else {
      setFocusMode(true);
      const enter = root.requestFullscreen || root.webkitRequestFullscreen;
      if (enter) await enter.call(root);
    }
  } catch {
    // The distraction-free layout remains available when native fullscreen is blocked.
  } finally {
    changingFullscreen = false;
  }
}

for (const button of [fullscreen, exit]) button.addEventListener('click', toggleFullscreen);
for (const event of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(event, () => {
    if (focusMode && !fullscreenElement()) setFocusMode(false);
  });
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (!options.hidden) showOptions(false, true);
    else if (focusMode && !fullscreenElement()) setFocusMode(false);
  }
  if (event.key.toLowerCase() === 'f' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey &&
      !event.target.closest('input, textarea, select, [contenteditable]')) {
    toggleFullscreen();
  }
});

function revealToolbar() {
  toolbar.classList.add('is-revealed');
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => toolbar.classList.remove('is-revealed'), 2800);
}

document.addEventListener('pointermove', event => {
  if (focusMode && event.pointerType !== 'touch' && event.clientY < 65) revealToolbar();
});
article.addEventListener('click', event => {
  if (!focusMode || event.target.closest('a') || String(window.getSelection()).trim()) return;
  if (toolbar.classList.contains('is-revealed')) toolbar.classList.remove('is-revealed');
  else revealToolbar();
});

let previousScroll = window.scrollY;
function updateProgress() {
  const { scrollHeight, clientHeight } = root;
  const scroll = Math.max(window.scrollY, 0);
  const distance = scrollHeight - clientHeight;
  progress.style.setProperty('--reading-progress', distance > 0 ? Math.min(scroll / distance, 1) : 0);
  toolbar.classList.toggle('is-scrolled', scroll > 140);
  toolbar.classList.toggle('is-hidden', !focusMode && scroll > 300 && scroll > previousScroll && options.hidden);
  previousScroll = scroll;
}
window.addEventListener('scroll', updateProgress, { passive: true });
new ResizeObserver(updateProgress).observe(article);
updateProgress();

for (const button of [optionsButton, theme, fullscreen]) button.hidden = false;
