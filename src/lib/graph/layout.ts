/**
 * Shared force layout and view fitting.
 *
 * Used by the website renderer AND inlined into the private Obsidian preview
 * (tools/obsidian/preview.ts strips the types and replaces the d3 import with
 * the global). Keep this module self-contained: import only from 'd3' and
 * type-only imports.
 *
 * Layout principles (Obsidian-like, organic):
 * - Positions live in world units; the view is fitted to the viewport
 *   afterwards, so layout quality does not depend on screen size.
 * - Communities are never imposed: there is no clustering force. Groups emerge
 *   from link attraction versus many-body repulsion alone.
 * - Link strength follows d3's default 1 / min(degree), so hubs do not
 *   collapse their neighbourhoods and the genuine topology stays readable.
 * - Important nodes repel more strongly and are larger, giving hubs room and
 *   a clear visual hierarchy.
 */
import { forceCollide, forceLink, forceManyBody, forceX, forceY, type Simulation, type SimulationNodeDatum } from 'd3';

export interface LayoutNode extends SimulationNodeDatum {
  x: number;
  y: number;
  /** World-unit radius. */
  r: number;
  /** Number of distinct neighbours. */
  degree: number;
  /** 0 (minor) – 1 (most important). */
  importance: number;
  /** Secondary nodes (e.g. unresolved link targets in the private preview). */
  ghost?: boolean;
}

export interface LayoutLink<N extends LayoutNode = LayoutNode> {
  source: N;
  target: N;
  /** Optional 0–1 strength from the data; shortens strong links slightly. */
  strength?: number;
}

export interface LayoutPreset {
  /** Base link length (world units). */
  linkDistance: number;
  /** Extra length per unit of endpoint radius, so hubs get breathing room. */
  linkRadiusFactor: number;
  /** Base many-body repulsion. */
  charge: number;
  /** Additional repulsion for the most important nodes. */
  chargeImportance: number;
  /** Repulsion cut-off distance (world units). */
  chargeDistanceMax: number;
  /** Extra collision padding (world units). */
  collidePadding: number;
  /** Gentle pull towards the centre, keeps components together. */
  gravity: number;
  /** Stronger pull for unconnected nodes so they do not drift away. */
  isolatedGravity: number;
  velocityDecay: number;
  /** World radius range mapped from importance. */
  radius: { min: number; max: number };
  /** Radius multiplier for ghost nodes. */
  ghostRadius: number;
}

export const LAYOUT_PRESETS = {
  /** Website homepage: airy, slow, decorative. */
  ambient: {
    linkDistance: 34,
    linkRadiusFactor: 1.6,
    charge: -120,
    chargeImportance: -260,
    chargeDistanceMax: 520,
    collidePadding: 7,
    gravity: 0.045,
    isolatedGravity: 0.11,
    velocityDecay: 0.55,
    // Wide range: prominent hubs, small satellites.
    radius: { min: 2, max: 12 },
    ghostRadius: 0.55,
  },
  /** Website graph explorer: legible structure, room for labels. */
  explorer: {
    linkDistance: 38,
    linkRadiusFactor: 1.8,
    charge: -150,
    chargeImportance: -380,
    chargeDistanceMax: 640,
    collidePadding: 10,
    gravity: 0.035,
    isolatedGravity: 0.1,
    velocityDecay: 0.5,
    radius: { min: 3, max: 13 },
    ghostRadius: 0.55,
  },
  /** Private preview: like the explorer, tuned for larger raw vault graphs. */
  preview: {
    linkDistance: 36,
    linkRadiusFactor: 1.8,
    charge: -140,
    chargeImportance: -360,
    chargeDistanceMax: 700,
    collidePadding: 9,
    gravity: 0.03,
    isolatedGravity: 0.09,
    velocityDecay: 0.5,
    radius: { min: 3, max: 14 },
    ghostRadius: 0.5,
  },
} satisfies Record<string, LayoutPreset>;

/** Map importance (0–1) to a radius; sqrt keeps hubs prominent without dominating. */
export function radiusFor(importance: number, preset: LayoutPreset, ghost = false): number {
  const r = preset.radius.min + (preset.radius.max - preset.radius.min) * Math.sqrt(Math.max(0, Math.min(1, importance)));
  return ghost ? Math.max(1.6, r * preset.ghostRadius) : r;
}

/** Deterministic seeding on a sunflower spiral, most important nodes near the centre. */
export function seedPositions(nodes: LayoutNode[], spacing = 22) {
  const order = [...nodes].sort((a, b) => b.importance - a.importance);
  const golden = Math.PI * (3 - Math.sqrt(5));
  order.forEach((node, i) => {
    const radius = spacing * Math.sqrt(i + 0.5);
    node.x = Math.cos(i * golden) * radius;
    node.y = Math.sin(i * golden) * radius;
    node.vx = 0;
    node.vy = 0;
  });
}

/** Configure the shared forces on a simulation. */
export function applyForces<N extends LayoutNode>(
  sim: Simulation<N, LayoutLink<N>>,
  links: LayoutLink<N>[],
  preset: LayoutPreset,
) {
  const count = new Map<N, number>();
  for (const l of links) {
    count.set(l.source, (count.get(l.source) ?? 0) + 1);
    count.set(l.target, (count.get(l.target) ?? 0) + 1);
  }
  sim
    .velocityDecay(preset.velocityDecay)
    .force(
      'link',
      forceLink<N, LayoutLink<N>>(links)
        .distance((l) => {
          const base = preset.linkDistance + (l.source.r + l.target.r) * preset.linkRadiusFactor;
          return base * (1.08 - 0.16 * (l.strength ?? 0.5)) * (l.source.ghost || l.target.ghost ? 0.7 : 1);
        })
        .strength((l) => 1 / Math.min(count.get(l.source) ?? 1, count.get(l.target) ?? 1)),
    )
    .force(
      'charge',
      forceManyBody<N>()
        .strength((d) => (preset.charge + preset.chargeImportance * d.importance) * (d.ghost ? 0.35 : 1))
        .distanceMax(preset.chargeDistanceMax)
        .theta(0.85),
    )
    .force('collide', forceCollide<N>((d) => d.r + preset.collidePadding * (d.ghost ? 0.4 : 1)).strength(0.85).iterations(2))
    .force('x', forceX<N>(0).strength((d) => (d.degree === 0 ? preset.isolatedGravity : preset.gravity)))
    .force('y', forceY<N>(0).strength((d) => (d.degree === 0 ? preset.isolatedGravity : preset.gravity)));
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ViewTransform {
  k: number;
  x: number;
  y: number;
}

/**
 * Bounds of the layout, robust to stray outliers: the extreme 1% of nodes on
 * each side may fall outside (they remain reachable by panning).
 */
export function layoutBounds(nodes: LayoutNode[], trim = 0.01): Bounds {
  if (nodes.length === 0) return { x0: -1, y0: -1, x1: 1, y1: 1 };
  const xs = nodes.map((n) => n.x).sort((a, b) => a - b);
  const ys = nodes.map((n) => n.y).sort((a, b) => a - b);
  const cut = nodes.length > 60 ? Math.floor(nodes.length * trim) : 0;
  const pad = Math.max(...nodes.map((n) => n.r));
  return {
    x0: xs[cut]! - pad,
    x1: xs[xs.length - 1 - cut]! + pad,
    y0: ys[cut]! - pad,
    y1: ys[ys.length - 1 - cut]! + pad,
  };
}

/** Transform that fits bounds into a viewport rectangle (screen px), with padding. */
export function fitTransform(bounds: Bounds, rect: Rect, padding: number, maxScale = 2.5, minScale = 0.05): ViewTransform {
  const bw = Math.max(bounds.x1 - bounds.x0, 1);
  const bh = Math.max(bounds.y1 - bounds.y0, 1);
  const k = Math.max(minScale, Math.min(maxScale, (rect.w - padding * 2) / bw, (rect.h - padding * 2) / bh));
  return {
    k,
    x: rect.x + rect.w / 2 - ((bounds.x0 + bounds.x1) / 2) * k,
    y: rect.y + rect.h / 2 - ((bounds.y0 + bounds.y1) / 2) * k,
  };
}

/** Exponential smoothing between transforms (t in 0–1 per frame). */
export function lerpTransform(a: ViewTransform, b: ViewTransform, t: number): ViewTransform {
  // Interpolate scale geometrically so zooming feels uniform.
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * t);
  return { k, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Zoom about a screen point. */
export function zoomAt(t: ViewTransform, factor: number, px: number, py: number, min: number, max: number): ViewTransform {
  const k = Math.max(min, Math.min(max, t.k * factor));
  const f = k / t.k;
  return { k, x: px - (px - t.x) * f, y: py - (py - t.y) * f };
}
