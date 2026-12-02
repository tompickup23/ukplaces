// Rebuilds every sister-site coverage key in the committed registries from the
// snapshots in data/sister-snapshots/, without re-reading any sibling repository,
// and records the resulting counts in the snapshot manifest.
//
//   node scripts/apply-sister-snapshots.mjs [--dry-run]
//
// Run after scripts/snapshot-sister-sites.mjs. For constituencies, run
// scripts/build-constituency-dates.mjs after committing, as for any registry change.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyConstituencySnapshots, applyPlaceSnapshots, countCoverage, readSnapshots, snapshotDir } from "./sister-snapshots.mjs";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
const file = (...parts) => path.join(siteRoot, ...parts);
const read = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));
const write = (filePath, value) => fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);

const placesPath = file("src", "data", "registry", "places.json");
const countiesPath = file("src", "data", "registry", "county-councils.json");
const constituenciesPath = file("src", "data", "registry", "constituencies.json");

const places = read(placesPath);
const counties = read(countiesPath);
const constituencies = read(constituenciesPath);
const before = countCoverage(places, counties, constituencies);

const loaded = readSnapshots();
applyPlaceSnapshots(places, counties, loaded);
applyConstituencySnapshots(constituencies, loaded);
const after = countCoverage(places, counties, constituencies);

for (const group of Object.keys(after)) {
  console.log(group);
  console.table(Object.fromEntries(Object.keys(after[group]).map((site) => [site, { before: before[group][site] ?? 0, after: after[group][site] }])));
}

if (!dryRun) {
  write(placesPath, places);
  write(file("public", "data", "registry", "places.json"), places);
  write(countiesPath, counties);
  write(constituenciesPath, constituencies);
  write(file("public", "data", "registry", "constituencies.json"), constituencies);
  write(path.join(snapshotDir, "manifest.json"), { ...loaded.manifest, coverage: after });
  console.log("Wrote the registries and the manifest coverage counts.");
}
