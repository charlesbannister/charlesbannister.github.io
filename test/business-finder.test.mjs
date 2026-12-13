import test from "node:test";
import assert from "node:assert/strict";
import { options, run } from "../tools/businesses/index.mjs";
import { research, rank } from "../tools/businesses/research.mjs";
import { brave } from "../tools/businesses/providers.mjs";

const market = options(["--source","Melbourne","--target","Seattle","--category","repairs","--limit","1"]);
const item = { title:"Bike repair booking calendar", businesses:["Fix Co"], ids:[1], term:"mobile repair",
  problem:"broken bike at work", substitute:"bike shop pickup" };
const evidence = (id, kind = "independent") => ({id,kind,quote:"Expanded into three areas",text:"Fix Co expanded into three areas."});
const assessment = { payer:"Shops",offer:"pay for automated online booking.",
  selfServe:true, sustainableFree:true, freePlan:"Keep a free booking calendar forever.",
  paidPlan:"Shops pay for team dispatch.",acquisition:"Share booking pages.",costControl:"Batch reminders.", local:"Travel matters.",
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
  assert.equal(thin.rejected[0].status,"insufficient evidence");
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
    const report=await research(market,services(data));
    const idea=report.ideas[0] ?? report.rejected[0];
    assert.equal(idea.status,expected);
    if (fit==="direct") assert.equal(report.ideas.length,0);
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
  const {rejected:[idea]}=await research(market,service);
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
  assert.ok(report.searches.slice(0,5).some(q=>q.includes("online")));
  assert.ok(report.searches.slice(0,5).every(q=>q.startsWith("UK ")));
});

test("only supported self-service gaps with a permanent free use case qualify",async()=>{
  for(const change of [{selfServe:false},{sustainableFree:false},{demandStrength:"weak"},{specificGap:false},
    {demand:[]},{alternatives:[]},{alternatives:[{...evidence(4),fit:"direct"}]}]){
    const report=await research(market,services({...assessment,...change}));
    assert.equal(report.ideas.length,0,JSON.stringify(change));
    assert.ok(report.rejected[0].reason);
  }
  const {ideas:[accepted]}=await research(market,services());
  for(const key of ["freePlan","paidPlan","acquisition","costControl"]) assert.equal(accepted[key],assessment[key]);
});

test("excluded educational services never receive a slot or follow-up searches",async()=>{
  const config=options(["--problem","repair booking across shops"]);
  const service=services();
  const report=await research(config,{...service,analyse:async(stage,prompt)=>{
    if(stage==="discover") return {ideas:["Online coaching","Language teaching","Math tutoring","Video courses",item.title].map(title=>({...item,title}))};
    assert.match(prompt,/repair booking across shops/);
    return assessment;
  }});
  assert.equal(report.ideas.length,1);
  assert.equal(report.ideas[0].title,item.title);
  assert.equal(report.rejected.length,0);
  assert.equal(report.searches.length,12);
  assert.ok(report.ideas[0].searches.some(q=>q.includes(config.problem)));
  assert.ok(report.ideas[0].searches.some(q=>q.includes("free")));
  assert.throws(()=>options(["--category","career coaching"]));
});

test("long search suggestions keep the relevant phrase and drop the analysis",async()=>{
  const service=services();
  const verbose={...item,term:"repair calendar; booking app; subscription",problem:"Where can staff book a repair? "+ "Unsupported speculation. ".repeat(10)};
  const report=await research(market,{...service,analyse:async stage=>stage==="discover"?{ideas:[verbose]}:assessment});
  assert.ok(report.ideas[0].searches.some(q=>q.includes("Where can staff book a repair")));
  assert.ok(report.ideas[0].searches.every(q=>!q.includes("speculation")&&!q.includes(";")));
});

test("open UK searches include independent publications, scoped categories stay local",async()=>{
  const report=await research(options([]),services());
  assert.ok(report.searches.some(query=>query.includes("site:uktech.news")));
  assert.ok(!(await research(market,services())).searches.some(query=>query.includes("site:uktech.news")));
});

test("weak source listings without traction are excluded, missing strong citations fail closed", async()=>{
  const report=await research(market,services({...assessment,traction:[],strength:"weak"}));
  assert.equal(report.ideas.length,0);
  assert.equal(report.rejected[0].status,"insufficient evidence");
  await assert.rejects(research(market,services({...assessment,traction:[]})),/traction citation/);
});

test("the scope accepts a normal customer problem and disallows trial-only offers", async()=>{
  const problem="Make the complete booking calendar available to every shop with a public page that staff can share";
  assert.equal(options(["--problem",problem]).problem,problem);
  const {ideas}=await research(market,services({...assessment,freePlan:"A 7-day free trial only."}));
  assert.equal(ideas.length,0);
});

test("teaching filters allow travel and sports venues without admitting lessons",()=>{
  for(const category of ["Amtrak coach fares","golf course booking","intercity coaches"]) assert.equal(options(["--category",category]).category,category);
  for(const category of ["online training","online mentorship","language classes","masterclass","sales coaching"]) assert.throws(()=>options(["--category",category]));
});

test("a source excerpt code can only reference text in the cited search result",async()=>{
  const data={...assessment,traction:[{...evidence(1),quote:"Q1.1"}]};
  const report=await research(market,services(data));
  assert.equal(report.ideas[0].traction[0].quote,"Expanded into three areas.");
  await assert.rejects(research(market,services({...assessment,traction:[{...evidence(1),quote:"Q2.1"}]})),/excerpt/);
});

test("searches for first-hand reports separately from provider pages",async()=>{
  const report=await research(market,services());
  assert.ok(report.searches.some(q=>q.includes("site:reddit.com") && q.includes(item.problem)));
  assert.ok(report.searches.some(q=>q.includes("Fix Co") && q.includes("news")));
});

test("investor announcements and press releases cannot boost independent traction",async()=>{
  for(const title of ["Fund exits Fix Co after two-year investment | Fund","Press release: Fix Co expands"]){
    const service=services();
    const search=service.search;
    service.search=async(...args)=>(await search(...args)).map(hit=>({...hit,title:hit.title.endsWith(" 1") ? title : hit.title}));
    const {ideas:[idea]}=await research(market,service);
    assert.equal(idea.traction[0].kind,"company");
    assert.equal(idea.score,75);
  }
});
