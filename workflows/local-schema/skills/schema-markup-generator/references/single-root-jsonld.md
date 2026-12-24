# Single-root JSON-LD (validator-critical)

[validator.schema.org](https://validator.schema.org/) lists every member of `@graph` as its own item. Sibling nodes linked only by `{ "@id": "..." }` show up as **disconnected schema instances**. Flow Master Plumbing, 2026-11-03: homepage WebSite and Plumber, then AboutPage and Person, then ContactPage and ContactPoint.

## Rule

Each client `*.jsonld` file has **one root object**. Do not emit `"@graph": [ ...siblings ]` in a deliverable.

Nest the other nodes on the page:

| Page root | Nest |
|-----------|------|
| Homepage that is also the city landing | `WebPage`. `isPartOf` → `WebSite` → `publisher` → full `Corporation`. `mainEntity` → full `LocalBusiness` subtype. `mentions` → full `ItemList`. `about` → places. |
| Service page | `@graph` with `WebPage` and `Service` linked by `#service` (Example `tree-trimming`). `mainEntity` is `{ "@id": "#service" }`. `about` holds that id plus CSV `Thing`s. Do not use `@type: CreativeWork`. Do not collapse this to a lone `Service`. |
| About page | `AboutPage`. Full `Person` objects live **inside** `about`. `worksFor` points at the Corporation `@id`. |
| Contact page | `ContactPage`. `mainEntity` is the typed local business. Nest `ContactPoint` on that business's `contactPoint`. |
| Blog index | The `Blog` / `CollectionPage` object is the root. No one-item `@graph` wrapper. |
| Sparse homepage | Nest `Service` on `makesOffer.itemOffered`. Do not add it as a third `@graph` sibling. |

`@id` values stay stable. A short `{ "@type", "@id", "name" }` reference is only for a node whose **full** object is nested once in the same file, or for a node defined on another page (homepage business referenced from a service `provider`).

## Also invalid

`@type: "River"` is not a Schema.org type, and `about` then rejects it. Use `RiverBodyOfWater`.

## Check before handoff

- The parsed JSON has no `@graph` key.
- The root `@type` is the page (`WebPage`, `AboutPage`, `ContactPage`, or `Blog`).
- Pasting the JSON alone into the Schema.org validator shows one connected item.
