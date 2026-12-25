import assert from "node:assert/strict";
import { test } from "node:test";
import {
  gbpUrlFromSourcesMarkdown,
  keepOwnerPhotoUrl,
  mediaTok,
  parseCidFromUrl,
  parseDataIdLike,
  parsePlaceIdLike,
  recordFromPhoto,
  hiResUrl,
} from "../lib/gbp-photos.mjs";

await test("keepOwnerPhotoUrl drops Maps chrome, Street View, and geougc posts", () => {
  assert.equal(
    keepOwnerPhotoUrl("https://lh3.googleusercontent.com/gps-cs-s/AHRPTWabc12345678=s1600"),
    true,
  );
  assert.equal(
    keepOwnerPhotoUrl("https://lh3.googleusercontent.com/gps-cs-s/ANWiy9W7zX_abc123456=s0"),
    true,
  );
  assert.equal(
    keepOwnerPhotoUrl("https://lh3.googleusercontent.com/geougc/AF1QipM38iHGaReX=h400"),
    false,
  );
  assert.equal(
    keepOwnerPhotoUrl("https://streetviewpixels-pa.googleapis.com/v1/thumbnail?panoid=x"),
    false,
  );
  assert.equal(keepOwnerPhotoUrl("https://www.google.com/images/branding/mapslogo.png"), false);
});

await test("mediaTok and hiResUrl normalize legacy and newer lh3 owner stills", () => {
  const legacy = "https://lh3.googleusercontent.com/gps-cs-s/AHRPTWabc123456789xyz=w456-h240";
  assert.equal(mediaTok(legacy), "AHRPTWabc123456789xyz");
  assert.equal(hiResUrl(legacy), "https://lh3.googleusercontent.com/gps-cs-s/AHRPTWabc123456789xyz=s1600");

  const newer = "https://lh3.googleusercontent.com/gps-cs-s/ANWiy9W7zX_abc1234567890=s0";
  assert.equal(mediaTok(newer), "ANWiy9W7zX_abc1234567890");
  assert.equal(hiResUrl(newer), "https://lh3.googleusercontent.com/gps-cs-s/ANWiy9W7zX_abc1234567890=s1600");
});

await test("parse cid / data_id / place_id / sources.md gbp row", () => {
  assert.equal(parseCidFromUrl("https://www.google.com/maps?cid=8929531730011122168"), "8929531730011122168");
  assert.equal(parseDataIdLike("0x89bac19da78e402b:0x7bec11cc39e469f8"), "0x89bac19da78e402b:0x7bec11cc39e469f8");
  assert.equal(parseDataIdLike("not-an-id"), null);
  assert.equal(parsePlaceIdLike("ChIJQ4TYGxSkD4gRQeEaiGIiJX0"), "ChIJQ4TYGxSkD4gRQeEaiGIiJX0");
  assert.equal(parsePlaceIdLike("9017651635464888641"), null);
  const md = `| platform | url | notes |\n|----------|-----|-------|\n| gbp | https://maps.app.goo.gl/abc | Photos -> By owner |`;
  assert.equal(gbpUrlFromSourcesMarkdown(md), "https://maps.app.goo.gl/abc");
});

await test("recordFromPhoto sets by_owner, supports ANWiy9 & photo_id fallback, skips geougc and videos", () => {
  const rec = recordFromPhoto(
    {
      type: "photo",
      photo_id: "CIABIhCabc123",
      image: "https://lh3.googleusercontent.com/gps-cs-s/ANWiy9W7zX_abc123456=s0",
    },
    { sourceUrl: "https://maps.google.com/?cid=1", caption: "Job still" },
  );
  assert.equal(rec.photo_category, "by_owner");
  assert.equal(rec.scraper, "monid-litescrape-google-maps-photos");
  assert.equal(rec.is_gbp_post, false);
  assert.equal(rec.source_media_id, "gbp_owner_ANWiy9W7zX_abc123456");

  const fallbackRec = recordFromPhoto(
    {
      type: "photo",
      photo_id: "CIABIhCfallbackId99",
      image: "https://lh3.googleusercontent.com/other/short=s0",
    },
    { sourceUrl: "https://maps.google.com/?cid=1", caption: "" },
  );
  assert.equal(fallbackRec.source_media_id, "gbp_owner_CIABIhCfallbackId99");

  assert.equal(
    recordFromPhoto(
      { type: "video", image: "https://lh3.googleusercontent.com/gps-cs-s/ANWiy9W7zX_abc123456=s0" },
      { sourceUrl: "x" },
    ),
    null,
  );
  assert.equal(
    recordFromPhoto({ image: "https://lh3.googleusercontent.com/geougc/AF1QipX" }, { sourceUrl: "x" }),
    null,
  );
});
