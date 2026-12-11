/**
 * Store a stable layout for the whole public network.
 *
 *   npm run network:layout        (builds the site, then runs this)
 *
 * Reads the composed public graph from the built explorer page
 * (dist/graph/index.html), which contains only published nodes: approved
 * Obsidian notes, site content and included public candidates. It then computes:
 *   - positions, reusing the Obsidian export's incremental layout: existing
 *     nodes stay where they were and new nodes settle next to their neighbours;
 *   - communities (Louvain), renumbered to match the previous run where they
 *     overlap, so colours do not shuffle when the network grows;
 *   - hub weights (PageRank quantiles, 1–5), which drive node size.
 * Writes src/data/graph/layout.json (public ids and numbers only).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importanceWeights, louvain, pagerank, type WeightedEdge } from '../obsidian/lib/analysis.ts';
import { computePositions } from '../obsidian/lib/positions.ts';
import type { GraphDataset } from '../../src/lib/graph/types.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LAYOUT = path.join(ROOT, 'src/data/graph/layout.json');
const PAGE = path.join(ROOT, 'dist/graph/index.html');

type LayoutFile = { nodes: Record<string, { position: [number, number]; community?: number; weight?: number }> };

export function readBuiltGraph(file = PAGE): GraphDataset {
  if (!existsSync(file)) throw new Error('dist/graph/index.html not found: run `astro build` first (the network page is built only when the network exists).');
  const match = /data-graph-json[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(file, 'utf8'));
  if (!match) throw new Error('No graph data found in dist/graph/index.html.');
  return JSON.parse(match[1]!) as GraphDataset;
}

/** Renumber new communities to the previous numbering by greatest overlap (greedy), keeping 0 = largest otherwise. */
export function stableCommunities(ids: string[], fresh: ArrayLike<number>, previous: Map<string, number>): number[] {
  const size = new Map<number, number>();
  for (let i = 0; i < ids.length; i++) size.set(fresh[i]!, (size.get(fresh[i]!) ?? 0) + 1);
  const overlap: Array<{ from: number; to: number; count: number }> = [];
  const counts = new Map<string, number>();
  ids.forEach((id, i) => {
    const old = previous.get(id);
    if (old === undefined) return;
    const key = `${fresh[i]}:${old}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  for (const [key, count] of counts) {
    const [from, to] = key.split(':').map(Number) as [number, number];
    overlap.push({ from, to, count });
  }
  overlap.sort((a, b) => b.count - a.count || a.from - b.from || a.to - b.to);
  const map = new Map<number, number>();
  const used = new Set<number>();
  for (const { from, to } of overlap) {
    if (map.has(from) || used.has(to)) continue;
    map.set(from, to);
    used.add(to);
  }
  let next = 0;
  for (const c of [...size.keys()].sort((a, b) => (size.get(b)! - size.get(a)!) || a - b)) {
    if (map.has(c)) continue;
    while (used.has(next)) next++;
    map.set(c, next);
    used.add(next);
  }
  return Array.from({ length: ids.length }, (_, i) => map.get(fresh[i]!)!);
}

export function computeLayout(graph: GraphDataset, previous?: LayoutFile): LayoutFile {
  const nodes = graph.nodes.map((n) => ({ ...n }));
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const weighted: WeightedEdge[] = graph.edges.map((e) => ({ source: index.get(e.source)!, target: index.get(e.target)!, weight: e.strength ?? 1 }));
  const weights = importanceWeights(pagerank(nodes.length, weighted));
  nodes.forEach((n, i) => (n.weight = weights[i]));

  const prior: GraphDataset | undefined = previous
    ? {
        meta: { ...graph.meta, illustrative: false },
        nodes: Object.entries(previous.nodes).map(([id, v]) => ({ id, label: id, kind: 'concept', visibility: 'public', source: 'manual', position: v.position })),
        edges: [],
      }
    : undefined;
  for (const n of nodes) delete n.position;
  // The explorer's own layout model, so the immersive page starts at equilibrium and stays put.
  computePositions(nodes, graph.edges, prior, 'explorer');

  const prevCommunity = new Map(Object.entries(previous?.nodes ?? {}).flatMap(([id, v]) => (typeof v.community === 'number' ? [[id, v.community] as const] : [])));
  const communities = stableCommunities(nodes.map((n) => n.id), louvain(nodes.length, weighted).community, prevCommunity);

  const out: LayoutFile['nodes'] = {};
  [...nodes]
    .map((n, i) => ({ n, i }))
    .sort((a, b) => a.n.id.localeCompare(b.n.id))
    .forEach(({ n, i }) => (out[n.id] = { position: n.position!, community: communities[i]!, weight: weights[i]! }));
  return { nodes: out };
}

if (import.meta.main) {
  const graph = readBuiltGraph();
  if (graph.meta.illustrative) throw new Error('The built graph is illustrative (dev data); refusing to store its layout.');
  const previous = existsSync(LAYOUT) ? (JSON.parse(readFileSync(LAYOUT, 'utf8')) as LayoutFile) : undefined;
  const layout = computeLayout(graph, previous);
  const before = new Set(Object.keys(previous?.nodes ?? {}));
  const added = Object.keys(layout.nodes).filter((id) => !before.has(id));
  const removed = [...before].filter((id) => !(id in layout.nodes));
  writeFileSync(
    LAYOUT,
    JSON.stringify({ $comment: 'Generated by `npm run network:layout`: stable positions, communities and hub weights of the public network. Public ids only.', ...layout }, null, 1) + '\n',
  );
  const communities = new Set(Object.values(layout.nodes).map((v) => v.community)).size;
  console.log(`network:layout: ${Object.keys(layout.nodes).length} nodes, ${communities} communities; ${added.length} placed new, ${removed.length} removed.`);
  console.log('Rebuild (npm run build) to use the stored layout.');
}
