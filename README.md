# charlesbannister.com

Personal site for Charles Bannister.

Live GitHub Pages URL after the first deploy: `https://charlesbannister.github.io`

Custom domain after DNS: `https://charlesbannister.com`

## Local

```bash
npm test
npm run build
npm run dev
```

The dev server is at `http://localhost:5173`.

## Editing content

`content.md` mirrors the homepage text. In Claude Code: `/sync` refreshes it from `src/index.html`, edit it, then `/publish` applies the edits to the HTML, tests, pushes and checks the live site. The mapping is in `.claude/skills/publish/format.md`. Both commands save a timestamped copy of `content.md` to `content-versions/` before changing anything.

## Deploy

Pushes to `main` run tests, build `dist/`, and publish GitHub Pages.

The `CNAME` file is `charlesbannister.com`. HTTPS on the custom domain only works after DNS points at GitHub Pages.

## Business finder

Run with Node 24 or later, Git, npm, and Codex CLI signed into ChatGPT with access to `gpt-6-luna`. Supply a Brave Search token through `BRAVE_SEARCH_API_KEY` in the process environment or as a macOS Keychain generic password with that service name. Keep credentials outside the repository.

```bash
node tools/businesses/index.mjs
node tools/businesses/index.mjs --target Chicago --category "rental comparison" --problem "compare apartments when heating costs are unknown"
node tools/businesses/index.mjs --source Manchester --target Chicago
node tools/businesses/index.mjs --source Melbourne --target Seattle --limit 2 --preview /tmp/shortlist.html
```

The default run compares the UK with the US. It looks for online products with a permanent useful free plan, a way to reach users, low delivery costs and a paid upgrade. It excludes coaching and teaching. Use `--category` to focus source discovery and `--problem` to specify the question to investigate in the target. Omit both to discover ideas from scratch.

Only supported gaps are ranked. Open “Ideas ruled out” for matches and weak leads. A successful report can have an empty shortlist. The free and paid plans are proposals. Search excerpts cannot establish that a competitor is absent or that customers will pay.

Use explicit countries for ambiguous city names. The finder makes five discovery searches and seven follow-up searches per idea, up to four ideas by default. Use `--limit` for one to eight ideas. Transient search failures can add retries. Luna reads search excerpts. Check the linked sources for context.

**The default command publishes the report, including search terms, to the unlisted but publicly accessible /businesses/ page.** Use `--preview` with a new filename for a local copy only. No schedule runs in the background.

A successful analysis creates a clean temporary checkout of the personal site's remote main branch, builds and tests the site, then pushes only the new report. GitHub Pages deploys after its own checks. A search, validation, build or push failure stops the update. A deployment failure leaves the previous page online. Exit code 2 means Git accepted the report but the page has yet to be verified. Check the Pages workflow before spending more search credits. A later successful deployment can include a previously submitted report.

## Food catalog

Edit the individual dishes in `tools/food-a-la-carte.json` and the reviewed picks for both tabs in `tools/food-popular-picks.json`. Reviewed picks require at least 4.7 out of 5 from 100 ratings on the linked original. Regenerate the site data offline with `python3 tools/update-food-catalog.py`.

Use `python3 tools/update-food-catalog.py --check-source "RecipeTin Eats"` to check publisher metadata. The command also supports `"Good Food"` and accepts repeated `--url` options for candidate links. It checks the publisher's crawler rules and reports the title, author, time and rating when available.

Publisher recipe indexes help find candidates. [Budget Bytes recipe index](https://www.budgetbytes.com/index/) · [King Arthur Baking recipes](https://www.kingarthurbaking.com/recipes)

Meals taken from publisher sites (NHS, Jamie Oliver, RecipeTin Eats, King Arthur Baking and others in the allowed list) live in `tools/food-sourced-meals.json`. Keep the original quantities, write the method in your own words and link the original; no rating threshold applies. BBC sites ask automated tools not to read their recipes, so add those by hand only. Each ingredient must match an item in `src/food/pantry-items.js`; `npm test` lists any that don't.

The à la carte tab also lists every meal that is a single dish. A meal made of several dishes is listed in `src/food/meal-parts.js` with the à la carte dishes it is made of. Food filters (Chicken, Vegetables and so on) come from `src/food/food-types.js`, which reads the title and ingredients, so new dishes are sorted automatically.

## Contact form

The homepage form posts JSON to a small AWS Lambda (function URL) in the Shabba AWS account (`216989108664`, `us-east-2`, stack `charlesbannister-contact-form`). It emails each message to Charles through SES from `me@charlesbannister.com`, with the visitor as Reply-To, then sends the visitor a fixed thank-you email (no form text is echoed, so the form can't be used to send other people's words). The reply text is the `AckText` stack parameter. Spam guards: hidden `website` honeypot, at least 3 seconds on the page, length limits, 5 messages an hour per IP. Logs: CloudWatch `/aws/lambda/charlesbannister-contact-form` (one JSON line per request, no message text).

Code: `infra/contact-form/handler.py`. Deploy after a change: `TO_ADDRESS=<inbox> infra/contact-form/deploy.sh` (works from the Mac, Windows laptop or AWS worker, which all have the `shabba` AWS profile; the recipient defaults to the current one; it refuses to switch sender until SES has verified the domain) (runs `build.py`, which inlines the handler into `template.yaml`; inline code is limited to 4096 bytes). The recipient is a stack parameter so it stays out of this public repo.

## DNS and email for charlesbannister.com

DNS is in Route 53 in the Shabba AWS account (hosted zone `Z04063491WUG4SM3FKBTL`), moved from Namecheap on 2026-11-28. The domain is still registered at Namecheap, which points at the four AWS nameservers. Records: GitHub Pages `A` records and `www` CNAME, SES DKIM CNAMEs, SPF (`include:amazonses.com`), DMARC (`p=none`), and `MX` to SES inbound in us-east-2.

Mail to any `@charlesbannister.com` address is received by SES, stored in S3 for 30 days (`charlesbannister-mail-216989108664`), and forwarded to Charles's inbox by the `charlesbannister-mail-forward` Lambda, from `forwarder@charlesbannister.com` with the sender as Reply-To. Spam and virus failures are dropped. Code: `infra/mail-forward/`; deploy with `infra/mail-forward/deploy.sh` from any of the three machines. Logs: CloudWatch `/aws/lambda/charlesbannister-mail-forward`.
