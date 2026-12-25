# Scraper routing

Public-page scraping is the pilot ingest path. Official APIs are allowed when they are simpler and the brand owns the account. **Do not** log into Facebook or Instagram. A login wall stops that source.

## Agent sequence (every live ingest)

1. Read `{pipeline_dir}/01-resources/image-library/sources.md`. Missing file -> hard-stop.
2. **GBP first (dedicated):** `node scripts/gbp-owner-photos.mjs --campaign-dir "{campaign_dir}" --q "{brand}"` (optional `--place-id`, `--data-id`, `--cid`, `--ll`). Uses User env `MONID_API_KEY` via Monid Litescrape `/google/maps-photo-list` (`category=by_owner`, ~$0.00015/page).
3. **Facebook / Instagram:** Monid discover -> inspect -> run (short queries below).
4. Persist bytes immediately. Never store expiring GBP `googleUrl` / Places `photoUri` / Instagram `media_url` as the library asset.
5. Write a payload JSON the Node ingest script can normalize (`--payloads`), then run `scripts/ingest.mjs`.
6. Pin all scraper output under the **campaign** `image-library/` tree. Never workspace-root `.firecrawl/`.

## GBP — known-working path (do this first)

Litescrape `/google/maps-photo-list` on Monid returns the Google Maps **By owner** photo feed (~$0.00015/page) with `pagination.next_page_token` support.

| Step | What |
|------|------|
| Auth | `MONID_API_KEY` (same User env as `business-dossier` GBP enrichment) |
| Provider / Endpoint | Monid `litescrape /google/maps-photo-list` (resolve `place_id`/`data_id` via `litescrape /google/maps` when given `--cid` or `--q`) |
| Listing id | `place_id` (`ChIJ...`) or `data_id` (`0x...:0x...`). Pass `--cid` or `--q` to resolve automatically via `litescrape /google/maps`. |
| Category | `category: "by_owner"` (built into the endpoint). |
| Pages | Follow `pagination.next_page_token` (cap ~12). |
| Keep | `lh3.googleusercontent.com` stills (`type === "photo"`). Rewrite `=s1600`. `photo_category: "by_owner"`. `scraper: "monid-litescrape-google-maps-photos"`. |
| Drop | `/geougc/` (GBP posts), videos (`type === "video"`), Street View / pano, Maps UI chrome. |

Script: `scripts/gbp-owner-photos.mjs` -> `{image-library}/_ingest-payloads/gbp-owner-photos-{date}.json` -> `ingest.mjs --payloads`.

### GBP — do not start with these (failed first attempts)

| Attempt | Why it fails |
|---------|----------------|
| Generic Maps listing scrape (`context.dev /web/scrape/images` on `maps.google.com/?cid=`) | Infinite-scroll Maps chrome: logos, tiles, Street View, `/geougc/` posts. Not a By-owner gallery. |
| Apify `damilo/google-maps-scraper` by cid | One listing `thumbnailUrl`, not the owner gallery. |
| DataForSEO `my_business_updates` | GBP **posts**, not Photos -> By owner. Ingest already skips these. |

`context.dev /web/scrape/images` stays valid for **static** pages only (for example a contrib `/maps/contrib/.../photos` HTML page), never a Maps listing grid.

## Facebook / Instagram discover queries

| Source | Discover query | Named actor / endpoint |
|--------|----------------|------------------------|
| Instagram | `instagram posts` / `instagram post scraper` | Apify `instagram-post-scraper` (media URLs on posts) |
| Facebook | `facebook posts` | A **photos/posts** actor (`cleansyntax/facebook-profile-posts-scraper`). Do **not** use `facebook-pages-scraper` (cover/profile only). Disable tagged-in photos. Cap `max_posts`. |

## Page-owned definition (normalizer)

Keep:

- GBP listing photos in the **By owner** category (`litescrape /google/maps-photo-list` `category=by_owner`, or the listing owner's `/maps/contrib/.../photos` stills)
- Facebook/Instagram posts **authored by the page**
- **Evergreen job/site stills** — crew at work, equipment on a job, pruning/removal/disease/pests/land clearing, or a finished yard that can illustrate a post years later

Skip at ingest (HITL is the backstop for remaining evergreen candidates):

- **GBP posts / Google Updates** (`search.google.com/local/posts`, DataForSEO `my_business_updates`, `lh3` `/geougc/` URLs). Those are marketing posts, not the Photos -> By owner gallery.
- **Stock** (`is_stock`, `photo_category: stock`)
- GBP **By customers**, Street View, videos, and other non-owner photo categories
- Tagged-in customer photos
- Review-author photos
- Other-people's UGC (`is_ugc`, `is_tagged_in`, `is_review_author`)
- **Off-topic** (`is_off_topic`) — sports teams, parties, wrecked cars as the subject, anything outside **this campaign's** `image-library/classify.mjs` KEEP / OFF_TOPIC
- **Ephemeral promo** (`is_ephemeral_promo`, or captions with donate/Venmo/GoFundMe/fundrais/limited-time). Fundraising overlays and dated campaign flyers do not belong in the library.

Classify also omits `off_topic` / `ephemeral_promo` flags and **deletes** those binaries so they never enter the HITL queue. Manifest rows stay `rejected` so ingest does not re-download them.

GBP payload must set `photo_category: "by_owner"` (or equivalent). Missing category is allowed only for contrib `/photos` URLs; do not infer By owner from a GBP post caption.

## Payload shape for `ingest.mjs --payloads`

```json
{
  "records": [
    {
      "source_platform": "gbp",
      "scraper": "monid-litescrape-google-maps-photos",
      "source_url": "https://www.google.com/maps?cid=8929531730011122168",
      "source_media_id": "gbp_owner_ANWiy9abc...",
      "media_url": "https://lh3.googleusercontent.com/gps-cs-s/ANWiy9...=s1600",
      "caption": "Ridgeline Tree Care",
      "photo_category": "by_owner",
      "is_ugc": false,
      "is_tagged_in": false,
      "is_review_author": false,
      "is_stock": false,
      "is_gbp_post": false,
      "login_wall": false
    }
  ]
}
```

`login_wall: true` skips that source and prints an operator-facing stop (no password prompt).
