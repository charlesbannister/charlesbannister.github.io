import test from "node:test";
import assert from "node:assert/strict";
import { options, run } from "../tools/businesses/index.mjs";
import { research, rank } from "../tools/businesses/research.mjs";
import { brave } from "../tools/businesses/providers.mjs";

const market = options(["--source","Melbourne","--target","Seattle","--category","repairs","--limit","1"]);
const item = { title:"Mobile fixes", businesses:["Fix Co"], ids:[1], term:"mobile repair",
  problem:"broken bike at work", substitute:"bike shop pickup" };
const evidence = (id, kind = "independent") => ({id,kind,quote:"Expanded into three areas",text:"Fix Co expanded into three areas."});
const assessment = { payer:"Employees",offer:"pay for a bike repair at work.", local:"Travel matters.",
  risk:"Seasonal demand.", test:"Presell one day.", gap:"Weekend slots only.",
  adequate:true, traction:[evidence(1)], alternatives:[{...evidence(4,"company"),fit:"substitute"}],
  demand:[evidence(5)], strength:"strong", demandStrength:"strong", specificGap:true };
const result = n => ({title:"Fix Co "+n, url:"https://example"+n+".org/", description:"Expanded into three areas."});
function services(data = assessment) {
  let n = 0;
  return {search:async () => [result(++n)], analyse:async stage =>
    stage === "discover" ? {ideas:[item]} : data};
}

test("defaults to UK to US and accepts cities, categories and limits", () => {
  assert.deepEqual([options([]).source,options([]).target,options([]).category],["UK","US",""]);
  assert.equal(options(["--target","Chicago"]).target,"Chicago");
  assert.equal(options(["--source","Manchester","--target","Chicago"]).source,"Manchester");
  assert.equal(market.limit,1);
  for (const bad of [["--limit","0"],["--limit","2.5"],["--source"," "],["--target","UK"],["--random"]])
    assert.throws(()=>options(bad));
});

test("discovery and disproof searches are traceable for both cities", async () => {
  const report = await research(market,services());
  const idea = report.ideas[0];
  assert.equal(report.source,"Melbourne");
  assert.equal(report.target,"Seattle");
  assert.ok(report.searches.slice(0,5).every(q=>q.includes("Melbourne") && q.includes("repairs")));
  for (const text of ["mobile repair","broken bike at work","nationwide","bike shop pickup","closed"])
    assert.ok(idea.searches.some(q=>q.includes("Seattle") && q.includes(text)),text);
  assert.equal(idea.traction[0].url,result(1).url);
  assert.equal(idea.alternatives[0].kind,"company");
  assert.ok(idea.score > 70);
});

test("thin evidence cannot outrank well supported gaps", async () => {
  const {ideas:[top]} = await research(market,services());
  for (const change of [
    {status:"direct match found"},{status:"insufficient evidence"},
    {traction:[evidence(1,"company")]},{demand:[]},{specificGap:false}
  ]) assert.ok(rank({...assessment,status:"partial alternatives found",...change}) < top.score);
  const thin = await research(market,services({...assessment,status:"no direct match found",alternatives:[],demand:[]}));
  assert.equal(thin.ideas[0].status,"insufficient evidence");
});

test("no findings, misattributed links, bad outputs or failed services never reach publication", async () => {
  for (const tweak of [
    {search:async()=>[]}, {search:async()=>{throw Error("HTTP 429");}},
    {analyse:async()=>({ideas:[]})}, {analyse:async()=>{throw Error("timeout");}},
    services({...assessment,traction:[evidence(4)]}), services({...assessment,demand:[evidence(80)]}),
    services({...assessment,payer:""}),services({...assessment,adequate:"missing"}),
    services({...assessment,demand:[{...evidence(5),quote:"does not exist"}]})
  ]) {
    let called = false;
    await assert.rejects(run(market,{...services(),...tweak,publish:()=>{called=true;}}));
    assert.equal(called,false);
  }
});

test("successful run publishes a single complete report",async()=>{
  const sent=[];
  await run(market,{...services(),publish:async html=>sent.push(html)});
  assert.equal(sent.length,1);
  assert.match(sent[0],/Melbourne.*Seattle/s);
  assert.match(sent[0],/Fix Co/);
});

test("Brave request uses regional bias, header auth and bounded HTTP failures",async()=>{
  const search = brave("fake-token",async(url,init)=>{
    assert.equal(url.hostname,"api.search.brave.com");
    assert.equal(url.searchParams.get("country"),"GB");
    assert.equal(url.searchParams.get("q"),"Manchester & bikes");
    assert.equal(init.headers["X-Subscription-Token"],"fake-token");
    assert.ok(!String(url).includes("fake-token"));
    return Response.json({web:{results:[result(1), {...result(2),url:"javascript:alert(1)"}]}});
  });
  assert.equal((await search("Manchester & bikes","Manchester")).length,1);
  await assert.rejects(brave("fake-token",async()=>new Response("secret",{status:401}))("a","US"),/401/);
});

test("a matching local provider overrides any gap and a closed attempt is no longer a rival",async()=>{
  for (const [fit,expected] of [["direct","direct match found"],["closed","no direct match found"],
    ["substitute","partial alternatives found"],["unverified","insufficient evidence"]]) {
    const data={...assessment,alternatives:[{...evidence(4),fit}]};
    const {ideas:[idea]}=await research(market,services(data));
    assert.equal(idea.status,expected);
    if (fit==="direct") assert.ok(idea.score<=25);
  }
});

test("names must be grounded and unverified citations fail closed",async()=>{
  await assert.rejects(research(market,{...services(),analyse:async()=>({ideas:[{...item,businesses:["Ghost Co"]}]})}),/business name/i);
  await assert.rejects(research(market,services({...assessment,demand:[{...evidence(5),quote:"no such phrase"}]})),/excerpt/i);
});

test("a cross-border competitor can be cited even with the same URL in both markets",async()=>{
  const service=services({...assessment,alternatives:[{...evidence(4),fit:"direct"}]});
  const search=service.search;
  let first=true;
  service.search=(q,region)=>{
    if (region==="Seattle" && first) {first=false;return [result(1)];}
    return search(q,region);
  };
  const {ideas:[idea]}=await research(market,service);
  assert.equal(idea.alternatives[0].url,idea.traction[0].url);
  assert.equal(idea.status,"direct match found");
});

test("a genuine quote cannot support invented figures",async()=>{
  const traction=[{...evidence(1),text:"Expanded to 90,000 customers."}];
  await assert.rejects(research(market,services({...assessment,traction})),/figure/i);
});

test("a local preview never calls the publisher or overwrites a prior file",async t=>{
  const {mkdtempSync,readFileSync,rmSync}=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const dir=mkdtempSync(join(tmpdir(),"finder-preview-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const preview=join(dir,"preview.html");
  const config={...market,preview};
  await run(config,services());
  assert.match(readFileSync(preview,"utf8"),/Expanded into three areas/);
  await assert.rejects(run(config,services()),/EEXIST/);
});

test("an incorrect source reference gets one chance to be corrected before paid follow-ups",async()=>{
  const service=services();
  let discoveries=0;
  service.analyse=async stage=>{
    if (stage==="assess") return assessment;
    discoveries++;
    return {ideas:[discoveries===1 ? {...item,ids:[99]} : item]};
  };
  const report=await research(market,service);
  assert.equal(discoveries,2);
  assert.equal(report.ideas.length,1);
});

test("open discovery looks for named operators with evidence of growth in different sectors",async()=>{
  const service=services();
  const prompts=[];
  const report=await research(options([]),{...service,analyse:(stage,prompt)=>{
    prompts.push(prompt);
    if (stage==="discover") return {ideas:["Mobile fixes","Office collection","Remote fitting","Repair club","Overflow"]
      .map((title,i)=>({...item,title,ids:[i+1],businesses:["Fix Co "+(i+1)]}))};
    return service.analyse(stage);
  }});
  assert.equal(report.searches.length,33);
  assert.equal(report.ideas.length,4);
  assert.deepEqual(report.ideas.map(idea=>idea.traction[0].url),[1,2,3,4].map(n=>result(n).url));
  assert.match(prompts[0],/different sectors/);
  assert.ok(report.searches.slice(0,5).some(q=>q.includes('"fastest growing"')));
  assert.ok(report.searches.slice(0,5).every(q=>q.startsWith("UK ")));
});
