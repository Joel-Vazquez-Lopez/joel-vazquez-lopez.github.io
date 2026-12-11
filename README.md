# joel-vazquez-lopez.github.io

Personal academic website of Joel Vázquez López: biography, research, publications and code, with an
interactive knowledge network connecting them.

Built with [Astro](https://astro.build), TypeScript, D3 (force simulation) and Canvas. Static output for
GitHub Pages.

## Development

```sh
npm install
npm run dev        # http://localhost:4321
npx astro check    # type check
npm run build      # build to dist/
npm run preview    # preview the build
npm test           # pipeline tests (synthetic vault) + site test (synthetic content)
npm run release:build   # all release gates: check, tests, build, links, privacy
```

## Editing content

Everything personal lives in `src/content/` (profile, publications, research, projects, images). See
[`docs/content.md`](docs/content.md). Release status: [`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md).

## Obsidian graph

The knowledge graph comes from explicitly approved notes in a local Obsidian vault. The vault is never copied
into this repository. See [`docs/obsidian-integration.md`](docs/obsidian-integration.md).

```sh
npm run obsidian:inventory -- --vault <path>   # aggregate stats only
npm run obsidian:preview   -- --vault <path> --open   # private preview, outside the repo
npm run obsidian:review    -- --vault <path>   # private local curation studio: decide what is public
npm run obsidian:export    -- --vault <path>   # writes src/data/graph/public-graph.json
```

## Structure

```text
src/
├── components/        UI components (header, footer, entries, homepage sections, graph wrapper…)
├── config/site.ts     Site URL and technical settings
├── content/           profile.yaml + publications / research / projects (Markdown) + media
├── data/graph/        Public graph data, categories, curated items — index.ts is the entry point
├── layouts/           BaseLayout
├── config/sections.ts Sections: navigation, section pages and graph lenses from one list
├── lib/graph/         Graph types, validation, shared layout + labels, presets, Canvas renderer
├── pages/             Routes
└── styles/            Design tokens and global styles
tools/obsidian/       Local, read-only Obsidian extraction, preview and export tools
tools/release/        Link check, privacy check and synthetic-content site test
docs/                 Workflow documentation
```

> Without approved graph data or enough published content, production hides the knowledge network entirely;
> only `npm run dev` shows the labelled illustrative placeholder graph.

See `CLAUDE.md` for the project vision, architecture, privacy requirements and design principles.
