import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  CHUNK_ROWS_MAX,
  CLUSTER_MAX,
  POSTS_PER_WEEK,
  ROADMAP_COLS,
  destClusters,
  destMaxWeek,
  extractRoadmapDataRows,
  parseRoadmapCells,
  parseRoadmapRows,
  renderRoadmapTable,
  roadmapHeadsState,
  roadmapNext,
  titleStem,
  validateRoadmapChunk,
} from "../lib/roadmap.mjs";

function row(week, post, cluster, title, trigger, paa, persona, intent) {
  return `| ${week} | ${post} | ${cluster} | ${title} | ${trigger} | ${paa} | ${persona} | ${intent} |`;
}

function chunk(rows) {
  return rows.join("\n");
}

const WEEK1_2 = [
  row(1, 1, "Tree Removal", "How Much Does Tree Removal Cost", "tree removal cost", "How much does tree removal cost?", "Homeowner", "Commercial"),
  row(1, 2, "Tree Removal", "Signs a Dead Tree Must Come Down", "dead tree removal", "When should a dead tree be removed?", "Homeowner", "Informational"),
  row(1, 3, "Tree Pruning", "Best Time to Prune Oak Trees", "when to prune oak trees", "When is the best time to prune oaks?", "Homeowner", "Educational"),
  row(2, 4, "Tree Pruning", "How to Trim Overgrown Branches Safely", "trim overgrown branches", "How do I trim overgrown branches?", "DIY Homeowner", "How-To"),
  row(2, 5, "Tree Health", "Why Are My Leaves Turning Yellow in Summer", "yellow leaves in summer", "Why do leaves turn yellow in summer?", "Homeowner", "Informational"),
  row(2, 6, "Tree Health", "Can a Storm-Damaged Tree Be Saved", "storm damaged tree", "Can a storm damaged tree be saved?", "Homeowner", "Informational"),
];

test("constants match the contract", () => {
  assert.equal(POSTS_PER_WEEK, 3);
  assert.equal(CHUNK_ROWS_MAX, 12);
  assert.equal(CLUSTER_MAX, 12);
  assert.deepEqual(ROADMAP_COLS, [
    "Week",
    "Post",
    "Cluster",
    "Working Title",
    "Trigger Word",
    "PAA/QFO Linkage",
    "Target Persona",
    "User Intent",
  ]);
});

test("happy path: 6-row weeks 1-2 chunk passes and renders exact header", () => {
  const result = validateRoadmapChunk(chunk(WEEK1_2), { destText: "", replace: true, horizon: 26 });
  assert.equal(result.error, undefined);
  assert.equal(result.rows.length, 6);
  assert.equal(result.cluster_count, 3);
  assert.equal(result.next, "weeks 3-6");
  assert.equal(result.rows_needed, 12);
  assert.deepEqual(result.existing_stem_warnings, {});

  const rendered = renderRoadmapTable(result.rows, true);
  const lines = rendered.split("\n");
  assert.equal(lines[0], `| ${ROADMAP_COLS.join(" | ")} |`);
  assert.equal(lines[1], `| ${ROADMAP_COLS.map(() => "---").join(" | ")} |`);
  assert.equal(lines.length, 8);
  assert.equal(extractRoadmapDataRows(rendered).length, 6);
  assert.equal(destMaxWeek(rendered), 2);
  assert.deepEqual([...destClusters(rendered)].sort(), ["Tree Health", "Tree Pruning", "Tree Removal"]);
});

test("happy path: roadmapNext reports weeks 3-6 with 12 rows after week 2 on horizon 26", () => {
  assert.deepEqual(roadmapNext(2, 26), { next: "weeks 3-6", rows_needed: 12 });
  assert.deepEqual(roadmapNext(0, 13), { next: "weeks 1-4", rows_needed: 12 });
  assert.deepEqual(roadmapNext(12, 13), { next: "week 13", rows_needed: 3 });
  assert.deepEqual(roadmapNext(13, 13), { next: "cluster", rows_needed: 0 });
  assert.deepEqual(roadmapNext(24, 26), { next: "weeks 25-26", rows_needed: 6 });
  assert.deepEqual(roadmapNext(26, 26), { next: "cluster", rows_needed: 0 });
  assert.deepEqual(roadmapNext(0, 0), { next: "horizon? 13 or 26", rows_needed: 0 });
});

test("edge: horizon 13 last chunk is week 13 (3 rows)", () => {
  const existing = renderRoadmapTable(
    Array.from({ length: 36 }, (_, i) => {
      const week = Math.floor(i / 3) + 1;
      return [
        String(week),
        String(i + 1),
        `Cluster ${week % 12}`,
        `Unique Title Number ${i + 1} Here`,
        `trigger ${i + 1}`,
        `PAA question ${i + 1}?`,
        "Homeowner",
        "Informational",
      ];
    }),
    true,
  );
  assert.equal(destMaxWeek(existing), 12);
  const last = [
    row(13, 37, "Cluster 1", "Winter Storm Damage Checklist", "trigger a", "PAA a?", "Homeowner", "Informational"),
    row(13, 38, "Cluster 2", "When to Call an Emergency Arborist", "trigger b", "PAA b?", "Homeowner", "Informational"),
    row(13, 39, "Cluster 3", "Choosing a Reputable Tree Service", "trigger c", "PAA c?", "Homeowner", "Informational"),
  ];
  const result = validateRoadmapChunk(chunk(last), { destText: existing, replace: false, horizon: 13 });
  assert.equal(result.error, undefined, JSON.stringify(result));
  assert.equal(result.next, "cluster");
  assert.equal(result.rows_needed, 0);
});

test("edge: horizon 26 last chunk is weeks 25-26 (6 rows)", () => {
  const existing = renderRoadmapTable(
    Array.from({ length: 72 }, (_, i) => {
      const week = Math.floor(i / 3) + 1;
      return [
        String(week),
        String(i + 1),
        `Cluster ${week % 12}`,
        `Unique Title Number ${i + 1} Here`,
        `trigger ${i + 1}`,
        `PAA question ${i + 1}?`,
        "Homeowner",
        "Informational",
      ];
    }),
    true,
  );
  assert.equal(destMaxWeek(existing), 24);
  const rows = [];
  let post = 73;
  const closing = [
    "Right Time to Remove a Leaning Tree",
    "Signs of Root Rot Near a House",
    "Protecting Trees During Drought",
    "Pruning Mistakes That Harm Oaks",
    "Why Stumps Attract Termites",
    "Choosing Mulch Around Young Trees",
  ];
  let ci = 0;
  for (const week of [25, 26]) {
    for (let k = 0; k < 3; k++) {
      rows.push(
        row(week, post++, `Cluster ${(post % 12) + 1}`, closing[ci++], `t${post}`, `Q${post}?`, "Homeowner", "Informational"),
      );
    }
  }
  const result = validateRoadmapChunk(chunk(rows), { destText: existing, replace: false, horizon: 26 });
  assert.equal(result.error, undefined, JSON.stringify(result));
  assert.equal(result.next, "cluster");
});

test("edge: week 14 on horizon 13 fails week_past_horizon and horizon 0 fails horizon_missing", () => {
  const existing = renderRoadmapTable(
    Array.from({ length: 39 }, (_, i) => {
      const week = Math.floor(i / 3) + 1;
      return [
        String(week),
        String(i + 1),
        `Cluster ${week % 12}`,
        `Unique Title Number ${i + 1} Here`,
        `trigger ${i + 1}`,
        `PAA question ${i + 1}?`,
        "Homeowner",
        "Informational",
      ];
    }),
    true,
  );
  const past = [
    row(14, 40, "Cluster 1", "One Past The End A", "t1", "Q1?", "Homeowner", "Informational"),
    row(14, 41, "Cluster 2", "One Past The End B", "t2", "Q2?", "Homeowner", "Informational"),
    row(14, 42, "Cluster 3", "One Past The End C", "t3", "Q3?", "Homeowner", "Informational"),
  ];
  const result = validateRoadmapChunk(chunk(past), { destText: existing, replace: false, horizon: 13 });
  assert.equal(result.error, "week_past_horizon");
  assert.equal(result.horizon, 13);

  assert.equal(validateRoadmapChunk(chunk(WEEK1_2), { horizon: 0 }).error, "horizon_missing");
  assert.equal(validateRoadmapChunk(chunk(WEEK1_2), { horizon: 52 }).error, "horizon_missing");
});

test("edge: empty chunk, no data rows, 4 rows across 2 weeks, 4 rows in one week", () => {
  assert.equal(validateRoadmapChunk("", { horizon: 13 }).error, "empty_chunk");
  assert.equal(validateRoadmapChunk("just prose", { horizon: 13 }).error, "no_data_rows");

  const fourInOne = [
    row(1, 1, "A One", "Title one", "t1", "q1?", "Homeowner", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(1, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
    row(1, 4, "A Four", "Title four", "t4", "q4?", "Homeowner", "Informational"),
  ];
  const oneWeek = validateRoadmapChunk(chunk(fourInOne), { horizon: 13 });
  assert.equal(oneWeek.error, "need_3_posts_per_week");
  assert.deepEqual(oneWeek.weeks, { "1": 4 });

  const twoWeeks = [
    row(1, 1, "A One", "Title one", "t1", "q1?", "Homeowner", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(2, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
    row(2, 4, "A Four", "Title four", "t4", "q4?", "Homeowner", "Informational"),
  ];
  const notDivisible = validateRoadmapChunk(chunk(twoWeeks), { horizon: 13 });
  assert.equal(notDivisible.error, "need_3_to_12_rows");
  assert.equal(notDivisible.rows, 4);
});

test("edge: non-contiguous weeks fail wrong_weeks", () => {
  const gap = [
    row(1, 1, "A One", "Title one", "t1", "q1?", "Homeowner", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(1, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
    row(3, 4, "A Four", "Title four", "t4", "q4?", "Homeowner", "Informational"),
    row(3, 5, "A Five", "Title five", "t5", "q5?", "Homeowner", "Informational"),
    row(3, 6, "A Six", "Title six", "t6", "q6?", "Homeowner", "Informational"),
  ];
  const result = validateRoadmapChunk(chunk(gap), { horizon: 13 });
  assert.equal(result.error, "wrong_weeks");
  assert.deepEqual(result.weeks, [1, 3]);
  assert.equal(result.expected, "weeks 1-4");
});

test("edge: missing columns and empty cells", () => {
  const short = [
    "| 1 | 1 | Cluster | Title one | t | q? | Persona |",
    "| 1 | 2 | Cluster | Title two | t | q? | Persona |",
    "| 1 | 3 | Cluster | Title three | t | q? | Persona |",
  ];
  assert.equal(validateRoadmapChunk(chunk(short), { horizon: 13 }).error, "need_8_cols");
  const noTrigger = [
    row(1, 1, "A One", "Title one", "—", "q1?", "Homeowner", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(1, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
  ];
  assert.equal(validateRoadmapChunk(chunk(noTrigger), { horizon: 13 }).error, "empty_trigger");
  const noPaa = [
    row(1, 1, "A One", "Title one", "t1", " ", "Homeowner", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(1, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
  ];
  assert.equal(validateRoadmapChunk(chunk(noPaa), { horizon: 13 }).error, "empty_paa");
  const emptyCell = [
    row(1, 1, "A One", "Title one", "t1", "q1?", "", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(1, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
  ];
  assert.equal(validateRoadmapChunk(chunk(emptyCell), { horizon: 13 }).error, "empty_cell");
});

test("edge: 5-word Cluster fails cluster_too_long; Cluster equal to title fails cluster_is_title", () => {
  const long = [
    row(1, 1, "One Two Three Four Five", "Title one", "t1", "q1?", "Homeowner", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(1, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
  ];
  const longResult = validateRoadmapChunk(chunk(long), { horizon: 13 });
  assert.equal(longResult.error, "cluster_too_long");
  assert.equal(longResult.line, 1);

  const same = [
    row(1, 1, "Same Title", "Same Title", "t1", "q1?", "Homeowner", "Informational"),
    row(1, 2, "A Two", "Title two", "t2", "q2?", "Homeowner", "Informational"),
    row(1, 3, "A Three", "Title three", "t3", "q3?", "Homeowner", "Informational"),
  ];
  assert.equal(validateRoadmapChunk(chunk(same), { horizon: 13 }).error, "cluster_is_title");
});

test("edge: more than 12 distinct clusters fails too_many_clusters", () => {
  // Existing roadmap holds 12 distinct clusters across weeks 1-4.
  const existingRows = [];
  for (let week = 1; week <= 4; week++) {
    for (let p = 0; p < 3; p++) {
      const n = (week - 1) * 3 + p + 1;
      existingRows.push([
        String(week),
        String(n),
        `Cluster${String.fromCharCode(64 + ((n - 1) % 12) + 1)}`,
        `Existing Title Number ${n} Here`,
        `t${n}`,
        `q${n}?`,
        "Homeowner",
        "Informational",
      ]);
    }
  }
  const existing = renderRoadmapTable(existingRows, true);
  assert.equal(destClusters(existing).size, 12);
  const chunkRows = [
    row(5, 13, "Cluster13", "Fresh Topic Thirteen A", "t13", "q13?", "Homeowner", "Informational"),
    row(5, 14, "ClusterA", "Fresh Topic Alpha B", "t14", "q14?", "Homeowner", "Informational"),
    row(5, 15, "ClusterB", "Fresh Topic Beta C", "t15", "q15?", "Homeowner", "Informational"),
  ];
  const result = validateRoadmapChunk(chunk(chunkRows), { destText: existing, replace: false, horizon: 26 });
  assert.equal(result.error, "too_many_clusters");
  assert.equal(result.cluster_count, 13);
});

test("happy path: three titles with the same stem fail title_stem_repeated; two pass", () => {
  const three = [
    row(1, 1, "Cost", "How Much Does X Cost", "t1", "q1?", "Homeowner", "Commercial"),
    row(1, 2, "Cost", "How Much Does Y Cost", "t2", "q2?", "Homeowner", "Commercial"),
    row(1, 3, "Cost", "How Much Does Z Cost", "t3", "q3?", "Homeowner", "Commercial"),
  ];
  const rejected = validateRoadmapChunk(chunk(three), { horizon: 13 });
  assert.equal(rejected.error, "title_stem_repeated");
  assert.equal(rejected.stem, "how much does");
  assert.equal(rejected.count, 3);

  const two = [
    row(1, 1, "Cost", "How Much Does X Cost", "t1", "q1?", "Homeowner", "Commercial"),
    row(1, 2, "Cost", "How Much Does Y Cost", "t2", "q2?", "Homeowner", "Commercial"),
    row(1, 3, "Cost", "What Drives Tree Removal Pricing", "t3", "q3?", "Homeowner", "Commercial"),
  ];
  const ok = validateRoadmapChunk(chunk(two), { horizon: 13 });
  assert.equal(ok.error, undefined, JSON.stringify(ok));
});

test("edge: pre-existing tripled stem warns but does not block; new chunk with that stem is rejected", () => {
  const existingRows = [
    row(1, 1, "Selling", "We Buy Houses Fast", "t1", "q1?", "Seller", "Commercial"),
    row(1, 2, "Selling", "We Buy Houses Anywhere", "t2", "q2?", "Seller", "Commercial"),
    row(1, 3, "Selling", "We Buy Houses As-Is", "t3", "q3?", "Seller", "Commercial"),
  ];
  const existing = renderRoadmapTable(existingRows.map((r) => parseRoadmapCells(r)), true);

  const other = [
    row(2, 4, "Cost", "Closing Costs Explained", "t4", "q4?", "Seller", "Educational"),
    row(2, 5, "Cost", "When to Expect a Cash Offer", "t5", "q5?", "Seller", "Informational"),
    row(2, 6, "Cost", "How Appraisal Gaps Work", "t6", "q6?", "Seller", "Informational"),
  ];
  const ok = validateRoadmapChunk(chunk(other), { destText: existing, replace: false, horizon: 13 });
  assert.equal(ok.error, undefined, JSON.stringify(ok));
  assert.deepEqual(ok.existing_stem_warnings, { "we buy houses": 3 });

  const usesStem = [
    row(2, 4, "Selling", "We Buy Houses Today", "t4", "q4?", "Seller", "Commercial"),
    row(2, 5, "Cost", "When to Expect a Cash Offer", "t5", "q5?", "Seller", "Informational"),
    row(2, 6, "Cost", "How Appraisal Gaps Work", "t6", "q6?", "Seller", "Informational"),
  ];
  const rejected = validateRoadmapChunk(chunk(usesStem), { destText: existing, replace: false, horizon: 13 });
  assert.equal(rejected.error, "title_stem_repeated");
  assert.equal(rejected.stem, "we buy houses");
  assert.equal(rejected.count, 4);
});

test("titleStem normalizes punctuation and case to the first three words", () => {
  assert.equal(titleStem("How Much Does Tree Removal Cost?"), "how much does");
  assert.equal(titleStem("  Tree-Care:  Is It Worth It? "), "tree care is");
  assert.equal(titleStem("Two Words"), "two words");
});

test("existing roadmap state reports rows, max week, clusters, and next", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roadmap-state-"));
  try {
    const dest = path.join(dir, "editorial-roadmap.md");
    const missing = roadmapHeadsState(dest, 26);
    assert.equal(missing.exists, false);
    assert.equal(missing.row_count, 0);
    assert.equal(missing.next, "weeks 1-4");
    const rendered = renderRoadmapTable(WEEK1_2.map((r) => parseRoadmapCells(r)), true);
    fs.writeFileSync(dest, rendered);
    const state = roadmapHeadsState(dest, 26);
    assert.equal(state.exists, true);
    assert.equal(state.row_count, 6);
    assert.equal(state.max_week, 2);
    assert.equal(state.cluster_count, 3);
    assert.equal(state.next, "weeks 3-6");
    assert.equal(state.rows_needed, 12);
    assert.equal(state.bytes, Buffer.byteLength(rendered));
    assert.equal(parseRoadmapRows(rendered).length, 6);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
