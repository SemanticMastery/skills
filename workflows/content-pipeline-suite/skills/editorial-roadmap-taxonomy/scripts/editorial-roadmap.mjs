#!/usr/bin/env node
/**
 * Portable Editorial Roadmap and SiteSwarm tag taxonomy CLI.
 *
 *   node editorial-roadmap.mjs gather         --campaign-dir <dir> [--horizon 13|26] [--scratch-dir <dir>] [--sibling <siteswarm-tag-taxonomy.md>]
 *   node editorial-roadmap.mjs write-roadmap  --campaign-dir <dir> --horizon 13|26 --from <scratch-file> [--scratch-dir <dir>] [--replace]
 *   node editorial-roadmap.mjs cluster        --campaign-dir <dir>
 *   node editorial-roadmap.mjs write-taxonomy --campaign-dir <dir> --from <scratch-file> [--scratch-dir <dir>] [--replace]
 *
 * Reads and writes only inside `{campaign}/06-content-pipeline/02-plan/` (plus an
 * existing `04-publish/siteswarm-tag-taxonomy.md` sync). Never reads harness session files.
 * Exit codes: 0 ok, 2 usage or validation error, 3 missing required resource.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ROADMAP_COLS,
  destClusters,
  destMaxWeek,
  isHorizon,
  parseRoadmapRows,
  renderRoadmapTable,
  roadmapHeadsState,
  validateRoadmapChunk,
} from "./lib/roadmap.mjs";
import {
  PUBLISH_FILE_REL,
  readTaxonomy,
  validateTaxonomyChunk,
  withTrailingNewline,
} from "./lib/taxonomy.mjs";
import {
  cleanupScratch,
  defaultScratchRoot,
  readScratchFile,
  resolveScratchDir,
} from "./lib/scratch.mjs";
import {
  resolveCampaignFolder,
  gatherRoadmap,
  printGather,
  winPath,
} from "./lib/gather-roadmap.mjs";

export const ROADMAP_REL = "06-content-pipeline/02-plan/editorial-roadmap.md";
export const TAXONOMY_REL = "06-content-pipeline/02-plan/siteswarm-tag-taxonomy.md";
export const PUBLISH_REL = PUBLISH_FILE_REL;
export const MAX_TAGS = 12;

const KNOWN_FLAGS = new Set([
  "--campaign-dir",
  "--horizon",
  "--from",
  "--scratch-dir",
  "--sibling",
  "--replace",
  "--help",
  "-h",
]);

export const COMMANDS = ["gather", "write-roadmap", "cluster", "write-taxonomy"];

function usage() {
  return `Usage:
  node editorial-roadmap.mjs gather         --campaign-dir <dir> [--horizon 13|26] [--scratch-dir <dir>] [--sibling <siteswarm-tag-taxonomy.md>]
  node editorial-roadmap.mjs write-roadmap  --campaign-dir <dir> --horizon 13|26 --from <scratch-file> [--scratch-dir <dir>] [--replace]
  node editorial-roadmap.mjs cluster        --campaign-dir <dir>
  node editorial-roadmap.mjs write-taxonomy --campaign-dir <dir> --from <scratch-file> [--scratch-dir <dir>] [--replace]

Scratch chunks default to ${defaultScratchRoot()} (override with --scratch-dir).
Exit codes: 0 ok, 2 usage or validation error, 3 missing required resource.`;
}

/**
 * Strict argument parser. Unknown flags, flags without a value, and missing
 * required values are collected in `errors` (R12).
 */
export function parseCliArgs(argv) {
  const out = {
    command: "",
    campaignDir: "",
    horizon: "",
    from: "",
    scratchDir: "",
    sibling: "",
    replace: false,
    help: false,
    errors: [],
  };
  const list = argv.slice(2);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a === "--help" || a === "-h") {
      out.help = true;
      continue;
    }
    if (!a.startsWith("--")) {
      if (!out.command) out.command = a;
      else out.errors.push({ error: "unknown_arg", arg: a });
      continue;
    }
    const eq = a.indexOf("=");
    const flag = eq >= 0 ? a.slice(0, eq) : a;
    if (!KNOWN_FLAGS.has(flag)) {
      out.errors.push({ error: "unknown_flag", flag });
      continue;
    }
    if (flag === "--replace") {
      out.replace = true;
      continue;
    }
    let value;
    if (eq >= 0) {
      value = a.slice(eq + 1);
    } else {
      value = list[i + 1];
      if (value === undefined || value.startsWith("--")) {
        out.errors.push({ error: "missing_value", flag });
        continue;
      }
      i++;
    }
    if (value === "") {
      out.errors.push({ error: "missing_value", flag });
      continue;
    }
    if (flag === "--campaign-dir") out.campaignDir = value;
    else if (flag === "--horizon") out.horizon = value;
    else if (flag === "--from") out.from = value;
    else if (flag === "--scratch-dir") out.scratchDir = value;
    else if (flag === "--sibling") out.sibling = value;
  }
  return out;
}

function resolveCampaign(args) {
  if (!args.campaignDir) {
    return { error: { error: "campaign_dir_required", fix: "pass --campaign-dir <dir>" } };
  }
  const given = winPath(args.campaignDir);
  if (!fs.existsSync(given) || !fs.statSync(given).isDirectory()) {
    return { error: { error: "campaign_dir_not_found", campaign_dir: given } };
  }
  const located = resolveCampaignFolder(given);
  if (located.error) return { error: located };
  return { dir: located.dir };
}

function roadmapPaths(dir) {
  return {
    plan: path.join(dir, "06-content-pipeline", "02-plan"),
    roadmap: path.join(dir, ROADMAP_REL),
    taxonomy: path.join(dir, TAXONOMY_REL),
    publish: path.join(dir, PUBLISH_REL),
  };
}

function emit(out, obj) {
  out(JSON.stringify(obj));
}

export function cmdGather(args, out = (line) => console.log(line)) {
  const { dir, error } = resolveCampaign(args);
  if (error) {
    emit(out, error);
    return 2;
  }
  if (args.horizon && !isHorizon(args.horizon)) {
    emit(out, { error: "horizon_missing", horizon: args.horizon, fix: "horizon? 13 or 26" });
    return 2;
  }
  const horizon = isHorizon(args.horizon) ? Number(args.horizon) : 0;
  const scratchDir = resolveScratchDir(args.scratchDir);
  const paths = roadmapPaths(dir);
  const state = roadmapHeadsState(paths.roadmap, horizon);
  const facts = gatherRoadmap({
    campaignDir: dir,
    horizon: horizon || null,
    scratchDir,
    sibling: args.sibling || null,
    state,
    roadmapPath: paths.roadmap,
    taxonomyPath: paths.taxonomy,
  });
  if (facts.error) {
    emit(out, facts);
    return 2;
  }
  return printGather(facts, out);
}

export function cmdWriteRoadmap(args, out = (line) => console.log(line)) {
  const { dir, error } = resolveCampaign(args);
  if (error) {
    emit(out, error);
    return 2;
  }
  if (!isHorizon(args.horizon)) {
    // R14: any horizon other than 13 or 26 is horizon_missing.
    emit(out, { error: "horizon_missing", horizon: args.horizon || null, fix: "horizon? 13 or 26" });
    return 2;
  }
  const horizon = Number(args.horizon);
  if (!args.from) {
    emit(out, { error: "from_required", fix: "pass --from <scratch-file>" });
    return 2;
  }
  const scratchDir = resolveScratchDir(args.scratchDir);
  const paths = roadmapPaths(dir);
  const dest = paths.roadmap;
  const existedBefore = fs.existsSync(dest);
  const destText = existedBefore && !args.replace ? fs.readFileSync(dest, "utf8") : "";
  const replace = Boolean(args.replace) || !destText;

  const scratch = readScratchFile(args.from, scratchDir);
  if (scratch.error) {
    emit(out, scratch);
    return 2;
  }

  const checked = validateRoadmapChunk(scratch.text, { destText, replace, horizon });
  if (checked.error) {
    // Rejected apply keeps the scratch file for correction (KTD6).
    emit(out, checked);
    return 2;
  }

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (!destText) {
    fs.writeFileSync(dest, `${renderRoadmapTable(checked.rows, true)}\n`, "utf8");
  } else {
    const existing = destText.replace(/\s+$/, "");
    fs.writeFileSync(dest, `${existing}\n${renderRoadmapTable(checked.rows, false)}\n`, "utf8");
  }
  const removed = cleanupScratch(scratch.path);

  const state = roadmapHeadsState(dest, horizon);
  emit(out, {
    ok: true,
    dest,
    bytes: fs.statSync(dest).size,
    replaced: Boolean(args.replace) || !existedBefore,
    rows_written: checked.rows.length,
    existing_stem_warnings: checked.existing_stem_warnings,
    next: state.next,
    rows_needed: state.rows_needed,
    max_week: state.max_week,
    row_count: state.row_count,
    cluster_count: state.cluster_count,
    scratch_removed: removed,
  });
  return 0;
}

export function cmdCluster(args, out = (line) => console.log(line)) {
  const { dir, error } = resolveCampaign(args);
  if (error) {
    emit(out, error);
    return 2;
  }
  const paths = roadmapPaths(dir);
  if (!fs.existsSync(paths.roadmap)) {
    emit(out, { error: "roadmap_missing", roadmap: paths.roadmap, fix: "run gather and write-roadmap first" });
    return 2;
  }
  const text = fs.readFileSync(paths.roadmap, "utf8");
  const rows = parseRoadmapRows(text);
  const clusters = [...destClusters(text)].sort((a, b) => a.localeCompare(b));
  const taxExists = fs.existsSync(paths.taxonomy);
  const taxText = taxExists ? fs.readFileSync(paths.taxonomy, "utf8") : null;
  const read = readTaxonomy(taxText);
  const format = taxExists ? read.format : "missing";
  emit(out, {
    campaign_dir: dir,
    roadmap: paths.roadmap,
    header: ROADMAP_COLS,
    row_count: rows.length,
    max_week: destMaxWeek(text),
    cluster_count: clusters.length,
    clusters,
    taxonomy_exists: taxExists,
    taxonomy: paths.taxonomy,
    taxonomy_format: format,
    taxonomy_needs_rewrite: format === "legacy",
    taxonomy_tags: taxExists ? read.tag_count : 0,
    taxonomy_over_cap: taxExists ? read.tag_count > MAX_TAGS : false,
    shape_hint: {
      chunk_file: "taxonomy-chunk.md",
      sections: [
        "## Allowlist",
        "## Cluster → tag mapping",
        "### City → county quick ref (optional)",
        "## Agent rules",
        "## SiteSwarm site",
      ],
      allowlist_header: "| Tag | Use for |",
      mapping_header: "| Roadmap cluster | Primary tag | Geo tag (when place-specific) |",
      max_tags: MAX_TAGS,
      guidance:
        "Use consolidated topic tags (about half to three-quarters as many topic tags as unique clusters; never one unique tag per cluster). Map every roadmap Cluster. Every primary and geo tag must be in the Allowlist.",
    },
  });
  return 0;
}

export function cmdWriteTaxonomy(args, out = (line) => console.log(line)) {
  const { dir, error } = resolveCampaign(args);
  if (error) {
    emit(out, error);
    return 2;
  }
  if (!args.from) {
    emit(out, { error: "from_required", fix: "pass --from <scratch-file>" });
    return 2;
  }
  const scratchDir = resolveScratchDir(args.scratchDir);
  const paths = roadmapPaths(dir);

  const roadmapClusters = fs.existsSync(paths.roadmap)
    ? destClusters(fs.readFileSync(paths.roadmap, "utf8"))
    : null;

  const scratch = readScratchFile(args.from, scratchDir);
  if (scratch.error) {
    emit(out, scratch);
    return 2;
  }

  const checked = validateTaxonomyChunk(scratch.text, { roadmapClusters });
  if (checked.error) {
    // Rejected apply keeps the scratch file for correction (KTD6).
    emit(out, checked);
    return 2;
  }

  const body = withTrailingNewline(scratch.text);
  fs.mkdirSync(path.dirname(paths.taxonomy), { recursive: true });
  fs.writeFileSync(paths.taxonomy, body, "utf8");
  let synced = null;
  if (fs.existsSync(paths.publish)) {
    fs.writeFileSync(paths.publish, body, "utf8");
    synced = paths.publish;
  }
  const removed = cleanupScratch(scratch.path);

  emit(out, {
    ok: true,
    dest: paths.taxonomy,
    bytes: fs.statSync(paths.taxonomy).size,
    tag_count: checked.tag_count,
    clusters_mapped: checked.clusters_mapped,
    roadmap_clusters: roadmapClusters ? roadmapClusters.size : 0,
    replaced: true,
    synced_publish: synced,
    scratch_removed: removed,
    next: "done",
  });
  return 0;
}

export function runCli(argv, { out = (line) => console.log(line) } = {}) {
  const args = parseCliArgs(argv);
  if (args.help && !args.command) {
    out(usage());
    return 0;
  }
  if (args.errors.length) {
    out(JSON.stringify(args.errors[0]));
    return 2;
  }
  if (!args.command) {
    out(JSON.stringify({ error: "command_required", commands: COMMANDS }));
    return 2;
  }
  if (!COMMANDS.includes(args.command)) {
    out(JSON.stringify({ error: "unknown_command", command: args.command, commands: COMMANDS }));
    return 2;
  }
  if (args.help) {
    out(usage());
    return 0;
  }
  if (args.command === "gather") return cmdGather(args, out);
  if (args.command === "write-roadmap") return cmdWriteRoadmap(args, out);
  if (args.command === "cluster") return cmdCluster(args, out);
  if (args.command === "write-taxonomy") return cmdWriteTaxonomy(args, out);
  return 2;
}

const thisFile = process.argv[1] ? path.resolve(process.argv[1]) : "";
const self = path.resolve(fileURLToPath(import.meta.url));
if (thisFile && thisFile.toLowerCase() === self.toLowerCase()) {
  try {
    process.exitCode = runCli(process.argv);
  } catch (err) {
    console.log(JSON.stringify({ error: "unexpected", detail: String(err && err.message ? err.message : err) }));
    process.exitCode = 2;
  }
}
