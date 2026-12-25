# SiteSwarm Tag Taxonomy Format

The taxonomy is the allowlist that `content-pipeline-photo-library` classify
and later publish use for `create_post.tag_list`. SiteSwarm MCP has no
`create_tag` tool: tags become live on the first `create_post.tag_list`. Do not
seed dummy posts just to register tags.

## Output template (suite format)

```markdown
# SiteSwarm tag taxonomy — {Campaign Name}

Canonical allowlist for `create_post.tag_list` (comma-separated). SiteSwarm MCP has no categories yet; tags are the cluster proxy.

Exact strings only. Do not invent tags. Title Case.

## Allowlist

| Tag | Use for |
|-----|---------|
| Example Tag | When to apply it |

## Cluster → tag mapping

Map `editorial-roadmap.md` **Cluster** to one primary topic tag. Add a geo tag only when the post is place-specific and that geo tag is on the allowlist.

| Roadmap cluster | Primary tag | Geo tag (when place-specific) |
|-----------------|-------------|-------------------------------|
| Example Cluster | Example Tag | — |

### City → county quick ref

No geo tags on this campaign.

## Agent rules

1. Prefer tags from this allowlist only; do not invent new tags without updating this file.
2. Usually **1 tag** (primary topic). Add a geo tag only when the title/slug is place-specific and a geo tag exists on the allowlist.
3. Pass as comma-separated string, e.g. `Tree Care, Summit County`.
4. When SiteSwarm adds real categories, revisit whether topic tags stay as tags or move to categories.

## SiteSwarm site

- site_id: none yet
- site name: —
- Tags go live on first `create_post` with `tag_list`. Do not seed dummy posts.
```

## Section rules

- `# SiteSwarm tag taxonomy — {Campaign Name}` is the title.
- `## Allowlist` holds a table with header `| Tag | Use for |`. Tags are exact
  Title Case strings.
- `## Cluster → tag mapping` (the ASCII arrow `## Cluster -> tag mapping` is also
  accepted) holds `| Roadmap cluster | Primary tag | Geo tag (when place-specific) |`.
  It must cover every unique roadmap Cluster.
- `### City → county quick ref` is optional. Use that exact heading (the suite
  parser matches `City → county` or the ASCII `City -> county`). The heading
  `City → geo quick ref` is not recognized by the suite parser as a county map.
- `## Agent rules` and `## SiteSwarm site` follow the template. Write
  `site_id: none yet` when there is no SiteSwarm site.

## Tag count cap

- The Allowlist holds **at most 12 tags**. A write with more than 12 tags is
  rejected with `too_many_tags`.
- When an existing file has more than 12 allowlist tags, `gather` prints the
  overage (`TAXONOMY_TAGS N (N > 12; offer --replace rewrite)`) and the skill
  offers a `--replace` rewrite to 12 or fewer. Tags are never trimmed silently.

## Consolidation guidance

Aim for about **half to three-quarters** as many topic tags as unique clusters.
Never write one unique tag per cluster (1:1).

### Form

| Rule | Do | Don't |
|------|----|-------|
| Length | 1-2 words typical; 3 only when needed (`Custom Guitars`, `Summit County`) | Paste the full cluster sentence |
| Case | Title Case exact strings | kebab-case, ALL CAPS, `#hashtags` |
| Shape | Noun-first service / product / topic | Gerunds, "and", audience tails (`Beginners and parents`) |
| Count | Usually **1** tag per post (primary), optional geo as a second tag | One unique tag per cluster |

### Consolidate overlap

Merge clusters that are the same offer, a subset of the same job, or an audience
split of the same service:

- Same line of work: `Tree Health & Inspection` + `Arborist Services` +
  `Fertilization & Maintenance` → `Tree Care`
- Audience split of the same offer: `Lessons and teachers` +
  `Beginners and parents` → `Lessons`
- Adjacent / subset service: `Stump & Cleanup` → `Tree Removal`
- NAP / ops / meta clusters: map to the destination or brand-home tag
  (`Hours, financing, and shipping` → `Guitar Store`)
- `Local Authority — {place}`: the umbrella service tag (`Tree Care`), not a
  city-named tag

### Keep distinct

Keep a separate tag when it is a shoppable or bookable category of its own:

- Service verbs customers book separately (`Tree Removal` vs `Tree Pruning` vs
  `Land Clearing` vs `Emergencies`)
- Product classes a shop would filter (`Guitar Types` vs `Used Guitars` vs
  `Custom Guitars` vs `Guitar Repairs` vs `Guitar Rentals` vs
  `Guitar Accessories`)
- A named specialty that is not generic care (`Oak Wilt Care` → `Tree Diseases`,
  not `Tree Care`)

An allowlist may include a likely-unused sibling tag when the vertical already
uses that closed set. Do not invent a long speculative list.

### Geo tags (optional, conservative)

- Add a geo tag only when it is a real admin unit already used as a tag. House
  style is `* County` (`Summit County`, `Valley County`).
- Do not invent city tags. Independent cities stay caption-only.
- `Local Authority` rows: primary = umbrella service; geo = county only when
  that county is on the allowlist.

## Worked example (neutral)

Ridgeline Tree Care: 13 clusters → 8 topic tags + 2 county tags.

| Roadmap cluster | Primary tag | Geo (when place-specific) |
|-----------------|-------------|---------------------------|
| Hazard & Emergency | Emergencies | per city → county |
| Tree Health & Inspection | Tree Care | optional |
| Trimming & Pruning | Tree Pruning | optional |
| Tree Removal | Tree Removal | optional |
| Stump & Cleanup | Tree Removal | optional |
| Oak Wilt Care | Tree Diseases | optional |
| Arborist Services | Tree Care | optional |
| Fertilization & Maintenance | Tree Care | optional |
| Land Clearing | Land Clearing | optional |
| Seasonal Authority | Seasonal Prep | optional |
| Local Authority — Fairview | Tree Care | Summit County |
| Local Authority — Brookfield / Millbrook | Tree Care | Summit County |
| Local Authority — Clearwater / North Metro | Tree Care | Summit County; Valley County when North Metro is in scope |

Allowlist extras: `Tree Pests` (closed vertical set). Geo: `Summit County`,
`Valley County`.

## Format detection and legacy files

- **Suite format**: detected by a `## Cluster → tag mapping` or
  `## Cluster -> tag mapping` heading.
- **Legacy 1:1 format**: detected by `## Allowlist` with a first header cell
  `Tag` plus a bare `## Cluster` section (no arrow in the heading). Example:

  ```markdown
  ## Allowlist

  | Tag | Focus |
  | --- | --- |
  | Tree Care | Tree health, arborist visits, fertilization |

  ## Cluster

  - Tree Care: tree health, arborists, fertilization
  ```

- `gather` and `cluster` report a legacy file as `TAXONOMY_FORMAT legacy` /
  `taxonomy_needs_rewrite: true` and `gather` adds
  `TAXONOMY_REWRITE yes legacy format; write-taxonomy --replace converts it to suite format`.
  The legacy file stays readable, and `write-taxonomy --replace` rewrites it in
  suite format. Existing campaign files are never migrated automatically.

## Validation checklist

`write-taxonomy` rejects the chunk (exit code 2, existing file unchanged) when:

- [ ] empty body (`empty_chunk`)
- [ ] a `| Week |` table is present (`roadmap_in_taxonomy`)
- [ ] a `## CLUSTER:` heading is present (`need_allowlist_not_cluster_headings`)
- [ ] `## Allowlist` is missing (`need_allowlist`)
- [ ] `## Cluster → tag mapping` is missing or has no rows (`need_cluster_map`)
- [ ] the Allowlist has no `| Tag | ... |` header or zero rows (`need_allowlist_rows`)
- [ ] the Allowlist has more than 12 tags (`too_many_tags`, with `tag_count`)
- [ ] a roadmap Cluster is missing from the mapping table (`cluster_not_mapped`, with `missing`)
- [ ] a mapping row names a Cluster not on the roadmap (`unknown_cluster`, with `extra`)
- [ ] a primary tag or geo tag is not in the Allowlist (`tag_not_in_allowlist`, with `tag`)

On success the CLI prints one JSON object with `ok`, `dest`, `bytes`,
`tag_count`, `clusters_mapped`, `replaced`, `synced_publish`, `scratch_removed`,
and `next: "done"`.
