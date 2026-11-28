// Finds the cooking times mentioned in a method step, so each can become a timer.

const UNIT_SECONDS = { second: 1, sec: 1, minute: 60, min: 60, hour: 3600, hr: 3600 };
const WORDS = { "a couple of": 2, "half an": 0.5, an: 1, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 };
const FRACTIONS = { "¼": 0.25, "½": 0.5, "¾": 0.75 };

const NUMBER = "(?:\\d+(?:\\.\\d+)?[¼½¾]?|[¼½¾])";
const WORD = "(?:a couple of|half an|an|a|one|two|three|four|five|ten)";
const VALUE = `(?:${NUMBER}|\\b${WORD}\\b)`;
const RANGE = `(${VALUE})(?:\\s*(?:to|–|—|-|or)\\s*(${NUMBER}))?`;
const UNIT = "(seconds?|secs?|minutes?|mins?|hours?|hrs?)\\b";
// "1 hour 15 minutes", "5 to 6 minutes", "a minute or two", "about an hour"
const TIMED = new RegExp(
  `${RANGE}[\\s-]*(?:more\\s+|extra\\s+|further\\s+)?${UNIT}(?:\\s*(?:and\\s+)?(\\d+)\\s*(minutes?|mins?)\\b)?(\\s+or\\s+(?:two|so))?`,
  "giu",
);
// "then uncovered for 15", "cook 3 to 4 more": a bare number that borrows the unit used earlier.
const BARE = new RegExp(
  `\\b(?:(?:for(?: the last)?|another|a further)\\s+(\\d+)(?:\\s*(?:to|–|-)\\s*(\\d+))?(?=\\s*(?:more\\b|[.,;)]|$|then\\b|until\\b|and\\b))|(\\d+)(?:\\s*(?:to|–|-)\\s*(\\d+))?(?=\\s+more\\b))`,
  "giu",
);

function toNumber(text) {
  const lower = text.toLowerCase();
  if (lower in WORDS) return WORDS[lower];
  const fraction = FRACTIONS[lower.at(-1)] ?? 0;
  return (fraction ? Number(lower.slice(0, -1)) : Number(lower)) + fraction;
}

const unitSeconds = (unit) => UNIT_SECONDS[unit.toLowerCase().replace(/s$/, "")];

export function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return [hours && `${hours} hr`, minutes && `${minutes} min`, rest && `${rest} sec`].filter(Boolean).join(" ") || "0 sec";
}

function label(low, high, unit, extra) {
  if (extra || !high) return formatDuration(low);
  const name = { 1: "sec", 60: "min", 3600: "hr" }[unit];
  return `${low / unit}–${high / unit} ${name}`;
}

// Returns [{ seconds, label }] in reading order. A range starts at its lower end: check, then add time.
export function findDurations(text) {
  const found = [];
  const taken = [];
  for (const match of text.matchAll(TIMED)) {
    const [whole, first, second, unitName, extraMinutes, , orMore] = match;
    const unit = unitSeconds(unitName);
    if (unit === 1 && !/\d/.test(first)) continue; // "a second pan" is not a time
    const extra = extraMinutes ? Number(extraMinutes) * 60 : 0;
    const low = Math.round(toNumber(first) * unit) + extra;
    let high = second ? Math.round(Number(second) * unit) : 0;
    if (orMore?.trim().toLowerCase() === "or two") high = low + unit;
    if (low > 0) found.push({ index: match.index, unit, seconds: low, label: label(low, high, unit, extra) });
    taken.push([match.index, match.index + whole.length]);
  }
  for (const match of text.matchAll(BARE)) {
    if (taken.some(([start, end]) => match.index < end && match.index + match[0].length > start)) continue;
    const earlier = found.filter((item) => item.index < match.index).at(-1);
    const unit = earlier?.unit ?? (/\bmore\b/i.test(text.slice(match.index, match.index + match[0].length + 6)) ? 60 : 0);
    if (!unit) continue;
    const low = Number(match[1] ?? match[3]) * unit;
    const high = Number(match[2] ?? match[4] ?? 0) * unit;
    if (low > 0) found.push({ index: match.index, unit, seconds: low, label: label(low, high, unit) });
  }
  return found.sort((a, b) => a.index - b.index).map(({ seconds, label: text_ }) => ({ seconds, label: text_ }));
}

export function methodSteps(method = "") {
  return method.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((step) => step.trim()).filter(Boolean);
}
