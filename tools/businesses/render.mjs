const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = value => String(value).replace(/[&<>"']/g, char => entities[char]);

function citation({ kind, url, title, text, quote }) {
  const label = kind === "independent" ? "Independent" : kind === "company" ? "Company claim" : "Other source";
  const link = URL.parse(url);
  const reference = link && ["https:", "http:"].includes(link.protocol) && !link.username && !link.password
    ? `<a href="${escape(link.href)}" target="_blank" rel="noopener noreferrer">${escape(title || link.hostname)}</a>`
    : "Link unavailable";
  return `<li class="finding">${escape(text)}
    <div class="reference">${label} · ${reference}</div>
    ${quote ? `<details class="excerpt"><summary>Search excerpt</summary><q>${escape(quote)}</q></details>` : ""}</li>`;
}

function evidence(heading, entries, empty) {
  const body = entries.length
    ? `<ul class="evidence">${entries.map(citation).join("")}</ul>`
    : `<p>${empty} in these results.</p>`;
  return `<section class="findings"><h3>${heading}</h3>${body}</section>`;
}

function queries(label, searches) {
  return `<details class="searches">
    <summary>${label} (${searches.length})</summary>
    <ul class="queries">${searches.map(q => `<li>${escape(q)}</li>`).join("")}</ul>
  </details>`;
}

function analysis(idea, shortlisted) {
  return `<details class="analysis">
      <summary>${shortlisted ? "Evidence and test" : "Evidence"} <span class="visually-hidden">for ${escape(idea.title)}</span></summary>
      <div class="findings-grid">
        <section class="findings"><h3>How it works</h3><p>${escape(idea.model)}</p></section>
        <section class="findings"><h3>Why location matters</h3><p>${escape(idea.local)}</p></section>
        <section class="findings"><h3>Source businesses</h3><p>${idea.businesses.map((name,i) => {
          const url = URL.parse(idea.businessLinks?.[i]);
          return url && ["https:","http:"].includes(url.protocol) && !url.username && !url.password
            ? `<a href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${escape(name)}</a>` : escape(name);
        }).join(" · ")}</p></section>
        ${evidence("Traction", idea.traction, "No traction verified")}
        ${evidence("Closest alternatives", idea.alternatives, "No alternative verified")}
        ${evidence("Local demand", idea.demand, "No demand signal verified")}
        <section class="findings"><h3>What could get in the way</h3><p>${escape(idea.risk)}</p></section>
        ${shortlisted ? `
        <section class="findings"><h3>How to reach users</h3><p>${escape(idea.acquisition)}</p></section>
        <section class="findings"><h3>How to keep costs low</h3><p>${escape(idea.costControl)}</p></section>
        <section class="trial"><h3>Cheapest test</h3><p>${escape(idea.test)}</p></section>` : ""}
      </div>
      ${queries("Searches for this idea", idea.searches)}
    </details>`;
}

function opportunity(idea, index) {
  return `<li class="opportunity">
    <div class="rank">${String(index + 1).padStart(2, "0")}</div>
    <h2>${escape(idea.title)}</h2>
    <div class="score">${escape(idea.score)}<small>/100</small></div>
    <p class="status" data-match="${escape(idea.status)}">${escape(idea.status)}</p>
    <p class="gap">${escape(idea.gap)}</p>
    <div class="offer">
      <section class="free-plan"><h3>Proposed free plan</h3><p>${escape(idea.freePlan)}</p></section>
      <section class="paid-plan"><h3>Paid upgrade</h3><p>${escape(idea.paidPlan)}</p></section>
    </div>
    ${analysis(idea, true)}
  </li>`;
}

function results(report) {
  const shortlist = [];
  const rejected = [...(report.rejected ?? [])];
  for (const idea of report.ideas) {
    const eligible = ["no direct match found", "partial alternatives found"].includes(idea.status);
    if (eligible && idea.freePlan && idea.paidPlan && idea.acquisition && idea.costControl) shortlist.push(idea);
    else rejected.push(idea);
  }
  const ranked = shortlist.length
    ? `<ol class="shortlist" aria-label="Ranked shortlist">${shortlist.map(opportunity).join("")}</ol>`
    : `<section class="empty"><h2>No gap met the criteria</h2>
      <p>This search found no clear unmet need that a free online product could address.</p></section>`;
  if (!rejected.length) return ranked;
  return `${ranked}
    <details class="rejected">
      <summary>Ideas ruled out (${rejected.length})</summary>
      <ul class="unranked">${rejected.map(idea => `
        <li class="excluded">
          <h2>${escape(idea.title)}</h2>
          <p class="status">${escape(idea.status)}</p>
          <p class="reason">${escape(idea.reason || idea.gap)}</p>
          ${analysis(idea, false)}
        </li>`).join("")}</ul>
    </details>`;
}

export function render(report) {
  const updated = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC"
  }).format(new Date(report.updatedAt));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<title>Business opportunities · ${escape(report.source)} to ${escape(report.target)}</title>
<style>${styles}</style>
</head>
<body>
<header class="publication">
  <strong>Business opportunities</strong>
  <div class="updated">Last updated <time datetime="${escape(report.updatedAt)}">${updated} UTC</time></div>
</header>
<main>
  <div class="comparison">
    <h1>${escape(report.source)} <span class="direction">→</span> <em>${escape(report.target)}</em></h1>
    <p class="category">${escape(report.category || "All categories")}</p>
  </div>
  <p class="limits">Online products with a useful free plan and a reason to upgrade. Coaching and teaching are excluded.</p>
  ${results(report)}
</main>
<footer class="method">
  <h2>How to read the ranking</h2>
  <p>Luna analysed Brave Search excerpts for traction, customer demand and a specific need that existing options leave open. The shortlist excludes direct matches and ideas with insufficient evidence. A missing result alone never proves a gap.</p>
  <p>We checked local terms, customer problems, online alternatives, substitutes and past closures. The proposed plans and tests are hypotheses. Check the linked sources before investing.</p>
  ${queries("All searches", report.searches)}
</footer>
</body>
</html>
`;
}

const styles = `
:root {
  color-scheme: dark;
  --ink: #e8ecdc;
  --cream: #101a15;
  --lime: #d6ee85;
  --line: #33443a;
  --muted: #b2bfaf;
  --leaf: #b9db6a;
  --amber: #f1c994;
}
* { box-sizing: border-box }
body {
  margin: auto;
  width: min(1180px, 90%);
  background: var(--cream);
  color: var(--ink);
  font: 17px/1.5 system-ui, sans-serif;
  overflow-wrap: anywhere;
}
h1, h2, h3, p, ol, ul { margin: 0; padding: 0 }
p, li.finding { max-width: 70ch }
h1, h2 { line-height: 1.1; letter-spacing: -.045em; text-wrap: balance }
h1 { font-size: clamp(44px, 6vw, 80px) }
h1 em, .rank { font-family: Georgia, serif; font-weight: 400; color: var(--leaf) }
h2 { font-size: clamp(24px, 2.4vw, 32px) }
h3 { font-size: 17px; margin-bottom: 6px }
.publication, .comparison {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 24px;
}
.publication { padding-block: 22px; border-bottom: 1px solid var(--line) }
.publication strong { font-size: 21px; letter-spacing: -.04em }
.updated, .limits, .reference, small, .queries { font-size: 15px; color: var(--muted) }
time { color: var(--ink); white-space: nowrap }
.comparison { padding-block: clamp(30px, 5vw, 60px) 14px }
.direction { font-weight: 400; color: var(--muted) }
.category { color: var(--lime); font-size: 19px }
.limits { max-width: none; margin-bottom: 32px }
.shortlist, .evidence, .unranked { list-style: none }
.empty, .excluded, .rejected { border-top: 1px solid var(--line); padding-block: 22px }
.empty p, .excluded p { margin-top: 8px }
.excluded h2 { font-size: 22px }
.offer { grid-area: offer; display: grid; grid-template-columns: 1fr 1fr; gap: 20px 4%; margin-block: 12px; font-size: 16px }
.free-plan h3 { color: var(--lime) }
.opportunity {
  display: grid;
  grid-template-columns: 60px minmax(0, 1fr) auto auto;
  grid-template-areas: "rank title status score" ". gap gap gap" ". offer offer offer" ". analysis analysis analysis";
  gap: 8px 26px;
  padding-block: 30px 20px;
  align-items: baseline;
  border-top: 1px solid var(--line);
}
.rank { grid-area: rank; font-size: 32px; font-variant-numeric: tabular-nums }
.opportunity h2 { grid-area: title }
.score { grid-area: score; font-size: 21px; font-weight: 650; text-align: right; min-width: 4em }
.score small { font-weight: 400 }
.gap { grid-area: gap }
.status { grid-area: status; font-size: 15px; color: var(--muted) }
.status::first-letter { text-transform: uppercase }
.status[data-match="partial alternatives found"] { color: var(--amber) }
.status[data-match="no direct match found"] { color: var(--lime) }
.analysis { grid-area: analysis }
summary, a { color: var(--lime); text-underline-offset: .2em }
summary { cursor: pointer; width: fit-content; padding: 10px 0; font-size: 16px; font-weight: 600 }
summary:hover, a:hover { text-decoration: underline; text-decoration-thickness: 2px }
:focus-visible { outline: 2px solid var(--lime); outline-offset: 4px }
.visually-hidden { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden }
.findings-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 28px 4%; margin: 20px 0 }
.findings, .trial { font-size: 16px }
.findings { color: var(--muted) }
h3 { color: var(--ink) }
.finding + .finding { margin-top: 18px }
.reference { margin-top: 6px }
.excerpt summary { font-size: 14px; font-weight: 400; padding: 4px 0 }
.trial { grid-column: span 2 }
.trial h3 { color: var(--lime) }
.queries { padding-left: 20px; margin-block: 8px; columns: 2; column-gap: 48px }
.queries li { break-inside: avoid; margin-bottom: 6px }
.method { border-top: 1px solid var(--line); padding: 36px 0 70px }
.method p { color: var(--muted); margin: 14px 0 8px }
@media(max-width: 860px) {
  .opportunity {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: "rank title score" "status status status" "gap gap gap" "offer offer offer" "analysis analysis analysis";
    column-gap: 12px;
  }
  .rank { font-size: 23px }
  .score { font-size: 18px; min-width: auto }
  .findings-grid, .offer { grid-template-columns: 1fr; gap: 20px }
  .trial { grid-column: auto }
  .queries { columns: 1 }
}
`;
