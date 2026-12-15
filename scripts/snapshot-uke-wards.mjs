// Saves the ward-code evidence for every UK Elections council page as a dated
// file beside the sitemap snapshots, data/sister-snapshots/ukelections-wards-<date>.json.
//
//   node scripts/snapshot-uke-wards.mjs [--repo <path to ukelections clone>]
//
// Reads four committed files from the UK Elections clone with
// `git show origin/main:<path>` (no network request, no working-tree file),
// records the commit and the SHA-256 of each, and writes for every slug UK
// Elections' own record, the ward codes the page lists, the local authority
// ONS places each in, and the verdict of scripts/uke-identity.mjs. Run
// scripts/apply-sister-snapshots.mjs afterwards to rebuild the registry.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEvidence, ukeUrl, verdictFor } from "./uke-identity.mjs";
import { readSnapshots, snapshotDir } from "./sister-snapshots.mjs";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoIndex = process.argv.indexOf("--repo");
const repo = repoIndex > -1 ? path.resolve(process.argv[repoIndex + 1]) : path.join(os.homedir(), "ukelections");
const ref = "origin/main";

export const ukeFiles = {
  identity: "data/identity/council-slug-to-lad24.json",
  wardsMay2026: "data/identity/wards-may-2026.json",
  wards2027: "data/identity/wards-2027.json",
  wardBoundaries: "data/geography/wd26-bgc.geojson",
};

export const method =
  "code, name and matchType are UK Elections' own record for the slug (council-slug-to-lad24.json, made by matching names). " +
  "wardCodes lists the ONS ward codes UK Elections gives for the slug (wards-may-2026.json and wards-2027.json, local tier), " +
  "grouped by the local authority ONS places each in: LAD26CD in ONS Wards (May 2026) Boundaries UK BGC as UK Elections commits it (wd26-bgc.geojson). " +
  "unplacedWardCodes are listed codes that file does not hold, such as placeholders for wards drawn after May 2026. " +
  "inSitemap says whether the page address is in the saved UK Elections sitemap snapshot. " +
  "verdict, gss and reason come from scripts/uke-identity.mjs.";

function main() {
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const commit = git("rev-parse", ref).trim();
  const bodies = Object.fromEntries(Object.entries(ukeFiles).map(([key, file]) => [key, git("show", `${commit}:${file}`)]));

  const wardToLad = {};
  for (const feature of JSON.parse(bodies.wardBoundaries).features) wardToLad[feature.properties.WD26CD] = feature.properties.LAD26CD;
  const wards = [...JSON.parse(bodies.wardsMay2026).wards, ...JSON.parse(bodies.wards2027).wards];
  const evidence = buildEvidence(JSON.parse(bodies.identity), wards, wardToLad);

  const places = JSON.parse(fs.readFileSync(path.join(siteRoot, "src", "data", "registry", "places.json"), "utf8"));
  const { manifest, snapshots } = readSnapshots();
  const placeCodes = new Set(Object.keys(places));
  const pages = {};
  for (const [slug, page] of Object.entries(evidence)) {
    const inSitemap = snapshots.ukelections.urlSet.has(ukeUrl(slug));
    pages[slug] = { url: ukeUrl(slug), inSitemap, ...page, ...verdictFor(slug, page, placeCodes, snapshots.ukelections.urlSet) };
  }

  const read = new Date().toISOString().slice(0, 10);
  const file = `ukelections-wards-${read}.json`;
  const record = {
    site: "ukelections",
    kind: "ward-evidence",
    read,
    sitemapSnapshot: manifest.sites.ukelections.file,
    source: {
      repository: "tompickup23/ukelections",
      ref,
      commit,
      files: Object.entries(ukeFiles).map(([key, filePath]) => ({ path: filePath, sha256: createHash("sha256").update(bodies[key]).digest("hex") })),
    },
    method,
    rule: "scripts/uke-identity.mjs",
    pages,
  };
  const previous = manifest.evidence?.ukelectionsWards?.file;
  if (previous && previous !== file) fs.rmSync(path.join(snapshotDir, previous), { force: true });
  fs.writeFileSync(path.join(snapshotDir, file), `${JSON.stringify(record, null, 2)}\n`);
  manifest.evidence = { ...manifest.evidence, ukelectionsWards: { file, read, commit } };
  fs.writeFileSync(path.join(snapshotDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const kept = Object.values(pages).filter((page) => page.verdict === "kept").length;
  console.log(`UK Elections ward evidence: ${Object.keys(pages).length} slugs, ${kept} kept, from ${commit.slice(0, 7)}, ${file}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
