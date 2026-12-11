/**
 * Local curation studio: review vault notes and unresolved link targets and
 * decide, item by item, what may be published, under which public title,
 * description, categories and aspects, with which prominence and connections.
 *
 *   npm run obsidian:review -- --vault ~/path/to/vault [--manifest <file>] [--port <n>] [--no-open]
 *
 * Privacy and safety:
 * - Serves on 127.0.0.1 only, behind a random one-time token, and rejects
 *   requests whose Host header is not the loopback address (DNS rebinding).
 * - Reads the vault read-only. Note bodies are never sent to the page.
 * - Writes exactly one file: the approval manifest, outside the repository
 *   and outside the vault (owner-only permissions, atomic replace).
 * - Approves nothing by itself: every "publish" decision is a click by you.
 * - The page has no external resources; a CSP allows only same-origin fetches.
 */
import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { REPO_ROOT, UsageError, analyse, assertOutsideRepo, assertOutsideVault, loadVault, parseCommonArgs, run, vaultEdges } from './lib/cli.ts';
import { buildPublicGraph, slugify, type CategoriesFile, type CuratedFile } from './lib/public.ts';
import { defaultManifestPath, loadManifest, normaliseManifest, saveManifest, type Manifest } from './lib/manifest.ts';
import { inlineModule, safeJson } from './preview.ts';
import { SECTION_KEYS, defaultSections, type GraphDataset } from '../../src/lib/graph/types.ts';
import type { VaultGraph } from './lib/types.ts';

const USAGE = `Usage: npm run obsidian:review -- --vault <path> [options]

Options
  --manifest <file>   Approval manifest to read and write
                      (default: $OBSIDIAN_MANIFEST or ~/.config/obsidian-site/approvals.json)
  --port <n>          Local port (default: a free port)
  --no-open           Do not open the browser
  --exclude <folder>  Vault-relative folder to skip entirely (repeatable)

Opens a private, local-only page. Decisions are saved to the manifest;
run "npm run obsidian:export" afterwards to update the public graph.`;

/** Suggest categories from folder names and tags (a proposal only; you decide). */
function suggestCategories(folder: string, tags: string[], categories: CategoriesFile): string[] {
  const words = [...folder.toLowerCase().split(/[\/\s_-]+/), ...tags.map((t) => t.toLowerCase().split('/')).flat()];
  const hits = new Set<string>();
  for (const [key, def] of Object.entries(categories.categories)) {
    const forms = [key, `${key}s`, def.label.toLowerCase(), `${def.label.toLowerCase()}s`];
    if (key === 'publication') forms.push('paper', 'papers');
    if (key === 'repository') forms.push('repo', 'repos', 'code');
    if (key === 'direction') forms.push('idea', 'ideas', 'question', 'questions');
    if (words.some((w) => forms.includes(w))) hits.add(key);
  }
  return hits.size ? [...hits] : [categories.default];
}

export function buildReviewState(graph: VaultGraph, categories: CategoriesFile) {
  const a = analyse(graph.notes.length, vaultEdges(graph));
  return {
    stats: {
      notes: graph.notes.length,
      edges: graph.edges.length,
      unresolved: graph.unresolved.length,
      communities: a.communitySizes.length,
      modularity: Math.round(a.modularity * 1000) / 1000,
    },
    notes: graph.notes.map((n) => {
      const cats = suggestCategories(n.folder, n.tags, categories);
      return {
        key: n.path,
        title: n.title,
        folder: n.folder,
        tags: n.tags,
        aliases: n.aliases,
        degree: a.degree[n.index],
        pagerank: a.pagerank[n.index],
        community: a.community[n.index],
        frontmatterDecision: n.frontmatter['site-publish'] ?? null,
        suggested: {
          id: slugify(n.title),
          categories: cats,
          sections: defaultSections(categories.categories[cats[0]!]!.kind, 'obsidian'),
        },
      };
    }),
    edges: graph.edges.map((e) => [e.source, e.target]),
    unresolved: graph.unresolved.map((u) => ({
      key: u.label,
      title: u.label,
      sources: [...u.sources.keys()],
      suggested: {
        id: slugify(u.label),
        categories: [categories.categories.direction ? 'direction' : categories.default],
        sections: ['research'],
      },
    })),
    categories: categories.categories,
    sections: SECTION_KEYS,
  };
}

function summarise(result: ReturnType<typeof buildPublicGraph>) {
  return {
    dataset: result.dataset,
    errors: result.errors,
    warnings: result.warnings,
    approved: result.approved.map((x) => ({ id: x.id, note: x.index >= 0 ? x.index : null, unresolved: x.unresolved ?? null })),
  };
}

if (import.meta.main) {
  run(async () => {
    const { vault, exclude, values } = parseCommonArgs({
      manifest: { type: 'string' },
      port: { type: 'string' },
      'no-open': { type: 'boolean' },
    });
    const manifestPath = path.resolve((values.manifest as string | undefined) ?? defaultManifestPath());
    assertOutsideRepo(manifestPath);
    assertOutsideVault(manifestPath, vault);
    const port = values.port ? Number(values.port) : 0;
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError('--port must be a port number.');

    const categories = JSON.parse(readFileSync(path.join(REPO_ROOT, 'src/data/graph/categories.json'), 'utf8')) as CategoriesFile;
    const curated = JSON.parse(readFileSync(path.join(REPO_ROOT, 'src/data/graph/curated.json'), 'utf8')) as CuratedFile;
    const publicFile = path.join(REPO_ROOT, 'src/data/graph/public-graph.json');
    const previous = existsSync(publicFile) ? (JSON.parse(readFileSync(publicFile, 'utf8')) as GraphDataset) : undefined;
    let graph = await loadVault(vault, exclude);
    let manifest = loadManifest(manifestPath);

    const exportWith = (m: Manifest) =>
      summarise(buildPublicGraph(graph, { categories, curated, manifest: m, ...(previous ? { previous } : {}) }));

    const dir = path.join(path.dirname(new URL(import.meta.url).pathname), 'review');
    const page = () =>
      readFileSync(path.join(dir, 'template.html'), 'utf8')
        .replace('/*__CSS__*/', () => readFileSync(path.join(dir, 'review.css'), 'utf8'))
        .replace('/*__D3__*/', () => readFileSync(path.join(REPO_ROOT, 'node_modules/d3/dist/d3.min.js'), 'utf8'))
        .replace('/*__SHARED__*/', () =>
          [
            inlineModule(path.join(REPO_ROOT, 'src/lib/graph/layout.ts'), 'GraphLayout'),
            inlineModule(path.join(REPO_ROOT, 'src/lib/graph/labels.ts'), 'GraphLabels'),
          ].join('\n'),
        )
        .replace('/*__APP__*/', () => readFileSync(path.join(dir, 'review.js'), 'utf8'));

    const token = randomBytes(24).toString('hex');
    const tokenOk = (value: string | null | undefined) => {
      if (!value || value.length !== token.length) return false;
      return timingSafeEqual(Buffer.from(value), Buffer.from(token));
    };

    const readBody = (req: http.IncomingMessage) =>
      new Promise<unknown>((resolve, reject) => {
        let size = 0;
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => {
          size += c.length;
          if (size > 4_000_000) reject(new Error('Request too large.'));
          else chunks.push(c);
        });
        req.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
          } catch {
            reject(new Error('Invalid JSON.'));
          }
        });
        req.on('error', reject);
      });

    const send = (res: http.ServerResponse, status: number, body: string, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'",
      });
      res.end(body);
    };

    const server = http.createServer(async (req, res) => {
      try {
        const address = server.address();
        const actualPort = typeof address === 'object' && address ? address.port : port;
        const host = req.headers.host ?? '';
        if (host !== `127.0.0.1:${actualPort}` && host !== `localhost:${actualPort}`) return send(res, 403, '{"error":"Forbidden host"}');
        const url = new URL(req.url ?? '/', `http://${host}`);

        if (req.method === 'GET' && url.pathname === '/') {
          if (!tokenOk(url.searchParams.get('token'))) return send(res, 403, 'Missing or invalid token.', 'text/plain; charset=utf-8');
          return send(res, 200, page().replace('/*__TOKEN__*/', () => `window.__REVIEW_TOKEN__ = ${safeJson(token)};`), 'text/html; charset=utf-8');
        }
        if (!url.pathname.startsWith('/api/')) return send(res, 404, '{"error":"Not found"}');
        if (!tokenOk(req.headers['x-review-token'] as string | undefined)) return send(res, 403, '{"error":"Invalid token"}');

        if (req.method === 'GET' && url.pathname === '/api/state') {
          return send(res, 200, safeJson({ ...buildReviewState(graph, categories), manifest, manifestPath, result: exportWith(manifest) }));
        }
        if (req.method === 'POST' && url.pathname === '/api/reload') {
          graph = await loadVault(vault, exclude);
          return send(res, 200, safeJson({ ...buildReviewState(graph, categories), manifest, manifestPath, result: exportWith(manifest) }));
        }
        if (req.method === 'POST' && (url.pathname === '/api/preview' || url.pathname === '/api/save')) {
          if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, '{"error":"JSON only"}');
          let draft: Manifest;
          try {
            draft = normaliseManifest(await readBody(req));
          } catch (error) {
            return send(res, 400, safeJson({ error: (error as Error).message }));
          }
          if (url.pathname === '/api/save') {
            saveManifest(manifestPath, draft);
            manifest = draft;
          }
          return send(res, 200, safeJson({ saved: url.pathname === '/api/save', result: exportWith(draft) }));
        }
        return send(res, 404, '{"error":"Not found"}');
      } catch (error) {
        send(res, 500, safeJson({ error: (error as Error).message }));
      }
    });

    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    const address = server.address();
    const actualPort = typeof address === 'object' && address ? address.port : port;
    const link = `http://127.0.0.1:${actualPort}/?token=${token}`;
    console.log('Private curation studio (local only). Keep this terminal open; Ctrl-C to stop.');
    console.log(`  vault notes ........ ${graph.notes.length}  ·  unresolved targets ${graph.unresolved.length}`);
    console.log(`  manifest ........... ${manifestPath}${existsSync(manifestPath) ? '' : ' (created on first save)'}`);
    console.log(`  open ............... ${link}`);
    if (!values['no-open']) {
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
      execFile(opener, [link], () => {});
    }
    await new Promise<void>((resolve) => {
      const stop = () => server.close(() => resolve());
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
    console.log('\nStopped. Run "npm run obsidian:export -- --vault …" to update the public graph.');
  }, USAGE);
}
