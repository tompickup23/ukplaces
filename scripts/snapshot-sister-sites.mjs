// Reads each sister site's own sitemap or published council index and saves the
// page addresses, with the URL read, the access time and the SHA-256 of every
// response body, as a dated snapshot under data/sister-snapshots/.
//
//   node scripts/snapshot-sister-sites.mjs [--raw <dir>] [site ...]
//
// Each request is a single GET of a sitemap or index file on one of the estate's
// own domains. A sitemap index is followed one level down, one GET per child
// sitemap. --raw keeps the response bodies in a directory outside the repository
// so the hashes can be checked by hand. Run scripts/apply-sister-snapshots.mjs
// afterwards to rebuild the coverage keys from the new snapshot.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const snapshotDir = path.join(siteRoot, "data", "sister-snapshots");
const rawIndex = process.argv.indexOf("--raw");
const rawDir = rawIndex > -1 ? path.resolve(process.argv[rawIndex + 1]) : null;
// Named sites only, when given; otherwise every site.
const only = process.argv.slice(2).filter((arg, index, args) => !arg.startsWith("--") && args[index - 1] !== "--raw");

// keep: the routes the registry links to. Other addresses (supplier, school and
// article pages) are counted in allUrlCount and covered by the read hash, but not
// stored, so the snapshot stays small.
export const sites = {
  ukelections: { kind: "sitemap", start: "https://ukelections.co.uk/sitemap.xml", keep: /^\/seats\// },
  ukdemographics: { kind: "sitemap", start: "https://ukdemographics.co.uk/sitemap.xml", keep: /^\/(?:places|constituencies)\/[^/]+\/$/ },
  aidoge: { kind: "sitemap", start: "https://aidoge.co.uk/sitemap.xml", keep: /^\/councils\/[^/]+\/$/ },
  asylumstats: { kind: "sitemap", start: "https://asylumstats.co.uk/sitemap.xml", keep: /^\/places\/[^/]+\/$/ },
  ukfoodhygiene: { kind: "sitemap", start: "https://ukfoodhygiene.co.uk/sitemap-index.xml", keep: /^\/councils\/[^/]+\/$/ },
  ukschoolholidaydates: { kind: "sitemap", start: "https://ukschoolholidaydates.co.uk/sitemap-index.xml", keep: /^\/(?:england|scotland|wales|northern-ireland)\/[^/]+\/$/ },
  ukcouncils: { kind: "index", start: "https://ukcouncils.co.uk/council-index.json", keep: /^\/councils\/[^/]+\/$/ },
  ukcounciltax: { kind: "index", start: "https://ukcounciltax.co.uk/council-index.json", keep: /./ },
};

export const keepUrls = (site, urls) => urls.filter((url) => sites[site].keep.test(new URL(url).pathname));

async function get(url, reads) {
  const response = await fetch(url, { headers: { "User-Agent": "ukplaces registry snapshot" }, redirect: "follow" });
  const body = Buffer.from(await response.arrayBuffer());
  const read = {
    url,
    finalUrl: response.url,
    status: response.status,
    accessed: new Date().toISOString(),
    bytes: body.length,
    sha256: createHash("sha256").update(body).digest("hex"),
  };
  reads.push(read);
  if (rawDir) fs.writeFileSync(path.join(rawDir, `${read.sha256}.raw`), body);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return body.toString("utf8");
}

async function sitemap(start, reads) {
  const urls = new Set();
  const queue = [start];
  while (queue.length) {
    const body = await get(queue.shift(), reads);
    const locs = [...body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex\b/.test(body)) queue.push(...locs);
    else for (const loc of locs) urls.add(loc);
  }
  return { urls: [...urls].sort() };
}

async function index(start, reads) {
  const rows = JSON.parse(await get(start, reads));
  if (!Array.isArray(rows)) throw new Error(`${start}: expected an array of council rows`);
  const origin = new URL(start).origin;
  // Keep only the fields the registry joins on; the read hash covers the full body.
  const entries = rows
    .map((row) => ({ gss: row.gss ?? null, slug: row.slug ?? null, url: new URL(row.url, origin).href }))
    .sort((left, right) => left.url.localeCompare(right.url));
  return { entries, urls: entries.map((entry) => entry.url) };
}

async function main() {
  if (rawDir) fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(snapshotDir, { recursive: true });
  const manifestPath = path.join(snapshotDir, "manifest.json");
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : { maxAgeDays: 45, sites: {} };
  for (const [site, config] of Object.entries(sites)) {
    if (only.length && !only.includes(site)) continue;
    const reads = [];
    const result = config.kind === "sitemap" ? await sitemap(config.start, reads) : await index(config.start, reads);
    const accessedDate = reads[0].accessed.slice(0, 10);
    const file = `${site}-${accessedDate}.json`;
    const urls = keepUrls(site, result.urls);
    const entries = result.entries?.filter((entry) => urls.includes(entry.url));
    const snapshot = { site, kind: config.kind, start: config.start, keep: config.keep.source, accessedDate, reads, allUrlCount: result.urls.length, urlCount: urls.length, ...(entries ? { entries } : {}), urls };
    fs.writeFileSync(path.join(snapshotDir, file), `${JSON.stringify(snapshot, null, 2)}\n`);
    manifest.sites[site] = { file, accessedDate, urlCount: urls.length };
    console.log(`${site}: ${urls.length} of ${result.urls.length} addresses kept from ${reads.length} read(s), ${file}`);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
