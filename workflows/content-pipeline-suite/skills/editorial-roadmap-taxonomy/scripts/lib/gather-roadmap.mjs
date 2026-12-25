/**
 * Gather roadmap state and context from `{campaign}/06-content-pipeline/01-resources/`.
 *
 * Prints labeled lines only and never writes files. Bounded output so a small
 * local model can read it without loading source bodies.
 *
 * Labels (in order): HORIZON, CADENCE, NEXT, ROWS_NEEDED, PROJECT, CAMPAIGN,
 * MODE roadmap, RESOURCES, ROADMAP, TAXONOMY, TAXONOMY_FORMAT, TAXONOMY_TAGS,
 * CLASSES, MISSING, CM_P, PERSONA, CM_P_COUNT, TW, TW_COUNT, CLUSTER_MAX,
 * PAA_UNIQUE, Q, QFO, QFO_COUNT, SIBLING_TAGS, TAG, SCRATCH_DIR,
 * WRITE_ONLY_ROADMAP, WRITE_ONLY_TAXONOMY, READY yes|no.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

import { CLUSTER_MAX, POSTS_PER_WEEK, CHUNK_ROWS_MAX } from "./roadmap.mjs";
import { TAXONOMY_MAX_TAGS, readTaxonomy } from "./taxonomy.mjs";

export const MAX_PAA = 40;
export const MAX_CM_P = 5;
export const MAX_TW = 24;
export const MAX_QFO = 30;

function exists(p) {
  try {
    return Boolean(p) && fs.existsSync(p);
  } catch {
    return false;
  }
}

/** Windows path, or Git Bash /c/Users/... -> C:/Users/... */
export function winPath(p) {
  const raw = String(p || "").trim();
  const posix = raw.match(/^\/([a-zA-Z])\/(.*)$/);
  if (posix) return path.resolve(posix[1].toUpperCase() + ":/" + posix[2]);
  return path.resolve(raw);
}

/** Strip intake / audit / pipeline children. Campaign folder holds 01-intake. */
export function campaignRoot(dir) {
  const child = new Set([
    "1.2-audit",
    "1.1-docs",
    "01-intake",
    "audit",
    "06-content-pipeline",
    "01-resources",
    "02-plan",
  ]);
  let cur = path.resolve(dir);
  for (let i = 0; i < 4; i++) {
    const base = path.basename(cur);
    if (!child.has(base)) break;
    const parent = path.dirname(cur);
    if (!parent || parent === cur) break;
    cur = parent;
  }
  return cur;
}

const RESERVED_CHILD = new Set([
  "archived-campaigns",
  "01-intake",
  "02-deliverables",
  "03-decisions",
  "04-archives",
  "06-content-pipeline",
  "One-Off-Orders",
  "Client-Communications",
  "image-library",
]);

function childDirs(dir) {
  if (!exists(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((ent) => ent.isDirectory() && !ent.name.startsWith(".") && !RESERVED_CHILD.has(ent.name))
    .map((ent) => path.join(dir, ent.name));
}

function hasMarker(dir, name) {
  return exists(path.join(dir, name));
}

function campaignChildren(dir) {
  return childDirs(dir).filter((child) => hasMarker(child, "CAMPAIGN-CONTEXT.md"));
}

function slugKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function pickCampaign(dirs, hintText) {
  if (dirs.length === 1) return dirs[0];
  const hint = slugKey(hintText);
  if (!hint) return null;
  const hits = dirs.filter((dir) => {
    const base = slugKey(path.basename(dir));
    return base && hint.includes(base);
  });
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Resolve a campaign folder from an explicit --campaign-dir value.
 * Accepts a campaign folder, a child folder inside one, or an agency/person folder
 * holding exactly one campaign (or one named in `hintText`).
 * Returns `{ dir }` or `{ error, ... }` (campaign_dir_ambiguous / campaign_dir_not_found).
 */
export function resolveCampaignFolder(dir, hintText = "") {
  const root = campaignRoot(dir);
  if (!exists(root)) {
    return { error: "campaign_dir_not_found", campaign_dir: root };
  }
  if (hasMarker(root, "CAMPAIGN-CONTEXT.md")) return { dir: root };
  const direct = campaignChildren(root);
  const picked = pickCampaign(direct, hintText);
  if (picked) return { dir: picked };
  if (direct.length > 1) {
    return {
      error: "campaign_dir_ambiguous",
      base: root,
      candidates: direct.map((child) => path.basename(child)),
    };
  }
  const nested = [];
  for (const child of childDirs(root)) {
    if (hasMarker(child, "CAMPAIGN-CONTEXT.md")) nested.push(child);
    else if (hasMarker(child, "AGENCY-CONTEXT.md")) nested.push(...campaignChildren(child));
  }
  const nestedPick = pickCampaign(nested, hintText);
  if (nestedPick) return { dir: nestedPick };
  if (nested.length > 1) {
    return {
      error: "campaign_dir_ambiguous",
      base: root,
      candidates: nested.map((child) => path.basename(child)),
    };
  }
  return { dir: root };
}

function walk(d, acc = [], depth = 0) {
  if (!exists(d) || depth > 5) return acc;
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n);
    let st;
    try {
      st = fs.statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(p, acc, depth + 1);
    else acc.push(p);
  }
  return acc;
}

function clip(s, max = 220) {
  const t = String(s).replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

function splitCsv(line) {
  const out = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function decodeXml(s) {
  return String(s || "")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function zipRead(buf, innerPath) {
  const want = String(innerPath).replace(/\\/g, "/");
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 65557; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  let p = buf.readUInt32LE(eocd + 16);
  const cdEntries = buf.readUInt16LE(eocd + 10);
  for (let n = 0; n < cdEntries; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString("utf8").replace(/\\/g, "/");
    if (name === want) {
      const locNameLen = buf.readUInt16LE(localOff + 26);
      const locExtra = buf.readUInt16LE(localOff + 28);
      const data = buf.slice(localOff + 30 + locNameLen + locExtra, localOff + 30 + locNameLen + locExtra + compSize);
      if (method === 0) return data.toString("utf8");
      if (method === 8) return zlib.inflateRawSync(data).toString("utf8");
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function colNum(col) {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function xlsxSheetInner(filePath, nameRe) {
  const buf = fs.readFileSync(filePath);
  const wb = zipRead(buf, "xl/workbook.xml") || "";
  const rels = zipRead(buf, "xl/_rels/workbook.xml.rels") || "";
  let rid = "";
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const tag = m[0];
    const name = (tag.match(/name="([^"]+)"/) || [])[1] || "";
    const id = (tag.match(/r:id="([^"]+)"/) || [])[1] || "";
    if (nameRe.test(name) && id) {
      rid = id;
      break;
    }
  }
  if (!rid) return "xl/worksheets/sheet1.xml";
  const target =
    (rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`)) ||
      rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`)) ||
      [])[1];
  if (!target) return "xl/worksheets/sheet1.xml";
  return "xl/" + String(target).replace(/^\.\//, "");
}

function xlsxGrid(filePath, sheetInner) {
  const buf = fs.readFileSync(filePath);
  const sharedXml = zipRead(buf, "xl/sharedStrings.xml") || "";
  const strings = [];
  for (const m of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const texts = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => decodeXml(x[1]));
    strings.push(texts.join(""));
  }
  const sheet = zipRead(buf, sheetInner || "xl/worksheets/sheet1.xml");
  if (!sheet) return { grid: {}, maxR: 0, maxC: 0 };
  const grid = {};
  let maxR = 0;
  let maxC = 0;
  for (const cm of sheet.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*)>(?:<v>([\s\S]*?)<\/v>)?/g)) {
    const row = Number(cm[2]);
    const c = colNum(cm[1]);
    const t = /t="s"/.test(cm[3]);
    const v = cm[4];
    const val = v == null ? "" : t ? strings[Number(v)] : v;
    grid[row + ":" + c] = decodeXml(String(val || ""));
    if (row > maxR) maxR = row;
    if (c > maxC) maxC = c;
  }
  return { grid, maxR, maxC };
}

function headerRank(h) {
  const t = String(h || "").toLowerCase();
  if (/decision maker/.test(t)) return 1;
  if (/purchase influencer/.test(t)) return 2;
  if (/key influencer/.test(t)) return 3;
  if (/need-based/.test(t)) return 4;
  return 0;
}

export function extractCmPersonas(filePath) {
  const { grid, maxR, maxC } = xlsxGrid(filePath);
  const cols = [];
  for (let c = 1; c <= maxC; c++) {
    const h = String(grid["1:" + c] || "").trim();
    const rank = headerRank(h);
    if (!rank) continue;
    const names = [];
    for (let r = 2; r <= maxR; r++) {
      const n = String(grid[r + ":" + c] || "").replace(/\s+/g, " ").trim();
      if (n) names.push(n);
    }
    cols.push({ rank, h, names });
  }
  cols.sort((a, b) => a.rank - b.rank);
  const out = [];
  const seen = new Set();
  for (const col of cols) {
    for (const name of col.names) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ cat: col.h, name });
      if (out.length >= MAX_CM_P) return out;
    }
  }
  return out;
}

export function extractMatrixTriggers(filePath) {
  const inner = xlsxSheetInner(filePath, /trigger/i);
  const { grid, maxR, maxC } = xlsxGrid(filePath, inner);
  let termCol = 1;
  let countCol = 0;
  for (let c = 1; c <= maxC; c++) {
    const h = String(grid["1:" + c] || "").trim().toLowerCase();
    if (/^(term|keyword|trigger)/.test(h)) termCol = c;
    if (/^(count|freq)/.test(h)) countCol = c;
  }
  const rows = [];
  const seen = new Set();
  for (let r = 2; r <= maxR; r++) {
    const term = String(grid[r + ":" + termCol] || "").replace(/\s+/g, " ").trim();
    if (!term || term.length > 80) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const count = countCol ? Number(grid[r + ":" + countCol]) || 0 : 0;
    rows.push({ term, count });
  }
  rows.sort((a, b) => b.count - a.count);
  return rows.slice(0, MAX_TW).map((x) => x.term);
}

function pushUnique(out, value, max) {
  const s = String(value || "").replace(/\s+/g, " ").trim();
  if (!s || out.includes(s) || out.length >= max) return;
  out.push(s);
}

export function extractFanoutQueries(filePath, out) {
  const base = path.basename(filePath);
  if (/\.json$/i.test(base)) {
    let j = null;
    try {
      j = JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
      return;
    }
    const list = Array.isArray(j?.generated_queries) ? j.generated_queries : Array.isArray(j) ? j : [];
    for (const q of list) {
      pushUnique(out, typeof q === "string" ? q : q?.query || q?.text, MAX_QFO);
      if (out.length >= MAX_QFO) return;
    }
    return;
  }
  if (/\.csv$/i.test(base)) {
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter((l) => l.trim());
    for (const line of lines.slice(1)) {
      const cols = splitCsv(line);
      pushUnique(out, cols[1] || cols[0], MAX_QFO);
      if (out.length >= MAX_QFO) return;
    }
  }
}

export function extractPaaQuestions(paaFiles) {
  const qs = [];
  for (const paa of paaFiles) {
    let j = null;
    try {
      j = JSON.parse(fs.readFileSync(paa, "utf8"));
    } catch {
      continue;
    }
    if (!j) continue;
    (function walkJson(o) {
      if (qs.length >= 80) return;
      if (typeof o === "string" && o.includes("?")) {
        const s = o.trim();
        if (!qs.includes(s)) qs.push(s);
      } else if (Array.isArray(o)) o.forEach(walkJson);
      else if (o && typeof o === "object") Object.values(o).forEach(walkJson);
    })(j.paa_questions || j);
  }
  return qs;
}

export function extractSiblingTags(filePath) {
  if (!filePath || !exists(filePath)) return null;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  let mode = "";
  const tags = [];
  for (const l of lines) {
    if (/^## Allowlist/.test(l)) {
      mode = "allow";
      continue;
    }
    if (/^## /.test(l)) {
      mode = "";
      continue;
    }
    if (mode === "allow" && /^\|/.test(l) && !/^\|\s*Tag\s*\|/i.test(l) && !/^\|\s*-+/.test(l)) {
      const tag = l.split("|")[1] && l.split("|")[1].trim();
      if (tag) tags.push(tag);
    }
  }
  return tags;
}

/**
 * Collect the gather facts without printing.
 * `state` is the roadmapHeadsState object from roadmap.mjs.
 */
export function gatherRoadmap({
  campaignDir,
  horizon,
  scratchDir,
  sibling = null,
  state = null,
  roadmapPath = null,
  taxonomyPath = null,
} = {}) {
  const given = winPath(campaignDir);
  const PROJECT = campaignRoot(given);
  if (!exists(PROJECT) || !fs.statSync(PROJECT).isDirectory()) {
    return { error: "campaign_dir_not_found", campaign_dir: PROJECT };
  }
  const pipeline = path.join(PROJECT, "06-content-pipeline");
  const RES = path.join(pipeline, "01-resources");
  const plan = path.join(pipeline, "02-plan");
  const roadmap = roadmapPath || path.join(plan, "editorial-roadmap.md");
  const taxonomy = taxonomyPath || path.join(plan, "siteswarm-tag-taxonomy.md");

  const files = walk(RES, []);
  const names = files.map((f) => path.basename(f).toLowerCase());
  const classes = {
    dossier: names.some((n) => n.includes("dossier") && n.endsWith(".md")),
    onpage: names.some((n) => n.includes("onpage") && (n.endsWith(".csv") || n.endsWith(".xlsx"))),
    matrix: names.some((n) => n.includes("matrix") && n.endsWith(".xlsx")),
    personas: names.some((n) => n.includes("persona") && n.endsWith(".xlsx")),
    paa: names.some((n) => n.startsWith("paa-") && n.endsWith(".json")),
    fanout: names.some((n) => n.includes("fanout") && (n.endsWith(".json") || n.endsWith(".csv"))),
    product_doc: names.includes("product-documentation.md"),
    icp: names.some((n) => n.includes("icp") && n.endsWith(".md")),
  };
  const missing = Object.entries(classes)
    .filter(([, v]) => !v)
    .map(([k]) => k);

  const personaFiles = files.filter(
    (f) => /persona.*\.xlsx$/i.test(path.basename(f)) && !path.basename(f).startsWith("~$"),
  );
  const personasXlsx = personaFiles.find((f) => /contentmaxima/i.test(f)) || personaFiles[0];
  let cm = [];
  if (personasXlsx) {
    try {
      cm = extractCmPersonas(personasXlsx);
    } catch {
      cm = [];
    }
  }
  const personas = [];
  if (cm.length) {
    for (const p of cm) personas.push(p.name);
  } else {
    const icpRes = files.find((f) => /icp/i.test(path.basename(f)) && f.endsWith(".md"));
    if (icpRes) {
      fs.readFileSync(icpRes, "utf8")
        .split(/\r?\n/)
        .filter((l) => /^### /.test(l) && !/^### Theme/i.test(l))
        .forEach((h) => personas.push(h.replace(/^###\s*/, "").replace(/^Persona:?\s*/i, "")));
    }
  }

  const matrixXlsx = files.find(
    (f) => /matrix/i.test(path.basename(f)) && /\.xlsx$/i.test(f) && !path.basename(f).startsWith("~$"),
  );
  let tw = [];
  if (matrixXlsx) {
    try {
      tw = extractMatrixTriggers(matrixXlsx);
    } catch {
      tw = [];
    }
  }

  const paaFiles = files.filter((f) => /^paa-.*\.json$/i.test(path.basename(f)));
  const qs = extractPaaQuestions(paaFiles);

  const qfo = [];
  const fanoutJson = files.filter((f) => /fanout/i.test(path.basename(f)) && /\.json$/i.test(f));
  const fanoutCsv = files.filter((f) => /fanout/i.test(path.basename(f)) && /\.csv$/i.test(f));
  for (const f of fanoutJson.length ? fanoutJson : fanoutCsv) {
    extractFanoutQueries(f, qfo);
    if (qfo.length >= MAX_QFO) break;
  }

  const SIB = sibling ? winPath(sibling) : null;
  const siblingTags = SIB && exists(SIB) ? extractSiblingTags(SIB) : null;

  let tax = null;
  if (exists(taxonomy)) {
    let taxText = "";
    try {
      taxText = fs.readFileSync(taxonomy, "utf8");
    } catch {
      taxText = "";
    }
    tax = readTaxonomy(taxText);
  }

  const h = Number(horizon);
  return {
    PROJECT,
    CAMPAIGN: path.basename(PROJECT),
    pipeline,
    RESOURCES: RES,
    ROADMAP: roadmap,
    TAXONOMY: taxonomy,
    resources_present: exists(RES),
    roadmap_present: exists(roadmap),
    taxonomy_present: exists(taxonomy),
    taxonomy_format: tax ? tax.format : "missing",
    taxonomy_needs_rewrite: tax ? tax.needs_rewrite : false,
    taxonomy_tags: tax ? tax.tag_count : 0,
    taxonomy_over_cap: tax ? tax.tag_count > TAXONOMY_MAX_TAGS : false,
    classes,
    missing,
    personas: cm,
    persona_names: personas,
    triggers: tw,
    paa_files: paaFiles.length,
    questions: qs,
    fanout: qfo,
    sibling: SIB,
    sibling_tags: siblingTags,
    scratch_dir: scratchDir,
    horizon: Number.isInteger(h) ? h : null,
    state,
  };
}

/** Print the labeled gather output and return the exit code (0 ready, 3 missing). */
export function printGather(facts, write = (line) => console.log(line)) {
  const state = facts.state || {};
  write(`HORIZON ${state.horizon || "missing"}`);
  write(`CADENCE ${POSTS_PER_WEEK} posts per week (both horizons); ${POSTS_PER_WEEK}-${CHUNK_ROWS_MAX} rows per chunk`);
  write(`NEXT ${state.next || "horizon? 13 or 26"}`);
  write(`ROWS_NEEDED ${state.rows_needed || 0}`);
  write(
    `ROADMAP_STATE exists=${Boolean(state.exists)} rows=${state.row_count || 0} max_week=${state.max_week || 0} clusters=${state.cluster_count || 0}`,
  );
  write(`PROJECT ${facts.PROJECT}`);
  write(`CAMPAIGN ${facts.CAMPAIGN}`);
  write("MODE roadmap");
  write(`RESOURCES ${facts.resources_present ? `present ${facts.RESOURCES}` : "missing"}`);
  write(`ROADMAP ${facts.roadmap_present ? `present ${facts.ROADMAP}` : "missing"}`);
  write(`TAXONOMY ${facts.taxonomy_present ? `present ${facts.TAXONOMY}` : "missing"}`);
  write(`TAXONOMY_FORMAT ${facts.taxonomy_format}`);
  write(
    `TAXONOMY_TAGS ${facts.taxonomy_tags}${
      facts.taxonomy_over_cap ? ` (${facts.taxonomy_tags} > ${TAXONOMY_MAX_TAGS}; offer --replace rewrite)` : ""
    }`,
  );
  write(`CLASSES ${JSON.stringify(facts.classes)}`);
  write(`MISSING ${facts.missing.join(",") || "none"}`);
  facts.personas.forEach((p, i) => {
    write(`CM_P ${i + 1} | ${clip(p.cat)} | ${clip(p.name)}`);
  });
  facts.persona_names.forEach((name) => write(`PERSONA ${clip(name)}`));
  if (facts.personas.length) write(`CM_P_COUNT ${facts.personas.length}`);
  facts.triggers.forEach((t) => write(`TW ${clip(t)}`));
  write(`TW_COUNT ${facts.triggers.length}`);
  write(`CLUSTER_MAX ${CLUSTER_MAX}`);
  if (facts.paa_files) write(`PAA_UNIQUE ${facts.questions.length}`);
  facts.questions.slice(0, MAX_PAA).forEach((q) => write(`Q ${clip(q)}`));
  facts.fanout.forEach((q) => write(`QFO ${clip(q)}`));
  write(`QFO_COUNT ${facts.fanout.length}`);
  if (facts.sibling_tags) {
    write(`SIBLING_TAGS ${facts.sibling_tags.length}`);
    facts.sibling_tags.forEach((t) => write(`TAG ${t}`));
  } else {
    write(`SIBLING_TAGS 0${facts.sibling ? ` (not found: ${facts.sibling})` : ""}`);
  }
  write(`SCRATCH_DIR ${facts.scratch_dir}`);
  write(`WRITE_ONLY_ROADMAP ${facts.ROADMAP}`);
  write(`WRITE_ONLY_TAXONOMY ${facts.TAXONOMY}`);
  if (facts.taxonomy_needs_rewrite) {
    write("TAXONOMY_REWRITE yes legacy format; write-taxonomy --replace converts it to suite format");
  }
  if (facts.missing.length) {
    write(`READY no ${facts.missing.join(",")}`);
    return 3;
  }
  write("READY yes");
  return 0;
}
