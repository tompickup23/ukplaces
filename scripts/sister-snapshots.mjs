// Sister-site coverage taken from the dated snapshots in data/sister-snapshots/.
//
// A page address is kept in the registry only when it appears in that site's
// snapshot. Four of the five older place keys keep the slug their own builder
// found and lose it when the address is not in the snapshot. The rest are built
// here from the saved files alone:
//
//   ukelections           the ward-code evidence (ukelections-wards-<date>.json,
//                         rule in uke-identity.mjs): a page is kept for the place
//                         its verdict names, and only when the address is also in
//                         the sitemap snapshot
//   ukcouncils            council-index.json, joined on slug (UK Councils builds
//                         its council pages on the UK Places slug)
//   ukcounciltax          council-index.json, joined on its gss field
//   ukschoolholidaydates  the committed calendar feed gives GSS to page address
//                         (data/school-holidays); the sitemap confirms it exists.
//                         A row under an ONS same-name predecessor code counts, as
//                         in calendar-contract.mjs (Barnsley, Sheffield).
//
// Used by build-registry.mjs and build-constituencies.mjs, by the
// apply-sister-snapshots.mjs command, and by the snapshot test.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ukeUrl, verdictFor } from "./uke-identity.mjs";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const snapshotDir = path.join(siteRoot, "data", "sister-snapshots");

// Place coverage keys in registry order. The first five predate the snapshots.
export const placeSites = ["ukelections", "ukdemographics", "aidoge", "asylumstats", "ukfoodhygiene", "ukcouncils", "ukcounciltax", "ukschoolholidaydates"];
const legacyPlaceSites = new Set(placeSites.slice(1, 5));

export function readSnapshots() {
  const manifest = JSON.parse(fs.readFileSync(path.join(snapshotDir, "manifest.json"), "utf8"));
  const snapshots = {};
  for (const [site, entry] of Object.entries(manifest.sites)) {
    const snapshot = JSON.parse(fs.readFileSync(path.join(snapshotDir, entry.file), "utf8"));
    snapshots[site] = { ...snapshot, urlSet: new Set(snapshot.urls) };
  }
  const evidenceFile = manifest.evidence?.ukelectionsWards?.file;
  const evidence = evidenceFile ? JSON.parse(fs.readFileSync(path.join(snapshotDir, evidenceFile), "utf8")) : null;
  return { manifest, snapshots, evidence };
}

function readCalendar() {
  const calendarManifest = JSON.parse(fs.readFileSync(path.join(siteRoot, "data", "school-holidays", "manifest.json"), "utf8"));
  return JSON.parse(fs.readFileSync(path.join(siteRoot, "data", "school-holidays", calendarManifest.file), "utf8"));
}

const none = () => ({ hasPage: false, slug: null, url: null });
const page = (url) => ({ hasPage: true, slug: new URL(url).pathname.split("/").filter(Boolean).at(-1), url });

/**
 * UK Elections council page by place GSS, from the ward evidence. The verdict is
 * worked out again here rather than read from the file, so an edited verdict
 * cannot add a link, and two slugs kept for one place stop the build.
 */
function ukelectionsByGss(evidence, placeCodes, snapshot) {
  if (!evidence) throw new Error("No UK Elections ward evidence: run scripts/snapshot-uke-wards.mjs.");
  const byGss = new Map();
  for (const [slug, page] of Object.entries(evidence.pages)) {
    const { verdict, gss } = verdictFor(slug, page, placeCodes, snapshot.urlSet);
    if (verdict !== "kept") continue;
    if (byGss.has(gss)) throw new Error(`UK Elections pages ${byGss.get(gss)} and ${slug} are both kept for ${gss}.`);
    byGss.set(gss, slug);
  }
  return byGss;
}

function lookups(snapshots, evidence, placeCodes) {
  const ukcouncilsBySlug = new Map(snapshots.ukcouncils.entries.map((entry) => [entry.slug, entry.url]));
  const ukcounciltaxByGss = new Map();
  for (const entry of snapshots.ukcounciltax.entries) {
    if (ukcounciltaxByGss.has(entry.gss)) throw new Error(`UK Council Tax index lists ${entry.gss} twice.`);
    ukcounciltaxByGss.set(entry.gss, entry.url);
  }
  const holidaysByGss = new Map(
    Object.values(readCalendar().authorities)
      .filter((authority) => authority.scope === "authority" && snapshots.ukschoolholidaydates.urlSet.has(authority.url))
      .map((authority) => [authority.gss, authority.url]),
  );
  const { predecessors } = JSON.parse(fs.readFileSync(path.join(siteRoot, "src", "data", "registry", "gss-predecessors.json"), "utf8"));
  const holidaysFor = (gss) => [gss, ...(predecessors[gss] ?? []).map((entry) => entry.gss)].map((code) => holidaysByGss.get(code)).find(Boolean);
  return { ukcouncilsBySlug, ukcounciltaxByGss, holidaysFor, ukelectionsByGss: ukelectionsByGss(evidence, placeCodes, snapshots.ukelections) };
}

function checked(coverage, snapshot) {
  return coverage?.hasPage && snapshot.urlSet.has(coverage.url) ? { ...coverage } : none();
}

/** Coverage for one place or county council, every key confirmed by its snapshot. */
function coverageFor(gss, slug, existing, snapshots, maps) {
  const coverage = {};
  const uke = maps.ukelectionsByGss.get(gss);
  coverage.ukelections = uke ? { hasPage: true, slug: uke, url: ukeUrl(uke) } : none();
  for (const site of placeSites) {
    if (legacyPlaceSites.has(site)) coverage[site] = checked(existing?.[site], snapshots[site]);
  }
  const ukc = slug ? maps.ukcouncilsBySlug.get(slug) : null;
  coverage.ukcouncils = ukc ? page(ukc) : none();
  const ukct = maps.ukcounciltaxByGss.get(gss);
  coverage.ukcounciltax = ukct ? page(ukct) : none();
  const holidays = maps.holidaysFor(gss);
  coverage.ukschoolholidaydates = holidays ? page(holidays) : none();
  return coverage;
}

/** Rewrites registry coverage and the county council keys in place from the snapshots. */
export function applyPlaceSnapshots(registry, countyCouncils, { snapshots, evidence } = readSnapshots()) {
  const maps = lookups(snapshots, evidence, new Set(Object.keys(registry)));
  for (const [gss, place] of Object.entries(registry)) {
    place.coverage = coverageFor(gss, place.slug, place.coverage, snapshots, maps);
  }
  // Neither UK Councils nor UK Council Tax has county council pages, so county
  // records carry only AI DOGE and the school holiday page. County GSS codes are
  // not place codes, so no UK Elections page is kept for them here.
  for (const [gss, county] of Object.entries(countyCouncils)) {
    const coverage = coverageFor(gss, null, { aidoge: county.aidoge }, snapshots, maps);
    county.aidoge = coverage.aidoge;
    county.ukschoolholidaydates = coverage.ukschoolholidaydates;
  }
  return { registry, countyCouncils };
}

/** Adds the constituency ukelections key and checks ukdemographics against its snapshot. */
export function applyConstituencySnapshots(constituencies, { snapshots } = readSnapshots()) {
  for (const [slug, record] of Object.entries(constituencies)) {
    const ukeUrl = `https://ukelections.co.uk/seats/parliament/${slug}/`;
    record.ukdemographics = checked(record.ukdemographics, snapshots.ukdemographics);
    record.ukelections = snapshots.ukelections.urlSet.has(ukeUrl) ? { hasPage: true, slug, url: ukeUrl } : none();
  }
  return constituencies;
}

/** Counts of hasPage per key, as the manifest records them. */
export function countCoverage(registry, countyCouncils, constituencies) {
  const count = (records, read) => Object.values(records).filter((record) => read(record)?.hasPage).length;
  return {
    places: Object.fromEntries(placeSites.map((site) => [site, count(registry, (place) => place.coverage[site])])),
    countyCouncils: Object.fromEntries(["aidoge", "ukschoolholidaydates"].map((site) => [site, count(countyCouncils, (county) => county[site])])),
    constituencies: Object.fromEntries(["ukelections", "ukdemographics"].map((site) => [site, count(constituencies, (record) => record[site])])),
  };
}
