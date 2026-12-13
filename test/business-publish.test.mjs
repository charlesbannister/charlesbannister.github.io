import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { publish } from "../tools/businesses/publish.mjs";

const path = "src/businesses/index.html";
const old = '<time datetime="2026-11-13T11:10:00.000Z">Yesterday</time>';
const fresh = '<time datetime="2026-11-14T11:10:00.000Z">Today</time>';
const origin = "git@github.com-charlesbannister:charlesbannister/charlesbannister.github.io.git";

function fixture(t, {
  build = "node -e \"require('fs').cpSync('src','dist',{recursive:true})\"",
  domain = "charlesbannister.com", firstRun = false
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "test-publish-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "site");
  const remote = join(dir, "remote.git");
  mkdirSync(join(root, "src/businesses"), { recursive: true });
  // Only local Git transport is permitted, even if the URL rewrite breaks.
  for (const [key, value] of Object.entries({
    GIT_CONFIG_GLOBAL: join(dir, "gitconfig"), GIT_ALLOW_PROTOCOL: "file", GIT_CONFIG_NOSYSTEM: "1"
  })) {
    const saved = process.env[key];
    process.env[key] = value;
    t.after(() => { if (saved === undefined) delete process.env[key]; else process.env[key] = saved; });
  }
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" }).trim();
  git("config", "--global", "user.name", "Local test");
  git("config", "--global", "user.email", "local@example.org");
  git("config", "--global", `url.file://${remote}.insteadOf`, origin);
  git("init", "-b", "main");
  writeFileSync(join(root, "CNAME"), domain);
  if (!firstRun) writeFileSync(join(root, path), old);
  writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { test: "node -v", build } }));
  git("add", ".");
  git("commit", "-m", "Last working report");
  git("clone", "--bare", ".", remote);
  git("remote", "add", "origin", origin);
  const options = { root, request: async () => new Response(fresh), interval: 0, attempts: 2 };
  return { git, root, options, remote, current: () => git("--git-dir", remote, "show", "main:" + path) };
}

test("only the new page is pushed and exact live HTML is verified after a stale response", async t => {
  const { root, git, options, remote, current } = fixture(t);
  writeFileSync(join(root, "other.txt"), "staged by another author");
  git("add", "other.txt");
  const urls = [];
  options.request = async url => {
    urls.push(url);
    return new Response(urls.length === 1 ? fresh + "wrong" : fresh);
  };
  const result = await publish(fresh, options);
  assert.equal(result.status, "live");
  assert.equal(result.url, "https://charlesbannister.com/businesses/");
  assert.equal(new Set(urls).size, 2);
  assert.ok(urls.every(url => url.startsWith(result.url + "?")));
  assert.equal(git("--git-dir", remote, "diff", "--name-only", "main~", "main"), path);
  assert.equal(current(), fresh);
  assert.equal(git("diff", "--cached", "--name-only"), "other.txt");
  assert.equal(readFileSync(join(root, path), "utf8"), old);
  await assert.rejects(publish(old, options), /newer/);
  assert.equal(current(), fresh);
});

test("a first push stays pending on a timeout and a clean main follows the new commit", async t => {
  const { git, options, current } = fixture(t, { firstRun: true });
  options.request = async () => { throw new Error("offline"); };
  const result = await publish(fresh, options);
  assert.equal(result.status, "pending");
  assert.equal(current(), fresh);
  assert.equal(git("rev-parse", "HEAD"), result.commit);
});

test("a failed build and an untrusted remote each leave the previous report intact", async t => {
  const { options, current, git } = fixture(t, { build: "node -e \"process.exit(1)\"" });
  await assert.rejects(publish(fresh, options), /build/i);
  assert.equal(current(), old);
  git("remote", "set-url", "origin", "https://example.org/another-site");
  await assert.rejects(publish(fresh, options), /origin/);
  assert.equal(current(), old);
});

test("a mismatched CNAME blocks publication", async t => {
  const other = fixture(t, { domain: "example.org" });
  await assert.rejects(publish(fresh, other.options), /CNAME/);
  assert.equal(other.current(), old);
});

test("a rejected push fails before polling and preserves the previous report", async t => {
  const { options, remote, current } = fixture(t);
  writeFileSync(join(remote, "hooks/pre-receive"), "#!/bin/sh\nexit 1\n", {mode: 0o755});
  let polled = false;
  options.request = async () => { polled = true; };
  await assert.rejects(publish(fresh, options), /push/i);
  assert.equal(polled, false);
  assert.equal(current(), old);
});
