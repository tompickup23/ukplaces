# Operations

## Production monitoring

`.github/workflows/production-monitor.yml` runs the production check every Monday and can be run manually. It requests the configured public site over HTTPS and verifies the home page, the Burnley place and constituency routes, the sitemap, and robots file. It also runs the production dependency audit. Until the GitHub repository and Pages deployment in the release checklist exist, the workflow is present but cannot run there.

For a local deployment check, start the built site and point the command at the local server:

```sh
UKPLACES_MONITOR_URL=http://127.0.0.1:4321 npm run check:production
```

## Weekly source refresh

The weekly refresh automation works from the sibling source repositories named in the build scripts. It only regenerates the local registry, signals, and constituency data from those source files; it must leave unconfirmed fields as `null` and never infer a value, date, URL, or coverage record.

UK Food Hygiene is the one source whose signal input is not committed anywhere: `councils.json` and `meta.json` are gitignored ETL output. Before a refresh, copy both from `vps-main:/root/ukfoodhygiene-release/site/src/data/` (the checkout the live site is built from each night; `/root/ukfoodhygiene` is not refreshed) into `/Users/tompickup/ukfoodhygiene/site/src/data/`. `npm run build:signals` stops with an error when `data_date` is more than seven days old rather than publish a stale figure.

```sh
scp vps-main:/root/ukfoodhygiene-release/site/src/data/councils.json vps-main:/root/ukfoodhygiene-release/site/src/data/meta.json /Users/tompickup/ukfoodhygiene/site/src/data/
```

When a source snapshot changes, run these commands in order:

```sh
npm run build:registry
npm run build:signals
npm run build:constituencies
npm run build:place-constituencies
npm run test:registry
npm run test:signals
npm run test:constituencies
npm run test:source-onboarding
npm run test:house-style
npm run test:school-holidays
npm run lint
BUILD_OG=1 npm run build
npm run check:text-size
npm run check:contrast
npm run check:sitemap
npm run check:metadata
npm run check:parity
npm run audit:prod
```

Review the generated JSON diff before committing. The refresh routine must not push, deploy, alter DNS, or modify a source repository.

## Build checks added in Round 2 (27 September 2026)

- `npm run test:house-style` fails on any em or en dash, literal or entity, under `src/` and `scripts/`.
- `npm run check:metadata` reads every indexable page in `dist/` and fails on a repeated title or description, a description outside 70 to 300 characters, a dash character in either, or an `og:image` that is not in `dist/`. Run it after the build.
- `npm run check:sitemap` also asserts every `lastmod` against its source date.
- `npm run check:contrast` also fails when text set in a source accent has no dark-mode ink override.

All four run in `site-checks.yml` and `deploy.yml`.

## Share cards

`BUILD_OG=1 npm run build` renders 361 place and 650 constituency cards under `dist/og/`; both workflows set it in an `env:` block. The cards took 38 seconds on a GitHub runner (about 4 minutes on the Mac), so the job timeout is 15 minutes. A build without it renders no cards and every page falls back to `/og.png`, so iteration builds stay fast. After editing `src/lib/og.ts` or an endpoint under `src/pages/og/`, delete `.astro/` and `node_modules/.vite/` before rebuilding, or Astro serves the cached endpoint.

## Wikidata identifiers

`src/data/registry/wikidata-by-gss.json` is committed output of `node scripts/build-wikidata-lookup.mjs`, which queries Wikidata SPARQL on P836 (GSS code) and keeps only codes carried by exactly one item. Rerun it by hand after a GSS recode, review the diff, update the pinned count in `scripts/test-registry.mjs`, then run `npm run build:registry`. The registry build never calls Wikidata itself.

## Published registry

`npm run build:registry` writes `src/data/registry/places.json` and the copy sister sites read at `public/data/registry/places.json`; `npm run test:registry` fails if the two differ. It also writes `src/data/registry/county-councils.json`. Council names use the pinned GOV.UK Local Links Manager evidence; see [Council official names](OFFICIAL-NAMES.md) for the refresh and build guards.

### Short-name corrections

The registry normally takes `name` from `areaName` in the asylum data input.
`scripts/place-names.mjs` records an evidenced correction for E07000112,
from Shepway to Folkestone and Hythe. Its source is Folkestone and Hythe
District Council, *Extraordinary meeting, Council, 17 January 2018:
Proposal to change the name of the district, item 75*, dated 17 January 2018.
The [council minutes](https://folkestone-hythe.moderngov.co.uk/ieListDocuments.aspx?CId=122&MeetingId=4420)
record the resolution taking effect on 1 April 2018.

Both the full registry build and `npm run build:registry -- --short-names-only`
apply this correction by GSS code. The focused command regenerates both copies
from the committed snapshot, changing only `name` and retaining key order.
It avoids unrelated sibling data refreshes. The correction accepts the old or
current name and stops if that code acquires an unexpected name.

The same evidence supplies `displayName: "Folkestone and Hythe"` and
`searchNames: ["Folkestone and Hythe", "Shepway"]` in the full build and in
`npm run build:registry -- --display-names-only`. The focused command changes
only those two fields in both committed copies. Folkestone, Hythe and Shepway
each find E07000112. The correction retains `slug: "shepway"`, `officialName`
and all other record fields. Any future slug migration needs a separate coordinated
decision covering UK Places, UK Councils and UK Council Tax, with permanent
redirects, updated sitemaps and canonicals, and IndexNow submissions.

### Ceremonial county evidence

County values now come from `data/ceremonialcounties.json`, independently of sibling
data. Its source is [Schedule 1 of the Lieutenancies Act 1997](https://www.legislation.gov.uk/ukpga/1997/23/schedule/1),
read live on 3 November 2026 through the legislation XML endpoint recorded in the
table. The table contains the source URL, access date, response hash, quoted
entries and a decision note for every registry record.

All 33 London records, all 63 English unitary records and all 36 metropolitan
records were reviewed against the schedule and the legislation incorporated by
paragraph 2(c). The 32 boroughs belong to Greater London. The City of London is
separate under paragraph 4, which treats it as a county for sections 5 and 6.
Fifty unitary records have direct assignments. Twelve more follow paragraph 2(c)
through the structural legislation: the six Berkshire districts, Bristol,
Herefordshire, Rutland, Cornwall, Northumberland and the Isle of Wight. Bristol
uses the statutory county name City of Bristol. Stockton is the only English
blank because the schedule divides it between Durham and North Yorkshire at the
centre of the River Tees. A single county would misrepresent the whole authority.

Paragraph 2(c) incorporates other English counties through the Local Government
Act 1972. The evidence table records eleven additional statutory sources with
their URLs, access dates, response hashes and exact quoted provisions. It also
records the 1973 order naming every metropolitan district within its county,
including Barnsley and Sheffield within South Yorkshire. The existing county
council district relationships are retained, not presented as individually
named entries in this schedule. Wales refers to preserved
counties without listing current principal area membership. Scotland has
lieutenancy areas, and Northern Ireland is outside the schedule. Those existing
blanks are retained and explained in the table. No membership is inferred from
a similar name or a regional label.

`npm run test:counties` checks all 361 county values in both registry copies
against this committed table. It also checks complete coverage, decision notes,
schedule citations and direct assignments against their quoted county entries.
Assignments through paragraph 2(c) must cite the incorporated evidence, and each
metropolitan district must appear in its county entry in the 1973 order. The
test also requires Stockton to be the sole English blank.
`npm run test:registry` runs it too, so both existing CI workflows
include the guard. The registry builder refuses an authority without an evidence
row. Review the live schedule and update the evidence first when adding an
authority or changing a county. Do not regenerate this table from the registry.

For a correction confined to counties, update only the county fields in both
registry copies and run these tests. Do not rebuild signals or unrelated source
coverage. An optional file argument to the county test allows the same assertions
to check an earlier registry snapshot without overwriting the working files.

## Constituency geography

`npm run build:constituencies` fills the PCON code UK Elections leaves null (77 seats in Scotland and Northern Ireland) by an exact, unique match on the official ONS name in `ukelections/data/geography/pcon24-simplified.geojson`; it stops if that match disagrees with any code UK Elections does carry. Each seat's current local authorities (`ladCodes`) come from `ukelections/data/ons-pcon24-lad25-postcode-crosswalk.json` (ONS Postcode Directory), counting a pair only where at least 10 live postcodes fall in both. `lad24cds` keeps the UK Elections list unchanged. Run `build:place-constituencies` after it, because place membership is built from the constituency registry.

## School holiday calendar

The school holiday card reads a verified snapshot exported by UK School Holiday Dates. To refresh it, point the importer at the directory holding the exported `manifest.json` and `calendar-<sha256>.json`:

```sh
node scripts/import-school-holidays.mjs <export directory>
npm run test:school-holidays
```

The importer refuses a snapshot that fails its integrity checks, copies it into `data/school-holidays/`, and updates `card-dates.json`: an education authority's date moves to the new snapshot date only where its card would read differently, so an unchanged calendar leaves every sitemap `lastmod` where it was. It prints how many dates moved. When a change to UK Places code (not a new snapshot) changes what cards show, rerun it on the current export with `--date <the day it ships>`; it refuses a date earlier than the latest card date. It does not delete the superseded `calendar-<sha256>.json`; remove that by hand in the same commit. The card chooses the next break in the reader's browser, so no rebuild is needed when a holiday passes. Nothing refreshes the snapshot on a schedule, so `test:school-holidays` fails once the snapshot's academic year has ended (2026/27 on 31 August 2027): import the next snapshot before then.

## Analytics

The Cloudflare Web Analytics beacon is built in but off until a token exists. To switch it on, create a Web Analytics site for `ukplaces.co.uk` in the Cloudflare dashboard (manual install, not automatic), copy its token from the JavaScript snippet, and set it as the repository variable `CF_BEACON_TOKEN` (Settings, Secrets and variables, Actions, Variables). Both workflows pass it to the build as `PUBLIC_CF_BEACON_TOKEN`. `npm run check:analytics` then requires exactly one beacon with that token on every page and the Cloudflare sentence on `/privacy/`; with no variable it requires no beacon anywhere. The token is public, so a variable rather than a secret. The Cloudflare API token on vps-main can list Web Analytics sites but not create them.

## IndexNow

Every deploy tells IndexNow search engines (Bing and the others that share submissions through `https://api.indexnow.org/indexnow`) which pages changed, and only those. In the build job, before the deploy, `node scripts/indexnow.mjs plan` compares `dist/sitemap.xml` with the live sitemap: a URL is submitted when it is new, when its `lastmod` differs, or when it has gone. Undated URLs already live are left out. After the deploy the `indexnow` job checks that the key file is live, then posts the list. If the live sitemap cannot be read, nothing is submitted and the build shows a warning; it never falls back to submitting everything. The key is public by design: the one `public/<32 hex>.txt` file (now `public/86b4d2de7b2c388aee6abf1824309a17.txt`), which contains its own name. To rotate it, replace that file; `npm run test:indexnow` checks there is exactly one. Google does not take part in IndexNow; the sitemap `lastmod` serves it.

## Council service links

The "Council services" section on a place page links the council's own pages for paying council tax and finding the rubbish collection day, from GOV.UK Local Links Manager's daily export (Open Government Licence v3.0; LGSL 57 and 524, interaction 8, the codes GOV.UK's own pages use). Rebuild it by hand and review the diff before committing:

```sh
npm run build:local-links
npm run test:local-links
```

The build downloads the export once and retains its URL, Last-Modified header, access time and SHA-256 of the complete response bytes in `src/data/local-links.json`. It joins it on GSS code (falling back to an authority's ONS same-name predecessor code, from `src/data/registry/gss-predecessors.json`, where the export still uses the old one), then requests every link itself and publishes only those that return HTTP 200 without landing on a home page; a failure is retried once. Each place records why a link is missing. A place's date moves only when its links change. Northern Ireland has domestic rates, so it gets no council tax link. North Yorkshire and Somerset have no links in the export and no same-name predecessor, so they show none. A few council sites answer intermittently, so the published count varies by one to three links between runs. `gss-predecessors.json` comes from `node scripts/build-gss-predecessors.mjs <Changes.csv> "<edition>"` with the unzipped ONS Code History Database; rerun it after a GSS recode.

## Constituency content dates

The sitemap and WebPage structured data use the later of the MP source snapshot
and the constituency record's last recorded change in UK Places. Source snapshot
dates and the displayed MP source date stay unchanged.

After committing a constituency registry update, run `npm run build:constituency-dates`
from a checkout with the full registry history. Review and commit the resulting
`src/data/registry/constituency-content-dates.json`. Each entry records the content
hash, Git revision and its date. The constituency test refuses stale hashes;
rebuilding unchanged data does not advance its date.

`npm run check:landing` checks source and generated HTML punctuation, place
indexability, Food Hygiene links and FSA provenance, and privacy wording.
`npm run check:sitemap` requires a date and non-empty HTML for every listed URL.
