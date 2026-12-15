// Sister-site snapshots and the coverage counts taken from them. Runs inside
// npm run test:registry. Two checks are meant to fail as the data ages or drifts:
//
//   counts     every coverage count in the registries equals the count recorded
//              in data/sister-snapshots/manifest.json, and equals a recount from
//              the snapshots themselves
//   freshness  no snapshot is older than manifest.maxAgeDays; refresh with
//              scripts/snapshot-sister-sites.mjs then apply-sister-snapshots.mjs
//
// REGISTRY_TODAY=YYYY-MM-DD sets the date the freshness check measures from.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyConstituencySnapshots, applyPlaceSnapshots, countCoverage, placeSites, readSnapshots } from "./sister-snapshots.mjs";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(siteRoot, ...parts), "utf8"));
const places = read("src", "data", "registry", "places.json");
const counties = read("src", "data", "registry", "county-councils.json");
const constituencies = read("src", "data", "registry", "constituencies.json");
const loaded = readSnapshots();
const { manifest, snapshots } = loaded;

const dayMs = 24 * 60 * 60 * 1000;
export function staleSnapshots(sites, maxAgeDays, today) {
  return Object.entries(sites)
    .map(([site, entry]) => ({ site, age: Math.floor((Date.parse(today) - Date.parse(entry.accessedDate)) / dayMs) }))
    .filter(({ age }) => age > maxAgeDays)
    .map(({ site, age }) => `${site} snapshot is ${age} days old, over the ${maxAgeDays} day limit`);
}

export function countProblems(recorded, actual, recount) {
  const problems = [];
  for (const [group, sites] of Object.entries(recount)) {
    for (const [site, count] of Object.entries(sites)) {
      if (actual[group]?.[site] !== count) problems.push(`${group} ${site}: registry has ${actual[group]?.[site]}, snapshot recount gives ${count}`);
      if (recorded[group]?.[site] !== count) problems.push(`${group} ${site}: manifest records ${recorded[group]?.[site]}, snapshot recount gives ${count}`);
    }
  }
  return problems;
}

// Snapshot files are what the manifest says they are.
assert.deepEqual(Object.keys(manifest.sites).sort(), [...placeSites].sort(), "there is one snapshot for every sister key");
assert.ok(Number.isInteger(manifest.maxAgeDays) && manifest.maxAgeDays > 0, "the manifest states a maximum snapshot age in days");
for (const [site, entry] of Object.entries(manifest.sites)) {
  const snapshot = snapshots[site];
  assert.equal(snapshot.site, site, `${site} snapshot names its site`);
  assert.equal(entry.file, `${site}-${snapshot.accessedDate}.json`, `${site} snapshot file is named by its access date`);
  assert.equal(entry.accessedDate, snapshot.accessedDate, `${site} manifest date matches the snapshot`);
  assert.equal(entry.urlCount, snapshot.urls.length, `${site} manifest count matches the snapshot`);
  assert.equal(snapshot.urlCount, snapshot.urls.length, `${site} snapshot count matches its list`);
  assert.deepEqual(snapshot.urls, [...new Set(snapshot.urls)].sort(), `${site} snapshot addresses are sorted and unique`);
  assert.ok(snapshot.reads.length > 0, `${site} snapshot records its reads`);
  assert.equal(snapshot.reads[0].url, snapshot.start, `${site} first read is the stated start file`);
  assert.equal(snapshot.reads[0].accessed.slice(0, 10), snapshot.accessedDate, `${site} access date is the first read's date`);
  for (const record of snapshot.reads) {
    assert.equal(record.status, 200, `${site} read ${record.url} succeeded`);
    assert.match(record.sha256, /^[a-f0-9]{64}$/, `${site} read ${record.url} is hashed`);
    assert.match(record.accessed, /^\d{4}-\d{2}-\d{2}T/, `${site} read ${record.url} is dated`);
    assert.equal(new URL(record.url).origin, new URL(snapshot.start).origin, `${site} reads stay on the site's own domain`);
  }
  for (const url of snapshot.urls) assert.ok(new RegExp(snapshot.keep).test(new URL(url).pathname), `${site} ${url} is on a kept route`);
}

// Every file in the folder is a snapshot or the ward evidence the manifest names.
const evidenceEntry = manifest.evidence?.ukelectionsWards;
assert.ok(evidenceEntry && loaded.evidence, "the manifest names the UK Elections ward evidence");
assert.deepEqual(
  fs.readdirSync(path.join(siteRoot, "data", "sister-snapshots")).sort(),
  ["manifest.json", evidenceEntry.file, ...Object.values(manifest.sites).map((entry) => entry.file)].sort(),
  "the snapshot folder holds only the files the manifest names",
);

// Freshness.
const today = process.env.REGISTRY_TODAY ?? new Date().toISOString().slice(0, 10);
assert.deepEqual(staleSnapshots({ ...manifest.sites, ukelectionsWards: { accessedDate: evidenceEntry.read } }, manifest.maxAgeDays, today), [], `snapshots are within ${manifest.maxAgeDays} days of ${today}`);
assert.equal(staleSnapshots({ example: { accessedDate: "2026-01-01" } }, 45, "2026-02-16").length, 1, "the freshness check fails a snapshot 46 days old");
assert.equal(staleSnapshots({ example: { accessedDate: "2026-01-01" } }, 45, "2026-02-15").length, 0, "the freshness check passes a snapshot 45 days old");

// Every address is in its snapshot, and rebuilding from the snapshots changes nothing.
const rebuiltPlaces = structuredClone(places);
const rebuiltCounties = structuredClone(counties);
applyPlaceSnapshots(rebuiltPlaces, rebuiltCounties, loaded);
const rebuiltConstituencies = applyConstituencySnapshots(structuredClone(constituencies), loaded);
assert.deepEqual(places, rebuiltPlaces, "place coverage is exactly what the snapshots confirm");
assert.deepEqual(counties, rebuiltCounties, "county council coverage is exactly what the snapshots confirm");
assert.deepEqual(constituencies, rebuiltConstituencies, "constituency coverage is exactly what the snapshots confirm");
for (const place of Object.values(places)) {
  assert.deepEqual(Object.keys(place.coverage), placeSites, `${place.gss} carries every sister key in order`);
  for (const site of placeSites) {
    const coverage = place.coverage[site];
    if (coverage.hasPage) assert.ok(snapshots[site].urlSet.has(coverage.url), `${place.gss} ${site} address is in the snapshot`);
  }
}

// Counts.
const recount = countCoverage(rebuiltPlaces, rebuiltCounties, rebuiltConstituencies);
const actual = countCoverage(places, counties, constituencies);
assert.deepEqual(countProblems(manifest.coverage, actual, recount), [], "every coverage count agrees with its snapshot");
const tampered = structuredClone(manifest.coverage);
tampered.places.aidoge += 1;
assert.equal(countProblems(tampered, actual, recount).length, 1, "a count that disagrees with its snapshot fails");

console.log(`Sister snapshot checks passed for ${Object.keys(manifest.sites).length} sites, oldest read ${Object.values(manifest.sites).map((entry) => entry.accessedDate).sort()[0]}, limit ${manifest.maxAgeDays} days.`);
