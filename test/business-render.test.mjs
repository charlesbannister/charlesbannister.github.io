import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../tools/businesses/render.mjs";

const source = { kind: "independent", title: "Trade news", url: "https://news.example/story?a=1&b=2", text: "Opened three depots." };
const idea = {
  title: "Bike collection", status: "partial alternatives found", score: 78,
  model: "Commuters pay for pickup.", local: "Routes need density.",
  freePlan: "Compare all evening slots for free.", paidPlan: "Shops pay to automate reminders.",
  acquisition: "Share a booking link with a neighbour.", costControl: "Cache schedules for a day.",
  gap: "No evening slots advertised.", businesses: ["Pedal Co", "Wheel Co"],
  traction: [source, { kind: "company", title: "Pedal Co", url: "https://pedal.example/", text: "Reports 300 bookings." }],
  alternatives: [{ ...source, text: "Cycle Co offers drop-off." }],
  demand: [{ ...source, text: "Riders report long queues." }],
  risk: "Winter slows demand.", test: "Presell five pickups.", searches: ["bike shops open late"]
};
const report = {
  source: "Manchester", target: "Chicago", category: "Cycling", updatedAt: "2026-12-13T01:02:03.000Z",
  searches: ["Manchester cycling awards"], ideas: [idea]
};

test("readers can compare ranked models, trace claims and see the search scope", () => {
  const html = render({ ...report, ideas: [idea, { ...idea, title: "Annual servicing", score: 68, status: "no direct match found" }] });
  assert.match(html, /name="robots" content="noindex/);
  assert.match(html, /datetime="2026-12-13T01:02:03.000Z"/);
  assert.match(html, /13 Dec 2026.*01:02.*UTC/);
  assert.match(html, /Bike collection.*78.*Annual servicing.*68/s);
  const overview = html.split('<details class="analysis">')[0];
  assert.ok(overview.includes(idea.freePlan));
  assert.ok(overview.includes(idea.paidPlan));
  for (const value of [report.source, report.target, report.category, ...report.searches,
    idea.model, idea.local, idea.gap, ...idea.businesses, idea.risk, idea.test, ...idea.searches,
    ...[...idea.traction, ...idea.alternatives, ...idea.demand].map(item => item.text),
    idea.acquisition, idea.costControl, "Independent", "Company claim", "Brave", "Luna",
    "partial alternatives found", "no direct match found"]) {
    assert.ok(html.includes(value), value);
  }
  assert.match(html, /href="https:\/\/news\.example\/story\?a=1&amp;b=2"[^>]*>Trade news/);
});

test("a direct match never takes a ranked slot, even in older reports", () => {
  const html = render({ ...report, ideas: [
    { ...idea, title: "Direct rival", status: "direct match found", score: 99 }, idea
  ], rejected: [{ ...idea, title: "Weak lead", reason: "Paid use looks unlikely." }] });
  const [ranked, rejected] = html.split('<details class="rejected">');
  assert.doesNotMatch(ranked, /Direct rival|Weak lead/);
  assert.match(ranked, /class="rank">01.*Bike collection/s);
  assert.match(rejected, /Direct rival/);
  assert.match(rejected, /Weak lead.*Paid use looks unlikely/s);
  assert.match(rejected, /Cycle Co offers drop-off/);
  assert.doesNotMatch(rejected, /class="(?:rank|score)"|Compare all evening slots|Presell five pickups/);
});

test("no supported gap produces an empty state without placeholder recommendations", () => {
  for (const ideas of [[], [{ ...idea, status: "direct match found" }], [{ ...idea, status: "insufficient evidence" }]]) {
    const html = render({ ...report, ideas });
    assert.match(html, /No gap met the criteria/);
    assert.doesNotMatch(html, /class="shortlist"|class="score"|undefined/);
  }
});

test("missing alternatives and demand stay uncertain", () => {
  const html = render({ ...report, category: "", ideas: [{ ...idea, status: "insufficient evidence", alternatives: [], demand: [] }] });
  assert.match(html, /All categories/);
  assert.match(html, /insufficient evidence/);
  assert.match(html, /No alternative verified/);
  assert.match(html, /No demand signal verified/);
  assert.doesNotMatch(html.split("<body>")[1], /no direct match found/i);
});

test("untrusted search and analysis text cannot create HTML or active links", () => {
  const attack = '"><script>alert(1)</script>';
  const html = render({ ...report, target: attack, searches: [attack], ideas: [{
    ...idea, title: attack, freePlan: attack, paidPlan: attack, acquisition: attack, costControl: attack,
    businesses: [attack], traction: [{ ...source, title: attack, url: "javascript:alert(1)" }]
  }], rejected: [{...idea, reason: attack}] });
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script|javascript:/i);
});
