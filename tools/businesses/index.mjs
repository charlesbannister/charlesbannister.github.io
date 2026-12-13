#!/usr/bin/env node
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { realpathSync, writeFileSync } from "node:fs";
import { brave, braveKey, luna } from "./providers.mjs";
import { research, educational } from "./research.mjs";
import { render } from "./render.mjs";

const usage = `Usage: business-finder [options]
  --source UK        Country or city, e.g. Manchester or Melbourne
  --target US        Country or city, e.g. Chicago or Seattle
  --category TEXT    Optional focus. Omit for open discovery
  --problem TEXT     Optional target customer problem to investigate
  --limit 4          Maximum ideas to assess (1–8). 5 initial searches, then 7 per idea
  --preview FILE     Save a new local HTML file instead of publishing
Finds self-service online products with a permanent free plan. Excludes teaching and coaching.
Requires Brave Search access and Codex CLI signed in with ChatGPT.
By default the completed shortlist and search terms go to the site's /businesses/ page.`;

export function options(args) {
  const {values} = parseArgs({args,options:{
    source:{type:"string",default:"UK"},target:{type:"string",default:"US"},
    category:{type:"string",default:""},limit:{type:"string",default:"4"},preview:{type:"string"},
    problem:{type:"string",default:""},help:{type:"boolean",short:"h"}
  }});
  if (values.help) return values;
  for (const key of ["source","target","category","problem"]) {
    values[key] = values[key].trim();
    if ((!values[key] && !["category","problem"].includes(key)) || values[key].length > (key === "problem" ? 160 : 75) || /[\x00-\x1f]/.test(values[key]))
      throw Error("Invalid "+key);
  }
  if (educational(values.category) || educational(values.problem)) throw Error("Coaching and teaching are excluded.");
  if (values.source.toLowerCase() === values.target.toLowerCase()) throw Error("Choose different markets.");
  if (!/^[1-8]$/.test(values.limit)) throw Error("Choose a limit from 1 to 8.");
  if (values.preview === "") throw Error("Provide a preview filename.");
  return {...values,limit:Number(values.limit)};
}

export async function run(config,services) {
  const report = await research(config,services);
  services.log?.(report.ideas.length + " supported gaps, " + report.rejected.length + " ruled out.");
  const html = render(report);
  if (config.preview) {
    writeFileSync(config.preview,html,{flag:"wx"});
    return {status:"preview",url:config.preview};
  }
  services.log?.("Checking the site build and publishing the shortlist…");
  return services.publish(html);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const config = options(process.argv.slice(2));
    if (config.help) console.log(usage);
    else {
      const search = brave(braveKey());
      delete process.env.BRAVE_SEARCH_API_KEY;
      delete process.env.BRAVE_API_KEY;
      const {publish} = await import("./publish.mjs");
      const result = await run(config,{search,analyse:luna,publish,log:console.error});
      console.log(result.status,result.url);
      if (result.status === "pending") process.exitCode = 2;
    }
  } catch (error) {
    console.error("Business finder:",error.message);
    process.exitCode = 1;
  }
}
