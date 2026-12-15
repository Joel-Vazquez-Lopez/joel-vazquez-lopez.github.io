/**
 * Public knowledge layer of the network: candidate nodes from public sources
 * (GitHub, Hugging Face, YouTube metadata collected by `npm run network:collect`)
 * and hand-curated groups of concepts, methods, technologies and resources
 * (src/data/graph/sources/knowledge.json).
 *
 * Nothing here is published by default. A candidate reaches the site only when
 * src/data/graph/sources/decisions.json records `include` for its id (written
 * by `npm run network:review`). Pending and excluded candidates are dropped
 * before merging, so they cannot leak through deduplication or edges.
 *
 * Shared by the site (src/data/graph/index.ts) and the Node tools, so this
 * module has type-only imports.
 */
import type { GraphEdge, GraphNode, LinkType, NodeLink } from './types';

// ───────────────────────────────── Files

export interface CollectedRepo {
  name: string;
  description?: string;
  url: string;
  homepage?: string;
  language?: string;
  topics?: string[];
  created?: string;
  pushed?: string;
}

export interface CollectedHfItem {
  id: string; // owner/name
  title?: string;
  description?: string;
  url: string;
}

export interface CollectedVideo {
  id: string;
  title: string;
  published: string;
  url: string;
}

export interface CollectedFile {
  collected: string;
  owner: { github: string; huggingface: string; youtube?: string };
  github: CollectedRepo[];
  huggingface: { datasets: CollectedHfItem[]; spaces: CollectedHfItem[]; models: CollectedHfItem[] };
  youtube: { channel?: { title: string; url: string }; videos: CollectedVideo[] };
}

/**
 * A curated node: a GraphNode without the fields the layer sets itself.
 * `sameAs` names collected candidates (e.g. `repo-foo`) that are the same entity
 * and merge into this node explicitly.
 */
export type SourceNode = Omit<GraphNode, 'visibility' | 'source'> & { sameAs?: string[] };

export interface KnowledgeGroup {
  id: string;
  title: string;
  description: string;
  /** Public sources the group's nodes and relationships are taken from. */
  basis: string[];
  nodes: SourceNode[];
  edges: GraphEdge[];
  /** Nodes only enrich existing nodes with the same id (e.g. descriptions); they are never added on their own. */
  enrichOnly?: boolean;
}

export interface KnowledgeFile {
  groups: KnowledgeGroup[];
}

export type Decision = 'include' | 'exclude';

export interface DecisionsFile {
  decisions: Record<string, Decision>;
}

// ───────────────────────────────── Candidates

export interface CandidateGroup {
  id: string;
  title: string;
  description: string;
  basis: string[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** candidate id → curated node id it explicitly merges into. */
  sameAs?: Record<string, string>;
  enrichOnly?: boolean;
}

export const slug = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const publicNode = ({ sameAs: _sameAs, ...n }: SourceNode): GraphNode => ({ ...n, visibility: 'public', source: 'manual' });

/** Repositories that describe the owner or this site rather than a piece of work. */
const isMetaRepo = (repo: CollectedRepo, owner: string) =>
  repo.name.toLowerCase() === owner.toLowerCase() || repo.name.toLowerCase().endsWith('.github.io');

const hfName = (item: CollectedHfItem) => item.id.split('/').pop() ?? item.id;

/** Every candidate, grouped for review: collected sources first, then curated knowledge. */
export function candidateGroups(collected: CollectedFile | undefined, knowledge: KnowledgeFile | undefined): CandidateGroup[] {
  const groups: CandidateGroup[] = [];
  if (collected) {
    const repos = collected.github.filter((r) => !isMetaRepo(r, collected.owner.github));
    groups.push({
      id: 'github',
      title: 'Public GitHub repositories',
      description:
        'Public repositories of the GitHub account (forks excluded). A repository that belongs to a site entry or curated node merges into it.',
      basis: [`https://github.com/${collected.owner.github}?tab=repositories`],
      nodes: repos.map((r) => {
        const links: NodeLink[] = [{ type: 'github', url: r.url }];
        if (r.homepage) links.push({ type: 'website', url: r.homepage });
        const node: GraphNode = {
          id: `repo-${slug(r.name)}`,
          label: r.name,
          kind: 'repository',
          categories: ['repository'],
          sections: ['projects'],
          links,
          visibility: 'public',
          source: 'manual',
        };
        if (r.description) node.summary = r.description;
        return node;
      }),
      edges: [],
    });
    const hf = (kind: 'datasets' | 'spaces' | 'models') => collected.huggingface[kind];
    groups.push({
      id: 'huggingface-datasets',
      title: 'Hugging Face datasets',
      description: 'Public datasets of the Hugging Face account.',
      basis: [`https://huggingface.co/${collected.owner.huggingface}`],
      nodes: hf('datasets').map((d) => {
        const node: GraphNode = {
          id: `dataset-${slug(hfName(d))}`,
          label: d.title || hfName(d),
          kind: 'repository',
          categories: ['dataset'],
          sections: ['projects', 'research'],
          links: [{ type: 'dataset', url: d.url }],
          visibility: 'public',
          source: 'manual',
        };
        if (d.description) node.summary = d.description;
        return node;
      }),
      edges: [],
    });
    groups.push({
      id: 'huggingface-demos',
      title: 'Hugging Face demos and models',
      description: 'Public Spaces (interactive demos) and models. A Space that is the demo of a project merges into that project.',
      basis: [`https://huggingface.co/${collected.owner.huggingface}`],
      nodes: [
        ...hf('spaces').map((s) => ({
          id: `space-${slug(hfName(s))}`,
          label: s.title || hfName(s),
          kind: 'repository' as const,
          categories: ['repository'],
          sections: ['projects' as const],
          links: [{ type: 'demo' as const, url: s.url }],
          visibility: 'public' as const,
          source: 'manual' as const,
          ...(s.description ? { summary: s.description } : {}),
        })),
        ...hf('models').map((m) => ({
          id: `model-${slug(hfName(m))}`,
          label: m.title || hfName(m),
          kind: 'repository' as const,
          categories: ['repository'],
          sections: ['projects' as const],
          links: [{ type: 'website' as const, url: m.url, label: 'Model on Hugging Face' }],
          visibility: 'public' as const,
          source: 'manual' as const,
          ...(m.description ? { summary: m.description } : {}),
        })),
      ],
      edges: [],
    });
    groups.push({
      id: 'youtube',
      title: 'YouTube videos',
      description: 'Public videos of the YouTube channel.',
      basis: collected.youtube.channel ? [collected.youtube.channel.url] : [],
      nodes: collected.youtube.videos.map((v) => ({
        id: `video-${slug(v.id)}`,
        label: v.title,
        kind: 'note',
        categories: ['education'],
        sections: ['education'],
        links: [{ type: 'youtube', url: v.url }],
        visibility: 'public',
        source: 'manual',
      })),
      edges: [],
    });
  }
  for (const g of knowledge?.groups ?? []) {
    const sameAs = Object.fromEntries(g.nodes.flatMap((n) => (n.sameAs ?? []).map((alias) => [alias, n.id])));
    groups.push({ id: g.id, title: g.title, description: g.description, basis: g.basis, nodes: g.nodes.map(publicNode), edges: g.edges, sameAs, ...(g.enrichOnly ? { enrichOnly: true } : {}) });
  }
  return groups.filter((g) => g.nodes.length > 0 || g.edges.length > 0);
}

// ───────────────────────────────── Merge

/** Canonical form of a URL for comparison. */
export function canonicalUrl(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\.git$/, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
}

const IDENTITY_TYPES: ReadonlySet<LinkType> = new Set(['github', 'code', 'demo', 'website', 'paper', 'doi']);

/** URLs that identify what a node *is* (not what it merely references). */
export function identityUrls(node: GraphNode): string[] {
  const own = (node.links ?? []).filter(
    (l) => IDENTITY_TYPES.has(l.type) || (l.type === 'dataset' && node.categories?.[0] === 'dataset'),
  );
  const urls = own.map((l) => l.url);
  if (node.url && /^https:/.test(node.url) && !(node.links ?? []).some((l) => l.url === node.url && !IDENTITY_TYPES.has(l.type)))
    urls.push(node.url);
  return [...new Set(urls.map(canonicalUrl))];
}

const labelKey = (label: string) => slug(label);

export interface MergeResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Ids of nodes this layer added (not merged into existing ones). */
  added: Set<string>;
  /** candidate id → id of the node it was merged into. */
  aliases: Map<string, string>;
}

function mergeInto(target: GraphNode, extra: GraphNode) {
  const have = new Set((target.links ?? []).map((l) => canonicalUrl(l.url)));
  const links = [...(target.links ?? [])];
  for (const l of extra.links ?? []) {
    const key = canonicalUrl(l.url);
    if (!have.has(key)) {
      links.push(l);
      have.add(key);
    }
  }
  if (links.length) target.links = links;
  if (!target.summary && extra.summary) target.summary = extra.summary;
  if (!target.status && extra.status) target.status = extra.status;
  if (!target.statusLabel && extra.statusLabel) target.statusLabel = extra.statusLabel;
  if (!target.url && extra.url) target.url = extra.url;
  if ((extra.prominence ?? 0) > (target.prominence ?? 0)) target.prominence = extra.prominence;
}

/**
 * Merges the *included* candidates into a base graph (approved export + site
 * content), deduplicating entities that appear in several sources:
 *   1. same id;
 *   2. a shared identity URL (e.g. a repository and the project that links to it);
 *   3. the same label (e.g. a curated concept and a topic of a publication).
 * Edges are rewritten onto the surviving node; references from one node to
 * another node's dataset become `builds-on` edges.
 */
export function mergeLayer(
  base: { nodes: GraphNode[]; edges: GraphEdge[] },
  groups: CandidateGroup[],
  decisions: DecisionsFile | undefined,
): MergeResult {
  const decided = decisions?.decisions ?? {};
  const included = (id: string) => decided[id] === 'include';

  const nodes = base.nodes.map((n) => ({ ...n, ...(n.links ? { links: [...n.links] } : {}) }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // A URL that identifies two different nodes (e.g. one repository behind two
  // research lines) identifies neither: it is never used to merge (null).
  const byUrl = new Map<string, string | null>();
  const byLabel = new Map<string, string>();
  const index = (n: GraphNode) => {
    for (const u of identityUrls(n)) {
      const owner = byUrl.get(u);
      if (owner === undefined) byUrl.set(u, n.id);
      else if (owner !== null && owner !== n.id) byUrl.set(u, null);
    }
    if (!byLabel.has(labelKey(n.label))) byLabel.set(labelKey(n.label), n.id);
  };
  const sameAs = new Map<string, string>();
  for (const g of groups) for (const [alias, id] of Object.entries(g.sameAs ?? {})) if (included(id)) sameAs.set(alias, id);
  nodes.forEach(index);

  const added = new Set<string>();
  const aliases = new Map<string, string>();
  // Which group added each node: nodes curated side by side in one group are
  // distinct on purpose, so they never merge by a shared URL or label.
  const addedBy = new Map<string, string>();
  const sameGroup = (id: string | null | undefined, groupId: string) => !!id && addedBy.get(id) === groupId;
  // Curated knowledge first, so it absorbs the generic collected candidates.
  const ordered = [...groups.filter((g) => !isCollected(g.id)), ...groups.filter((g) => isCollected(g.id))];
  const edges: GraphEdge[] = [...base.edges];

  for (const group of ordered) {
    for (const candidate of group.nodes) {
      if (!included(candidate.id)) continue;
      const explicit = sameAs.get(candidate.id);
      const target =
        (explicit ? byId.get(explicit) : undefined) ??
        byId.get(candidate.id) ??
        identityUrls(candidate)
          .map((u) => byUrl.get(u))
          .map((id) => (id && !sameGroup(id, group.id) ? byId.get(id) : undefined))
          .find(Boolean) ??
        (() => {
          const id = byLabel.get(labelKey(candidate.label));
          return id && !sameGroup(id, group.id) ? byId.get(id) : undefined;
        })();
      if (target) {
        mergeInto(target, candidate);
        if (target.id !== candidate.id) aliases.set(candidate.id, target.id);
        index(target);
      } else if (!group.enrichOnly) {
        const node = { ...candidate, ...(candidate.links ? { links: [...candidate.links] } : {}) };
        nodes.push(node);
        byId.set(node.id, node);
        added.add(node.id);
        addedBy.set(node.id, group.id);
        index(node);
      }
    }
  }

  const resolve = (id: string) => aliases.get(id) ?? id;
  const known = (id: string) => byId.has(id);
  for (const group of ordered) {
    for (const e of group.edges) {
      // A curated edge is published with its group's nodes: both ends must be
      // included candidates or existing nodes (site content / approved export).
      const ok = (id: string) => (group.nodes.some((n) => n.id === id) ? included(id) : known(resolve(id)) && (byId.has(id) || included(id)));
      if (!ok(e.source) || !ok(e.target)) continue;
      edges.push({ ...e, source: resolve(e.source), target: resolve(e.target) });
    }
  }

  // References to another node's dataset (e.g. a project linking its dataset).
  const datasetOf = new Map<string, string>();
  for (const n of nodes) if (n.categories?.[0] === 'dataset') for (const l of n.links ?? []) if (l.type === 'dataset') datasetOf.set(canonicalUrl(l.url), n.id);
  for (const n of nodes) {
    for (const l of n.links ?? []) {
      const target = l.type === 'dataset' ? datasetOf.get(canonicalUrl(l.url)) : undefined;
      if (target && target !== n.id) edges.push({ source: n.id, target, relation: 'builds-on', label: 'uses dataset' });
    }
  }

  // Deduplicate edges (either direction for the same relation) and drop self-loops.
  const seen = new Set<string>();
  const unique = edges.filter((e) => {
    if (e.source === e.target) return false;
    const key = [e.source, e.target].sort().join('|') + '|' + e.relation;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { nodes, edges: unique, added, aliases };
}

const COLLECTED_GROUPS = new Set(['github', 'huggingface-datasets', 'huggingface-demos', 'youtube']);
export const isCollected = (groupId: string) => COLLECTED_GROUPS.has(groupId);

/** Primary resource of a node: explicit url, else its first link in priority order. */
export function primaryResource(node: GraphNode, order: readonly LinkType[]): string | undefined {
  if (node.url) return node.url;
  for (const type of order) {
    const link = node.links?.find((l) => l.type === type);
    if (link) return link.url;
  }
  return undefined;
}
