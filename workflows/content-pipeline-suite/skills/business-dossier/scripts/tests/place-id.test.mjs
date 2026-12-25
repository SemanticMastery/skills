import assert from "node:assert/strict";
import test from "node:test";
import { ensurePlaceIdInDossier } from "../lib/dossier-firmographics.mjs";
import { isGooglePlaceId } from "../lib/place-id.mjs";
import { resolvePlaceIdFromCid } from "../lib/resolve-place-id.mjs";

const PLACE = "ChIJtestPlaceId0000000001";
const CID = "1234567890123456789";

const DOSSIER = `[II] FIRMOGRAPHICS

- **Name:** Example Clinic
- **Address:** 1 Main St, Springfield, IL 62701
- **GBP URL:** https://www.google.com/maps?cid=${CID}
- **GBP CID:** ${CID}

[III] SCOPE OF OPERATIONS
`;

test("isGooglePlaceId accepts ChIJ ids only", () => {
  assert.equal(isGooglePlaceId(PLACE), true);
  assert.equal(isGooglePlaceId(CID), false);
  assert.equal(isGooglePlaceId("EhIJnot-a-gbp-id"), false);
  assert.equal(isGooglePlaceId(""), false);
});

test("ensurePlaceIdInDossier inserts after GBP CID", () => {
  const stamped = ensurePlaceIdInDossier(DOSSIER, PLACE);
  assert.equal(stamped.changed, true);
  assert.equal(stamped.gbp_place_id, PLACE);
  const cidAt = stamped.markdown.indexOf("**GBP CID:**");
  const placeAt = stamped.markdown.indexOf(`**Place ID:** ${PLACE}`);
  assert.ok(cidAt >= 0 && placeAt > cidAt);
  const again = ensurePlaceIdInDossier(stamped.markdown, PLACE);
  assert.equal(again.changed, false);
});

test("ensurePlaceIdInDossier refuses a CID", () => {
  const stamped = ensurePlaceIdInDossier(DOSSIER, CID);
  assert.equal(stamped.changed, false);
  assert.equal(stamped.gbp_place_id, "");
  assert.equal(stamped.markdown.includes("**Place ID:**"), false);
});

test("resolvePlaceIdFromCid calls Monid Litescrape /google/maps and hides the key", async () => {
  let seenUrl = "";
  let seenBody = null;
  let seenAuth = "";
  const fetchImpl = async (url, init) => {
    seenUrl = String(url);
    seenAuth = init?.headers?.Authorization || "";
    seenBody = init?.body ? JSON.parse(init.body) : null;
    const payload = {
      runId: "01TESTRUN",
      status: "COMPLETED",
      output: {
        place_results: { title: "Example Clinic", place_id: PLACE, data_cid: CID },
      },
    };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(payload),
    };
  };
  const resolved = await resolvePlaceIdFromCid(CID, { fetchImpl, apiKey: "monid_test_secret" });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.place_id, PLACE);
  assert.equal(resolved.title, "Example Clinic");
  assert.ok(seenUrl.endsWith("/v1/run"));
  assert.equal(seenBody.provider, "litescrape");
  assert.equal(seenBody.endpoint, "/google/maps");
  assert.equal(seenBody.input.queryParams.data_cid, CID);
  assert.equal(seenAuth, "Bearer monid_test_secret");
  assert.equal(JSON.stringify(resolved).includes("monid_test_secret"), false);
});

test("resolvePlaceIdFromCid rejects a missing key and a bad id", async () => {
  const missing = await resolvePlaceIdFromCid(CID, { apiKey: "" });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, "missing_monid_key");
  const bad = await resolvePlaceIdFromCid("12", { apiKey: "monid_test_secret" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "invalid_cid");
});
