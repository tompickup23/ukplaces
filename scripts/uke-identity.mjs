/**
 * Which place a UK Elections council page belongs to, by GSS code.
 *
 * UK Elections' slug to LAD24 map (data/identity/council-slug-to-lad24.json in
 * the ukelections repository) was made by matching area names, and records
 * how: "exact", "fuzzy" or "unmatched". Until December 2026 its fuzzy row for
 * "surrey" named Surrey Heath, E07000214, but /seats/surrey/ is the Surrey
 * County Council page. A name is not a code, so this module also uses the codes UK Elections
 * itself publishes for each page: the ONS ward code of every ward it lists,
 * each placed in its local authority by LAD26CD in the ONS Wards (May 2026)
 * boundaries that UK Elections commits (data/geography/wd26-bgc.geojson).
 *
 * The same rule as UK Councils (scripts/lib/uke-identity.mjs, pull request 81
 * there), ported rather than imported so this repository builds on its own.
 * A UK Elections page is kept for a place only when all of these hold:
 *   1. UK Elections' own record for the slug names the place's GSS code, or the
 *      one predecessor code ONS records for it (Barnsley and Sheffield only).
 *   2. Every ward code on the page that ONS places lies in that place.
 *   3. A record UK Elections marks as anything other than "exact" is confirmed
 *      by at least one such ward code. A name match alone is not enough.
 * The registry then also needs the page address in the saved UK Elections
 * sitemap snapshot: ward evidence never creates a link the sitemap lacks.
 *
 * Pure functions only: importing this file reads nothing.
 */

/**
 * Barnsley (E08000038) and Sheffield (E08000039) took new codes on 1 April 2025
 * under The Barnsley and Sheffield (Boundary Changes) Order 2024 (SI 1328/2024),
 * as src/data/registry/gss-predecessors.json records from the ONS Code History
 * Database (June 2026), Changes table. The council is the same body either side
 * of the change, so a page UK Elections recorded under the old code is still
 * that council's page. Only these two pairs are accepted: the older entries in
 * gss-predecessors.json (Bedford, Northumberland, St Albans and others) are
 * changes of area as well as of code, and no UK Elections record uses them.
 */
export const CODE_PREDECESSORS = Object.freeze({
  E08000038: "E08000016",
  E08000039: "E08000019",
});

/** The codes a UK Elections record may carry and still be this place. */
export function acceptedCodes(gss) {
  return CODE_PREDECESSORS[gss] ? [gss, CODE_PREDECESSORS[gss]] : [gss];
}

/** The current code for a code UK Elections recorded, moving only the two pairs above. */
export function currentCode(code) {
  return Object.entries(CODE_PREDECESSORS).find(([, old]) => old === code)?.[0] ?? code;
}

export const ukeUrl = (slug) => `https://ukelections.co.uk/seats/${slug}/`;

/** The slug of a UK Elections council page address, or null. */
export function ukeSlug(url) {
  const match = /^https:\/\/ukelections\.co\.uk\/seats\/([a-z0-9-]+)\/$/.exec(url ?? "");
  return match ? match[1] : null;
}

/**
 * One evidence record per UK Elections council slug, listing every ward code.
 *
 * @param {{map: Record<string, {lad24cd: string | null, lad_name?: string | null, match_type: string}>}} identity
 *   council-slug-to-lad24.json
 * @param {{council_slug: string, gss_code?: string, tier?: string}[]} wards
 *   ward rows from wards-may-2026.json and wards-2027.json
 * @param {Record<string, string>} wardToLad ONS ward code (WD26CD) to LAD26CD
 */
export function buildEvidence(identity, wards, wardToLad) {
  const codes = new Map();
  for (const ward of wards) {
    if (!ward.council_slug || !ward.gss_code) continue;
    if (ward.tier && ward.tier !== "local") continue;
    if (!codes.has(ward.council_slug)) codes.set(ward.council_slug, new Set());
    codes.get(ward.council_slug).add(ward.gss_code);
  }
  const pages = {};
  for (const [slug, entry] of Object.entries(identity.map ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const placed = {};
    const unplaced = [];
    for (const code of [...(codes.get(slug) ?? [])].sort()) {
      const lad = wardToLad[code];
      if (lad) (placed[lad] ??= []).push(code);
      else unplaced.push(code);
    }
    pages[slug] = {
      code: entry.lad24cd ?? null,
      name: entry.lad_name ?? null,
      matchType: entry.match_type,
      wardCodes: Object.fromEntries(Object.entries(placed).sort(([a], [b]) => a.localeCompare(b))),
      unplacedWardCodes: unplaced,
    };
  }
  return pages;
}

const wardCount = (page) => Object.values(page.wardCodes).reduce((sum, list) => sum + list.length, 0);

/**
 * Whether the UK Elections page with this evidence belongs to the place with
 * this GSS code. Returns `how` when it does and `reason` when it does not.
 *
 * @param {string} gss
 * @param {{code: string | null, matchType: string, wardCodes: Record<string, string[]>} | undefined} page
 * @returns {{ok: true, how: string} | {ok: false, reason: string}}
 */
export function ukeMatch(gss, page) {
  if (!page) return { ok: false, reason: "UK Elections has no identity record for this page" };
  if (!page.code) return { ok: false, reason: "UK Elections records no GSS code for this page" };
  if (!acceptedCodes(gss).includes(page.code)) {
    return { ok: false, reason: `UK Elections records this page under ${page.code}, not ${gss}` };
  }
  const elsewhere = Object.keys(page.wardCodes).filter((lad) => lad !== gss);
  if (elsewhere.length) return { ok: false, reason: `the page lists wards that ONS places in ${elsewhere.join(" and ")}` };
  const wards = wardCount(page);
  if (page.matchType !== "exact" && wards === 0) {
    return { ok: false, reason: `UK Elections matched this page by name only (${page.matchType}) and no ward code confirms it` };
  }
  const code = page.code === gss ? "same GSS code" : `ONS predecessor code ${page.code}`;
  const how = wards
    ? `UK Elections record (${page.matchType}, ${code}); ${wards} ward code${wards === 1 ? "" : "s"}, all in ${gss}`
    : `UK Elections record (${page.matchType}, ${code}); no ward code ONS places`;
  return { ok: true, how };
}

/**
 * The verdict for one slug: which registry place, if any, keeps the page.
 *
 * @param {string} slug
 * @param {object} page evidence from buildEvidence
 * @param {Set<string>} placeCodes GSS codes in the place registry
 * @param {Set<string>} sitemap UK Elections addresses in the saved sitemap snapshot
 * @returns {{verdict: "kept", gss: string, reason: string} | {verdict: "refused", gss: null, reason: string}}
 */
export function verdictFor(slug, page, placeCodes, sitemap) {
  const refused = (reason) => ({ verdict: "refused", gss: null, reason });
  if (!page.code) return refused(ukeMatch(null, page).reason);
  const gss = currentCode(page.code);
  if (!placeCodes.has(gss)) return refused(`${gss} is not a place in the registry`);
  const match = ukeMatch(gss, page);
  if (!match.ok) return refused(match.reason);
  if (!sitemap.has(ukeUrl(slug))) return refused(`${ukeUrl(slug)} is not in the saved UK Elections sitemap`);
  return { verdict: "kept", gss, reason: match.how };
}
