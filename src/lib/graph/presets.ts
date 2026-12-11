/**
 * Presentation presets: everything that differs between the atmospheric
 * homepage graph and the detailed graph explorer lives here, not in the
 * renderer.
 */
import { LAYOUT_PRESETS, type LayoutPreset, type Rect } from './layout';

export interface PresentationPreset {
  layout: LayoutPreset;
  fit: {
    /** Screen padding around the fitted graph (px). */
    padding: number;
    maxScale: number;
    /** Region of the canvas the graph is fitted into. Defaults to the whole canvas. */
    region?: (width: number, height: number) => Rect;
    /** Keep re-fitting smoothly while the layout moves (until the visitor zooms or pans). */
    follow: boolean;
  };
  labels: {
    /** Unforced labels at the fitted overview; grows with zoom². */
    base: number;
    /** Hard cap on unforced labels. */
    max: number;
    fontSize: number;
    /** Show labels of the hovered node's neighbours. */
    neighbours: boolean;
    /** Opacity of unforced labels. */
    alpha: number;
  };
  motion: {
    /** Organic drift amplitude (0 disables). */
    wander: number;
    /** Signals travelling along edges. */
    pulses: boolean;
    /** Nodes bloom in by importance on first load. */
    intro: boolean;
    /** Pointer gently parts nearby nodes (world units, 0 disables). */
    pointerRadius: number;
    /** Simulation alpha floor that keeps the layout alive. */
    alphaFloor: number;
  };
  interaction: {
    zoom: boolean;
    pan: boolean;
    drag: boolean;
    minZoomRatio: number;
    maxZoomRatio: number;
  };
  style: {
    edgeAlpha: number;
    dimAlpha: number;
    halo: boolean;
    /**
     * Quiet zone (screen px) where nodes fade to `alpha` and no labels are
     * placed: keeps text laid over a full-bleed graph readable.
     */
    quiet?: (width: number, height: number) => (Rect & { alpha: number; feather?: number }) | null;
  };
}

export const AMBIENT: PresentationPreset = {
  layout: LAYOUT_PRESETS.ambient,
  fit: {
    padding: 24,
    maxScale: 2.4,
    // Desktop: full-bleed, the network spreading across the viewport, weighted
    // to the right of the headline and allowed to run close to the edges.
    // Mobile: the full band.
    region: (w, h) => (w >= 960 ? { x: w * 0.24, y: h * 0.02, w: w * 0.78, h: h * 0.93 } : { x: 0, y: 0, w, h }),
    follow: true,
  },
  labels: { base: 6, max: 9, fontSize: 11.5, neighbours: true, alpha: 0.78 },
  motion: { wander: 1, pulses: true, intro: true, pointerRadius: 90, alphaFloor: 0.02 },
  interaction: { zoom: false, pan: false, drag: false, minZoomRatio: 1, maxZoomRatio: 1 },
  style: {
    edgeAlpha: 0.75,
    dimAlpha: 0.22,
    halo: true,
    // The headline column: nodes fade to a whisper there and carry no labels.
    quiet: (w, h) => (w >= 960 ? { x: 0, y: h * 0.3, w: Math.min(w * 0.46, 720), h: h * 0.62, alpha: 0.16, feather: 120 } : null),
  },
};

export const EXPLORER: PresentationPreset = {
  layout: LAYOUT_PRESETS.explorer,
  // Keep the zoom controls (top) and the category legend (bottom, wide screens) clear.
  fit: { padding: 40, maxScale: 2.2, follow: true, region: (w, h) => (w >= 768 ? { x: 0, y: 44, w, h: h - 44 - 76 } : { x: 0, y: 44, w, h: h - 44 }) },
  labels: { base: 24, max: 160, fontSize: 12, neighbours: true, alpha: 0.85 },
  motion: { wander: 0.35, pulses: false, intro: true, pointerRadius: 0, alphaFloor: 0.004 },
  interaction: { zoom: true, pan: true, drag: true, minZoomRatio: 0.4, maxZoomRatio: 8 },
  style: { edgeAlpha: 0.9, dimAlpha: 0.14, halo: true },
};

/**
 * Content pages: the same living network, far more subdued, behind the text.
 * No labels, no interaction, very slow drift; the page's scrim keeps it quiet.
 */
export const BACKDROP: PresentationPreset = {
  layout: LAYOUT_PRESETS.ambient,
  fit: {
    padding: 24,
    maxScale: 1.4,
    // Kept in the right-hand margin, clear of the reading column.
    region: (w, h) => (w >= 960 ? { x: w * 0.7, y: h * 0.1, w: w * 0.3, h: h * 0.8 } : { x: 0, y: h * 0.05, w, h: h * 0.6 }),
    follow: true,
  },
  labels: { base: 0, max: 0, fontSize: 11, neighbours: false, alpha: 0 },
  motion: { wander: 0.6, pulses: false, intro: false, pointerRadius: 0, alphaFloor: 0.012 },
  interaction: { zoom: false, pan: false, drag: false, minZoomRatio: 1, maxZoomRatio: 1 },
  style: { edgeAlpha: 0.6, dimAlpha: 0.25, halo: false },
};

/**
 * Homepage preview: a small, framed window onto the network. A few labels, gentle
 * drift and pulses; hovering highlights a neighbourhood and selecting a node
 * opens it in the explorer. No zoom or pan: the explorer is one click away.
 */
export const PREVIEW: PresentationPreset = {
  layout: LAYOUT_PRESETS.ambient,
  fit: { padding: 28, maxScale: 1.8, follow: true },
  labels: { base: 4, max: 6, fontSize: 11, neighbours: true, alpha: 0.75 },
  motion: { wander: 0.8, pulses: true, intro: true, pointerRadius: 60, alphaFloor: 0.015 },
  interaction: { zoom: false, pan: false, drag: false, minZoomRatio: 1, maxZoomRatio: 1 },
  style: { edgeAlpha: 0.75, dimAlpha: 0.22, halo: true },
};

export const PRESETS = { ambient: AMBIENT, explorer: EXPLORER, backdrop: BACKDROP, preview: PREVIEW } as const;
export type PresetName = keyof typeof PRESETS;
