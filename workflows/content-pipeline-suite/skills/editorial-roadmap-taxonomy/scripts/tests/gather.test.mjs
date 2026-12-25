import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import zlib from "node:zlib";

import {
  campaignRoot,
  extractFanoutQueries,
  extractPaaQuestions,
  extractSiblingTags,
  gatherRoadmap,
  printGather,
  zipRead,
} from "../lib/gather-roadmap.mjs";
import { roadmapHeadsState } from "../lib/roadmap.mjs";

/** Minimal stored-ZIP writer so fixtures need no external package. */
function makeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const crcTable = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    return table;
  })();
  const crc32 = (buf) => {
    let crc = -1;
    for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
    return (crc ^ -1) >>> 0;
  };
  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, "utf8");
    const data = Buffer.from(String(content), "utf8");
    const comp = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, comp);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0, 8);
    cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(comp.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + comp.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, eocd]);
}

function sharedStrings(strings) {
  return `<?xml version="1.0" encoding="UTF-8"?><sst count="${strings.length}">${strings
    .map((s) => `<si><t>${s}</t></si>`)
    .join("")}</sst>`;
}

function makeXlsx(rows, sheetName = "Triggers") {
  const strings = [];
  const sheetRows = [];
  rows.forEach((row, r) => {
    const cells = [];
    row.forEach((value, c) => {
      const col = String.fromCharCode(65 + c);
      const idx = strings.length;
      strings.push(String(value));
      cells.push(`<c r="${col}${r + 1}" t="s"><v>${idx}</v></c>`);
    });
    sheetRows.push(`<row r="${r + 1}">${cells.join("")}</row>`);
  });
  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>${sheetRows.join("")}</sheetData></worksheet>`;
  return makeZip({
    "xl/workbook.xml": `<?xml version="1.0"?><workbook><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/sharedStrings.xml": sharedStrings(strings),
    "xl/worksheets/sheet1.xml": sheetXml,
  });
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

/**
 * Build a fixture campaign with the eight resource classes under 01-resources.
 * `omit` removes a class directory/file to test missing classes.
 */
function fixtureCampaign(root, { omit = [] } = {}) {
  const campaign = path.join(root, "Ridgeline-Tree-Care");
  const res = path.join(campaign, "06-content-pipeline", "01-resources");
  fs.mkdirSync(res, { recursive: true });
  const has = (name) => !omit.includes(name);
  if (has("dossier")) write(path.join(res, "dossier", "Ridgeline-Dossier.md"), "# Ridgeline Tree Care\n");
  if (has("onpage")) write(path.join(res, "onpage", "onpage-crawl-ridgelinetreecare-2026-10-01.csv"), "url,title\nhttps://example.com,Home\n");
  if (has("matrix")) {
    write(
      path.join(res, "matrix", "tree removal_matrix.xlsx"),
      makeXlsx(
        [
          ["Term", "Count"],
          ["tree removal", "120"],
          ["tree trimming", "80"],
        ],
        "Triggers",
      ),
    );
  }
  if (has("personas")) {
    write(
      path.join(res, "personas", "treeremoval_personas.xlsx"),
      makeXlsx(
        [
          ["Decision Maker", "Purchase Influencer"],
          ["Jane Homeowner", "Sam Neighbor"],
        ],
        "Personas",
      ),
    );
  }
  if (has("paa")) {
    write(
      path.join(res, "paa", "paa-tree-removal-2026-10-01.json"),
      JSON.stringify({ paa_questions: ["How much does tree removal cost?", "Is tree removal covered by insurance?"] }),
    );
  }
  if (has("fanout")) {
    write(
      path.join(res, "fanout", "fanout-queries-tree-removal-2026-10-01.json"),
      JSON.stringify({ generated_queries: ["tree removal cost near me", "emergency tree removal weekend"] }),
    );
  }
  if (has("product_doc")) write(path.join(res, "Product-Documentation.md"), "# Product Documentation\n");
  if (has("icp")) write(path.join(res, "Ridgeline-Tree-Care-ICP-Companion.md"), "# ICP\n");
  return campaign;
}

test("zipRead reads a stored/deflated entry", () => {
  const buf = makeZip({ "a/b.txt": "hello" });
  assert.equal(zipRead(buf, "a/b.txt"), "hello");
  assert.equal(zipRead(buf, "a/missing.txt"), null);
});

test("extractSiblingTags reads an Allowlist table", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sib-"));
  try {
    const file = path.join(dir, "siteswarm-tag-tag-taxonomy.md");
    fs.writeFileSync(
      file,
      "# SiteSwarm tag taxonomy — Example\n\n## Allowlist\n\n| Tag | Use for |\n|-----|---------|\n| Tree Care | care |\n| Tree Removal | removal |\n\n## Cluster → tag mapping\n\n| Roadmap cluster | Primary tag | Geo tag |\n|---|---|---|\n| A | Tree Care | — |\n",
    );
    assert.deepEqual(extractSiblingTags(file), ["Tree Care", "Tree Removal"]);
    assert.equal(extractSiblingTags(path.join(dir, "missing.md")), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("extractPaaQuestions and extractFanoutQueries read fixture JSON", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pq-"));
  try {
    const paa = path.join(dir, "paa-x.json");
    fs.writeFileSync(paa, JSON.stringify({ paa_questions: ["What is X?", "How long does it take?"] }));
    assert.deepEqual(extractPaaQuestions([paa]), ["What is X?", "How long does it take?"]);
    const fanout = path.join(dir, "fanout-x.json");
    fs.writeFileSync(fanout, JSON.stringify({ generated_queries: [{ query: "alpha" }, { text: "beta" }] }));
    const out = [];
    extractFanoutQueries(fanout, out);
    assert.deepEqual(out, ["alpha", "beta"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("campaignRoot strips pipeline children", () => {
  const root = path.resolve(os.tmpdir(), "camp", "Ridgeline");
  assert.equal(
    campaignRoot(path.join(root, "06-content-pipeline", "02-plan")),
    root,
  );
  assert.equal(campaignRoot(path.join(root, "01-resources")), root);
  assert.equal(campaignRoot(root), root);
});

test("happy path: fixture campaign gather prints READY yes and every KTD7 label", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gather-ok-"));
  try {
    const campaign = fixtureCampaign(root);
    const scratch = path.join(root, "scratch");
    const facts = gatherRoadmap({
      campaignDir: campaign,
      horizon: 26,
      scratchDir: scratch,
      state: roadmapHeadsState(path.join(campaign, "06-content-pipeline", "02-plan", "editorial-roadmap.md"), 26),
    });
    assert.equal(facts.error, undefined);
    assert.equal(facts.missing.length, 0);
    assert.equal(facts.personas.length, 2);
    assert.equal(facts.personas[0].name, "Jane Homeowner");
    assert.equal(facts.personas[0].cat, "Decision Maker");
    assert.equal(facts.personas[1].name, "Sam Neighbor");
    assert.deepEqual(facts.triggers, ["tree removal", "tree trimming"]);
    assert.equal(facts.questions.length, 2);
    assert.equal(facts.fanout.length, 2);

    const lines = [];
    const code = printGather(facts, (l) => lines.push(l));
    assert.equal(code, 0);
    const text = lines.join("\n");
    for (const label of [
      "HORIZON 26",
      "CADENCE 3 posts per week",
      "NEXT weeks 1-4",
      "ROWS_NEEDED 12",
      "ROADMAP_STATE exists=false rows=0 max_week=0 clusters=0",
      "PROJECT ",
      "CAMPAIGN Ridgeline-Tree-Care",
      "MODE roadmap",
      "RESOURCES present ",
      "ROADMAP missing",
      "TAXONOMY missing",
      "TAXONOMY_FORMAT missing",
      "TAXONOMY_TAGS 0",
      "CLASSES {",
      "MISSING none",
      "CM_P 1 | Decision Maker | Jane Homeowner",
      "PERSONA Jane Homeowner",
      "PERSONA Sam Neighbor",
      "CM_P_COUNT 2",
      "TW tree removal",
      "TW tree trimming",
      "TW_COUNT 2",
      "CLUSTER_MAX 12",
      "PAA_UNIQUE 2",
      "Q How much does tree removal cost?",
      "Q Is tree removal covered by insurance?",
      "QFO tree removal cost near me",
      "QFO_COUNT 2",
      "SIBLING_TAGS 0",
      "SCRATCH_DIR ",
      "WRITE_ONLY_ROADMAP ",
      "WRITE_ONLY_TAXONOMY ",
      "READY yes",
    ]) {
      assert.equal(text.includes(label), true, `missing label: ${label}\n${text}`);
    }
    // order: HORIZON, CADENCE, NEXT, ROWS_NEEDED first
    assert.equal(lines[0], "HORIZON 26");
    assert.match(lines[1], /^CADENCE /);
    assert.equal(lines[2], "NEXT weeks 1-4");
    assert.equal(lines[3], "ROWS_NEEDED 12");
    assert.equal(lines[lines.length - 1], "READY yes");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("gather reports existing roadmap rows, max week, cluster count, and next week (R18)", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gather-state-"));
  try {
    const campaign = fixtureCampaign(root);
    const plan = path.join(campaign, "06-content-pipeline", "02-plan");
    fs.mkdirSync(plan, { recursive: true });
    fs.writeFileSync(
      path.join(plan, "editorial-roadmap.md"),
      [
        "| Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        "| 1 | 1 | Tree Removal | How Much Does Tree Removal Cost | t1 | q1? | Homeowner | Commercial |",
        "| 1 | 2 | Tree Pruning | Best Time to Prune Oaks | t2 | q2? | Homeowner | Educational |",
        "| 1 | 3 | Tree Health | Spotting Oak Wilt Early | t3 | q3? | Homeowner | Informational |",
        "| 2 | 4 | Tree Removal | When to Call an Emergency Arborist | t4 | q4? | Homeowner | Transactional |",
        "| 2 | 5 | Tree Pruning | Pruning Tools Every Homeowner Needs | t5 | q5? | Homeowner | Commercial |",
        "| 2 | 6 | Tree Health | Fungal Growth at the Trunk Base | t6 | q6? | Homeowner | Informational |",
      ].join("\n"),
    );
    const scratch = path.join(root, "scratch");
    const facts = gatherRoadmap({
      campaignDir: campaign,
      horizon: 26,
      scratchDir: scratch,
      state: roadmapHeadsState(path.join(plan, "editorial-roadmap.md"), 26),
    });
    assert.equal(facts.roadmap_present, true);
    assert.equal(facts.state.row_count, 6);
    assert.equal(facts.state.max_week, 2);
    assert.equal(facts.state.cluster_count, 3);
    assert.equal(facts.state.next, "weeks 3-6");
    const lines = [];
    const code = printGather(facts, (l) => lines.push(l));
    assert.equal(code, 0);
    assert.equal(lines.includes("NEXT weeks 3-6"), true);
    assert.equal(lines.includes("ROWS_NEEDED 12"), true);
    assert.equal(lines.includes("ROADMAP_STATE exists=true rows=6 max_week=2 clusters=3"), true);
    assert.equal(lines.includes(`ROADMAP present ${path.join(campaign, "06-content-pipeline", "02-plan", "editorial-roadmap.md")}`), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: missing matrix prints READY no with matrix and exits 3", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gather-miss-"));
  try {
    const campaign = fixtureCampaign(root, { omit: ["matrix"] });
    const facts = gatherRoadmap({
      campaignDir: campaign,
      horizon: 13,
      scratchDir: path.join(root, "scratch"),
      state: roadmapHeadsState(path.join(campaign, "06-content-pipeline", "02-plan", "editorial-roadmap.md"), 13),
    });
    assert.deepEqual(facts.missing, ["matrix"]);
    const lines = [];
    const code = printGather(facts, (l) => lines.push(l));
    assert.equal(code, 3);
    assert.equal(lines[lines.length - 1], "READY no matrix");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: missing required resource list joins every missing class", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gather-miss2-"));
  try {
    const campaign = fixtureCampaign(root, { omit: ["matrix", "paa", "fanout"] });
    const facts = gatherRoadmap({
      campaignDir: campaign,
      horizon: 13,
      scratchDir: path.join(root, "scratch"),
      state: roadmapHeadsState(path.join(campaign, "06-content-pipeline", "02-plan", "editorial-roadmap.md"), 13),
    });
    assert.deepEqual(facts.missing, ["matrix", "paa", "fanout"]);
    const lines = [];
    const code = printGather(facts, (l) => lines.push(l));
    assert.equal(code, 3);
    assert.equal(lines[lines.length - 1], "READY no matrix,paa,fanout");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("error: missing campaign folder reports campaign_dir_not_found", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gather-nodir-"));
  try {
    const facts = gatherRoadmap({
      campaignDir: path.join(root, "does-not-exist"),
      horizon: 13,
      scratchDir: path.join(root, "scratch"),
    });
    assert.equal(facts.error, "campaign_dir_not_found");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("gather reports an existing over-cap taxonomy and a legacy taxonomy", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gather-tax-"));
  try {
    const campaign = fixtureCampaign(root);
    const plan = path.join(campaign, "06-content-pipeline", "02-plan");
    const tax = path.join(plan, "siteswarm-tag-taxonomy.md");
    const rows = Array.from({ length: 15 }, (_, i) => `| Tag ${i + 1} | use ${i + 1} |`).join("\n");
    write(tax, `## Allowlist\n\n| Tag | Use for |\n|---|---|\n${rows}\n\n## Cluster → tag mapping\n\n| Roadmap cluster | Primary tag | Geo tag |\n|---|---|---|\n| C | Tag 1 | — |\n`);
    const over = gatherRoadmap({
      campaignDir: campaign,
      horizon: 13,
      scratchDir: path.join(root, "scratch"),
      state: roadmapHeadsState(path.join(plan, "editorial-roadmap.md"), 13),
    });
    assert.equal(over.taxonomy_tags, 15);
    assert.equal(over.taxonomy_over_cap, true);
    assert.equal(over.taxonomy_format, "suite");
    const lines = [];
    printGather(over, (l) => lines.push(l));
    assert.match(lines.find((l) => l.startsWith("TAXONOMY_TAGS ")), /15 > 12/);

    write(tax, "## Allowlist\n\n| Tag | Focus |\n|---|---|\n| X | y |\n\n## Cluster\n\n- X: k\n");
    const legacy = gatherRoadmap({
      campaignDir: campaign,
      horizon: 13,
      scratchDir: path.join(root, "scratch"),
      state: roadmapHeadsState(path.join(plan, "editorial-roadmap.md"), 13),
    });
    assert.equal(legacy.taxonomy_format, "legacy");
    assert.equal(legacy.taxonomy_needs_rewrite, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("gather reads a sibling taxonomy tag list when --sibling is given", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gather-sib-"));
  try {
    const campaign = fixtureCampaign(root);
    const sibling = path.join(root, "sibling", "siteswarm-tag-taxonomy.md");
    write(sibling, "## Allowlist\n\n| Tag | Use for |\n|---|---|\n| Tree Care | x |\n| Tree Removal | y |\n");
    const facts = gatherRoadmap({
      campaignDir: campaign,
      horizon: 13,
      scratchDir: path.join(root, "scratch"),
      sibling,
      state: roadmapHeadsState(path.join(campaign, "06-content-pipeline", "02-plan", "editorial-roadmap.md"), 13),
    });
    assert.deepEqual(facts.sibling_tags, ["Tree Care", "Tree Removal"]);
    const lines = [];
    printGather(facts, (l) => lines.push(l));
    assert.equal(lines.includes("SIBLING_TAGS 2"), true);
    assert.equal(lines.includes("TAG Tree Care"), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
