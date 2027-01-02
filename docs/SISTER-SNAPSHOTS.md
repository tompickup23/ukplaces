# Sister-site snapshots

The place and constituency registries link to pages on the sister sites. A page
address enters a registry only when it is in that site's own sitemap or
published council index, read on a recorded date and saved under
`data/sister-snapshots/`.

## Files

- `manifest.json`: the current snapshot file for each site, `maxAgeDays` (the
  oldest a snapshot may be before the tests fail) and `coverage`, the counts the
  registries must hold.
- `<site>-<YYYY-MM-DD>.json`: one site's read. `reads` lists every file fetched
  with its URL, final URL, HTTP status, access time, size and the SHA-256 of the
  response body. `allUrlCount` is every address in the sitemap; `urls` keeps
  only the routes the registry links to (`keep`), so supplier, school and
  article pages are counted but not stored. Index snapshots also keep
  `entries`, the GSS code or slug each address is listed under.
- `ukelections-wards-<YYYY-MM-DD>.json`: the evidence for every UK Elections
  council page, read from the UK Elections repository by
  `scripts/snapshot-uke-wards.mjs` with `git show origin/main:<path>`. It records
  the commit and the SHA-256 of the four files read, and for each slug UK
  Elections' own record (`code`, `name`, `matchType`), the ONS ward codes the
  page lists grouped by the local authority ONS places each in (`wardCodes`,
  LAD26CD from ONS Wards May 2026), the codes ONS does not place
  (`unplacedWardCodes`), whether the address is in the sitemap snapshot, and the
  verdict with its reason. The manifest names it under `evidence`.

| Key | Read | Joined on |
| --- | --- | --- |
| ukelections | `https://ukelections.co.uk/sitemap.xml` | ward evidence, by GSS code (places); constituency slug (constituencies) |
| ukdemographics | `https://ukdemographics.co.uk/sitemap.xml` | existing slug |
| aidoge | `https://aidoge.co.uk/sitemap.xml` | existing slug |
| asylumstats | `https://asylumstats.co.uk/sitemap.xml` | existing slug |
| ukfoodhygiene | `https://ukfoodhygiene.co.uk/sitemap-index.xml` | existing slug |
| ukcouncils | `https://ukcouncils.co.uk/council-index.json` | UK Places slug (the index has no GSS field) |
| ukcounciltax | `https://ukcounciltax.co.uk/council-index.json` | GSS code |
| ukschoolholidaydates | `https://ukschoolholidaydates.co.uk/sitemap-index.xml` | GSS code from `data/school-holidays`, then the ONS same-name predecessor |

For ukdemographics, aidoge, asylumstats and ukfoodhygiene the snapshot can only
remove an address: the slug still comes from each site's own mapping in
`build-registry.mjs`. The other keys come from the saved files alone.

## UK Elections council pages

UK Elections matched its council slugs to codes by name, and marks each match
`exact`, `fuzzy` or `unmatched`. Until December 2026 its fuzzy row gave
`/seats/surrey/`, the county page, the code of Surrey Heath. `scripts/uke-identity.mjs` (the rule UK
Councils also uses) keeps a page for a place only when:

1. UK Elections' record names the place's GSS code, or for Barnsley and
   Sheffield only, the code each held before 1 April 2025;
2. every ward code on the page that ONS places lies in that place;
3. a record not marked `exact` is confirmed by at least one such ward code;
4. the address is in the saved sitemap snapshot.

Ward evidence never adds a page the sitemap does not list. Swindon and
Thurrock list their wards under placeholder codes that ONS does not place, so
no ward code confirms or contradicts them; their records are `exact`, so they
are kept.

## Refresh

```bash
node scripts/snapshot-sister-sites.mjs
```

```bash
node scripts/snapshot-uke-wards.mjs
```

```bash
node scripts/apply-sister-snapshots.mjs
```

```bash
npm run test:registry
```

Commit, then run `node scripts/build-constituency-dates.mjs` if any constituency
record changed. The constituency `ukelections` key is left out of the content
hash, because no page prints it.

## Tests

`scripts/test-sister-snapshots.mjs` runs inside `npm run test:registry`. It fails
when a coverage count in a registry, the manifest and a recount from the
snapshots disagree, when an address is not in its snapshot, and when any
snapshot or the ward evidence is older than `maxAgeDays`.
`REGISTRY_TODAY=YYYY-MM-DD` sets the date the age is measured from.

`scripts/test-uke-identity.mjs` also runs there. It checks the rule, that every
saved verdict is the rule's, that no two places share a UK Elections page and
that no district holds its county's page.

Page templates read only the sources listed in `src/data/sources.json`, so a key
added here shows on no page until a source entry is added for it.
