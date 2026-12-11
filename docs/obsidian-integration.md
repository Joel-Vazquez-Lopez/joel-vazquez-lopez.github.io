# Obsidian integration

The website's graph is built from your Obsidian vault in separate stages. Only the export produces anything
that enters the repository.

```
 vault (local, read-only)
   │
   ├─ inventory ─→ aggregate statistics in your terminal              (nothing written)
   ├─ preview ───→ ~/.cache/obsidian-graph-preview/index.html          (PRIVATE, outside the repo)
   ├─ review ────→ ~/.config/obsidian-site/approvals.json              (PRIVATE manifest: your decisions)
   └─ export ────→ src/data/graph/public-graph.json                    (PUBLIC, reviewed, then committed by you)
                      │
                      └─ Astro build → homepage background, section pages, /graph
```

Typical cycle:

```sh
npm run obsidian:review -- --vault "$OBSIDIAN_VAULT"   # decide, edit, save (opens a local page)
npm run obsidian:export -- --vault "$OBSIDIAN_VAULT"   # writes the public JSON from your decisions
git diff src/data/graph/public-graph.json              # review, then commit when you're happy
```

| Layer             | Code                                   | Sees private data? |
| ----------------- | -------------------------------------- | ------------------ |
| Extraction        | `tools/obsidian/lib/{scan,parse,graph}.ts` | yes, in memory only |
| Analysis          | `tools/obsidian/lib/analysis.ts`       | yes, in memory only |
| Curation studio   | `tools/obsidian/review.ts`, `review/`  | yes, locally (titles, links; never bodies) |
| Approval manifest | `tools/obsidian/lib/manifest.ts`       | private file outside repo and vault |
| Public selection  | `tools/obsidian/lib/public.ts`         | reads it, outputs only approved data |
| Stable layout     | `tools/obsidian/lib/positions.ts`      | no (public subgraph only) |
| Preparation       | `src/lib/graph/prepare.ts`             | no (public JSON only) |
| Rendering         | `src/lib/graph/renderer.ts`            | no |

## Supplying the vault path

Give the path on each run, or set it in your shell. It is never stored in the repository.

```sh
export OBSIDIAN_VAULT="$HOME/path/to/vault"   # or pass --vault <path> to each command
```

Optional: skip whole folders with `--exclude "Journal" --exclude "Private"` (repeatable), or
`OBSIDIAN_EXCLUDE="Journal,Private"`. Excluded folders are never read.

## 1. Inventory: aggregate statistics only

```sh
npm run obsidian:inventory -- --vault "$OBSIDIAN_VAULT"        # add --json for machine-readable output
```

The inventory reports counts and distributions: notes, folders (count and depth only), links (resolved,
unresolved, embeds, aliases), degree statistics, isolated notes, connected components, Louvain communities and
modularity, PageRank concentration, and frontmatter and tag usage counts. It never prints a note title, path,
folder name, tag, frontmatter key or any content, and it writes nothing. You can safely paste its output into a
conversation or an issue.

The **Obsidian graph fidelity** block explains why Obsidian's own graph view can show more nodes than you have
notes. With "Existing files only" turned off, Obsidian draws every **unresolved link target** (a `[[link]]` to a
note that doesn't exist yet) as a node of its own, and optionally attachments and tags as well. The block reports
those targets, how many notes reference two or more of them, the note→target pairs, and the estimated node count
with and without them. For example, 52 notes plus 79 unresolved targets give Obsidian's 131 nodes. Only counts are
reported, never target names.

## 2. Private preview: inspect everything locally

```sh
npm run obsidian:preview -- --vault "$OBSIDIAN_VAULT" --open
```

This writes one self-contained HTML file to `~/.cache/obsidian-graph-preview/index.html`, with owner-only
permissions (`0600`). Use `--out <file.html>` to choose another location; the tool refuses any path inside this
repository or inside the vault.

- It contains note titles, paths, tags, aliases and topology metrics, but **no note bodies**.
- It works offline: D3 is inlined and a Content-Security-Policy blocks all network requests.
- It uses the website's own layout and label code (`src/lib/graph/layout.ts` and `labels.ts`, inlined when the
  file is generated), so what you see is laid out the way the site would lay it out.
- **Whole vault** view: the full graph, coloured by community, top-level folder, approval status or connected
  component.
  - The view fits itself to the screen. Use **+** / **−**, **Fit** (F) and **Reset** (R), the scroll wheel to
    zoom, and drag to pan or move notes.
  - Only the most important labels show at first. More appear as you zoom in, labels never overlap, and hovering
    highlights a note's neighbourhood and names it.
  - Search by title, alias or path. Click a note to see its backlinks, PageRank position and neighbours.
- **Unresolved links** (a checkbox, off by default) adds Obsidian's "ghost" nodes: link targets that match no
  note. They are drawn as small, hollow, dashed rings on dashed edges, so they cannot be mistaken for notes.
  Selecting one lists the notes that reference it. They exist only in this private preview: they are never
  exported and cannot be approved. To publish one, create the note and approve it.
- The **Candidates** list shows the most central notes that are not yet approved.
- Each note shows a ready-to-paste approval snippet.
- **Public export** view shows exactly what an export would publish right now, including the export check
  (errors and warnings).

Delete the file when you're done: `rm -rf ~/.cache/obsidian-graph-preview`.

## 3. Reviewing and approving: the curation studio

```sh
npm run obsidian:review -- --vault "$OBSIDIAN_VAULT"
```

This starts a small local server and opens a private page. It is reachable only at `127.0.0.1`, behind a random
one-time token, and rejects any other Host header. It reads the vault read-only, never sends note bodies to the
page, and writes exactly one file: the **approval manifest**, by default `~/.config/obsidian-site/approvals.json`.
Use `--manifest <file>` or `OBSIDIAN_MANIFEST` to keep it elsewhere; the manifest must be outside both the
repository and the vault. Your notes are never modified. Stop the server with Ctrl-C.

- **Left:** all 52 notes, sorted by centrality (hubs first), or the unresolved links. Filter by decision
  (undecided, approved, draft, private) and search titles, folders and tags.
- **Centre:** the whole vault, with approved items in warm white and drafts dashed. Switch to **Public result**
  to see exactly what the website would receive, laid out with the stored positions.
- **Right:** the decision for the selected item:
  - **Undecided / Publish / Keep private.** Nothing is ever approved for you. Choosing *Publish* pre-fills
    proposals (title, id, categories suggested from folder and tag names, and default aspects); every value is
    editable and shown before saving.
  - **Public title, id and description.** The id is frozen once published, so links and the node's position
    survive renames. The description is the only prose that is ever exported.
  - **Categories:** several are allowed; the first is primary and sets the colour.
  - **Aspects:** Research, Publications, Projects, Knowledge, Education & CV, Personal & creative (any
    combination). They decide which pages list the item and what lights up from the navigation.
  - **Professional prominence** (None, Noted, Featured, Headline): your manual judgement, separate from
    topology. It raises label priority and the homepage "From the map" ordering. Node *size* always comes from
    the real network structure.
  - **Connections:** every genuine link is listed. A link to an approved item is published unless you untick
    it, which stores a veto (`omitLinks`). Links to unapproved items are never published: "review" jumps to that
    item. You can also add explicit links to approved or curated ids.
  - **Unresolved links** (links to notes that don't exist yet) can be published individually, for example as
    open questions. They default to the *Future direction* category, drawn as an open ring, and connect only to
    approved notes that link to them.
- The **export check** recomputes as you edit: public node and connection counts, errors and warnings, using
  the same code as the real export. **Save decisions** (⌘S) writes the manifest atomically with owner-only
  permissions.

Manifest format (you can also edit it by hand):

```json
{
  "version": 1,
  "notes": {
    "Folder/Note.md": {
      "publish": true,
      "id": "representation-learning",
      "title": "Representation learning",
      "description": "One or two sentences you approve.",
      "categories": ["concept"],
      "sections": ["research", "knowledge"],
      "prominence": 2,
      "omitLinks": ["some-other-public-id"]
    }
  },
  "unresolved": { "Name as linked": { "publish": true, "title": "An open question" } }
}
```

Only `"publish": true` publishes. Entries without it are drafts; `"publish": false` records a "no".
`site-publish: false` in a note's own frontmatter still always wins.

## 4. Approving in frontmatter (alternative)

The manifest is the preferred route. Approval keys in a note's properties also work. If both exist for a note,
the reviewed manifest values take precedence.

A note is published only if you approve it explicitly. Add these to its frontmatter (Obsidian "Properties"):

```yaml
site-publish: true                 # required: the explicit approval
site-title: Representation learning # optional public title (default: the note's file name)
site-id: representation-learning    # optional stable URL id (default: slug of the title)
site-description: One or two sentences you approve for the public site.   # optional
site-category: concept              # optional: one key or a list from src/data/graph/categories.json (default: concept)
site-sections: [research, knowledge] # optional: site sections it belongs to (default derived from its kind)
site-url: https://example.org/…     # optional, https:// or a site path such as /projects/foo
site-tags: [machine-learning]       # optional public tags (vault tags are never exported)
site-links: [paper-2025-x]          # optional links to other public ids (curated papers, repos…)
site-builds-on: [other-public-id]   # optional typed links: site-<relation> for any relation below
```

- `site-publish: false` always excludes a note, even if it appears in an allowlist.
- **Categories and sections are separate ideas.** A note can have several categories (the first is primary
  and sets its colour and kind), for example `site-category: [publication, project]`. It can also appear in
  several site sections: `research`, `publications`, `projects`, `knowledge` and `about`.
  - Sections decide which section pages list the item and what lights up when a visitor hovers that section in
    the navigation.
  - If you omit `site-sections`, they come from the kind: publication → publications and research; project →
    projects and research; repository → projects; direction → research; an approved note → knowledge.
  - Topology communities (Louvain), status and relation types are separate again, and are never set by
    categories.
- **Allowlist alternative**, if you'd rather not edit notes: `--allowlist ~/private/approved.txt`, one
  vault-relative path per line (`#` starts a comment). The file must live outside the repository, because it
  contains private paths.
- **Typed relations:** `builds-on`, `uses-method`, `explores`, `implements`, `published-as`, `cites`,
  `leads-to` and `related-to`. They can be written as:
  - frontmatter link properties: `builds-on: "[[Other note]]"`, which become typed edges when both notes are
    approved;
  - `site-<relation>: [public-id, …]` entries.

  Ordinary body links (`[[…]]`, `![[…]]`, `[text](note.md)`) between two approved notes become `related-to`
  edges.

## 5. Export: the public graph

```sh
npm run obsidian:export -- --vault "$OBSIDIAN_VAULT" --dry-run   # report only, writes nothing
npm run obsidian:export -- --vault "$OBSIDIAN_VAULT"             # writes src/data/graph/public-graph.json
git diff src/data/graph/public-graph.json                        # review before committing
```

What the export guarantees:

- **Approved notes only.** Each node is built field by field: public id, title, categories, sections and kind, plus the
  optional approved description, URL and public tags. It also gets a topology weight from 1 to 5 and a community
  index.
- **No private data.** The output contains no paths, folders, file names (other than an approved note's own title),
  body text, timestamps, vault tags, aliases or other frontmatter.
- **Edges only between public nodes.** Links to or from unapproved notes, and links to unresolved targets, are
  dropped. No transitive edges are
  inferred through private notes, so hidden notes leave no trace in the structure.
- **Importance and communities come from the public subgraph,** so the weights don't encode the shape of the
  private vault.
- **A leak check** fails the export if any output string contains `.md`, an absolute path, a vault path or a
  nested folder path. It also warns when public text equals an unapproved note's title.
- **Errors block writing:** duplicate ids, unknown categories, malformed ids and unsafe URLs. The report names
  only approved notes, never unapproved ones.
- **Reviewable diffs:** the output is deterministic (sorted).
- **Stable positions.** The export computes the layout with the website's own force model and stores a
  `position` on each node.
  - On the next export, an unchanged set of nodes keeps its positions exactly.
  - When nodes are added or removed, existing nodes stay pinned while new ones settle next to their
    neighbours; then the map relaxes only slightly.
  - The map therefore keeps its shape over time, while communities and hubs can still evolve: weights and
    communities are recomputed on every export.
- **Snapshot lineage:** `meta.snapshot` records the previous export date and which public ids were added or
  removed. Commit each export to keep a history of approved snapshots.

Because edges are never inferred through private notes, approving scattered notes yields a sparse public
graph. Approve coherent clusters, or connect them explicitly with `site-links` and `site-<relation>`. The export
report lists any approved notes that ended up without public connections.

When no `public-graph.json` exists, the graph is built from the site's own published content (publications,
research and projects, linked through their topics). If that is too small to be meaningful, the production site
hides the network entirely (no nav item, no homepage section, no `/graph`); only `npm run dev` falls back to the
clearly labelled illustrative placeholder graph.

## Categories and colours

Edit `src/data/graph/categories.json`. Each category has a `label`, a semantic `kind` (`project`, `publication`,
`concept`, `method`, `repository`, `direction` or `note`; this controls shape, so directions are drawn as open
rings) and `color.dark` / `color.light`. Add your own (for example `neuroscience`) and assign it with
`site-category`. Then re-run the export.

## Curated research items

Papers, GitHub repositories, academic projects and future directions that are not Obsidian notes go in
`src/data/graph/curated.json`. Add only real, verified items:

```json
{
  "nodes": [
    { "id": "paper-2025-example", "label": "Paper title", "categories": ["publication", "project"],
      "sections": ["publications", "research", "projects"], "url": "https://doi.org/…" },
    { "id": "repo-example", "label": "example-repo", "category": "repository", "url": "https://github.com/…" },
    { "id": "direction-example", "label": "An open question", "category": "direction", "status": "planned" }
  ],
  "edges": [
    { "source": "paper-2025-example", "target": "representation-learning", "relation": "explores" },
    { "source": "repo-example", "target": "paper-2025-example", "relation": "implements" }
  ]
}
```

`category` (one) or `categories` (several, the first primary) and an optional `sections` list work as for
notes. Edges may reference approved notes by their public id. Re-run the export after editing; curated items are
merged and analysed together with the approved notes.

## Link resolution (matches Obsidian)

- `[[Name]]`, `[[Name|label]]`, `[[Name#Heading]]`, `[[Name^block]]`, embeds `![[…]]`.
- `[text](relative/path.md)`, including URL-encoded paths and `<angle brackets>`. External `https://` links are
  counted, never followed.
- Path-qualified links (`[[folder/Name]]`) resolve relative to the note, then from the vault root, then by
  suffix.
- Duplicate names resolve to a note in the same folder first, then the shortest path.
- Aliases from `aliases` / `alias` frontmatter.
- Attachments (images, PDFs and other files) are recognised but are not graph nodes.
- Links inside code blocks, inline code, `%% comments %%`, HTML comments and `$$ math $$` are ignored.
- The following are skipped: dot-folders (`.obsidian`, `.trash`, `.git`), `node_modules`, and symbolic links
  (never followed). If this repository sits inside the vault, it is skipped too.

## Safety rails

- The tools only read from the vault. They refuse output paths inside it, and refuse a vault located inside
  this repository.
- The private preview refuses to be written inside this repository. `.gitignore` also covers `.obsidian/`,
  `*.private.json`, `*.private.txt` and `obsidian-allowlist*.txt`.
- No network access: the tools and the preview make no requests, and vault content is never sent anywhere.
- Error messages replace quoted file-system paths with `<path>`.
- Tests: `npm test` runs the pipeline against a synthetic vault created in the system temp folder, including
  leak checks on the inventory and the export.

## How the site uses the graph

Adding a public item never requires changes to the renderer or the pages.

- **Merged with site content.** Every publication, research line and project in `src/content` is also a node,
  linked to its `topics` (which reuse an approved node with the same label) and to the ids in `related`. An
  entry whose `graphNode` matches an exported node is attached to it rather than duplicated.
- **One network, several perspectives.** Section pages (`/research`, `/projects`, `/cv`) list the approved
  nodes whose `sections` include them under "From the knowledge network", grouped by primary category, each with
  an **In the network** link (`/graph#id`). Nothing is listed when there is nothing approved.
- **Living background.** On wide screens, content pages show the same network faintly in the right margin (the
  `backdrop` preset), emphasising the page's own section. The homepage has a small framed preview (the `preview`
  preset) that links to the explorer. On the graph page the graph is the content.
- **Topology versus prominence.** `weight` (1–5, from PageRank on the public graph) sets node size: hubs are
  large, satellites small. `prominence` (0–3, set by you) only affects label priority, a subtle halo and the
  homepage's "From the map" list. They are never mixed.
- **Homepage.** The approved graph is a full-bleed, slowly drifting background.
  - A *quiet zone* behind the headline fades nodes and keeps labels out, so the text stays readable.
  - Labels are selective: prominent items first, then hubs.
  - Hovering a node lights its genuine neighbourhood.
  - Below the hero, "From the map" lists the most prominent and most central items. Written content in
    `src/content/research` replaces this list once it exists.
- **Graph-driven navigation.** Hovering or focusing a navigation item previews that section in any background
  graph: the matching nodes stay lit and the rest dim, while the structure stays visible. Leaving restores the
  page's own lens. Any script can do the same with
  `document.dispatchEvent(new CustomEvent('kg:lens', { detail: { section: 'projects' } }))`; a detail of `null`
  restores the full graph.
- **Deep links.**
  - `/graph?section=publications` and `/graph?category=method` open a filtered view. Several aspects combine:
    `/graph?section=projects,personal`.
  - `/graph#node-id` selects and centres a node.
  - They combine, for example `/graph?section=projects#project-b`.
  - The lens chips and **All** update the URL in place.
- **Explorer controls:** zoom +/−, **Fit**, **Reset** and keyboard shortcuts (+ − F R Esc).
- **Presets** in `src/lib/graph/presets.ts` (`ambient`, `explorer`, `backdrop`) control layout, fit region,
  label budget, motion and interaction for each context, separately from the renderer.
