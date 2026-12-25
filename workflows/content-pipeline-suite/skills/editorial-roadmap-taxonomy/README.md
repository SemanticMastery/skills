# editorial-roadmap-taxonomy

**Version:** 1.0.0  
**Semantic Mastery Mastermind** — Bradley Benner  
**License:** Semantic Mastery Member License. See LICENSE-MEMBERS.md at the repository root.

## What this skill does

Builds a campaign's **Editorial Roadmap** and **SiteSwarm tag taxonomy** in the
Content Pipeline Suite format:

1. `editorial-roadmap.md`: one markdown table, 3 posts per week, 13 or 26 weeks
   (39 or 78 posts), written one 3-12 row chunk at a time.
2. `siteswarm-tag-taxonomy.md`: the allowlist (`| Tag | Use for |`, at most 12
   tags) and the `## Cluster → tag mapping` table covering every roadmap Cluster.

It is self-contained: the workflow, the validation, and the writer live in this
skill folder. It works in any Agent Skills host (Cursor, Claude Code, Claude
Desktop, Codex, Gemini CLI, OpenCode, and others) with no extra tools, no paid
APIs, and no session files.

## Requirements

- **Node.js 20+**
- An AI agent host that loads Agent Skills (`SKILL.md`)
- A campaign folder whose `06-content-pipeline/01-resources/` holds the intake
  resources (dossier, onpage crawl, matrix, personas, PAA, fanout, product doc,
  ICP)

## API keys

This skill makes no API calls and needs no API keys.

## Install (universal Agent Skills layout)

Unzip so you get a folder named `editorial-roadmap-taxonomy` containing
`SKILL.md`. Copy that folder into **one** of these locations (create the parent
if needed):

| Tool | Typical skills directory |
|------|--------------------------|
| Cursor | `.cursor/skills/` (project) or `~/.cursor/skills/` (user) |
| Claude Code / Claude Desktop | `.claude/skills/` or `~/.claude/skills/` (upload the `.zip` for Claude.ai Skills) |
| Codex / OpenAI agents | `.agents/skills/` or tool-specific skills path |
| Gemini CLI | the configured skills folder for `SKILL.md` discovery |
| OpenCode / other Agent Skills hosts | Project or user `skills/` folder that loads `SKILL.md` |

**Folder layout:**

```text
editorial-roadmap-taxonomy/
  SKILL.md
  README.md
  references/
    rules.md
    taxonomy-format.md
  scripts/
    editorial-roadmap.mjs
    lib/
      gather-roadmap.mjs
      roadmap.mjs
      taxonomy.mjs
      scratch.mjs
    tests/
      roadmap.test.mjs
      taxonomy.test.mjs
      gather.test.mjs
      cli.test.mjs
```

Optional: if you use the open skills CLI: `npx skills add <path-or-repo>` when
supported by your host.

## Usage

Ask your agent to run **editorial-roadmap-taxonomy** for a campaign folder and
say **13** or **26** in the same request. If you do not name 13 or 26, the first
response is exactly `horizon? 13 or 26` and it stops.

Example prompts:

- "Build the 13-week editorial roadmap and taxonomy for `C:/campaigns/Ridgeline-Tree-Care`."
- "Rewrite the SiteSwarm taxonomy for this campaign in 26-week format: `C:/campaigns/Ridgeline-Tree-Care`."

Or run the CLI directly:

```bash
node "<skill>/scripts/editorial-roadmap.mjs" gather --campaign-dir "<campaign>" --horizon 13
node "<skill>/scripts/editorial-roadmap.mjs" write-roadmap --campaign-dir "<campaign>" --horizon 13 --from "<scratch>/roadmap-chunk.md"
node "<skill>/scripts/editorial-roadmap.mjs" cluster --campaign-dir "<campaign>"
node "<skill>/scripts/editorial-roadmap.mjs" write-taxonomy --campaign-dir "<campaign>" --from "<scratch>/taxonomy-chunk.md" --replace
```

Every command takes an explicit `--campaign-dir`. Scratch chunks default to
`~/.content-pipeline/scratch/`; pass `--scratch-dir <dir>` to override it.
`--from` must resolve inside the scratch folder.

Run the bundled tests:

```bash
node --test "<skill>/scripts/tests/"
```

## Output locations

| Artifact | Path |
|----------|------|
| Editorial Roadmap | `{campaign}/06-content-pipeline/02-plan/editorial-roadmap.md` |
| SiteSwarm tag taxonomy | `{campaign}/06-content-pipeline/02-plan/siteswarm-tag-taxonomy.md` |
| Existing publish copy (synced only if already present) | `{campaign}/06-content-pipeline/04-publish/siteswarm-tag-taxonomy.md` |
| Scratch chunks (default) | `~/.content-pipeline/scratch/` |

The skill never writes outside `{campaign}/06-content-pipeline/02-plan/` except to
sync an existing `04-publish/siteswarm-tag-taxonomy.md`. It never creates
`04-publish/`.

## Companion skills

- `content-pipeline-init`: orchestrator that calls these scripts from its
  roadmap and taxonomy steps. It resolves this skill at the sibling path
  `../editorial-roadmap-taxonomy/scripts/editorial-roadmap.mjs` and stops if the
  sibling folder is missing.
- `content-pipeline-photo-library`: classifies images against the taxonomy this
  skill writes.
- `content-pipeline-run`: writes posts for the roadmap slots. It reads
  `editorial-roadmap.md` and the taxonomy.
- Companion research skills that fill `01-resources/`: `business-dossier`,
  `dataforseo-onpage-crawl`, `dataforseo-paa-queries`,
  `dataforseo-fanout-queries`, `product-documentation`, `customer-research`, and
  Content Maxima.

## Attribution

Packaged for Semantic Mastery Mastermind by Bradley Benner.

## Support

Questions about this skill: ask inside Semantic Mastery Mastermind (Bradley Benner).
