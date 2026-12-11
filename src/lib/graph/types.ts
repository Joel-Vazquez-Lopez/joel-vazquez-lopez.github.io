/**
 * Knowledge-graph data model.
 *
 * This module is the contract between the data layer (src/data/graph) and the
 * presentation layer (src/lib/graph/renderer.ts, src/components/graph). It has
 * no runtime dependencies so it can also be imported by a future Obsidian
 * export script.
 */

/** What a node represents. */
export type NodeKind =
  | 'project' // a research project
  | 'publication' // a paper, preprint, thesis, talk or report
  | 'concept' // an idea or topic
  | 'method' // a technique, model family or experimental method
  | 'repository' // a code or data repository
  | 'direction' // a future research direction / open question
  | 'note'; // an explicitly approved public note

/** Typed, directed relationship: `source` —relation→ `target`. */
export type RelationKind =
  | 'builds-on' // source extends / depends on target
  | 'uses-method' // source applies the method target
  | 'explores' // source investigates the concept target
  | 'implements' // source (repository) implements target
  | 'published-as' // source (project) produced publication target
  | 'cites' // source (publication) cites target
  | 'leads-to' // source motivates the future direction target
  | 'related-to'; // weak, undirected association

/** Where a node came from. Only `obsidian` nodes pass through the export allowlist. */
export type NodeSource = 'illustrative' | 'manual' | 'obsidian';

/**
 * Site sections a node belongs to — the "perspectives" over one graph.
 * Independent of kind, categories, community and status: a paper can be in
 * research, publications and projects at once.
 */
/**
 * Aspects of the site a node can belong to (several at once). `education`
 * feeds the CV page; `personal` covers personal and creative interests.
 */
export type SectionKey = 'research' | 'publications' | 'projects' | 'knowledge' | 'education' | 'personal';

export const SECTION_KEYS: readonly SectionKey[] = ['research', 'publications', 'projects', 'knowledge', 'education', 'personal'];

/** Former section names still accepted in data. */
export const SECTION_ALIASES: Record<string, SectionKey> = { about: 'personal', cv: 'education' };

/** Lifecycle of a project or direction. */
export type NodeStatus = 'active' | 'complete' | 'planned' | 'exploratory';

export const NODE_KINDS: readonly NodeKind[] = [
  'project',
  'publication',
  'concept',
  'method',
  'repository',
  'direction',
  'note',
];

export const RELATION_KINDS: readonly RelationKind[] = [
  'builds-on',
  'uses-method',
  'explores',
  'implements',
  'published-as',
  'cites',
  'leads-to',
  'related-to',
];

/** Kinds of resource a node can link to; each is labelled and shown in the details panel. */
export type LinkType =
  | 'page' // a page on this site
  | 'paper'
  | 'pdf'
  | 'doi'
  | 'github'
  | 'code' // source code hosted elsewhere
  | 'dataset'
  | 'demo'
  | 'notebook'
  | 'youtube'
  | 'video'
  | 'slides'
  | 'documentation'
  | 'website';

export const LINK_TYPES: readonly LinkType[] = [
  'page', 'paper', 'pdf', 'doi', 'github', 'code', 'dataset', 'demo', 'notebook', 'youtube', 'video', 'slides', 'documentation', 'website',
];

export const LINK_LABELS: Record<LinkType, string> = {
  page: 'Page on this site',
  paper: 'Paper',
  pdf: 'PDF',
  doi: 'DOI',
  github: 'GitHub',
  code: 'Code',
  dataset: 'Dataset',
  demo: 'Demo',
  notebook: 'Notebook',
  youtube: 'YouTube',
  video: 'Video',
  slides: 'Slides',
  documentation: 'Documentation',
  website: 'Website',
};

/** Which link a double-click opens when a node has no explicit `url`: first match wins. */
export const PRIMARY_LINK_ORDER: readonly LinkType[] = [
  'page', 'paper', 'demo', 'github', 'code', 'dataset', 'notebook', 'website', 'documentation', 'youtube', 'video', 'pdf', 'doi', 'slides',
];

/** A typed resource link. `label` overrides the default type label (e.g. "Script (episode 2.1)"). */
export interface NodeLink {
  type: LinkType;
  url: string;
  label?: string;
}

/** A configurable visual category (src/data/graph/categories.json). */
export interface CategoryDef {
  label: string;
  /** Semantic kind: controls shape (e.g. directions are open rings) and defaults. */
  kind: NodeKind;
  color: { dark: string; light: string };
}

export interface GraphNode {
  /** Stable, URL-safe identifier (kebab-case). Used in /graph#<id> links. */
  id: string;
  label: string;
  kind: NodeKind;
  /** One or two sentences shown on hover / in the graph page detail panel. */
  summary?: string;
  /** Primary resource: an internal page (e.g. /projects/foo) or external URL. Opened on double-click. */
  url?: string;
  /** Typed resource links (GitHub, paper, dataset, demo…), shown in the details panel. */
  links?: NodeLink[];
  /** Human-readable status shown in the details panel (e.g. "Published", "Prototype"); more specific than `status`. */
  statusLabel?: string;
  tags?: string[];
  status?: NodeStatus;
  /**
   * Semantic categories (keys into `meta.categories`); a node may have several.
   * The first is the primary category and sets the node's colour.
   * Defaults to [kind].
   */
  categories?: string[];
  /** Site sections the node appears in. Defaults are derived from kind and source. */
  sections?: SectionKey[];
  /** Topology-derived community index from graph analysis (0 = largest). Never hand-assigned. */
  community?: number;
  /**
   * Topology-derived importance, 1 (peripheral) – 5 (hub), computed from the
   * public graph's structure (PageRank). Drives node size.
   */
  weight?: number;
  /**
   * Manually assigned professional prominence, 0 (none) – 3 (headline), set
   * during curation. Independent of topology: it drives label priority and a
   * subtle accent, never node size.
   */
  prominence?: number;
  /**
   * Persisted layout position (world units) from the last export, so the map
   * keeps its shape across successive exports. Optional.
   */
  position?: [number, number];
  /**
   * Must be `public` to be rendered. The type exists so that an exporter can
   * mark nodes explicitly; anything else is dropped by `prepareGraph`.
   */
  visibility: 'public';
  source: NodeSource;
}

export interface GraphEdge {
  source: string;
  target: string;
  relation: RelationKind;
  /** Optional strength 0–1, affects link distance and opacity. */
  strength?: number;
  label?: string;
}

export interface GraphDatasetMeta {
  /** Schema version, bumped on breaking changes to this file. */
  schema: 1;
  title: string;
  description: string;
  /** True while the dataset is placeholder data. Surfaces a visible notice in the UI. */
  illustrative: boolean;
  /** ISO date string. */
  updated: string;
  /** Category definitions used by the nodes (labels and theme colours). */
  categories?: Record<string, CategoryDef>;
  /** Number of detected communities, when computed. */
  communities?: number;
  /** Which tool produced the dataset. */
  generator?: 'manual' | 'obsidian-export';
  /** Snapshot lineage: what changed since the previous export (public ids only). */
  snapshot?: { previous?: string; added: string[]; removed: string[] };
}

export interface GraphDataset {
  meta: GraphDatasetMeta;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Human-readable labels, shared by legends and accessible fallbacks. */
export const NODE_KIND_LABELS: Record<NodeKind, string> = {
  project: 'Project',
  publication: 'Publication',
  concept: 'Concept',
  method: 'Method',
  repository: 'Repository',
  direction: 'Future direction',
  note: 'Note',
};

export const RELATION_LABELS: Record<RelationKind, string> = {
  'builds-on': 'builds on',
  'uses-method': 'uses method',
  explores: 'explores',
  implements: 'implements',
  'published-as': 'published as',
  cites: 'cites',
  'leads-to': 'leads to',
  'related-to': 'related to',
};

/**
 * Default aspects when none are given explicitly. Aspects are perspectives,
 * not types: e.g. a publication also belongs to Research.
 */
export function defaultSections(kind: NodeKind, source: NodeSource): SectionKey[] {
  switch (kind) {
    case 'publication':
      return ['publications', 'research'];
    case 'project':
      return ['projects', 'research'];
    case 'repository':
      return ['projects'];
    case 'direction':
      return ['research'];
    default:
      return source === 'obsidian' ? ['knowledge'] : ['research'];
  }
}
