---
name: editorial-roadmap-taxonomy
description: >-
  Build a campaign's Editorial Roadmap and SiteSwarm tag taxonomy from its
  intake resources. Writes editorial-roadmap.md one 3-12 row chunk at a time
  (3 posts per week, 13 or 26 weeks), then writes siteswarm-tag-taxonomy.md in
  the Content Pipeline Suite format. Works standalone in any Agent Skills host
  with Node.js 20+. Hard stop: when the request text contains neither 13 nor
  26, the first response is exactly horizon? 13 or 26 and nothing else.
metadata:
  version: "1.0.0"
---

# Editorial Roadmap and SiteSwarm Tag Taxonomy

Generates and validates two deliverables under
`{campaign_dir}/06-content-pipeline/02-plan/`:

- `editorial-roadmap.md`: one markdown table, 3 posts per week, 3 x 13 or
  3 x 26 rows.
- `siteswarm-tag-taxonomy.md`: the allowlist and the Cluster to tag mapping
  in the Content Pipeline Suite format.

Everything this skill needs is inside this folder: `scripts/editorial-roadmap.mjs`,
`references/rules.md`, and `references/taxonomy-format.md`.

## When to use

- The user asks for an editorial roadmap, content calendar, or posting plan for
  a campaign.
- The user asks for SiteSwarm tags, a tag taxonomy, or a tag allowlist.
- A campaign's `06-content-pipeline/02-plan/` is missing either file.

## Hard stops

1. **Horizon.** When the user's text contains neither `13` nor `26`, the first
   response is exactly `horizon? 13 or 26` and nothing else. Make zero tool calls.
   Do not guess.
2. **Campaign folder.** Take the campaign folder from the user's message. If it
   is missing (`campaign_dir_required`, `campaign_dir_not_found`) or ambiguous
   (`campaign_dir_ambiguous`), stop and ask for the exact folder, listing the
   reported `candidates`.
3. **Missing intake resources.** `gather` prints `READY no <list>` and exits 3
   when a required resource is missing. Stop, name the missing classes, and do
   not invent research.
4. **Missing taxonomy script in an init flow.** If a `content-pipeline-init`
   step needs `../editorial-roadmap-taxonomy/scripts/editorial-roadmap.mjs`
   and that file is missing, stop and say `editorial-roadmap-taxonomy` must be
   installed as a sibling skill.

## Loop

Use the shell tool for every command below. `{skill_dir}` is this skill's folder,
`{campaign_dir}` is the campaign folder, and `{horizon}` is `13` or `26`.
Use the file-write tool for each scratch chunk.

1. Run **gather**. Read `NEXT` and `ROWS_NEEDED`.
2. While `NEXT` is `week N` or `weeks N-M`: write one scratch chunk (the exact
   columns in order, 3 posts per week, whole weeks only), then run
   **write-roadmap**. Repeat while the apply JSON `next` names weeks.
3. When `next` is `cluster`, run **cluster**.
4. Write one taxonomy scratch chunk, then run **write-taxonomy**.
5. Report `ok` and the two destination paths.

### 1 gather

```bash
node "{skill_dir}/scripts/editorial-roadmap.mjs" gather --campaign-dir "{campaign_dir}" --horizon {horizon}
```

### 2 write-roadmap

Write one chunk to `~/.content-pipeline/scratch/roadmap-chunk.md` (or
`{scratch_dir}/roadmap-chunk.md` when `--scratch-dir` is used), then:

```bash
node "{skill_dir}/scripts/editorial-roadmap.mjs" write-roadmap --campaign-dir "{campaign_dir}" --horizon {horizon} --from "{scratch_dir}/roadmap-chunk.md"
```

### 3 cluster

```bash
node "{skill_dir}/scripts/editorial-roadmap.mjs" cluster --campaign-dir "{campaign_dir}"
```

### 4 write-taxonomy

Write the taxonomy chunk to `~/.content-pipeline/scratch/taxonomy-chunk.md` (or
`{scratch_dir}/taxonomy-chunk.md` when `--scratch-dir` is used), then:

```bash
node "{skill_dir}/scripts/editorial-roadmap.mjs" write-taxonomy --campaign-dir "{campaign_dir}" --from "{scratch_dir}/taxonomy-chunk.md" --replace
```

The default scratch folder is `~/.content-pipeline/scratch/`. Add
`--scratch-dir "{scratch_dir}"` to every command to use another folder. An applied
scratch file is deleted; a rejected one is kept so the chunk can be fixed and
re-applied.

## After each command

- The first chat line after a run is `ok`, `fail`, `hold`, or `next:`. Never print
  the roadmap or taxonomy body in chat. Report only what the script printed
  (labeled lines or one-line JSON).
- Follow the JSON `next` value from `write-roadmap` (`week N`, `weeks N-M`,
  `cluster`) instead of assuming chunk sizes.
- A rejected write leaves the existing file unchanged and prints one JSON error
  object. Fix the named unit and re-apply.
- `gather` prints `TAXONOMY_FORMAT legacy` or `TAXONOMY_REWRITE yes` when an
  existing taxonomy is in the legacy 1:1 format: tell the user it needs a
  `--replace` rewrite, and never trim tags silently.
- `gather` reports an over-cap allowlist as `(N > 12; offer --replace rewrite)`.
  Do not write more than 12 allowlist tags.

## References

- Chunk rules, validation error codes, source grounding, and the chat contract:
  [references/rules.md](references/rules.md)
- The exact suite taxonomy template, consolidation guidance, and validation
  checklist: [references/taxonomy-format.md](references/taxonomy-format.md)
