/**
 * PUBLIC export: turns the private vault graph into a sanitised GraphDataset.
 *
 * Privacy model (allowlist, never denylist):
 * - A note is public only if explicitly approved: `publish: true` in the
 *   external approval manifest (kept outside the repo, see manifest.ts),
 *   `site-publish: true` in its frontmatter, or a line in a legacy allowlist
 *   file. `site-publish: false` in the note always wins.
 * - Unresolved link targets (links to notes that don't exist) are public only
 *   if approved individually in the manifest; their edges only to approved notes.
 * - Output nodes are built field by field from approved values only: public
 *   id, title, optional approved description/url/tags, category, topology
 *   weight and community. No paths, folders, filenames (unless the title is
 *   the approved note's own name), body text, timestamps or other metadata.
 * - Edges are kept only when BOTH endpoints are public. No transitive edges
 *   through private notes are inferred, so hidden notes leave no trace.
 * - Importance and communities are computed on the public subgraph only, so
 *   they do not encode the shape of the private vault.
 * - A final leak check fails the export if any output string looks like a
 *   path or a Markdown filename.
 */
import { importanceWeights, louvain, pagerank, type WeightedEdge } from './analysis.ts';
import { computePositions } from './positions.ts';
import type { VaultGraph } from './types.ts';
import { unresolvedKey, type Manifest, type ManifestEntry } from './manifest.ts';
import {
  NODE_KINDS,
  RELATION_KINDS,
  SECTION_ALIASES,
  SECTION_KEYS,
  type CategoryDef,
  type GraphDataset,
  type GraphEdge,
  type GraphNode,
  type NodeKind,
  type NodeStatus,
  type RelationKind,
  type SectionKey,
} from '../../../src/lib/graph/types.ts';

export const PREFIX = 'site-';
export const APPROVAL_KEYS = new Set([
  'site-publish',
  'site-id',
  'site-title',
  'site-description',
  'site-category',
  'site-categories',
  'site-sections',
  'site-url',
  'site-tags',
  'site-links',
  ...RELATION_KINDS.map((r) => `${PREFIX}${r}`),
]);

export interface CategoriesFile {
  default: string;
  categories: Record<string, CategoryDef>;
}

export interface CuratedNode {
  id: string;
  label: string;
  /** Legacy single category; prefer `categories`. */
  category?: string;
  categories?: string[];
  sections?: SectionKey[];
  kind?: NodeKind;
  summary?: string;
  url?: string;
  tags?: string[];
  status?: NodeStatus;
  /** Topology weight override (1–5); prefer leaving it to the analysis. */
  weight?: number;
  /** Manual professional prominence 0–3. */
  prominence?: number;
}

export interface CuratedFile {
  nodes: CuratedNode[];
  edges: Array<{ source: string; target: string; relation?: RelationKind; strength?: number }>;
}

export interface ExportOptions {
  categories: CategoriesFile;
  curated: CuratedFile;
  /** Lower-cased vault-relative paths approved via a local allowlist file. */
  allowlist?: Set<string>;
  /** External approval manifest (preferred). */
  manifest?: Manifest;
  /** The previous public export, for stable positions and snapshot lineage. */
  previous?: GraphDataset;
  today?: string;
}

export interface ApprovedEntry {
  index: number;
  id: string;
  title: string;
  via: 'frontmatter' | 'allowlist' | 'manifest';
  /** -1 for notes; for unresolved targets the index into graph.unresolved. */
  unresolved?: number;
  titleFromFilename: boolean;
}

export interface ExportResult {
  dataset: GraphDataset;
  approved: ApprovedEntry[];
  errors: string[];
  warnings: string[];
}

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATUSES = new Set(['active', 'complete', 'planned', 'exploratory']);
const SAFE_URL = /^(https:\/\/[^\s"'<>]+|\/[a-z0-9\-/#._~]*)$/i;

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

const str = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v.trim() || undefined;
  if (typeof v === 'number') return String(v);
  return undefined;
};

const list = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v == null ? [] : [v]).map(str).filter((x): x is string => !!x);

/** true = approved, false = explicitly private, null = unspecified. */
export function isApproved(frontmatter: Record<string, unknown>): boolean | null {
  const v = frontmatter['site-publish'];
  if (v === true || (typeof v === 'string' && /^(true|yes)$/i.test(v.trim()))) return true;
  if (v === false || (typeof v === 'string' && /^(false|no)$/i.test(v.trim()))) return false;
  return null;
}

/** Map a frontmatter property name to a typed relation, if it encodes one. */
function relationForProperty(key: string): RelationKind | null {
  const k = key.toLowerCase();
  if (k === 'site-links') return 'related-to';
  const bare = k.startsWith(PREFIX) ? k.slice(PREFIX.length) : k;
  return (RELATION_KINDS as readonly string[]).includes(bare) ? (bare as RelationKind) : null;
}

export function buildPublicGraph(graph: VaultGraph, options: ExportOptions): ExportResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { categories, curated } = options;
  const allowlist = options.allowlist ?? new Set<string>();

  if (!categories.categories[categories.default]) errors.push(`categories.json: default category "${categories.default}" is not defined.`);
  for (const [key, def] of Object.entries(categories.categories)) {
    if (!ID_PATTERN.test(key)) errors.push(`categories.json: invalid category key "${key}".`);
    if (!NODE_KINDS.includes(def.kind)) errors.push(`categories.json: category "${key}" has unknown kind "${def.kind}".`);
  }

  // ── 1. Approved notes and unresolved targets ────────────────────
  const approved: ApprovedEntry[] = [];
  const byIndex = new Map<number, GraphNode>();
  const nodes = new Map<string, GraphNode>();
  const manifest = options.manifest;
  const manifestNotes = new Map(Object.entries(manifest?.notes ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const prominence = new Map<string, number>();
  const omitted = new Map<string, Set<string>>();

  const normSections = (values: string[]) => values.map((x) => x.toLowerCase()).map((x) => SECTION_ALIASES[x] ?? x);

  /** Build a public node from approved values only. Returns null (and records an error) when invalid. */
  const makeNode = (
    spec: {
      title: string;
      id?: string;
      categories: string[];
      sections: string[];
      description?: string;
      url?: string;
      tags: string[];
      prominence?: unknown;
      status?: unknown;
      omit?: string[];
    },
    where: string,
    fallbackCategory: string,
  ): GraphNode | null => {
    const id = spec.id ?? slugify(spec.title);
    if (!ID_PATTERN.test(id)) {
      errors.push(`${where}: public id "${id}" is not lowercase kebab-case. Set an id.`);
      return null;
    }
    if (nodes.has(id)) {
      errors.push(`${where}: public id "${id}" is already used. Set a unique id.`);
      return null;
    }
    const nodeCategories = [...new Set((spec.categories.length ? spec.categories : [fallbackCategory]).map((c) => c.toLowerCase()))];
    const unknown = nodeCategories.filter((c) => !categories.categories[c]);
    if (unknown.length) {
      errors.push(`${where}: unknown category "${unknown.join('", "')}". Add it to src/data/graph/categories.json.`);
      return null;
    }
    const sections = normSections(spec.sections);
    const badSections = sections.filter((x) => !(SECTION_KEYS as readonly string[]).includes(x));
    if (badSections.length) {
      errors.push(`${where}: unknown site-sections "${badSections.join('", "')}" (use ${SECTION_KEYS.join(', ')}).`);
      return null;
    }
    const def = categories.categories[nodeCategories[0]!]!;
    const node: GraphNode = { id, label: spec.title, kind: def.kind, categories: nodeCategories, visibility: 'public', source: 'obsidian' };
    if (sections.length) node.sections = [...new Set(sections)] as SectionKey[];
    if (spec.description) node.summary = spec.description.slice(0, 600);
    if (spec.url) {
      if (SAFE_URL.test(spec.url)) node.url = spec.url;
      else warnings.push(`${where}: url ignored (must be https://… or a site path /…).`);
    }
    const tags = spec.tags.map((t) => slugify(t)).filter(Boolean);
    if (tags.length) node.tags = [...new Set(tags)].sort();
    if (typeof spec.status === 'string' && STATUSES.has(spec.status)) node.status = spec.status as NodeStatus;
    if (typeof spec.prominence === 'number' && spec.prominence > 0) prominence.set(id, Math.min(3, Math.round(spec.prominence)));
    if (spec.omit?.length) omitted.set(id, new Set(spec.omit.map((x) => x.toLowerCase())));
    nodes.set(id, node);
    return node;
  };

  for (const note of graph.notes) {
    const fm = note.frontmatter;
    const decision = isApproved(fm);
    const entry: ManifestEntry | undefined = manifestNotes.get(note.path.toLowerCase());
    const listed = allowlist.has(note.path.toLowerCase()) || allowlist.has(note.path.replace(/\.md$/i, '').toLowerCase());
    if (decision === false) continue; // the note itself says private: always wins
    const viaManifest = entry?.publish === true;
    if (!(decision === true || viaManifest || listed)) continue;

    // Reviewed manifest values take precedence over site-* frontmatter.
    const title = str(entry?.title) ?? str(fm['site-title']) ?? note.title;
    const node = makeNode(
      {
        title,
        id: str(entry?.id) ?? str(fm['site-id']),
        categories: entry?.categories?.length ? entry.categories : [...list(fm['site-category']), ...list(fm['site-categories'])],
        sections: entry?.sections?.length ? entry.sections : list(fm['site-sections']),
        description: str(entry?.description) ?? str(fm['site-description']),
        url: str(entry?.url) ?? str(fm['site-url']),
        tags: entry?.tags ?? list(fm['site-tags']),
        prominence: entry?.prominence,
        status: entry?.status,
        omit: entry?.omitLinks,
      },
      `approved note "${title}"`,
      categories.default,
    );
    if (!node) continue;
    byIndex.set(note.index, node);
    approved.push({
      index: note.index,
      id: node.id,
      title,
      via: viaManifest ? 'manifest' : decision === true ? 'frontmatter' : 'allowlist',
      titleFromFilename: !str(entry?.title) && !str(fm['site-title']),
    });
  }

  const unresolvedNodes: Array<{ node: GraphNode; target: number }> = [];
  const manifestUnresolved = new Map(Object.entries(manifest?.unresolved ?? {}).map(([k, v]) => [unresolvedKey(k), v]));
  graph.unresolved.forEach((target, i) => {
    const entry = manifestUnresolved.get(unresolvedKey(target.label));
    if (entry?.publish !== true) return;
    const title = str(entry.title) ?? target.label;
    const node = makeNode(
      {
        title,
        id: str(entry.id),
        categories: entry.categories ?? [],
        sections: entry.sections ?? [],
        description: str(entry.description),
        url: str(entry.url),
        tags: entry.tags ?? [],
        prominence: entry.prominence,
        status: entry.status,
        omit: entry.omitLinks,
      },
      `approved unresolved target "${title}"`,
      categories.categories.direction ? 'direction' : categories.default,
    );
    if (!node) return;
    unresolvedNodes.push({ node, target: i });
    approved.push({ index: -1, unresolved: i, id: node.id, title, via: 'manifest', titleFromFilename: !str(entry.title) });
  });

  // ── 2. Curated nodes (papers, repositories, projects, directions) ─
  const explicitWeight = new Map<string, number>();
  for (const item of curated.nodes ?? []) {
    const where = `curated node "${item.id}"`;
    if (!item.id || !ID_PATTERN.test(item.id)) {
      errors.push(`${where}: id must be lowercase kebab-case.`);
      continue;
    }
    if (nodes.has(item.id)) {
      errors.push(`${where}: id collides with another public node.`);
      continue;
    }
    const nodeCategories = [...new Set(item.categories?.length ? item.categories : [item.category ?? item.kind ?? categories.default])];
    const unknown = nodeCategories.filter((c) => !categories.categories[c]);
    if (unknown.length) {
      errors.push(`${where}: unknown category "${unknown.join('", "')}".`);
      continue;
    }
    const itemSections = normSections(item.sections ?? []) as SectionKey[];
    const badSections = itemSections.filter((x) => !SECTION_KEYS.includes(x));
    if (badSections.length) {
      errors.push(`${where}: unknown sections "${badSections.join('", "')}".`);
      continue;
    }
    const def = categories.categories[nodeCategories[0]!]!;
    if (!str(item.label)) {
      errors.push(`${where}: label is required.`);
      continue;
    }
    const node: GraphNode = { id: item.id, label: item.label.trim(), kind: item.kind ?? def.kind, categories: nodeCategories, visibility: 'public', source: 'manual' };
    if (itemSections.length) node.sections = [...new Set(itemSections)];
    if (typeof item.prominence === 'number' && item.prominence > 0) prominence.set(item.id, Math.min(3, Math.round(item.prominence)));
    if (str(item.summary)) node.summary = item.summary!.trim();
    if (item.url) {
      if (SAFE_URL.test(item.url)) node.url = item.url;
      else errors.push(`${where}: url must be https://… or a site path /….`);
    }
    if (item.tags?.length) node.tags = [...new Set(item.tags.map(slugify).filter(Boolean))].sort();
    if (item.status) node.status = item.status;
    if (typeof item.weight === 'number') explicitWeight.set(item.id, Math.min(5, Math.max(1, Math.round(item.weight))));
    nodes.set(item.id, node);
  }

  // ── 3. Edges ─────────────────────────────────────────────────────
  const edges = new Map<string, GraphEdge>();
  const typedPairs = new Set<string>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const addEdge = (source: string, target: string, relation: RelationKind, strength?: number) => {
    if (source === target) return;
    const key = relation === 'related-to' ? `~${pairKey(source, target)}` : `${source}>${target}:${relation}`;
    if (relation !== 'related-to') typedPairs.add(pairKey(source, target));
    const existing = edges.get(key);
    if (existing) {
      if (strength !== undefined) existing.strength = Math.max(existing.strength ?? 0, strength);
      return;
    }
    edges.set(key, { source, target, relation, ...(strength !== undefined ? { strength } : {}) });
  };

  let droppedToPrivate = 0;
  for (const edge of graph.edges) {
    const source = byIndex.get(edge.source);
    const target = byIndex.get(edge.target);
    if (!source || !target) {
      if (source || target) droppedToPrivate++;
      continue; // never reveal links to or from unapproved notes
    }
    const strength = Math.min(1, 0.35 + 0.15 * edge.count);
    let typed = false;
    for (const property of edge.properties) {
      const relation = relationForProperty(property);
      if (relation) {
        addEdge(source.id, target.id, relation, strength);
        typed = typed || relation !== 'related-to';
      }
    }
    if (edge.kinds.has('body') || edge.kinds.has('embed') || (!typed && edge.kinds.has('property'))) {
      addEdge(source.id, target.id, 'related-to', strength);
    }
  }

  // Links from approved notes to approved unresolved targets (never from unapproved notes).
  for (const { node, target } of unresolvedNodes) {
    for (const [sourceIndex, count] of graph.unresolved[target]!.sources) {
      const source = byIndex.get(sourceIndex);
      if (source) addEdge(source.id, node.id, 'related-to', Math.min(1, 0.35 + 0.15 * count));
    }
  }

  // Explicit public connections written in the manifest.
  const manifestLinks = (entry: ManifestEntry | undefined, fromId: string, where: string) => {
    if (!entry) return;
    const refs: Array<[RelationKind, string]> = [
      ...(entry.links ?? []).map((r): [RelationKind, string] => ['related-to', r]),
      ...Object.entries(entry.relations ?? {}).flatMap(([rel, ids]) =>
        (ids ?? []).map((r): [RelationKind, string] => [rel as RelationKind, r]),
      ),
    ];
    for (const [relation, ref] of refs) {
      if (!RELATION_KINDS.includes(relation)) {
        errors.push(`${where}: unknown relation "${relation}".`);
        continue;
      }
      const id = ref.toLowerCase();
      if (nodes.has(id)) addEdge(fromId, id, relation, 0.8);
      else warnings.push(`${where}: link "${ref}" is not a public node id.`);
    }
  };
  for (const entry of approved) {
    if (entry.unresolved !== undefined) {
      const target = graph.unresolved[entry.unresolved]!;
      manifestLinks(manifestUnresolved.get(unresolvedKey(target.label)), entry.id, `approved unresolved target "${entry.title}"`);
    } else {
      manifestLinks(manifestNotes.get(graph.notes[entry.index]!.path.toLowerCase()), entry.id, `approved note "${entry.title}"`);
    }
  }

  // Plain public-id references in site-links / site-<relation> (e.g. to curated papers or repos).
  for (const entry of approved) {
    if (entry.unresolved !== undefined) continue;
    const note = graph.notes[entry.index]!;
    for (const [key, value] of Object.entries(note.frontmatter)) {
      const relation = key.startsWith(PREFIX) ? relationForProperty(key) : null;
      if (!relation) continue;
      for (const ref of list(value)) {
        if (ref.includes('[[')) continue; // wikilinks were resolved as vault edges above
        const id = ref.toLowerCase();
        if (nodes.has(id)) addEdge(entry.id, id, relation, 0.8);
        else warnings.push(`approved note "${entry.title}": ${key} entry "${ref}" is not a public node id.`);
      }
    }
  }

  for (const edge of curated.edges ?? []) {
    const relation = edge.relation ?? 'related-to';
    if (!RELATION_KINDS.includes(relation)) {
      errors.push(`curated edge ${edge.source} → ${edge.target}: unknown relation "${relation}".`);
      continue;
    }
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) {
      warnings.push(`curated edge ${edge.source} → ${edge.target} skipped: endpoint is not a public node.`);
      continue;
    }
    addEdge(edge.source, edge.target, relation, edge.strength);
  }

  // Connections vetoed during review (either endpoint may veto).
  for (const [key, edge] of edges) {
    if (omitted.get(edge.source)?.has(edge.target) || omitted.get(edge.target)?.has(edge.source)) edges.delete(key);
  }

  // A typed relation supersedes a generic link between the same pair.
  for (const [key, edge] of edges) {
    if (edge.relation === 'related-to' && typedPairs.has(pairKey(edge.source, edge.target))) edges.delete(key);
  }

  if (droppedToPrivate) {
    warnings.push(`${droppedToPrivate} link(s) between approved and unapproved notes were omitted (expected).`);
  }

  // ── 4. Topology on the public subgraph only ──────────────────────
  const ids = [...nodes.keys()].sort();
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  const undirected: WeightedEdge[] = [];
  for (const e of edges.values()) {
    const s = indexOf.get(e.source)!;
    const t = indexOf.get(e.target)!;
    undirected.push({ source: s, target: t, weight: 1 }, { source: t, target: s, weight: 1 });
  }
  const rank = pagerank(ids.length, undirected);
  const weights = importanceWeights(rank);
  const communities = louvain(ids.length, undirected.filter((_, i) => i % 2 === 0));
  const degree = new Map<string, number>();
  for (const e of edges.values()) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }

  const outNodes = ids.map((id, i) => {
    const node = nodes.get(id)!;
    node.weight = explicitWeight.get(id) ?? weights[i]!;
    node.community = communities.community[i]!;
    const p = prominence.get(id);
    if (p) node.prominence = p;
    return node;
  });
  const finalEdges = [...edges.values()].sort(
    (a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target) || a.relation.localeCompare(b.relation),
  );
  computePositions(outNodes, finalEdges, options.previous);
  const isolated = outNodes.filter((n) => !degree.has(n.id));
  if (isolated.length) {
    warnings.push(`${isolated.length} public node(s) have no public connections: ${isolated.map((n) => `"${n.label}"`).join(', ')}.`);
  }

  const usedCategories = Object.fromEntries(
    [...new Set(outNodes.flatMap((n) => n.categories!))].sort().map((c) => [c, categories.categories[c]!]),
  );

  const dataset: GraphDataset = {
    meta: {
      schema: 1,
      title: 'Knowledge graph',
      description: 'Explicitly approved public notes from an Obsidian vault, connected by their genuine links, with curated research items.',
      illustrative: false,
      updated: options.today ?? new Date().toISOString().slice(0, 10),
      generator: 'obsidian-export',
      communities: communities.sizes.length,
      categories: usedCategories,
    },
    nodes: outNodes.map(orderKeys),
    edges: finalEdges,
  };
  if (options.previous && !options.previous.meta.illustrative) {
    const before = new Set(options.previous.nodes.map((n) => n.id));
    const now = new Set(ids);
    dataset.meta.snapshot = {
      previous: options.previous.meta.updated,
      added: ids.filter((id) => !before.has(id)),
      removed: [...before].filter((id) => !now.has(id)).sort(),
    };
  }

  const leak = checkForLeaks(dataset, graph, new Set(approved.filter((a) => a.index >= 0).map((a) => a.index)));
  errors.push(...leak.errors);
  warnings.push(...leak.warnings);

  return { dataset, approved, errors, warnings };
}

function orderKeys(node: GraphNode): GraphNode {
  const order: Array<keyof GraphNode> = [
    'id', 'label', 'kind', 'categories', 'sections', 'summary', 'url', 'tags', 'status',
    'weight', 'prominence', 'community', 'position', 'visibility', 'source',
  ];
  return Object.fromEntries(order.filter((k) => node[k] !== undefined).map((k) => [k, node[k]])) as unknown as GraphNode;
}

/** Final guard: scan every output string for anything that looks like private structure. */
export function checkForLeaks(dataset: GraphDataset, graph: VaultGraph, approvedIndexes: Set<number>) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const strings: string[] = [];
  const collect = (v: unknown) => {
    if (typeof v === 'string') strings.push(v);
    else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  collect(dataset.nodes);
  collect(dataset.edges);

  const privatePaths = graph.notes.map((n) => n.path.toLowerCase());
  const nestedFolders = graph.folders.filter((f) => f.includes('/')).map((f) => f.toLowerCase());
  const privateTitles = new Set(
    graph.notes.filter((n) => !approvedIndexes.has(n.index) && n.title.length >= 4).map((n) => n.title.toLowerCase()),
  );
  const approvedTitles = new Set(graph.notes.filter((n) => approvedIndexes.has(n.index)).map((n) => n.title.toLowerCase()));

  for (const s of strings) {
    const l = s.toLowerCase();
    if (/\.md\b/.test(l)) errors.push(`Leak check: output contains a Markdown filename: "${s}".`);
    if (/(^|[\s"'(])(\/users\/|\/home\/|[a-z]:\\|~\/)/i.test(s)) errors.push(`Leak check: output contains an absolute path: "${s}".`);
    if (privatePaths.some((p) => l.includes(p))) errors.push(`Leak check: output contains a vault path: "${s}".`);
    if (nestedFolders.some((f) => l.includes(f))) errors.push(`Leak check: output contains a vault folder path: "${s}".`);
    if (privateTitles.has(l) && !approvedTitles.has(l)) {
      warnings.push(`Review: public text "${s}" is identical to the title of an unapproved note.`);
    }
  }
  return { errors, warnings };
}
