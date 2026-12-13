import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const domain = "charlesbannister.com";
const url = `https://${domain}/businesses/`;
const page = "src/businesses/index.html";
const allowedOrigin = /^(git@github\.com(-charlesbannister)?:|https:\/\/github\.com\/)charlesbannister\/charlesbannister\.github\.io(\.git)?$/;

function run(cwd, command, ...args) {
  const { BRAVE_SEARCH_API_KEY, BRAVE_API_KEY, OPENAI_API_KEY, ...env } = process.env;
  env.GIT_TERMINAL_PROMPT = "0";
  try {
    return execFileSync(command, args, { cwd, env, timeout: 120_000, encoding: "utf8", stdio: "pipe" }).trim();
  } catch {
    // Child process output may include credentials or URLs. Report just the failed operation.
    throw new Error(`Publication failed at ${command} ${args[0] === "run" ? args[1] : args[0]}.`);
  }
}

function timestamp(html) {
  const time = Date.parse(html.match(/<time datetime="([^"]+)"/)?.[1]);
  if (!Number.isFinite(time)) throw new Error("The report has no valid update time.");
  return time;
}

function pushReport(root, html) {
  const origin = run(root, "git", "config", "--get", "remote.origin.url");
  if (!allowedOrigin.test(origin)) throw new Error("The Git origin is not the personal site.");
  const dir = mkdtempSync(join(tmpdir(), "business-report-"));
  const git = (...args) => run(dir, "git", ...args);
  try {
    git("clone", "--single-branch", "--branch", "main", "--depth", "1", "--", origin, ".");
    if (readFileSync(join(dir, "CNAME"), "utf8").trim() !== domain) {
      throw new Error("The site's CNAME does not match the publication domain.");
    }
    const file = join(dir, page);
    const updated = timestamp(html);
    if (existsSync(file) && timestamp(readFileSync(file, "utf8")) >= updated) {
      throw new Error("The published branch contains an equal or newer report.");
    }
    mkdirSync(join(dir, "src/businesses"), { recursive: true });
    writeFileSync(file, html);
    git("add", "--", page);
    git("commit", "-m", "Update business opportunities", "--", page);
    const commit = git("rev-parse", "HEAD");
    run(dir, "npm", "test");
    run(dir, "npm", "run", "build");
    if (readFileSync(join(dir, "dist/businesses/index.html"), "utf8") !== html) {
      throw new Error("The site build changed the report.");
    }
    // A concurrent change to main must reject this push rather than replace it.
    git("push", "origin", `${commit}:refs/heads/main`);
    return commit;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function refreshCheckout(root, commit) {
  const git = (...args) => run(root, "git", ...args);
  try {
    if (git("branch", "--show-current") !== "main" || git("status", "--porcelain")) return;
    git("fetch", "origin", "main");
    if (git("rev-parse", "FETCH_HEAD") === commit) git("merge", "--ff-only", commit);
  } catch {
    // The push succeeded. Future runs always start at the remote tip.
  }
}

export async function publish(html, {
  root = repository, request = fetch, attempts = 30, interval = 8_000
} = {}) {
  const commit = pushReport(root, html);
  refreshCheckout(root, commit);
  for (let i = 0; i < attempts; i++) {
    if (i) await wait(interval);
    try {
      const response = await request(`${url}?report=${commit}-${i}`, {
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000)
      });
      if (response.ok && await response.text() === html) return { status: "live", url, commit };
    } catch {
      // GitHub Pages may still be publishing, or the site may be temporarily unreachable.
    }
  }
  return { status: "pending", url, commit };
}
