/**
 * SiteSwarm tag taxonomy parsing, validation, and format detection (R19-R25).
 *
 * Writing is suite format only (KTD3): the submitted body must carry
 * `## Allowlist` (a `| Tag | Use for |` table) and `## Cluster → tag mapping`
 * (or the ASCII arrow). Reading accepts both the suite format and the legacy
 * 1:1 format (`## Allowlist` with `| Tag | Focus |` plus `## Cluster`
 * bullets); legacy files are reported as needing a `--replace` rewrite.
 */

const ALLOWLIST_HEADER = /^##\s+Allowlist\b/im;
const CITY_HEADER = /City\s*→\s*county|City\s*->\s*county/i;
const CLUSTER_HEADER = /Cluster\s*→\s*tag|Cluster\s*->\s*tag/i;
const CLUSTER_HEADING = /^##\s+Cluster\s*(?:→|->)\s*tag\b/im;
const LEGACY_CLUSTER_HEADER = /^##\s+Cluster\s*$/m;

export const TAXONOMY_MAX_TAGS = 12;
export const SUITE_FILE_REL = "06-content-pipeline/02-plan/siteswarm-tag-taxonomy.md";
export const PUBLISH_FILE_REL = "06-content-pipeline/04-publish/siteswarm-tag-taxonomy.md";

/** Placeholders in the geo column that name no tag. */
const GEO_PLACEHOLDER = new Set([
  "",
  "—",
  "–",
  "-",
  "none",
  "n/a",
  "optional",
  "varies",
  "per city",
  "per city (see below)",
  "per city → county",
  "per city -> county",
  "per county on allowlist",
]);

function stripBom(text) {
  return String(text == null ? "" : text).replace(/^\uFEFF/, "");
}

function parsePipeRow(line) {
  if (!line.startsWith("|")) return null;
  const parts = line
    .split("|")
    .slice(1, -1)
    .map((c) => c.trim());
  if (parts.length < 2) return null;
  if (parts.every((c) => /^[-: ]+$/.test(c))) return null;
  return parts;
}

function isHeaderRow(row) {
  const first = row[0] || "";
  return /^tag$/i.test(first) || /^roadmap cluster$/i.test(first) || /^city/i.test(first);
}

/**
 * Port of the Content Pipeline Suite parser (`content-pipeline-photo-library`
 * `scripts/lib/taxonomy.mjs`) so this CLI reads exactly what downstream reads.
 */
export function parseTaxonomyMarkdown(md) {
  const lines = stripBom(md).split(/\r?\n/);
  const allowlist = [];
  const cityToCounty = {};
  const clusterMap = [];

  let section = null;
  for (const line of lines) {
    if (ALLOWLIST_HEADER.test(line)) {
      section = "allowlist";
      continue;
    }
    if (/^##\s+/.test(line) && CLUSTER_HEADER.test(line)) {
      section = "cluster";
      continue;
    }
    if (/^###\s+/.test(line) && CITY_HEADER.test(line)) {
      section = "city";
      continue;
    }
    if (/^##\s+/.test(line) && !ALLOWLIST_HEADER.test(line) && !CLUSTER_HEADER.test(line)) {
      if (section === "allowlist") section = null;
      else if (section === "cluster" && !CITY_HEADER.test(line)) section = null;
    }
    if (/^###\s+/.test(line) && !CITY_HEADER.test(line) && section === "city") {
      section = null;
    }

    const row = parsePipeRow(line);
    if (!row) continue;
    const first = row[0];
    if (!first) continue;
    if (isHeaderRow(row)) continue;

    if (section === "allowlist") {
      allowlist.push(first);
    } else if (section === "city") {
      const county = row[1];
      if (county) {
        first.split(/,/).forEach((city) => {
          const c = city.trim();
          if (c) cityToCounty[c.toLowerCase()] = county;
        });
      }
    } else if (section === "cluster") {
      clusterMap.push({
        cluster: first,
        primary_tag: row[1] || "",
        county_note: row[2] || "",
      });
    }
  }

  return { allowlist, cityToCounty, clusterMap };
}

/**
 * Parse the legacy 1:1 taxonomy:
 *   ## Allowlist with `| Tag | Focus |`
 *   ## Cluster with `- Tag: keywords` bullets
 */
export function parseLegacyTaxonomy(md) {
  const lines = stripBom(md).split(/\r?\n/);
  const allowlist = [];
  const clusters = [];
  let section = null;
  for (const line of lines) {
    if (ALLOWLIST_HEADER.test(line)) {
      section = "allowlist";
      continue;
    }
    if (LEGACY_CLUSTER_HEADER.test(line)) {
      section = "cluster";
      continue;
    }
    if (/^##\s+/.test(line)) {
      section = null;
      continue;
    }
    if (section === "allowlist") {
      const row = parsePipeRow(line);
      if (!row || isHeaderRow(row)) continue;
      if (row[0]) allowlist.push(row[0]);
    } else if (section === "cluster") {
      const m = line.match(/^\s*[-*]\s+(.+?)\s*:\s*(.*)$/);
      if (!m) continue;
      const cluster = m[1].trim();
      if (!cluster) continue;
      clusters.push({
        cluster,
        primary_tag: cluster,
        county_note: "",
        keywords: m[2].trim(),
      });
    }
  }
  return { allowlist, clusters };
}

/**
 * Detect the on-disk taxonomy format.
 * Suite: `## Cluster → tag mapping` / `## Cluster -> tag mapping`.
 * Legacy: `## Allowlist` table plus a bare `## Cluster` section and no arrow heading.
 * Returns "missing" | "suite" | "legacy" | "unknown".
 */
export function detectTaxonomyFormat(md) {
  if (md == null) return "missing";
  const text = stripBom(md);
  if (!text.trim()) return "missing";
  if (CLUSTER_HEADING.test(text)) return "suite";
  if (ALLOWLIST_HEADER.test(text) && LEGACY_CLUSTER_HEADER.test(text)) return "legacy";
  return "unknown";
}

/**
 * Read an existing taxonomy file's text in either format.
 * Everything written by this CLI is suite format; a legacy file is flagged
 * `needs_rewrite` and is only converted when the operator runs --replace.
 */
export function readTaxonomy(md) {
  const format = detectTaxonomyFormat(md);
  if (format === "missing") {
    return {
      format: "missing",
      needs_rewrite: false,
      allowlist: [],
      clusterMap: [],
      cityToCounty: {},
      tag_count: 0,
      clusters_mapped: 0,
    };
  }
  if (format === "legacy") {
    const parsed = parseLegacyTaxonomy(md);
    return {
      format: "legacy",
      needs_rewrite: true,
      allowlist: parsed.allowlist,
      clusterMap: parsed.clusters,
      cityToCounty: {},
      tag_count: parsed.allowlist.length,
      clusters_mapped: parsed.clusters.length,
    };
  }
  const parsed = parseTaxonomyMarkdown(md);
  return {
    format,
    needs_rewrite: false,
    ...parsed,
    tag_count: parsed.allowlist.length,
    clusters_mapped: parsed.clusterMap.length,
  };
}

/** True when the submitted allowlist has an explicit `| Tag | ... |` header. */
function allowlistHasTagHeader(md) {
  const lines = stripBom(md).split(/\r?\n/);
  let section = false;
  for (const line of lines) {
    if (ALLOWLIST_HEADER.test(line)) {
      section = true;
      continue;
    }
    if (/^##\s+/.test(line)) {
      if (section) break;
      continue;
    }
    if (!section) continue;
    const row = parsePipeRow(line);
    if (!row) continue;
    if (/^tag$/i.test(row[0] || "")) return true;
  }
  return false;
}

function cleanGeoTag(segment) {
  let s = String(segment || "").trim();
  s = s.replace(/^\(?\s*/g, "").replace(/\)\s*$/g, "").trim();
  // "Valley County when North Metro is in scope" -> "Valley County"
  s = s.replace(/\s+when\s+.*$/i, "").trim();
  return s;
}

/** Extract real geo tags named in a mapping row's geo cell. */
export function geoTags(cell) {
  const raw = String(cell || "").trim();
  if (GEO_PLACEHOLDER.has(raw.toLowerCase())) return [];
  const out = [];
  for (const chunk of raw.split(/[;+]/)) {
    for (const piece of chunk.split(/,(?![^()]*\))/)) {
      const cleaned = cleanGeoTag(piece);
      if (!cleaned) continue;
      if (GEO_PLACEHOLDER.has(cleaned.toLowerCase())) continue;
      out.push(cleaned);
    }
  }
  return [...new Set(out)];
}

/**
 * Validate one submitted taxonomy chunk (suite format only).
 * Returns `{ error, ... }` on rejection, else
 * `{ tag_count, clusters_mapped, allowlist, clusterMap }`.
 */
export function validateTaxonomyChunk(body, { roadmapClusters } = {}) {
  const text = stripBom(body).trim();
  if (!text) return { error: "empty_chunk" };
  if (/^\|\s*Week\s*\|/im.test(text)) return { error: "roadmap_in_taxonomy" };
  if (/^##\s+CLUSTER:/m.test(text)) return { error: "need_allowlist_not_cluster_headings" };
  if (!/^##\s+Allowlist\b/m.test(text)) return { error: "need_allowlist" };
  if (!CLUSTER_HEADING.test(text)) {
    return {
      error: "need_cluster_map",
      fix: "add a `## Cluster → tag mapping` table with | Roadmap cluster | Primary tag | Geo tag (when place-specific) |",
    };
  }
  if (!allowlistHasTagHeader(text)) {
    return { error: "need_allowlist_rows", fix: "Allowlist table header is | Tag | Use for |" };
  }

  const parsed = parseTaxonomyMarkdown(text);
  const tags = parsed.allowlist;
  if (!tags.length) return { error: "need_allowlist_rows" };
  if (tags.length > TAXONOMY_MAX_TAGS) {
    return { error: "too_many_tags", tag_count: tags.length, max: TAXONOMY_MAX_TAGS };
  }

  // mapping table: every row needs a primary tag, and every named tag (primary or
  // geo) must be in the allowlist.
  const allowSet = new Set(tags);
  if (!parsed.clusterMap.length) {
    return { error: "need_cluster_map", fix: "the mapping table has no rows" };
  }
  for (const row of parsed.clusterMap) {
    if (!row.primary_tag) {
      return { error: "tag_not_in_allowlist", tag: "", cluster: row.cluster };
    }
    if (!allowSet.has(row.primary_tag)) {
      return {
        error: "tag_not_in_allowlist",
        tag: row.primary_tag,
        cluster: row.cluster,
        fix: `add "${row.primary_tag}" to the Allowlist or map the cluster to an allowlisted tag`,
      };
    }
    for (const geo of geoTags(row.county_note)) {
      if (!allowSet.has(geo)) {
        return {
          error: "tag_not_in_allowlist",
          tag: geo,
          cluster: row.cluster,
          fix: `add "${geo}" to the Allowlist or drop the geo tag`,
        };
      }
    }
  }

  if (roadmapClusters && roadmapClusters.size) {
    const mapped = new Map(parsed.clusterMap.map((r) => [r.cluster.toLowerCase(), r.cluster]));
    const want = new Map([...roadmapClusters].map((c) => [String(c).toLowerCase(), c]));
    const missing = [...want.entries()].filter(([key]) => !mapped.has(key)).map(([, name]) => name);
    const extra = [...mapped.entries()]
      .filter(([key]) => !want.has(key))
      .map(([, name]) => name);
    if (missing.length) {
      return {
        error: "cluster_not_mapped",
        missing,
        fix: "add one mapping row per roadmap Cluster",
      };
    }
    if (extra.length) {
      return {
        error: "unknown_cluster",
        extra,
        fix: "map only Cluster values that appear in editorial-roadmap.md",
      };
    }
  }

  return {
    tag_count: tags.length,
    clusters_mapped: parsed.clusterMap.length,
    allowlist: tags,
    clusterMap: parsed.clusterMap,
  };
}

/** Ensure the file ends with exactly one trailing newline. */
export function withTrailingNewline(text) {
  return `${String(text || "").replace(/\s+$/, "")}\n`;
}
