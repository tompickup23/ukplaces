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

| Key | Read | Joined on |
| --- | --- | --- |
| ukelections | `https://ukelections.co.uk/sitemap.xml` | existing slug (places); constituency slug (constituencies) |
| ukdemographics | `https://ukdemographics.co.uk/sitemap.xml` | existing slug |
| aidoge | `https://aidoge.co.uk/sitemap.xml` | existing slug |
| asylumstats | `https://asylumstats.co.uk/sitemap.xml` | existing slug |
| ukfoodhygiene | `https://ukfoodhygiene.co.uk/sitemap-index.xml` | existing slug |
| ukcouncils | `https://ukcouncils.co.uk/council-index.json` | UK Places slug (the index has no GSS field) |
| ukcounciltax | `https://ukcounciltax.co.uk/council-index.json` | GSS code |
| ukschoolholidaydates | `https://ukschoolholidaydates.co.uk/sitemap-index.xml` | GSS code from `data/school-holidays`, then the ONS same-name predecessor |

For the first five keys the snapshot can only remove an address: the slug still
comes from each site's own mapping in `build-registry.mjs`. The three newer
keys and the constituency `ukelections` key come from the snapshots alone.

## Refresh

```bash
node scripts/snapshot-sister-sites.mjs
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
snapshot is older than `maxAgeDays`. `REGISTRY_TODAY=YYYY-MM-DD` sets the date
the age is measured from.

Page templates read only the sources listed in `src/data/sources.json`, so a key
added here shows on no page until a source entry is added for it.
