# Editing the website's content

All personal content is plain text in `src/content/`. You never need to edit an Astro component.

```text
src/content/
├── profile.yaml          who you are: bio, interests, links, education, experience, teaching, service
├── publications/*.md     one file per paper
├── research/*.md         one file per research line (ongoing, planned, complete)
├── projects/*.md         one file per software project / tool
├── media/                portrait, figures, project images (referenced by file name)
└── */_template.md        templates — files starting with "_" are never published
public/
├── cv.pdf                optional CV, linked as /cv.pdf from profile.yaml
└── papers/*.pdf          optional PDFs, linked as /papers/<name>.pdf
```

## Workflow

```sh
npm run dev               # http://localhost:4321 — edits appear immediately
```

1. Copy a `_template.md`, rename it (the file name becomes the URL: `publications/my-paper-2026.md` →
   `/publications/my-paper-2026`), fill in the fields you have and delete the rest.
2. Keep `draft: true` while writing: drafts show in `npm run dev` with a "Draft" badge and are excluded from the
   production build (`check:privacy` fails the release if a draft title ever appears in it).
3. In dev, the homepage shows a dashed "Dev only" box listing what `profile.yaml` does not provide yet. It never
   appears in production.
4. Before committing: `npm run release:build`.

## Rules the site follows

- Every field except `title` is optional and only rendered when present. No empty heading, placeholder or
  button without a real destination is ever shown.
- A section (Research, Publications, Projects, CV, Network) and its navigation item exist only when they have
  content. Homepage sections disappear when empty.
- An entry gets its own page only when its Markdown body (the detailed description) is non-empty; otherwise its
  title is plain text and its links are shown in the list.
- Publication status: `published`, `accepted`, `under-review`, `preprint`, `in-preparation`. The Publications
  page groups them under Published / Accepted / Preprints and under review / In preparation, and each entry also
  carries a status mark. Research lines use `ongoing`, `planned`, `complete`; projects `active`, `maintained`,
  `prototype`, `complete`, `coursework`, `archived`. The Projects page groups them under Active / Prototypes and
  hackathons / Completed / Coursework archive (coursework entries are shown compactly).
- Profile links: `email`, `cv`, `aclAnthology`, `github`, `huggingface`, `linkedin`, `youtube`, `scholar`, `orcid`,
  `semanticScholar`, `dblp`, `bluesky`, `mastodon`, `x`. `teaching` entries may carry their own `links`
  (label + URL); they appear on the homepage under "Teaching and educational resources" and on the CV page.
- The portrait in `media/` is a 660 px square crop. The full-resolution original is kept locally in `originals/` (git-ignored, never published).
- `featured: true` puts an entry on the homepage (otherwise the most recent ones are shown).
- Your own name is emphasised in author lists; add other spellings under `authorNames` in `profile.yaml`.
- Links must be `https://…` URLs or site paths starting with `/`. Invalid values fail the build with a message.

## Knowledge network

Published entries become nodes automatically: each `topics` item is a concept node (reusing an approved
Obsidian node with the same label), `related` links to other node ids, and `graphNode` attaches the entry to an
existing approved node instead of creating a new one. Approved Obsidian notes come from
`npm run obsidian:export` — see [`obsidian-integration.md`](obsidian-integration.md). The network (nav item,
homepage section and `/graph`) only appears once it has at least 4 nodes and 3 connections.

### Public knowledge layer (repositories, datasets, demos, concepts)

Beyond site entries and Obsidian notes, the network can include public items that you approve in groups. They
live in `src/data/graph/sources/` (all public and committable):

| File | What it holds | Written by |
| ---- | ------------- | ---------- |
| `collected.json` | Public GitHub repositories (no forks or private repos), Hugging Face datasets, Spaces and models, YouTube videos. Public metadata only. | `npm run network:collect -- --github <user> --huggingface <user> [--youtube <channel id>]` |
| `knowledge.json` | Curated groups of concepts, methods, technologies, lessons, events and interests, each with its sources (`basis`). Edges carry a typed `relation`. | By hand (or with an assistant); never invent items or relationships. |
| `decisions.json` | `include` / `exclude` per candidate id. **Absent = pending = never published.** | `npm run network:review` |
| `layout.json` | Stored positions, communities and weights, so the map stays stable between builds. | `npm run network:layout` |

To grow the network:

1. `npm run network:collect …` — prints the new items as "pending review".
2. `npm run network:review` — a local studio (127.0.0.1 only, one-time token). Include or exclude whole groups
   with one click, or override single items. "Same entity as …" marks items that merge into an existing node.
3. `npm run network:layout` — places new nodes beside their neighbours; existing nodes keep their positions.
4. `npm run release:build` — `check:network` fails if a pending or excluded candidate reaches `dist/`.

Merging: a candidate becomes part of an existing node when `sameAs` says so, it has the same id, it shares a
repository / demo / website / paper URL that belongs to only one node, or it has the same label. A dataset
link that points at another node creates a "uses dataset" connection. Groups marked `enrichOnly` only add
descriptions to existing nodes.

Typed links: entries' `links` become typed node links (Page, Paper, PDF, DOI, GitHub, Dataset, Demo, Notebook,
YouTube, Slides, Documentation, Website). The first available of Page → Paper → Demo → GitHub … opens on
double-click or Enter in the explorer.
