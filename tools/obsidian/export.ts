/**
 * Public export: writes ONLY explicitly approved notes and the genuine links
 * between them (plus curated research items) to src/data/graph/public-graph.json.
 *
 *   npm run obsidian:export -- --vault ~/path/to/vault [--dry-run]
 *                              [--manifest <approvals.json>] [--out <file>]
 *
 * Approvals come from the external manifest written by `obsidian:review`
 * (default ~/.config/obsidian-site/approvals.json), from site-* frontmatter,
 * or from a legacy allowlist file.
 *
 * Review the printed report and `git diff` before committing the JSON.
 */
import { existsSync, readFileSync } from 'node:fs';
import { writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { REPO_ROOT, UsageError, assertOutsideRepo, assertOutsideVault, loadVault, parseCommonArgs, run } from './lib/cli.ts';
import { buildPublicGraph, type CategoriesFile, type CuratedFile } from './lib/public.ts';
import { defaultManifestPath, loadManifest } from './lib/manifest.ts';
import type { GraphDataset } from '../../src/lib/graph/types.ts';

const USAGE = `Usage: npm run obsidian:export -- --vault <path> [options]

Options
  --dry-run              Print the report without writing anything
  --manifest <file>      Approval manifest from "npm run obsidian:review"
                         (default: $OBSIDIAN_MANIFEST or ~/.config/obsidian-site/approvals.json).
                         Must live outside the repository and the vault.
  --allowlist <file>     Text file of vault-relative note paths to approve (one per line).
                         Must live outside the repository.
  --out <file>           Output JSON (default: src/data/graph/public-graph.json)
  --exclude <folder>     Vault-relative folder to skip entirely (repeatable)

A note is exported only if approved: "publish": true in the manifest,
frontmatter "site-publish: true", or listed in the allowlist.
"site-publish: false" in the note always excludes it. Unresolved link targets
are exported only when approved individually in the manifest.`;

const DEFAULT_OUT = path.join(REPO_ROOT, 'src/data/graph/public-graph.json');

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

function readAllowlist(file: string): Set<string> {
  assertOutsideRepo(file);
  return new Set(
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.replace(/#.*$/, '').trim().replace(/^\/+/, '').toLowerCase())
      .filter(Boolean),
  );
}

if (import.meta.main) {
  run(async () => {
    const { vault, exclude, values } = parseCommonArgs({
      'dry-run': { type: 'boolean' },
      allowlist: { type: 'string' },
      manifest: { type: 'string' },
      out: { type: 'string' },
    });
    const out = path.resolve((values.out as string | undefined) ?? DEFAULT_OUT);
    assertOutsideVault(out, vault);
    if (!out.endsWith('.json')) throw new UsageError('--out must be a .json file.');

    const categories = readJson<CategoriesFile>(path.join(REPO_ROOT, 'src/data/graph/categories.json'));
    const curated = readJson<CuratedFile>(path.join(REPO_ROOT, 'src/data/graph/curated.json'));
    const allowlist = values.allowlist ? readAllowlist(path.resolve(values.allowlist as string)) : undefined;
    const manifestPath = path.resolve((values.manifest as string | undefined) ?? defaultManifestPath());
    assertOutsideRepo(manifestPath);
    assertOutsideVault(manifestPath, vault);
    const manifest = loadManifest(manifestPath);
    // The previous export keeps positions stable and records what changed.
    const previous = existsSync(out) ? readJson<GraphDataset>(out) : undefined;

    const graph = await loadVault(vault, exclude);
    const result = buildPublicGraph(graph, {
      categories,
      curated,
      manifest,
      ...(previous ? { previous } : {}),
      ...(allowlist ? { allowlist } : {}),
    });
    const { dataset } = result;

    console.log('Public graph export');
    console.log(`  vault notes scanned ........ ${graph.notes.length}`);
    const via = (v: string) => result.approved.filter((a) => a.via === v && a.unresolved === undefined).length;
    console.log(`  manifest ................... ${existsSync(manifestPath) ? manifestPath : '(none yet — run npm run obsidian:review)'}`);
    console.log(`  approved notes ............. ${result.approved.filter((a) => a.unresolved === undefined).length}` +
      (result.approved.length ? ` (manifest ${via('manifest')}, frontmatter ${via('frontmatter')}, allowlist ${via('allowlist')})` : ''));
    console.log(`  approved unresolved targets  ${result.approved.filter((a) => a.unresolved !== undefined).length}`);
    console.log(`  curated nodes .............. ${curated.nodes.length}`);
    console.log(`  public nodes / edges ....... ${dataset.nodes.length} / ${dataset.edges.length}`);
    console.log(`  public communities ......... ${dataset.meta.communities ?? 0}`);
    if (dataset.meta.snapshot) {
      console.log(`  since ${dataset.meta.snapshot.previous} ....... +${dataset.meta.snapshot.added.length} / −${dataset.meta.snapshot.removed.length} nodes`);
    }

    if (result.approved.length) {
      console.log('\nApproved notes (public id ← public title):');
      for (const a of [...result.approved].sort((x, y) => x.id.localeCompare(y.id))) {
        console.log(`  ${a.id} ← "${a.title}"${a.titleFromFilename ? '  (title = note name; edit it in the review)' : ''}`);
      }
    }
    if (result.warnings.length) {
      console.log('\nWarnings:');
      result.warnings.forEach((w) => console.log(`  • ${w}`));
    }
    if (result.errors.length) {
      console.error('\nErrors (nothing written):');
      result.errors.forEach((e) => console.error(`  ✗ ${e}`));
      process.exitCode = 1;
      return;
    }
    if (dataset.nodes.length === 0) {
      console.log('\nNo approved notes or curated nodes: nothing to write. The site keeps its current data.');
      return;
    }
    if (values['dry-run']) {
      console.log('\nDry run: nothing written.');
      return;
    }

    await mkdir(path.dirname(out), { recursive: true });
    const tmp = `${out}.tmp-${process.pid}`;
    await writeFile(tmp, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');
    await rename(tmp, out);
    console.log(`\nWrote ${path.relative(process.cwd(), out) || out}`);
    console.log('Review it (git diff) before committing. It contains only the public data listed above.');
  }, USAGE);
}
