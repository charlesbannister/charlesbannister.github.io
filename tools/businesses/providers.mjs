import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

export function braveKey() {
  const key = process.env.BRAVE_SEARCH_API_KEY || process.env.BRAVE_API_KEY;
  if (key?.trim()) return key.trim();
  if (process.platform === "darwin") {
    const result = spawnSync("/usr/bin/security", ["find-generic-password", "-s", "BRAVE_SEARCH_API_KEY", "-w"],
      { encoding: "utf8", timeout: 15000 });
    if (result.status === 0 && result.stdout.trim()) return result.stdout.trim();
  }
  throw Error("Set BRAVE_SEARCH_API_KEY in the environment or macOS Keychain before running.");
}

function country(market) {
  if (/\b(uk|gb|united kingdom|britain|england|scotland|wales|manchester|london)\b/i.test(market)) return "GB";
  if (/\b(us|usa|united states|chicago|seattle)\b/i.test(market)) return "US";
  if (/\b(au|australia|melbourne|sydney)\b/i.test(market)) return "AU";
  return "ALL";
}

function clean(value) {
  return String(value ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export function brave(key, request = fetch) {
  let next = 0;
  return async (q, market) => {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.search = new URLSearchParams({q, country:country(market), count: "8", text_decorations:"false",
      extra_snippets:"true", safesearch:"moderate"}).toString();
    for (let attempt=0; ; attempt++) {
      if (next > Date.now()) await wait(next - Date.now());
      next = Date.now() + 1100;
      const response = await request(url, {
        headers: {Accept:"application/json", "X-Subscription-Token":key},
        signal:AbortSignal.timeout(20000), redirect:"error"
      });
      if (attempt < 2 && (response.status === 429 || response.status >= 500)) {
        const seconds = Number(response.headers.get("retry-after")) || 2 ** (attempt + 1);
        if (seconds <= 30) { await wait(seconds * 1000); continue; }
      }
      if (!response.ok) throw Error("Brave Search failed (HTTP " + response.status + "). Check the key and search quota.");
      const data = await response.json();
      if (data.type !== "search" && !data.web) throw Error("Unexpected Brave response");
      return (data.web?.results ?? []).flatMap(hit => {
        const link = URL.parse(hit.url);
        if (!link || !["https:","http:"].includes(link.protocol) || link.username || link.password) return [];
        link.hash = "";
        const description = clean([hit.description,...(hit.extra_snippets ?? [])].join(" ")).slice(0,700);
        return description ? [{title:clean(hit.title).slice(0,180) || link.hostname,url:link.href,description}] : [];
      });
    }
  };
}

// Use only the existing ChatGPT session. Keep search credentials out of child processes.
export function luna(stage, prompt, schema) {
  const dir = mkdtempSync(join(tmpdir(),"business-luna-"));
  const env = Object.fromEntries(["PATH","HOME","USER","TMPDIR","CODEX_HOME","LANG","SystemRoot"]
    .filter(name=>process.env[name]).map(name=>[name,process.env[name]]));
  try {
    const auth = spawnSync("codex", ["login","status"], {cwd:dir,env,encoding:"utf8",timeout:15000});
    if (auth.status !== 0 || !/ChatGPT/i.test(auth.stdout+auth.stderr))
      throw Error("Codex requires a ChatGPT sign-in. Run codex login.");
    writeFileSync(join(dir,"schema.json"),JSON.stringify(schema));
    const result = spawnSync("codex",["exec","--ignore-user-config","--skip-git-repo-check","--ephemeral",
      "--sandbox","read-only","--disable","shell_tool","--disable","unified_exec","--disable","apps",
      "-c",'web_search="disabled"',"-m","gpt-6-luna","--output-schema","schema.json","-o","answer.json","-"],
      {cwd:dir,env,input:prompt,timeout:240000,stdio:["pipe","ignore","ignore"]});
    if (result.status !== 0) throw Error("Luna " + stage + " failed. Check Codex access, model availability and timeouts.");
    return JSON.parse(readFileSync(join(dir,"answer.json"),"utf8"));
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
