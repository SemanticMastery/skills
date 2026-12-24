# Site Silo & Page-Type Patterns

Use this reference for local-service contractor sites (tree care, HVAC, roofing, etc.) and any site with a flat vs nested URL structure. **Determine silo type before choosing schema per page.**

---

## Silo types (MUST identify first)

### Simple Silo

**Definition:** Every indexable page is a **top-level URL** — a direct child of the homepage. There is no `parent/child` directory depth in paths.

| Signal | Example |
|--------|---------|
| Service pages | `https://example.com/tree-removal` |
| Location pages | `https://example.com/denver-co` |
| **Not** | `https://example.com/services/tree-removal` |

**Schema rules:**

- **DO NOT** add `BreadcrumbList` — breadcrumbs are for sites whose URL structure has multiple directory levels that match navigation.
- Use `@graph` with page-appropriate types only (e.g. `WebPage` + `Service`).
- `WebPage.isPartOf` → `WebSite` is still appropriate.

### Complex Silo

**Definition:** URLs have **multiple path segments** reflecting hierarchy: `root` → `parent` → `child` → optional `post`.

| Signal | Example |
|--------|---------|
| Nested services | `https://example.com/services/tree-removal` |
| Blog / resources | `https://example.com/blog/2024/how-to-trim-oaks` |

**Schema rules:**

- **DO** add `BreadcrumbList` when the visible breadcrumb trail matches real URL depth (typically 2+ levels below root).
- Link from `WebPage` via `"breadcrumb": { "@id": "[canonical]#breadcrumb" }`.
- Breadcrumb `item` URLs must match actual canonical paths.

### Quick detection

1. Read sitemap or sample URLs.
2. If all money pages are `domain.com/[single-slug]` → **Simple Silo**.
3. If money pages use `domain.com/[category]/[slug]` or deeper → **Complex Silo**.
4. When unsure, ask the user: *"Is this a Simple Silo (all top-level pages) or Complex Silo (nested directories)?"*

---

## Location landing page & GBP

The **location landing page** is the URL linked from the Google Business Profile as the website.

| Scenario | GBP website URL | Homepage schema |
|----------|-------------------|-----------------|
| **Single location / one GBP** | Homepage (`/`) | Homepage **is** the location landing page |
| **Multi-location / multiple GBPs** | Dedicated city page (e.g. `/fairview-co`) | Homepage: entity/brand only; **each city page** gets `LocalBusiness` subtype |

---

## Page-type schema matrix

### Homepage (single GBP — also location landing)

Use one `WebPage` root when this homepage is also the city landing. Nest `Corporation` on `isPartOf.publisher` and the local business on `mainEntity`. Do not put them in `@graph` as siblings. See [single-root-jsonld.md](single-root-jsonld.md).

| Node | `@type` | `@id` suffix | Holds |
|------|---------|--------------|-------|
| Legal entity | `Corporation` (preferred for for-profit contractors over generic `Organization`) | `#corporation` | `legalName`, `foundingDate`, `founder`, `logo` (after **Step 0c**), `sameAs` (after **Step 0b**) |
| Local presence | `LocalBusiness` subtype (e.g. `HomeAndConstructionBusiness`) | **Dedicated ID URI** if provided; else `#localbusiness` | `geo` + `image` (after **Step 0c**), `hasMap` (`https://www.google.com/maps?cid={CID}`), hours, `areaServed`, `aggregateRating` |

Link: `"parentOrganization": { "@id": "https://[domain]/#corporation" }` on the `LocalBusiness` node.

**Dedicated ID URI:** When the client publishes a standalone entity page (e.g. `https://…/id.html`), that URL is `@id` on this node and on **every** `provider` / `mainEntity` / `about` reference site-wide. See [dedicated-id-uri.md](dedicated-id-uri.md). Do not use `[domain]/#localbusiness` on child pages when a dedicated URI is already in use.

Deploy the homepage JSON-LD site-wide (or on every page) so `provider` / `@id` references resolve.

### Homepage (sparse site — few money pages)

When the campaign has **no dedicated service or city URLs** and the user wants offerings + service-area + topic entities on the homepage, nest `Service` on `makesOffer.itemOffered`. Do not add a third `@graph` sibling. Full rules: **[sparse-site-homepage-patterns.md](sparse-site-homepage-patterns.md)**.

| Node | Holds |
|------|--------|
| `Corporation` | unchanged |
| `LocalBusiness` subtype | `makesOffer` → `Offer.itemOffered` → `#…-service`; **`knowsAbout`** → topic `Thing` list; **`areaServed`** → places with entity `sameAs` |
| `Service` (sibling) | Primary offering; `provider` → local business `@id` |

**Validator-critical:** **`about` is not valid on `LocalBusiness` / `HomeAndConstructionBusiness`.** Do not put `about` on the local business node. Geography belongs in **`areaServed`** only. On a service page, `about` belongs on the `WebPage` in the `@graph`.

Run **`resolve-entity-urls.mjs`** for every `knowsAbout` / `areaServed` entity (Grokipedia included) even when Step 2b CSV preflight is skipped.

### Service page (Simple Silo)

One `@graph`. First node is `WebPage`. Second node is `Service`. They share `[canonical]#service`. Do not set `@type` to `CreativeWork`. Do not delete the WebPage or the `about` list. Reference: `https://example.com/tree-trimming`.

| Node | `@type` | `@id` suffix |
|------|---------|--------------|
| Page | `WebPage` | `#webpage` |
| Offering | `Service` | `#service` |

**WebPage:**

- `isPartOf`: `{ "@type": "WebSite", "@id": "https://[domain]/#website", "name", "url" }`
- `primaryImageOfPage`: hero `ImageObject` when available
- `mainEntity`: `{ "@id": "[canonical]#service" }` only. The full Service is the other graph node
- `about`: `[{ "@id": "[canonical]#service" }, ...Thing entities from the CSV]`

**Service:**

- `"provider": { "@id": "[LocalBusiness canonical @id]" }` — dedicated ID URI when one exists; else `https://[domain]/#localbusiness`
- `"serviceType"`: short label matching the page
- `description`, `image`, `url`: match visible page content
- `areaServed`: `City` and/or `Place` only (never `Neighborhood`) with `containedInPlace` → `State` only. No `addressCountry` on `State`
- Omit `offers`, `price`, and `aggregateRating` unless that information is visible on the page
- Omit `knowsAbout`

**Topic entities:**

- Source: `{slug}-knowsabout.csv`
- Each `Thing`: `name`, public `description`, `sameAs` of every non-`-` URL, `@id` = Wikidata when present
- Place them on `WebPage.about` only

### Service page (Complex Silo)

Same `@graph` as Simple Silo. Add `BreadcrumbList` only when the breadcrumb trail is visible. Do not add `@type: CreativeWork`.

### Location / city page (Simple Silo)

**Single GBP (business HQ in one city, city pages for SEO):** one `WebPage` root. Nest the service catalog `ItemList` on `mentions`. **Do not duplicate** `LocalBusiness` on city pages; reference the homepage `LocalBusiness` `@id` (dedicated ID URI or `#localbusiness`). **Do not** emit the page and the `ItemList` as `@graph` siblings.

| Node | `@type` | `@id` suffix | Holds |
|------|---------|--------------|-------|
| Page | `WebPage` | `#webpage` | `mainEntity` → `[LocalBusiness @id]`; `mentions` → service catalog `ItemList`; `about` → `[LocalBusiness @id]` + target `City` + `Thing` entities |
| Service catalog | `ItemList` | `#service-catalog` | Nested on `WebPage.mentions`. `itemListElement` → each service `#service` `@id` |

**WebPage (required patterns):**

- `"significantLink": "[canonical URL]"` — **required**; same string as `url` ([webpage-significantlink.md](webpage-significantlink.md))
- `"mainEntity": { "@id": "[LocalBusiness canonical @id]" }` — same URI as homepage `LocalBusiness.@id` and service `provider` (see [dedicated-id-uri.md](dedicated-id-uri.md))
- `"mentions"`: the full `ItemList` object (`#[slug]#service-catalog`). **Do not use `hasPart`** (`hasPart` only accepts `CreativeWork`, not `ItemList`) and **do not** leave the list as a sibling `@graph` node.
- High-impact place types must be real Schema.org types. A river is `RiverBodyOfWater`, not `River`.
- `"about"`: **array** — `[{ "@id": "[LocalBusiness canonical @id]" }, { "@type": "City", ... }, ...Thing / Place entities from per-city CSV]`
- High-impact ContentMaxima terms (Step 2c, Count ≥ 40) belong here as `Place` / a more specific type after URL resolution (`TouristAttraction`, `CivicStructure`, `Airport`, …). **Never** put a stadium, zoo, museum, park, theater, university, or airport in `areaServed`.
- **Do not share citywide places across supporting location pages.** When several pages cover districts or neighborhoods inside one city, the citywide landmarks go on the primary city page only. Each supporting page gets its own matrix and only the places specific to that community. If none remain, name the community and the containing city, and do not copy the city’s landmark list. Full rule: [contentmaxima-location-preflight.md](contentmaxima-location-preflight.md#supporting-location-pages-do-not-share-citywide-places).
- **DO NOT** use `knowsAbout` on `WebPage` (use `about` for topic entities — same rule as service pages)
- `"isPartOf"` → a typed `WebSite` with `@type`, `@id`, `name`, and `url`. A bare `{ "@id" }` is reported as `CreativeWork`. `"primaryImageOfPage"` when a hero image is known
- **Omit** `BreadcrumbList` (Simple Silo)

**Topic entities:** source from per-location CSV (`Entity Name`, relevance, Wikipedia / Wikidata / Grokipedia), including merged `{slug}-geo-triggers.csv` names from Step 2c after the supporting-page subtraction. Same `Thing` / `Place` pattern as service pages. Include target `City` in `about` with `containedInPlace` → `State` only. A supporting district page may name its containing city and must not repeat the primary city page’s landmark list ([contentmaxima-location-preflight.md](contentmaxima-location-preflight.md#supporting-location-pages-do-not-share-citywide-places)). `areaServed` stays on the homepage / Service nodes and only lists cities, districts, or neighborhoods the contractor actually serves ([areaserved-types.md](areaserved-types.md)).

**Deploy homepage** `Corporation` + `LocalBusiness` schema site-wide so the `LocalBusiness` `@id` and per-service `#service` `@id` references resolve.

**Reference implementation:** Ridgeline Tree Care `location-fairview-co.jsonld`.

### Location page (multi-GBP)

City URL is the location landing for that GBP; include full `LocalBusiness` subtype on that page, not duplicated on homepage.

### Franchisor sites (franchise sales + franchisee support)

When the client is a **franchisor** (not a field contractor at HQ), use **[franchisor-page-patterns.md](franchisor-page-patterns.md)** instead of contractor defaults for:

- Homepage `LocalBusiness` subtype and `knowsAbout`
- `Service.provider` → `#corporation` vs `#localbusiness` by page role
- `AboutPage`, `ContactPage`, and CMS script-wrapper deliverables

Read `{project}/02-deliverables/2.4-schema/field-learnings.md` when present for client-specific slug/provider table (legacy read: `resources/schema/field-learnings.md`).

---

## `@id` conventions (stable across site)

| Entity | Pattern |
|--------|---------|
| Corporation | `https://[domain]/#corporation` |
| Local business | Dedicated ID URI if provided; else `https://[domain]/#localbusiness` ([dedicated-id-uri.md](dedicated-id-uri.md)) |
| WebSite | `https://[domain]/#website` |
| Service (per page) | `https://[domain]/[slug]#service` |
| WebPage (per page) | `https://[domain]/[slug]#webpage` |
| Service catalog (location page) | `https://[domain]/[city-slug]#service-catalog` |
| About page (per page) | `https://[domain]/[slug]#webpage` |
| Person (about page) | `https://[domain]/[slug]#[person-slug]` |
| Contact point (contact page) | `https://[domain]/[slug]#contactpoint` |
| Breadcrumb (complex silo only) | `https://[domain]/[path]#breadcrumb` |

---

## Preflight by silo + page type

| Check | Simple Silo | Complex Silo |
|-------|-------------|----------------|
| `BreadcrumbList` absent on flat URLs | Required | N/A |
| `BreadcrumbList` present when URL depth ≥ 2 | N/A | When breadcrumbs are visible |
| `provider` / location `mainEntity` → same `LocalBusiness` `@id` as homepage | Required | Required |
| `WebPage.significantLink` === `WebPage.url` on service/location pages | Required | Required |
| Homepage `@graph` deployed for `@id` resolution | Required | Required |
| `addressCountry` only on `PostalAddress` | Required | Required |
