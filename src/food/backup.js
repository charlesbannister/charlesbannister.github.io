// Save everything this browser remembers to a file, and bring it back here or on another device.
const PREFIX = "food-";
const SKIP = /^food-timers/;

export function makeBackup(storage) {
  const data = {};
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key.startsWith(PREFIX) && !SKIP.test(key)) data[key] = storage.getItem(key);
  }
  return JSON.stringify({ kind: "food-backup", version: 1, data });
}

// Returns the number of things restored. Checks the whole file before changing anything.
export function restoreBackup(text, storage) {
  const backup = JSON.parse(text);
  const entries = Object.entries(backup?.kind === "food-backup" && backup.data ? backup.data : {});
  if (!entries.length) throw new Error("Not a food backup");
  for (const [key, value] of entries) {
    if (!key.startsWith(PREFIX) || typeof value !== "string") throw new Error("Not a food backup");
    JSON.parse(value);
  }
  for (const [key, value] of entries) storage.setItem(key, value);
  return entries.length;
}
