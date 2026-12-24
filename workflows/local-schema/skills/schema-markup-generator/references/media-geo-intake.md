# Logo / image / geo intake (Step 0c)

Run **after** Step 0b (`sameAs` intake) succeeds and **before** silo detection / JSON-LD generation whenever the run includes a **`LocalBusiness`** (or subtype) or homepage **`Corporation` + `LocalBusiness`** `@graph`.

## What does **not** skip the logo / image ask

These are **not** permission to omit `logo` or `image`, and they do **not** skip that ask:

- “Proceed”, “continue”, “looks good”, “go ahead”
- “Generate schema” / “generate JSON-LD”
- “Dossier is done” / “dossier is ready” / “dossier landed”
- Completing Step 0 or Step 0b
- A current `*Dossier.md` existing on disk

A current dossier **does** supply `geo`. Do not ask the user to paste coordinates that `[II]` already has.

If the logo/image ask was made earlier in **this session** and the user never answered with one of the three qualifying answers below, **ask the mandatory prompt again and stop**. Do not write `LocalBusiness` / `Corporation` JSON-LD.

After a dossier lands **mid-thread**, **re-ask logo and image only**. Replace `geo` from that dossier. Do **not** keep coordinates pasted against an older dossier. Do **not** infer that logo or image should be omitted just because the dossier exists.

## Skip the logo / image ask only when

**Exactly one** of these is true:

1. The task is **non-local** schema only (FAQ, Article, Product, HowTo on pages with no NAP entity).
2. The user **pasted** a logo URL and/or primary image URL for this client in the initiating message or earlier in **this session**.
3. The user said **"extract from GBP/site"** in this session for this client.
4. The user said **"omit media and geo"** in this session for this client.

No other phrasing qualifies for logo or image. A partial paste applies only the media fields they gave. Unspecified logo or image stays omitted unless they also said extract.

**Geo is separate.** Do not invent coordinates, logo URLs, or photo URLs. Do not silently scrape logo or image unless the user chose **"extract from GBP/site"** or pasted those URLs. Do not take logo or image from the dossier.

---

## Ask once (mandatory prompt)

Use this wording (do not paraphrase):

> Before I generate Local Business / Corporation schema, do you want to provide a **logo URL** and/or a **primary business photo/image URL**?
>
> If yes, paste absolute `https://` URLs:
> - Logo URL
> - Primary image / photo URL (storefront, team, or GBP primary photo)
>
> **Geo coordinates** come from the dossier **Latitude** and **Longitude**. Paste a different lat/long only if those are wrong.
>
> If you want me to pull logo and image from the **confirmed GBP place** and/or **official website** (without you pasting values), say **"extract from GBP/site"**.
>
> If you prefer to ship without logo and image for now, say **"omit media and geo"**. That also leaves `geo` out. Otherwise `geo` stays on the dossier coordinates.

**Do not** generate homepage or site-wide `LocalBusiness` / `Corporation` graphs until the user gives a qualifying logo/image answer (paste / **"extract from GBP/site"** / **"omit media and geo"**). Missing coordinates in the paste are not a reason to stop when the dossier has them.

When Steps **0b** and **0c** are both still outstanding, you may ask both mandatory prompts in the **same** assistant turn — still **stop** until each has a clear qualifying answer. Do not start Steps 1–5 early.

---

## Accepted answers

| User says | Agent action |
|-----------|--------------|
| Pastes logo and/or image URL(s) | Use those media URLs. `geo` still comes from the dossier unless they also pasted lat/long |
| Pastes lat/long after the current dossier | That pair replaces dossier `geo` |
| **"extract from GBP/site"** | Resolve logo and image from the confirmed GBP place and/or official site assets already in scope. Never guess brand search results. `geo` still follows the dossier rule |
| **"omit media and geo"** | Omit `logo`, `image`, and `geo` from homepage nodes, even when the dossier has coordinates. Note the omission in the implementation handoff |
| Partial paste (e.g. logo only) | Apply the media they gave. Omit the other media field unless they also said extract. Do **not** omit `geo` when the dossier has coordinates |
| “Proceed” / “generate schema” / “dossier is ready” | **Not** a qualifying logo/image answer. Ask again and **stop**. This does not block using dossier `geo` once logo/image is resolved |

---

## Where to apply

| Property | Node | Notes |
|----------|------|-------|
| `logo` | `Corporation` (`#corporation`) | Prefer `ImageObject` with absolute `url`. Do not invent dimensions. |
| `image` | `LocalBusiness` subtype | Primary business photo; absolute `https://` URL or `ImageObject`. May `@id`-ref the logo `ImageObject` when the user supplied one asset for both. |
| `geo` | `LocalBusiness` subtype | `"@type": "GeoCoordinates"` with `latitude` + `longitude` for the verified street address. Default is dossier `[II]` **Latitude** and **Longitude**. User-pasted pair after that dossier wins. **"omit media and geo"** leaves the property out |
| `hasMap` | `LocalBusiness` subtype | **Must** be `https://www.google.com/maps?cid={CID}`. Independent of Step 0c omit. Resolve share / maps.app / place URLs first (`scripts/resolve-maps-cid.mjs`). Do **not** ship `maps.app.goo.gl` or `share.google` as `hasMap`. If CID cannot be resolved, **stop and ask**. |

**Do not** put `geo` on `Corporation` unless the user explicitly requests it. **Do not** put placeholder `"latitude": "[latitude]"` strings in client deliverables — omit the property instead.

Document final logo / image / geo values (or explicit omit) in `homepage-implementation.md`.

---

## Quick decision flow

```text
LocalBusiness / Corporation in scope?
  → no → skip Step 0c
  → yes → Step 0b already satisfied?
        → no → finish Step 0b first (may ask 0b+0c together)
        → yes → geo
              → user said "omit media and geo"? → omit geo
              → user pasted lat/long after the current dossier? → use that pair
              → dossier [II] has Latitude and Longitude? → use those
              → else → omit geo (do not invent)
            → logo / image qualifying answer this session
              (paste / "extract from GBP/site" / "omit media and geo")?
              → no → ASK mandatory prompt (again if unanswered) → STOP
              → yes → dossier landed mid-thread since that logo/image answer?
                    → yes → refresh geo from the new dossier; re-ask logo/image → STOP until answered
                    → no → Steps 1–5
```
