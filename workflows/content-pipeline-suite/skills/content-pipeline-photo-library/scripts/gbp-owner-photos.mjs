#!/usr/bin/env node
/**
 * Fetch GBP Photos -> By owner via Monid Litescrape (/google/maps-photo-list).
 *
 * Usage:
 *   node gbp-owner-photos.mjs --campaign-dir "C:\\...\\Campaign" --place-id "ChIJ..."
 *   node gbp-owner-photos.mjs --campaign-dir "..." --data-id "0x...:0x..."
 *   node gbp-owner-photos.mjs --campaign-dir "..." --cid "8929531730011122168"
 *   node gbp-owner-photos.mjs --campaign-dir "..." --q "Brand Name" --ll "@36.73,-76.10,12z"
 *
 * Requires Windows User env MONID_API_KEY. Writes payload under
 * {pipeline}/01-resources/image-library/_ingest-payloads/
 * then prints JSON. Agent runs ingest.mjs --payloads on that file.
 */
import fs from "node:fs";
import path from "node:path";
import { parseCampaignArgs, requireCampaignDir } from "./lib/campaign.mjs";
import { libraryDir } from "./lib/library.mjs";
import { getMonidApiKey, runMonidEndpoint } from "./lib/monid-client.mjs";
import {
  OWNER_CATEGORY,
  gbpUrlFromSourcesMarkdown,
  parseCidFromUrl,
  parseDataIdLike,
  parsePlaceIdLike,
  recordFromPhoto,
} from "./lib/gbp-photos.mjs";

const MAX_PAGES_DEFAULT = 12;

function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}

async function litescrape(apiKey, endpoint, query) {
  const { output, costUsd } = await runMonidEndpoint({
    provider: "litescrape",
    endpoint,
    query: { hl: "en", gl: "us", ...query },
    apiKey,
  });
  return { output, costUsd: costUsd || 0 };
}

function photosFrom(page) {
  return Array.isArray(page?.photos) ? page.photos : [];
}

function placeResults(page) {
  if (page?.place_results) return [page.place_results];
  return Array.isArray(page?.local_results) ? page.local_results : [];
}

async function resolveListingTarget(apiKey, { placeId, dataId, q, ll, cid }) {
  if (placeId) {
    return {
      placeId,
      dataId: dataId || null,
      calls: 0,
      costUsd: 0,
      probe: [{ given_place_id: placeId }],
    };
  }
  if (dataId) {
    return {
      placeId: null,
      dataId,
      calls: 0,
      costUsd: 0,
      probe: [{ given_data_id: dataId }],
    };
  }

  const probe = [];
  let calls = 0;
  let costUsd = 0;

  if (cid) {
    calls += 1;
    try {
      const res = await litescrape(apiKey, "/google/maps", { data_cid: String(cid) });
      costUsd += res.costUsd;
      const p = res.output?.place_results || null;
      probe.push({
        maps_cid_lookup: cid,
        title: p?.title || null,
        place_id: p?.place_id || null,
        data_id: p?.data_id || null,
      });
      if (p?.place_id || p?.data_id) {
        return {
          placeId: p.place_id || null,
          dataId: p.data_id || null,
          calls,
          costUsd,
          probe,
        };
      }
    } catch (err) {
      probe.push({ maps_cid_lookup: cid, error: err.message });
    }
  }

  if (!q) {
    return {
      placeId: null,
      dataId: null,
      calls,
      costUsd,
      probe,
      error: "need --place-id, --data-id, --cid, or --q to resolve listing",
    };
  }

  const query = { q };
  if (ll) query.ll = ll;
  calls += 1;
  try {
    const res = await litescrape(apiKey, "/google/maps", query);
    costUsd += res.costUsd;
    const places = placeResults(res.output);
    const byCid = cid
      ? places.find(
          (p) =>
            String(p.cid || "") === String(cid) ||
            String(p.data_cid || "") === String(cid),
        )
      : null;
    const byName = places.find((p) =>
      new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(
        p.title || p.name || "",
      ),
    );
    const hit = byCid || byName || places.find((p) => p.place_id || p.data_id) || null;
    probe.push({
      maps_search: q,
      place_titles: places.slice(0, 8).map((p) => p.title || p.name || null),
      hit_place_id: hit?.place_id || null,
      hit_data_id: hit?.data_id || null,
    });
    return {
      placeId: hit?.place_id || null,
      dataId: hit?.data_id || null,
      calls,
      costUsd,
      probe,
      error: hit ? null : "no matching place found",
    };
  } catch (err) {
    probe.push({ maps_search: q, error: err.message });
    return { placeId: null, dataId: null, calls, costUsd, probe, error: err.message };
  }
}

async function main() {
  const args = parseCampaignArgs(process.argv);
  if (args.help) {
    console.log(
      "node gbp-owner-photos.mjs --campaign-dir <abs> [--place-id ChIJ...] [--data-id 0x..:0x..] [--cid 123] [--q brand] [--ll @lat,lng,12z] [--source-url url] [--caption text] [--max-pages 12] [--dry-run]",
    );
    process.exit(0);
  }
  const { campaignDir, pipelineDir } = requireCampaignDir(args);

  const libDir = libraryDir(pipelineDir);
  const sourcesPath = path.join(libDir, "sources.md");
  const sourcesMd = fs.existsSync(sourcesPath) ? fs.readFileSync(sourcesPath, "utf8") : "";
  const sourceUrl = args.extra["source-url"] || gbpUrlFromSourcesMarkdown(sourcesMd);
  if (!sourceUrl) {
    console.error(
      JSON.stringify({
        ok: false,
        error: "no GBP url — add sources.md gbp row or --source-url",
      }),
    );
    process.exit(1);
  }

  const placeIdArg = parsePlaceIdLike(args.extra["place-id"]);
  const dataIdArg = parseDataIdLike(args.extra["data-id"] || args.extra.fid);
  const q = args.extra.q || null;
  const ll = args.extra.ll || null;
  const cid = args.extra.cid || parseCidFromUrl(sourceUrl);
  const caption = args.extra.caption || "";
  const maxPages = Number(args.extra["max-pages"] || MAX_PAGES_DEFAULT);
  const dryRun = Boolean(args.extra["dry-run"]);

  if (dryRun) {
    console.log(
      JSON.stringify({
        ok: true,
        dry_run: true,
        campaign_dir: campaignDir,
        source_url: sourceUrl,
        place_id: placeIdArg,
        data_id: dataIdArg,
        cid,
        q,
        ll,
        category: OWNER_CATEGORY,
        max_pages: maxPages,
      }),
    );
    return;
  }

  const apiKey = getMonidApiKey();
  if (!apiKey) {
    console.error(JSON.stringify({ ok: false, error: "missing MONID_API_KEY" }));
    process.exit(1);
  }

  const resolved = await resolveListingTarget(apiKey, {
    placeId: placeIdArg,
    dataId: dataIdArg,
    q,
    ll,
    cid,
  });
  let calls = resolved.calls;
  let costUsd = resolved.costUsd;
  const probe = resolved.probe || [];
  if (!resolved.placeId && !resolved.dataId) {
    console.error(
      JSON.stringify({
        ok: false,
        error:
          resolved.error ||
          "could not resolve place_id or data_id — pass --place-id, --data-id, --cid, or --q",
        probe,
      }),
    );
    process.exit(1);
  }

  // Litescrape /google/maps-photo-list requires exactly one of place_id or data_id
  const baseQuery = resolved.placeId
    ? { place_id: resolved.placeId, category: OWNER_CATEGORY }
    : { data_id: resolved.dataId, category: OWNER_CATEGORY };

  calls += 1;
  const firstRes = await litescrape(apiKey, "/google/maps-photo-list", baseQuery);
  costUsd += firstRes.costUsd;
  const first = firstRes.output || {};

  const pages = [first];
  let token = first?.pagination?.next_page_token || null;
  while (token && pages.length < maxPages) {
    calls += 1;
    const nextRes = await litescrape(apiKey, "/google/maps-photo-list", {
      ...baseQuery,
      next_page_token: token,
    });
    costUsd += nextRes.costUsd;
    const page = nextRes.output || {};
    pages.push(page);
    token = page?.pagination?.next_page_token || null;
    await new Promise((r) => setTimeout(r, 250));
  }

  const seen = new Set();
  const records = [];
  let skippedGeougc = 0;
  let skippedVideo = 0;
  let skippedOther = 0;
  for (const page of pages) {
    for (const ph of photosFrom(page)) {
      if (String(ph?.type || "").toLowerCase() === "video") {
        skippedVideo += 1;
        continue;
      }
      const rec = recordFromPhoto(ph, { sourceUrl, caption });
      if (!rec) {
        const u = ph?.image || ph?.thumbnail || "";
        if (/geougc/i.test(u)) skippedGeougc += 1;
        else skippedOther += 1;
        continue;
      }
      if (seen.has(rec.source_media_id)) continue;
      seen.add(rec.source_media_id);
      records.push(rec);
    }
  }

  const destDir = path.join(libDir, "_ingest-payloads");
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, `gbp-owner-photos-${todayStamp()}.json`);
  fs.writeFileSync(dest, `${JSON.stringify({ records }, null, 2)}\n`);

  console.log(
    JSON.stringify({
      ok: true,
      campaign_dir: campaignDir,
      place_id: resolved.placeId,
      data_id: resolved.dataId,
      category: OWNER_CATEGORY,
      monid_calls: calls,
      cost_usd: Number(costUsd.toFixed(6)),
      pages: pages.length,
      more: Boolean(token),
      records: records.length,
      skippedGeougc,
      skippedVideo,
      skippedOther,
      payload: dest,
      probe,
    }),
  );
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exit(1);
});
