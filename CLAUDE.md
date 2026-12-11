# CLAUDE.md — joel-vazquez-lopez.github.io

Guidance for AI assistants and collaborators working on this repository.
See also `AGENTS.md` (Astro dev-server conventions and documentation links).

## Vision

A long-term personal academic and research website for **Joel Vázquez López**, hosted on GitHub Pages.

The site is a **living, interconnected map** of research, projects, publications, knowledge and future
directions. Its central visual feature is an animated, interactive, Obsidian-inspired knowledge graph that will
eventually represent real connections between research projects and selected, explicitly approved notes.

It must not look like a generic developer portfolio or academic template. It should feel like a serious AI
research laboratory, presented with the care of modern editorial design.

## Permanent design principles

- Minimalist, sophisticated, memorable and research-oriented.
- Strong typography, generous negative space, deliberate hierarchy.
- Dark mode: near-black backgrounds (`#0c0b0a`) with warm off-white text (`#ece6dc`). Light mode: warm paper.
- Serif display type (**Newsreader**) + modern sans body (**Geist**) + mono labels (**Geist Mono**).
- Restrained violet, blue, teal and amber accents, used mostly in the graph and small marks.
- Subtle, meaningful motion only. No distracting animation.
- **Never**: excessive gradients, glassmorphism/backdrop blur, generic tech illustrations, skill bars,
  decorative filler.
- Fully responsive and accessible (WCAG AA contrast, keyboard access, visible focus, skip link).
- Respect `prefers-reduced-motion` everywhere (CSS and Canvas).
- Readability and performance first.

## Privacy and integrity requirements (non-negotiable)

- **Never access, copy, commit or publish an entire private Obsidian vault.** The future integration exports
  only nodes and edges that were **explicitly approved** for publication (an allowlist, not a denylist).
- **Do not invent** academic achievements, publications, affiliations, results, titles or personal details.
  `src/content/profile.yaml` contains only confirmed facts supplied by the owner.
- Placeholder content must be visibly marked (`illustrative: true` in data, visible notices in the UI) and
  never reaches a production build (the illustrative graph is dev-only; `check:privacy` fails if it leaks).
- No external credentials, secrets, analytics or third-party runtime requests. Fonts are self-hosted at
  build time by Astro's Fonts API.
- No pushing commits or remote deployment without the owner's explicit approval.

## Architecture

Static Astro site (`output: 'static'`), TypeScript strict, D3 (force simulation only) + Canvas 2D.

Three separated layers:

| Layer        | Location                         | Notes                                                     |
| ------------ | -------------------------------- | --------------------------------------------------------- |
| Content      | `src/content/` + `src/content.config.ts`, `src/lib/content.ts` | `profile.yaml` (singleton) + `publications`, `research`, `projects` Markdown collections sharing one schema. Linked to the graph by `graphNode`/`related`/`topics`. |
| Release      | `tools/release/`, `.github/workflows/deploy.yml` | Link check, privacy check, synthetic-content site test; `npm run release:build` gates deployment. |
| Extraction   | `tools/obsidian/`                | Local-only, read-only vault pipeline. Never imported by the site. |
| Network sources | `src/data/graph/sources/`, `src/lib/graph/sources.ts`, `tools/network/` | Public knowledge layer: `collected.json` (public GitHub/HF/YouTube metadata), `knowledge.json` (curated groups with `basis`), `decisions.json` (include/exclude; absent = pending, never published), `layout.json` (stored positions/communities). `mergeLayer` dedupes (sameAs → id → unique identity URL → label). Commands: `network:collect`, `network:review` (loopback studio), `network:layout`; `check:network` gates the release. Never record decisions on the owner's behalf without their instruction. |
| Graph data   | `src/data/graph/`                | `index.ts` is the single entry point: `public-graph.json` (exported) merged with nodes derived from published content; `illustrative.ts` only in `astro dev`. `graphAvailable` gates every graph feature in production. |
| Graph model  | `src/lib/graph/types.ts`, `prepare.ts` | Types + build-time validation (ids, dangling edges, `visibility: 'public'`, categories, sections). |
| Layout       | `src/lib/graph/layout.ts`, `labels.ts` | Shared force layout, fitting and label placement; also inlined into the private preview. |
| Presentation | `src/lib/graph/presets.ts`, `renderer.ts`, `src/components/`, `src/layouts/`, `src/styles/` | Presets per context (ambient/explorer/backdrop/preview); renderer is framework-free and reads colours from CSS variables. |
| Sections     | `src/config/sections.ts`, `src/lib/navigation.ts` | One list drives navigation, section pages and graph lenses; a section exists only when it has content. |

### Graph data model

- `GraphNode`: `id` (kebab-case, used in `/graph#id`), `label`, `kind`
  (`project | publication | concept | method | repository | direction | note`), optional `summary`, `url`,
  `tags`, `status`, `weight` (1–5, topology-derived: size), `prominence` (0–3, manual: label priority only),
  `position` (stored layout for stability), `links` (typed: page, paper, pdf, doi, github, dataset, demo, notebook,
  youtube, slides, documentation, website…; validated as safe URLs), `statusLabel`, required `visibility: 'public'`, `source`
  (`illustrative | manual | obsidian`).
- `categories` (several; first is primary and sets the colour) and `sections`
  (`research | publications | projects | knowledge | education | personal`; defaulted from kind/source; `about`
  and `cv` are accepted aliases) are separate from
  `kind`, from topology `community`, from `status` and from edge `relation`. Keep these concepts distinct.
- `GraphEdge`: `source`, `target`, typed `relation` (`builds-on | uses-method | explores | implements |
  published-as | cites | leads-to | related-to`), optional `strength` (0–1) and `label`.
- `GraphDataset`: `{ meta, nodes, edges }`; `meta.illustrative` drives the visible notices.
- `prepareGraph()` fails the build on malformed/duplicate ids and drops non-public nodes and dangling edges.

### Obsidian integration (Phases 2–5: implemented)

Full workflow: `docs/obsidian-integration.md`. In short:

- `tools/obsidian/` is a local, read-only pipeline run with Node's native TypeScript support (no build step).
  - Extraction: `lib/scan.ts`, `lib/parse.ts`, `lib/graph.ts`.
  - Analysis: `lib/analysis.ts` (PageRank, components, Louvain).
  - Public selection: `lib/public.ts`.
- Commands:
  - `npm run obsidian:inventory`: aggregate statistics only.
  - `npm run obsidian:preview`: private HTML preview, written outside the repo.
  - `npm run obsidian:export`: writes `src/data/graph/public-graph.json`.
- The vault path comes only from `--vault` or `OBSIDIAN_VAULT`. Never hard-code or commit it.
- Approval is explicit and preferably recorded in the external approval manifest
  (`~/.config/obsidian-site/approvals.json`, written by `npm run obsidian:review`, a loopback-only, token-protected
  local studio). `site-publish: true` in frontmatter and a legacy allowlist also work; `site-publish: false` in
  a note always wins. Never pre-approve, bulk-approve or write the manifest on the owner's behalf: decisions are
  theirs.
- Unresolved link targets may be published only when approved individually in the manifest.
- Do not read the real vault's titles or content into the conversation. Aggregate commands (`inventory`) and
  count-only checks are fine.
- The public JSON contains only approved fields. There are no edges to unapproved notes and none inferred
  through them. Weights and communities are computed on the public subgraph only. A leak check blocks writing.
- Categories and colours: `src/data/graph/categories.json`. Curated papers, repositories, projects and
  directions: `src/data/graph/curated.json` (real items only).
- The site build never reads the vault. It uses `public-graph.json` if present, otherwise the illustrative
  fallback.
- Unresolved link targets are kept in the private in-memory model (for the preview's optional ghost layer and
  aggregate inventory counts) and are never exported.
- Never write private artefacts (preview HTML, allowlists, inventories with names) inside the repo. Never test
  with the real vault in CI. Tests use a synthetic vault in the OS temp directory (`npm test`).

### Renderer (`src/lib/graph/renderer.ts`)

- Configured by a `PresentationPreset` (`presets.ts`); never add per-page special cases to the renderer.
- Starts from stored `position`s when present (stable across exports); the homepage preset has a `quiet` zone
  so the full-bleed graph never compromises the headline's readability.
- World coordinates + view transform: auto-fit that follows the layout until the user zooms/pans; zoom, pan,
  pinch, `fit()`, `zoomBy()`, `resetLayout()`, `centreOn(id)`.
- Labels: importance-ranked budget that grows with zoom, collision-free placement (`labels.ts`); hovered,
  selected and neighbour labels always shown.
- Lenses: `setLens({section}|{category}|{ids}|null)` animates emphasis; a lens matching nothing is ignored.
  Pages and nav use the document-level `kg:lens` event; the explorer reads `?section=`/`?category=` and `#id`.
- D3 force simulation ticked manually from `requestAnimationFrame`, with a small alpha floor and a
  low-frequency per-node "wander" force for organic drift; pointer gently parts nearby nodes.
- Hover highlights a node's neighbourhood; occasional pulses travel along edges.
- Pauses when off-screen (IntersectionObserver) or the tab is hidden.
- Reduced motion: layout precomputed, drawn statically, redrawn only on interaction/resize/theme change.
- Theme-aware via CSS custom properties (`--graph-*`); re-reads them when `data-theme` changes.
- `KnowledgeGraph.astro` mounts it and emits `graph:hover`, `graph:select`, `graph:ready` DOM events.

### Theming

`html[data-theme]` is set before first paint by an inline script in `BaseLayout.astro`
(stored choice → OS preference → dark). `ThemeToggle.astro` flips and persists it in `localStorage('theme')`.
All colours are tokens in `src/styles/tokens.css`.

## Conventions

- Components: one responsibility, scoped `<style>`, tokens only (no hard-coded colours outside `tokens.css`
  and the favicon).
- Client scripts: plain TypeScript in Astro `<script>` tags; no UI framework unless clearly justified.
- Avoid new dependencies; justify any addition in the PR/commit message.
- British spelling in UI copy and comments (e.g. "colour", "visualisation").
- Empty sections are not rendered: no placeholders in production. A section page is generated only when it has
  content (`src/lib/navigation.ts`); homepage sections disappear when empty. Dev-only hints (`DevChecklist`) are
  allowed because they never reach the build.
- Content lives in `src/content` (see `docs/content.md`); components never hold personal facts.
- Before finishing work: `npm run release:build` (type check, all tests, build, link check, privacy check) must pass.

## Commands

```sh
npm install
npx astro dev --background   # dev server (see AGENTS.md); astro dev stop|status|logs
npx astro check              # type check (Astro + TS)
npm run build                # static build into dist/
npm run preview              # serve dist/ locally
npm test                     # pipeline tests (synthetic vault) + site test (synthetic content)
npm run release:build        # every release gate, as run by the deploy workflow
npm run check:links:external # also fetch external links
npm run obsidian:inventory -- --vault <path>   # see docs/obsidian-integration.md
npm run network:collect -- --github <user> --huggingface <user>   # refresh public candidates
npm run network:review       # local studio: include/exclude candidate groups
npm run network:layout       # store positions for new nodes (stable map)
```

## Deployment

GitHub Pages user site (`https://joel-vazquez-lopez.github.io`, no `base` path), deployed by
`.github/workflows/deploy.yml` (official `withastro/action`) on push to `main`, after `npm run release:build`.
Nothing is pushed or deployed without the owner's explicit approval. See `RELEASE_CHECKLIST.md`.
