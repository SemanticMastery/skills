/**
 * Editorial roadmap parsing, validation, and rendering (R13-R18, KTD5).
 *
 * The roadmap is one markdown table with exactly these columns in order:
 *   Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent
 * The writer emits only the table. No prose, no extra sections.
 */
import fs from "node:fs";

export const ROADMAP_COLS = [
  "Week",
  "Post",
  "Cluster",
  "Working Title",
  "Trigger Word",
  "PAA/QFO Linkage",
  "Target Persona",
  "User Intent",
];

export const POSTS_PER_WEEK = 3;
export const WEEKS_PER_CHUNK = 4;
export const CHUNK_ROWS_MAX = POSTS_PER_WEEK * WEEKS_PER_CHUNK;
export const CLUSTER_MAX = 12;
export const HORIZONS = new Set([13, 26]);
export const STEM_WORDS = 3;

export function isHorizon(value) {
  return HORIZONS.has(Number(value));
}

export function tableDataRows(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^\|/.test(l) && !/^\|\s*-+/.test(l) && !/^\|\s*Week\s*\|/i.test(l));
}

export function extractRoadmapDataRows(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l, i) => ({ line: i + 1, t: l.trim() }))
    .filter(({ t }) => {
      if (!t) return false;
      if (/^\|?\s*Week\s*\|/i.test(t)) return false;
      if (/^\|?\s*-{2,}/.test(t) || /^[-|:\s]+$/.test(t)) return false;
      return (t.match(/\|/g) || []).length >= 5;
    });
}

export function parseRoadmapCells(t) {
  let s = String(t || "").trim();
  if (!s.startsWith("|")) s = `| ${s}`;
  if (!s.endsWith("|")) s = `${s} |`;
  let parts = s.split("|").slice(1, -1).map((c) => c.trim());
  if (parts.length > 8) {
    parts = [...parts.slice(0, 3), parts.slice(3, parts.length - 4).join(" / "), ...parts.slice(-4)];
  }
  return parts;
}

export function blankCell(c) {
  return !String(c || "").trim() || /^[—–\-]+$/.test(String(c).trim());
}

/** All data rows of a roadmap as 8-cell arrays. */
export function parseRoadmapRows(text) {
  return extractRoadmapDataRows(text).map((r) => parseRoadmapCells(r.t));
}

export function destClusters(text) {
  const set = new Set();
  for (const row of tableDataRows(text)) {
    const parts = row.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    if (parts[2]) set.add(parts[2]);
  }
  return set;
}

export function destMaxWeek(text) {
  let max = 0;
  for (const row of tableDataRows(text)) {
    const w = Number(String(row.split("|")[1] || "").trim());
    if (Number.isFinite(w) && w > 0) max = Math.max(max, w);
  }
  return max;
}

/** Opening title stem: lowercase, non-alphanumeric runs to one space, first three words (KTD5). */
export function titleStem(title) {
  const words = String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.slice(0, STEM_WORDS).join(" ");
}

/** Count title stems across rows (array of 8-cell arrays). */
export function stemCounts(rows) {
  const counts = new Map();
  for (const row of rows) {
    const stem = titleStem(row[3]);
    if (!stem) continue;
    counts.set(stem, (counts.get(stem) || 0) + 1);
  }
  return counts;
}

export function roadmapNext(maxWeek, horizon) {
  const h = Number(horizon);
  if (!HORIZONS.has(h)) return { next: "horizon? 13 or 26", rows_needed: 0 };
  if (maxWeek >= h) return { next: "cluster", rows_needed: 0 };
  const start = maxWeek + 1;
  const end = Math.min(maxWeek + WEEKS_PER_CHUNK, h);
  return {
    next: start === end ? `week ${start}` : `weeks ${start}-${end}`,
    rows_needed: (end - start + 1) * POSTS_PER_WEEK,
  };
}

/**
 * Validate one roadmap chunk against an existing roadmap (destText) and horizon.
 * Returns `{ error, ... }` on rejection or `{ rows, cluster_count, next, rows_needed,
 * existing_stem_warnings }` on success.
 */
export function validateRoadmapChunk(body, { destText = "", replace = false, horizon } = {}) {
  const h = Number(horizon);
  if (!HORIZONS.has(h)) return { error: "horizon_missing", fix: "horizon? 13 or 26" };
  const text = String(body || "").trim();
  if (!text) return { error: "empty_chunk" };
  const extracted = extractRoadmapDataRows(text);
  if (!extracted.length) return { error: "no_data_rows" };
  if (extracted.length < POSTS_PER_WEEK || extracted.length > CHUNK_ROWS_MAX) {
    return { error: "need_3_to_12_rows", rows: extracted.length };
  }
  if (extracted.length % POSTS_PER_WEEK !== 0) {
    // A single week with a wrong count is a per-week error (AE2); a multi-week
    // chunk whose total is not divisible by 3 is a chunk-size error (R14).
    const weekSet = new Set(extracted.map((r) => parseRoadmapCells(r.t)[0]));
    if (weekSet.size === 1) {
      return { error: "need_3_posts_per_week", weeks: { [parseRoadmapCells(extracted[0].t)[0]]: extracted.length } };
    }
    return { error: "need_3_to_12_rows", rows: extracted.length };
  }
  const rows = [];
  for (const r of extracted) {
    const parts = parseRoadmapCells(r.t);
    if (parts.length !== 8) return { error: "need_8_cols", cols: parts.length, line: r.line };
    if (blankCell(parts[4])) return { error: "empty_trigger", line: r.line };
    if (blankCell(parts[5])) return { error: "empty_paa", line: r.line };
    if (parts.some((c) => blankCell(c))) return { error: "empty_cell", line: r.line };
    const cluster = parts[2];
    const words = cluster.split(/\s+/).filter(Boolean);
    if (words.length > 4 || cluster.length > 40) {
      return { error: "cluster_too_long", line: r.line, cluster };
    }
    if (cluster.toLowerCase() === parts[3].toLowerCase()) {
      return { error: "cluster_is_title", line: r.line };
    }
    rows.push(parts);
  }
  const byWeek = {};
  for (const p of rows) byWeek[p[0]] = (byWeek[p[0]] || 0) + 1;
  const bad = Object.entries(byWeek).filter(([, n]) => n !== POSTS_PER_WEEK);
  if (bad.length) return { error: "need_3_posts_per_week", weeks: Object.fromEntries(bad) };
  const start = replace ? 1 : destMaxWeek(destText) + 1;
  const weeks = Object.keys(byWeek).map(Number).sort((a, b) => a - b);
  const contiguous = weeks.every((w, i) => Number.isInteger(w) && w === start + i);
  if (!contiguous) {
    return { error: "wrong_weeks", weeks, expected: roadmapNext(start - 1, h).next };
  }
  if (weeks[weeks.length - 1] > h) {
    return { error: "week_past_horizon", horizon: h, weeks, expected: roadmapNext(start - 1, h).next };
  }
  const clusters = new Set(rows.map((p) => p[2]));
  const destRows = replace ? [] : parseRoadmapRows(destText);
  for (const r of destRows) {
    if (r[2]) clusters.add(r[2]);
  }
  if (clusters.size > CLUSTER_MAX) {
    return { error: "too_many_clusters", cluster_count: clusters.size, clusters: [...clusters] };
  }

  // KTD5: opening-stem template check across existing rows plus the new rows.
  // With --replace only the chunk is counted; pre-existing stems over two never
  // block the write and are reported under existing_stem_warnings.
  const destStemCounts = stemCounts(destRows);
  const combined = replace ? new Map() : new Map(destStemCounts);
  for (const row of rows) {
    const stem = titleStem(row[3]);
    if (!stem) continue;
    combined.set(stem, (combined.get(stem) || 0) + 1);
  }
  const chunkStems = new Set(rows.map((r) => titleStem(r[3])).filter(Boolean));
  for (const stem of chunkStems) {
    const count = combined.get(stem) || 0;
    if (count > 2) {
      return { error: "title_stem_repeated", stem, count, max: 2 };
    }
  }
  const existingStemWarnings = {};
  for (const [stem, count] of destStemCounts) {
    if (count > 2) existingStemWarnings[stem] = count;
  }

  const maxWeek = Math.max(0, ...rows.map((r) => Number(r[0]) || 0));
  const nextState = roadmapNext(replace ? maxWeek : Math.max(destMaxWeek(destText), maxWeek), h);
  return {
    rows,
    cluster_count: clusters.size,
    existing_stem_warnings: existingStemWarnings,
    ...nextState,
  };
}

export function renderRoadmapTable(rows, withHeader) {
  const body = rows.map((p) => `| ${p.join(" | ")} |`).join("\n");
  if (!withHeader) return body;
  const header = `| ${ROADMAP_COLS.join(" | ")} |\n| ${ROADMAP_COLS.map(() => "---").join(" | ")} |`;
  return `${header}\n${body}`;
}

export function roadmapHeadsState(dest, horizon) {
  const h = Number(horizon);
  const exists = Boolean(dest) && fs.existsSync(dest);
  const text = exists ? fs.readFileSync(dest, "utf8") : "";
  const rows = tableDataRows(text);
  const maxWeek = rows.length ? destMaxWeek(text) : 0;
  return {
    exists,
    horizon: HORIZONS.has(h) ? h : null,
    ...roadmapNext(maxWeek, h),
    row_count: maxWeek ? rows.length : 0,
    week_count: maxWeek,
    max_week: maxWeek,
    cluster_count: destClusters(text).size,
    bytes: exists ? fs.statSync(dest).size : 0,
  };
}
