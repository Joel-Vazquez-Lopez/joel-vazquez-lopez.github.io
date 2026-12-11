/**
 * Stable layout positions for the public export.
 *
 * The force layout runs once at export time with the website's own layout
 * model (src/lib/graph/layout.ts) and the result is stored on each node as
 * `position`. On the next export, nodes that already existed start from their
 * previous position and the simulation only relaxes the map, so the overall
 * shape stays recognisable while new nodes settle in next to their neighbours.
 * d3-force is deterministic (fixed internal random source), so identical
 * input gives identical output.
 */
import { forceSimulation } from 'd3';
import { LAYOUT_PRESETS, applyForces, radiusFor, seedPositions, type LayoutLink, type LayoutNode } from '../../../src/lib/graph/layout.ts';
import type { GraphDataset, GraphEdge, GraphNode } from '../../../src/lib/graph/types.ts';

type N = LayoutNode & { id: string; vx?: number; vy?: number; fx?: number | null; fy?: number | null };

/** Deterministic hash → [0, 1). */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

export function computePositions(
  nodes: GraphNode[],
  edges: GraphEdge[],
  previous?: GraphDataset,
  layoutPreset: keyof typeof LAYOUT_PRESETS = 'ambient',
) {
  if (nodes.length === 0) return;
  const preset = LAYOUT_PRESETS[layoutPreset];
  const prev = new Map<string, [number, number]>();
  if (previous && !previous.meta.illustrative) for (const n of previous.nodes) if (n.position) prev.set(n.id, n.position);

  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }
  const maxDegree = Math.max(1, ...degree.values());
  const sim: N[] = nodes.map((n) => {
    const d = degree.get(n.id) ?? 0;
    const importance = Math.min(1, 0.65 * (((n.weight ?? 1) - 1) / 4) + 0.35 * Math.sqrt(d / maxDegree));
    return { id: n.id, x: 0, y: 0, r: radiusFor(importance, preset), degree: d, importance };
  });
  const byId = new Map(sim.map((n) => [n.id, n]));
  const links: LayoutLink<N>[] = edges.map((e) => ({ source: byId.get(e.source)!, target: byId.get(e.target)!, strength: e.strength }));

  const known = sim.filter((n) => prev.has(n.id));
  if (known.length === 0) {
    seedPositions(sim);
  } else {
    for (const n of known) [n.x, n.y] = prev.get(n.id)!;
    const extent = Math.max(60, ...known.map((n) => Math.hypot(n.x, n.y)));
    // New nodes: next to their already-placed neighbours, else on the outer rim.
    for (const n of sim.filter((m) => !prev.has(m.id))) {
      const anchors = links
        .filter((l) => l.source === n || l.target === n)
        .map((l) => (l.source === n ? l.target : l.source))
        .filter((m) => prev.has(m.id));
      const angle = hash01(n.id) * Math.PI * 2;
      if (anchors.length) {
        n.x = anchors.reduce((s, m) => s + m.x, 0) / anchors.length + Math.cos(angle) * 18;
        n.y = anchors.reduce((s, m) => s + m.y, 0) / anchors.length + Math.sin(angle) * 18;
      } else {
        n.x = Math.cos(angle) * extent * 1.05;
        n.y = Math.sin(angle) * extent * 1.05;
      }
    }
  }

  const fresh = sim.filter((n) => !prev.has(n.id));
  const removed = [...prev.keys()].some((id) => !byId.has(id));
  const simulation = forceSimulation<N, LayoutLink<N>>(sim).stop();
  applyForces(simulation, links, preset);

  if (known.length === 0) {
    // First export: full layout from the deterministic seed.
    simulation.alpha(1);
    for (let i = 0; i < 420; i++) simulation.tick();
  } else if (fresh.length || removed) {
    // Changes: existing nodes stay pinned while new ones find their place next
    // to their neighbours, then the whole map relaxes only slightly.
    for (const n of known) {
      n.fx = n.x;
      n.fy = n.y;
    }
    simulation.alpha(0.6);
    for (let i = 0; i < 160; i++) simulation.tick();
    for (const n of known) {
      n.fx = null;
      n.fy = null;
    }
    simulation.alpha(0.06);
    for (let i = 0; i < 60; i++) simulation.tick();
  }
  // No changes: positions are kept exactly.

  // Re-centre only on the first export (translation only), so later exports
  // never shift the whole map.
  const cx = known.length ? 0 : sim.reduce((s, n) => s + n.x, 0) / sim.length;
  const cy = known.length ? 0 : sim.reduce((s, n) => s + n.y, 0) / sim.length;
  nodes.forEach((node, i) => {
    const n = sim[i]!;
    node.position = [Math.round((n.x - cx) * 10) / 10, Math.round((n.y - cy) * 10) / 10];
  });
}
