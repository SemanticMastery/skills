# Editorial Roadmap and Taxonomy Rules

Detailed rules for `editorial-roadmap-taxonomy`. `SKILL.md` carries the short
loop; this file carries the rules and error codes.

## Inputs

- **Campaign folder**: stated by the user or found in its message. The folder
  holds `06-content-pipeline/01-resources/` with these classes:
  - `dossier` (`.md` whose basename contains `dossier`)
  - `onpage` (`onpage` in the basename, `.csv` or `.xlsx`)
  - `matrix` (`matrix` in the basename, `.xlsx`)
  - `personas` (`persona` in the basename, `.xlsx`)
  - `paa` (`paa-*.json`)
  - `fanout` (`fanout` in the basename, `.json` or `.csv`)
  - `product_doc` (`Product-Documentation.md`)
  - `icp` (`icp` in the basename, `.md`)
- **Horizon**: `13` or `26`. When the user's text has neither, respond exactly
  `horizon? 13 or 26` with zero tool calls.
- Optional `--sibling <siteswarm-tag-taxonomy.md>` reuses another campaign's
  topic tags. `gather` prints them as `SIBLING_TAGS` and `TAG` lines.

## Roadmap table

Exactly this header, in this order, with no prose before or after:

```markdown
| Week | Post | Cluster | Working Title | Trigger Word | PAA/QFO Linkage | Target Persona | User Intent |
| --- | --- | --- | --- | --- | --- | --- | --- |
```

A chunk row is `| week | post | cluster | title | trigger | qfo | persona | intent |`.
You may write the rows without the header; the script owns the header. The script
renders the table, so never paste prose or extra sections.

### Chunk limits

| Rule | Value |
|------|-------|
| Posts per week | exactly 3 |
| Rows per chunk | 3 to 12 (whole weeks only) |
| Weeks per chunk | contiguous, starting at current max week + 1 (week 1 when replacing or creating) |
| Horizon 13 last chunk | week 13 (3 rows) |
| Horizon 26 last chunk | weeks 25-26 (6 rows) |
| Distinct Clusters in the whole roadmap | at most 12 |
| Cluster length | at most 4 words and at most 40 characters |
| Cluster vs title | Cluster must differ from Working Title |
| Opening title stem | at most 2 titles may share the same first three normalized words |

### Writing rules (grounded in the 02-plan Agent prompt)

- This is planning only. Never write article body copy, article text, meta
  descriptions, or full sentences of content.
- Output must contain only the Editorial Roadmap table. Never add other
  sections, explanations, summaries, or commentary.
- Produce either the 13-week plan or the 26-week plan, never both.
- Extract primary Trigger Words from the Matrix and business data. Expand with
  Fan-Out Queries and PAA questions to identify high-value cluster topics.
  Organize topics into clear Clusters under a logical Pillar structure.
- Sequence posts across whole weeks at exactly 3 posts per week, and assign each
  post a Working Title, Trigger Word, PAA/QFO Linkage, Target Persona, and User
  Intent.
- Working Titles are conversational, natural-language blog titles, the way a human
  would name the post. Keep the primary Trigger Word (and the place when relevant)
  inside the title naturally, and put the exact keyword phrase in the Trigger Word
  column instead of substituting it for the Working Title.
- Never use a Working Title that is only the Trigger Word, only "keyword +
  location", or otherwise reads like a raw SEO label. Prefer question-, how-to-,
  what-, when-, or benefit-framed titles that still include the trigger phrasing.
- Do not reuse one sentence template with only a town, persona, or service
  swapped. When covering several locations or near-duplicate intents, change the
  framing each time (cost, timing, hiring, safety, seasonal, pruning depth,
  credentials, and so on). Location posts still earn a unique angle. No more
  than two titles may share an opening stem.
- Trigger Word comes from gather `TW` lines. PAA/QFO Linkage comes from gather `Q`
  or `QFO` lines. Target Persona comes from gather `PERSONA` / `CM_P` lines.
  User Intent is one of Informational, Commercial, Transactional, Navigational,
  Educational, or Comparative.
- Use only data present in the supplied resources. Never invent keywords,
  locations, services, or topics.
- Keep a clean, direct, operational tone. Avoid jargon-heavy or theatrical
  language.

### Error codes (roadmap)

| Code | Meaning |
|------|---------|
| `horizon_missing` | Horizon is not 13 or 26 |
| `empty_chunk` | Scratch file is empty |
| `no_data_rows` | No table data rows found |
| `need_3_to_12_rows` | Row count is outside 3-12 or not a multiple of 3 across weeks |
| `need_8_cols` | Row does not have exactly 8 cells |
| `empty_trigger` | Trigger Word cell is blank |
| `empty_paa` | PAA/QFO Linkage cell is blank |
| `empty_cell` | Any other cell is blank |
| `cluster_too_long` | Cluster is over 4 words or over 40 characters |
| `cluster_is_title` | Cluster equals the Working Title |
| `need_3_posts_per_week` | A week does not have exactly 3 posts |
| `wrong_weeks` | Weeks are not contiguous starting at the expected week |
| `week_past_horizon` | A week is past the horizon |
| `too_many_clusters` | The whole roadmap would hold more than 12 distinct Clusters |
| `title_stem_repeated` | Three or more titles share a three-word opening stem |
| `bad_from` | `--from` resolves outside `--scratch-dir` or does not exist |

A rejected write leaves the existing `editorial-roadmap.md` byte-identical and
keeps the scratch file.

### Pre-existing stem warnings

If the existing roadmap already has three or more titles sharing a stem, the
write still succeeds when the new chunk uses other stems. The apply JSON
reports those stems under `existing_stem_warnings`. Adding another title with
that stem is rejected with `title_stem_repeated`.

### Existing roadmap

When `editorial-roadmap.md` already exists, `gather` reports its rows, max week,
cluster count, and `NEXT` week (the `ROADMAP_STATE` line plus `NEXT` and
`ROWS_NEEDED`). The skill continues from there instead of rewriting. `--replace`
starts over from week 1 only when the user asks to rebuild deliberately.

## Taxonomy

The full template, sample, consolidation guidance, and validation checklist
live in [taxonomy-format.md](taxonomy-format.md). Summary:

- The output is always the Content Pipeline Suite format: `## Allowlist` with a
  `| Tag | Use for |` table, then `## Cluster → tag mapping` with a
  `| Roadmap cluster | Primary tag | Geo tag (when place-specific) |` table.
- At most 12 allowlist tags. Every unique roadmap Cluster must appear in the
  mapping table. Every primary tag and every named geo tag must appear in the
  Allowlist.
- A legacy 1:1 file (`## Allowlist` with `| Tag | Focus |` plus `## Cluster`
  bullets) is readable and reported as needing a rewrite; `write-taxonomy
  --replace` converts it to the suite format.
- The write replaces the whole file so the Allowlist and the mapping table
  cannot drift apart.
- The script never invents tags. A missing SiteSwarm site is not a hard stop:
  write `site_id: none yet`. Never seed dummy posts.
- If `{campaign_dir}/06-content-pipeline/04-publish/siteswarm-tag-taxonomy.md`
  already exists, the write syncs it. It is never created.

### Error codes (taxonomy)

| Code | Meaning |
|------|---------|
| `empty_chunk` | Scratch file is empty |
| `roadmap_in_taxonomy` | A `| Week |` table was submitted |
| `need_allowlist_not_cluster_headings` | A `## CLUSTER:` heading was submitted |
| `need_allowlist` | No `## Allowlist` section |
| `need_cluster_map` | No `## Cluster → tag mapping` heading, or the mapping table has no rows |
| `need_allowlist_rows` | No `| Tag | ... |` header or zero allowlist rows |
| `too_many_tags` | More than 12 allowlist tags (`tag_count`) |
| `cluster_not_mapped` | A roadmap Cluster is missing from the mapping table (`missing`) |
| `unknown_cluster` | A mapping row names a Cluster not on the roadmap (`extra`) |
| `tag_not_in_allowlist` | A mapped primary or geo tag is not in the Allowlist (`tag`) |
| `bad_from` | `--from` resolves outside `--scratch-dir` or does not exist |

## Scratch behavior

- Default scratch folder: `~/.content-pipeline/scratch/` (resolved from the
  user's home directory). `--scratch-dir` overrides it.
- `--from` must resolve inside the scratch folder. Anything else is `bad_from`
  with exit code 2.
- Chunk names used by the skill: `roadmap-chunk.md` and `taxonomy-chunk.md`.
- A successful apply deletes the applied scratch file. A rejected apply keeps it.

## Chat contract

- The first chat line after a run is one of `ok`, `fail`, `hold`, or `next:`.
- Report only what the script printed: labeled lines (`HORIZON`, `NEXT`,
  `ROWS_NEEDED`, `READY`, and so on) or the one-line JSON from the apply.
- Never print the roadmap or taxonomy body in chat. The file on disk is the
  deliverable.
- Exit codes: `0` ok, `2` usage or validation error, `3` missing required
  resource.
