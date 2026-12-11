/**
 * Canvas renderer for the knowledge graph.
 *
 * Framework-free and data-driven: it receives a validated GraphDataset, a host
 * element and a PresentationPreset (presets.ts), and owns a <canvas>. Nothing
 * here knows about specific notes, papers or projects; new approved content
 * appears without renderer changes.
 *
 * - Layout: shared force model (layout.ts) in world coordinates, ticked from
 *   requestAnimationFrame; the view is fitted to the viewport (or a region of
 *   it) and follows the layout until the visitor zooms or pans.
 * - Labels: progressive disclosure by importance and zoom, with collision
 *   avoidance (labels.ts). Hovered/selected nodes and their neighbours always
 *   show their labels.
 * - Lenses: `setLens({ section } | { category } | { ids } | null)` smoothly
 *   emphasises matching nodes and dims the rest, keeping the whole structure
 *   visible. Used by navigation hover, filters and deep links.
 * - Motion (preset-dependent): organic drift, pointer parting, edge pulses.
 *   `prefers-reduced-motion: reduce` computes the layout once and draws
 *   statically; transitions jump; interaction still works.
 */
import { forceSimulation, type Simulation } from 'd3';
import { labelBudget, placeLabels, type LabelCandidate, type Obstacle } from './labels';
import {
  applyForces,
  fitTransform,
  layoutBounds,
  lerpTransform,
  radiusFor,
  seedPositions,
  zoomAt,
  type LayoutLink,
  type LayoutNode,
  type ViewTransform,
} from './layout';
import type { PresentationPreset } from './presets';
import type { CategoryDef, GraphDataset, GraphNode, NodeKind, SectionKey } from './types';

export interface SimNode extends GraphNode, LayoutNode {
  neighbours: Set<string>;
  phase: number;
  freq: number;
  order: number;
  /** Current lens emphasis (animated 0–1). */
  emphasis: number;
}

type SimLink = LayoutLink<SimNode>;

interface Pulse {
  link: SimLink;
  t: number;
  speed: number;
  reverse: boolean;
}

export type ColorMode = 'category' | 'community';
export type Lens =
  | { section: SectionKey }
  | { sections: SectionKey[] }
  | { category: string }
  | { categories: string[] }
  | { ids: string[] }
  | null;

/** A screen rectangle (CSS px, relative to the graph host) kept clear of labels, e.g. an overlaid panel. */
export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GraphRendererOptions {
  preset: PresentationPreset;
  colorBy?: ColorMode;
  onHover?: (node: SimNode | null) => void;
  /** Called with a node, or null when empty space is clicked. */
  onSelect?: (node: SimNode | null) => void;
  /** Called when a node is double-clicked / double-tapped (e.g. to open its primary resource). */
  onActivate?: (node: SimNode) => void;
  /** Called when following/zoom state changes. */
  onViewChange?: (state: { following: boolean; zoomRatio: number }) => void;
}

interface Palette {
  kinds: Record<NodeKind, string>;
  communities: string[];
  edge: string;
  label: string;
  labelStrong: string;
  bg: string;
  font: string;
}

const KIND_DEFAULT_WEIGHT: Record<NodeKind, number> = {
  project: 4,
  publication: 3,
  direction: 3,
  concept: 2,
  method: 2,
  repository: 2,
  note: 1,
};

const TAU = Math.PI * 2;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Shorten long titles on the canvas (the details panel shows them in full). */
const truncate = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/[\s,:;–-]+$/, '')}…`);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);

export class GraphRenderer {
  private host: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private preset: PresentationPreset;
  private opts: GraphRendererOptions;
  private colorBy: ColorMode;

  private nodes: SimNode[];
  private links: SimLink[];
  private byId = new Map<string, SimNode>();
  private sim: Simulation<SimNode, SimLink>;
  private palette!: Palette;
  private categories: Record<string, CategoryDef>;
  private theme: 'dark' | 'light' = 'dark';

  private width = 0;
  private height = 0;
  private dpr = 1;
  private view: ViewTransform = { k: 1, x: 0, y: 0 };
  private fitK = 1;
  private following = true;
  private animation: { from: ViewTransform; to: ViewTransform; start: number } | null = null;

  private pointer = { x: 0, y: 0, active: false };
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture:
    | { type: 'drag'; node: SimNode }
    | { type: 'pan'; x: number; y: number }
    | { type: 'pinch'; dist: number }
    | null = null;
  private moved = 0;
  private hovered: SimNode | null = null;
  private focused: SimNode | null = null;
  private lens: Set<SimNode> | null = null;
  private lensSettling = false;
  private pulses: Pulse[] = [];
  private lastPulse = 0;
  private measureCache = new Map<string, number>();
  private occlusion: ScreenRect | null = null;
  private lastTap: { node: SimNode; time: number } | null = null;

  private reducedMotion: boolean;
  private running = false;
  private visible = true;
  private raf = 0;
  private startTime = 0;
  private lastFrame = 0;
  private drawRequested = false;
  private cleanups: Array<() => void> = [];
  private fromStored = false;

  constructor(host: HTMLElement, data: GraphDataset, options: GraphRendererOptions) {
    this.host = host;
    this.opts = options;
    this.preset = options.preset;
    this.colorBy = options.colorBy ?? 'category';
    this.categories = data.meta.categories ?? {};

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'graph-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = motionQuery.matches;

    // Importance combines the exported weight with genuine degree.
    const neighbours = new Map<string, Set<string>>(data.nodes.map((n) => [n.id, new Set<string>()]));
    for (const edge of data.edges) {
      neighbours.get(edge.source)?.add(edge.target);
      neighbours.get(edge.target)?.add(edge.source);
    }
    const maxDegree = Math.max(1, ...[...neighbours.values()].map((s) => s.size));
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

    this.nodes = data.nodes.map((node) => {
      const weight = node.weight ?? KIND_DEFAULT_WEIGHT[node.kind];
      const degree = neighbours.get(node.id)!.size;
      const importance = Math.min(1, 0.65 * ((weight - 1) / 4) + 0.35 * Math.sqrt(degree / maxDegree));
      const sim: SimNode = {
        ...node,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        r: radiusFor(importance, this.preset.layout),
        degree,
        importance,
        neighbours: neighbours.get(node.id)!,
        phase: rand() * TAU,
        freq: 0.00012 + rand() * 0.00016,
        order: 0,
        emphasis: 1,
      };
      this.byId.set(node.id, sim);
      return sim;
    });
    // Label priority: manual professional prominence first, then topology.
    [...this.nodes]
      .sort((a, b) => (b.prominence ?? 0) - (a.prominence ?? 0) || b.importance - a.importance)
      .forEach((n, i) => (n.order = i));

    this.links = data.edges.map((edge) => ({
      source: this.byId.get(edge.source)!,
      target: this.byId.get(edge.target)!,
      strength: edge.strength ?? 0.5,
    }));

    // Stored export positions keep the map's shape stable across exports;
    // otherwise a deterministic seed.
    const stored = this.nodes.filter((n) => n.position);
    this.fromStored = stored.length > 0 && stored.length >= this.nodes.length * 0.6;
    if (this.fromStored) {
      for (const n of this.nodes) {
        if (n.position) [n.x, n.y] = n.position;
      }
      for (const n of this.nodes.filter((m) => !m.position)) {
        const anchor = [...n.neighbours].map((id) => this.byId.get(id)!).find((m) => m.position);
        const a = n.phase;
        n.x = (anchor?.x ?? 0) + Math.cos(a) * 20;
        n.y = (anchor?.y ?? 0) + Math.sin(a) * 20;
      }
    } else {
      seedPositions(this.nodes);
    }
    this.sim = forceSimulation<SimNode, SimLink>(this.nodes).alphaDecay(0.02).stop();
    applyForces(this.sim, this.links, this.preset.layout);
    this.sim.force('wander', (alpha: number) => this.wander(alpha)).force('pointer', () => this.pointerForce());

    // Settle before the first frame so the intro reveals a composed constellation.
    this.settle();

    this.readPalette();
    this.resize();
    this.view = this.computeFit();

    this.bindEvents(motionQuery);
    this.startTime = performance.now();
    if (this.reducedMotion) this.requestDraw();
    else this.start();
  }

  // ───────────────────────────────── Public API

  /** Highlight a node (or clear with null), e.g. from a list or deep link. */
  focus(id: string | null) {
    this.focused = id ? (this.byId.get(id) ?? null) : null;
    this.requestDraw();
  }

  private matchLens(lens: Exclude<Lens, null>): SimNode[] {
    if ('section' in lens) return this.nodes.filter((n) => n.sections?.includes(lens.section));
    if ('sections' in lens) return this.nodes.filter((n) => n.sections?.some((s) => lens.sections.includes(s)));
    if ('category' in lens) return this.nodes.filter((n) => n.categories?.includes(lens.category));
    if ('categories' in lens) return this.nodes.filter((n) => n.categories?.some((c) => lens.categories.includes(c)));
    return lens.ids.map((id) => this.byId.get(id)).filter((n): n is SimNode => !!n);
  }

  /** Emphasise a subset (aspects, category or explicit ids); null restores the full graph. */
  setLens(lens: Lens) {
    const set: Set<SimNode> | null = lens ? new Set(this.matchLens(lens)) : null;
    // A lens that matches nothing (e.g. a section with no public items yet) leaves the graph whole.
    this.lens = set && set.size > 0 ? set : null;
    this.lensSettling = true;
    if (this.reducedMotion) {
      for (const n of this.nodes) n.emphasis = this.targetEmphasis(n);
      this.lensSettling = false;
      this.requestDraw();
    } else this.kick();
  }

  /** Number of nodes a lens would match (for UI counts). */
  countLens(lens: Exclude<Lens, null>): number {
    return this.matchLens(lens).length;
  }

  /** Centre the view on a node without changing the layout (in the area not covered by the occlusion). */
  centreOn(id: string) {
    const node = this.byId.get(id);
    if (!node) return;
    this.following = false;
    const k = Math.max(this.view.k, this.fitK * 1.6);
    const free = this.freeArea();
    this.animateTo({ k, x: free.x + free.w / 2 - node.x * k, y: free.y + free.h / 2 - node.y * k });
  }

  /** Fit a set of nodes (e.g. a neighbourhood) into the free area. */
  fitTo(ids: string[]) {
    const subset = ids.map((id) => this.byId.get(id)).filter((n): n is SimNode => !!n);
    if (subset.length === 0) return;
    this.following = false;
    const free = this.freeArea();
    const t = fitTransform(layoutBounds(subset), free, this.preset.fit.padding + 24, Infinity);
    // A small neighbourhood should come closer, not fill the screen.
    const k = Math.min(t.k, this.fitK * 2.4);
    const cx = free.x + free.w / 2;
    const cy = free.y + free.h / 2;
    const b = layoutBounds(subset);
    const mx = (b.x0 + b.x1) / 2;
    const my = (b.y0 + b.y1) / 2;
    this.animateTo(this.clampZoom({ k, x: cx - mx * k, y: cy - my * k }));
  }

  /**
   * Keep a screen rectangle (e.g. the details panel) clear: labels avoid it and
   * centring uses the remaining area. Null clears it.
   */
  setOcclusion(rect: ScreenRect | null) {
    this.occlusion = rect && rect.w > 0 && rect.h > 0 ? rect : null;
    this.requestDraw();
  }

  /**
   * The node nearest to `fromId` in a screen direction (for arrow-key
   * navigation). Without a start node, the most central visible node.
   */
  nodeInDirection(fromId: string | null, dx: number, dy: number): string | null {
    const visible = this.nodes.filter((n) => {
      const s = this.toScreen(n);
      return s.x >= 0 && s.y >= 0 && s.x <= this.width && s.y <= this.height && (!this.lens || this.lens.has(n));
    });
    const pool = visible.length ? visible : this.nodes;
    const from = fromId ? this.byId.get(fromId) : undefined;
    if (!from) {
      const c = { x: this.width / 2, y: this.height / 2 };
      return [...pool].sort((a, b) => b.importance - a.importance || dist(this.toScreen(a), c) - dist(this.toScreen(b), c))[0]?.id ?? null;
    }
    const o = this.toScreen(from);
    let best: SimNode | null = null;
    let bestScore = Infinity;
    for (const n of pool) {
      if (n === from) continue;
      const s = this.toScreen(n);
      const vx = s.x - o.x;
      const vy = s.y - o.y;
      const along = vx * dx + vy * dy;
      if (along <= 0) continue;
      const across = Math.abs(vx * dy - vy * dx);
      // Prefer close nodes in the pressed direction; neighbours are slightly favoured.
      const score = (along + across * 2.2) * (from.neighbours.has(n.id) ? 0.8 : 1);
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }
    return best?.id ?? null;
  }

  getNode(id: string) {
    return this.byId.get(id);
  }

  /** The colour currently used for a node (theme- and mode-aware). */
  colorOf(node: SimNode): string {
    if (this.colorBy === 'community') {
      const c = node.community;
      return c !== undefined && c < this.palette.communities.length ? this.palette.communities[c]! : this.palette.kinds.note;
    }
    const primary = node.categories?.[0];
    const def = primary ? this.categories[primary] : undefined;
    return def ? def.color[this.theme] : this.palette.kinds[node.kind];
  }

  setColorBy(mode: ColorMode) {
    this.colorBy = mode;
    this.requestDraw();
  }

  /** Fit the whole graph and keep following the layout. */
  fit() {
    this.following = true;
    this.animateTo(this.computeFit());
  }

  zoomBy(factor: number) {
    this.following = false;
    this.animateTo(this.clampZoom(zoomAt(this.view, factor, this.width / 2, this.height / 2, 0, Infinity)));
  }

  /** Re-run the layout from its deterministic seed, clear focus and lens, and refit. */
  resetLayout() {
    for (const n of this.nodes) {
      n.fx = null;
      n.fy = null;
    }
    if (this.fromStored) {
      for (const n of this.nodes) if (n.position) [n.x, n.y] = n.position;
    } else seedPositions(this.nodes);
    this.settle();
    this.focused = null;
    this.fit();
  }

  destroy() {
    this.stop();
    this.cleanups.forEach((fn) => fn());
    this.canvas.remove();
  }

  private freeArea(): ScreenRect {
    const o = this.occlusion;
    if (!o) return { x: 0, y: 0, w: this.width, h: this.height };
    // An overlay on the right (desktop) or bottom (mobile) leaves the rest free.
    if (o.x > this.width * 0.4) return { x: 0, y: 0, w: Math.max(o.x, this.width * 0.4), h: this.height };
    if (o.y > this.height * 0.3) return { x: 0, y: 0, w: this.width, h: Math.max(o.y, this.height * 0.3) };
    return { x: 0, y: 0, w: this.width, h: this.height };
  }

  // ───────────────────────────────── Setup

  private settle() {
    // From stored positions only relax gently (the shape is already composed).
    this.sim.alpha(this.fromStored ? 0.12 : 1);
    const ticks = this.fromStored ? 60 : this.reducedMotion ? 400 : 240;
    for (let i = 0; i < ticks; i++) this.sim.tick();
    this.sim.alpha(this.reducedMotion ? 0 : 0.1).alphaTarget(this.reducedMotion ? 0 : this.preset.motion.alphaFloor);
  }

  private readPalette() {
    this.theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const style = getComputedStyle(this.host);
    const v = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    this.palette = {
      communities: Array.from({ length: 8 }, (_, i) => v(`--graph-community-${i}`, '')).filter(Boolean),
      kinds: {
        project: v('--graph-project', '#a594f9'),
        publication: v('--graph-publication', '#e0b062'),
        concept: v('--graph-concept', '#d9d2c5'),
        method: v('--graph-method', '#6cc4b5'),
        repository: v('--graph-repository', '#7ea6e0'),
        direction: v('--graph-direction', '#a594f9'),
        note: v('--graph-note', '#8a847a'),
      },
      edge: v('--graph-edge', 'rgba(236,230,220,0.14)'),
      label: v('--graph-label', 'rgba(236,230,220,0.5)'),
      labelStrong: v('--graph-label-strong', '#ece6dc'),
      bg: v('--color-bg', '#0c0b0a'),
      font: v('--font-sans', 'system-ui, sans-serif'),
    };
    this.measureCache.clear();
  }

  private resize() {
    const rect = this.host.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  private computeFit(): ViewTransform {
    const region = this.preset.fit.region?.(this.width, this.height) ?? { x: 0, y: 0, w: this.width, h: this.height };
    const t = fitTransform(layoutBounds(this.nodes), region, this.preset.fit.padding, this.preset.fit.maxScale);
    this.fitK = t.k;
    return t;
  }

  private clampZoom(t: ViewTransform): ViewTransform {
    const { minZoomRatio, maxZoomRatio } = this.preset.interaction;
    const k = Math.max(this.fitK * minZoomRatio, Math.min(this.fitK * maxZoomRatio, t.k));
    if (k === t.k) return t;
    return zoomAt(t, k / t.k, this.width / 2, this.height / 2, k, k);
  }

  private animateTo(to: ViewTransform) {
    if (this.reducedMotion) {
      this.view = to;
      this.emitView();
      this.requestDraw();
      return;
    }
    this.animation = { from: this.view, to, start: performance.now() };
    this.emitView();
    this.kick();
  }

  private emitView() {
    this.opts.onViewChange?.({ following: this.following, zoomRatio: this.view.k / this.fitK });
  }

  private bindEvents(motionQuery: MediaQueryList) {
    const on = (target: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn, opts);
      this.cleanups.push(() => target.removeEventListener(type, fn, opts));
    };

    const resizeObserver = new ResizeObserver(() => {
      this.resize();
      if (this.following && !this.animation) this.view = this.computeFit();
      this.requestDraw();
    });
    resizeObserver.observe(this.host);
    this.cleanups.push(() => resizeObserver.disconnect());

    const io = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true;
      this.updateRunning();
    });
    io.observe(this.host);
    this.cleanups.push(() => io.disconnect());

    on(document, 'visibilitychange', () => this.updateRunning());

    const themeObserver = new MutationObserver(() => {
      this.readPalette();
      this.requestDraw();
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.cleanups.push(() => themeObserver.disconnect());

    on(motionQuery, 'change', (e: MediaQueryListEvent) => {
      this.reducedMotion = e.matches;
      this.sim.alphaTarget(this.reducedMotion ? 0 : this.preset.motion.alphaFloor);
      this.pulses = [];
      this.updateRunning();
      this.requestDraw();
    });

    if (document.fonts) {
      document.fonts.ready.then(() => {
        this.measureCache.clear();
        this.requestDraw();
      });
    }

    const { interaction } = this.preset;
    if (!interaction.zoom && !interaction.pan && !interaction.drag && !this.opts.onSelect && !this.opts.onHover) {
      // Purely decorative instance (e.g. the page backdrop): no pointer handling.
      return;
    }

    const local = (e: PointerEvent | WheelEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    if (interaction.zoom) {
      on(
        this.canvas,
        'wheel',
        (e: WheelEvent) => {
          e.preventDefault();
          const p = local(e);
          const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022));
          this.following = false;
          this.animation = null;
          this.view = this.clampZoom(zoomAt(this.view, factor, p.x, p.y, 0, Infinity));
          this.emitView();
          this.requestDraw();
        },
        { passive: false },
      );
    }

    on(this.canvas, 'pointermove', (e: PointerEvent) => {
      const p = local(e);
      const prev = this.pointers.get(e.pointerId);
      if (prev) this.pointers.set(e.pointerId, p);
      this.pointer = { ...p, active: e.pointerType === 'mouse' || this.gesture !== null };

      const g = this.gesture;
      if (g?.type === 'pinch' && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        this.view = this.clampZoom(zoomAt(this.view, dist / g.dist, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2, 0, Infinity));
        g.dist = dist;
        this.moved += 10;
        this.requestDraw();
        return;
      }
      if (prev) this.moved += Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
      if (g?.type === 'drag') {
        const w = this.toWorld(p.x, p.y);
        g.node.fx = w.x;
        g.node.fy = w.y;
        this.sim.alpha(Math.max(this.sim.alpha(), 0.25));
      } else if (g?.type === 'pan' && this.moved > 3) {
        this.view = { ...this.view, x: this.view.x + p.x - g.x, y: this.view.y + p.y - g.y };
        g.x = p.x;
        g.y = p.y;
        if (this.following) {
          this.following = false;
          this.emitView();
        }
        this.requestDraw();
      }
      if (!g || g.type === 'drag') this.setHovered(g?.type === 'drag' ? g.node : this.hitTest(p.x, p.y));
    });

    on(this.canvas, 'pointerleave', () => {
      if (this.gesture) return;
      this.pointer.active = false;
      this.setHovered(null);
    });

    on(this.canvas, 'pointerdown', (e: PointerEvent) => {
      const p = local(e);
      this.pointers.set(e.pointerId, p);
      this.pointer = { ...p, active: true };
      this.moved = 0;
      if (this.pointers.size === 2 && interaction.zoom) {
        const [a, b] = [...this.pointers.values()];
        this.gesture = { type: 'pinch', dist: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1 };
        this.following = false;
        this.animation = null;
        return;
      }
      const node = this.hitTest(p.x, p.y);
      if (node && interaction.drag) {
        this.gesture = { type: 'drag', node };
        node.fx = node.x;
        node.fy = node.y;
      } else if (!node && interaction.pan) {
        this.gesture = { type: 'pan', x: p.x, y: p.y };
        this.animation = null;
      }
      if (this.gesture) {
        this.canvas.setPointerCapture(e.pointerId);
        this.kick();
      }
      this.setHovered(node);
    });

    const end = (e: PointerEvent) => {
      const p = local(e);
      this.pointers.delete(e.pointerId);
      const g = this.gesture;
      if (g?.type === 'pinch') {
        if (this.pointers.size < 2) this.gesture = null;
        this.emitView();
        return;
      }
      this.gesture = null;
      if (g?.type === 'drag') {
        g.node.fx = null;
        g.node.fy = null;
      }
      if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
      if (e.type === 'pointerup' && this.moved < 6) {
        const node = g?.type === 'drag' ? g.node : this.hitTest(p.x, p.y);
        const now = performance.now();
        if (node && this.lastTap?.node === node && now - this.lastTap.time < 420) {
          this.lastTap = null;
          this.opts.onActivate?.(node);
        } else {
          this.lastTap = node ? { node, time: now } : null;
          this.opts.onSelect?.(node);
        }
      }
      if (e.pointerType !== 'mouse') this.pointer.active = false;
      this.updateRunning();
    };
    on(this.canvas, 'pointerup', end);
    on(this.canvas, 'pointercancel', end);
  }

  // ───────────────────────────────── Coordinates

  /** 0–1 visibility factor for a screen point: lowered inside the preset's quiet zone (behind text). */
  private quiet(sx: number, sy: number): number {
    const zone = this.preset.style.quiet?.(this.width, this.height);
    if (!zone) return 1;
    const feather = zone.feather ?? 80;
    const dx = Math.max(zone.x - sx, 0, sx - (zone.x + zone.w));
    const dy = Math.max(zone.y - sy, 0, sy - (zone.y + zone.h));
    const t = Math.min(1, Math.hypot(dx, dy) / feather);
    const eased = t * t * (3 - 2 * t);
    return zone.alpha + (1 - zone.alpha) * eased;
  }

  private toWorld(x: number, y: number) {
    return { x: (x - this.view.x) / this.view.k, y: (y - this.view.y) / this.view.k };
  }

  private toScreen(node: { x: number; y: number }) {
    return { x: node.x * this.view.k + this.view.x, y: node.y * this.view.k + this.view.y };
  }

  // ───────────────────────────────── Forces

  private wander(alpha: number) {
    const amount = this.preset.motion.wander;
    if (this.reducedMotion || amount === 0) return;
    const t = performance.now();
    const k = 0.02 * amount * Math.max(alpha * 4, 0.12);
    for (const node of this.nodes) {
      node.vx = (node.vx ?? 0) + Math.cos(t * node.freq + node.phase) * k;
      node.vy = (node.vy ?? 0) + Math.sin(t * node.freq * 0.83 + node.phase * 1.7) * k;
    }
  }

  private pointerForce() {
    const radius = this.preset.motion.pointerRadius;
    if (!radius || !this.pointer.active || this.reducedMotion || this.gesture) return;
    const { x, y } = this.toWorld(this.pointer.x, this.pointer.y);
    for (const node of this.nodes) {
      if (node === this.hovered) continue;
      const dx = node.x - x;
      const dy = node.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius || d2 < 1) continue;
      const d = Math.sqrt(d2);
      const f = (1 - d / radius) ** 2 * 0.3;
      node.vx = (node.vx ?? 0) + (dx / d) * f;
      node.vy = (node.vy ?? 0) + (dy / d) * f;
    }
  }

  // ───────────────────────────────── Interaction

  private hitTest(x: number, y: number): SimNode | null {
    let best: SimNode | null = null;
    let bestD = Infinity;
    for (const node of this.nodes) {
      const s = this.toScreen(node);
      if (this.quiet(s.x, s.y) < 0.5) continue; // faint nodes behind text are not targets
      const d = Math.hypot(s.x - x, s.y - y);
      const reach = Math.max(node.r * this.view.k + 6, 12);
      if (d < reach && d < bestD) {
        best = node;
        bestD = d;
      }
    }
    return best;
  }

  private setHovered(node: SimNode | null) {
    if (node === this.hovered) return;
    this.hovered = node;
    this.canvas.style.cursor = node ? 'pointer' : this.preset.interaction.pan ? 'grab' : '';
    this.opts.onHover?.(node);
    this.requestDraw();
  }

  // ───────────────────────────────── Loop

  private updateRunning() {
    const busy = this.gesture !== null || this.animation !== null || this.lensSettling;
    const shouldRun = this.visible && !document.hidden && (!this.reducedMotion || busy);
    if (shouldRun) this.start();
    else this.stop();
  }

  /** Ensure frames are produced (also briefly in reduced-motion mode for gestures and transitions). */
  private kick() {
    if (this.running) return;
    if (this.reducedMotion) this.start();
    else this.updateRunning();
  }

  private start() {
    if (this.running || !this.visible || document.hidden) return;
    this.running = true;
    this.lastFrame = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(now - this.lastFrame, 64);
      this.lastFrame = now;
      if (!this.reducedMotion || this.gesture?.type === 'drag') this.sim.tick();
      this.updateView(now);
      this.updateEmphasis(dt);
      this.updatePulses(now, dt);
      this.draw(now);
      if (this.reducedMotion && !this.gesture && !this.animation && !this.lensSettling) {
        this.running = false;
        return;
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private requestDraw() {
    if (this.running || this.drawRequested) return;
    this.drawRequested = true;
    requestAnimationFrame((now) => {
      this.drawRequested = false;
      if (!this.running) this.draw(now);
    });
  }

  private updateView(now: number) {
    if (this.animation) {
      const t = Math.min(1, (now - this.animation.start) / 700);
      this.view = lerpTransform(this.animation.from, this.animation.to, easeOutCubic(t));
      if (t >= 1) this.animation = null;
      return;
    }
    const fit = this.computeFit();
    if (this.following && !this.gesture) this.view = this.reducedMotion ? fit : lerpTransform(this.view, fit, 0.05);
  }

  private targetEmphasis(node: SimNode) {
    return !this.lens || this.lens.has(node) ? 1 : 0;
  }

  private updateEmphasis(dt: number) {
    if (!this.lensSettling) return;
    const step = this.reducedMotion ? 1 : 1 - Math.exp(-dt / 160);
    let settled = true;
    for (const n of this.nodes) {
      const target = this.targetEmphasis(n);
      n.emphasis += (target - n.emphasis) * step;
      if (Math.abs(target - n.emphasis) > 0.01) settled = false;
      else n.emphasis = target;
    }
    if (settled) this.lensSettling = false;
  }

  private updatePulses(now: number, dt: number) {
    if (this.reducedMotion || !this.preset.motion.pulses || this.links.length === 0) return;
    if (now - this.lastPulse > 900 && this.pulses.length < 4 && now - this.startTime > 2400) {
      this.lastPulse = now;
      const link = this.links[Math.floor(Math.random() * this.links.length)]!;
      if (Math.random() < 0.35 + (link.strength ?? 0.5) * 0.6) {
        this.pulses.push({ link, t: 0, speed: 0.00022 + Math.random() * 0.00016, reverse: Math.random() < 0.3 });
      }
    }
    for (const pulse of this.pulses) pulse.t += pulse.speed * dt;
    this.pulses = this.pulses.filter((p) => p.t < 1);
  }

  // ───────────────────────────────── Drawing

  private measure = (text: string, font: string) => {
    const key = `${font}|${text}`;
    let w = this.measureCache.get(key);
    if (w === undefined) {
      this.ctx.font = font;
      w = this.ctx.measureText(text).width;
      this.measureCache.set(key, w);
    }
    return w;
  };

  private draw(now: number) {
    const { ctx, palette, preset, view } = this;
    const intro = preset.motion.intro && !this.reducedMotion;
    const elapsed = intro ? now - this.startTime : Infinity;
    const active = this.hovered ?? this.focused;
    const dim = preset.style.dimAlpha;
    // Lens emphasis and hover focus both modulate visibility; structure always stays faintly visible.
    const quietOf = new Map<SimNode, number>();
    if (preset.style.quiet) for (const n of this.nodes) { const s = this.toScreen(n); quietOf.set(n, this.quiet(s.x, s.y)); }
    const presence = (node: SimNode) => {
      const q = quietOf.get(node) ?? 1;
      const lensAlpha = dim + (1 - dim) * node.emphasis;
      if (!active) return lensAlpha * q;
      return (node === active || active.neighbours.has(node.id) ? 1 : Math.min(lensAlpha, dim)) * Math.max(q, node === active ? 1 : 0);
    };
    const stagger = Math.min(1800, this.nodes.length * 55) / Math.max(this.nodes.length - 1, 1);
    const appear = (node: SimNode) => easeOutCubic((elapsed - 250 - node.order * stagger) / 1100);
    const px = 1 / view.k;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.setTransform(this.dpr * view.k, 0, 0, this.dpr * view.k, this.dpr * view.x, this.dpr * view.y);

    // Edges
    ctx.lineCap = 'round';
    for (const link of this.links) {
      const a = Math.min(appear(link.source), appear(link.target));
      if (a <= 0) continue;
      const touches = !!active && (link.source === active || link.target === active);
      const s = link.strength ?? 0.5;
      const lensAlpha = Math.min(presence(link.source), presence(link.target));
      ctx.globalAlpha = a * (touches ? 0.9 : preset.style.edgeAlpha * (0.55 + s * 0.45) * lensAlpha);
      ctx.strokeStyle = touches ? this.colorOf(active!) : palette.edge;
      ctx.lineWidth = (touches ? 1.3 : 0.8) * px;
      ctx.beginPath();
      ctx.moveTo(link.source.x, link.source.y);
      ctx.lineTo(link.source.x + (link.target.x - link.source.x) * a, link.source.y + (link.target.y - link.source.y) * a);
      ctx.stroke();
    }

    // Pulses
    for (const pulse of this.pulses) {
      const { source, target } = pulse.link;
      const t = pulse.reverse ? 1 - pulse.t : pulse.t;
      ctx.globalAlpha = Math.sin(pulse.t * Math.PI) * 0.85 * Math.min(presence(source), presence(target));
      ctx.fillStyle = this.colorOf(pulse.reverse ? target : source);
      ctx.beginPath();
      ctx.arc(source.x + (target.x - source.x) * t, source.y + (target.y - source.y) * t, 1.8 * px, 0, TAU);
      ctx.fill();
    }

    // Nodes (least important first so hubs sit on top)
    const ordered = [...this.nodes].sort((a, b) => a.importance - b.importance);
    for (const node of ordered) {
      const a = appear(node);
      if (a <= 0) continue;
      const color = this.colorOf(node);
      const lensBoost = this.lens && node.emphasis > 0.5 ? 1.12 : 1;
      const r = Math.max(node.r, 1.4 * px) * (0.4 + 0.6 * a) * (node === active ? 1.2 : lensBoost);
      const alpha = a * presence(node);

      if (preset.style.halo && (node === active || node.importance > 0.72 || (node.prominence ?? 0) >= 2 || (this.lens && node.emphasis > 0.5))) {
        ctx.globalAlpha = alpha * (node === active ? 0.22 : 0.09);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r * 2.3, 0, TAU);
        ctx.fill();
      }

      ctx.globalAlpha = alpha;
      if (node.kind === 'direction') {
        // Future directions: open rings, not yet "filled in".
        ctx.fillStyle = palette.bg;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3 * px;
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, TAU);
        ctx.fill();
      }
      if (node === this.focused) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = palette.labelStrong;
        ctx.lineWidth = 1.2 * px;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r + 3 * px, 0, TAU);
        ctx.stroke();
      }
    }

    if (preset.labels.base > 0 || active) this.drawLabels(appear, active, presence);
    ctx.globalAlpha = 1;
  }

  private drawLabels(appear: (n: SimNode) => number, active: SimNode | null, presence: (n: SimNode) => number) {
    const { ctx, palette, preset, view } = this;
    const size = preset.labels.fontSize;
    const zoomRatio = view.k / this.fitK;
    const budget = active ? 0 : labelBudget(preset.labels.base, zoomRatio, this.nodes.length);

    const forced = new Set<SimNode>();
    if (active) {
      forced.add(active);
      if (preset.labels.neighbours) active.neighbours.forEach((id) => forced.add(this.byId.get(id)!));
    }
    if (this.focused) forced.add(this.focused);

    const candidates: LabelCandidate<SimNode>[] = [];
    const obstacles: Obstacle[] = [];
    for (const node of this.nodes) {
      const s = this.toScreen(node);
      const r = Math.max(node.r * view.k, 1.4);
      obstacles.push({ x: s.x, y: s.y, r });
      if (appear(node) <= 0.2) continue;
      const isForced = forced.has(node);
      if (!isForced && this.quiet(s.x, s.y) < 0.9) continue; // keep text areas clear
      // Under a lens, labels favour the emphasised nodes.
      const inLens = !this.lens || node.emphasis > 0.5;
      if (!isForced && (node.order >= budget || !inLens)) continue;
      const strong = node === active || node === this.focused;
      const hub = node.importance > 0.72 || (node.prominence ?? 0) >= 2;
      candidates.push({
        item: node,
        // Roughly 0.55em per character: never wider than the free area on narrow screens.
        text: truncate(node.label, Math.min(strong ? 64 : 38, Math.floor((this.freeArea().w - 24) / ((strong ? size + 1 : size) * 0.55)))),
        x: s.x,
        y: s.y,
        r,
        priority: (strong ? 10 : 0) + (node.prominence ?? 0) * 0.5 + node.importance,
        // The selection's own label is always drawn; its neighbours' labels only where they fit.
        forced: isForced && strong,
        preferred: isForced && !strong,
        font: `${strong || hub ? 500 : 400} ${strong ? size + 1 : size}px ${palette.font}`,
      });
    }

    const placed = placeLabels(candidates, this.measure, {
      height: size + 3,
      gap: 4,
      margin: 4,
      viewport: { w: this.width, h: this.height },
      max: preset.labels.max,
      obstacles,
      ...(this.occlusion ? { blocked: [this.occlusion] } : {}),
    });

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.lineJoin = 'round';
    for (const label of placed) {
      const node = label.candidate.item;
      const strong = node === active || node === this.focused;
      ctx.font = label.candidate.font;
      ctx.textAlign = label.align;
      ctx.textBaseline = label.baseline;
      ctx.globalAlpha =
        appear(node) * (strong ? 1 : label.candidate.forced || label.candidate.preferred ? 0.92 : preset.labels.alpha * Math.max(presence(node), 0.4));
      // A soft knock-out keeps labels legible over edges.
      ctx.lineWidth = 3;
      ctx.strokeStyle = palette.bg;
      ctx.strokeText(label.candidate.text, label.tx, label.ty);
      ctx.fillStyle = strong ? palette.labelStrong : palette.label;
      ctx.fillText(label.candidate.text, label.tx, label.ty);
    }
  }
}
