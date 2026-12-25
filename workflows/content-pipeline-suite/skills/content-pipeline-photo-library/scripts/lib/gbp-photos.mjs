/**
 * GBP By-owner Photos helpers (Monid Litescrape /google/maps-photo-list).
 * Canonical GBP By-owner path. Do not use context.dev / damilo on Maps listing URLs.
 */

export const OWNER_CATEGORY = "by_owner";
export const SCRAPER = "monid-litescrape-google-maps-photos";

export function mediaTok(s) {
  const x = String(s || "");
  const known = x.match(
    /(AH1DqX[A-Za-z0-9_-]{8,}|AHRPTW[A-Za-z0-9_-]{8,}|AF1Qip[A-Za-z0-9_-]{8,}|AciI[A-Za-z0-9_-]{8,})/,
  );
  if (known) return known[1].replace(/=.*$/, "").slice(0, 28);
  const generic = x.match(
    /lh3\.googleusercontent\.com\/(?:gps-cs-s|p|gps-proxy)\/([A-Za-z0-9_-]{12,})/i,
  );
  if (generic) return generic[1].replace(/=.*$/, "").slice(0, 28);
  return null;
}

export function hiResUrl(u) {
  const raw = String(u || "");
  if (!raw) return raw;
  return `${raw.split("=")[0]}=s1600`;
}

export function keepOwnerPhotoUrl(u) {
  const s = String(u || "");
  if (!/lh3\.googleusercontent\.com/i.test(s)) return false;
  if (/geougc/i.test(s)) return false;
  if (/streetview|pano/i.test(s)) return false;
  return true;
}

export function parseCidFromUrl(url) {
  const s = String(url || "");
  const m = s.match(/[?&]cid=(\d+)/i);
  return m ? m[1] : null;
}

export function parseDataIdLike(value) {
  const s = String(value || "").trim();
  if (/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(s)) return s;
  return null;
}

export function parsePlaceIdLike(value) {
  const s = String(value || "").trim();
  if (/^ChIJ[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  return null;
}

/** Read the first `gbp` row URL from sources.md. */
export function gbpUrlFromSourcesMarkdown(md) {
  for (const line of String(md || "").split(/\r?\n/)) {
    if (!line.startsWith("|")) continue;
    const cols = line.split("|").map((c) => c.trim());
    const platform = (cols[1] || "").toLowerCase();
    if (platform === "gbp" && /^https?:\/\//i.test(cols[2] || "")) return cols[2];
  }
  return null;
}

export function recordFromPhoto(ph, { sourceUrl, caption }) {
  if (!ph || typeof ph !== "object") return null;
  if (String(ph.type || "").toLowerCase() === "video") return null;
  const u = ph.image || ph.thumbnail || "";
  if (!keepOwnerPhotoUrl(u)) return null;
  const rawPhotoId = ph.photo_id
    ? String(ph.photo_id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 28)
    : null;
  const tok = mediaTok(u) || mediaTok(ph.thumbnail) || rawPhotoId;
  if (!tok) return null;
  return {
    source_platform: "gbp",
    scraper: SCRAPER,
    source_url: sourceUrl,
    source_media_id: `gbp_owner_${tok}`,
    media_url: hiResUrl(u),
    caption: caption || "",
    photo_category: OWNER_CATEGORY,
    is_ugc: false,
    is_tagged_in: false,
    is_review_author: false,
    is_stock: false,
    is_gbp_post: false,
    login_wall: false,
  };
}
