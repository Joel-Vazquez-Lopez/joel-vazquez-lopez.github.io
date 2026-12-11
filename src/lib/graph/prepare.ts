import {
  LINK_TYPES,
  NODE_KINDS,
  RELATION_KINDS,
  SECTION_ALIASES,
  SECTION_KEYS,
  defaultSections,
  type CategoryDef,
  type GraphDataset,
  type GraphEdge,
  type GraphNode,
} from './types';

export { defaultSections };

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATUSES = new Set(['active', 'complete', 'planned', 'exploratory']);
const SAFE_URL = /^(https:\/\/[^\s"'<>]+|\/[a-z0-9\-/#._~]*)$/i;

/**
 * Validates a dataset at build time and returns a clean copy.
 *
 * - Rebuilds every node and edge from an explicit list of allowed fields, so
 *   unexpected properties in an exported file never reach the page.
 * - Drops any node not explicitly marked `visibility: 'public'`, and edges whose
 *   endpoints are missing.
 * - Fills in categories: each node gets one, and `meta.categories` always
 *   defines the colours the renderer and legends use.
 * - Throws on structural errors so a broken export fails the build instead of
 *   shipping silently.
 */
export function prepareGraph(dataset: GraphDataset, defaults: Record<string, CategoryDef> = {}): GraphDataset {
  const categories: Record<string, CategoryDef> = { ...defaults, ...(dataset.meta.categories ?? {}) };
  const seen = new Set<string>();
  const nodes: GraphNode[] = [];

  for (const raw of dataset.nodes) {
    if (!ID_PATTERN.test(raw.id)) throw new Error(`[graph] Invalid node id "${raw.id}". Use lowercase kebab-case.`);
    if (seen.has(raw.id)) throw new Error(`[graph] Duplicate node id "${raw.id}".`);
    seen.add(raw.id);
    if ((raw.visibility as string) !== 'public') continue;
    if (!NODE_KINDS.includes(raw.kind)) throw new Error(`[graph] Node "${raw.id}" has unknown kind "${raw.kind}".`);
    if (typeof raw.label !== 'string' || !raw.label.trim()) throw new Error(`[graph] Node "${raw.id}" has no label.`);

    // Accept the legacy single `category` field as well as `categories`.
    const legacy = (raw as GraphNode & { category?: string }).category;
    const nodeCategories = [...new Set(raw.categories?.length ? raw.categories : [legacy ?? raw.kind])];
    for (const category of nodeCategories) {
      if (!categories[category]) throw new Error(`[graph] Node "${raw.id}" uses undefined category "${category}".`);
    }
    const sections = (raw.sections?.length ? raw.sections : defaultSections(raw.kind, raw.source)).map(
      (s) => SECTION_ALIASES[s as string] ?? s,
    );
    for (const section of sections) {
      if (!SECTION_KEYS.includes(section)) throw new Error(`[graph] Node "${raw.id}" uses unknown section "${section}".`);
    }

    const node: GraphNode = {
      id: raw.id,
      label: raw.label.trim(),
      kind: raw.kind,
      categories: nodeCategories,
      sections: [...new Set(sections)],
      visibility: 'public',
      source: raw.source,
    };
    if (typeof raw.summary === 'string' && raw.summary.trim()) node.summary = raw.summary.trim();
    if (typeof raw.url === 'string') {
      if (!SAFE_URL.test(raw.url)) throw new Error(`[graph] Node "${raw.id}" has an unsafe url.`);
      node.url = raw.url;
    }
    if (Array.isArray(raw.links)) {
      const links = raw.links.filter((l) => l && LINK_TYPES.includes(l.type) && typeof l.url === 'string');
      for (const l of links) if (!SAFE_URL.test(l.url)) throw new Error(`[graph] Node "${raw.id}" has an unsafe ${l.type} link.`);
      const seenUrls = new Set<string>();
      node.links = links
        .filter((l) => !seenUrls.has(l.url) && seenUrls.add(l.url))
        .map((l) => (typeof l.label === 'string' && l.label.trim() ? { type: l.type, url: l.url, label: l.label.trim() } : { type: l.type, url: l.url }));
      if (node.links.length === 0) delete node.links;
    }
    if (typeof raw.statusLabel === 'string' && raw.statusLabel.trim()) node.statusLabel = raw.statusLabel.trim();
    if (Array.isArray(raw.tags)) node.tags = raw.tags.filter((t) => typeof t === 'string');
    if (raw.status && STATUSES.has(raw.status)) node.status = raw.status;
    if (typeof raw.weight === 'number') node.weight = Math.min(5, Math.max(1, raw.weight));
    if (typeof raw.community === 'number') node.community = raw.community;
    if (typeof raw.prominence === 'number') node.prominence = Math.min(3, Math.max(0, Math.round(raw.prominence)));
    if (
      Array.isArray(raw.position) &&
      raw.position.length === 2 &&
      raw.position.every((v) => typeof v === 'number' && Number.isFinite(v))
    ) {
      node.position = [raw.position[0], raw.position[1]];
    }
    nodes.push(node);
  }

  const ids = new Set(nodes.map((node) => node.id));
  const edges: GraphEdge[] = [];
  for (const raw of dataset.edges) {
    if (!ids.has(raw.source) || !ids.has(raw.target) || raw.source === raw.target) continue;
    if (!RELATION_KINDS.includes(raw.relation)) throw new Error(`[graph] Edge ${raw.source} → ${raw.target}: unknown relation.`);
    const edge: GraphEdge = { source: raw.source, target: raw.target, relation: raw.relation };
    if (typeof raw.strength === 'number') edge.strength = Math.min(1, Math.max(0, raw.strength));
    if (typeof raw.label === 'string') edge.label = raw.label;
    edges.push(edge);
  }

  const used = new Set(nodes.flatMap((n) => n.categories!));
  const meta = {
    ...dataset.meta,
    categories: Object.fromEntries(Object.entries(categories).filter(([key]) => used.has(key))),
  };
  return { meta, nodes, edges };
}

/** Number of edges touching each node id. */
export function degreeMap(dataset: GraphDataset): Map<string, number> {
  const degree = new Map<string, number>();
  for (const { source, target } of dataset.edges) {
    degree.set(source, (degree.get(source) ?? 0) + 1);
    degree.set(target, (degree.get(target) ?? 0) + 1);
  }
  return degree;
}

/** Legend entries for the categories actually present, in a stable order. */
export function legendItems(dataset: GraphDataset) {
  const order = new Map(NODE_KINDS.map((k, i) => [k, i]));
  return Object.entries(dataset.meta.categories ?? {})
    .map(([key, def]) => ({ key, ...def }))
    .sort((a, b) => (order.get(a.kind) ?? 99) - (order.get(b.kind) ?? 99) || a.label.localeCompare(b.label));
}
