/**
 * Review studio for the public knowledge layer of the network.
 *
 *   npm run network:review [-- --port <n>] [--no-open]
 *
 * Lists every candidate (collected GitHub / Hugging Face / YouTube items and
 * curated knowledge groups) with its sources, links and connections, and lets
 * you include or exclude whole groups at once or item by item. Decisions are
 * saved to src/data/graph/sources/decisions.json, a public, committable file
 * (it contains only public ids). Undecided items stay pending and are never
 * published. Obsidian notes are reviewed separately with `npm run obsidian:review`.
 *
 * Safety: serves on 127.0.0.1 only, behind a one-time random token, rejects
 * foreign Host headers, sends no external resources and decides nothing itself.
 */
import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { candidateGroups, canonicalUrl, identityUrls, type CollectedFile, type Decision, type DecisionsFile, type KnowledgeFile } from '../../src/lib/graph/sources.ts';
import { safeJson } from '../obsidian/preview.ts';
import { readBuiltGraph } from './layout.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCES = path.join(ROOT, 'src/data/graph/sources');
const DECISIONS = path.join(SOURCES, 'decisions.json');
const readJson = <T>(file: string): T | undefined => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined);

export function reviewState() {
  const collected = readJson<CollectedFile>(path.join(SOURCES, 'collected.json'));
  const knowledge = readJson<KnowledgeFile>(path.join(SOURCES, 'knowledge.json'));
  const decisions = readJson<DecisionsFile>(DECISIONS)?.decisions ?? {};
  let built: { ids: Set<string>; urls: Map<string, string> } | undefined;
  try {
    const g = readBuiltGraph();
    built = { ids: new Set(g.nodes.map((n) => n.id)), urls: new Map(g.nodes.flatMap((n) => (n.links ?? []).map((l) => [canonicalUrl(l.url), n.label] as const))) };
  } catch {
    built = undefined;
  }
  const groups = candidateGroups(collected, knowledge).map((g) => ({
    id: g.id,
    title: g.title,
    description: g.description,
    basis: g.basis,
    enrichOnly: !!g.enrichOnly,
    edges: g.edges.length,
    nodes: g.nodes.map((n) => {
      const inNetwork = built?.ids.has(n.id) ? 'in the published network' : identityUrls(n).map((u) => built?.urls.get(u)).find(Boolean);
      return {
        id: n.id,
        label: n.label,
        kind: n.kind,
        category: n.categories?.[0] ?? n.kind,
        summary: n.summary ?? '',
        links: n.links ?? [],
        connections: g.edges.filter((e) => e.source === n.id || e.target === n.id).length,
        decision: decisions[n.id] ?? null,
        note: inNetwork ? (inNetwork === 'in the published network' ? inNetwork : `same entity as “${inNetwork}”`) : '',
      };
    }),
  }));
  return { collected: collected?.collected ?? null, groups };
}

function saveDecisions(next: Record<string, Decision>) {
  const current = readJson<DecisionsFile & { $comment?: string }>(DECISIONS);
  const clean = Object.fromEntries(
    Object.entries(next)
      .filter(([id, d]) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && (d === 'include' || d === 'exclude'))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const tmp = `${DECISIONS}.tmp`;
  writeFileSync(tmp, JSON.stringify({ $comment: current?.$comment ?? 'Which network candidates are published: include | exclude; absent = pending (never published). Edit with `npm run network:review`.', decisions: clean }, null, 1) + '\n');
  renameSync(tmp, DECISIONS);
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: 'string' }, 'no-open': { type: 'boolean' } } });
  const port = values.port ? Number(values.port) : 0;
  const token = randomBytes(24).toString('hex');
  const tokenOk = (v: string | null | undefined) => !!v && v.length === token.length && timingSafeEqual(Buffer.from(v), Buffer.from(token));
  const page = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'review.html'), 'utf8');

  const send = (res: http.ServerResponse, status: number, body: string, type = 'application/json; charset=utf-8') => {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
    });
    res.end(body);
  };
  const readBody = (req: http.IncomingMessage) =>
    new Promise<unknown>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (c: Buffer) => (size += c.length) > 1_000_000 ? reject(new Error('Too large')) : chunks.push(c));
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          reject(new Error('Invalid JSON'));
        }
      });
    });

  const server = http.createServer(async (req, res) => {
    try {
      const address = server.address();
      const actual = typeof address === 'object' && address ? address.port : port;
      const host = req.headers.host ?? '';
      if (host !== `127.0.0.1:${actual}` && host !== `localhost:${actual}`) return send(res, 403, '{"error":"Forbidden host"}');
      const url = new URL(req.url ?? '/', `http://${host}`);
      if (req.method === 'GET' && url.pathname === '/') {
        if (!tokenOk(url.searchParams.get('token'))) return send(res, 403, 'Missing or invalid token.', 'text/plain; charset=utf-8');
        return send(res, 200, page.replace('/*__TOKEN__*/', () => `window.__TOKEN__ = ${safeJson(token)};`), 'text/html; charset=utf-8');
      }
      if (!tokenOk(req.headers['x-review-token'] as string | undefined)) return send(res, 403, '{"error":"Invalid token"}');
      if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, safeJson(reviewState()));
      if (req.method === 'POST' && url.pathname === '/api/save') {
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, '{"error":"JSON only"}');
        const body = (await readBody(req)) as { decisions?: Record<string, Decision> };
        saveDecisions(body.decisions ?? {});
        return send(res, 200, safeJson({ saved: true, state: reviewState() }));
      }
      return send(res, 404, '{"error":"Not found"}');
    } catch (error) {
      send(res, 500, safeJson({ error: (error as Error).message }));
    }
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const address = server.address();
  const link = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : port}/?token=${token}`;
  console.log('Network review studio (local only). Keep this terminal open; Ctrl-C to stop.');
  console.log(`  decisions file ..... ${path.relative(ROOT, DECISIONS)}`);
  console.log(`  open ............... ${link}`);
  if (!values['no-open']) execFile(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [link], () => {});
  await new Promise<void>((resolve) => {
    const stop = () => server.close(() => resolve());
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  console.log('\nStopped. Run "npm run network:layout" to place new nodes, then "npm run build".');
}
