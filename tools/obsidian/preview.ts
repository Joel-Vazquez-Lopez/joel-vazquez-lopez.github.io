/**
 * PRIVATE preview: writes a single self-contained HTML file OUTSIDE the
 * repository so you can explore your whole vault graph locally and decide
 * what to publish. The file contains note titles, folders and tags (never
 * note bodies) and makes no network requests (D3 is inlined from
 * node_modules). It is created with owner-only permissions.
 *
 *   npm run obsidian:preview -- --vault ~/path/to/vault [--out <file>] [--open]
 *
 * Default location: ~/.cache/obsidian-graph-preview/index.html
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, analyse, assertOutsideRepo, assertOutsideVault, loadVault, parseCommonArgs, run, vaultEdges } from './lib/cli.ts';
import { APPROVAL_KEYS, buildPublicGraph, type CategoriesFile, type CuratedFile } from './lib/public.ts';

const USAGE = `Usage: npm run obsidian:preview -- --vault <path> [--out <file.html>] [--open] [--exclude <folder>]

Builds a private, offline HTML preview of the full vault graph outside the
repository (default ~/.cache/obsidian-graph-preview/index.html).`;

const DEFAULT_OUT = path.join(os.homedir(), '.cache', 'obsidian-graph-preview', 'index.html');

/**
 * Inline a shared website module (layout.ts / labels.ts) into the offline
 * preview: strip types, map `import … from 'd3'` to the inlined global, and
 * expose the exports on a namespace object. The preview therefore uses exactly
 * the same layout and label logic as the website.
 */
export function inlineModule(file: string, namespace: string): string {
  let code = stripTypeScriptTypes(readFileSync(file, 'utf8'), { mode: 'strip' });
  code = code.replace(/import\s*\{([^}]*)\}\s*from\s*'d3';?/g, (_, names: string) => {
    const list = names.split(',').map((n) => n.trim()).filter((n) => n && !n.startsWith('type '));
    return `const { ${list.join(', ')} } = d3;`;
  });
  if (/^\s*import\s/m.test(code)) throw new Error(`${path.basename(file)} has imports that cannot be inlined.`);
  const names = [...code.matchAll(/^export\s+(?:function|const)\s+(\w+)/gm)].map((m) => m[1]);
  code = code.replace(/^export\s+/gm, '');
  return `window.${namespace} = (() => {\n${code}\nreturn { ${names.join(', ')} };\n})();`;
}

/** Make embedded JSON safe inside a <script> element. */
export const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');

if (import.meta.main) {
  run(async () => {
    const { vault, exclude, values } = parseCommonArgs({ out: { type: 'string' }, open: { type: 'boolean' } });
    const out = path.resolve(((values.out as string | undefined) ?? DEFAULT_OUT).replace(/^~(?=\/)/, os.homedir()));
    assertOutsideRepo(out);
    assertOutsideVault(out, vault);

    const graph = await loadVault(vault, exclude);
    const a = analyse(graph.notes.length, vaultEdges(graph));
    const categories = JSON.parse(readFileSync(path.join(REPO_ROOT, 'src/data/graph/categories.json'), 'utf8')) as CategoriesFile;
    const curated = JSON.parse(readFileSync(path.join(REPO_ROOT, 'src/data/graph/curated.json'), 'utf8')) as CuratedFile;
    const pub = buildPublicGraph(graph, { categories, curated });
    const approvedId = new Map(pub.approved.map((x) => [x.index, x.id]));

    const data = {
      generated: new Date().toISOString(),
      stats: {
        notes: graph.notes.length,
        edges: graph.edges.length,
        components: a.componentSizes.length,
        communities: a.communitySizes.length,
        modularity: Math.round(a.modularity * 1000) / 1000,
        unresolved: graph.stats.unresolvedLinkOccurrences,
        unresolvedTargets: graph.unresolved.length,
      },
      notes: graph.notes.map((n) => ({
        t: n.title,
        p: n.path,
        f: n.folder,
        g: n.tags,
        al: n.aliases,
        w: n.wordCount,
        i: a.inDegree[n.index],
        o: a.outDegree[n.index],
        d: a.degree[n.index],
        pr: a.pagerank[n.index],
        c: a.community[n.index],
        k: a.component[n.index],
        pub: approvedId.get(n.index) ?? null,
        site: Object.fromEntries(Object.entries(n.frontmatter).filter(([key]) => APPROVAL_KEYS.has(key))),
      })),
      edges: graph.edges.map((e) => [e.source, e.target]),
      // Unresolved link targets: only the label as written and which notes reference it. PRIVATE.
      unresolved: graph.unresolved.map((u) => ({ t: u.label, s: [...u.sources.keys()] })),
      public: { nodes: pub.dataset.nodes, edges: pub.dataset.edges, errors: pub.errors, warnings: pub.warnings },
    };

    const dir = path.join(path.dirname(new URL(import.meta.url).pathname), 'preview');
    const d3 = readFileSync(path.join(REPO_ROOT, 'node_modules/d3/dist/d3.min.js'), 'utf8');
    const html = readFileSync(path.join(dir, 'template.html'), 'utf8')
      .replace('/*__CSS__*/', () => readFileSync(path.join(dir, 'viewer.css'), 'utf8'))
      .replace('/*__D3__*/', () => d3)
      .replace('/*__SHARED__*/', () =>
        [
          inlineModule(path.join(REPO_ROOT, 'src/lib/graph/layout.ts'), 'GraphLayout'),
          inlineModule(path.join(REPO_ROOT, 'src/lib/graph/labels.ts'), 'GraphLabels'),
        ].join('\n'),
      )
      .replace('/*__DATA__*/', () => `window.__VAULT__ = ${safeJson(data)};`)
      .replace('/*__VIEWER__*/', () => readFileSync(path.join(dir, 'viewer.js'), 'utf8'));

    await mkdir(path.dirname(out), { recursive: true, mode: 0o700 });
    await writeFile(out, html, { encoding: 'utf8', mode: 0o600 });
    await chmod(out, 0o600);

    console.log(`Private preview written (${graph.notes.length} notes, ${graph.edges.length} links).`);
    console.log(`Open: ${pathToFileURL(out).href}`);
    console.log('This file contains private note titles: keep it outside the repository; delete it when done.');
    if (values.open) {
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
      execFile(opener, [out], () => {});
    }
  }, USAGE);
}
