/**
 * Shared label selection and collision avoidance (screen space).
 *
 * Used by the website renderer AND inlined into the private preview. Keep it
 * free of runtime imports.
 *
 * - Progressive disclosure: at the fitted overview only the most important
 *   labels are candidates; the budget grows with zoom (∝ zoom²).
 * - Forced labels (hovered, selected, neighbours of the focus) are placed first.
 * - Greedy placement in priority order: each label tries below, above, right
 *   and left of its node, and is dropped if every position collides with an
 *   already placed label or a more important node.
 */

export interface LabelCandidate<T = unknown> {
  item: T;
  text: string;
  /** Screen position of the node centre. */
  x: number;
  y: number;
  /** Screen radius of the node. */
  r: number;
  /** Higher is placed first. */
  priority: number;
  /** Placed even if it collides (still uses the least crowded position). */
  forced?: boolean;
  /** Outside the budget and placed first, but only where it does not overlap another label (e.g. neighbours of the selection). */
  preferred?: boolean;
  font: string;
}

export interface PlacedLabel<T = unknown> {
  candidate: LabelCandidate<T>;
  x: number;
  y: number;
  w: number;
  h: number;
  align: CanvasTextAlign;
  baseline: CanvasTextBaseline;
  /** Text anchor point. */
  tx: number;
  ty: number;
}

export interface Obstacle {
  x: number;
  y: number;
  r: number;
}

export interface PlaceOptions {
  /** Screen rectangles labels must not enter (e.g. an overlaid panel). */
  blocked?: Array<{ x: number; y: number; w: number; h: number }>;
  /** Label line height in px. */
  height: number;
  /** Gap between node edge and label. */
  gap: number;
  /** Extra spacing between labels. */
  margin: number;
  viewport: { w: number; h: number };
  /** Hard cap on unforced labels. */
  max: number;
  /** Node circles labels should not cover. */
  obstacles?: Obstacle[];
}

/** How many unforced labels to consider at a given zoom relative to the fitted overview. */
export function labelBudget(base: number, zoomRatio: number, total: number, growth = 2): number {
  return Math.min(total, Math.round(base * Math.pow(Math.max(zoomRatio, 0.25), growth)));
}

export function placeLabels<T>(
  candidates: LabelCandidate<T>[],
  measure: (text: string, font: string) => number,
  options: PlaceOptions,
): PlacedLabel<T>[] {
  const { height, gap, margin, viewport } = options;
  const cell = 96;
  const grid = new Map<string, Array<{ x: number; y: number; w: number; h: number }>>();
  const keys = (b: { x: number; y: number; w: number; h: number }) => {
    const out: string[] = [];
    for (let gx = Math.floor(b.x / cell); gx <= Math.floor((b.x + b.w) / cell); gx++) {
      for (let gy = Math.floor(b.y / cell); gy <= Math.floor((b.y + b.h) / cell); gy++) out.push(`${gx},${gy}`);
    }
    return out;
  };
  const overlapsLabel = (b: { x: number; y: number; w: number; h: number }) =>
    keys(b).some((key) =>
      (grid.get(key) ?? []).some(
        (o) => b.x < o.x + o.w + margin && b.x + b.w + margin > o.x && b.y < o.y + o.h + margin && b.y + b.h + margin > o.y,
      ),
    );
  const obstacles = options.obstacles ?? [];
  const blocked = options.blocked ?? [];
  const inside = (b: { x: number; y: number; w: number; h: number }) =>
    b.x >= margin && b.y >= margin && b.x + b.w <= viewport.w - margin && b.y + b.h <= viewport.h - margin;
  const hidden = (b: { x: number; y: number; w: number; h: number }) =>
    blocked.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  const coversNode = (b: { x: number; y: number; w: number; h: number }, own: LabelCandidate<T>) =>
    obstacles.some((o) => {
      if (o.x === own.x && o.y === own.y) return false;
      const cx = Math.max(b.x, Math.min(o.x, b.x + b.w));
      const cy = Math.max(b.y, Math.min(o.y, b.y + b.h));
      return (cx - o.x) ** 2 + (cy - o.y) ** 2 < (o.r + 1) ** 2;
    });
  const insert = (b: { x: number; y: number; w: number; h: number }) =>
    keys(b).forEach((key) => {
      const list = grid.get(key);
      if (list) list.push(b);
      else grid.set(key, [b]);
    });

  const rank = (c: LabelCandidate<T>) => (c.forced ? 2 : c.preferred ? 1 : 0);
  const sorted = [...candidates].sort((a, b) => rank(b) - rank(a) || b.priority - a.priority);
  const placed: PlacedLabel<T>[] = [];
  let unforced = 0;

  for (const c of sorted) {
    if (!c.forced && !c.preferred && unforced >= options.max) break;
    // Off-screen nodes never get labels.
    if (c.x < -50 || c.y < -50 || c.x > viewport.w + 50 || c.y > viewport.h + 50) continue;
    const w = measure(c.text, c.font);
    const positions: Array<Omit<PlacedLabel<T>, 'candidate'>> = [
      { x: c.x - w / 2, y: c.y + c.r + gap, w, h: height, align: 'center', baseline: 'top', tx: c.x, ty: c.y + c.r + gap },
      { x: c.x - w / 2, y: c.y - c.r - gap - height, w, h: height, align: 'center', baseline: 'top', tx: c.x, ty: c.y - c.r - gap - height },
      { x: c.x + c.r + gap, y: c.y - height / 2, w, h: height, align: 'left', baseline: 'top', tx: c.x + c.r + gap, ty: c.y - height / 2 },
      { x: c.x - c.r - gap - w, y: c.y - height / 2, w, h: height, align: 'right', baseline: 'top', tx: c.x - c.r - gap, ty: c.y - height / 2 },
    ];
    // Never clip at the canvas edge or slide under an overlay (e.g. the details panel).
    const fits = (p: { x: number; y: number; w: number; h: number }) => inside(p) && !hidden(p);
    let chosen = positions.find((p) => fits(p) && !overlapsLabel(p) && !coversNode(p, c));
    if (!chosen && c.preferred) chosen = positions.find((p) => fits(p) && !overlapsLabel(p));
    if (!chosen && c.forced) {
      chosen = positions.find((p) => fits(p) && !overlapsLabel(p)) ?? positions.find(fits);
      if (!chosen) {
        // Clamp the preferred position into the visible area.
        const p = { ...positions[0]! };
        const dx = Math.min(Math.max(p.x, margin), viewport.w - margin - p.w) - p.x;
        p.x += dx;
        p.tx += dx;
        if (!hidden(p)) chosen = p;
      }
    }
    if (!chosen) continue;
    insert(chosen);
    placed.push({ candidate: c, ...chosen });
    if (!c.forced && !c.preferred) unforced++;
  }
  return placed;
}
