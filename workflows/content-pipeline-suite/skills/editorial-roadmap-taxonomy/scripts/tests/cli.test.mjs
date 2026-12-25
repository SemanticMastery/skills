import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parseCliArgs, runCli } from "../editorial-roadmap.mjs";
import {
  assertScratchPath,
  cleanupScratch,
  defaultScratchRoot,
  readScratchFile,
  resolveScratchDir,
} from "../lib/scratch.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, "..", "editorial-roadmap.mjs");

/** Locate the local SemanticMastery/skills clone when this machine has one. */
function catalogFile(...parts) {
  if (process.env.SKILLS_CATALOG_ROOT) {
    const p = path.join(process.env.SKILLS_CATALOG_ROOT, ...parts);
    return fs.existsSync(p) ? p : null;
  }
  const roots = [os.homedir()];
  let cur = HERE;
  for (let i = 0; i < 12; i++) {
    roots.push(cur);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  for (const root of roots) {
    for (const candidate of [
      path.join(root, "sm-ops", "skills-catalog"),
      path.join(root, "skills-catalog"),
    ]) {
      const p = path.join(candidate, ...parts);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

const SUITE_TAXONOMY = `# SiteSwarm tag taxonomy — Ridgeline Tree Care

Canonical allowlist for \`create_post.tag_list\` (comma-separated).

## Allowlist

| Tag | Use for |
|-----|---------|
| Tree Removal | Removal and stump cleanup |
| Tree Pruning | Trimming and pruning |
| Tree Care | Health and arborist services |

## Cluster → tag mapping

| Roadmap cluster | Primary tag | Geo tag (when place-specific) |
|-----------------|-------------|-------------------------------|
| Tree Removal | Tree Removal | — |
| Stump & Cleanup | Tree Removal | — |
| Tree Pruning | Tree Pruning | — |
| Tree Health | Tree Care | — |

## Agent rules

1. Prefer tags from this allowlist only.

## SiteSwarm site

- site_id: none yet
`;

function row(week, post, cluster, title, trigger, paa, persona, intent) {
  return `| ${week} | ${post} | ${cluster} | ${title} | ${trigger} | ${paa} | ${persona} | ${intent} |`;
}

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    windowsHide: true,
  });
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function campaign(root, name = "Ridgeline-Tree-Care") {
  const dir = path.join(root, name);
  const res = path.join(dir, "06-content-pipeline", "01-resources");
  fs.mkdirSync(res, { recursive: true });
  return dir;
}

test("parseCliArgs accepts each subcommand and rejects unknown flags", () => {
  const ok = parseCliArgs(["node", "editorial-roadmap.mjs", "write-roadmap", "--campaign-dir", "/c", "--horizon", "13", "--from", "/f.md", "--replace"]);
  assert.equal(ok.command, "write-roadmap");
  assert.equal(ok.campaignDir, "/c");
  assert.equal(ok.horizon, "13");
  assert.equal(ok.from, "/f.md");
  assert.equal(ok.replace, true);
  assert.deepEqual(ok.errors, []);

  const eq = parseCliArgs(["node", "editorial-roadmap.mjs", "gather", "--campaign-dir=/c", "--horizon=26", "--scratch-dir=/s"]);
  assert.equal(eq.campaignDir, "/c");
  assert.equal(eq.horizon, "26");
  assert.equal(eq.scratchDir, "/s");

  const unknown = parseCliArgs(["node", "editorial-roadmap.mjs", "gather", "--campaign-dir", "/c", "--bogus", "1"]);
  assert.equal(unknown.errors[0].error, "unknown_flag");
  assert.equal(unknown.errors[0].flag, "--bogus");

  const missingValue = parseCliArgs(["node", "editorial-roadmap.mjs", "write-roadmap", "--campaign-dir", "/c", "--horizon"]);
  assert.equal(missingValue.errors[0].error, "missing_value");
  assert.equal(missingValue.errors[0].flag, "--horizon");
});

test("usage errors exit 2 with JSON", () => {
  const unknown = run(["gather", "--campaign-dir", "x", "--nope", "1"]);
  assert.equal(unknown.status, 2);
  assert.equal(JSON.parse(unknown.stdout.trim()).error, "unknown_flag");

  const noCmd = run([]);
  assert.equal(noCmd.status, 2);
  assert.equal(JSON.parse(noCmd.stdout.trim()).error, "command_required");

  const badCmd = run(["frobnicate"]);
  assert.equal(badCmd.status, 2);
  assert.equal(JSON.parse(badCmd.stdout.trim()).error, "unknown_command");

  const noCampaign = run(["gather", "--horizon", "13"]);
  assert.equal(noCampaign.status, 2);
  assert.equal(JSON.parse(noCampaign.stdout.trim()).error, "campaign_dir_required");

  const badHorizon = run(["gather", "--campaign-dir", os.tmpdir(), "--horizon", "52"]);
  assert.equal(badHorizon.status, 2);
  assert.equal(JSON.parse(badHorizon.stdout.trim()).error, "horizon_missing");
});

test("--help prints usage and exits 0", () => {
  const help = run(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage:/);
  const cmdHelp = run(["gather", "--help"]);
  assert.equal(cmdHelp.status, 0);
  assert.match(cmdHelp.stdout, /Usage:/);
});

test("happy path: write-roadmap writes weeks 1-2, prints next weeks 3-6, removes scratch", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-roadmap-"));
  try {
    const dir = campaign(root);
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "roadmap-chunk.md");
    fs.writeFileSync(
      chunk,
      [
        row(1, 1, "Tree Removal", "How Much Does Tree Removal Cost", "tree removal cost", "How much does tree removal cost?", "Homeowner", "Commercial"),
        row(1, 2, "Tree Removal", "Signs a Dead Tree Must Come Down", "dead tree removal", "When should a dead tree be removed?", "Homeowner", "Informational"),
        row(1, 3, "Tree Pruning", "Best Time to Prune Oak Trees", "when to prune oak trees", "When is the best time to prune oaks?", "Homeowner", "Educational"),
        row(2, 4, "Tree Pruning", "How to Trim Overgrown Branches Safely", "trim overgrown branches", "How do I trim overgrown branches?", "DIY Homeowner", "How-To"),
        row(2, 5, "Tree Health", "Why Are My Leaves Turning Yellow in Summer", "yellow leaves in summer", "Why do leaves turn yellow in summer?", "Homeowner", "Informational"),
        row(2, 6, "Tree Health", "Can a Storm-Damaged Tree Be Saved", "storm damaged tree", "Can a storm damaged tree be saved?", "Homeowner", "Informational"),
      ].join("\n"),
    );
    const r = run(["write-roadmap", "--campaign-dir", dir, "--horizon", "26", "--from", chunk, "--scratch-dir", scratch]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.ok, true);
    assert.equal(out.dest, path.join(dir, "06-content-pipeline", "02-plan", "editorial-roadmap.md"));
    assert.equal(out.bytes > 0, true);
    assert.equal(out.replaced, true);
    assert.equal(out.next, "weeks 3-6");
    assert.equal(out.rows_needed, 12);
    assert.equal(out.rows_written, 6);
    assert.equal(out.scratch_removed, true);
    assert.equal(fs.existsSync(chunk), false);
    const table = fs.readFileSync(out.dest, "utf8");
    assert.match(table, /^\| Week \| Post \| Cluster \| Working Title \| Trigger Word \| PAA\/QFO Linkage \| Target Persona \| User Intent \|$/m);
    assert.equal(table.split("\n").filter((l) => /^\|/.test(l)).length, 8);

    // second write appends weeks 3-4 without duplicating the header row
    const chunk2 = path.join(scratch, "roadmap-chunk.md");
    fs.writeFileSync(
      chunk2,
      [
        row(3, 7, "Tree Removal", "Removal Permits Explained", "tree removal permit", "Do I need a permit?", "Homeowner", "Informational"),
        row(3, 8, "Tree Removal", "Insurance and Falling Trees", "tree fall insurance", "Does insurance cover a fallen tree?", "Homeowner", "Informational"),
        row(3, 9, "Tree Pruning", "Pruning Young Trees Early", "pruning young trees", "How to prune young trees?", "Homeowner", "Educational"),
        row(4, 10, "Tree Pruning", "Tools Every Homeowner Needs", "pruning tools", "What pruning tools do I need?", "DIY Homeowner", "Commercial"),
        row(4, 11, "Tree Health", "Fungus on Tree Bark", "fungus on bark", "What is fungus on bark?", "Homeowner", "Informational"),
        row(4, 12, "Tree Health", "Watering During Drought", "watering trees drought", "How often to water trees?", "Homeowner", "Educational"),
      ].join("\n"),
    );
    const r2 = run(["write-roadmap", "--campaign-dir", dir, "--horizon", "26", "--from", chunk2, "--scratch-dir", scratch]);
    assert.equal(r2.status, 0, r2.stdout + r2.stderr);
    const out2 = JSON.parse(r2.stdout.trim());
    assert.equal(out2.ok, true);
    assert.equal(out2.replaced, false);
    assert.equal(out2.next, "weeks 5-8");
    assert.equal(out2.row_count, 12);
    const table2 = fs.readFileSync(out2.dest, "utf8");
    assert.equal(table2.split("\n").filter((l) => /^\| Week \|/i.test(l)).length, 1);
    assert.equal(table2.split("\n").filter((l) => /^\| [-—-]/.test(l)).length, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: a bad chunk prints JSON, exits non-zero, leaves roadmap unchanged, and keeps scratch", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-bad-"));
  try {
    const dir = campaign(root);
    const dest = path.join(dir, "06-content-pipeline", "02-plan", "editorial-roadmap.md");
    write(dest, "| Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| 1 | 1 | Tree Removal | First Title | t | q? | Homeowner | Informational |\n");
    const before = fs.readFileSync(dest, "utf8");
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "roadmap-chunk.md");
    // 4 rows all in week 2 (needs 3)
    fs.writeFileSync(
      chunk,
      [
        row(2, 2, "Tree Removal", "Title A", "t1", "q1?", "Homeowner", "Informational"),
        row(2, 3, "Tree Removal", "Title B", "t2", "q2?", "Homeowner", "Informational"),
        row(2, 4, "Tree Removal", "Title C", "t3", "q3?", "Homeowner", "Informational"),
        row(2, 5, "Tree Removal", "Title D", "t4", "q4?", "Homeowner", "Informational"),
      ].join("\n"),
    );
    const r = run(["write-roadmap", "--campaign-dir", dir, "--horizon", "13", "--from", chunk, "--scratch-dir", scratch]);
    assert.notEqual(r.status, 0);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.error, "need_3_posts_per_week");
    assert.equal(fs.readFileSync(dest, "utf8"), before);
    assert.equal(fs.existsSync(chunk), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: horizon other than 13/26 is horizon_missing and writes nothing", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-horizon-"));
  try {
    const dir = campaign(root);
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "roadmap-chunk.md");
    fs.writeFileSync(
      chunk,
      [
        row(1, 1, "Tree Removal", "Title A", "t1", "q1?", "Homeowner", "Informational"),
        row(1, 2, "Tree Removal", "Title B", "t2", "q2?", "Homeowner", "Informational"),
        row(1, 3, "Tree Removal", "Title C", "t3", "q3?", "Homeowner", "Informational"),
      ].join("\n"),
    );
    for (const h of ["0", "52", ""]) {
      const args = ["write-roadmap", "--campaign-dir", dir, "--from", chunk, "--scratch-dir", scratch];
      if (h) args.push("--horizon", h);
      const r = run(args);
      assert.equal(r.status, 2);
      assert.equal(JSON.parse(r.stdout.trim()).error, "horizon_missing");
      assert.equal(fs.existsSync(chunk), true);
      assert.equal(fs.existsSync(path.join(dir, "06-content-pipeline", "02-plan", "editorial-roadmap.md")), false);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: --from outside --scratch-dir exits 2 with bad_from", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-from-"));
  try {
    const dir = campaign(root);
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const outside = path.join(root, "outside.md");
    fs.writeFileSync(outside, row(1, 1, "Tree Removal", "Title A", "t1", "q1?", "Homeowner", "Informational"));
    const r = run(["write-roadmap", "--campaign-dir", dir, "--horizon", "13", "--from", outside, "--scratch-dir", scratch]);
    assert.equal(r.status, 2);
    assert.equal(JSON.parse(r.stdout.trim()).error, "bad_from");
    assert.equal(fs.existsSync(outside), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("happy path: cluster after a complete roadmap lists unique clusters and taxonomy format missing", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-cluster-"));
  try {
    const dir = campaign(root);
    const dest = path.join(dir, "06-content-pipeline", "02-plan", "editorial-roadmap.md");
    const rows = [];
    for (let i = 0; i < 39; i++) {
      const week = Math.floor(i / 3) + 1;
      rows.push([
        String(week),
        String(i + 1),
        `Cluster ${String.fromCharCode(65 + (i % 5))}`,
        `Distinct Title Number ${i + 1} Here`,
        `trigger ${i + 1}`,
        `Question ${i + 1}?`,
        "Homeowner",
        "Informational",
      ]);
    }
    write(
      dest,
      `| Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n${rows
        .map((r) => `| ${r.join(" | ")} |`)
        .join("\n")}\n`,
    );
    const r = run(["cluster", "--campaign-dir", dir]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.campaign_dir, dir);
    assert.equal(out.roadmap, dest);
    assert.deepEqual(out.header, ["Week", "Post", "Cluster", "Working Title", "Trigger Word", "PAA/QFO Linkage", "Target Persona", "User Intent"]);
    assert.equal(out.cluster_count, 5);
    assert.deepEqual(out.clusters, ["Cluster A", "Cluster B", "Cluster C", "Cluster D", "Cluster E"]);
    assert.equal(out.taxonomy_exists, false);
    assert.equal(out.taxonomy_format, "missing");
    assert.equal(out.taxonomy_tags, 0);
    assert.equal(out.shape_hint.max_tags, 12);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("happy path: write-taxonomy writes the suite body, creates 02-plan, prints tag_count and clusters_mapped", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-tax-"));
  try {
    const dir = campaign(root);
    const dest = path.join(dir, "06-content-pipeline", "02-plan", "editorial-roadmap.md");
    const rows = [
      ["1", "1", "Tree Removal", "How Much Does Tree Removal Cost", "t1", "q1?", "Homeowner", "Commercial"],
      ["1", "2", "Stump & Cleanup", "Stump Grinding Explained", "t2", "q2?", "Homeowner", "Informational"],
      ["1", "3", "Tree Pruning", "When to Prune Oaks", "t3", "q3?", "Homeowner", "Educational"],
      ["2", "4", "Tree Health", "Signs of Oak Wilt", "t4", "q4?", "Homeowner", "Informational"],
    ];
    write(
      dest,
      `| Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n${rows
        .map((r) => `| ${r.join(" | ")} |`)
        .join("\n")}\n`,
    );
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "taxonomy-chunk.md");
    fs.writeFileSync(chunk, SUITE_TAXONOMY);
    const r = run(["write-taxonomy", "--campaign-dir", dir, "--from", chunk, "--scratch-dir", scratch]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.ok, true);
    assert.equal(out.dest, path.join(dir, "06-content-pipeline", "02-plan", "siteswarm-tag-taxonomy.md"));
    assert.equal(out.tag_count, 3);
    assert.equal(out.clusters_mapped, 4);
    assert.equal(out.replaced, true);
    assert.equal(out.synced_publish, null);
    assert.equal(out.scratch_removed, true);
    assert.equal(fs.existsSync(chunk), false);
    assert.equal(fs.existsSync(path.join(dir, "06-content-pipeline", "04-publish")), false);
    const written = fs.readFileSync(out.dest, "utf8");
    assert.equal(written.endsWith("\n"), true);
    assert.equal(written.endsWith("\n\n"), false);
    assert.equal(/## Week|^\| Week \|/m.test(written), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("happy path: write-taxonomy creates 02-plan when it does not exist yet", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-taxdir-"));
  try {
    const dir = campaign(root);
    const planDir = path.join(dir, "06-content-pipeline", "02-plan");
    assert.equal(fs.existsSync(planDir), false);
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "taxonomy-chunk.md");
    fs.writeFileSync(chunk, SUITE_TAXONOMY);
    const r = run(["write-taxonomy", "--campaign-dir", dir, "--from", chunk, "--scratch-dir", scratch]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.ok, true);
    assert.equal(out.roadmap_clusters, 0);
    assert.equal(fs.existsSync(planDir), true);
    assert.equal(fs.existsSync(out.dest), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("happy path: an existing 04-publish taxonomy is synced, and a missing one is never created", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-pub-"));
  try {
    const dir = campaign(root);
    const plan = path.join(dir, "06-content-pipeline", "02-plan");
    const publish = path.join(dir, "06-content-pipeline", "04-publish");
    write(path.join(publish, "siteswarm-tag-taxonomy.md"), "old publish copy\n");
    write(
      path.join(plan, "editorial-roadmap.md"),
      `| Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| 1 | 1 | Tree Removal | T1 Title Here | t1 | q1? | H | I |\n| 1 | 2 | Stump & Cleanup | T2 Title Here | t2 | q2? | H | I |\n| 1 | 3 | Tree Pruning | T3 Title Here | t3 | q3? | H | I |\n| 2 | 4 | Tree Health | T4 Title Here | t4 | q4? | H | I |\n`,
    );
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "taxonomy-chunk.md");
    fs.writeFileSync(chunk, SUITE_TAXONOMY);
    const r = run(["write-taxonomy", "--campaign-dir", dir, "--from", chunk, "--scratch-dir", scratch]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.synced_publish, path.join(publish, "siteswarm-tag-taxonomy.md"));
    assert.equal(
      fs.readFileSync(path.join(publish, "siteswarm-tag-taxonomy.md"), "utf8"),
      fs.readFileSync(out.dest, "utf8"),
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: write-taxonomy with an unallowlisted mapping tag exits non-zero and writes nothing", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-taxbad-"));
  try {
    const dir = campaign(root);
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "taxonomy-chunk.md");
    const bad = SUITE_TAXONOMY.replace("| Tree Pruning | Tree Pruning | — |", "| Tree Pruning | Missing Tag | — |");
    fs.writeFileSync(chunk, bad);
    const r = run(["write-taxonomy", "--campaign-dir", dir, "--from", chunk, "--scratch-dir", scratch]);
    assert.equal(r.status, 2);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.error, "tag_not_in_allowlist");
    assert.equal(out.tag, "Missing Tag");
    assert.equal(fs.existsSync(path.join(dir, "06-content-pipeline", "02-plan", "siteswarm-tag-taxonomy.md")), false);
    assert.equal(fs.existsSync(chunk), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: write-taxonomy with an existing roadmap rejects a missing roadmap cluster", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-taxmiss-"));
  try {
    const dir = campaign(root);
    write(
      path.join(dir, "06-content-pipeline", "02-plan", "editorial-roadmap.md"),
      `| Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| 1 | 1 | Tree Removal | T1 Title Here | t1 | q1? | H | I |\n| 1 | 2 | Stump & Cleanup | T2 Title Here | t2 | q2? | H | I |\n| 1 | 3 | Tree Pruning | T3 Title Here | t3 | q3? | H | I |\n| 2 | 4 | Orphan Cluster | T4 Title Here | t4 | q4? | H | I |\n`,
    );
    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });
    const chunk = path.join(scratch, "taxonomy-chunk.md");
    fs.writeFileSync(chunk, SUITE_TAXONOMY);
    const r = run(["write-taxonomy", "--campaign-dir", dir, "--from", chunk, "--scratch-dir", scratch]);
    assert.equal(r.status, 2);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.error, "cluster_not_mapped");
    assert.deepEqual(out.missing, ["Orphan Cluster"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("scratch root defaults to ~/.content-pipeline/scratch and --scratch-dir overrides it", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-scratch-"));
  try {
    const dir = campaign(root);
    const fakeHome = path.join(root, "home");
    fs.mkdirSync(fakeHome, { recursive: true });
    const homeEnv = { USERPROFILE: fakeHome, HOME: fakeHome };

    // default: no --scratch-dir, so the chunk resolves under <home>/.content-pipeline/scratch
    const defaultRoot = path.join(fakeHome, ".content-pipeline", "scratch");
    fs.mkdirSync(defaultRoot, { recursive: true });
    const defaultChunk = path.join(defaultRoot, "roadmap-chunk.md");
    fs.writeFileSync(
      defaultChunk,
      [
        row(1, 1, "Tree Removal", "What a Default Scratch Pull Costs", "t1", "q1?", "H", "I"),
        row(1, 2, "Tree Removal", "Choosing a Tree Service Near You", "t2", "q2?", "H", "I"),
        row(1, 3, "Tree Removal", "Storm Cleanup on a Small Lot", "t3", "q3?", "H", "I"),
      ].join("\n"),
    );
    const rDefault = run(["write-roadmap", "--campaign-dir", dir, "--horizon", "13", "--from", defaultChunk], homeEnv);
    assert.equal(rDefault.status, 0, rDefault.stdout + rDefault.stderr);
    const outDefault = JSON.parse(rDefault.stdout.trim());
    assert.equal(outDefault.ok, true);
    assert.equal(fs.existsSync(defaultChunk), false);

    // an explicit --scratch-dir override is accepted, and a file outside it is rejected
    const custom = path.join(root, "custom-scratch");
    fs.mkdirSync(custom, { recursive: true });
    const outside = path.join(root, "outside.md");
    fs.writeFileSync(
      outside,
      [
        row(2, 4, "Tree Removal", "Removal Permits Explained", "t4", "q4?", "H", "I"),
        row(2, 5, "Tree Removal", "Insurance and Falling Trees", "t5", "q5?", "H", "I"),
        row(2, 6, "Tree Removal", "Stump Grinding After Removal", "t6", "q6?", "H", "I"),
      ].join("\n"),
    );
    const rOutside = run(
      ["write-roadmap", "--campaign-dir", dir, "--horizon", "13", "--from", outside, "--scratch-dir", custom],
      homeEnv,
    );
    assert.equal(rOutside.status, 2);
    assert.equal(JSON.parse(rOutside.stdout.trim()).error, "bad_from");

    const chunk = path.join(custom, "roadmap-chunk.md");
    fs.renameSync(outside, chunk);
    const r = run(
      ["write-roadmap", "--campaign-dir", dir, "--horizon", "13", "--from", chunk, "--scratch-dir", custom],
      homeEnv,
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout.trim());
    assert.equal(out.ok, true);
    assert.equal(out.next, "weeks 3-6");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("round-trip: gather, write a chunk, cluster, write the taxonomy, and photo-library parser reads it", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-roundtrip-"));
  try {
    const dir = campaign(root);
    const res = path.join(dir, "06-content-pipeline", "01-resources");
    write(path.join(res, "dossier", "Ridgeline-Dossier.md"), "# Ridgeline Tree Care\n");
    write(path.join(res, "onpage", "onpage-crawl-ridgelinetreecare-2026-10-01.csv"), "url,title\nhttps://example.com,Home\n");
    write(path.join(res, "paa", "paa-tree-removal-2026-10-01.json"), JSON.stringify({ paa_questions: ["How much does tree removal cost?"] }));
    write(path.join(res, "fanout", "fanout-queries-tree-removal-2026-10-01.json"), JSON.stringify({ generated_queries: ["tree removal cost near me"] }));
    write(path.join(res, "personas", "tree_personas.xlsx"), "placeholder"); // not a real xlsx: gather tolerates it
    write(path.join(res, "matrix", "tree_matrix.xlsx"), "placeholder");
    write(path.join(res, "Product-Documentation.md"), "# Product Documentation\n");
    write(path.join(res, "Ridgeline-Tree-Care-ICP-Companion.md"), "# ICP\n");

    const scratch = path.join(root, "scratch");
    fs.mkdirSync(scratch, { recursive: true });

    const g = run(["gather", "--campaign-dir", dir, "--horizon", "13", "--scratch-dir", scratch]);
    assert.equal(g.status, 0, g.stdout + g.stderr);
    assert.match(g.stdout, /^HORIZON 13$/m);
    assert.match(g.stdout, /^CLUSTER_MAX 12$/m);
    assert.match(g.stdout, /^READY yes$/m);

    const chunk = path.join(scratch, "roadmap-chunk.md");
    fs.writeFileSync(
      chunk,
      [
        row(1, 1, "Tree Removal", "How Much Does Tree Removal Cost", "tree removal cost", "How much does tree removal cost?", "Homeowner", "Commercial"),
        row(1, 2, "Stump & Cleanup", "What a Stump Grinder Does", "stump grinding", "How does stump grinding work?", "Homeowner", "Informational"),
        row(1, 3, "Tree Pruning", "Best Season to Prune Oaks", "prune oaks", "When should I prune oak trees?", "Homeowner", "Educational"),
        row(2, 4, "Tree Health", "Spotting Oak Wilt Early", "oak wilt", "What does oak wilt look like?", "Homeowner", "Informational"),
        row(2, 5, "Tree Health", "Common Bark Fungus Questions", "bark fungus", "What is fungus on bark?", "Homeowner", "Informational"),
        row(2, 6, "Tree Pruning", "Which Pruning Tools Are Worth It", "pruning tools", "What pruning tools do I need?", "Homeowner", "Commercial"),
      ].join("\n"),
    );
    const w = run(["write-roadmap", "--campaign-dir", dir, "--horizon", "13", "--from", chunk, "--scratch-dir", scratch]);
    assert.equal(w.status, 0, w.stdout + w.stderr);
    const wOut = JSON.parse(w.stdout.trim());
    assert.equal(wOut.ok, true);

    const c = run(["cluster", "--campaign-dir", dir]);
    assert.equal(c.status, 0, c.stdout + c.stderr);
    const cOut = JSON.parse(c.stdout.trim());
    assert.deepEqual(cOut.clusters, ["Stump & Cleanup", "Tree Health", "Tree Pruning", "Tree Removal"]);

    const taxChunk = path.join(scratch, "taxonomy-chunk.md");
    fs.writeFileSync(taxChunk, SUITE_TAXONOMY);
    const t = run(["write-taxonomy", "--campaign-dir", dir, "--from", taxChunk, "--scratch-dir", scratch]);
    assert.equal(t.status, 0, t.stdout + t.stderr);
    const tOut = JSON.parse(t.stdout.trim());
    assert.equal(tOut.ok, true);
    assert.equal(tOut.tag_count, 3);
    assert.equal(tOut.clusters_mapped, 4);

    // Photo-library suite parser round-trip (catalog clone on this machine).
    const parserPath = catalogFile(
      "workflows",
      "content-pipeline-suite",
      "skills",
      "content-pipeline-photo-library",
      "scripts",
      "lib",
      "taxonomy.mjs",
    );
    if (parserPath) {
      const { parseTaxonomyMarkdown } = await import(pathToFileURL(parserPath).href);
      const parsed = parseTaxonomyMarkdown(fs.readFileSync(tOut.dest, "utf8"));
      assert.deepEqual(parsed.allowlist, ["Tree Removal", "Tree Pruning", "Tree Care"]);
      assert.equal(parsed.clusterMap.length, 4);
      assert.deepEqual(parsed.clusterMap.map((r) => r.cluster), [
        "Tree Removal",
        "Stump & Cleanup",
        "Tree Pruning",
        "Tree Health",
      ]);
      assert.equal(parsed.clusterMap[0].primary_tag, "Tree Removal");
      assert.equal(parsed.clusterMap[3].primary_tag, "Tree Care");
    }

    // roadmap-clusters helper round-trip
    const helperPath = catalogFile(
      "workflows",
      "content-pipeline-suite",
      "skills",
      "content-pipeline-init",
      "scripts",
      "lib",
      "roadmap-clusters.mjs",
    );
    if (helperPath) {
      const { extractClustersFromMarkdown } = await import(pathToFileURL(helperPath).href);
      const parsed = extractClustersFromMarkdown(fs.readFileSync(wOut.dest, "utf8"));
      assert.equal(parsed.error, undefined);
      assert.deepEqual(parsed.clusters.map((c) => c.name), ["Stump & Cleanup", "Tree Health", "Tree Pruning", "Tree Removal"]);
      assert.equal(parsed.clusters[0].count, 1);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("AE9: --campaign-dir pointing at a folder with two campaigns reports ambiguity and lists candidates", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-ambig-"));
  try {
    const agency = path.join(root, "Agency");
    write(path.join(agency, "AGENCY-CONTEXT.md"), "agency\n");
    write(path.join(agency, "Campaign-One", "CAMPAIGN-CONTEXT.md"), "one\n");
    write(path.join(agency, "Campaign-Two", "CAMPAIGN-CONTEXT.md"), "two\n");
    for (const args of [
      ["gather", "--campaign-dir", agency, "--horizon", "13"],
      ["cluster", "--campaign-dir", agency],
    ]) {
      const r = run(args);
      assert.equal(r.status, 2);
      const out = JSON.parse(r.stdout.trim());
      assert.equal(out.error, "campaign_dir_ambiguous");
      assert.deepEqual(out.candidates.sort(), ["Campaign-One", "Campaign-Two"]);
    }
    // a folder holding exactly one campaign descends into it
    fs.rmSync(path.join(agency, "Campaign-Two"), { recursive: true, force: true });
    const one = run(["gather", "--campaign-dir", agency, "--horizon", "13"]);
    assert.equal(one.status, 3); // gathers, then READY no (no resources)
    assert.match(one.stdout, new RegExp(`^PROJECT .*Campaign-One$`, "m"));
    assert.match(one.stdout, /^READY no /m);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a child folder inside a campaign resolves up to the campaign", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-child-"));
  try {
    const dir = campaign(root);
    write(path.join(dir, "CAMPAIGN-CONTEXT.md"), "campaign\n");
    const child = path.join(dir, "06-content-pipeline", "02-plan");
    fs.mkdirSync(child, { recursive: true });
    const r = run(["gather", "--campaign-dir", child, "--horizon", "13"]);
    assert.equal(r.status, 3);
    const projectLine = r.stdout.split(/\r?\n/).find((l) => l.startsWith("PROJECT "));
    assert.equal(projectLine, `PROJECT ${dir}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("runCli in-process returns the same exit code as the subprocess", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-inproc-"));
  try {
    const dir = campaign(root);
    const lines = [];
    const code = runCli(["node", "editorial-roadmap.mjs", "cluster", "--campaign-dir", dir], {
      out: (line) => lines.push(line),
    });
    assert.equal(code, 2);
    assert.equal(JSON.parse(lines[0]).error, "roadmap_missing");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// --- scratch contract (KTD6) --------------------------------------------------

test("defaultScratchRoot is ~/.content-pipeline/scratch from os.homedir()", () => {
  assert.equal(defaultScratchRoot(), path.join(os.homedir(), ".content-pipeline", "scratch"));
});

test("resolveScratchDir defaults to the home scratch root and creates it on demand", () => {
  const dir = resolveScratchDir("");
  assert.equal(dir, path.join(os.homedir(), ".content-pipeline", "scratch"));
  assert.equal(fs.existsSync(dir), true);
});

test("resolveScratchDir honors an explicit --scratch-dir and creates it", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scratch-flag-"));
  try {
    const target = path.join(root, "nested", "scratch");
    const dir = resolveScratchDir(target);
    assert.equal(dir, path.resolve(target));
    assert.equal(fs.existsSync(dir), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("--from inside the scratch root is accepted and readable", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scratch-in-"));
  try {
    const scratch = resolveScratchDir(path.join(root, "scratch"));
    const file = path.join(scratch, "roadmap-chunk.md");
    fs.writeFileSync(file, "chunk body\n");
    const checked = assertScratchPath(file, scratch);
    assert.equal(checked.error, undefined);
    assert.equal(checked.path, path.resolve(file));
    const read = readScratchFile(file, scratch);
    assert.equal(read.text, "chunk body\n");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("--from outside the scratch root is rejected with bad_from", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scratch-out-"));
  try {
    const scratch = resolveScratchDir(path.join(root, "scratch"));
    const outside = path.join(root, "outside.md");
    fs.writeFileSync(outside, "nope\n");
    assert.equal(assertScratchPath(outside, scratch).error, "bad_from");
    assert.equal(assertScratchPath(path.join(scratch, "..", "outside.md"), scratch).error, "bad_from");
    assert.equal(readScratchFile(outside, scratch).error, "bad_from");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("--from missing inside the scratch root is bad_from", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scratch-miss-"));
  try {
    const scratch = resolveScratchDir(path.join(root, "scratch"));
    const checked = assertScratchPath(path.join(scratch, "nope.md"), scratch);
    assert.equal(checked.error, "bad_from");
    assert.equal(checked.reason, "not_found");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("cleanupScratch deletes the applied file and never throws on a missing one", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scratch-del-"));
  try {
    const scratch = resolveScratchDir(path.join(root, "scratch"));
    const file = path.join(scratch, "taxonomy-chunk.md");
    fs.writeFileSync(file, "body\n");
    assert.equal(cleanupScratch(file), true);
    assert.equal(fs.existsSync(file), false);
    assert.equal(cleanupScratch(file), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
