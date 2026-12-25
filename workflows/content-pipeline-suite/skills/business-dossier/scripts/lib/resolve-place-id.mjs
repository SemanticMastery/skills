/**
 * Resolve a Google Maps Company ID to a Place ID.
 *
 * `https://www.google.com/maps?cid={CID}` does not contain the Place ID.
 * Monid Litescrape `/google/maps` with `data_cid` returns `place_results.place_id`.
 */

import { isGooglePlaceId } from "./place-id.mjs";
import { monidRun } from "./monid-client.mjs";

const CID_RE = /^\d{6,}$/;

export async function resolvePlaceIdFromCid(
  cid,
  { fetchImpl = globalThis.fetch, apiKey = process.env.MONID_API_KEY } = {}
) {
  const n = String(cid || "").trim();
  if (!CID_RE.test(n)) {
    return { ok: false, place_id: null, error: "invalid_cid" };
  }
  if (!apiKey) {
    return { ok: false, place_id: null, error: "missing_monid_key" };
  }

  let run;
  try {
    run = await monidRun({
      provider: "litescrape",
      endpoint: "/google/maps",
      queryParams: { data_cid: n, hl: "en", gl: "us" },
      maxCost: 0.01,
      tag: "resolve-place-id",
      fetchImpl,
      apiKey,
    });
  } catch (err) {
    return { ok: false, place_id: null, error: err.message || "monid_fetch_failed" };
  }

  const json = run.output;
  if (json?.error) {
    return { ok: false, place_id: null, error: `litescrape_${json.error}` };
  }

  const placeId = json?.place_results?.place_id || null;
  if (!isGooglePlaceId(placeId)) {
    return { ok: false, place_id: null, error: "place_id_missing" };
  }

  return {
    ok: true,
    place_id: placeId,
    title: json.place_results.title || null,
    data_cid: String(json.place_results.data_cid || n),
    monid_run_id: run.runId || null,
  };
}
