import assert from "node:assert/strict";
import { test } from "node:test";

import {
  TAXONOMY_MAX_TAGS,
  detectTaxonomyFormat,
  geoTags,
  parseLegacyTaxonomy,
  parseTaxonomyMarkdown,
  readTaxonomy,
  validateTaxonomyChunk,
  withTrailingNewline,
} from "../lib/taxonomy.mjs";

const SUITE_BODY = `# SiteSwarm tag taxonomy — Ridgeline Tree Care

Canonical allowlist for \`create_post.tag_list\` (comma-separated).

## Allowlist

| Tag | Use for |
|-----|---------|
| Tree Care | Health, arborist, fertilization |
| Tree Pruning | Trimming and pruning |
| Tree Removal | Removal and stump cleanup |
| Tree Diseases | Oak wilt and disease care |
| Land Clearing | Land clearing |
| Emergencies | Hazard and emergency work |
| Seasonal Prep | Seasonal authority |
| Summit County | County-level local authority |
| Valley County | County-level local authority |

## Cluster → tag mapping

| Roadmap cluster | Primary tag | Geo tag (when place-specific) |
|-----------------|-------------|-------------------------------|
| Hazard & Emergency | Emergencies | Summit County |
| Tree Health & Inspection | Tree Care | — |
| Trimming & Pruning | Tree Pruning | — |
| Tree Removal | Tree Removal | — |
| Stump & Cleanup | Tree Removal | — |
| Oak Wilt Care | Tree Diseases | — |
| Arborist Services | Tree Care | — |
| Fertilization & Maintenance | Tree Care | — |
| Land Clearing | Land Clearing | — |
| Seasonal Authority | Seasonal Prep | — |
| Local Authority — Fairview | Tree Care | Summit County |
| Local Authority — Brookfield | Tree Care | Summit County |
| Local Authority — North Metro | Tree Care | Valley County |

### City → county quick ref

| City / area | County tag |
|--------------|-----------|
| Fairview, Brookfield | Summit County |
| North Metro | Valley County |

## Agent rules

1. Prefer tags from this allowlist only.

## SiteSwarm site

- site_id: none yet
`;

const ROADMAP_13 = new Set([
  "Hazard & Emergency",
  "Tree Health & Inspection",
  "Trimming & Pruning",
  "Tree Removal",
  "Stump & Cleanup",
  "Oak Wilt Care",
  "Arborist Services",
  "Fertilization & Maintenance",
  "Land Clearing",
  "Seasonal Authority",
  "Local Authority — Fairview",
  "Local Authority — Brookfield",
  "Local Authority — North Metro",
]);

test("cap constant is 12", () => {
  assert.equal(TAXONOMY_MAX_TAGS, 12);
});

test("happy path: AE4 suite taxonomy with 9 allowlist tags and 13 clusters validates", () => {
  const result = validateTaxonomyChunk(SUITE_BODY, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, undefined, JSON.stringify(result));
  assert.equal(result.tag_count, 9);
  assert.equal(result.clusters_mapped, 13);
  assert.deepEqual(result.allowlist, [
    "Tree Care",
    "Tree Pruning",
    "Tree Removal",
    "Tree Diseases",
    "Land Clearing",
    "Emergencies",
    "Seasonal Prep",
    "Summit County",
    "Valley County",
  ]);
});

test("parser agrees with the suite parser shape", () => {
  const parsed = parseTaxonomyMarkdown(SUITE_BODY);
  assert.equal(parsed.allowlist.length, 9);
  assert.equal(parsed.clusterMap.length, 13);
  assert.equal(parsed.cityToCounty["fairview"], "Summit County");
  assert.equal(parsed.cityToCounty["north metro"], "Valley County");
  assert.deepEqual(parsed.clusterMap[0], {
    cluster: "Hazard & Emergency",
    primary_tag: "Emergencies",
    county_note: "Summit County",
  });
});

test("edge: ASCII arrow `## Cluster -> tag mapping` also validates", () => {
  const ascii = SUITE_BODY.replace("## Cluster → tag mapping", "## Cluster -> tag mapping");
  const result = validateTaxonomyChunk(ascii, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, undefined, JSON.stringify(result));
  assert.equal(detectTaxonomyFormat(ascii), "suite");
  assert.equal(detectTaxonomyFormat(SUITE_BODY), "suite");
});

test("error: unallowlisted mapping tag fails tag_not_in_allowlist (AE5)", () => {
  const broken = SUITE_BODY.replace("| Seasonal Authority | Seasonal Prep | — |", "| Seasonal Authority | Seasonal Prep Plus | — |");
  const result = validateTaxonomyChunk(broken, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, "tag_not_in_allowlist");
  assert.equal(result.tag, "Seasonal Prep Plus");
  assert.equal(result.cluster, "Seasonal Authority");
});

test("error: unallowlisted geo tag fails tag_not_in_allowlist", () => {
  const broken = SUITE_BODY.replace(
    "| Local Authority — North Metro | Tree Care | Valley County |",
    "| Local Authority — North Metro | Tree Care | Metro County |",
  );
  const result = validateTaxonomyChunk(broken, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, "tag_not_in_allowlist");
  assert.equal(result.tag, "Metro County");
});

test("error: roadmap cluster missing from the mapping fails cluster_not_mapped", () => {
  const broken = SUITE_BODY.replace("| Land Clearing | Land Clearing | — |\n", "");
  const result = validateTaxonomyChunk(broken, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, "cluster_not_mapped");
  assert.deepEqual(result.missing, ["Land Clearing"]);
});

test("error: mapping a cluster not on the roadmap fails unknown_cluster", () => {
  const extra = SUITE_BODY.replace(
    "| Land Clearing | Land Clearing | — |",
    "| Land Clearing | Land Clearing | — |\n| Tree Pests | Tree Diseases | — |",
  );
  const result = validateTaxonomyChunk(extra, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, "unknown_cluster");
  assert.deepEqual(result.extra, ["Tree Pests"]);
});

test("error: 13 allowlist tags fails too_many_tags with tag_count 13", () => {
  const extra = SUITE_BODY.replace(
    "| Tree Care | Health, arborist, fertilization |",
    "| Tree Care | Health, arborist, fertilization |\n| Tree Pests | Pests |\n| Tree Stumps | Stumps |\n| Tree Fertilizer | Feeding |\n| Tree Diagnosis | Diagnosis |",
  );
  const parsed = parseTaxonomyMarkdown(extra);
  assert.equal(parsed.allowlist.length, 13);
  const result = validateTaxonomyChunk(extra, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, "too_many_tags");
  assert.equal(result.tag_count, 13);
  assert.equal(result.max, 12);
});

test("error: Week table fails roadmap_in_taxonomy", () => {
  const withWeek = `${SUITE_BODY}\n| Week | Post | Cluster |\n|---|---|---|\n| 1 | 1 | Tree Care |\n`;
  const result = validateTaxonomyChunk(withWeek, { roadmapClusters: ROADMAP_13 });
  assert.equal(result.error, "roadmap_in_taxonomy");
});

test("error: ## CLUSTER: heading fails need_allowlist_not_cluster_headings", () => {
  const headings = `${SUITE_BODY}\n## CLUSTER: Tree Care\n`;
  assert.equal(
    validateTaxonomyChunk(headings, { roadmapClusters: ROADMAP_13 }).error,
    "need_allowlist_not_cluster_headings",
  );
});

test("error: empty chunk, missing allowlist, missing cluster map, empty allowlist rows", () => {
  assert.equal(validateTaxonomyChunk("", {}).error, "empty_chunk");
  assert.equal(validateTaxonomyChunk("## Allowlist\n\n| Tag | Use for |\n|-----|---------|\n", {}).error, "need_cluster_map");
  const noAllow = "## Cluster → tag mapping\n\n| Roadmap cluster | Primary tag | Geo tag |\n|---|---|---|\n| A | B | — |\n";
  assert.equal(validateTaxonomyChunk(noAllow, {}).error, "need_allowlist");

  const emptyAllow = `## Allowlist

| Tag | Use for |
|-----|---------|

## Cluster → tag mapping

| Roadmap cluster | Primary tag | Geo tag (when place-specific) |
|-----------------|-------------|-------------------------------|
| A | B | — |
`;
  assert.equal(validateTaxonomyChunk(emptyAllow, {}).error, "need_allowlist_rows");

  const noHeader = `## Allowlist

| Name | What |
|------|------|
| A | x |

## Cluster → tag mapping

| Roadmap cluster | Primary tag | Geo tag |
|---|---|---|
| A | A | — |
`;
  assert.equal(validateTaxonomyChunk(noHeader, {}).error, "need_allowlist_rows");
});

test("error: legacy 1:1 taxonomy is not a valid suite write but is readable", () => {
  const legacy = `## Allowlist

| Tag | Focus |
| --- | --- |
| Affordable Web Design | Budget-friendly website design |
| Local SEO | Showing up on Google |

## Cluster

- Affordable Web Design: small business website, free website demo
- Local SEO: local seo, Google Business Profile
`;
  assert.equal(detectTaxonomyFormat(legacy), "legacy");
  assert.equal(validateTaxonomyChunk(legacy, {}).error, "need_cluster_map");
  const read = readTaxonomy(legacy);
  assert.equal(read.format, "legacy");
  assert.equal(read.needs_rewrite, true);
  assert.deepEqual(read.allowlist, ["Affordable Web Design", "Local SEO"]);
  assert.equal(read.clusterMap.length, 2);
  assert.equal(read.clusterMap[0].cluster, "Affordable Web Design");
  assert.equal(read.clusterMap[0].primary_tag, "Affordable Web Design");

  const parsed = parseLegacyTaxonomy(legacy);
  assert.equal(parsed.clusters[1].cluster, "Local SEO");
  assert.equal(parsed.clusters[1].keywords, "local seo, Google Business Profile");
});

test("edge: AE6 legacy file read reports needs_rewrite; suite read does not", () => {
  const legacyRead = readTaxonomy("## Allowlist\n\n| Tag | Focus |\n|---|---|\n| X | y |\n\n## Cluster\n\n- X: k\n");
  assert.equal(legacyRead.format, "legacy");
  assert.equal(legacyRead.needs_rewrite, true);
  const suiteRead = readTaxonomy(SUITE_BODY);
  assert.equal(suiteRead.format, "suite");
  assert.equal(suiteRead.needs_rewrite, false);
  assert.equal(suiteRead.tag_count, 9);
  assert.equal(suiteRead.clusters_mapped, 13);
  const missingRead = readTaxonomy("");
  assert.equal(missingRead.format, "missing");
  assert.equal(missingRead.needs_rewrite, false);
});

test("edge: AE7 over-cap existing taxonomy reports 15 tags", () => {
  const rows = Array.from({ length: 15 }, (_, i) => `| Tag ${i + 1} | Use ${i + 1} |`).join("\n");
  const md = `## Allowlist\n\n| Tag | Use for |\n|-----|---------|\n${rows}\n\n## Cluster → tag mapping\n\n| Roadmap cluster | Primary tag | Geo tag (when place-specific) |\n|---|---|---|\n| C1 | Tag 1 | — |\n`;
  const read = readTaxonomy(md);
  assert.equal(read.format, "suite");
  assert.equal(read.tag_count, 15);
  assert.equal(read.tag_count > TAXONOMY_MAX_TAGS, true);
});

test("geoTags ignores placeholders and extracts county tags", () => {
  assert.deepEqual(geoTags("—"), []);
  assert.deepEqual(geoTags("optional"), []);
  assert.deepEqual(geoTags("per city (see below)"), []);
  assert.deepEqual(geoTags("Summit County"), ["Summit County"]);
  assert.deepEqual(geoTags("Summit County; Valley County when North Metro is in scope"), [
    "Summit County",
    "Valley County",
  ]);
  assert.deepEqual(geoTags("Summit County + Valley County"), ["Summit County", "Valley County"]);
});

test("withTrailingNewline normalizes to exactly one final newline", () => {
  assert.equal(withTrailingNewline("a\n\n"), "a\n");
  assert.equal(withTrailingNewline("a"), "a\n");
  assert.equal(withTrailingNewline("a\r\nb"), "a\r\nb\n");
});
