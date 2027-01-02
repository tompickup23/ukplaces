// UK Elections council pages in the place registry, by GSS code and ward code.
// Runs inside npm run test:registry. Reads only committed files.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CODE_PREDECESSORS, acceptedCodes, currentCode, ukeMatch, ukeSlug, ukeUrl, verdictFor } from "./uke-identity.mjs";
import { readSnapshots } from "./sister-snapshots.mjs";
import { method, ukeFiles } from "./snapshot-uke-wards.mjs";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(siteRoot, ...parts), "utf8"));
const places = read("src", "data", "registry", "places.json");
const counties = read("src", "data", "registry", "county-councils.json");
const { predecessors } = read("src", "data", "registry", "gss-predecessors.json");
const { manifest, snapshots, evidence } = readSnapshots();
const sitemap = snapshots.ukelections.urlSet;
const placeCodes = new Set(Object.keys(places));
const slugify = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const total = (wardCodes) => Object.values(wardCodes).reduce((sum, list) => sum + list.length, 0);

// The rule itself.
const page = (code, matchType, wardCodes = {}) => ({ code, name: null, matchType, wardCodes, unplacedWardCodes: [] });
const wards = (lad, n) => ({ [lad]: Array.from({ length: n }, (_, i) => `E0500${String(i).padStart(4, "0")}`) });
assert.equal(ukeMatch("E07000214", undefined).ok, false, "no record, no page");
assert.equal(ukeMatch("E07000214", page(null, "unmatched")).ok, false, "a record with no code is refused");
assert.equal(ukeMatch("E07000214", page("E07000214", "fuzzy")).ok, false, "a name match with no ward code behind it is refused");
assert.equal(ukeMatch("E07000214", page("E07000214", "fuzzy", wards("E07000214", 3))).ok, true, "a name match confirmed by ward codes is kept");
assert.equal(ukeMatch("E07000214", page("E07000214", "exact")).ok, true, "an exact record with no contrary ward code is kept");
assert.equal(ukeMatch("E07000214", page("E07000214", "exact", { ...wards("E07000214", 3), E07000215: ["E05999999"] })).ok, false, "one ward in another council refuses the page");
assert.equal(ukeMatch("E07000215", page("E07000214", "exact", wards("E07000214", 3))).ok, false, "a record under another code is refused");
assert.equal(verdictFor("example", page("E07000214", "exact", wards("E07000214", 3)), new Set(["E07000214"]), new Set()).verdict, "refused", "ward evidence never keeps a page the sitemap does not list");
assert.equal(verdictFor("example", page("E10000030", "exact"), new Set(["E07000214"]), new Set([ukeUrl("example")])).verdict, "refused", "a code that is not a place is refused");
assert.equal(ukeSlug("https://ukelections.co.uk/seats/surrey/"), "surrey");
assert.equal(ukeSlug("https://ukelections.co.uk/seats/parliament/burnley/"), null, "constituency pages are not council pages");

// Barnsley and Sheffield: only their own 2025 predecessors are accepted.
assert.deepEqual(CODE_PREDECESSORS, { E08000038: "E08000016", E08000039: "E08000019" });
for (const [gss, old] of Object.entries(CODE_PREDECESSORS)) {
  const recorded = predecessors[gss];
  assert.equal(recorded?.length, 1, `${gss} has one recorded predecessor`);
  assert.equal(recorded[0].gss, old, `${gss} predecessor matches gss-predecessors.json`);
  assert.equal(recorded[0].from, "2025-04-01", `${gss} code changed on 1 April 2025`);
  assert.equal(currentCode(old), gss);
}
assert.equal(ukeMatch("E08000038", page("E08000016", "exact")).ok, true, "Barnsley's old code is Barnsley");
assert.equal(ukeMatch("E08000039", page("E08000019", "exact")).ok, true, "Sheffield's old code is Sheffield");
assert.equal(ukeMatch("E08000038", page("E08000019", "exact")).ok, false, "Sheffield's old code is not Barnsley");
assert.equal(ukeMatch("E07000240", page("E07000100", "exact")).ok, false, "no other predecessor is accepted");
assert.deepEqual(acceptedCodes("E07000240"), ["E07000240"]);
for (const [gss, slug, count] of [["E08000038", "barnsley", 21], ["E08000039", "sheffield", 28]]) {
  assert.equal(evidence.pages[slug].code, gss, `UK Elections records ${slug} under the 2025 code`);
  assert.deepEqual(Object.keys(evidence.pages[slug].wardCodes), [gss], `${slug} ward codes all lie in ${gss}`);
  assert.equal(evidence.pages[slug].wardCodes[gss].length, count);
  assert.equal(places[gss].coverage.ukelections.url, ukeUrl(slug));
}

// The evidence file: where it was read, and that every saved verdict is the rule's.
assert.equal(manifest.evidence.ukelectionsWards.file, `ukelections-wards-${evidence.read}.json`, "the evidence file is named by its read date");
assert.equal(manifest.evidence.ukelectionsWards.read, evidence.read);
assert.equal(manifest.evidence.ukelectionsWards.commit, evidence.source.commit);
assert.equal(evidence.sitemapSnapshot, manifest.sites.ukelections.file, "verdicts were taken against the saved sitemap snapshot");
assert.equal(evidence.source.repository, "tompickup23/ukelections");
assert.match(evidence.source.commit, /^[0-9a-f]{40}$/);
assert.deepEqual(evidence.source.files.map((file) => file.path), Object.values(ukeFiles));
for (const file of evidence.source.files) assert.match(file.sha256, /^[0-9a-f]{64}$/, `${file.path} is hashed`);
assert.equal(evidence.method, method);
assert.ok(Object.keys(evidence.pages).length > 100, "every UK Elections council slug has a record");
for (const [slug, record] of Object.entries(evidence.pages)) {
  assert.equal(record.url, ukeUrl(slug));
  assert.equal(record.inSitemap, sitemap.has(record.url), `${slug} sitemap flag is right`);
  const { verdict, gss, reason } = verdictFor(slug, record, placeCodes, sitemap);
  assert.deepEqual({ verdict: record.verdict, gss: record.gss, reason: record.reason }, { verdict, gss, reason }, `${slug} saved verdict is the rule's`);
  for (const [lad, codes] of Object.entries(record.wardCodes)) {
    assert.match(lad, /^(?:E0[6-9]|W06|S12)\d{6}$/, `${slug} ward codes are placed in a local authority`);
    for (const code of codes) assert.match(code, /^(?:E05|W05|S13)\d{6}$/, `${slug} ${code} is an ONS ward code`);
  }
}

// The registry agrees with the evidence both ways.
const linked = Object.values(places).filter((place) => place.coverage.ukelections.hasPage);
for (const place of linked) {
  const { slug, url } = place.coverage.ukelections;
  assert.equal(url, ukeUrl(slug));
  assert.equal(evidence.pages[slug]?.verdict, "kept", `${place.gss} ${url} is kept by the evidence`);
  assert.equal(evidence.pages[slug].gss, place.gss, `${place.gss} ${url} is kept for this place`);
  assert.ok(sitemap.has(url), `${place.gss} ${url} is in the sitemap snapshot`);
}
const kept = Object.entries(evidence.pages).filter(([, record]) => record.verdict === "kept");
assert.equal(linked.length, kept.length, "every kept page is linked from its place");

// No two places share a page.
const urls = linked.map((place) => place.coverage.ukelections.url);
assert.equal(new Set(urls).size, urls.length, "no two places share a UK Elections page");

// No district holds its county's page.
const districts = Object.values(places).filter((place) => place.parentGss);
assert.ok(districts.length > 100);
const countySlugs = new Set([...districts.map((place) => slugify(place.county ?? "")), ...Object.values(counties).map((county) => slugify(county.name.replace(/ County Council$/, "")))]);
assert.ok(countySlugs.has("surrey") && countySlugs.has("essex"));
for (const district of districts.filter((place) => place.coverage.ukelections.hasPage)) {
  const { slug } = district.coverage.ukelections;
  assert.equal(countySlugs.has(slug), false, `${district.gss} ${district.name} does not hold the county page ${slug}`);
  assert.equal(evidence.pages[slug].code, district.gss);
}

// Kingston upon Hull and Lincoln: fuzzy name matches that every ward code confirms.
for (const [gss, slug, count] of [["E06000010", "kingston-upon-hull", 21], ["E07000138", "city-of-lincoln", 11]]) {
  const record = evidence.pages[slug];
  assert.equal(record.matchType, "fuzzy", `${slug} is a name match in UK Elections`);
  assert.deepEqual(Object.keys(record.wardCodes), [gss], `${slug} ward codes all lie in ${gss}`);
  assert.equal(record.wardCodes[gss].length, count, `${slug} lists ${count} ward codes`);
  assert.equal(record.verdict, "kept");
  assert.deepEqual(places[gss].coverage.ukelections, { hasPage: true, slug, url: ukeUrl(slug) }, `${gss} links ${slug}`);
}

// Surrey Heath: UK Elections has no page for the district; /seats/surrey/ is the county.
assert.deepEqual(places.E07000214.coverage.ukelections, { hasPage: false, slug: null, url: null }, "Surrey Heath has no UK Elections link");
assert.equal(evidence.pages.surrey.code, null, "UK Elections records no district code for the county page");
assert.equal(evidence.pages.surrey.matchType, "unmatched");
assert.equal(evidence.pages.surrey.verdict, "refused");
assert.equal(evidence.pages.surrey.reason, "UK Elections records no GSS code for this page");
assert.equal(evidence.pages["surrey-heath"], undefined);

// Swindon and Thurrock list wards only under placeholder codes, so no ward code
// confirms or contradicts them. Their records are exact, so they are kept, as before.
for (const [gss, slug, prefix] of [["E06000030", "swindon", "SWD:"], ["E06000034", "thurrock", "THR:"]]) {
  const record = evidence.pages[slug];
  assert.equal(record.matchType, "exact");
  assert.equal(total(record.wardCodes), 0, `${slug} lists no ONS ward code`);
  assert.ok(record.unplacedWardCodes.length > 0 && record.unplacedWardCodes.every((code) => code.startsWith(prefix)), `${slug} lists placeholder codes only`);
  assert.equal(places[gss].coverage.ukelections.url, ukeUrl(slug));
}

console.log(`UK Elections identity checks passed: ${linked.length} places linked, ${Object.keys(evidence.pages).length} pages read, ${kept.length} kept, evidence from ${evidence.source.commit.slice(0, 7)}.`);
